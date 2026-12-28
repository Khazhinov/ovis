/**
 * Extracts GitHub pull request references mentioned in an agent pane's native conversation
 * transcript (off the terminal I/O path), so sessions running on `main` (e.g. omo, Claude,
 * Codex) still surface the PRs they created or worked on in the sidebar.
 */
import { stat } from "node:fs/promises";
import type { ConversationTurn } from "../../../../packages/protocol/conversation.ts";
import type { SessionSnapshot } from "../../../../packages/protocol/protocol.ts";
import type { RecognizedConversation } from "../../agents/common/conversation-shared.ts";
import { snapshotProcessInfo } from "../../herdr/client.ts";
import { paneConversation } from "../../panes/conversation.ts";
import { fileHistoryId } from "../../panes/transcript-stream.ts";

export type SessionConversationReader = (paneId: string) => Promise<RecognizedConversation>;
/**
 * A file as it stands now: `state` is another one whenever the file is (which file, its length, its times), `changedAt` is
 * when it last changed, and `file` is what the `history_id` of a conversation read from it begins with.
 */
export interface RecordState { state: string; changedAt: number; file: string }
/** The state of the one file a pane's conversation is followed in; null where no such file is known: then the conversation is read. */
export type SessionRecordState = (paneId: string) => Promise<RecordState | null>;

/** The state of the file at `path` (RecordState). */
export async function recordState(path: string): Promise<RecordState> {
  const { dev, ino, size, mtimeNs, ctimeNs } = await stat(path, { bigint: true });
  return {
    state: `${path}\0${dev}:${ino}:${size}:${mtimeNs}:${ctimeNs}`,
    changedAt: Math.max(Number(mtimeNs), Number(ctimeNs)) / 1e6,
    file: fileHistoryId({ dev: Number(dev), ino: Number(ino) }),
  };
}

export interface SessionPullRequestRef {
  repo: string;
  number: number;
}

const MAX_SESSION_PRS_PER_WORKSPACE = 8;
const PANE_READ_TIMEOUT_MS = 2_500;
/** No pane is begun later than this: the request ends after 60 s (routes/dispatch.ts), and GitHub is still to be asked then. */
const ALL_PANES_MS = 30_000;
/**
 * A look at a file within this long of its last change is not kept by its state: written over in that moment, a file can
 * keep its length and its times. As next/ keeps what it read of a record (next/agents/jsonl.ts).
 */
const SETTLED_MS = 2_000;
const PANE_REST_MS = 50;
const PANE_PR_CACHE_MAX = 128;

const GITHUB_PR_URL_RE = /https?:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9_.-]{0,99})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,99})\/pull\/([1-9][0-9]{0,9})(?=$|[/?#)\]>'".,;:\s])/gi;

const SHELL_TOOL_NAMES = new Set([
  "bash",
  "shell",
  "sh",
  "zsh",
  "terminal",
  "exec",
  "exec_command",
  "run_command",
  "run_shell_command",
  "command",
]);

const PR_COMMAND_HINT_RE = /\b(?:gh|pr-merge|git)\b|github\.com\/[^\s/]+\/[^\s/]+\/pull\//i;

const BARE_SHELL_PROCESSES = new Set([
  "bash",
  "zsh",
  "sh",
  "fish",
  "dash",
  "ksh",
  "tcsh",
  "csh",
  "pwsh",
  "powershell",
  "powershell.exe",
  "cmd",
  "cmd.exe",
  "login",
  "-bash",
  "-zsh",
  "-sh",
  "-fish",
]);

/** The pane at which the last ask ran out of time. */
let notReached: string | undefined;
const paneRefCache = new Map<string, { version: string; refs: SessionPullRequestRef[]; record?: { state: string; lookedAt: number } | undefined }>();

function extractRefsFromTextNewestFirst(text: string): SessionPullRequestRef[] {
  const found: SessionPullRequestRef[] = [];
  for (const match of text.matchAll(GITHUB_PR_URL_RE)) {
    const owner = match[1]!;
    const rawRepo = match[2]!.replace(/\.git$/i, "");
    const rawNum = match[3]!;
    if (!rawRepo || owner.includes("..") || rawRepo.includes("..")) continue;
    const number = Number.parseInt(rawNum, 10);
    if (!Number.isSafeInteger(number) || number <= 0) continue;
    found.push({ repo: `${owner}/${rawRepo}`, number });
  }
  found.reverse();
  return found;
}

/**
 * Extracts up to `maxCount` distinct GitHub PR references from normalized conversation turns,
 * ordered most-recent first. Scans user/assistant text parts and shell tool calls involving
 * git/gh/PR commands, ignoring ordinary file-read tools so changelogs/docs do not pollute links.
 */
export function extractPullRequestRefsFromTurns(
  turns: readonly ConversationTurn[],
  maxCount = MAX_SESSION_PRS_PER_WORKSPACE,
): SessionPullRequestRef[] {
  if (maxCount <= 0 || turns.length === 0) return [];
  const seen = new Set<string>();
  const refs: SessionPullRequestRef[] = [];

  const recordText = (text: string): boolean => {
    if (!text || !text.includes("github.com/")) return false;
    for (const ref of extractRefsFromTextNewestFirst(text)) {
      const key = `${ref.repo.toLowerCase()}#${ref.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push(ref);
      if (refs.length >= maxCount) return true;
    }
    return false;
  };

  for (let t = turns.length - 1; t >= 0; t -= 1) {
    const turn = turns[t]!;
    for (let p = turn.parts.length - 1; p >= 0; p -= 1) {
      const part = turn.parts[p]!;
      if (part.kind === "text") {
        if (recordText(part.text)) return refs;
      } else if (part.kind === "tool") {
        if (!SHELL_TOOL_NAMES.has(part.name.toLowerCase())) continue;
        if (!PR_COMMAND_HINT_RE.test(part.input) && !PR_COMMAND_HINT_RE.test(part.summary)) continue;
        if (recordText(part.output) || recordText(part.input) || recordText(part.summary)) return refs;
      }
    }
  }
  return refs;
}

function isCandidateAgentPane(pane: SessionSnapshot["panes"][number]): boolean {
  if (pane.agent || pane.display_agent || pane.agent_kind || pane.agent_session) return true;
  const info = snapshotProcessInfo(pane);
  if (!info?.foreground_processes?.length) return false;
  return info.foreground_processes.some((proc) => {
    const raw = (proc.name || proc.argv?.[0] || "").trim();
    const base = raw.split(/[\\/]/).pop()?.toLowerCase() ?? "";
    return base !== "" && !BARE_SHELL_PROCESSES.has(base);
  });
}

function cachePaneRefs(paneId: string, version: string, refs: SessionPullRequestRef[], record?: { state: string; lookedAt: number }): void {
  if (paneRefCache.has(paneId)) paneRefCache.delete(paneId);
  paneRefCache.set(paneId, { version, refs, record });
  if (paneRefCache.size > PANE_PR_CACHE_MAX) {
    const oldest = paneRefCache.keys().next().value;
    if (oldest !== undefined) paneRefCache.delete(oldest);
  }
}

/** What comes of it, or null where that takes too long. */
async function inTime<T>(work: Promise<T>): Promise<T | null> {
  const late = Promise.withResolvers<null>(), timer = setTimeout(late.resolve, PANE_READ_TIMEOUT_MS, null);
  try { return await Promise.race([work, late.promise]); } finally { clearTimeout(timer); }
}

async function readPanePrRefs(paneId: string, readConversation: SessionConversationReader, stateOf?: SessionRecordState): Promise<SessionPullRequestRef[]> {
  try {
    // The state is taken before the read: a file that changes under the read is another one at the next look.
    const lookedAt = Date.now();
    const now = stateOf ? await inTime(stateOf(paneId).catch(() => null)) : null;
    const kept = paneRefCache.get(paneId);
    // What it is read from stands as it was read: none of it is read again. Every agent's page was read anew at each ask.
    if (now !== null && kept?.record?.state === now.state && kept.record.lookedAt - now.changedAt >= SETTLED_MS) return kept.refs;
    const conversation = await inTime(readConversation(paneId));
    if (!conversation) return [];
    const cached = paneRefCache.get(paneId);
    const refs = cached && cached.version === conversation.version ? cached.refs : extractPullRequestRefsFromTurns(conversation.turns, MAX_SESSION_PRS_PER_WORKSPACE);
    // kept by the file's state only where that file is the one the conversation was read from: another reader named the file
    const own = now !== null && (conversation.history_id === now.file || conversation.history_id.startsWith(`${now.file}-`));
    cachePaneRefs(paneId, conversation.version, refs, own ? { state: now.state, lookedAt } : undefined);
    return refs;
  } catch {
    return [];
  }
}

/**
 * Best-effort extraction of PR links referenced in active agent conversations per workspace.
 * Runs off the terminal I/O path, one pane after the other, with a per-pane timeout. With `stateOf`, a pane whose
 * conversation stands as it was read is not read again.
 */
export async function readWorkspaceSessionPrRefs(
  snapshot: SessionSnapshot,
  readConversation: SessionConversationReader = (paneId) => paneConversation(paneId),
  stateOf?: SessionRecordState,
): Promise<Map<string, SessionPullRequestRef[]>> {
  const candidates = snapshot.panes.filter(isCandidateAgentPane);
  const byWorkspace = new Map<string, SessionPullRequestRef[]>();
  if (candidates.length === 0) return byWorkspace;

  // A page is read in one go on the one thread. Four panes at a time put page after page with nothing between them:
  // so one pane after the other, and after each the thread is free for as long as that pane took (platform/pieces.ts
  // does so after a piece of a long file), at most PANE_REST_MS: a pane that only waited kept nobody from anything.
  // Where the time is too short for all of them the next ask begins with the first that was not reached.
  const results = new Map<string, SessionPullRequestRef[]>(), since = performance.now();
  const first = Math.max(0, candidates.findIndex(({ pane_id }) => pane_id === notReached));
  notReached = undefined;
  for (const pane of [...candidates.slice(first), ...candidates.slice(0, first)]) {
    const began = performance.now();
    if (began - since >= ALL_PANES_MS) { notReached = pane.pane_id; break; }
    results.set(pane.pane_id, await readPanePrRefs(pane.pane_id, readConversation, stateOf));
    const took = performance.now() - began, rested = Promise.withResolvers<void>();
    setTimeout(rested.resolve, Math.min(took, PANE_REST_MS));
    await rested.promise;
  }

  for (const { pane_id, workspace_id: workspaceId } of candidates) {
    const refs = results.get(pane_id) ?? [];
    if (refs.length === 0) continue;
    const list = byWorkspace.get(workspaceId) ?? [];
    const seen = new Set(list.map((r) => `${r.repo.toLowerCase()}#${r.number}`));
    for (const ref of refs) {
      if (list.length >= MAX_SESSION_PRS_PER_WORKSPACE) break;
      const key = `${ref.repo.toLowerCase()}#${ref.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(ref);
    }
    if (list.length > 0) byWorkspace.set(workspaceId, list);
  }

  return byWorkspace;
}

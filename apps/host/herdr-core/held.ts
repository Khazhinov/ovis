import { basename, dirname, join } from "node:path";
import type { Claim } from "../../../next/agents/agent.ts";
import type { Running, Runtime } from "../../../next/server/runtime.ts";
import { userHome } from "../../../packages/protocol/user-home.ts";
import { claudeForegroundSession, defaultClaudeConfigDir, isClaudeProcess, ownedClaudeFile, processClaudeConfigDir, SESSION_ID } from "../agents/claude/claude-sessions.ts";
import { claudeProjectDir, claudeTranscriptFile, processClaudeProjectName } from "../agents/claude/claude-store.ts";
import { defaultCodexHome, paneProcessStore } from "../agents/codex/codex-home.ts";
import { codexProcessesOf, ownServerRollout, readHeldRollouts } from "../agents/codex/codex-processes.ts";
import { reportedRollout } from "../agents/codex/codex-thread-owners.ts";
import { viewerSelection } from "../approvals/codex-selection.ts";
import { launchFolder } from "../approvals/codex-server-wire.ts";
import { optionValue } from "./codex-executable.ts";
import { authorizedTranscript, unwrittenSession } from "../agents/common/transcript-store.ts";
import { resolveGrokSession } from "../agents/grok/grok-store.ts";
import { defaultHermesHome, hermesBreadcrumbSession, hermesDbPath, hermesTerminal, isHermesProcess, processHermesHome } from "../agents/hermes/hermes.ts";
import { ompHeldOpen, ompPaneRoute, ompRouteOwns, ompRouteStore, ompRouteTranscript } from "../agents/omp/omp.ts";
import { opencodeDatabasePath, opencodeSessionOnScreen } from "../agents/opencode/opencode.ts";
import { piTranscriptPath } from "../agents/pi/pi.ts";
import { agentGet, type ProcessInfo } from "../herdr/client.ts";

/**
 * Only this terminal's foreground processes. Never pass the PID of a shared app-server
 * as if it identified a viewer. In particular, the daemon can run a hook for another TUI.
 */
async function rollout(info: ProcessInfo): Promise<Claim> {
  const { list } = await codexProcessesOf(info.pane_id, info);
  const first = list[0];
  if (!first || list.some(({ argv }) => argv?.includes("app-server"))) return;
  const home = (await paneProcessStore(first, defaultCodexHome()))?.home;
  if (!home) return;
  // The dedicated viewer publishes the selected thread, including after a fork,
  // independently of how many rollouts its server still has open.
  const remote = optionValue(first.argv ?? [], "--remote");
  if (remote?.startsWith("unix:///") && remote.endsWith("/view.sock")) {
    const dir = dirname(remote.slice("unix://".length));
    if (!launchFolder(dir)) return null;
    const choice = viewerSelection(dir);
    if (!choice) return null;
    const path = reportedRollout({ agent: "codex", source: "ovis:codex", kind: "id", value: choice.threadId }, home);
    // An unreadable selection or a switch while the index was read is no
    // reason to fall back to other threads loaded in the same daemon.
    if (viewerSelection(dir)?.selection !== choice.selection) return null;
    return path ?? (choice.fresh ? { begun: `${home}#${choice.threadId}` } : null);
  }
  const server = await ownServerRollout(list, home);
  if (server === "unproven") return null;
  if (server) return authorizedTranscript(server.path, home)?.identity === server.identity ? server.path : null;
  if (remote) return null;
  const { open, held, complete } = await readHeldRollouts(list, home);
  if (!open.size) return;
  const [file] = open;
  if (!complete || !file || open.size !== 1) return null;
  const found = authorizedTranscript(file, home);
  return found && held.get(file) === found.identity ? found.path : null;
}

/** A path, `begun` before the first write, null for conflicting evidence, undefined if this program gives no evidence. */
export async function heldBy(agent: string, pane: string, running: Running, kind: Runtime["kind"], fresh: boolean): Promise<Claim> {
  const { folder, processes } = running;
  const info: ProcessInfo = { pane_id: pane, foreground_processes: processes.map(({ pid, argv }) => ({ pid, argv, name: basename(argv[0] ?? ""), cwd: folder })) };
  switch (agent) {
    case "claude": {
      const all = processes.filter(isClaudeProcess);
      if (all.length > 1) return null;
      const only = all[0];
      if (!only) return;
      const id = await claudeForegroundSession(all);
      if (!id || !SESSION_ID.test(id)) return;
      const home = userHome(), dir = await processClaudeConfigDir(only.pid, only.argv, home) || defaultClaudeConfigDir(home);
      const project = await processClaudeProjectName(only.pid, only.argv, home);
      // The live session is already known. In the usual folder, only stat
      // that file. Do not read its tail or scan unrelated project directories.
      const direct = join(dir, "projects", project ?? claudeProjectDir(folder), `${id}.jsonl`);
      if (await ownedClaudeFile(direct).catch(() => false)) return direct;
      const path = await claudeTranscriptFile(home, id, [folder], dir, { selected: id }, undefined, project);
      return path ?? { begun: direct };
    }
    case "codex": return rollout(info);
    case "pi": {
      const session = await piTranscriptPath(pane, undefined, { processInfo: info, confirmExtensionSession: fresh, allowFresh: true });
      return session ? "path" in session ? session.path : { begun: session.unwritten.path } : undefined;
    }
    case "omp": {
      const route = await ompPaneRoute(pane, info);
      if (route === "unproved") return null;
      if (!route) return;
      const active = await ompHeldOpen(route, kind === "herdr-core");
      const file = ompRouteTranscript(active, folder);
      if (file) {
        const checked = authorizedTranscript(file, active.layout.sessions);
        return checked && (!active.heldIdentityOf || checked.identity === active.heldIdentityOf(file)) ? checked.path : null;
      }
      const path = running.session, store = path && ompRouteStore(route, path);
      if (!path || !store) return;
      const empty = unwrittenSession(path, store);
      if (empty) return { begun: empty.path };
      const found = authorizedTranscript(path, store);
      return found && ompRouteOwns(route, found.path, folder) ? found.path : null;
    }
    case "hermes": {
      const all = processes.filter(isHermesProcess);
      if (all.length > 1) return null;
      const only = all[0];
      if (!only) return;
      const terminal = hermesTerminal(only.pid);
      if (terminal?.startedAt == null) return;
      const home = await processHermesHome(only.pid, only.argv) ?? defaultHermesHome();
      const id = hermesBreadcrumbSession(home, terminal.id, folder, terminal.startedAt);
      if (id) return `${hermesDbPath(home)}#${id}`;
      return;
    }
    case "grok": {
      const found = await resolveGrokSession({ pane_id: pane, agent, agent_session: running.report ?? null });
      if (found) return found.grokDatabase ? null : found.path;
      return;
    }
    case "opencode": {
      // The core exposes the TUI's plugin report through the host. Its
      // "last seen" session, or just a title shared by several tabs, is a hint.
      const report = running.report ?? (kind === "herdr-core" ? (await agentGet(pane).catch(() => null))?.agent_session : null);
      const id = opencodeSessionOnScreen({ agent_session: report ?? null }), db = opencodeDatabasePath();
      if (id && db) return `${db}#${id}`;
      return;
    }
  }
}

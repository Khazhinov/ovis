import { afterAll, describe, expect, it, spyOn } from "bun:test";
import { appendFileSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ConversationTurn } from "../../../../packages/protocol/conversation.ts";
import type { PullRequestOverviewItem } from "../../../../packages/protocol/pull-request.ts";
import { indexPrsByWorkspace } from "../../../web/src/lib/useSidebarPullRequests.ts";
import type { RecognizedConversation } from "../../agents/common/conversation-shared.ts";
import { pane, roster } from "../browser/roster.test-helpers.ts";
import { extractPullRequestRefsFromTurns, readWorkspaceSessionPrRefs, recordState } from "./session-prs.ts";

describe("extractPullRequestRefsFromTurns", () => {
  it("extracts GitHub PR URLs from user and assistant text newest-first and deduplicates case-insensitively", () => {
    const turns: ConversationTurn[] = [
      {
        role: "user",
        ts: null,
        parts: [
          { kind: "text", text: "Check https://github.com/ovis-sh/ovis/pull/6923/files and https://github.com/ovis-sh/ovis/pull/6929#issuecomment-123." },
        ],
      },
      {
        role: "assistant",
        ts: null,
        parts: [
          { kind: "text", text: "Opened [PR #7004](https://github.com/ovis-sh/ovis/pull/7004) after https://github.com/Ovis-Sh/Ovis/pull/6923." },
        ],
      },
    ];

    expect(extractPullRequestRefsFromTurns(turns)).toEqual([
      { repo: "Ovis-Sh/Ovis", number: 6923 },
      { repo: "ovis-sh/ovis", number: 7004 },
      { repo: "ovis-sh/ovis", number: 6929 },
    ]);
  });

  it("extracts PR URLs from gh/pr-merge shell tool outputs while ignoring file-read tools like Read", () => {
    const turns: ConversationTurn[] = [
      {
        role: "assistant",
        ts: null,
        parts: [
          {
            kind: "tool",
            name: "Read",
            summary: "Read CHANGELOG.md",
            input: '{"path":"CHANGELOG.md"}',
            output: "See https://github.com/other/dep/pull/999 for details",
          },
          {
            kind: "tool",
            name: "Grep",
            summary: "Search docs",
            input: "pull/",
            output: "https://github.com/other/docs/pull/888",
          },
          {
            kind: "tool",
            name: "Bash",
            summary: "gh pr create",
            input: "gh pr create --title 'feat: x'",
            output: "https://github.com/ovis-sh/ovis/pull/7010\n",
          },
          {
            kind: "tool",
            name: "Bash",
            summary: "cat README.md",
            input: "cat README.md",
            output: "https://github.com/unrelated/repo/pull/555",
          },
        ],
      },
    ];

    expect(extractPullRequestRefsFromTurns(turns)).toEqual([
      { repo: "ovis-sh/ovis", number: 7010 },
    ]);
  });

  it("caps extracted PR references to maxCount", () => {
    const urls = Array.from({ length: 12 }, (_, idx) => `https://github.com/ovis-sh/ovis/pull/${idx + 1}`).join(" ");
    const turns: ConversationTurn[] = [
      { role: "assistant", ts: null, parts: [{ kind: "text", text: urls }] },
    ];
    const refs = extractPullRequestRefsFromTurns(turns, 5);
    expect(refs).toEqual([
      { repo: "ovis-sh/ovis", number: 12 },
      { repo: "ovis-sh/ovis", number: 11 },
      { repo: "ovis-sh/ovis", number: 10 },
      { repo: "ovis-sh/ovis", number: 9 },
      { repo: "ovis-sh/ovis", number: 8 },
    ]);
  });
});

describe("indexPrsByWorkspace", () => {
  it("indexes PRs under both primary workspace_id and linked_workspace_ids without duplicates", () => {
    const pr: PullRequestOverviewItem = {
      repo: "ovis-sh/ovis",
      repo_name: "ovis",
      host: "github",
      number: 7004,
      title: "feat(sidebar): show worktree PR list first",
      url: "https://github.com/ovis-sh/ovis/pull/7004",
      head_ref: "feat/worktree-pr-list-first",
      base_ref: "main",
      state: "open",
      draft: false,
      author: "devswha",
      checks_state: "pass",
      checks_label: "All checks passed",
      review_decision: null,
      workspace_id: "ws-worktree",
      linked_workspace_ids: ["ws-main-omo", "ws-worktree"],
      pane_id: "p1",
      repo_workspace_id: "ws-main-omo",
    };

    const byWs = indexPrsByWorkspace({ items: [pr], repos_checked: 1, cli_warning: null });
    expect(byWs.get("ws-worktree")).toEqual([pr]);
    expect(byWs.get("ws-main-omo")).toEqual([pr]);
  });
});

describe("readWorkspaceSessionPrRefs", () => {
  let made = 0;
  /** Panes of agents that no other test has asked about: what is kept of a pane is kept by its id. */
  const panes = (count: number) => { const ids = Array.from({ length: count }, () => `prs-${++made}`); return { ids, snapshot: roster(ids.map((id) => ({ ...pane(id, "t1", id), agent: "claude" }))) }; };
  /** What a conversation read from the file `1-2` says, in its first form or after the file was written over. */
  const says = (number: number, history = "1-2"): RecognizedConversation => ({
    source: "claude-transcript", turns: [{ role: "assistant", ts: null, parts: [{ kind: "text", text: `Opened https://github.com/ovis-sh/ovis/pull/${number}.` }] }],
    metadata: { model: null, reasoning_effort: null }, cursor: null, history_id: history, version: `v${number}`,
  });
  /** The file `1-2` in that state, last changed a minute ago. */
  const long = (state: string) => async () => ({ state, changedAt: Date.now() - 60_000, file: "1-2" });

  it("reads no conversation again whose file stands as it was read", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    const read = async () => { reads++; return says(8564); };
    const first = await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
    const again = await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
    expect(first.get("w1")).toEqual([{ repo: "ovis-sh/ovis", number: 8564 }]);
    expect(again).toEqual(first);
    expect(reads).toBe(1);
  });

  it("keeps it too where the file was written over since another reading of it: its id has more after the file's", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    const read = async () => { reads++; return says(8564, "1-2-5f0c"); };
    await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
    await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
    expect(reads).toBe(1);
  });

  it("reads it again when its file is another one, and tells what it says then", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    const read = async () => says(8000 + ++reads);
    await readWorkspaceSessionPrRefs(snapshot, read, long("as it was"));
    const grown = await readWorkspaceSessionPrRefs(snapshot, read, long("grown"));
    expect(grown.get("w1")).toEqual([{ repo: "ovis-sh/ovis", number: 8002 }]);
    expect(reads).toBe(2);
  });

  it("does not keep by its state a file that changed in the moment it was looked at", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    const read = async () => says(8000 + ++reads);
    // written over in that moment, it can have the length and the times it had at the look before
    const at = Date.now();
    const justChanged = async () => ({ state: "the same", changedAt: at, file: "1-2" });
    await readWorkspaceSessionPrRefs(snapshot, read, justChanged);
    const again = await readWorkspaceSessionPrRefs(snapshot, read, justChanged);
    expect(again.get("w1")).toEqual([{ repo: "ovis-sh/ovis", number: 8002 }]);
    expect(reads).toBe(2);
  });

  it("does not keep by a file's state a conversation that was read from another file", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    // the file 1-21 is not the file 1-2, and a conversation no file was read for has an id of another kind
    for (const history of ["1-21", "7-2", "unwritten:1-2"]) {
      const read = async () => { reads++; return says(9, history); };
      await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
      await readWorkspaceSessionPrRefs(snapshot, read, long("one"));
    }
    expect(reads).toBe(6);
  });

  it("still reads a conversation whose record is not named in time, with the time of its own that this has", async () => {
    const { snapshot } = panes(1);
    // it reads a file first, as a reader does: one whose time was over before would come too late
    const read = async () => { await Bun.file(import.meta.path).text(); return says(8); };
    const found = await readWorkspaceSessionPrRefs(snapshot, read, () => new Promise(() => {}));
    expect(found.get("w1")).toEqual([{ repo: "ovis-sh/ovis", number: 8 }]);
  });

  it("begins no pane once half a minute is over, tells what it has, and goes on from there at the next ask", async () => {
    const { ids, snapshot } = panes(20), real = performance.now.bind(performance);
    let ahead = 0;
    using _clock = spyOn(performance, "now").mockImplementation(() => real() + ahead);
    const begun: string[] = [];
    const read = async (id: string) => { begun.push(id); ahead += 2_500; return says(5); };
    const found = await readWorkspaceSessionPrRefs(snapshot, read);
    expect(begun.splice(0)).toEqual(ids.slice(0, 12));
    // those behind slow ones have their turn
    await readWorkspaceSessionPrRefs(snapshot, read);
    expect(begun).toEqual([...ids.slice(12), ...ids.slice(0, 4)]);
    expect(found.get("w1")).toEqual([{ repo: "ovis-sh/ovis", number: 5 }]);
  });

  it("reads at every ask a conversation that is followed in no file", async () => {
    const { snapshot } = panes(1);
    let reads = 0;
    const read = async () => { reads++; return says(7); };
    for (const stateOf of [async () => null, async () => { throw new Error("no record"); }, undefined]) {
      await readWorkspaceSessionPrRefs(snapshot, read, stateOf);
      await readWorkspaceSessionPrRefs(snapshot, read, stateOf);
    }
    expect(reads).toBe(6);
  });

  it("reads one pane at a time, and whoever else waits has a turn between two of them", async () => {
    const { ids, snapshot } = panes(3);
    const order: string[] = [];
    let open = 0, most = 0;
    const read = async (id: string) => {
      most = Math.max(most, ++open);
      order.push(id);
      if (id === ids[0]) setTimeout(() => order.push("somebody else"), 0);
      await Promise.resolve();
      open--;
      return says(9);
    };
    await readWorkspaceSessionPrRefs(snapshot, read);
    expect(most).toBe(1);
    expect(order).toEqual([ids[0]!, "somebody else", ids[1]!, ids[2]!]);
  });
});

describe("recordState", () => {
  const dir = mkdtempSync(join(tmpdir(), "session-prs-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("is the same for a file that stands, and another one once it grew or was written over at the same length", async () => {
    const path = join(dir, "record.jsonl");
    writeFileSync(path, "one line\n");
    utimesSync(path, 1_000, 1_000);
    const stood = await recordState(path);
    expect(await recordState(path)).toEqual(stood);
    writeFileSync(path, "ONE LINE\n");
    utimesSync(path, 2_000, 2_000);
    const over = await recordState(path);
    expect(over.state).not.toBe(stood.state);
    appendFileSync(path, "another\n");
    utimesSync(path, 2_000, 2_000);
    expect((await recordState(path)).state).not.toBe(over.state);
  });

  it("names the file as the id of a conversation read from it begins, and when it last changed", async () => {
    const path = join(dir, "named.jsonl");
    writeFileSync(path, "{}\n");
    const { dev, ino } = statSync(path);
    const { file, changedAt } = await recordState(path);
    expect(file).toBe(`${dev.toString(36)}-${ino.toString(36)}`);
    expect(Math.abs(Date.now() - changedAt)).toBeLessThan(60_000);
  });
});

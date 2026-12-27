import { expect, it } from "bun:test";
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pane } from "../protocol/v1.ts";
import { Chats } from "./chats.ts";
import { Rests } from "./rests.ts";
import type { Runtime } from "./runtime.ts";

it("reads no terminal for a proven name or end, but asks afresh for a resume and before input", async () => {
  const home = mkdtempSync(join(tmpdir(), "list-record-"));
  try {
    const row = (text: string): string => JSON.stringify({ type: "user", cwd: "/shop", uuid: crypto.randomUUID(), message: { content: text } }) + "\n";
    const a = join(home, "a.jsonl"), b = join(home, "b.jsonl"), fresh: boolean[] = [];
    writeFileSync(a, row("First reply"));
    writeFileSync(b, row("Other reply"));
    let path: string | null | undefined = a, screens = 0;
    const runtime = {
      state: async () => ({ agent: "claude", status: "working", mark: "1", since: 100 }),
      running: async () => ({ folder: "/shop", processes: [], session: null, held: (_agent: string, check: boolean) => { fresh.push(check); return path; } }),
      history: async () => { screens++; return ""; },
    } as unknown as Runtime;
    const chats = new Chats(runtime);
    expect(await chats.called("p")).toEqual({ record: a, title: "First reply" });
    const first = chats.selection("p");
    expect((await chats.last("p", false)).entries[0]).toMatchObject({ text: "First reply" });
    expect(screens).toBe(0);
    path = b;
    expect(await chats.hasLeft("p", first)).toBe(true);
    expect([screens, fresh.at(-1)]).toEqual([1, true]);
    expect(await chats.called("p")).toEqual({ record: b, title: "Other reply" });
    path = null;
    expect(await chats.called("p")).toBeNull();
    path = a;
    const other = row("After a fork");
    writeFileSync(b, other.slice(0, -1));
    renameSync(b, a);
    expect((await chats.last("p", false)).entries).toEqual([]);
    appendFileSync(a, "\n");
    expect((await chats.last("p", false)).entries[0]).toMatchObject({ text: "After a fork" });
    writeFileSync(a, "");
    expect((await chats.last("p", false)).entries).toEqual([]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

it("still reads a side chat before looking for a record of its own", async () => {
  let screens = 0, proofs = 0;
  const runtime = {
    state: async () => ({ agent: "codex", status: "working", mark: "1", since: 100 }),
    running: async () => ({ folder: "/nowhere", processes: [], session: null, held: () => { proofs++; return null; }, crowded: () => true }),
    history: async () => { screens++; return " Side chat  ×                               +  ›"; },
  } as unknown as Runtime;
  const chats = new Chats(runtime);
  expect(await chats.called("p")).toBeNull();
  expect([screens, proofs]).toEqual([1, 0]);
});

it("still checks for background work when the runtime supplies the start of this turn", async () => {
  const pane: Pane = { kind: "pane", id: "p", agent: { id: "claude", name: "Claude Code" }, status: "working", title: "Fix", folder: "/shop", since: 100 };
  const requests: boolean[][] = [];
  const chats = { last: async (_pane: string, work: boolean, words = true) => {
    requests.push([work, words]);
    return { entries: [], background: true, over: true };
  } };
  const rests = new Rests({ screen: async () => "" } as unknown as Runtime, chats as unknown as Chats);
  expect((await rests.of([pane], new Map()))[0]?.background).toBe(true);
  await rests.of([{ ...pane, status: "done" }], new Map());
  expect(requests).toEqual([[true, false], [true, true]]);
});

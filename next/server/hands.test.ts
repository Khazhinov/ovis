import { afterEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Chats } from "./chats.ts";
import { type Handed, Hands } from "./hands.ts";
import type { Runtime } from "./runtime.ts";

const open: string[] = [];
afterEach(() => { for (const all of open.splice(0)) rmSync(all, { recursive: true, force: true }); });
/** Collie with one agent after the other, whose terminals the test moves. */
function there() {
  const all = realpathSync(mkdtempSync(join(tmpdir(), "hands-"))), home = join(all, "ovis-collie"), state = join(all, "ovis"), shop = join(all, "shop"), record = join(all, "one.jsonl");
  open.push(all);
  for (const folder of [home, state, shop]) mkdirSync(folder);
  const panes = new Map<string, { id: string; terminal: string; status: string }>(), begun: { name: string; folder: string; text: string }[] = [], said: string[] = [];
  let handed: readonly Handed[] = [], isFree = true, session: string | null = "one";
  const now = { hears: true, says: "Two drafts are there." };
  const anew = (): Hands => {
    const hands = new Hands({ read: async () => ({ panes: [...panes.values()] }) } as unknown as Runtime, { last: async () => ({ entries: [{ type: "text", text: now.says }] }) } as unknown as Pick<Chats, "last">, {
      home, closed: [state], session: () => session, record: () => record, isFree: () => isFree, handed: () => handed, keep: (next) => { handed = next; return true; },
      say: async (text) => { if (now.hears) said.push(text); return now.hears; },
    });
    hands.starts = async ({ name, folder, text }) => { const id = `w${panes.size + 1}`; begun.push({ name, folder, text }); panes.set(id, { id, terminal: `t${id}`, status: "working" }); return id; };
    return hands;
  };
  return { all, home, state, shop, record, panes, begun, said, now, anew, hands: anew(), handed: () => handed, free: (is: boolean) => { isFree = is; }, goes: (to: string | null) => { session = to; } };
}
const work = (more: object = {}) => ({ name: "Homepage", agent: "claude", work: "Make two drafts", ...more });

it("begins an agent in the folder that was named, or in a new one of its own", async () => {
  const { hands, shop, all, begun, handed } = there();
  await hands.take(work({ folder: shop }));
  await hands.take(work({ name: "가게 홈페이지" }));
  await hands.take(work({ name: "가게 홈페이지" }));
  expect(begun.map(({ folder }) => folder)).toEqual([shop, join(all, "ovis-collie-work/가게-홈페이지"), join(all, "ovis-collie-work/가게-홈페이지-2")]);
  expect([existsSync(begun[2]!.folder), begun[0]!.text, handed()[0]]).toEqual([true, "Make two drafts", expect.objectContaining({ pane: "w3", terminal: "tw3", conversation: "one", works: true })]);
});

it.skipIf(process.platform === "win32")("sends none where Collie's own notes are, nor where something is closed to it, by whatever way", async () => {
  const { hands, all, home, state, begun } = there();
  mkdirSync(join(home, "in"));
  mkdirSync(join(all, "shop/.ssh"));
  symlinkSync(state, join(all, "state"));
  for (const folder of [home, join(home, "in"), all, state, join(all, "state"), join(all, "shop/.ssh"), join(all, "shop/../ovis"), "/", "shop", join(all, "none"), ""]) await expect(hands.take(work({ folder }))).rejects.toThrow(/folder/);
  for (const more of [{ agent: "sh" }, { work: " " }, { name: "" }, { permission: "all" }]) await expect(hands.take(work(more))).rejects.toThrow("no work to hand on");
  expect(begun).toEqual([]);
});

it("tells once that one is done, when Collie is free, and only in the conversation that handed it on", async () => {
  const { hands, panes, said, free, goes, handed } = there();
  await hands.take(work());
  panes.get("w1")!.status = "idle";
  await hands.look();
  expect(said).toEqual([]);
  free(false);
  panes.get("w1")!.status = "done";
  await hands.look();
  goes("two");
  free(true);
  await hands.look();
  expect(said).toEqual([]);
  goes("one");
  await Promise.all([hands.look(), hands.look()]);
  await hands.look();
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/^\[Ovis [0-9a-f]{8}\] Homepage is done, in .*not the person's.*\n\nTwo drafts are there\.$/s);
  // it goes on, as somebody spoke to it, and they see it to its end
  panes.get("w1")!.status = "working";
  await hands.look();
  panes.get("w1")!.status = "idle";
  await hands.look();
  expect([said.length, handed()[0]!.news]).toEqual([2, undefined]);
});

it("loses no news and tells none twice where Ovis ends in the middle", async () => {
  const { hands, panes, said, now, anew, handed, record } = there();
  await hands.take(work());
  panes.get("w1")!.status = "done";
  now.hears = false;
  await hands.look();
  const { id } = handed()[0]!.news!;
  // it went in, and the one that said it could not write that down any more
  writeFileSync(record, `{"content":"[Ovis ${id}] Homepage is done"}\n`);
  now.hears = true;
  await anew().look();
  expect([said, handed()[0]!.news]).toEqual([[], undefined]);
});

it("takes another terminal in the same place for none of its own, and four at once for enough", async () => {
  const { hands, panes, said, handed } = there();
  for (let n = 0; n < 4; n += 1) await hands.take(work({ name: `Work ${n}` }));
  await expect(hands.take(work())).rejects.toThrow("4 are at work");
  panes.set("w1", { id: "w1", terminal: "another", status: "done" });
  await hands.look();
  expect([said.length, handed().at(-1)!.gone]).toEqual([1, true]);
  expect(said[0]).toContain("Work 0 is gone");
  await hands.take(work());
});

import { expect, it } from "bun:test";
import type { Agent, Claim, Records } from "../agents/agent.ts";
import { AGENTS } from "../agents/index.ts";
import type { Status } from "../protocol/v1.ts";
import { Chats, nameOf } from "./chats.ts";
import { Questions } from "./questions.ts";
import { Receipts } from "./receipts.ts";
import type { Input, Runtime } from "./runtime.ts";
import { Talk } from "./talk.ts";
import { Turns } from "./turns.ts";

/** A tool prints the paths which the other panes are reading. The last three matches
 * are theirs, though all twelve of this pane's own last lines are still in sight. */
const home = "/shop";
const lines = (id: string): string[] => Array.from({ length: 12 }, (_, i) => `The ${id} shipment has its own address for route ${i}`);
const paths = (id: string): string[] => ["one", "two", "three"].map((part) => `${home}/packages/${id}/${part}/warehouse/inventory/manifest.md`);
const agents = AGENTS.filter((agent) => agent.records);

function trial(agent: Agent, count: number) {
  const all = Array.from({ length: count }, (_, i) => `${home}/order-${i}.jsonl`), [a, b] = all as [string, string];
  const shown = (file: string): string[] => file === a ? lines("alpha") : [`Work on ${file}`, ...paths(file)];
  const typed: [string, Input][] = [];
  let terminal = shown(a), proof: Claim, status: Status = "idle", pid = 1, calls = 0;
  const files: Records = {
    ...agent.records!, of: async () => all, mark: async () => "0",
    own: async () => proof,
    read: async (file) => { calls++; return { shown: shown(file), entries: [{ type: "text", text: file, at: 1, id: "1" }], before: null, after: "2" }; },
    about: async (file) => ({ folder: home, resume: file, title: file, at: 1 }),
  };
  const none = (): never => { throw new Error("Only reads and keys"); };
  const runtime: Runtime = {
    kind: "herdr-core", read: none, change: none, open: none, watched: none, seen: none,
    running: async () => ({ folder: home, session: null, processes: [{ pid, argv: [agent.id] }] }),
    state: async () => ({ agent: agent.id, mark: "1", since: null, status }),
    screen: async () => terminal.join("\n"), history: async () => terminal.join("\n"),
    type: async (pane, input) => { typed.push([pane, input]); throw new Error("A disputed conversation must receive no input"); },
  };
  const original = { ...agent };
  // Use the real record selection and delivery paths with deterministic controls.
  // The programs' individual escape sequences are tested with their recordings.
  Object.assign(agent, {
    records: files, input: () => "empty", written: () => "", stop: () => "esc",
    question: () => status === "blocked" ? { text: "Proceed?", about: null, many: false, write: false, options: [{ id: "yes", label: "Yes", detail: null }] } : null,
    press: () => ({ at: "yes", key: "y", last: true }),
    models: { list: async () => [{ id: "small", name: "Small", usual: null, efforts: [] }], change: () => ({ words: "/model small", done: /Model: small/ }) },
  } satisfies Partial<Agent>);
  return {
    a, b, typed, runtime, calls: () => calls, state: (next: Status) => { status = next; }, prove: (file?: Claim) => { proof = file; },
    quote: () => { terminal = [...shown(a), ...all.slice(1).flatMap(paths)]; },
    resume: () => { terminal = shown(b); }, restart: () => { pid++; }, restore: () => {
      for (const key of ["question", "press", "input", "written", "models", "stop"] as const) if (!(key in original)) delete agent[key];
      Object.assign(agent, original);
    },
  };
}

for (const agent of agents) {
  it(`${agent.id} keeps the conversation its process names even at rest, and changes immediately with it`, async () => {
    const t = trial(agent, 3);
    try {
      const chats = new Chats(t.runtime);
      t.prove(t.a);
      t.quote();
      for (const at of [chats, new Chats(t.runtime)]) {
        expect((await at.find("p")).chat).toMatchObject({ record: t.a, sure: true });
        expect((await at.called("p"))?.record).toBe(t.a);
        expect((await at.last("p", false)).entries[0]).toMatchObject({ text: t.a });
      }
      t.state("working");
      t.prove(t.b);
      expect((await chats.find("p")).chat).toMatchObject({ record: t.b, sure: true });
      t.prove({ begun: t.a });
      expect(await chats.read("p")).toMatchObject({ entries: [], conversation: nameOf(t.a) });
      t.prove({ begun: t.b });
      expect(await chats.hasLeft("p", nameOf(t.a))).toBe(true);
      t.prove(t.a);
      expect((await chats.find("p")).chat?.record).toBe(t.a);
      expect(t.calls()).toBeLessThan(6);
    } finally { t.restore(); }
  });

  for (const count of [2, 3, 10]) it(`${agent.id}: a quote in one of ${count} panes cannot read or send as another even after a host restart`, async () => {
    const t = trial(agent, count);
    try {
      const chats = new Chats(t.runtime);
      expect((await chats.find("p")).chat?.record).toBe(t.a);
      t.quote();
      for (const at of [chats, new Chats(t.runtime)]) {
        const view = await at.find("p");
        expect(view.chat?.sure).not.toBe(true);
        expect(view.chat?.record ?? t.a).toBe(t.a);
        expect(await at.called("p")).toBeNull();
        expect((await at.last("p", false)).entries).toEqual([]);
        const questions = new Questions(t.runtime, at), talk = new Talk(t.runtime, questions, at, new Receipts(null), new Turns());
        // A, the tempting B, no known conversation, a model change, an answer and two stops.
        const conversation = nameOf(t.a);
        t.state("idle");
        const request = () => crypto.randomUUID();
        for (const target of [conversation, nameOf(t.b), null]) {
          const out = await talk.message("p", { request: request(), text: "ship it", conversation: target, files: [] });
          expect(out.result).toBe("refused");
        }
        const program = (await at.program("p"))!;
        expect((await talk.model("p", { request: request(), program, conversation, model: "small" })).result).toBe("refused");
        t.state("blocked");
        const question = (await questions.look("p"))!.question!.id;
        questions.shownFor = () => 1_000;
        expect((await talk.answer("p", { request: request(), conversation, question, options: ["yes"], text: null })).result).toBe("refused");
        t.state("working");
        for (const target of [conversation, nameOf(t.b)]) {
          expect((await talk.stop("p", { request: request(), conversation: target })).result).toBe("refused");
        }
        expect(t.typed).toEqual([]);
      }
      t.restart();
      t.resume();
      expect((await chats.find("p")).chat).toMatchObject({ record: t.b, sure: true });
    } finally { t.restore(); }
  });
}

it("rejects the last write if the foreground program has gone or changed, even with the same file name", async () => {
  const t = trial(agents[0]!, 2);
  try {
    const chats = new Chats(t.runtime);
    t.prove(t.a);
    const { conversation } = (await chats.find("p")).chat!, before = t.runtime.state;
    t.runtime.state = async () => null;
    expect(await chats.hasLeft("p", conversation!)).toBe(true);
    t.runtime.state = async () => ({ agent: "dsh-tui", status: "idle", mark: "", since: null });
    expect(await chats.hasLeft("p", conversation!)).toBe(true);
    t.runtime.state = before;
    t.restart();
    expect(await chats.hasLeft("p", conversation!)).toBe(true);
    t.prove();
    expect(await chats.hasLeft("p", conversation!)).toBe(true);
  } finally { t.restore(); }
});

it("a late proof cannot approve a write after a newer look saw another selection in the meantime", async () => {
  const t = trial(agents[0]!, 2);
  try {
    const chats = new Chats(t.runtime);
    t.prove(t.a);
    const { conversation } = (await chats.find("p")).chat!;
    const entered = Promise.withResolvers<void>(), resume = Promise.withResolvers<string>();
    let first = true;
    agents[0]!.records!.own = async () => {
      if (!first) return t.b;
      first = false;
      entered.resolve();
      return resume.promise;
    };
    const left = chats.hasLeft("p", conversation!);
    await entered.promise;
    expect((await chats.find("p")).chat?.record).toBe(t.b);
    resume.resolve(t.a);
    expect(await left).toBe(true);
    expect(chats.selection("p")).toBe(nameOf(t.b));
  } finally { t.restore(); }
});

import { afterAll, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fc } from "../../protocol/property.test-helpers.ts";
import type { Task } from "../../wire/v1.ts";
import { agentOf } from "../index.ts";
import type { Json } from "../jsonl.ts";

const folder = mkdtempSync(join(tmpdir(), "omo-jobs-")), records = agentOf("omo")!.records!;
afterAll(() => { rmSync(folder, { recursive: true }); });
const T0 = Date.parse("2026-12-24T03:00:00Z");

type Kind = "command" | "monitor" | "cell" | "helper";
type Ended = "done" | "failed" | "cancelled" | "unknown";
/**
 * What goes on behind an OmO, as it knows that itself. `asked`: what it was started for. `seen`: when it stood in a list last.
 * `gone`: its program is, or it is another conversation's. `made`: as the lists have it, also where it began anew since. `said` and
 * `told`: when a tool said that it began, and somebody how it ended.
 */
interface Job { kind: Kind; id: string; asked: string; made: number; began: number; ended: number | null; how: Ended; seen: number; gone?: true; said: number; told: number | null }
/** Where OmO keeps each kind, what its names look like, and what a list of Ovis has for it. */
const KEPT: Readonly<Record<Kind, { source: string; id: (n: number) => string; as: Task["kind"] }>> = {
  command: { source: "terminal-background-sessions", id: (n) => `bash_${n}`, as: "command" }, monitor: { source: "terminal-monitors", id: (n) => `mon_${String(n).padStart(8, "A")}`, as: "monitor" },
  cell: { source: "senpi-codemode", id: (n) => `cell-${n}`, as: "command" }, helper: { source: "senpi-task", id: (n) => `st_${n.toString(16).padStart(8, "0")}`, as: "helper" },
};
/** How OmO says that a command ended, and a cell, and a helper; "exited" where it does not know how itself. */
const WORDS: Readonly<Record<Ended, readonly [command: string[], cell: string, helper: string]>> = {
  done: [["completed (exit code 0)"], "completed", "completed"], failed: [["exited_3 (exit code 3)", "completed (exit code 3)", "timed_out", "start_error: no such file"], "was killed at the 600s hard limit", "error"], cancelled: [["killed", "signal_SIGTERM"], "cancelled", "cancelled"], unknown: [["exited"], "", ""],
};

/** An OmO that writes its record as 5.1.195 does: each time something begins or ends all that goes on, by name, and what tells its model how one ended, or nothing. */
class Omo {
  jobs: Job[] = [];
  lines: Json[] = [{ type: "session", version: 3, id: "s0", timestamp: new Date(T0).toISOString(), cwd: "/shop" }];
  /** When the program that runs now began. */
  since = 0;
  #now = T0;
  #calls = 0;
  /** A graph of helpers goes on, of which a list says only that it does. */
  graph = false;
  /** Its last list is one of the program before it. */
  isOld = false;
  /** What each program counts from 1 on, and what is never counted anew. */
  #own = 0;
  #all = 0;
  #write(line: Json): void { this.lines.push({ id: `l${this.lines.length}`, parentId: this.lines.length > 0 ? `l${this.lines.length - 1}` : null, timestamp: new Date(this.#now).toISOString(), ...line }); }
  tick(seconds = 1): number { return this.#now += seconds * 1_000; }
  message(message: Json): void { this.#write({ type: "message", message }); }
  /** What a tool answers. `isIn`: a cell of code called it. */
  #answer(toolName: string, args: Json, text: string, details: Json = {}, isIn = false): void {
    if (isIn) return this.#answer("eval", { code: "…" }, text, { toolCalls: [{ name: "read", args: {}, resultPreview: "status: killed" }, { name: toolName, args, resultPreview: text }] });
    const toolCallId = `functions.${toolName}:${this.#calls++}`;
    this.message({ role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", id: toolCallId, name: toolName, arguments: args }] });
    this.message({ role: "toolResult", toolCallId, toolName, content: [{ type: "text", text }], details });
  }
  #notice(customType: string, content: string, details: Json = {}): void { this.#write({ type: "custom_message", customType, display: false, content: `<system-reminder>${content}</system-reminder>`, details }); }
  /** What its monitors tell, one of which has nothing to do with these. A wake that is too long is cut, and stands whole beside that. */
  #monitored(asked: string, says: string, kinds: string[]): void {
    const text = `Monitor event(Others): watcher killed\nMonitor event(${asked}): ${says}`, monitors = [{ id: "bash_77", description: "Others", eventCount: 1, kinds: ["line"] }, { id: "bash_78", description: asked, eventCount: 2, kinds }];
    if (this.#calls % 2) this.#notice("senpi-monitor:notification", `${text.slice(0, 50)}\n[Shortened; full text in session message details.fullWakeText.]`, { monitors, fullWakeText: text }); else this.#notice("senpi-monitor:notification", text, { monitors });
  }
  #list(isRestoring = false, but?: Job): void {
    if (!isRestoring) for (const job of this.jobs) if (job.ended === null) if (job.gone) job.ended = this.#now; else job.seen = this.#now;
    const of = (...kinds: Kind[]): Json[] => kinds.flatMap((kind) => {
      const items = this.jobs.filter((job) => job.kind === kind && job.ended === null && job !== but).map(({ id, asked, made }) => ({ id, label: asked, startedAt: new Date(made).toISOString() })).sort((a, b) => a.id < b.id ? -1 : 1);
      return items.length > 0 ? [{ source: KEPT[kind].source, activeCount: items.length, items }] : [];
    });
    const childSources = [...of("helper"), ...this.graph ? [{ source: "omo-dag", activeCount: 1 }] : []], children = childSources.reduce((sum, { activeCount }) => sum + Number(activeCount), 0);
    this.isOld = isRestoring;
    this.#write({ type: "custom", customType: "session-lifecycle", data: { sessionId: this.lines[0]!["id"], state: "running", persisted: true, restoring: isRestoring, runActive: true, since: new Date(T0).toISOString(), waitingOn: { children, background: of("command", "monitor", "cell"), human: [], ...children > 0 && { childSources } } } });
  }
  start(kind: Kind, asked: string): void {
    const began = this.tick(), id = KEPT[kind].id(kind === "command" || kind === "cell" ? ++this.#own : ++this.#all);
    this.jobs.push({ kind, id, asked, made: began, began, ended: null, how: "unknown", seen: 0, said: began + 1_000, told: null });
    this.#list();
    this.tick();
    if (kind === "helper") this.#answer("task", { task_summary: asked, prompt: "…" }, "started", { task_id: id, name: id, status: "running", task_summary: asked, run_in_background: true });
    else if (kind === "cell") this.#answer("eval", { summary: asked, code: "…" }, `Eval cell ${id} detached.`);
    else this.#answer(kind === "command" ? "bash" : "monitor", { command: asked }, `${kind === "command" ? "Command running in background" : "Monitor started"} with ID: ${id}`, {}, true);
  }
  /** Between two of its helpers a graph goes on alone. */
  turns(): void { this.tick(); this.graph = !this.graph; this.#list(); }
  /** Somebody asks after one, or it tells something on its way. */
  look({ kind, id, asked }: Job, isIn: boolean): void {
    this.tick();
    if (kind === "monitor") this.#monitored(asked, "watcher completed the first of 3", ["line"]);
    else if (kind === "command" && isIn) this.#notice("senpi-terminal:notification", `Background terminal session ${id} (${asked}: echo Background terminal session ${id} finished: killed) has been running for 30m.`);
    else if (kind === "command") this.#answer("bash_output", { bash_id: id }, "status: running\nstatus: killed", {}, this.#calls % 2 > 0);
    else if (kind === "helper") this.#answer("task_send", { to: id }, "", { kind: "steered", task_id: id, status: "running" });
  }
  /** `told`: by whom it is said how. The list may say before that or after it that it is over. */
  end(job: Job, how: Ended, told: "nobody" | "notice" | "asked" | "stopped", isFirst: boolean, isIn: boolean): void {
    const says = (): void => {
      this.tick();
      const { id, asked, kind } = job, [all, cell, helper] = WORDS[how], words = all[this.#calls % all.length]!, isShell = kind === "command" || kind === "monitor";
      if (told === "nobody" || (how === "unknown" && !isShell)) return;
      // a notice of a monitor does not tell apart two that were started for the same
      const isTold = kind !== "monitor" || told === "stopped" || !this.jobs.some((one) => one !== job && one.kind === kind && one.asked === asked && (one.ended === null || one.how === "unknown"));
      if (isTold) job.how = told === "stopped" && isShell ? "cancelled" : how;
      if (isFirst && isTold) job.ended = this.#now;
      job.told = this.#now;
      if (kind === "helper") this.#write({ type: "custom_message", customType: "omo-senpi:wake", display: false, content: "…", details: [{ customType: "senpi-task.completion", details: [{ task_id: id, name: id, category: "quick", status: helper, final_response: `This came of ${asked}` }] }] });
      else if (kind === "cell") this.#notice("senpi-codemode:notification", `Detached eval cell ${id} (js) ${cell}.\nBackground terminal session ${id} finished: killed`);
      else if (told === "stopped") this.#answer("kill_bash", { bash_id: id }, `Killed ${id}.`, {}, isIn);
      // it goes there by the number of its command, and by what it was started for
      else if (kind === "monitor") this.#monitored(asked, `watcher ran\nwatcher ${words}`, ["line", "summary"]);
      else if (told === "asked") this.#answer("bash_output", { bash_id: id }, `status: ${words.replace(/ \(exit code (\d)\)/, " exit_code: $1")}\nBackground terminal session ${id} finished: signal_SIGKILL`, {}, isIn);
      else this.#notice("senpi-terminal:notification", `Background terminal session ${id} finished: ${words}.\nFinal output:\nstatus: killed`);
    };
    if (isFirst) says();
    this.tick();
    job.ended ??= this.#now;
    this.#list();
    if (!isFirst) says();
  }
  /** A helper that had ended goes on with a message. That stands in a list before the tool says so, or only in the next but one after that. */
  revive(job: Job, isLate: boolean): void {
    this.jobs.splice(this.jobs.indexOf(job), 1);
    this.jobs.push(job);
    const isTold = job.told !== null;
    Object.assign(job, { began: this.tick(), ended: null, how: "unknown", told: null });
    if (!isLate) { this.#list(); this.tick(); }
    // by the calls alone one of which nobody said that it had ended has run all the time
    if (isTold) job.said = this.#now;
    this.#answer("task_send", { to: job.id }, "", { kind: "revived", task_id: job.id });
    if (!isLate) return;
    for (const but of [job, undefined]) { this.tick(); this.#list(false, but); }
  }
  talk(n: number): void { for (let i = 0; i < n; i++) { this.tick(); this.message(i % 2 ? { role: "assistant", stopReason: "stop", content: [{ type: "text", text: `Answer ${i}` }] } : { role: "user", content: `Question ${i}` }); } }
  /** The next program takes over the helpers that `stay`. It lists what goes on once it has taken up all, and before that at most what the one before it had. */
  restart(stay: boolean, isQuick: boolean): void {
    this.since = this.tick(60);
    this.#own = 0;
    this.graph &&= stay;
    for (const job of this.jobs) if (job.ended === null && !(stay && job.kind === "helper")) job.gone = true;
    this.tick();
    this.#list(!isQuick);
  }
  /** Goes on in a copy of the conversation, with the lists of the other one in it, and nothing of what goes on there. Of its helpers the calls tell still. */
  fork(): void {
    this.tick();
    this.lines = [{ ...this.lines[0], id: `s${this.#calls}.${this.lines.length}` }, ...this.lines.slice(1)];
    this.jobs = this.jobs.filter(({ kind }) => kind === "helper").map((job) => ({ ...job, began: job.said, seen: job.said, ended: job.told, how: job.told === null ? "unknown" : job.how, gone: true }));
    this.#own = 0;
    this.graph = false;
    this.isOld = false;
  }
  /** So many go on, a graph by its helpers, as long as it has some. */
  get count(): number { const runs = this.jobs.filter(({ ended }) => ended === null), helpers = runs.filter(({ kind }) => kind === "helper").length; return runs.length - helpers + (helpers || Number(this.graph)); }
  /** All that goes on, the newest first, and then what ended last. */
  get list(): unknown[] {
    const all = this.jobs.toReversed().map((job) => job.ended === null && job.seen < this.since ? { ...job, ended: this.since, how: "lost" } : job), runs = all.filter(({ ended }) => ended === null), over = all.filter(({ ended }) => ended !== null).sort((a, b) => b.ended! - a.ended!).slice(0, 10);
    return [...runs, ...over].map(({ kind, asked, began, ended, how }) => [asked.split("\n")[0], KEPT[kind].as, ended === null ? "runs" : how, began, ended]);
  }
}
const listed = (tasks: readonly Task[]): unknown[] => tasks.map(({ title, kind, state, began, ended }) => [title, kind, state, began, ended]);

type Step = { start: Kind; asked: string } | { end: number; how: Ended; told: "nobody" | "notice" | "asked" | "stopped"; isFirst: boolean; isIn: boolean } | { look: number; isIn: boolean } | { revive: number; isLate: boolean } | { talk: number } | { graph: true } | { fork: true } | { stay: boolean; isQuick: boolean };
const kind = fc.constantFrom<Kind>("command", "monitor", "cell", "helper"), how = fc.constantFrom<Ended>("done", "failed", "cancelled", "unknown"), asked = fc.tuple(fc.constantFrom("make test", "Find where the orders are kept", "빌드 감시", "npm run dev -- --port 80"), fc.nat(1)).map(([words, n]) => `${words} #${n}`);
const step: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: fc.record({ start: kind, asked }), weight: 4 }, { arbitrary: fc.record({ end: fc.nat(9), how, told: fc.constantFrom("nobody", "notice", "asked", "stopped"), isFirst: fc.boolean(), isIn: fc.boolean() }), weight: 4 },
  { arbitrary: fc.record({ look: fc.nat(9), isIn: fc.boolean() }), weight: 1 }, { arbitrary: fc.record({ revive: fc.nat(9), isLate: fc.boolean() }), weight: 1 }, { arbitrary: fc.record({ talk: fc.nat(60) }), weight: 1 }, { arbitrary: fc.constantFrom<Step>({ graph: true }, { fork: true }), weight: 1 }, { arbitrary: fc.record({ stay: fc.boolean(), isQuick: fc.boolean() }), weight: 1 },
);
const steps = fc.array(step, { minLength: 1, maxLength: 24 });
function run(omo: Omo, step: Step): void {
  // a command may have several lines
  if ("start" in step) return omo.start(step.start, step.start === "command" ? `${step.asked}\nmake docs` : step.asked);
  if ("talk" in step) return omo.talk(step.talk);
  if ("graph" in step) return omo.turns();
  if ("fork" in step) return omo.fork();
  if ("revive" in step) { const over = omo.jobs.filter(({ kind, ended, gone }) => kind === "helper" && ended !== null && !gone), job = over[step.revive % over.length]; if (job) omo.revive(job, step.isLate); return; }
  if ("stay" in step) return omo.restart(step.stay, step.isQuick);
  const going = omo.jobs.filter(({ ended, gone }) => ended === null && !gone), job = going[("look" in step ? step.look : step.end) % going.length];
  if (job && "look" in step) omo.look(job, step.isIn); else if (job && "end" in step) omo.end(job, step.how, step.told, step.isFirst, step.isIn);
}
const inLines = (lines: readonly Json[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join("");

test("what the list says of a job behind an OmO is what OmO's own record says of it, by name, state and order, and none stays that OmO no longer runs (#6815)", async () => {
  await fc.assert(fc.asyncProperty(steps, fc.nat(24), async (all, cut) => {
    const omo = new Omo();
    let told = 0, file = "", whose: unknown;
    for (const [at, step] of all.entries()) {
      run(omo, step);
      // a copy of it is another record
      if (whose !== omo.lines[0]!["id"]) [told, file, whose] = [0, join(folder, `${Bun.randomUUIDv7()}.jsonl`), omo.lines[0]!["id"]];
      // somebody has looked before too, and reads only what is new
      if (at !== cut && at !== all.length - 1) continue;
      appendFileSync(file, inLines(omo.lines.slice(told)));
      told = omo.lines.length;
      const work = await records.work!(file, true);
      expect(listed(work.tasks(omo.since))).toEqual(omo.list);
      // and so is the number beside its pane
      if (!omo.isOld && work.activity?.count !== undefined) expect(work.activity.count).toBe(omo.count);
    }
  }), { examples: [
    [[{ start: "command", asked: "make test" }], 0], [[{ start: "command", asked: "make test" }, { end: 0, how: "done", told: "nobody", isFirst: false, isIn: false }], 0],
    [[{ start: "command", asked: "make test" }, { stay: false, isQuick: true }, { start: "command", asked: "make docs" }], 1],
    [[{ start: "command", asked: "make test" }, { start: "helper", asked: "Mend the till" }, { fork: true }, { start: "command", asked: "make docs" }], 2],
    ...[true, false].map((isLate): [Step[], number] => [[{ start: "helper", asked: "Mend the till" }, { end: 0, how: "done", told: "notice", isFirst: false, isIn: false }, { revive: 0, isLate }], 1]),
    // a helper that the next program took over gets a message, and two monitors were started for the same
    [[{ start: "helper", asked: "Mend the till" }, { stay: true, isQuick: true }, { look: 0, isIn: false }], 0],
    [[{ start: "monitor", asked: "ready" }, { start: "monitor", asked: "ready" }, { end: 0, how: "failed", told: "notice", isFirst: false, isIn: false }], 0],
    [[{ start: "monitor", asked: "ready" }, { end: 0, how: "done", told: "notice", isFirst: false, isIn: false }, { start: "monitor", asked: "ready" }, { end: 0, how: "failed", told: "notice", isFirst: false, isIn: false }], 0],
  ] });
  // a list that has only some of them ends none, and has them in the order of their names
  const many = join(folder, "many.jsonl"), list = (items: number[], activeCount = items.length): Json => ({ type: "custom", customType: "session-lifecycle", timestamp: new Date(T0).toISOString(), data: { state: "running", waitingOn: { children: 0, background: [{ source: "terminal-background-sessions", activeCount, items: items.map((n) => ({ id: `bash_${n}`, label: `make ${n}`, startedAt: new Date(T0 + n).toISOString() })) }] } } });
  writeFileSync(many, inLines([list([10, 9]), list([10, 11], 40)]));
  expect((await records.work!(many, true)).tasks().map(({ title, state }) => [title, state])).toEqual([["make 11", "runs"], ["make 10", "runs"], ["make 9", "runs"]]);
  // a helper of an OmO that wrote no lists yet goes on in the first one of the next, and another one does not
  const older = join(folder, "older.jsonl"), says = (id: string): Json => ({ type: "message", timestamp: new Date(T0).toISOString(), message: { role: "toolResult", toolCallId: id, toolName: "task", content: [], details: { task_id: id, status: "running", task_summary: id.replace("st", "Mend") } } });
  writeFileSync(older, inLines([says("st_1"), says("st_2"), { type: "custom", customType: "session-lifecycle", timestamp: new Date(T0 + 9_000).toISOString(), data: { state: "running", waitingOn: { children: 1, background: [], childSources: [{ source: "senpi-task", activeCount: 1, items: [{ id: "st_1", label: "Mend_1", startedAt: new Date(T0 - 1_000).toISOString() }] }] } } }]));
  expect(listed((await records.work!(older, true)).tasks())).toEqual([["Mend_1", "helper", "runs", T0, null], ["Mend_2", "helper", "unknown", T0, T0 + 9_000]]);
  // one that was recorded
  const real = await records.work!(new URL("../../../apps/host/fixtures/omo-background-jobs.jsonl", import.meta.url).pathname, true);
  expect(real.tasks().map(({ title, kind, state }) => [title, kind, state])).toEqual([["make docs", "monitor", "unknown"], ["make lint", "monitor", "unknown"], ["make docs", "command", "unknown"], ["make test", "command", "unknown"], ["make test", "command", "done"]]);
});

test("a helper of an OmO that ended is called by what it was asked, however far back that stands, and by its name where nothing says that (#498)", async () => {
  await fc.assert(fc.asyncProperty(steps, async (all) => {
    const omo = new Omo(), file = join(folder, `${Bun.randomUUIDv7()}.jsonl`);
    for (const step of all) run(omo, step);
    writeFileSync(file, inLines(omo.lines));
    const notes = (await records.read(file))!.entries.flatMap((entry) => entry.type === "note" && entry.of === "task" ? [[entry.title, entry.text]] : []);
    expect(notes).toEqual(notes.map(([, text]) => [String(text).replace("This came of ", ""), text]));
    rmSync(file);
  }), { examples: [[[{ start: "helper", asked: "Find where the orders are kept" }, { talk: 60 }, { end: 0, how: "done", told: "notice", isFirst: false, isIn: false }]]] });
  // of one that began before all that is written here
  const file = join(folder, "alone.jsonl"), ends = (task: Json): Json => ({ type: "custom_message", customType: "omo-senpi:wake", timestamp: new Date(T0).toISOString(), display: false, content: "", details: { producerDetails: [{ customType: "senpi-task.completion", details: [{ status: "completed", final_response: "Done", ...task }] }] } });
  writeFileSync(file, inLines([{ type: "custom_message", customType: "senpi-task.send-outcome", timestamp: new Date(T0).toISOString(), display: false, content: "", details: { kind: "revived", task_id: "st_2" } }, ends({ task_id: "st_1", name: "scout" }), ends({ task_id: "st_2", name: "st_2", agent_type: "explore" }), ends({ task_id: "st_3", name: "st_3" })]));
  expect((await records.read(file))!.entries.map((entry) => entry.type === "note" && entry.title)).toEqual(["scout", "explore", "st_3"]);
});

import { existsSync } from "node:fs";
import { basename } from "node:path";
import * as z from "zod/mini";
import type { Agent, Records } from "../agents/agent.ts";
import { agentOf } from "../agents/index.ts";
import { type AllowsChange, type Answer, COLLIE, type ConversationChange, type Entry, type Message, type Question, type Receipt, type Stop } from "../protocol/v1.ts";
import { type Ask, Channel, NAME, type Place, type Reply, type Went } from "./channel.ts";
import { Chats, type Found, nameOf } from "./chats.ts";
import type { Begins } from "./counts.ts";
import { HAND_ON, Hands, newsIn, type Starts } from "./hands.ts";
import { type Look, Questions } from "./questions.ts";
import type { Receipts, Result } from "./receipts.ts";
import type { Found as Pane, Runtime, State } from "./runtime.ts";
import { Talk } from "./talk.ts";
import { settled } from "./writing.ts";

const NO = "The person said no to this. Do not do it another way: say what you wanted it for, or do something else.";

/** What its own tool for that asks, one after the other. */
const Several = z.object({ questions: z.array(z.object({
  question: z.string(), multiSelect: z.optional(z.boolean()), options: z._default(z.array(z.object({ label: z.string(), description: z.optional(z.string()) })), []),
})).check(z.minLength(1)) });

const told = (value: unknown): string => typeof value === "string" ? value : "";
const lines = (sign: string, text: string): string[] => text === "" ? [] : text.replace(/\n$/, "").split("\n").map((line) => `${sign}${line}`);
/** All of what it wants to do, which is never shortened: nobody says yes to what they could not read. What there are no words for here stands below by its name. */
function aboutOf({ tool, input, description }: Ask): Pick<Question, "about" | "command"> {
  const shown = new Set(tool === "Bash" && input["description"] === description ? ["description"] : []);
  const say = (...keys: string[]): string => { const key = keys.find((key) => typeof input[key] === "string" && input[key] !== ""); if (key === undefined) return ""; shown.add(key); return told(input[key]); };
  const all = (...said: string[]): string => [...said, ...Object.entries(input).filter(([key]) => !shown.has(key)).map(([key, value]) => `${key}: ${JSON.stringify(value)}`)].filter(Boolean).join("\n");
  if (tool === "Bash" && told(input["command"])) { const command = say("command"); return { about: all(description === command ? "" : told(description), command), command }; }
  if (tool === HAND_ON) { const work = say("work"), agent = say("agent"), name = say("name"), folder = say("folder"); return { about: all([`${name}: ${agent}`, folder].filter(Boolean).join("\n"), work) }; }
  if (tool === "WebFetch") { const prompt = say("prompt"), url = say("url"); return { about: all(prompt, url), command: url }; }
  if (tool === "WebSearch") return { about: all(say("query")) };
  if (told(input["file_path"]) || told(input["notebook_path"])) {
    const path = say("file_path", "notebook_path"), changes = [...lines("- ", say("old_string")), ...lines("+ ", say("new_string", "content", "new_source"))];
    if (typeof input["replace_all"] === "boolean") shown.add("replace_all");
    return { about: all(path, ...changes, input["replace_all"] === true ? "replace_all" : "") };
  }
  return { about: JSON.stringify(input, null, 1) };
}

/** Claude's record, and in it the answers that it has not, as their program ended in the middle of them: how far each came, and that it was cut there. */
const withHalves = (records: Records, channel: Channel): Records => ({
  ...records,
  mark: async (record) => `${await records.mark(record)} ${channel.halves.at(-1)?.at ?? ""}`,
  async read(record, from = {}) {
    const stretch = await records.read(record, from);
    if (!stretch) return null;
    // where it was cut stands in one page alone, and whoever has read on from there has it
    const entries = stretch.entries.map((entry): Entry => {
      const news = entry.type === "user" ? newsIn(entry.text) : null;
      return news && channel.isNews(news.id) ? { type: "note", id: entry.id, at: entry.at, of: "task", title: news.name, text: news.text, ...!news.isDone && { ended: "failed" } } : entry;
    }), since = "after" in from ? Number(from.after) - 1 : Number(stretch.before ?? -1), until = "before" in from && from.before !== undefined ? Number(from.before) : Infinity;
    for (const { run, session, at, place, text, line, stopped } of channel.halves) {
      if (session !== basename(record, ".jsonl") || place <= since || place > until) continue;
      // called as its line in the record will be, whose words take its place once that has an end
      const next = entries.findIndex((entry) => entry.at !== null && entry.at > at), id = line === undefined ? `half.${run}` : `${line}.0`;
      entries.splice(next < 0 ? entries.length : next, 0, ...text.trim() && !entries.some((entry) => entry.id === id) ? [{ type: "text" as const, id, at, text: settled(text) }] : [], { type: "note", id: `cut.${run}`, at, ...stopped ? { text: "Stopped", of: "stop" } : { text: "The answer was cut off here", of: "cut", failed: true } });
    }
    return { ...stretch, entries };
  },
});

/** One Collie: Claude without a screen (./channel.ts), with a folder, a memory and conversations of its own, and what it handed to other agents. `id`: that of its pane. */
class Collie {
  readonly channel: Channel;
  readonly hands: Hands;
  /** What is known of Claude where it has no screen: its record, and how it takes a file in. */
  readonly agent: Agent;

  constructor(readonly id: string, own: Runtime, place: Place, chats: Pick<Chats, "last">) {
    const channel = this.channel = new Channel(own, place), claude = agentOf("claude")!, { records } = claude;
    this.agent = { id: COLLIE, name: NAME, staysAtWork: true, ...records && { records: withHalves(records, channel) }, names: (path) => claude.names?.(path) ?? path, ...claude.aside && { aside: claude.aside }, commands: async () => [{ name: "clear", about: "Start a new conversation" }], tells: (_record, hear) => {
      hear(channel.words);
      return channel.follow((what) => { if (what === "words") hear(channel.words); });
    } };
    this.hands = new Hands(own, chats, {
      home: place.home, closed: place.closed, session: () => channel.session, record: async () => (await this.find()).chat?.record, isFree: () => channel.isFree, handed: () => channel.handed, keep: (handed) => channel.hands(handed), note: (handed) => channel.noteHands(handed),
      number: () => channel.number(),
      say: async (text, conversation) => { const went = await channel.say(text, undefined, conversation, true); return went === "all" || went === "part"; },
    });
    channel.calls = (input) => this.hands.take(input);
  }

  /** As the runtime would tell of its pane. */
  get pane(): Pane {
    const { id, channel } = this;
    return { kind: "pane", id, agent: { id: COLLIE, name: NAME }, status: channel.status, folder: channel.home, given: NAME, titled: null, terminal: `${id}.${channel.session}`, allows: { now: channel.allows, turn: channel.turn }, earlier: channel.earlier, hands: channel.handed.filter(({ works, conversation }) => works && conversation === channel.session).map(({ id, name, agent, pane }) => ({ id, name, agent, pane })) };
  }
  get state(): State { return { agent: COLLIE, status: this.channel.status, mark: this.channel.mark, since: null }; }
  get processes(): { pid: number; argv: string[] }[] { const { pid } = this.channel; return pid === null ? [] : [{ pid, argv: ["claude"] }]; }

  /** Which record is its own nobody has to guess: it says which conversation it is in. */
  async find(): Promise<Found> {
    const { session, home: folder } = this.channel, { processes } = this, records = this.agent.records!, found = { terminal: "", folder, processes, agent: this.agent, program: undefined };
    let record = this.channel.record;
    if (session !== null && !(record && existsSync(record))) {
      record = (await records.of({ folder, processes, session })).find((path) => basename(path, ".jsonl") === session);
      if (record && this.channel.session === session) this.channel.keep(session, record);
    }
    return record ? { ...found, chat: { conversation: nameOf(record), records, record, agrees: true, sure: true } } : { ...found, unsaid: true, chat: null };
  }

  /** The one question that is on the card: each request is one, or several one after the other. */
  asked(): { ask: Ask; question: Question; key: string | undefined; last: boolean } | null {
    const [ask] = this.channel.asks;
    if (!ask) return null;
    const { id, tool, asked } = ask, several = tool === "AskUserQuestion" ? Several.safeParse(ask.input).data?.questions : undefined;
    // each is answered by its words
    const all = several && new Set(several.map(({ question }) => question)).size === several.length ? several : undefined;
    const is = { kind: "question" as const, pane: this.id, asked };
    if (!all) return { ask, key: undefined, last: true, question: {
      ...is, id: `${this.id}:${id}`, text: `Allow ${tool}?`, tool, ...aboutOf(ask), many: false, write: false,
      options: [{ id: "yes", label: "Yes", detail: null }, { id: "no", label: "No", detail: null }],
    } };
    const at = Math.min(Object.keys(this.channel.given(id)).length, all.length - 1), { question: text, options, multiSelect } = all[at]!;
    return { ask, key: text, last: at === all.length - 1, question: {
      ...is, id: `${this.id}:${id}:${at}`, text, about: null, prose: true, many: multiSelect === true, write: true, ...all.length > 1 && { place: `${at + 1}/${all.length}` },
      options: options.map(({ label, description }, i) => ({ id: `${i + 1}`, label, detail: description ?? null })),
    } };
  }

  async answer({ question: id, options, text }: Answer, access?: AbortSignal): Promise<Result> {
    const now = this.asked();
    if (now?.question.id !== id) return { result: "gone", now: now?.question ?? null };
    access?.throwIfAborted();
    const { ask, key, last, question } = now, chosen = question.options.filter((option) => options.includes(option.id)), words = [...chosen.map(({ label }) => label), ...text?.trim() ? [text.trim()] : []];
    if (key === undefined) {
      const [one] = chosen;
      if (!one) return { result: "refused", why: "failed" };
      return this.#hand(ask, one.id === "yes" ? { behavior: "allow", updatedInput: ask.input } : { behavior: "deny", message: NO }, access);
    }
    if (words.length === 0) return { result: "refused", why: "failed" };
    const answers = { ...this.channel.given(ask.id), [key]: words.join(", ") };
    if (last) return this.#hand(ask, { behavior: "allow", updatedInput: { ...ask.input, answers } }, access);
    return this.channel.give(ask.id, answers) ? { result: "delivered" } : { result: "refused", why: "failed" };
  }
  async #hand(ask: Ask, response: Reply, access: AbortSignal | undefined): Promise<Result> {
    const went = await this.channel.answer(ask, response, access);
    return went === "gone" ? { result: "gone", now: null } : became(went);
  }
}

/**
 * Collie: a helper of Ovis's own, whom one talks to in the normal chat, and to all the rest of the server one more pane, of an
 * agent called Collie. `runtime` has the pane of each beside those of the PC's own one, and leaves out the workspaces they run
 * in. So the list, the record, the messages, the questions and Stop are those of every chat, and only what a terminal would
 * say is said by their channels here. Which one a pane is, `#of` alone says.
 */
export class Collies {
  readonly runtime: Runtime;
  readonly chats: Chats;
  readonly questions: Questions;
  readonly #all: ReadonlyMap<string, Collie>;

  /** `own`: the runtime of this PC. `place`: that of the first one, which `leave` lets go of for another Ovis. */
  constructor(own: Runtime, place: Place, private readonly leave = (): void => {}) {
    const of = this.#of, none = (): never => { throw new Error("Collie has no terminal of its own to look at or to type into"); };
    this.runtime = {
      ...own,
      read: async () => {
        const all = await own.read(), out = all.workspaces.filter(({ name, panes }) => this.runsIn(name, panes)), panes = new Set(out.flatMap(({ panes }) => panes)), tabs = new Set(out.flatMap(({ tabs }) => tabs)), ours = [...this.#all.values()];
        return {
          ...all, workspaces: all.workspaces.filter((workspace) => !out.includes(workspace)), tabs: all.tabs.filter(({ id }) => !tabs.has(id)),
          panes: [...all.panes.filter(({ id }) => !panes.has(id)), ...ours.map(({ pane }) => pane)],
          marks: new Map([...all.marks, ...ours.map(({ id, channel }) => [id, channel.mark] as const)]),
        };
      },
      state: async (pane) => of(pane)?.state ?? own.state(pane),
      running: async (pane) => { const one = of(pane); return one ? { folder: one.channel.home, processes: one.processes, session: one.channel.session } : own.running(pane); },
      screen: async (pane) => of(pane) ? "" : own.screen(pane),
      history: async (pane, lines) => of(pane) ? "" : own.history(pane, lines),
      watched: async (pane) => !of(pane) && await own.watched(pane),
      // the list keeps that itself
      seen: async (pane, since) => !of(pane) && await own.seen(pane, since),
      type: async (pane, input, access) => of(pane) ? none() : own.type(pane, input, access),
      open: async (pane, wanted, take) => of(pane) ? none() : own.open(pane, wanted, take),
    };
    const chats = this.chats = new CollieChats(this.runtime, of);
    this.questions = new CollieQuestions(this.runtime, chats, of);
    this.#all = new Map([[COLLIE, new Collie(COLLIE, own, place, chats)]]);
  }
  readonly #of = (pane: string): Collie | undefined => this.#all.get(pane);

  /** Who starts an agent for them, and from then on it is looked how those are that were started. */
  hands(starts: Starts): void { for (const { hands } of this.#all.values()) { hands.starts = starts; hands.begin(); } }

  /** The agent in this pane, called `id` there. */
  agentIn = (pane: string, id: string): Agent | undefined => this.#of(pane)?.agent ?? agentOf(id);
  /** Nobody is alerted of them: who talks to one sees what it asks, and in Work they stand nowhere. */
  isQuiet = (pane: string): boolean => this.#of(pane) !== undefined;
  /** Whether that is a workspace one of them runs in, for whoever else reads those of the runtime. */
  runsIn = (name: string, panes: readonly string[]): boolean => [...this.#all.values()].some(({ channel }) => channel.owns(name, panes));

  talk(...given: ConstructorParameters<typeof Talk>): Talk { return new CollieTalk(this.#of, given); }

  /** Calls `changed` whenever the pane of one has another status. */
  follow(changed: () => void): () => void {
    const ends = [...this.#all.values()].map(({ channel }) => channel.follow((what) => { if (what === "state") changed(); }));
    return () => { for (const end of ends) end(); };
  }
  /** Ends nothing that they do: they go on without Ovis, and the next one finds them, once this one writes nothing any more. */
  async stop(): Promise<void> { await Promise.all([...this.#all.values()].map(({ hands, channel }) => { hands.end(); return channel.close(); })); this.leave(); }
}
/** The Collie whose pane that is; undefined for any other pane. */
type Of = (pane: string) => Collie | undefined;

class CollieChats extends Chats {
  readonly #of: Of;
  constructor(runtime: Runtime, of: Of) { super(runtime); this.#of = of; }
  override find(pane: string, ...how: [said?: string, fresh?: boolean]): Promise<Found> { return this.#of(pane)?.find() ?? super.find(pane, ...how); }
}

/** What a Collie asks is told by its channel, and no dialog is read for it. */
class CollieQuestions extends Questions {
  readonly #of: Of;
  constructor(runtime: Runtime, chats: Chats, of: Of) { super(runtime, chats); this.#of = of; }
  override async look(pane: string): Promise<Look | null> {
    const one = this.#of(pane);
    return one ? { state: one.state, agent: undefined, screen: "", question: one.asked()?.question ?? null } : super.look(pane);
  }
  override settled(pane: string, known?: boolean): Promise<Look | null> { return this.#of(pane) ? this.look(pane) : super.settled(pane, known); }
}

/** Of a line of which only the beginning went in nobody knows yet whether it will be heard. */
const became = (went: Went): Result => went === "all" ? { result: "delivered" } : went === "part" ? { result: "unclear" } : { result: "refused", why: "failed" };

/** Hands on what is for a Collie to its channel, whose own order it goes in: Stop waits for nothing that is still to be said. */
class CollieTalk extends Talk {
  readonly #receipts: Receipts;
  readonly #writes: (pane: string) => void;
  constructor(private readonly of: Of, given: ConstructorParameters<typeof Talk>) {
    super(...given);
    const [, , , receipts, , writes = () => {}] = given;
    this.#receipts = receipts;
    this.#writes = writes;
  }

  #once(request: string, act: () => Promise<Result>, begins?: Begins): Promise<Receipt> {
    return this.#receipts.once(request, async () => {
      const ends = begins?.(), result = await act().catch((): Result => ({ result: "refused", why: "failed" }));
      ends?.(result);
      return result;
    });
  }

  override async views(pane: string): ReturnType<Talk["views"]> { return this.of(pane) ? { view: false } : super.views(pane); }
  override answer(pane: string, given: Answer, access?: AbortSignal, begins?: Begins): Promise<Receipt> {
    const one = this.of(pane);
    return one ? this.#once(given.request, () => one.answer(given, access), begins) : super.answer(pane, given, access, begins);
  }
  override message(pane: string, given: Message, access?: AbortSignal, begins?: Begins): Promise<Receipt> {
    const one = this.of(pane);
    return one ? this.#once(given.request, () => this.#say(one, given, access), begins) : super.message(pane, given, access, begins);
  }
  override async goOn(pane: string, given: Message): Promise<Result> {
    const one = this.of(pane);
    return !one ? super.goOn(pane, given) : one.channel.status === "working" ? { result: "refused", why: "working" } : this.#say(one, given);
  }
  override stop(pane: string, given: Stop, access?: AbortSignal, begins?: Begins): Promise<Receipt> {
    const one = this.of(pane);
    return one ? this.#once(given.request, async () => became(await one.channel.stop(access)), begins) : super.stop(pane, given, access, begins);
  }
  override allow(pane: string, { request, allows, turn }: AllowsChange, access?: AbortSignal): Promise<Receipt> {
    const one = this.of(pane);
    return !one ? super.allow(pane, { request, allows, turn }) : this.#once(request, async () => { access?.throwIfAborted(); return one.channel.allow(allows, turn) ? { result: "delivered" } : { result: "refused", why: "failed" }; });
  }
  override converse(pane: string, { request, to }: ConversationChange, access?: AbortSignal): Promise<Receipt> {
    const one = this.of(pane);
    return !one ? super.converse(pane, { request, to }) : this.#once(request, async () => {
      access?.throwIfAborted();
      return this.#moved(await one.channel.converse(to));
    });
  }
  // nothing of the sort is offered of an agent that says nothing of its models and its queue
  override model(...[pane, to, ...how]: Parameters<Talk["model"]>): Promise<Receipt> {
    return this.of(pane) ? this.#once(to.request, async () => ({ result: "refused", why: "no_input" })) : super.model(pane, to, ...how);
  }
  override now(...[pane, given, ...how]: Parameters<Talk["now"]>): Promise<Receipt> {
    return this.of(pane) ? this.#once(given.request, async () => ({ result: "delivered" })) : super.now(pane, given, ...how);
  }
  override async staysPut(...[pane, ...how]: Parameters<Talk["staysPut"]>): Promise<Result> { return this.of(pane) ? { result: "delivered" } : super.staysPut(pane, ...how); }

  #moved(went: Awaited<ReturnType<Channel["converse"]>>): Result { return went === "all" ? { result: "delivered" } : { result: "refused", why: went }; }
  async #say(one: Collie, { conversation, text, files }: Message, access?: AbortSignal): Promise<Result> {
    const { channel, agent } = one, said = [text.trimEnd(), ...files.map((line) => line.replace(/^(Image \d+: )?(.*)$/s, (_, number = "", path) => number + agent.names!(path)))].filter(Boolean).join("\n");
    if (!said) return { result: "refused", why: "failed" };
    if (channel.asks.length > 0) return { result: "refused", why: "question" };
    const isClear = text.trim() === "/clear";
    if (isClear && files.length > 0) return { result: "refused", why: "failed" };
    const { session } = channel, chat = conversation === undefined ? null : (await one.find()).chat;
    if (conversation != null && chat?.conversation !== conversation) return { result: "refused", why: "conversation" };
    const of = conversation == null ? conversation : session ?? undefined;
    // as the button does it, so nothing comes between it and the new conversation
    if (isClear) {
      access?.throwIfAborted();
      return this.#moved(channel.isOther(of) ? "conversation" : await channel.converse(null));
    }
    this.#writes(one.id);
    const went = await channel.say(said, access, of);
    return went === "all" || went === "part" || went === "none" ? became(went) : { result: "refused", why: went };
  }
}

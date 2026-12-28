/**
 * In which of the browsers of this PC Ovis opens its pages (installed-browsers.ts): the one that a person chose, else the one that the
 * PC took first, for as long as that is installed. Nobody chooses where OVIS_CHROME_PATH names one.
 *
 * Each has a profile of its own, so what was signed in to in one is there again once that one is chosen again. None takes over that of
 * another: they lock their cookies by keys of their own, and a newer one may leave there what an older one cannot read. The folder that
 * was there before there was a choice is the first one's, but where Edge has had it: it may stand signed in there with the account of the
 * computer, which Edge took over by itself before it was kept from that (headless-page.ts). That one stays as it is, and nobody uses it
 * any more.
 *
 * A page stays in the browser that it was opened in until it is closed: two of them may run at a time.
 *
 * One that does not start is tried once for each page that is asked for, and no other takes its place: that has other sign-ins, and an
 * agent would go on there signed out, with nobody told. Who asked is told its name instead, and a person chooses.
 *
 * Two Ovis that share a state folder share these profiles, too. A browser leaves one to the browser that has it (headless-page.ts), so
 * that the pages of the second do not open then, and its log says who has it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod/mini";
import type { BrowserChoice } from "../../../../next/protocol/v1.ts";
import { readStateDocument, type StateDocument, writeStateDocument } from "../../platform/state-document.ts";
import type { OpenPage } from "./controlled-page.ts";
import { AgentBrowser, type Starts } from "./headless-page.ts";
import { EDGE, HERE, type Installed, installedBrowsers, NAMED, nameOf, type Place } from "./installed-browsers.ts";

/** The folder of the first one's profile in Ovis's state folder. That of another, and of Edge, has its name behind it. */
export const AGENT_BROWSER_DIR = "agent-browser";
const FILE = "agent-browser.json";
/** What is installed is looked for again after so long, but at once where a page opens or somebody is about to choose: a panel is told with every word which one that would be. */
const LOOK_MS = 60_000;

/** Whether the profile there is one of Edge: in what a browser keeps of itself it has a part of that name. */
function isEdges(profile: string): boolean {
  try { return "edge" in (JSON.parse(readFileSync(join(profile, "Local State"), "utf8")) as object); } catch { return false; }
}

/** `first`: the one that has the folder without a name. */
const Kept = z.looseObject({ chosen: z.optional(z.nullable(z.string())), first: z.optional(z.string()) });

export class AgentBrowsers {
  private readonly file: string;
  private readonly browsers = new Map<string, Pick<AgentBrowser, "openPage">>();
  private kept: z.output<typeof Kept> = {};
  private damaged = false;
  private looked: { readonly at: number; readonly all: readonly Installed[] } = { at: -Infinity, all: [] };

  constructor(private readonly stateDir: string, private readonly place: Place = HERE, private readonly runs: (starts: () => Starts | undefined) => Pick<AgentBrowser, "openPage"> = (starts) => new AgentBrowser(starts)) {
    this.file = join(stateDir, FILE);
    let read: StateDocument;
    try { read = readStateDocument(this.file); } catch { read = { kind: "malformed" }; }
    if (read.kind === "missing") return;
    const { data } = Kept.safeParse(read.kind === "json" ? read.value : undefined);
    this.kept = data ?? {};
    this.damaged = !data;
  }

  /** Those that are installed, as they were LOOK_MS ago at most, or `now`. */
  private all(now = false): readonly Installed[] {
    if (now || Date.now() - this.looked.at > LOOK_MS) this.looked = { at: Date.now(), all: installedBrowsers(this.place) };
    return this.looked.all;
  }
  private first(all: readonly Installed[]): string | undefined { return this.kept.first ?? all[0]?.id; }
  private auto(all: readonly Installed[]): Installed | undefined { return all.find(({ id }) => id === this.kept.first) ?? all[0]; }
  private next(all: readonly Installed[]): Installed | undefined { return all.find(({ id }) => id === this.kept.chosen) ?? this.auto(all); }

  /** What is kept from now on, with which one is the first: that is so from the first time that it matters. */
  private keep(all: readonly Installed[], more: z.output<typeof Kept> = {}): void {
    const kept = { ...this.kept, first: this.first(all), ...more };
    writeStateDocument(this.file, JSON.stringify(kept), this.damaged);
    this.kept = kept;
    this.damaged = false;
  }

  /** That in which the next page opens, by its name. */
  opens(): string | undefined { return this.next(this.all())?.name; }

  /** `pages`: how many are open in the one of that name. */
  choice(pages: (name: string) => number): BrowserChoice {
    const all = this.all(true), fixed = this.place.env["OVIS_CHROME_PATH"], { chosen = null } = this.kept;
    if (fixed) return { browsers: [], chosen: null, auto: null, opens: null, fixed };
    return {
      browsers: [...all.map(({ id, name }) => ({ id, name, pages: pages(name) })), ...chosen === null || all.some(({ id }) => id === chosen) ? [] : [{ id: chosen, name: nameOf(chosen), gone: true as const }]],
      chosen, auto: this.auto(all)?.id ?? null, opens: this.next(all)?.id ?? null,
    };
  }

  /** The next page opens in that one, or with null in the one that the PC takes by itself. false: it is not there to choose. It fails where that cannot be kept. */
  choose(chosen: string | null): boolean {
    const all = this.all();
    if (this.place.env["OVIS_CHROME_PATH"] || chosen !== null && !all.some(({ id }) => id === chosen)) return false;
    this.keep(all, { chosen });
    return true;
  }

  /** That one, if it is there still. A folder of its own that it has begun is its own from then on, also once somebody has deleted the one without a name. */
  private starts(id: string): Starts | undefined {
    const all = this.all(), browser = all.find((one) => one.id === id);
    if (!browser) return undefined;
    const shared = join(this.stateDir, AGENT_BROWSER_DIR), own = `${shared}-${browser.name.toLowerCase()}`, first = this.first(all)!;
    // the one that OVIS_CHROME_PATH names may be the first one too, by another way
    const profile = browser.name === EDGE || (id !== first && browser.name !== nameOf(first)) || existsSync(own) || isEdges(shared) ? own : shared;
    return { ...browser, profile, anew: profile !== shared && id !== this.kept.chosen && existsSync(join(shared, "Local State")) };
  }

  readonly openPage: OpenPage = (events, options) => {
    const all = this.all(true), id = this.next(all)?.id ?? NAMED;
    // a page opens also where nothing can be written: the first one is the same again then
    if (id !== NAMED && !this.kept.first) try { this.keep(all); } catch (error) { console.warn(`Could not keep which browser is the first one: ${error instanceof Error ? error.message : String(error)}`); }
    const browser = this.browsers.get(id) ?? this.runs(() => this.starts(id));
    this.browsers.set(id, browser);
    return browser.openPage(events, options);
  };
}

import { Ellipsis, KeyRound, Monitor, SquareTerminal } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AgentCatalogRow } from "../protocol/settings-agents.ts";
import type { Agents, SignedOut } from "../protocol/v1.ts";
import { useAgentsWords } from "./agents-words.ts";
import { serviceOf } from "./allowance.ts";
import { get, useAnswer } from "./answer.ts";
import { beginWords as w } from "./begin-words.ts";
import { BTN, BTN_PRIMARY } from "./buttons.ts";
import { agentRuns, InstallButton, NotInstalled, useCatalog, useInstalls } from "./install.tsx";
import { later } from "./later.ts";
import type { ScreenProps } from "./main.tsx";
import { draftAt, ShortForm, toAgents } from "./new.tsx";
import { Mark } from "./parts.tsx";
import type { PcView } from "./pc.ts";
import { beginsFor } from "./pcs.ts";
import type { NewSpace } from "./screens/plus.tsx";
import { touch } from "./settings.ts";
import { isOwn } from "./way.ts";
import { t } from "./words.ts";

/** What the list has while no agent is anywhere, which leads to the same. */
export { FirstAgent, Phone } from "./first-rows.tsx";
const useSignIn = later(() => import("./signin.tsx"), "first");
/** Those that a PC can ask whether somebody is signed in with them (next/server/speaks-all.ts), and that sign in from here. They stand first among those that can be installed too. */
const FIRST = ["claude", "codex"];
/** So long the form waits for who is signed out, so that it need not change under whoever reads it. */
const SOON_MS = 1_000;
/** So often it is asked for an agent that has just been installed, until it can be started. */
const TRIES = 4, TRY_MS = 3_000;

/** How often somebody has closed what lay over this, and how often they came back to the page: they may have changed since what the PC says. `written`: how often something else was written after the first of them than before. */
function useBacks(pc: PcView, covered: boolean): { closed: number; seen: number; written: number } {
  const [seen, setSeen] = useState(0), [{ was, closed, draft, written }, tell] = useState({ was: covered, closed: 0, draft: "", written: 0 });
  if (was !== covered) { const now = draftAt(pc); tell({ was: covered, closed: closed + Number(was), draft: now, written: written + Number(was && now !== draft) }); }
  useEffect(() => {
    const back = (): void => { if (!document.hidden) setSeen((times) => times + 1); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return { closed, seen, written };
}

/** With which agents nobody is signed in, as far as the page's own PC can say; null until it did. It takes a while to find that out, so it is asked beside which there are. `not`: somebody has just signed in with that one. */
function useSignedOut(pc: PcView, asks: boolean, fresh: string): { out: readonly string[] | null; not: (agent: string) => void } {
  const [out, setOut] = useState<readonly string[] | null>(null), live = pc.connection === "live";
  useEffect(() => {
    if (!asks || !live) return;
    const stop = new AbortController();
    // an older one knows no such question, and without an answer nothing is said
    void get<SignedOut>(pc, "/v1/agents/signed-out", stop.signal).then((told) => told?.agents ?? [], () => []).then((agents) => { if (!stop.signal.aborted) setOut(agents); });
    return () => stop.abort();
  }, [pc.address, asks, live, fresh]);
  return { out: asks ? out : [], not: (agent) => setOut((out) => out && out.filter((id) => id !== agent)) };
}

type Given = Pick<ScreenProps, "pcs" | "outbox"> & { pc: PcView; newSpace: NewSpace; /** The settings or new work lie over it. */ covered: boolean; /** What was begun here is on its way: until it is there nothing leads away. */ setBusy: (busy: boolean) => void };
let stands = (): void => {};
/** What was waited for here stands, or somebody has left it. What nobody needs before that is not fetched beside what it asks for (main.tsx); for so long at most, for it may not be drawn at all. */
export const stood = new Promise<void>((done) => { stands = done; setTimeout(done, 8_000); });
const Waits = ({ over }: { over?: () => void }) => { useEffect(() => over, []); return <p className="m-auto py-6 text-center text-sm text-dim [animation:opens_.2s_.8s_backwards]" role="status">{t.opening}</p>; };
/** So long after the page came a PC that has not answered yet is waited for: what is open there comes before this. */
const WAIT_PC_MS = 4_000;
/** What stands where nothing is open, once that is sure. */
export function Begin(given: Given) {
  const { pcs, pc } = given, [, look] = useState(0);
  // an agent that was begun here just now is there in a moment
  const waits = Math.max(0, pcs.some(({ seen, connection }) => seen === null && connection === "connecting") ? WAIT_PC_MS - performance.now() : 0, ...[...pc.entities.values()].map((one) => one.kind === "pane" && !one.agent ? beginsFor(pc.address, one.id) : 0));
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => look((times) => times + 1), waits + 1);
    return () => clearTimeout(timer);
  });
  return waits ? <Waits /> : <Place {...given} />;
}

/** Where nothing is open: new work can be begun right there, or an agent be installed where there is none. It goes by what the PC has now, and is gone as soon as anything is open. */
function Place({ pcs, pc, outbox, newSpace, covered, setBusy }: Given) {
  const { closed, seen, written } = useBacks(pc, covered), [asked, askAgain] = useState(0), fresh = `${closed} ${seen} ${asked}`, told = useAnswer<Agents>(pc, "/v1/agents?fresh=1", fresh), agents = told?.agents ?? [], isNone = told?.takes === true && agents.length === 0;
  const { catalog, failed, take } = useCatalog(pc, false, isNone), words = useAgentsWords(isNone);
  /** One that was installed while this stood here. */
  const [came, setCame] = useState<{ id: string; tries: number } | null>(null), comes = isNone && came !== null && came.tries < TRIES ? came : null;
  const { out, not } = useSignedOut(pc, isOwn(pc.address) && (!told || agents.some(({ id }) => FIRST.includes(id))), fresh), [late, setLate] = useState(false), [signs, sign] = useState<{ id: string; name: string } | null>(null), signIn = useSignIn(signs !== null), place = useRef<HTMLElement>(null);
  const again = (): void => askAgain((times) => times + 1);
  useEffect(() => {
    if (!comes) return;
    const timer = setTimeout(() => { setCame({ ...comes, tries: comes.tries + 1 }); again(); }, TRY_MS);
    return () => clearTimeout(timer);
  }, [comes]);
  useEffect(() => {
    if (!told || out) return;
    const timer = setTimeout(() => setLate(true), SOON_MS);
    return () => clearTimeout(timer);
  }, [told !== null, out !== null]);

  const where = <p className="mb-1.5 flex items-center gap-1.5 text-xs text-dim wide:justify-center max-wide:px-2"><Monitor size={14} className="flex-none" aria-hidden /><span className="truncate">{pc.name}</span></p>;
  const inside = (): ReactNode => {
    if (!told) return <Waits over={stands} />;
    // a plain terminal is left where nobody says what could be installed, and for an agent that is there and that Ovis does not start itself
    if (isNone && !failed && (comes || !catalog || (catalog.agents.some(({ install }) => install) && !catalog.agents.some(agentRuns)))) return catalog && words ? <>{where}<Install {...{ pc, newSpace }} w={words} agents={catalog.agents} comes={comes?.id} came={(found, id) => { if (comes) return; take(found); setCame({ id, tries: 0 }); again(); }} /></> : <Waits over={stands} />;
    if (!out && !late) return <Waits over={stands} />;
    // what was written in the window of new work, which is the same, stands in it once that is closed
    return <>{where}<ShortForm key={written} open={!covered} {...{ pcs, pc, outbox, setBusy, agents, w }} out={out ?? []} above={(agent) => agent && out?.includes(agent.id) && <div className="flex items-center gap-2.5 border-b border-hair bg-well py-2 pr-2.5 pl-4 touch:pr-2 touch:pl-3.5">
      <KeyRound size={16} className="flex-none text-notice" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-strong" role="status">{w.needsSignIn(agent.name)} <span className="text-dim max-wide:block">{w.onItsPage(serviceOf(agent.id))}</span></p>
      <button type="button" className={`${BTN_PRIMARY} flex-none`} onClick={() => sign(agent)}>{w.signIn}</button>
    </div>} /></>;
  };
  const over = (): void => { sign(null); again(); };
  // whoever signed in goes on where they write: what they had pressed for it has gone
  const signed = useRef(false);
  useEffect(() => { if (signed.current && !signs && !touch) place.current?.querySelector("textarea")?.focus(); signed.current = false; }, [signs]);
  return <section ref={place} aria-label={t.newWork} className="w-full max-wide:pt-3 max-wide:pb-6 wide:m-auto wide:max-w-160 wide:px-6 wide:pt-8 wide:pb-[max(2rem,12vh)]">
    {inside()}
    {signs && signIn && <signIn.SignIn agent={signs.id} whose={{ default: true }} done={() => { signed.current = true; not(signs.id); over(); }} close={over} />}
  </section>;
}

/** The installer's command, and where there is no room for it what it is fetched from, which goes on in another line after a slash. Nothing of it is cut. */
const Command = ({ text }: { text: string }) => { const from = /https:\/\/([^\s|"')]+)/.exec(text)?.[1]; return <code className="block text-2xs/5 wrap-anywhere text-dim" title={text}><span className={from ? "max-wide:hidden" : ""}>{text}</span>{from && <span className="wide:hidden">{from.split("/").flatMap((part, at) => at > 0 ? ["/", <wbr key={at} />, part] : part)}</span>}</code>; };

/** No agent is there: what installs one, and says before what it does. */
function Install({ pc, newSpace, w: words, agents, comes, came }: { pc: PcView; newSpace: NewSpace; w: NonNullable<ReturnType<typeof useAgentsWords>>; agents: readonly AgentCatalogRow[]; /** One that is there, and is waited for until it can be started. */ comes: string | undefined; came: Parameters<typeof useInstalls>[1] }) {
  const can = agents.filter(({ install }) => install), first = [...new Set([...can.filter(({ id }) => FIRST.includes(id)), ...can])].slice(0, 2);
  // their installers have a terminal there, which another window may have opened, or this one before it was loaded again
  const { of, begin } = useInstalls(pc, came, [...pc.entities.values()].flatMap((one) => one.kind === "pane" && one.installs ? one.installs : []));
  const shown = [...new Set([...first, ...can.filter(({ id }) => of(id))])], runs = shown.find(({ id }) => { const is = of(id)?.is; return id === comes || is === "runs" || is === "asks"; }), others = can.length - shown.length;
  return <>
    <header className="mb-4 flex flex-col gap-1.5 wide:mb-5 wide:text-center max-wide:px-2" aria-live="polite">
      <h1 className="text-[1.25rem]/tight font-semibold tracking-tight text-balance text-strong">{runs ? w.installing(runs.name) : w.none}</h1>
      <p className="text-sm text-balance text-dim">{runs ? w.soon : w.oneMore}</p>
    </header>
    <div className="overflow-hidden rounded-2xl border border-line-strong bg-box shadow-card">
      <ul>{shown.map((agent, at) => {
        const on = of(agent.id);
        return <li key={agent.id} className="flex items-center gap-3 border-b border-hair py-2.5 pr-2.5 pl-4 touch:pl-3.5"><Mark agent={agent} size={24} tint="text-text" />
          <span className="min-w-0 flex-1"><b className="block text-base/5 font-medium text-strong">{agent.name}</b><Command text={agent.install!.primary.command} /></span>
          <InstallButton {...{ pc, agent }} w={words} is={on} look={`${at === 0 && !runs && !on ? BTN_PRIMARY : BTN} flex-none`} onInstall={() => begin(agent.id)} /></li>;
      })}</ul>
      <div className="px-4 py-3 text-xs/normal text-dim touch:px-3.5"><p>{w.whatItDoes}</p><NotInstalled {...{ pc, of }} w={words} agents={shown} /></div>
    </div>
    <div className="mt-2 flex flex-wrap gap-x-1 wide:justify-center">
      {others > 0 && <button type="button" className={QUIET} onClick={toAgents}><Ellipsis size={16} aria-hidden />{w.others(others)}</button>}
      <button type="button" className={QUIET} disabled={newSpace.busy(pc)} onClick={() => newSpace.start(pc)}><SquareTerminal size={16} aria-hidden />{w.onlyTerminal}</button>
    </div>
  </>;
}
const QUIET = "inline-flex min-h-8.5 items-center gap-2 rounded-md px-2.5 text-sm text-dim hover:bg-hover hover:text-text disabled:opacity-50 touch:min-h-11";

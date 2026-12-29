import { Download, LoaderCircle, RotateCw } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AgentCatalogResponse, AgentCatalogRow, AgentTabStarted } from "../protocol/settings-agents.ts";
import { panesIn } from "../protocol/shape.ts";
import { go } from "./go.ts";
import { within } from "./outbox.ts";
import { Mark } from "./parts.tsx";
import type { PcView } from "./pc.ts";
import { linkTo, paneOf } from "./pcs.ts";
import { pcApi, readError } from "./settings-parts.tsx";
import { fetch } from "./way.ts";
import { t } from "./words.ts";
import type { AgentsSettingsWords } from "./words/settings/agents-en.ts";

/** An install that somebody began, here or in another window: the vendor's own installer, which runs in a terminal of the PC. */
export interface Install {
  /** When this window knew of it. */
  since: number;
  /** `asks`: the PC has not answered yet. `unsure`: it may run or be over, as no answer came, another window began it, or it takes too long. `failed`: nothing runs. */
  is: "asks" | "runs" | "unsure" | "failed";
  /** Its terminal, once the PC has said which. */
  pane: string | null;
  /** Why the agent is not there. */
  why: (w: AgentsSettingsWords) => string;
}
/** Whether it is there and starts. An installer may put its file in place first. */
export const agentRuns = ({ state }: AgentCatalogRow): boolean => state.installed === true && state.version_error !== "failed" && state.version_error !== "timeout";
/** So often it is looked whether the agent is there. After `LONGEST_MS` it is said that it takes too long, and it is looked for on. */
const LOOK_MS = 3_000, LONGEST_MS = 10 * 60_000;
/** So long an answer of the PC may take. */
const ANSWER_MS = 30_000;

/** By the address of the PC and the agent. They run on in their terminals while the settings are closed, and are found again here. */
const installs = new Map<string, Install>(), readers = new Set<() => void>();
let version = 0;
function keep(at: string, is: Install | null): void {
  if (is) installs.set(at, is); else installs.delete(at);
  version++;
  for (const read of readers) read();
}
const listen = (read: () => void): (() => void) => { readers.add(read); return () => { readers.delete(read); }; };
/** What the PC says of the installs on it, whichever window began them, once it was `asked`; an older one says nothing. */
function hear(pc: PcView, { agents, installs: told }: AgentCatalogResponse, asked: number): void {
  for (const row of told ? agents : []) {
    const key = `${pc.address}|${row.id}`, on = installs.get(key), its = told![row.id];
    // what was pressed here since then is newer
    if (agentRuns(row) || on?.is === "asks" || (on && on.since > asked)) continue;
    // somebody has closed its terminal, and the installer with it
    if (!its) { if (on?.pane && !paneOf(pc, on.pane)) keep(key, null); continue; }
    const { pane_id: pane, ended } = its, since = on?.is === "unsure" && on.pane === pane ? on.since : asked;
    if (on?.is === (ended ? "failed" : "runs") && on.pane === pane) continue;
    if (ended) keep(key, { since, is: "failed", pane, why: (w) => row.state.installed ? w.agents.noStart : w.agents.ended });
    // one that takes too long goes on being said to
    else if (Date.now() - since < LONGEST_MS) keep(key, { since, is: "runs", pane, why: () => t.notDone });
  }
}

const read = (pc: PcView, over?: AbortSignal): Promise<AgentCatalogResponse | null> => fetch(pcApi(pc, "agent-catalog"), { signal: within(ANSWER_MS, over) }).then((r) => r.ok ? r.json() as Promise<AgentCatalogResponse> : null).catch(() => null);

/** So long the PC may take to look for its agents. */
const FINDS_MS = 15_000;
/** The agents that a PC knows, with what it has of them; it is asked once somebody `wants` that. */
export function useCatalog(pc: PcView, watchOnly: boolean, wants = true) {
  const [data, setData] = useState<{ addr: string; res: AgentCatalogResponse } | null>(null), [failed, setFailed] = useState(false), [checking, setChecking] = useState(false), [reads, setReads] = useState(0);
  useEffect(() => {
    if (pc.connection !== "live" || !wants) return setChecking(false);
    const abort = new AbortController(), asked = Date.now(); setFailed(false); setChecking(true);
    void fetch(`${pcApi(pc, "agent-catalog")}${reads > 0 && !watchOnly ? "?recheck=1" : ""}`, { signal: within(FINDS_MS, abort.signal) })
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); const res = await r.json() as AgentCatalogResponse; if (!abort.signal.aborted) { hear(pc, res, asked); setData({ addr: pc.address, res }); } }).catch(() => { if (!abort.signal.aborted) setFailed(true); })
      .finally(() => { if (!abort.signal.aborted) setChecking(false); });
    return () => abort.abort();
  }, [pc.address, pc.connection, reads, watchOnly, wants]);
  return { catalog: data?.addr === pc.address ? data.res : null, failed, checking, recheck: () => setReads((n) => n + 1), take: (res: AgentCatalogResponse) => { setFailed(false); setData({ addr: pc.address, res }); } };
}

/** The installs of one PC. `agents`: what is known of those it can have. `there`: what the PC has now, with the agent that has come. */
export function useInstalls(pc: PcView, agents: readonly AgentCatalogRow[], there: (found: AgentCatalogResponse, agent: string) => void): { of: (agent: string) => Install | undefined; begin: (agent: string) => void } {
  useSyncExternalStore(listen, () => version);
  // their installers have a terminal there, which another window may have opened, or this one before it was loaded again
  const others = agents.flatMap((row) => !agentRuns(row) && [...pc.entities.values()].some((one) => one.kind === "pane" && one.installs === row.id) ? row.id : []);
  const latest = useRef({ there, pc, others }), at = (agent: string): string => `${pc.address}|${agent}`, mine = (): [string, Install][] => [...installs].filter(([key]) => key.startsWith(at("")));
  latest.current = { there, pc, others };
  // of one that failed too, while its terminal may be there: somebody may put it right in it, or close it
  const looks = pc.connection === "live" && (others.length > 0 || mine().some(([, { is, pane }]) => is === "runs" || is === "unsure" || (is === "failed" && pane !== null)));
  useEffect(() => {
    if (!looks) return;
    const over = new AbortController();
    let asking = false;
    const look = async (): Promise<void> => {
      if (document.hidden || asking) return;
      asking = true;
      const asked = Date.now(), found = await read(pc, over.signal);
      asking = false;
      if (over.signal.aborted) return;
      if (found) hear(latest.current.pc, found, asked);
      for (const agent of new Set([...latest.current.others, ...mine().map(([key]) => key.slice(at("").length))])) {
        const key = at(agent), on = installs.get(key), row = found?.agents.find(({ id }) => id === agent);
        if (on?.is === "asks") continue;
        if (found && row && agentRuns(row)) { if (on) keep(key, null); latest.current.there(found, agent); }
        // while nobody looked at the page nothing was asked: the first answer after that decides
        else if (on?.is === "runs" && Date.now() - on.since >= LONGEST_MS + (found ? 0 : ANSWER_MS)) keep(key, row?.state.installed ? { ...on, is: "failed", why: (w) => w.agents.noStart } : { ...on, is: "unsure", why: (w) => w.agents.tooLong });
      }
    };
    void look();
    const timer = setInterval(() => void look(), LOOK_MS), back = (): void => void look();
    document.addEventListener("visibilitychange", back);
    return () => { over.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [pc.id, pc.address, looks]);
  const begin = async (agent: string): Promise<void> => {
    const key = at(agent), before = installs.get(key), since = Date.now();
    // the first one may have started the installer: no second one until the PC has answered
    if (before?.is === "asks") return;
    const tell = (is: Install["is"], pane: string | null, why: Install["why"] = () => t.notDone): void => keep(key, { since, is, pane, why });
    tell("asks", null);
    // it may have come since this page was told of it, by another window as well: no installer runs twice for nothing
    const found = await read(pc), row = found?.agents.find(({ id }) => id === agent), pane = before?.pane ?? null, unsure = before && before.is !== "failed" ? "unsure" : "failed";
    if (!found) return tell(unsure, pane, (w) => w.agents.catalogFailed);
    if (row && agentRuns(row)) {
      keep(key, null);
      // another PC may be looked at by now
      if (latest.current.pc.address === pc.address) latest.current.there(found, agent);
      return;
    }
    try {
      const r = await fetch(pcApi(pc, "agent-catalog/install"), { method: "POST", headers: { "content-type": "application/json", "x-herdr-machine": "1" }, body: JSON.stringify({ agent }), signal: within(ANSWER_MS) });
      if (r.ok) return keep(key, { since: Date.now(), is: "runs", pane: (await r.json() as AgentTabStarted).pane_id, why: () => t.notDone });
      const { code, message } = await readError(r, r.status >= 500 ? t.maybeDone : t.notDone);
      if (code === "install_running") tell("unsure", pane, (w) => w.agents.elsewhere);
      // a PC on the way may have lost the answer of the one behind it
      else tell(r.status >= 500 ? "unsure" : unsure, pane, () => message);
    } catch { tell("unsure", pane, () => t.maybeDone); }
  };
  return { of: (agent) => installs.get(at(agent)), begin: (agent) => void begin(agent) };
}

type Given = { pc: PcView; w: AgentsSettingsWords };
/** One press installs `agent`, and while that runs the ring leads to its terminal. `look`: where it has room for its words on a phone too. */
export function InstallButton({ pc, agent, is: on, onInstall, w, look }: Given & { agent: AgentCatalogRow; is: Install | undefined; onInstall: () => void; look?: string | undefined }) {
  const asks = on?.is === "asks", pane = on?.is === "runs" ? on.pane : null, turns = asks || pane !== null, tried = on !== undefined || agent.state.installed === true;
  const label = (asks ? w.agents.installing : turns ? w.agents.installingOpen : tried ? w.agents.installAgain : w.agents.installOne)(agent.name);
  return <button type="button" className={look ?? "inline-flex min-h-8.5 flex-none items-center justify-center gap-1 rounded-md border border-line bg-box px-2 text-xs font-medium text-strong shadow-control hover:bg-hover disabled:opacity-50 touch:min-h-11 touch:min-w-11"} data-agent={agent.id} aria-busy={turns || undefined} aria-disabled={asks || undefined} disabled={!turns && pc.connection !== "live"} aria-label={label} title={turns ? label : undefined} onClick={() => { if (pane !== null) go(linkTo(pc, pane, "terminal")); else if (!asks) onInstall(); }}>
    {turns ? <><LoaderCircle size={13} className="animate-spin" aria-hidden="true" />{look && (pane !== null ? w.agents.openTerminal : w.agents.install)}</> : <>{tried ? <RotateCw size={13} aria-hidden="true" /> : <Download size={13} aria-hidden="true" />}<span className={look ? undefined : "sr-only wide:not-sr-only"}>{tried ? w.tryAgain : w.agents.install}</span></>}
  </button>;
}
/** An agent that is not there yet. */
export const InstallTile = (given: ComponentProps<typeof InstallButton>) => <div className="flex min-h-11 items-center gap-2 rounded-md border border-hair bg-frame px-3 py-2 shadow-edge sheet:gap-1.5 sheet:px-2">
  <Mark agent={{ id: given.agent.id, name: given.agent.name }} size={20} /><span className="min-w-0 flex-1 text-sm/tight font-medium text-dim wrap-break-word" title={given.agent.name}>{given.agent.name}</span>
  <InstallButton {...given} />
</div>;

/** The terminal that the PC opened for `agent`, also for another window: as it says itself, or in the last tab that it named so (apps/host/panes/agent-catalog-install.ts). */
function terminalOf({ entities }: PcView, { id, name }: AgentCatalogRow): string | undefined {
  const all = [...entities.values()];
  return all.flatMap((one) => one.kind === "pane" && one.installs === id ? one.id : []).at(-1) ?? all.flatMap((one) => one.kind === "tab" && one.name === `Install ${name}` ? panesIn(one.shape) : []).at(-1);
}
/** Why they did not come, for each that somebody tried, and where to look. */
export const NotInstalled = ({ pc, agents, of, w }: Given & { agents: readonly AgentCatalogRow[]; of: (agent: string) => Install | undefined }) => agents.map((agent) => {
  const on = of(agent.id);
  if (on?.is !== "failed" && on?.is !== "unsure") return null;
  const pane = on.pane !== null && paneOf(pc, on.pane) ? on.pane : on.is === "unsure" ? terminalOf(pc, agent) : undefined;
  return <p key={agent.id} className="mt-2 text-xs text-blocked" role="alert">{(on.is === "failed" ? w.agents.notCome : w.agents.unsure)(agent.name, on.why(w))}{pane !== undefined && <>{" "}<button type="button" className="inline-flex min-h-6 items-center text-accent underline touch:flex touch:min-h-11" onClick={() => go(linkTo(pc, pane, "terminal"))}>{w.agents.openTerminal}</button></>}</p>;
});

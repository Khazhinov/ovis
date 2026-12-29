import { Plus, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import type { Agents, Workspace } from "../protocol/v1.ts";
import { useAnswer } from "./answer.ts";
import { useCatalog, useInstalls } from "./install.tsx";
import { beginNextWith, draftAt } from "./new.tsx";
import { Mark } from "./parts.tsx";
import type { PcView } from "./pc.ts";
import { isBare, linkToNew, panesOf, workspacesOf } from "./pcs.ts";
import { askForPhone } from "./phone-asked.ts";
import { recall } from "./remember.ts";
import { ROW, SIGN } from "./screens/rows.tsx";
import { HOME } from "./way.ts";
import { language, t } from "./words.ts";

const w = {
  en: { phone: "Connect your phone", start: (agent: string) => `Start ${agent}` },
  ko: { phone: "폰 연결", start: (agent: string) => `${agent} 시작` },
  ja: { phone: "スマートフォンを接続", start: (agent: string) => `${agent} を開始` },
  zh: { phone: "连接手机", start: (agent: string) => `启动 ${agent}` },
}[language];
const LEADS = `${ROW} min-h-7 hover:bg-row-hover`;

/** Under the list of a PC with nothing open: the one step of a first start that has no other place in sight. */
export const Phone = ({ pc }: { pc: PcView }) => isBare(pc) && <a className={`${LEADS} touch:hidden`} href={`${HOME}/settings/devices`} onClick={({ metaKey, ctrlKey, shiftKey, altKey }) => { if (!metaKey && !ctrlKey && !shiftKey && !altKey) askForPhone(); }}><span className={SIGN}><Smartphone size={16} className="text-dim" aria-hidden /></span>{w.phone}</a>;

/** How often somebody has closed what lay over this, and how often they came back to the page: they may have changed since what the PC says. `written`: how often something else was written after the first of them than before. */
export function useBacks(pc: PcView, covered: boolean): { closed: number; seen: number; written: number } {
  const [seen, setSeen] = useState(0), [{ was, closed, draft, written }, tell] = useState({ was: covered, closed: 0, draft: "", written: 0 });
  if (was !== covered) { const now = draftAt(pc); tell({ was: covered, closed: closed + Number(was), draft: now, written: written + Number(was && now !== draft) }); }
  useEffect(() => {
    const back = (): void => { if (!document.hidden) setSeen((times) => times + 1); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return { closed, seen, written };
}

/** An agent that was begun just now is seen a moment later. */
const COMES_MS = 3_000;

/** Where the agents stand in the list, while there is a workspace and none of them: one row, which leads to where one begins in it. */
export function FirstAgent({ pc, chosen, covered }: { pc: PcView; chosen: string | undefined; /** The settings or new work lie over the list. */ covered: boolean }) {
  const open = workspacesOf(pc).filter((one) => panesOf(pc, one).some(({ installs }) => !installs)), workspace = open.find(({ panes }) => panes.some((pane) => chosen === `${pc.address}|${pane}`)) ?? open[0];
  return workspace && <AgentRow {...{ pc, workspace, covered }} />;
}
function AgentRow({ pc, workspace, covered }: { pc: PcView; workspace: Workspace; covered: boolean }) {
  const [waited, setWaited] = useState(false), [came, setCame] = useState(0), { closed, seen } = useBacks(pc, covered);
  useEffect(() => { const timer = setTimeout(() => setWaited(true), COMES_MS); return () => clearTimeout(timer); }, []);
  // one may be installed meanwhile, in the settings or on another device. The PC looks for them anew only three seconds after it last did (next/server/work.ts)
  const { catalog, take } = useCatalog(pc, false, waited && [...pc.entities.values()].some((one) => one.kind === "pane" && one.installs));
  useInstalls(pc, catalog?.agents ?? [], (found) => { take(found); setTimeout(() => setCame((times) => times + 1), COMES_MS); });
  const agents = useAnswer<Agents>(pc, waited ? "/v1/agents?fresh=1" : null, `${closed} ${seen} ${came}`)?.agents ?? [], last = recall("ovis:new-session-agent"), agent = agents.find(({ id }) => id === last) ?? agents[0];
  return agent && <section className="flex-none border-t border-line pb-2" aria-label={t.agents}>
    <h2 className="flex h-9 items-center px-4 text-[.885em] text-dim touch:h-12">{t.agents}</h2>
    <div className="px-2"><a href={linkToNew(pc, workspace.id)} onClick={() => beginNextWith(pc, workspace, agent.id)} className={`${LEADS} touch:min-h-11`}><Mark agent={agent} size={16} tint="text-text" /><span className="min-w-0 flex-1 truncate">{w.start(agent.name)}</span><Plus size={14} className="flex-none text-dim" aria-hidden /></a></div>
  </section>;
}

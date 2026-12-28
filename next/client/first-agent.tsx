import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { Agents, Workspace } from "../protocol/v1.ts";
import { useAnswer } from "./answer.ts";
import { ROW } from "./box/frame.tsx";
import { Mark } from "./parts.tsx";
import type { PcView } from "./pc.ts";
import { linkToNew } from "./pcs.ts";
import { recall } from "./remember.ts";
import { language, t } from "./words.ts";

const start = { en: (agent: string) => `Start ${agent}`, ko: (agent: string) => `${agent} 시작`, ja: (agent: string) => `${agent} を開始`, zh: (agent: string) => `启动 ${agent}` }[language];

/** An agent that was begun just now is seen a moment later. */
const COMES_MS = 3_000;

/** Where the agents stand in the list, while there is a workspace and none of them: one row, which leads to where one begins in it. */
export function FirstAgent({ pc, workspace }: { pc: PcView; workspace: Workspace }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setWaited(true), COMES_MS); return () => clearTimeout(timer); }, []);
  const agents = useAnswer<Agents>(pc, waited ? "/v1/agents" : null)?.agents ?? [], last = recall("ovis:new-session-agent"), agent = agents.find(({ id }) => id === last) ?? agents[0];
  return agent && <section className="flex-none border-t border-line pb-2" aria-label={t.agents}>
    <h2 className="flex h-9 items-center px-4 text-[.885em] text-dim touch:h-12">{t.agents}</h2>
    <div className="px-2"><a href={linkToNew(pc, workspace.id)} className={`${ROW} px-2`}><Mark agent={agent} size={16} tint="text-text" /><span className="min-w-0 flex-1 truncate">{start(agent.name)}</span><Plus size={14} className="flex-none text-dim" aria-hidden /></a></div>
  </section>;
}

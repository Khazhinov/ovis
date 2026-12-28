import { Shield, ShieldCheck, ShieldOff, TriangleAlert, Undo2 } from "lucide-react";
import { useState } from "react";
import type { Allows, AllowsChange, Pane } from "../protocol/v1.ts";
import { t } from "./chat/words.ts";
import { More } from "./more.tsx";
import { act, uuid } from "./outbox.ts";
import { shortOf, WORDS } from "./such.ts";

const ICONS = { ask: ShieldCheck, small: Shield, all: ShieldOff } as const;

/** What Collie does without a question, in its message box, where another one is chosen. */
export function AllowsPill({ address, pane, allows: { now, turn, such = [] } }: { address: string; pane: string; allows: NonNullable<Pane["allows"]> }) {
  /** `turn`: that of the choice which held when it was said. Once the PC tells of a later one that is over. */
  const [trouble, setTrouble] = useState<{ turn: number; says: string } | null>(null), /** That of the choice another one is on its way after, until the PC tells of that. */ [sent, setSent] = useState<number | null>(null);
  if (now === "other") return null;
  const failed = trouble?.turn === turn, Icon = failed ? TriangleAlert : ICONS[now], says = failed ? trouble.says : t.allows[now].name;
  const choose = async (allows: Allows, without?: AllowsChange["without"]): Promise<void> => {
    setTrouble(null);
    setSent(turn);
    const receipt = await act(`${address}/v1/panes/${encodeURIComponent(pane)}/allows`, { request: uuid(), allows, turn, ...without && { without } }).catch(() => null);
    if (receipt?.result === "delivered") return;
    setSent(null);
    setTrouble({ turn, says: receipt?.result === "refused" ? t.allowsFailed : t.allowsUnsure });
  };
  return <More label={`${t.allowsWhat}: ${says}`} head={<span className="block font-sans whitespace-normal">{t.allowsAbout}</span>} look="flex h-8.5 flex-none items-center gap-1.5 rounded-full bg-pill px-3 text-xs text-dim hover:text-strong touch:h-11"
    trigger={<><Icon size={14} className={`flex-none ${failed || now === "all" ? "text-blocked" : ""}`} /><span className="whitespace-nowrap">{says}</span></>}
    choices={[
      ...(["ask", "small", "all"] as const).map((one) => ({ id: one, icon: ICONS[one], label: t.allows[one].label, on: one === now, off: sent === turn, act: () => void choose(one) })),
      ...such.map((one, i) => ({ id: JSON.stringify(one), ...i === 0 && { part: WORDS.such }, icon: Undo2, whole: true as const, label: shortOf(one, such), /** One without a name here goes with all of them. */ ...one.of !== "other" && { hint: WORDS.back }, off: sent === turn || one.of === "other", act: () => void choose(now, one) })),
      ...such.length > 1 || such.some(({ of }) => of === "other") ? [{ id: "without any", icon: Undo2, label: WORDS.all, off: sent === turn, act: () => void choose(now) }] : [],
    ]} />;
}

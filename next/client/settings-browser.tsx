import { Monitor } from "lucide-react";
import { nameIn, useBrowsers } from "./browsers.ts";
import type { PcView } from "./pc.ts";
import { bw } from "./settings-browser-words.ts";
import { Badge, BTN, Card, Choice, Row } from "./settings-parts.tsx";
import { t } from "./words.ts";

/** What stands for a browser that nobody chose: none is called so. */
const AUTO = "auto";

/** Settings → Browser: in which of the browsers that are installed on a PC the pages of Ovis open. */
export function BrowserSettings({ pcs }: { pcs: readonly PcView[] }) {
  const all = pcs.filter((pc) => !pc.twin);
  return <Card title={bw.title} note={<>{bw.about}<br />{bw.signIns}</>}>{all.map((pc) => <PcRow key={pc.address} pc={pc} many={all.length > 1} />)}</Card>;
}

function PcRow({ pc, many }: { pc: PcView; many: boolean }) {
  const live = pc.connection === "live", { told, saves, unsaved, choose, again } = useBrowsers(pc, live && !pc.watch);
  const label = <>{pc.name || t.host}{many && pc.id === null && <> <Badge tone="accent">{bw.thisPc}</Badge></>}</>, says = (state: string, bad = false) => <span role={bad ? "alert" : "status"} className={bad ? "text-blocked" : "text-dim"}>{state}</span>;
  if (!live || pc.watch) return <Row icon={Monitor} label={label} state={says(live ? t.onlyWatches : t.connection[pc.connection as Exclude<typeof pc.connection, "live">])} />;
  if (told === null) return <Row icon={Monitor} label={label} state={says(bw.asks)} />;
  if (told === "failed") return <Row icon={Monitor} label={label} state={says(bw.unread, true)}><button type="button" className={BTN} onClick={again}>{bw.retry}</button></Row>;
  if (told === "older") return <Row icon={Monitor} label={label} state={says(bw.older)} />;
  const { browsers, chosen, auto, opens, fixed } = told, next = nameIn(told, opens), gone = browsers.find(({ gone }) => gone), others = browsers.filter(({ id, pages }) => id !== opens && pages);
  if (fixed || !next) return <Row icon={Monitor} label={label} state={says(fixed ? bw.fixed(fixed) : bw.none)} />;
  const state = [unsaved && says(bw.unsaved, true), gone && says(bw.gone(gone.name, next)), ...others.map(({ name, pages }) => says(bw.stay(pages!, name)))].filter(Boolean);
  return <Row icon={Monitor} label={label} keywords={browsers.map(({ name }) => name).join(" ")} state={state.length > 0 && <span className="flex flex-col">{state.map((one, i) => <span key={i}>{one}</span>)}</span>}>
    {browsers.length === 1 ? <span className="text-sm text-text">{next}</span>
      : <Choice label={`${bw.title}: ${pc.name || t.host}`} value={(saves === undefined ? chosen : saves) ?? AUTO} disabled={saves !== undefined} onChange={(one) => void choose(one === AUTO ? null : one)}
        options={[{ value: AUTO, label: bw.automatic(nameIn(told, auto) ?? next) }, ...browsers.map(({ id, name, gone }) => ({ value: id, label: name, ...gone && { disabled: true } }))]} />}
  </Row>;
}

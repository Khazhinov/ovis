import { FileInput } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Failure, Report } from "./ghostty-import.ts";
import { later } from "./later.ts";
import type { PcView } from "./pc.ts";
import { BTN, INPUT, Row } from "./settings-parts.tsx";
import type { SettingsWords } from "./words/settings/en.ts";

const useImport = later(() => import("./ghostty-import.ts"));

/** Takes what Ovis has a setting for from the Ghostty config of the PC, and says of each line what became of it. */
export function GhosttyRow({ w, own, keepsHistory }: { w: SettingsWords; own: PcView; keepsHistory: boolean }) {
  const g = w.ghostty, { label, help } = w.rows.ghostty, [path, setPath] = useState(""), [busy, setBusy] = useState(false), [came, setCame] = useState<Report | Failure | null>(null);
  const run = async (): Promise<void> => {
    setBusy(true); setCame(null);
    try { setCame(await (await useImport.get()).importGhostty(path.trim(), own, keepsHistory, setCame)); }
    catch { setCame({ failed: "other" }); }
    setBusy(false);
  };
  const why = came && "failed" in came ? came.failed === "ghostty_config_unreadable" ? came.paths ? g.notFound(came.paths.join(", ")) : g.unreadable : (g.failed as Readonly<Record<string, string>>)[came.failed] ?? g.failed.other : null, report = came && "files" in came ? came : null;
  const list = (title: string, all: readonly (readonly [string, string])[]): ReactNode => all.length > 0 && <>
    <h3 className="font-semibold text-strong">{title}</h3>
    <ul aria-label={title} className="flex flex-col gap-1">{all.map(([key, text], i) => <li key={i} className="flex min-w-0 gap-2"><code className="flex-none">{key}</code><span className="min-w-0 wrap-anywhere text-dim">{text}</span></li>)}</ul>
  </>;
  return <>
    <Row icon={FileInput} label={label} help={help} keywords={`Ghostty ${w.old.import} config-file theme palette`} wide state={why ? <span role="alert">{why}</span> : report && <span role="status" className="wrap-anywhere text-dim">{g.read(report.files.join(", "))}</span>}>
      <input value={path} onChange={(event) => setPath(event.target.value)} placeholder="~/.config/ghostty/config.ghostty" aria-label={g.path} spellCheck={false} autoCapitalize="off" autoCorrect="off" className={`${INPUT} w-76 max-w-full sheet:w-auto sheet:min-w-0 sheet:flex-1`}
        onKeyDown={(event) => { if (event.key !== "Enter" || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return; event.preventDefault(); if (!busy) void run(); }} />
      <button type="button" className={`${BTN} flex-none`} disabled={busy} aria-label={`${w.old.import}: ${label}`} onClick={() => void run()}>{w.old.import}</button>
    </Row>
    {report && <div className="flex min-w-0 flex-col gap-2 px-4 py-3 text-sm">
      {report.full && <p role="alert">{w.themeFile.refused.full("12")}</p>}
      {list(g.applied, report.applied.map(({ key, setting, value }) => [key, g.set[setting](value)]))}
      {list(g.skipped, report.skipped.map(({ key, reason, detail = "" }) => [key, g.why[reason](detail)]))}
      {report.unused.length > 0 && <p className="wrap-anywhere text-dim">{g.unused(report.unused.join(", "))}{report.moreUnused > 0 && ` ${g.more(report.moreUnused)}`}</p>}
      {report.unparsed > 0 && <p className="text-dim">{g.unparsed(report.unparsed)}</p>}
      {report.applied.length + report.skipped.length + report.unused.length + report.unparsed === 0 && <p className="text-dim">{g.nothing}</p>}
    </div>}
  </>;
}

import { useMemo, useState } from "react";
import { filterFamilies, isMonospaceFamily, queryInstalledFonts, sanitizeFontFamily } from "../../packages/terminal/index.ts";
import { INPUT } from "./settings-parts.tsx";
import type { SettingsWords } from "./words/settings/en.ts";

const MOST = 150;
/** The fonts of this device, as Chrome and Edge tell them once somebody lets them. Asked for once. */
let families: readonly string[] | null = null;
export async function askFonts(): Promise<boolean> {
  const said = await queryInstalledFonts();
  if (said.status === "granted") ({ families } = said);
  return families !== null;
}

/** `fixed`: the terminal has one width for every sign, and takes no other font. */
export function FontPicker({ f, fixed, pick, close }: { f: SettingsWords["fonts"]; fixed: boolean; pick: (family: string) => void; close: () => void }) {
  const [sought, setSought] = useState(""), [refused, setRefused] = useState(""), all = useMemo(() => filterFamilies(families ?? [], sought), [sought]), note = "px-2 py-1 text-xs text-dim";
  return <div className="flex min-w-0 flex-col gap-2 rounded-md border border-hair bg-well p-2">
    <input type="search" autoFocus value={sought} placeholder={f.search} aria-label={f.search} spellCheck={false} onChange={(event) => setSought(event.target.value)} className={`${INPUT} w-full`}
      onKeyDown={(event) => { if (event.key !== "Escape" || event.nativeEvent.isComposing) return; event.stopPropagation(); close(); }} />
    {refused !== "" && <p role="status" className={note}>{f.proportional(refused)}</p>}
    <ul aria-label={f.installed} className="max-h-56 overflow-y-auto">
      {all.slice(0, MOST).map((family) => <li key={family}><button type="button" style={{ fontFamily: `"${family}", var(--font-ui)` }} onClick={() => { if (fixed && !isMonospaceFamily(family)) setRefused(family); else pick(sanitizeFontFamily(family)); }}
        className="block w-full truncate rounded-sm px-2 py-1 text-left text-base text-strong hover:bg-hover focus-visible:bg-hover touch:min-h-11">{family}</button></li>)}
      {all.length === 0 && <li className={note}>{f.none}</li>}
    </ul>
    {all.length > MOST && <p className={note}>{f.first(MOST)}</p>}
  </div>;
}

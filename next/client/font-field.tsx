import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { FONT_FAMILY_MAX_CHARS, sanitizeFontFamily } from "../../packages/terminal/index.ts";
import { later } from "./later.ts";
import { BTN, INPUT } from "./settings-parts.tsx";
import type { SettingsWords } from "./words/settings/en.ts";

const usePicker = later(() => import("./font-picker.tsx"));
/** Only Chrome and Edge tell which fonts a device has. */
const TELLS = "queryLocalFonts" in window;

/** The names of fonts, typed or chosen among those of this device. `fixed`: it takes only one with a single width for every sign. */
export function FontField({ w, label, value, placeholder, fixed = false, onCommit }: { w: SettingsWords; label: string; value: string; placeholder: string; fixed?: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value), [open, setOpen] = useState(false), [failed, setFailed] = useState(false), f = w.fonts, picker = usePicker(open);
  useEffect(() => setDraft(value), [value]);
  const keep = (names: string): void => { const clean = sanitizeFontFamily(names); setDraft(clean); if (clean !== value) onCommit(clean); };
  const browse = async (): Promise<void> => {
    if (open) return setOpen(false);
    // the browser asks whether it may, and only after a press
    const told = await usePicker.get().then(({ askFonts }) => askFonts()).catch(() => false);
    setFailed(!told); setOpen(told);
  };
  return <span className={`flex max-w-full min-w-0 flex-col gap-2 sheet:grow ${open || failed ? "w-72 sheet:w-full" : ""}`}>
    <span className="flex min-w-0 gap-2">
      <input value={draft} placeholder={placeholder} maxLength={FONT_FAMILY_MAX_CHARS} aria-label={label} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(event) => setDraft(event.target.value)} onBlur={() => keep(draft)} className={`${INPUT} max-w-full ${TELLS ? "w-44 sheet:grow sheet:basis-44" : "w-72 sheet:w-full"}`}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key === "Escape" && draft !== value) { event.stopPropagation(); setDraft(value); }
          if (event.key === "Enter") { event.preventDefault(); keep(draft); }
        }} />
      {TELLS && <button type="button" aria-expanded={open} aria-label={f.browse(label)} onClick={() => void browse()} className={`${BTN} flex-none whitespace-nowrap`}><Search size={16} aria-hidden="true" />{w.old.browse}</button>}
    </span>
    {failed && <p role="status" className="px-2 py-1 text-xs text-dim">{f.unlisted}</p>}
    {open && picker && <picker.FontPicker f={f} fixed={fixed} close={() => setOpen(false)} pick={(family) => { setOpen(false); keep(family); }} />}
  </span>;
}

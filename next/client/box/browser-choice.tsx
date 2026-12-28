import { Popover } from "@base-ui/react/popover";
import { Check, RotateCw } from "lucide-react";
import { type KeyboardEvent, type RefObject, useLayoutEffect, useRef } from "react";
import { nameIn, useBrowsers } from "../browsers.ts";
import type { PcView } from "../pc.ts";
import { t } from "./browser-words.ts";

const ROW = "flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-text outline-offset-[-2px] hover:bg-hover aria-disabled:opacity-50 aria-checked:bg-row aria-checked:text-strong";

interface Choosing {
  pc: PcView;
  /** The one that the page here is in, where there is one. */
  here: string | undefined;
  /** The one in which theirs has not opened, as it did not start. */
  failed: string | undefined;
  /** Opens it again in the one that is chosen by then, or for the first time. null: it is not theirs to close. */
  anew: (() => void) | null;
  button: RefObject<HTMLButtonElement | null>;
  close: () => void;
}

/** In which of its browsers the PC opens pages, and where somebody chooses another one: what that does to their sign-ins stands over it, and what becomes of this page under it. */
export function BrowserChoice({ pc, here, failed, anew, button, close }: Choosing) {
  const { told, saves, unsaved, choose, again } = useBrowsers(pc), body = useRef<HTMLDivElement>(null);
  const back = (): void => { close(); button.current?.focus({ preventScroll: true }); };
  const all = typeof told === "object" ? told : null, opens = all && nameIn(all, all.opens), now = saves === undefined ? all?.chosen ?? null : saves, gone = all?.browsers.find(({ gone }) => gone), /** The row that the keyboard comes in by: also where the chosen one is not there to stand on. */ at = gone?.id === now ? null : now;
  const choice = async (chosen: string | null): Promise<void> => {
    // one after the other; the keyboard stays on the row meanwhile
    if (saves !== undefined) return;
    if (chosen === all!.chosen) return back();
    const next = await choose(chosen);
    if (next && failed) { back(); return anew?.(); }
    // with a page that stays in another one there is more to say
    if (next && (here === undefined || nameIn(next, next.opens) === here)) back();
  };
  /** Arrows only move about; Enter or the space bar is what chooses. */
  const walk = (event: KeyboardEvent): void => {
    const to = { ArrowDown: 1, ArrowUp: -1 }[event.key], rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
    if (!to) return;
    event.preventDefault();
    rows[(rows.indexOf(document.activeElement as HTMLElement) + to + rows.length) % rows.length]?.focus();
  };
  const row = (id: string | null, name: string, detail?: string) => <button key={id} type="button" role="radio" aria-checked={id === now} tabIndex={id === at ? 0 : -1} aria-disabled={saves !== undefined} className={ROW} onClick={() => void choice(id)}>
    <span className="min-w-0 flex-1 truncate">{name}</span>{detail && <span className="flex-none text-xs text-dim">{detail}</span>}<Check size={14} className={`flex-none text-accent ${id === now ? "" : "invisible"}`} aria-hidden /></button>;
  const first = (): HTMLElement | null => body.current?.querySelector<HTMLElement>("[role=radio][tabindex='0'], button:not([role])") ?? body.current;
  // the PC may answer before the menu has the keyboard or after it
  const settle = (): void => { if (document.activeElement === body.current || document.activeElement === document.body) first()?.focus({ preventScroll: true }); };
  useLayoutEffect(settle, [told]);
  const inside = <div ref={body} tabIndex={-1} className="flex min-h-0 flex-col overflow-y-auto overscroll-contain text-text outline-none" onFocus={settle}>
    <div className="px-3 pt-2.5 pb-2 text-xs/normal">{failed && <p className="mb-1.5 text-blocked">{t.notStarted(failed)}</p>}<p className="font-semibold text-strong">{t.browserOf(pc.name)}</p>{!all?.fixed && <p className="mt-1 text-dim">{t.eachItsOwn}</p>}</div>
    {told === null && <p role="status" className="px-3 pb-3 text-xs text-dim">{t.asksBrowsers}</p>}
    {typeof told === "string" && <button type="button" className={`${ROW} mx-1 mb-1 w-auto`} onClick={again}><RotateCw size={14} className="text-dim" aria-hidden />{t.browsersUnread}</button>}
    {all?.fixed && <p className="px-3 pb-3 text-xs/normal text-dim wrap-anywhere">{t.browserFixed(all.fixed)}</p>}
    {all && !all.fixed && <div role="radiogroup" aria-label={t.browserOf(pc.name)} className="flex flex-col gap-0.5 px-1 pb-1" onKeyDown={walk}>
      {row(null, t.automatic, nameIn(all, all.auto))}
      {all.browsers.filter(({ gone }) => !gone).map(({ id, name }) => row(id, name))}
    </div>}
    {unsaved && <p role="alert" className="px-3 pb-2.5 text-xs text-blocked">{t.failed.failed}</p>}
    {gone && opens && <p className="border-t border-hair px-3 py-2.5 text-xs/normal text-dim">{t.browserGone(gone.name, opens)}</p>}
    {here !== undefined && opens && opens !== here && <div role="status" className="flex flex-col items-start gap-2 border-t border-hair px-3 py-2.5 text-xs/normal"><p>{t.staysIn(here, opens)}</p>
      {anew && <><button type="button" className="flex h-7 items-center rounded-md bg-primary px-2.5 font-semibold text-on-primary hover:opacity-90" onClick={() => { back(); anew(); }}>{t.openAnewIn(opens)}</button><p className="text-dim">{t.anewLoses}</p></>}</div>}
  </div>;
  return <Popover.Root open onOpenChange={(open, { reason, event, cancel }) => {
    if (open) return;
    // its button closes it itself
    if (reason === "outside-press" && button.current?.contains(event.target as Node)) return cancel();
    if (reason === "escape-key") back(); else close();
  }}>
    <Popover.Portal><Popover.Positioner anchor={button} side="bottom" align="end" sideOffset={4} collisionPadding={8} className="z-10">
      <Popover.Popup initialFocus={first} finalFocus={false} aria-label={t.browserOf(pc.name)} className="flex max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg border border-hair-strong bg-pop shadow-menu outline-none">{inside}</Popover.Popup>
    </Popover.Positioner></Popover.Portal>
  </Popover.Root>;
}

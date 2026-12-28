import { DAY, HOUR, language, MINUTE, t } from "./words.ts";

// Times and shares as they are written: words.ts comes with the first picture of the page, and this with what says them.

/** How long something has lasted: `8m`, `3h`, `2d`; null under a minute. */
export const lasted = (ms: number): string | null =>
  ms < MINUTE ? null : ms < HOUR ? t.minutes(Math.floor(ms / MINUTE)) : ms < DAY ? t.hours(Math.floor(ms / HOUR)) : t.days(Math.floor(ms / DAY));
/** How long ago something was read, which is good for two minutes. */
export const since = (at: number, now: number): string => now - at < 2 * MINUTE ? t.justNow : t.ago(lasted(now - at)!);
/** How long until then, in two steps: `2h 5m`, `3d 4h`. */
export function until(at: number, now: number): string {
  const minutes = Math.ceil((at - now) / MINUTE), hours = Math.floor(minutes / 60);
  return minutes < 60 ? t.minutes(minutes) : hours < 24 ? `${t.hours(hours)} ${t.minutes(minutes % 60)}` : `${t.days(Math.floor(hours / 24))} ${t.hours(hours % 24)}`;
}
/** Under one percent the first place after the point counts: it is not nothing. */
export const percent = (value: number): string => `${value > 0 && value < 1 ? value.toFixed(1) : Math.round(value)}%`;
const yesterdayAt = { en: (time: string) => `yesterday at ${time}`, ko: (time: string) => `어제 ${time}`, ja: (time: string) => `昨日 ${time}`, zh: (time: string) => `昨天 ${time}` }[language];
/** What says a time takes longer to make than all the rest of what stands beside it, so one of each kind is kept. It is given the hour of here as one of UTC: somebody may travel. */
const sayers = new Map<string, Intl.DateTimeFormat>();
export function said(at: number, how: Intl.DateTimeFormatOptions): string {
  const kind = JSON.stringify(how), sayer = sayers.get(kind) ?? new Intl.DateTimeFormat(language, { ...how, timeZone: "UTC" });
  sayers.set(kind, sayer);
  return sayer.format(at - new Date(at).getTimezoneOffset() * 60_000);
}
/** `14:05`, `yesterday at 14:05`, `12/3 14:05`. */
export function timeOf(at: number): string {
  const time = said(at, { hour: "2-digit", minute: "2-digit" }), today = new Date(), days = Math.round((today.setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
  if (days <= 0) return time;
  return days === 1 ? yesterdayAt(time) : `${said(at, { ...new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }, month: "numeric", day: "numeric" })} ${time}`;
}
/** The clock's time today, with the day before that. */
export const clock = (at: number): string => new Intl.DateTimeFormat(language,
  Date.now() - at < DAY / 2 ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(at);

import { Check, Copy } from "lucide-react";
import type { Token, Tokens } from "marked";
import { type ReactNode, useEffect, useState } from "react";
import { t } from "../words.ts";
import { copy } from "../copy.ts";
import { said, timeOf } from "../times.ts";
import { chartOf } from "./charts.ts";
import { isBreak, plain } from "./markdown.tsx";
import { more } from "./more-words.ts";
import { isLined } from "./paths.ts";

/** What stands under an answer, or beside a message of one's own: its time, and copies of it as it was written and as plain words. */
export function Foot({ text, at, own }: { text: string; at: number | null; own?: boolean }) {
  const [failed, setFailed] = useState(false), done = (ok: boolean): void => setFailed(!ok);
  const time = at !== null && <time className="tabular-nums" dateTime={new Date(at).toISOString()} title={said(at, { dateStyle: "full", timeStyle: "medium" })}>{timeOf(at)}</time>;
  const ONLY_MOUSE = "touch:hidden", ONLY_TOUCH = "hidden touch:inline";
  return <>
    {own ? <>{time}{text && <Take label={more.copyMessage} words={() => text} done={done} />}</> : <>
      <Take label={more.copyMarkdown} words={() => text} done={done}><span className={ONLY_TOUCH}>MD</span></Take>
      <Take label={more.copyPlain} words={() => plainly(text)} done={done} sign={false}><span className={ONLY_TOUCH}>TXT</span><span className={ONLY_MOUSE}>{more.plain}</span></Take>
      {time}</>}
    {failed && <span className="ml-1 text-notice" role="alert">{more.notCopied}</span>}
  </>;
}

/** A spreadsheet would run such a cell; `-5` is a number, and `--force` a word. */
const FORMULA = /^(?:[=@]|[+-](?!(?:[\d.,]+%?|-?[a-z][\w-]*)$))/i;
/** The copies of a table: as it was written, and for a spreadsheet. */
export function TableCopies({ table: { raw, header, rows } }: { table: Tokens.Table }) {
  const [failed, setFailed] = useState(false), done = (ok: boolean): void => setFailed(!ok);
  const cell = ({ tokens }: Tokens.TableCell): string => { const words = wordsIn(tokens).split("\n").map((line) => line.trim()).join("\n").replace(FORMULA, "'$&"); return /[",\n]/.test(words) ? `"${words.replace(/"/g, '""')}"` : words; };
  return <>{failed && <span className="mr-1 text-notice" role="alert">{more.notCopied}</span>}
    <Take label={more.copyTable} words={() => raw.trim()} done={done}>MD</Take>
    <Take label={more.copyCsv} words={() => [header, ...rows].map((row) => row.map(cell).join(",")).join("\n")} done={done}>CSV</Take></>;
}
const wordsIn = (tokens: readonly Token[]): string => tokens.map((token) => token.type === "br" || isBreak(token) ? "\n" : token.type !== "image" && "tokens" in token && token.tokens ? wordsIn(token.tokens) : token.type === "text" ? plain(token["text"]) : "text" in token ? token.text as string : token.raw).join("");

/** `sign`: with a mouse it has the sign of a copy too, and not its words alone. */
function Take({ label, words, done, sign = true, children }: { label: string; words: () => string; done: (ok: boolean) => void; sign?: boolean; children?: ReactNode }) {
  const [copied, setCopied] = useState(false), Sign = copied ? Check : Copy;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1_500);
    return () => clearTimeout(timer);
  }, [copied]);
  return <button type="button" className="flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-sm px-1 hover:bg-hover hover:text-strong touch:min-h-11 touch:min-w-11" aria-label={copied ? t.copied : label} title={label}
    onClick={() => { void copy(words()).then((ok) => { setCopied(ok); done(ok); }); }}><Sign size={13} className={`${copied ? "text-done" : ""} ${sign || copied ? "" : "touch:block hidden"}`} />{children}</button>;
}

/** Markdown without its marks: of a link its words, and code as it is, without its fences. */
export function plainly(markdown: string): string {
  let fence: string | null = null;
  return markdown.split("\n").flatMap((line) => {
    const mark = /^[ \t]*(```+|~~~+)(.*)$/.exec(line);
    if (fence !== null) {
      if (!mark || !mark[1]!.startsWith(fence) || mark[2]!.trim()) return [line];
      fence = null;
      return [];
    }
    if (mark && !mark[2]!.includes("`")) { fence = mark[1]!; return []; }
    const chart = chartOf(line);
    if (chart) return [chart.title ?? chart.name];
    // the links last: what stands behind one is no part of a path in it
    return [line.replace(/(\*\*|__|~~|`)(?=\S)(.*?)\1/g, (all: string, mark: string, words: string, at: number, line: string) => mark === "__" && isLined(line.slice(0, at), line.slice(at)) ? all : words).replace(/!?\[([^[\]]*)\]\((?:https?:\/\/|mailto:)[^)\s]{0,2000}\)/gi, "$1").replace(/^(?:#{1,6}[ \t]+|>[ \t]?)/, "")];
  }).join("\n");
}

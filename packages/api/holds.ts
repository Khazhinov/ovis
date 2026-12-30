import { cells } from "../agents/screen.ts";

/** What it says, wrapped or not: without blanks, the lines of boxes, and what a terminal draws in its own way. */
export const squeezed = (text: string): string => Bun.stripANSI(text).normalize("NFC").replace(/[^\p{L}\p{N}!-~]+/gu, "");
/** Its words without what parts them: a line wraps them as it likes. */
export const bare = (text: string): string => text.normalize("NFC").replace(/\s+/g, "");
/** Its letters and digits alone, which every program draws as they are. A tab may stand there as `^I`, on one row or two. */
export const letters = (text: string): string => text.normalize("NFC").replace(/\^\s*I/g, " ").replace(/[^\p{L}\p{N}]+/gu, "");

/** What tells such words again: their letters, or all their signs where they have none. */
const telling = (words: string): ((text: string) => string) => letters(words) ? letters : bare;

/** What stands in a line for a long paste, `[paste #1 +30 lines]`. */
const FOLDED = /^\[paste[^[\]]*\](?:\s*#\d+)?$/i;
/** What stands there for a picture that was taken in, `[Image #1]`. */
const PICTURE = /\[(?:image|svg|pdf|video|audio|file)\b[^[\]]*\]/gi;
/** No program folds one row of fewer signs. */
const FOLDS = 100;
/** By so many rows of their end, or so many letters, words are known where a line has no room for the others. */
const ENDS = 3, MANY = 40;

/** Whether that sign is one for these words. Each program has so many blanks for a tab, and counts a sign of two units as one or two. */
function counts(sign: string, words: string): boolean {
  // "~3 lines" are those between the empty ones around them
  const [, many = "", what] = /(\d+) ?(line|char)/i.exec(sign) ?? [], text = sign.includes("~") ? words.trim() : words, rows = text.split("\n").length;
  if (!what) return rows === 1 && text.length > FOLDS;
  if (/line/i.test(what)) return Number(many) === rows;
  return (text.includes("\t") ? [1, 2, 3, 4, 8] : [0]).flatMap((blanks) => { const all = text.replaceAll("\t", " ".repeat(blanks)); return [all.length, Array.from(all).length, all.normalize("NFC").length]; }).includes(Number(many));
}

/** Whether a sign stands there for each path that does not, and the rest as it was: a program takes a picture out of a paste, and folds what is left where that is long. */
function pictured(typed: string, words: string, paths: readonly string[]): boolean {
  const here = letters(typed), signs = (text: string): number => text.match(PICTURE)?.length ?? 0, others = typed.replace(PICTURE, " ").trim(), isFolded = FOLDED.test(others);
  // one that somebody wrote may have blanks where it has a row to itself. Part by part: a pattern for all of them takes seconds for a picture that is sent as text
  return signs(typed) > 0 && [/\n/, /\s+/].some((parts) => {
    let rest = words, taken = 0;
    for (const path of [...paths, ...words.split(parts).filter((part) => /^\s*\S*[\\/]/.test(part))]) if (!here.includes(letters(path)) && rest.includes(path)) { rest = rest.replace(path, " "); taken++; }
    // a sign that somebody wrote themselves is one of their words
    return taken > 0 && signs(typed) === taken + (isFolded ? 0 : signs(words)) && (isFolded || letters(others) === letters(rest.replace(PICTURE, " ")));
  });
}

/**
 * Whether the line of an agent that reads so holds these words and nothing else. Their letters tell it: where a row ends, and
 * what is drawn for any other sign, is each program's own. `paths`: those of the files that go along, as the words have them.
 */
export function holds(line: string, words: string, paths: readonly string[] = []): boolean {
  const typed = line.trim(), here = letters(typed), ours = letters(words);
  // behind a "!" of the program's the agent runs them as a command, which no message is
  if (typed.startsWith("!") && !squeezed(words).startsWith("!")) return false;
  // without a letter all signs count, but for those that a terminal draws in its own way, as an emoji
  if (here === ours) return ours !== "" || bare(typed) === bare(words) || (typed !== "" && squeezed(words) === "");
  // a narrow pane breaks a sign at a blank, or within a word
  const signs = [" ", ""].map((blank) => typed.replace(/\s*\n\s*/g, blank)).filter((sign) => FOLDED.test(sign));
  if (signs.length > 0) return signs.some((sign) => counts(sign, words));
  const of = telling(typed);
  return pictured(typed, words, paths) || typed !== "" && of(words).endsWith(of(typed)) && (typed.split("\n").length >= ENDS || here.length >= MANY);
}

/** The letters of these rows, each with how it looks: "" for the terminal's own look. */
const drawnIn = (rows: readonly string[], of: (text: string) => string): { sign: string; look: string }[] => rows.flatMap(cells).flatMap(({ char, dim, italic, inverse, color }) =>
  of(char).split("").map((sign) => ({ sign, look: dim || italic || inverse || color ? `${dim} ${italic} ${inverse} ${color}` : "" })));

/** Whether what stands there behind these words looks otherwise than they do: the program proposes how they may go on, or left a letter of its own, and nobody typed that. */
export function proposes(screen: string, line: string, words: string): boolean {
  const of = telling(words), here = of(line), ours = of(words);
  if (here.length <= ours.length || !here.startsWith(ours)) return false;
  const drawn = drawnIn(screen.split(/\r?\n/), of), at = drawn.map(({ sign }) => sign).join("").lastIndexOf(here) + ours.length;
  return at >= ours.length && drawn.slice(at, at + here.length - ours.length).every(({ look }) => look !== "" && look !== drawn[at - 1]?.look);
}

/**
 * Whether these words fill the terminal, or the part over its lowest rule, and leave nothing by which its line is known. What
 * a program asks or lists there has more than one look, and nobody's words do.
 */
export function fills(screen: string, words: string): boolean {
  const rows = screen.split(/\r?\n/), rules = rows.flatMap((row, at) => /^─{8,}/.test(Bun.stripANSI(row)) ? [at] : []), those = rows.slice((rules.at(-2) ?? -1) + 1, rules.at(-1)).filter((row) => Bun.stripANSI(row).trim());
  const of = telling(Bun.stripANSI(those.join(""))), drawn = drawnIn(those, of), here = drawn.map(({ sign }) => sign).join("");
  return here !== "" && of(words).endsWith(here) && new Set(drawn.map(({ look }) => look)).size === 1 && (those.length >= ENDS || here.length >= MANY);
}

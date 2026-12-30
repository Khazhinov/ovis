/** What runs a script: node, bun and Python, which a Mac may write with a capital. */
const RUNTIME = /(?:^|\/)(?:(bun|node(?:js)?)|python[\d.]*)(?:\.exe)?$/i;

/** What a command runs, by its path with `/` on every system: its program, or the script that this hands to node, bun or Python. "" where that is code, or a module: no name of a file tells of it. */
export function programIn(argv: readonly string[]): string {
  const [program = "", ...rest] = argv.map((word) => word.replaceAll("\\", "/")), [isRuntime, js] = RUNTIME.exec(program) ?? [];
  if (isRuntime === undefined) return program;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (!word.startsWith("-")) return word;
    // behind these letters Python takes a value: what is left of the word, or else the next one
    const [, letter, value] = js ? [] : /^-(?!-)[^cmXWQ]*([cmXWQ])(.*)/s.exec(word) ?? [];
    if (js ? /^(?:-e|-p|--eval|--print)$/.test(word) : letter === "c" || letter === "m") return "";
    if (letter && !value) at++;
  }
  return "";
}

/** The words that have it work for another program, which talks to it message by message or over a protocol, and those that have it print one answer and end. */
const FED = /\0(?:--input-format[\0=]stream-json|--mode[\0=]rpc|(?:--(?:experimental-)?)?acp|serve|app-server|mcp-server)\0/, PRINTS = /\0(?:-p|--print|--output-format[\0=][^\0]*|exec)\0/;
/** A command's words, without its program and those behind `--`, which are a message. */
const wordsOf = ([, ...rest]: readonly string[]): string => `\0${rest.slice(0, [...rest, "--"].indexOf("--")).join("\0")}\0`;
/** Whether another program feeds it, and has the terminal itself. */
export const isFed = (argv: readonly string[]): boolean => FED.test(wordsOf(argv));
/** Whether somebody can type to it in its terminal. */
export const isTypedTo = (argv: readonly string[]): boolean => !isFed(argv) && !PRINTS.test(wordsOf(argv));

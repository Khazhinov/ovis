import { expect, it } from "bun:test";
import type { Token, Tokens } from "marked";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { numbersOf } from "./footnotes.ts";
import { reader, tokensOf } from "./lexer.ts";
import { pathsIn } from "./paths.ts";

/** What means something in Markdown, in an address or in a path, and what stands between two of them. */
const SIGNS = ["*", "**", "_", "__", "~", "~~", "`", "``", "```", "[", "]", "](", "(", ")", "![", "<", ">", "\\", "&amp;", "$", "$$", "\\(", "\\)", "\\[", "\\]", "[^", "[^1]", "[^1]: ", "|", "|---|", "| a |", "#", "# ", "+", "- ", "* ", "1. ", "===", "---", "> ", "~~~", "```text\n", "<a ", "<a>", "<!--", "-->", "[a]: b\n", "[a](b)", "https://", "http://a.b", "www.", "a@b.c", "@", "/", ".", ":", "{", "}", "\"", "\uE200visualize\uE202", ":codex-file-citation{", ":codex-file-citation{path=\"/a.b\" purpose=\"output\"}", "a", "b ", "1", "한", "。", "é", "😀", " ", "  ", "    ", "\t", "\n", "\n", "\n\n", "\u3000"];
const few = (least: number, most: number) => fc.array(fc.constantFrom(...SIGNS), { minLength: least, maxLength: most }).map((all) => all.join(""));
/** Lines with what may stand before each of them, as somebody quotes a list. */
const lines = fc.array(fc.tuple(fc.array(fc.constantFrom("> ", "> ", "- ", "1. ", "  ", "# "), { maxLength: 4 }), fc.constantFrom("a", "b", "---", "```", "| a |", "")).map(([before, word]) => `${before.join("")}${word}\n`), { minLength: 1, maxLength: 4 }).map((all) => all.join(""));

it("reads a text in the time that its length says, whatever few signs it has over and over (#547, #574)", () => {
  /** About so many signs: `body` as often as it goes, `more` as often behind it, and an end. */
  const made = ([body, more, end]: readonly [string, string, string], length: number): string => { const half = more ? length / 2 : length; return body.repeat(half / body.length) + (more && more.repeat(half / more.length)) + end; };
  const took = (text: string): number => {
    const from = performance.now(), tokens = tokensOf(text);
    numbersOf((each) => { void reader.walkTokens(tokens, each); });
    void reader.walkTokens(tokens, (token: Token) => { if (token.type === "text") pathsIn(token["text"]); });
    return performance.now() - from;
  };
  fc.assert(fc.property(fc.oneof(few(1, 4), lines), fc.oneof({ weight: 2, arbitrary: fc.constant("") }, few(1, 3)), fc.oneof(fc.constant(""), few(1, 4)), (...shape) => {
    const [short, long] = [made(shape, 2_000), made(shape, 16_000)], most = 8 * 4 * Math.max(1, Math.min(took(short), took(short), took(short)));
    // eight times as long is eight times as much, and 64 times where each sign looks through all that is behind it. A machine that has other work gets some more tries
    let ms = Infinity;
    for (let tries = 0; tries < 5 && ms > most; tries++) ms = took(long);
    expect(ms).toBeLessThan(most);
  }), {
    numRuns: 60, endOnFailure: true,
    examples: [["\\[\n", "", ""], ["- a\n", "  x\n", ""], ["~~a ", "", ""], ["__a b_ ", "", ""], ["**a ", "", "b**"], ["*a ", "b* ", ""], ["_", "", " x"], ["$", "", ""], ["- ", "", "a\nb"], [">", "", "\na"], ["{\n>```\n", "", ""], ["\\```\n", "", ""], ["[a](b", "", ")"], ["https://a.b", "", ""], ["@/a.b", "", ""], ["  ", "", "a"], ["```text\n```bash\n```\n", "", ""], ["[^1]: ", "", ""], ["a\n\n", "", ""], ["> - a\nb\n> # a\n", "", ""], ["> > 1. a\nb\n> > ---\n", "", ""], ["> - a\nb\n> ```\n> ```\n", "", ""], [`${">".repeat(50)} a\n`, "", ""]],
  });
}, 60_000);

it("reads a long quote as it reads each part of it by itself, also where a line goes on without its sign (#547, #574)", () => {
  const PARTS = ["> a\n> b\n", "> a\nb\n", "> - a\nb\n", "> - a\n> - b\n>   c\n", "> 1. a\n> 2. b\nc\n", "> # a\n", "> **a** `b`\n", "> - [ ] a\nb\n", "> > a\nb\n", "> > - a\n> b\n", "> | a |\n> |---|\n> | b |\n", "> a\n> ===\n", "> <div>\n>\n> a\n", "> $$\n> a\n> $$\n", "> [a]\n>\n> [a]: b\n", "> ```ts\n> - a\n> ```\n", "> ```text\n> a\n> ```bash\n> b\n> ```\n> c\n> ```\n"];
  // few kinds of them: some make the reader take all of a quote at once
  const quote = fc.uniqueArray(fc.constantFrom(...PARTS), { minLength: 1, maxLength: 4 }).chain((some) => fc.array(fc.constantFrom(...some), { minLength: 2, maxLength: 200, size: "max" }));
  const meant = (tokens: readonly Token[]): unknown => JSON.parse(JSON.stringify(tokens.filter(({ type }) => type !== "space"), (name, value: unknown) => name === "raw" ? undefined : value));
  const inside = (text: string): Token[] => { const all = tokensOf(text); expect(all).toHaveLength(1); return (all[0] as Tokens.Blockquote).tokens; };
  fc.assert(fc.property(quote, (parts) => {
    expect(meant(inside(parts.join("> ***\n")))).toEqual(parts.flatMap((one, i) => [...i ? [{ type: "hr" }] : [], ...meant(inside(one)) as unknown[]]));
  }), { numRuns: 60, examples: [[Array.from({ length: 100 }, (_, i) => PARTS[i % 3 ? 2 : 16]!)], [Array.from({ length: 200 }, (_, i) => PARTS[i % 3 ? 2 : 6]!)]] });
});

it("takes a line separator for a sign like any other, wherever it stands in the words of a text (#547)", () => {
  const word = fc.string({ unit: fc.constantFrom("a", "Z", "7", "한", "é"), minLength: 1, maxLength: 6 });
  const block = fc.constantFrom(...["#", "\n===", "- ", "1. ", "> ", "**", "~~", "[", "|", "||", "```", "[^1]: ", "`", "$$"] as const);
  const written = (kind: string, words: string): string => ({
    "#": `# ${words}`, "\n===": `${words}\n===`, "**": `See **${words}** there`, "~~": `~~${words}~~`, "[": `[${words}](https://a.dev)`, "|": `| ${words} | b |\n|---|---|\n| 1 | 2 |`, "||": `| a | b |\n|---|---|\n| ${words} | 2 |\n| 3 | 4 |`,
    "```": `\`\`\`\n${words}\n\`\`\``, "`": `Run \`${words}\` now`, "$$": `$$\n${words}\n$$`,
  } as Record<string, string>)[kind] ?? `${kind}${words}\n${kind}${words}`;
  fc.assert(fc.property(fc.array(fc.tuple(block, word, word), { minLength: 1, maxLength: 5 }), fc.constantFrom("\u2028", "\u2029"), (blocks, separator) => {
    const text = (sign: string): string => blocks.map(([kind, one, other]) => written(kind, one + sign + other)).join("\n\n");
    expect(JSON.stringify(tokensOf(text(separator))).replaceAll(separator, "x")).toBe(JSON.stringify(tokensOf(text("x"))));
  }), { examples: [[[["**", "Here it is", "and more"], ["- ", "o", "ne"]], "\u2028"]] });
});

it("shows words as they are marked, however deep they stand in each other, and right at a word of Korean or Japanese (#7783, #8124, #8180)", () => {
  interface Marked { sign: string; words: (string | Marked)[]; behind: string }
  const plain = fc.constantFrom("word", "두", "가(나)", "(곁)", "“q”", "「말」", "x_y", "3~6", "*", "a.ts", "src/__tests__/a.ts", "`*`", "[a_b](https://a.dev/_c)", "😀");
  const { any } = fc.letrec<{ any: string | Marked; marked: Marked }>((tie) => ({
    any: fc.oneof({ maxDepth: 5, depthSize: "small" }, { weight: 2, arbitrary: plain }, { weight: 1, arbitrary: tie("marked") }),
    marked: fc.record({ sign: fc.constantFrom("*", "**", "~~", "_", "__"), first: plain.filter((one) => one !== "*"), words: fc.array(tie("any"), { maxLength: 3 }), last: plain.filter((one) => one !== "*"), behind: fc.constantFrom("", "", "는", "を", ".") })
      // a line within a word is a letter of it
      .map(({ sign, first, words, last, behind }) => ({ sign, words: [first, ...words, last], behind: sign.startsWith("_") ? "" : behind })),
  }));
  const written = (one: string | Marked): string => typeof one === "string" ? one : `${one.sign}${one.words.map(written).join(" ")}${one.sign}${one.behind}`;
  const LOOKS: Record<string, string> = { "*": "em", _: "em", "**": "strong", __: "strong", "~~": "del" };
  const meant = (one: string | Marked): string => typeof one === "string" ? one.replace(/`/g, "").replace(/\[(.*)\]\(.*\)/, "$1") : `<${LOOKS[one.sign]}>${one.words.map(meant).join(" ")}</>${one.behind}`;
  const shown = (tokens: readonly Tokens.Generic[]): string => tokens.map((token) => token.type in { em: 1, strong: 1, del: 1 } ? `<${token.type}>${shown(token.tokens!)}</>` : token.tokens ? shown(token.tokens) : token["text"] ?? token.raw).join("");
  fc.assert(fc.property(fc.array(any, { minLength: 1, maxLength: 5 }), (words) => {
    expect(shown(tokensOf(`So ${words.map(written).join(" ")}`))).toBe(`So ${words.map(meant).join(" ")}`);
  }), { examples: [[[{ sign: "**", words: ["가(나)"], behind: "는" }, "3~6", "src/__tests__/a.ts"]]] });
});

it("keeps a text with code of its own in one block, wherever its writer closed all of them (#8766)", () => {
  const line = fc.constantFrom("Do this", "- one", "", "  set in", "# So", "$ make", "> a", "~~~", "1. b"), language = fc.constantFrom("bash", "ts", "json title=\"a.json\"", "text");
  const code = fc.tuple(language, fc.array(line, { maxLength: 3 })).map(([of, lines]) => [`\`\`\`${of}`, ...lines.filter((one) => one !== "~~~"), "```"].join("\n"));
  const inside = fc.tuple(fc.array(line.filter((one) => one !== "~~~"), { minLength: 1, maxLength: 3 }), code, fc.array(fc.oneof(line.filter((one) => one !== "~~~"), code), { maxLength: 4 })).map(([first, one, more]) => [...first, one, ...more].join("\n"));
  fc.assert(fc.property(fc.constantFrom("text", "", "md", "prompt", "Markdown"), inside, fc.array(code, { maxLength: 2 }), fc.boolean(), (of, inner, others, grows) => {
    const whole = `Send it:\n\n\`\`\`${of}\n${inner}\n\`\`\`\n\nThat is all.\n\n${others.join("\n\n")}`, tokens = tokensOf(whole, grows).filter(({ type }) => type !== "space") as Tokens.Generic[];
    expect(tokens.slice(0, 3).map(({ type, text }) => [type, text])).toEqual([["paragraph", "Send it:"], ["code", inner], ["paragraph", "That is all."]]);
    expect(tokensOf(whole).map(({ raw }) => raw).join("")).toBe(whole);
  }), { examples: [["text", "Do this\n\n```bash\nmake\n```\n\nThen report.", [], false]] });
});

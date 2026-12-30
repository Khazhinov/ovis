import { expect, it } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { calledIn } from "./called.ts";

/** What an agent does by name, and whether it does so anywhere in a message. */
const NAMES = new Map([["/review", true], ["/review-pr", true], ["/git:commit", true], ["$tidy", true], ["/model", false], ["/v1.2", false]]);
/** Words, and what has the letters of a name and is none. */
const OTHERS = ["and", "the", "/tmp/review", "/review/x", "a/review", "src/review.ts", "/review.ts", "https://x.y/review", "~/review", "$HOME", "5$tidy", "/reviews", "/review-prs", "$tidy-up", "/tidy", "$review", "/", "$"];

it("finds the commands and skills that a message calls, each as far as its name goes, those that count only at the beginning only there, and nothing in a path, a price or a longer name (#2560)", () => {
  const word = fc.record({ said: fc.oneof(fc.constantFrom(...NAMES.keys()), fc.constantFrom(...OTHERS)), before: fc.constantFrom("", "", "(", "“"), after: fc.constantFrom("", "", ".", ",", "?", ")", "…", "를") });
  fc.assert(fc.property(fc.constantFrom("", " ", "\n\n"), fc.array(word, { maxLength: 8 }), fc.constantFrom(" ", "\n"), (blank, words, between) => {
    let text = blank;
    const called: [number, string][] = [];
    for (const { said, before, after } of words) {
      const isFirst = text.trim() === "" && before === "";
      text += before;
      if (NAMES.get(said) || (NAMES.has(said) && isFirst)) called.push([text.length, said]);
      text += `${said}${after}${between}`;
    }
    expect(calledIn(text, NAMES).map(({ from, to }) => [from, text.slice(from, to)])).toEqual(called);
  }), { examples: [["", [{ said: "/review-pr", before: "", after: "" }, { said: "the", before: "", after: "" }], " "]] });
});

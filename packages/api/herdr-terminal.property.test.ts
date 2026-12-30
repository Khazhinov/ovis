import { afterEach, beforeEach, expect, it, jest } from "bun:test";
import { fc } from "../protocol/property.test-helpers.ts";
import { herdrTerminal, type Took } from "./herdr-terminal.ts";
import type { Grid } from "./terminal.ts";

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

/** A letter with the cells that it has in herdr. */
interface Letter { letter: string; cells: number }
/** Every terminal gives these the same. */
const sure: fc.Arbitrary<Letter> = fc.constantFrom({ letter: "é", cells: 1 }, { letter: "…", cells: 1 }, { letter: "─", cells: 1 }, { letter: "가", cells: 2 }, { letter: "漢", cells: 2 }, { letter: "Ａ", cells: 2 });
/** And these not: herdr 0.9.5 has fewer for some of them than are counted here, and more for others, but no more than the letters and marks that they are made of. */
const doubtful: fc.Arbitrary<Letter> = fc.constantFrom("नि", "स्ते", "त्व्व", "বা", "মি", "ழ்", "தி", "తె", "ഷം", "ക്ഷി", "น้ำ", "ក្ម", "မြ", "لَّ", "שָׁ", "e\u0301", "⚠\ufe0f", "👍🏽", "👨\u200d👩\u200d👧", "🇰🇷", "🇰", "🫩", "\u0d3a", "ꦗ꧀ꦮ").chain((letter) => fc.record({ letter: fc.constant(letter), cells: fc.integer({ min: 1, max: Math.max(2, Array.from(letter).length) }) }));
const plain: fc.Arbitrary<Letter> = fc.constantFrom("a", " ", "~").map((letter) => ({ letter, cells: 1 })), row = fc.array(fc.oneof({ weight: 4, arbitrary: plain }, { weight: 2, arbitrary: sure }, { weight: 3, arbitrary: doubtful }), { maxLength: 30 });

/** An update that paints these rows whole at that width, as herdr 0.9.5 was recorded to write it: it says where it is at the beginning of each, and behind each letter that is none of the plain ones. */
function painted(rows: readonly (readonly Letter[])[], columns: number): string {
  return `\x1b[?2026h\x1b[?25l\x1b]8;;\x1b\\${rows.map((letters, row) => {
    let text = `\x1b[${row + 1};1H\x1b[0;39;49m`, column = 1;
    for (const { letter, cells } of letters) {
      if (column + cells > columns + 1) break;
      column += cells;
      text += letter > "~" && column <= columns ? `${letter}\x1b[${row + 1};${column}H` : letter;
    }
    return text + " ".repeat(columns + 1 - column);
  }).join("")}\x1b[0m\x1b[1;1H\x1b[?25l\x1b[?2026l`;
}

it("gives whoever comes the whole screen, whatever letters stand on it and however many cells herdr gives them, and none that was painted for another size or not whole (#2324)", async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 8, max: 40 }), fc.array(row, { minLength: 2, maxLength: 5 }), fc.constantFrom("whole", "whole", "narrower", "wider", "a row less", "a row more", "a piece is missing"), async (columns, letters, is) => {
    // one row of plain letters says how wide it was painted
    const rows = [...letters, [{ letter: "a", cells: 1 }]], grid: Grid = { columns: columns + (is === "narrower" ? 1 : is === "wider" ? -1 : 0), rows: rows.length + (is === "a row less" ? 1 : is === "a row more" ? -1 : 0) };
    let took: Took | undefined, screens = 0, text = "";
    const terminal = await herdrTerminal({
      size: async () => grid, own: async () => grid, place: async () => "", screen: async () => "", arrow: async () => {},
      hold: (_, __, to) => { took = to; return { over: Promise.resolve(), type() {}, size() {}, paint() {}, leave() {}, kill() {} }; },
    }, null, false);
    const look = terminal.look({ screen: () => { screens++; }, print: (bytes) => { text += Buffer.from(bytes).toString(); }, shown() {}, end() {} }, 0);
    const update = painted(rows, columns), sent = is === "a piece is missing" ? update.replace(`\x1b[${rows.length};1H\x1b[0;39;49ma `, `\x1b[${rows.length};1H\x1b[0;39;49ma\x1b[${rows.length};3H`) : update;
    took!(Buffer.from(sent).toString("latin1"));
    look.leave();
    expect([is, screens, text]).toEqual(is === "whole" ? [is, 1, sent] : [is, 0, ""]);
  }), { examples: [[20, [[{ letter: "हि", cells: 2 }, { letter: "न्दी", cells: 2 }], []], "whole"]] });
});

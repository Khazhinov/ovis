import { afterEach, beforeEach, expect, it } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import type { TerminalWord, ViewerWord } from "../../../../packages/wire/v1.ts";
import { type Grid, same, TerminalConnection } from "./connection.ts";

/** The connection of the browser, whose other end the test has. */
class Socket {
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static last: Socket;
  readyState = 1;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  readonly sizes: Extract<ViewerWord, { type: "size" }>[] = [];
  constructor() { Socket.last = this; }
  send(said: string | Uint8Array): void { const word = typeof said === "string" ? JSON.parse(said) as ViewerWord : null; if (word?.type === "size") this.sizes.push(word); }
  says(word: TerminalWord): void { this.onmessage?.({ data: JSON.stringify(word) }); }
  close(): void { this.onmessage = null; }
}
const before = { window: globalThis.window, document: globalThis.document, location: globalThis.location, WebSocket: globalThis.WebSocket };
beforeEach(() => { Object.assign(globalThis, { window: new EventTarget(), document: Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true }), location: { origin: "http://desk.test" }, WebSocket: Socket }); });
afterEach(() => { Object.assign(globalThis, before); });

const grid: fc.Arbitrary<Grid> = fc.record({ columns: fc.constantFrom(50, 90, 120), rows: fc.constantFrom(20, 40) });
/** What happens to the terminal of a window: another size, given by this window (`yours`) or by somebody else; the window has other room; what is chosen for it; a press of the mouse. */
type Step = { has: Grid; yours: boolean } | { room: Grid } | { chooses: "fit" | "own" | "alone" } | "press";
const step: fc.Arbitrary<Step> = fc.oneof(fc.record({ has: grid, yours: fc.boolean() }), fc.record({ room: grid }), fc.record({ chooses: fc.constantFrom("fit" as const, "own" as const, "alone" as const) }), fc.constant("press" as const), fc.constant("press" as const));

it("gives a terminal the size of its window again with a press of the mouse, where it is to have that and has another by now, and with no other press (#839)", () => {
  fc.assert(fc.property(grid, fc.constantFrom("always" as const, "alone" as const), fc.array(step, { maxLength: 10 }), (first, fit, steps) => {
    const line = new TerminalConnection("/v1/panes/p/terminal", { show: async () => {}, print: async () => {}, resized() {} }, first, 0, fit, { hasAgent: () => false, hides: () => false, question: () => null });
    try {
      Socket.last.says({ type: "here", mark: "one", typed: null, goes_on: false, types: true });
      let room = first, wants = fit === "always", has: Grid | null = null;
      for (const step of [...steps, "press" as const]) {
        const { sizes } = Socket.last, { length } = sizes;
        if (step === "press") {
          line.pressed();
          expect(sizes.slice(length)).toEqual(wants && !same(has, room) ? [{ type: "size", ...room, wish: expect.any(Number) }] : []);
        } else if ("has" in step) {
          has = step.has;
          for (const word of [{ type: "screen", ...step.has, yours: step.yours }, { type: "shown" }] as const) Socket.last.says(word);
        } else if ("room" in step) line.room(room = step.room);
        else {
          wants = step.chooses === "fit";
          if (wants) line.size(room); else if (step.chooses === "own") line.own(); else line.alone();
        }
      }
    } finally { line.close(); }
  }), { examples: [
    // a shell on herdr-core asks for no mouse: nothing of the press goes there by itself
    [{ columns: 120, rows: 40 }, "always", [{ has: { columns: 50, rows: 20 }, yours: false }, "press"]],
  ] });
});

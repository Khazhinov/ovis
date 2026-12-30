import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fc } from "../../protocol/property.test-helpers.ts";
import { agentOf } from "../index.ts";

const agy = agentOf("agy")!, NOW = " (alt+m to send immediately)";
/** Its screen, so many columns wide: what was said last, the messages that it keeps, and its line with the row under that. */
function drawn({ said, keeps, wide, works, between }: { said: readonly string[]; keeps: readonly string[]; wide: number; works: boolean; between: boolean }): string {
  const rule = "─".repeat(wide), row = (text: string, end: string): string => { const room = wide - 2 - end.length; return `▸ ${text.length > room ? `${text.slice(0, room - 3)}...` : text}${end}`; };
  const hint = keeps.length > 0 ? "  Press up to edit queued messages" : works ? "esc to cancel" : "? for shortcuts";
  return ["> Run the tests", "", ...said, "", ...keeps.map((text, at) => row(text, at === keeps.length - 1 ? NOW : "")), ...between ? ["  ● Subagent(Look at the door)  Running"] : [], rule, ">", rule, `${hint}${" ".repeat(wide > 80 ? 30 : 4)}Gemini 4 Neon · high`].join("\n");
}

const words = fc.string({ minLength: 1, maxLength: 160 }).map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
it("tells of the messages that Antigravity keeps until its turn or its jobs are over, whatever they say and however narrow it is, and of none where it keeps none (#5657)", () => {
  fc.assert(fc.property(fc.record({
    said: fc.array(fc.oneof(words, fc.constantFrom("▸ Thought for 8s, 310 tokens", `▸ Say it twice${NOW}`, "Press up to edit queued messages")), { maxLength: 3 }),
    keeps: fc.array(words, { maxLength: 4 }), wide: fc.integer({ min: 60, max: 200 }), works: fc.boolean(), between: fc.boolean(),
  }), (screen) => {
    const { keeps, between } = screen, count = agy.queued?.(drawn(screen));
    // with something else over its line nobody sees how many
    expect(count).toBe(between ? Math.min(1, keeps.length) : keeps.length);
  }), { examples: [[{ said: ["They run in the background."], keeps: ["Then push it"], wide: 120, works: false, between: false }]] });
  expect(agy.queued?.(readFileSync(new URL("recordings/1.6.3-input-queued.ansi", import.meta.url), "utf8"))).toBe(1);
});

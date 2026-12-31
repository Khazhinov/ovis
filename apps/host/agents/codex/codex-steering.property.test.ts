import { expect, test } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { interruptCodexSteering } from "./codex-steering.ts";

test("Send now can leave a follow-up in Codex's steering buffer without ending the turn", async () => {
  const key = "OVIS_CODEX_SEND_NOW_INTERRUPT";
  const previous = process.env[key];
  try {
    process.env[key] = "0";
    await fc.assert(fc.asyncProperty(fc.stringMatching(/^[a-zA-Z0-9]{1,24}$/), async (text) => {
      const working = "• Working (2s • esc to interrupt)\n";
      const panel = "• Messages to be submitted after next tool call (press esc to interrupt and send immediately)\n";
      const submitted = { agent: "codex", working: true, screen: working + "› " + text };
      const events: string[] = [];
      const outcome = await interruptCodexSteering(true, text, submitted, {
        read: async () => ({ ...submitted, screen: working + panel + "  ↳ " + text + "\n› Ask Codex to do anything\n  gpt-6.1 default · /work\n" }),
        restarting: () => { events.push("restart"); },
        press: async (name) => { events.push(name); },
      });
      expect(events).toEqual([]);
      expect(outcome).toBe("unconfirmed");
    }), { examples: [["continue"]] });
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

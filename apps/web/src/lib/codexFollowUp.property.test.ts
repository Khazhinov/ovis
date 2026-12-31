import { expect, test } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { codexFollowUp, followUpKey } from "./codexFollowUp.ts";
import type { ScreenRows } from "./terminalScreen.ts";

const working = "• Working (2s • esc to interrupt)";
const compact = "• Compacting context (37s • esc to interrupt)\n  └ Making room to continue.";
const empty = "Ask Codex to do anything";
const panel = (text: string) => "• Queued follow-up inputs\n  ↳ " + text + "\n    shift+← edit last queued message";

function screen(status: string, draft = empty, sent: string[] = []) {
  const lines = [...status.split("\n"), "", ...("› " + draft).split("\n"), "", "  GPT-6.3 Astra high · /project", "← for agents"];
  const buffer = {
    viewportY: 0, baseY: 0, cursorY: lines.length - 4, cursorX: draft === empty ? 2 : 2 + draft.length,
    getLine: (y: number) => ({ translateToString: () => lines[y] ?? "" }),
  } as unknown as ScreenRows;
  return codexFollowUp(buffer, lines.length, sent);
}

test("only the recalled message can be submitted and compaction cannot be interrupted", () => {
  fc.assert(fc.property(fc.stringMatching(/^[a-zA-Z0-9]{1,24}$/), (text) => {
    const requested = screen(compact + "\n" + panel(text))!;
    expect(requested).toEqual({ state: "compact", text });
    expect(followUpKey(requested, requested, false)).toBeNull();
    const ready = screen(working + "\n" + panel(text));
    expect(followUpKey(requested, ready, false)).toBe("ArrowLeft");
    expect(followUpKey(requested, ready, true)).toBeNull();
    expect(followUpKey(requested, screen(working, text), true)).toBe("Enter");
    expect(followUpKey(requested, screen(working, text + " changed"), true)).toBeNull();
    expect(followUpKey(requested, screen(working + "\n" + panel(text + " changed")), false)).toBeNull();
    expect(screen(working + "\n" + panel(text), "draft")).toBeNull();
    expect(screen(working + "\n" + panel("first\n  ↳ " + text))).toBeNull();
    expect(screen(working + "\n" + panel(text + "\n    …"))).toBeNull();
  }), { examples: [["Уточнить задачу"]] });
  expect(screen(working + "\n• Queued follow-up inputs\n  ? 1 question\n    alt+↑ to answer")).toBeNull();
});

test("wrapped queue under a clipped review status needs the original and the full recalled draft", () => {
  const review = "• Reviewing approval request (2m 38s • esc to interrup…\n  └ /bin/bash -lc 'echo hello'…";
  const preview = "Проверь доставку сообщения\n    при повторном открытии\n    …";
  const full = "Проверь доставку сообщения при повторном открытии приложения";
  const live = review + "\n" + panel(preview);
  const item = screen(live, empty, [full])!;
  expect(item).toEqual({ state: "queued", text: full });
  expect(screen(live)).toBeNull();
  expect(screen(live, empty, [full, full + "!"])).toBeNull();
  expect(screen(live + "\n  1. Allow")).toBeNull();
  expect(screen(working + "\n" + panel("hello\n    world"))?.text).toBe("hello world");
  expect(followUpKey(item, screen(review, full.replace(" при", "\n  при")), true)).toBe("Enter");
  expect(followUpKey(item, screen(review, full + "!"), true)).toBeNull();
});

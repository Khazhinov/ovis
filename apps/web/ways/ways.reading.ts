import { ok } from "node:assert/strict";
import { see, until, type Ways } from "./ways.ts";

/** What the chat does while somebody reads in it and writes to it. */
export const READING_WAYS: Ways = {
  "an answer that the page asked for over a line that was dead comes as soon as there is another one": { async walk({ page, pc, open }) {
    pc.gone("question:q1");
    await open();
    await see(page.getByRole("log"));
    await Bun.sleep(500);
    const asks = (): number => pc.came.filter((path) => path.startsWith("/v1/panes/pay/chat")).length, before = asks();
    // the last word that comes over the line says that there is more, and the question for that never arrives
    pc.hung = true;
    pc.say("pay", { type: "text", id: "late", at: Date.now(), text: "All of them pass now." });
    await until(() => asks() > before);
    pc.silences += 1;
    pc.hung = false;
    const from = performance.now();
    await page.getByText("All of them pass now.").waitFor({ timeout: 25_000 });
    const ms = performance.now() - from;
    // so long it takes until the page is sure that the line is dead
    ok(ms < 9_000, `The answer came after ${Math.round(ms)} ms`);
  } },
};

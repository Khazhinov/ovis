import { equal, ok } from "node:assert/strict";
import { talk } from "./shop.ts";
import { box, gone, see, until, type Ways } from "./ways.ts";

const DESK = { size: { width: 1280, height: 800 }, device: { platform: "Linux x86_64", touch: 0 } } as const;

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
  "a message that the agent keeps until its jobs are over says that it waits, for as long as that takes, and stands once as it has it": { async walk({ page, pc, open }) {
    pc.gone("question:q1");
    pc.change("pay", { status: "done", since: Date.now() - 60_000, agent: { id: "agy", name: "Antigravity" }, backgroundCount: 2 });
    pc.chats.set("pay", [{ type: "user", id: "a", at: Date.now() - 120_000, text: "Run the tests", files: [] }, { type: "text", id: "b", at: Date.now() - 60_000, text: "They run in the background." }]);
    pc.onMessage = () => { pc.waits.add("pay"); };
    await page.clock.install();
    await open();
    await box(page).fill("Then push it");
    await page.getByRole("button", { name: "Send", exact: true }).tap();
    await until(() => pc.typed.length === 1);
    const mine = page.locator(".mine", { hasText: "Then push it" });
    for (let i = 0; i < 6; i++) { await page.clock.fastForward("00:12"); await Bun.sleep(300); }
    await see(mine.getByText("Waits its turn"));
    equal(await page.getByText("Not in the conversation.").count(), 0);
    pc.waits.delete("pay");
    pc.say("pay", { type: "user", id: "c", at: Date.now(), text: "Then push it", files: [] });
    await gone(mine);
    equal(await page.getByRole("log").getByText("Then push it").count(), 1);
  } },
  ...Object.fromEntries([["on a phone", {}], ["on a PC", DESK]].map(([where, how]) => [`a message that was just sent stands still ${where as string}, whatever is said of it until the agent has it`, { ...how as object, async walk({ page, pc, open }) {
    pc.gone("question:q1");
    pc.chats.set("pay", talk(...Array.from({ length: 30 }, (_, i) => ({ type: i % 5 === 0 ? "user" as const : "text" as const, text: `Line ${i}. ${"More words of it. ".repeat(i % 7)}` }))));
    await page.clock.install();
    await open();
    await see(page.getByText("Line 29."));
    let n = 0;
    for (const status of ["idle", "working"] as const) for (const late of [0, 5_000]) for (const more of ["", "It goes on for some lines, as somebody has much to say. ".repeat(6).trim(), "One\n\ntwo\n\nthree"]) {
      const text = `Message ${n += 1}. ${more}`.trim(), mine = page.locator(".me").last(), at: number[] = [], look = async (): Promise<void> => { at.push(Math.round((await mine.boundingBox())!.y)); };
      pc.change("pay", { status, since: Date.now() - 60_000 });
      pc.delayMs = late > 0 ? 700 : 0;
      await box(page).fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await until(async () => (await mine.innerText()).startsWith(`Message ${n}.`));
      await page.clock.runFor(300);
      await look();
      // until then it could be taken back, and the button for that needs its room: the page's clock is faster than what it writes down
      await until(() => pc.came.filter((path) => path === "/v1/panes/pay/message").length === n);
      // by now it is told that it is on its way, or waits
      await page.clock.runFor(2_500);
      await look();
      pc.delayMs = 0;
      await until(() => pc.typed.length === n);
      await page.clock.runFor(late + 300);
      await look();
      pc.say("pay", { type: "user", id: `said${n}`, at: Date.now(), text, files: [] });
      await gone(page.locator(".mine"));
      await page.clock.runFor(300);
      await look();
      ok(Math.max(...at) - Math.min(...at) <= 1, `${status}, ${late} ms, ${text.length} letters: it stood at ${at.join(", ")} px`);
      pc.say("pay", { type: "text", id: `answer${n}`, at: Date.now(), text: `Done with ${n}.`, ends: true });
      await see(page.getByText(`Done with ${n}.`));
    }
  } }] as const)),
};

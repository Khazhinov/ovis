import { deepEqual, equal, ok } from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { box, see, tap, until, type Ways } from "./ways.ts";

/** Only the static files a phone carries can answer. There is no route to a test PC here either. */
export const DEMO_WAYS: Ways = {
  "the public demo takes answers and keys without a PC and forgets them on reload": { async walk({ page }) {
    const dir = mkdtempSync(join(tmpdir(), "ovis-demo-")), origin = "https://demo.invalid", outside: string[] = [];
    try {
      const build = Bun.spawn([process.execPath, "next/demo/build.ts", dir], { stdout: "inherit", stderr: "inherit" });
      equal(await build.exited, 0);
      page.on("websocket", (socket) => outside.push(socket.url()));
      await page.route("**/*", async (route) => {
        const request = route.request(), { origin: host, pathname, search } = new URL(request.url());
        const name = pathname.slice("/demo/".length) || "index.html", path = join(dir, name);
        if (host === origin && pathname.startsWith("/demo/") && request.method() === "GET" &&
            (!search || name === "index.html") && await Bun.file(path).exists()) return route.fulfill({ path });
        outside.push(request.url());
        return route.abort();
      });
      await page.addInitScript(() => {
        localStorage.setItem("ovis:settings", '{"language":"ja"}');
        const stores = [localStorage, sessionStorage];
        Object.assign(window, { beforeDemo: () => stores.map((store) => JSON.stringify(store)) });
      });
      const saved = () => page.evaluate("beforeDemo()");
      const order = page.locator('.agents a[href$="/pane/order"]');
      await page.goto(origin + "/demo/index.html");
      await see(order);
      equal(await page.locator("#demo select").inputValue(), "en");
      const before = await saved();
      deepEqual(before, [JSON.stringify({ "ovis:settings": '{"language":"ja"}' }), "{}"]);
      await order.tap();
      const yes = page.locator(".option").first();
      await tap(yes);
      await see(page.getByText(/Pushed .*for review/));
      await box(page).fill("Please continue");
      await page.getByRole("button", { name: "Send", exact: true }).tap();
      await see(page.getByText(/This is a scripted reply/));
      await page.reload();
      await see(yes);
      equal(await page.getByText("Please continue").count(), 0);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("link", { name: "Files", exact: true }).first().click();
      await see(page.getByRole("link", { name: /^README\.md/ }));
      await page.getByRole("link", { name: "Changes", exact: true }).click();
      await see(page.getByText("button.disabled = true;", { exact: false }));
      await page.getByRole("link", { name: "Terminal", exact: true }).first().click();
      const printed = (text: string) => until(async () => (await page.locator("section.terminal").first().textContent())!.includes(text));
      await printed("market $");
      await page.locator(".terminal textarea").first().focus();
      await page.keyboard.type("pwd");
      await page.keyboard.press("Enter");
      await printed("/home/demo/market");
      deepEqual(await saved(), before);
      for (const [lang, title] of [["ko", "주문 중복 막기"], ["zh", "防止重复下单"], ["ja", "二重注文を防ぐ"]] as const) {
        await page.goto(origin + "/demo/?lang=" + lang);
        await see(page.getByText(title, { exact: true }));
        equal(await page.locator("#demo select").inputValue(), lang);
      }
      ok(!outside.length, outside.join("\n"));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  } },
};

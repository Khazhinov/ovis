/** Trial only: what the compiled Ovis can do with playwright-core in it. It prints no key. */
const mb = (): string => `${Math.round(process.memoryUsage().rss / 1e6)} MB`;
const [what = "import", ...rest] = process.argv.slice(2);
console.log(`runs as ${process.versions.bun} at ${import.meta.dir}, memory ${mb()}`);
if (what.startsWith("direct")) await import("./own-direct.ts").then(({ direct }) => direct(what, rest));
let from = performance.now();
try {
  const { chromium } = await import("playwright-core");
  console.log(`playwright-core loaded in ${Math.round(performance.now() - from)} ms, ${chromium.name()}, memory ${mb()}`);
  if (what === "connect") {
    const [url = "", page = "about:blank"] = rest;
    from = performance.now();
    const token = process.env["KEY"] ?? "";
    const browser = await chromium.connectOverCDP(url, { timeout: Number(process.env["LIMIT"] ?? 15_000), noDefaults: true, headers: { "x-playwright-extension-token": token, "x-playwright-extension-client-name": "Ovis", "x-playwright-extension-tab-group-title": "Ovis", "x-playwright-extension-background": "true" } });
    console.log(`connected in ${Math.round(performance.now() - from)} ms: ${browser.version()}, memory ${mb()}`);
    const context = browser.contexts()[0]!;
    console.log(`tabs that it sees: ${JSON.stringify(context.pages().map((one) => one.url()))}`);
    const tab = await context.newPage();
    await tab.goto(page);
    console.log(`the page says: ${await tab.locator("h1").innerText()}`);
    const picture = await tab.screenshot({ type: "jpeg" });
    for (const [name, ask] of [["a session on the browser", () => browser.newBrowserCDPSession()], ["a session on its own page", () => context.newCDPSession(tab)]] as const) {
      console.log(`${name}: ${await Promise.race([ask().then(() => "given", (error: Error) => `refused: ${error.message.split("\n")[0]}`), Bun.sleep(3_000).then(() => "no answer in 3 s")])}`);
    }
    console.log(`a picture of ${picture.length} bytes`);
    await tab.close();
    await browser.close();
  }
  process.exit(0);
} catch (error) {
  const said = error instanceof Error ? error.message : String(error), key = process.env["KEY"];
  console.log(`FAILED after ${Math.round(performance.now() - from)} ms: ${(key ? said.replaceAll(key, "<key>") : said).slice(0, 900)}`);
  process.exit(1);
}

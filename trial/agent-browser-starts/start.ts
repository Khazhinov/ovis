// bun start.ts [none]: does the agent's browser of this Ovis start on this system, with which browser, and does a page open in it.
// `none`: as on a PC on which Chrome is not installed for all users. Nothing here signs in to anything
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentBrowser, findChrome } from "../../apps/host/services/browser/headless-page.ts";
import { clicked } from "../../apps/host/services/browser/page-input.ts";

if (process.argv.includes("none")) process.env["ProgramFiles"] = mkdtempSync(join(tmpdir(), "no-programs-"));
const limit = setTimeout(() => { console.log("IT DID NOT END IN 90 s"); process.exit(2); }, 90_000);
const from = performance.now(), after = (): string => `${Math.round(performance.now() - from)} ms`;
console.log(`${process.platform} ${process.arch}, bun ${Bun.version}; found: ${findChrome()}`);
const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("<!doctype html><title>Opened</title><button onclick='document.title = \"Pressed\"' style='position:fixed;inset:0'>press", { headers: { "content-type": "text/html" } }) });
const dir = mkdtempSync(join(tmpdir(), "agent-browser-")), profile = join(dir, "agent-browser");
const browser = new AgentBrowser(profile);
let frames = 0;
try {
  const page = await browser.openPage({ onFrame: () => { frames++; }, onExit: () => console.log(`it ended by itself after ${after()}`) });
  console.log(`started after ${after()}: ${JSON.stringify((await page.wire.version())["product"])}`);
  await page.navigate(`http://127.0.0.1:${site.port}/`, new AbortController().signal);
  await page.view({ width: 800, height: 600, sharpness: 1 });
  console.log(`a page after ${after()}: ${await page.evaluate("document.title")}`);
  await page.input(clicked(100, 100));
  console.log(`a press: ${await page.evaluate("document.title")}; a picture of ${(await page.screenshot()).data.length} letters`);
  await Bun.sleep(4_000);
  console.log(`${frames} pictures of its own`);
  page.close();
  await Bun.sleep(3_000);
  console.log("parts of its state:", Object.keys(JSON.parse(readFileSync(join(profile, "Local State"), "utf8")) as object).join(" "));
  console.log("IT WORKS");
} catch (error) {
  console.log(`FAILED after ${after()}:`, error);
  process.exitCode = 1;
}
clearTimeout(limit);
await site.stop(true);
process.exit();

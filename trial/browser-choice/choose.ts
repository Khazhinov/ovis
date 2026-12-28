// bun choose.ts: every browser that Ovis finds on this PC, chosen in turn by the very code of the choice. No account, a made-up site alone
import { mkdtempSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentBrowsers } from "../../apps/host/services/browser/agent-browsers.ts";
import { installedBrowsers } from "../../apps/host/services/browser/installed-browsers.ts";
import { clicked } from "../../apps/host/services/browser/page-input.ts";

const began = performance.now(), ms = (): string => `${Math.round(performance.now() - began)} ms`;
let bad = 0;
const is = (what: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1; console.log(`${ok ? "ok  " : "BAD "} ${what}: ${JSON.stringify(got)}${ok ? "" : `, wanted ${JSON.stringify(want)}`}`); };
const limit = setTimeout(() => { console.log("IT DID NOT END IN TIME"); process.exit(2); }, Number(process.env["LIMIT_S"] ?? 100) * 1000);

const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
  const url = new URL(request.url), who = url.searchParams.get("who");
  return new Response(`<!doctype html><title>${request.headers.get("cookie") ?? "nobody"}</title><button onclick='document.title = "pressed"' style='position:fixed;inset:0;font-size:40px'>press`, { headers: { "content-type": "text/html", ...who === null ? {} : { "set-cookie": `who=${who}; Max-Age=86400; Path=/` } } });
} });
const home = `http://127.0.0.1:${site.port}/`, state = mkdtempSync(join(process.env["STATE_IN"] ?? tmpdir(), "ovis-choice-")), never = new AbortController().signal;
console.log(`${process.platform} ${process.arch}, bun ${Bun.version}`);
for (const { id, name, program } of installedBrowsers()) console.log(`found ${id}: ${name}, ${program}`);

type Ovis = InstanceType<typeof AgentBrowsers>;
type Open = Awaited<ReturnType<Ovis["openPage"]>>;
let frames = 0;
const opens = async (ovis: Ovis): Promise<Open> => { const page = await ovis.openPage({ onFrame: () => { frames += 1; }, onExit: (why?: unknown) => console.log("a page ended by itself", why ?? "") } as Parameters<Ovis["openPage"]>[0]); return page; };
const ends = async (page: Open): Promise<void> => { page.close(); };
const counts = new Map<string, number>();
const first = new AgentBrowsers(state), told = first.choice((name) => counts.get(name) ?? 0);
console.log("choice at first:", JSON.stringify(told));
is("nothing is kept by only looking", existsSync(join(state, "agent-browser.json")), false);
const open: [name: string, page: Open][] = [];
for (const { id, name } of told.browsers) {
  is(`${name} can be chosen`, first.choose(id), true);
  const from = performance.now(), page = await opens(first);
  is(`the next page opens in it (${Math.round(performance.now() - from)} ms)`, page.browser, name);
  const version = await page.wire.version() as { product?: string; userAgent?: string };
  console.log(`     ${version.product}; ${await page.evaluate("JSON.stringify(navigator.userAgentData?.brands.map(({ brand }) => brand) ?? null)")}`);
  await page.navigate(`${home}?who=${name}`, never);
  await page.navigate(home, never);
  is("signed in there alone", await page.evaluate("document.title"), `who=${name}`);
  await page.view({ width: 800, height: 600, sharpness: 1 });
  await page.input(clicked(100, 100));
  is("hears a press", await page.evaluate("document.title"), "pressed");
  is("has a picture", (await page.screenshot()).data.length > 1000, true);
  open.push([name, page]);
  counts.set(name, 1);
}
is("all of them side by side, each with its own sign-in", await Promise.all(open.map(([, page]) => page.evaluate("document.cookie"))), open.map(([name]) => `who=${name}`));
console.log("choice then:", JSON.stringify(first.choice((name) => counts.get(name) ?? 0)));
console.log(`after ${ms()}, ${frames} pictures; kept: ${readFileSync(join(state, "agent-browser.json"), "utf8")}; folders: ${readdirSync(state).join(" ")}`);
for (const [, page] of open) await ends(page);
// until each has written its profile out and gone
await Bun.sleep(Number(process.env["REST_MS"] ?? 4000));
const second = new AgentBrowsers(state), last = told.browsers.at(-1);
is("after a new start: still the last one that was chosen", second.choice(() => 0).chosen, last?.id);
for (const { id, name } of told.browsers.toReversed()) {
  second.choose(id);
  const page = await opens(second);
  await page.navigate(home, never);
  is(`${name}: signed in still, and no word of a new profile`, [page.browser, await page.evaluate("document.title"), page.note()?.kind ?? null], [name, `who=${name}`, null]);
  await ends(page);
}
second.choose(null);
const page = await opens(second);
is("without a choice: the first one", page.browser, told.browsers[0]?.name);
await ends(page);
await Bun.sleep(Number(process.env["REST_MS"] ?? 4000));
if (process.platform !== "win32") {
  const left = Bun.spawnSync(["/bin/ps", "axww", "-o", "pid=,args="]).stdout.toString().split("\n").filter((line) => line.includes(state));
  is("no program of theirs is left", left.length, 0);
}
console.log(`${bad === 0 ? "IT WORKS" : `${bad} BAD`}, after ${ms()}`);
clearTimeout(limit);
await site.stop(true);
process.exit(bad === 0 ? 0 : 1);

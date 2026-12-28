// bun named.ts: what OVIS_CHROME_PATH names on this PC, and a browser that does not start, by the very code of the choice. No account, a made-up site alone
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentBrowsers } from "../../apps/host/services/browser/agent-browsers.ts";
import { NotStarted } from "../../apps/host/services/browser/controlled-page.ts";
import { HERE, installedBrowsers } from "../../apps/host/services/browser/installed-browsers.ts";

let bad = 0;
const is = (what: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1; console.log(`${ok ? "ok  " : "BAD "} ${what}: ${JSON.stringify(got)}${ok ? "" : `, wanted ${JSON.stringify(want)}`}`); };
const limit = setTimeout(() => { console.log("IT DID NOT END IN TIME"); process.exit(2); }, 100_000);
const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("<!doctype html><title>here</title>", { headers: { "content-type": "text/html" } }) });
const home = `http://127.0.0.1:${site.port}/`, within = process.env["STATE_IN"] ?? tmpdir(), never = new AbortController().signal, all = installedBrowsers(), rest = async (): Promise<void> => { await Bun.sleep(4000); };
type Opens = Parameters<InstanceType<typeof AgentBrowsers>["openPage"]>[0];
const events = { onFrame: () => {}, onExit: () => {} } as unknown as Opens;
console.log(`${process.platform} ${process.arch}`, all.map(({ name, program }) => `${name}: ${program}`).join(", "));

// the last one of those that are there, named by its path
const last = all.at(-1)!, state = mkdtempSync(join(within, "ovis-named-")), named = new AgentBrowsers(state, { ...HERE, env: { ...process.env, OVIS_CHROME_PATH: last.program } });
is("the choice says what is named, and none to choose", named.choice(() => 0), { browsers: [], chosen: null, auto: null, opens: null, fixed: last.program });
is("another one cannot be chosen", named.choose(all[0]!.id), false);
const page = await named.openPage(events);
await page.navigate(home, never);
is("the page opens in the one that is named", [page.browser, await page.evaluate("document.title")], [last.name, "here"]);
is("and nothing is kept of a choice", existsSync(join(state, "agent-browser.json")), false);
page.close();
await rest();
console.log("     folders:", readdirSync(state).join(" "));

// a program that ends as it starts, and one that is no program at all
const ends = process.platform === "win32" ? join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "whoami.exe") : ["/usr/bin/true", "/bin/true"].find((one) => existsSync(one))!;
for (const program of [ends, join(import.meta.dirname, "named.ts")]) {
  const one = new AgentBrowsers(mkdtempSync(join(within, "ovis-ends-")), { ...HERE, env: { ...process.env, OVIS_CHROME_PATH: program } });
  for (const time of [1, 2]) {
    const from = performance.now(), why = await one.openPage(events).then(() => null, (error: unknown) => error);
    is(`${program}, ${time}: refused by its name, at once`, [why instanceof NotStarted, why instanceof NotStarted ? program.includes(why.browser) : null, performance.now() - from < 15_000], [true, true, true]);
    console.log(`     after ${Math.round(performance.now() - from)} ms: ${String(why).slice(0, 300)}`);
  }
}
console.log(bad === 0 ? "IT WORKS" : `${bad} BAD`);
clearTimeout(limit);
await site.stop(true);
process.exit(bad === 0 ? 0 : 1);

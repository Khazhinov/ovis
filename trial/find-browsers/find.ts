// bun find.ts <chrome|edge|brave>: README.md
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { windowsSessionId } from "../../apps/host/herdr-host/windows-herdr-start.ts";
import { ownBrowsers, type Place } from "../../apps/host/services/browser/own-browsers.ts";

const id = process.argv[2]!, isMac = process.platform === "darwin", ID = "mmlmfjhmonkocbjadbfplnigmagldckm", UPDATE = "https://clients2.google.com/service/update2/crx";
const its = {
  chrome: { app: "Google Chrome", exe: "Google/Chrome/Application/chrome.exe", mac: "Google/Chrome", win: "Google/Chrome/User Data", key: "Google\\Chrome", scheme: "chrome" },
  edge: { app: "Microsoft Edge", exe: "Microsoft/Edge/Application/msedge.exe", mac: "Microsoft Edge", win: "Microsoft/Edge/User Data", key: "Microsoft\\Edge", scheme: "edge" },
  brave: { app: "Brave Browser", exe: "BraveSoftware/Brave-Browser/Application/brave.exe", mac: "BraveSoftware/Brave-Browser", win: "BraveSoftware/Brave-Browser/User Data", key: "BraveSoftware\\Brave", scheme: "brave" },
}[id]!;
const began = performance.now(), said = (what: string, value: unknown = ""): void => console.log(`${((performance.now() - began) / 1000).toFixed(1).padStart(6)} ${what}${value === "" ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);
const exe = isMac ? `/Applications/${its.app}.app/Contents/MacOS/${its.app}` : ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].map((at) => join(process.env[at] ?? "", its.exe)).find((path) => existsSync(path)) ?? "none";
said(`== ${id} on ${process.platform}`, exe);
setTimeout(() => { said("TOO LONG"); process.exit(1); }, 230_000).unref();
/** Does it as a person would, and waits no longer than that for it. */
const does = (command: string, ...args: string[]) => { const { status, error, stderr } = spawnSync(command, args, { encoding: "utf8", timeout: 10_000 }); return error ? `${(error as { code?: string }).code}` : `${status}${status ? ` ${stderr.trim().slice(0, 200)}` : ""}`; };
// another home, so that the browser may be steered: it opens no port on the folder that it has by itself
const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), env = { ...process.env, ProgramFiles: process.env["ProgramFiles"], "ProgramFiles(x86)": process.env["ProgramFiles(x86)"], LOCALAPPDATA: home }, place: Place = { platform: process.platform, env, home };
const folder = isMac ? join(home, "Library/Application Support", its.mac) : join(home, its.win), profile = join(folder, "Default");
const look = async (when: string, where?: Place): Promise<void> => { const from = performance.now(), own = await ownBrowsers(where ?? place), ms = (performance.now() - from).toFixed(1); said(`${when} (${ms} ms), screen ${own.screen}`); for (const one of own.browsers) if (one.id === id || !where) said(`    ${JSON.stringify(one)}`); };
const mine = async () => (await ownBrowsers(place)).browsers.find((one) => one.id === id), extension = async () => (await mine())?.profiles?.find((one) => one.id === "Default")?.extension;
const until = async (so: () => unknown, ms: number): Promise<string> => { const from = performance.now(); while (!await so() && performance.now() - from < ms) await Bun.sleep(50); return await so() ? `after ${Math.round(performance.now() - from)} ms` : `not in ${ms} ms`; };
const start = (...args: string[]) => spawn(exe, ["--no-first-run", "--no-default-browser-check", ...isMac ? ["--use-mock-keychain"] : [], ...args], { stdio: "ignore" });
/** What there is to tell by whether it runs. */
async function lock(when: string): Promise<void> {
  if (isMac) { let link: string; try { link = readlinkSync(join(folder, "SingletonSocket")); } catch (error) { link = (error as { code: string }).code; } return said(`  ${when}, its socket`, link.replace(/\/var\/folders\/.*\/T\//, "…/T/")); }
  const path = join(folder, "lockfile"), tried = await Promise.all((["r", "r+"] as const).map((how) => open(path, how).then(async (file) => { await file.close(); return "opens"; }, (error) => (error as { code: string }).code)));
  said(`  ${when}, its lock`, { there: existsSync(path), read: tried[0], write: tried[1] });
}
function settings(when: string): void {
  for (const file of ["Preferences", "Secure Preferences"]) {
    let found: any; try { found = JSON.parse(readFileSync(join(profile, file), "utf8")).extensions?.settings?.[ID]; } catch (error) { found = (error as { code: string }).code; }
    said(`  ${when}, ${file}`, found === undefined ? "nothing of it" : typeof found === "string" ? found : { disable_reasons: found.disable_reasons, state: found.state, location: found.location, path: found.path });
  }
  const at = join(profile, "Extensions", ID); said(`  ${when}, its folder`, existsSync(at) ? readdirSync(at).join(" ") || "empty" : "none");
}

if (process.argv[3] === "short") {
  // its own program on the folder that it has by itself, as nothing else tells which one that is
  const own: Place = { platform: process.platform, env: process.env, home: homedir() }, its = async () => (await ownBrowsers(own)).browsers.find((one) => one.id === id);
  await look("before", own); const one = start("about:blank");
  said("it runs", await until(async () => (await its())?.runs, 40_000)); said("who uses it is told", await until(async () => (await its())?.profiles?.length, 40_000)); await look("on the folder that it has by itself", own);
  if (isMac) said("  its folder", does("ls", "-d", join(homedir(), "Library/Application Support", { chrome: "Google/Chrome", edge: "Microsoft Edge", brave: "BraveSoftware/Brave-Browser" }[id]!)));
  one.kill(); await Bun.sleep(1_500); await look("after that", own); process.exit(0);
}
if (!isMac) said("the session of Windows", windowsSessionId());
else for (const user of [process.getuid!(), 4242]) said(`launchctl print gui/${user}`, does("launchctl", "print", `gui/${user}`));
await look("on this machine as it is", { platform: process.platform, env: process.env, home: homedir() });
// one that is installed for this one alone stands beside its folder
if (!isMac && exe.startsWith(process.env["LOCALAPPDATA"]!)) { const at = join(home, its.exe, ".."); mkdirSync(join(at, ".."), { recursive: true }); symlinkSync(join(exe, ".."), at, "junction"); }
await look("nobody has started it");
mkdirSync(folder, { recursive: true });
if (isMac) { mkdirSync(join(folder, "External Extensions")); writeFileSync(join(folder, "External Extensions", `${ID}.json`), JSON.stringify({ external_update_url: UPDATE })); }
else for (const key of [`HKCU\\Software\\${its.key}\\Extensions\\${ID}`, `HKLM\\Software\\WOW6432Node\\${its.key}\\Extensions\\${ID}`]) said("  registry", does("reg", "add", key, "/v", "update_url", "/t", "REG_SZ", "/d", UPDATE, "/f"));
let one = start("--remote-debugging-port=9333", `--user-data-dir=${folder}`, "about:blank");
said("it runs", await until(async () => (await mine())?.runs, 30_000)); await lock("while it runs");
said("who uses it is told", await until(async () => (await mine())?.profiles?.length, 40_000));
said("the extension is told", await until(async () => await extension(), 60_000)); await look("used");
await Bun.sleep(11_000); settings("as it came"); await look("once that is written");
const list = async () => await fetch("http://127.0.0.1:9333/json/list").then((answer) => answer.json(), () => []) as { url: string; type: string; webSocketDebuggerUrl: string }[];
const tab = (await list()).filter(({ type }) => type === "page").at(-1);
if (!tab) said("no tab to steer it by");
else {
  const socket = new WebSocket(tab.webSocketDebuggerUrl), waits = new Map<number, (said: any) => void>(); let n = 0;
  said("its line", await Promise.race([new Promise((opens) => { socket.onopen = () => opens("open"); socket.onerror = (event) => opens(`failed: ${(event as ErrorEvent).message}`); }), Bun.sleep(8_000).then(() => "no answer")])); socket.onmessage = ({ data }) => { const said = JSON.parse(String(data)); waits.get(said.id)?.(said); };
  const call = (method: string, params = {}) => Promise.race([new Promise<any>((done) => { waits.set(++n, done); socket.send(JSON.stringify({ id: n, method, params })); }), Bun.sleep(8_000).then(() => ({ error: "no answer" }))]);
  const run = async (expression: string): Promise<string> => { const { result, error } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }) as any; return result?.exceptionDetails ? `failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`.slice(0, 300) : result?.result?.value ?? JSON.stringify(error); };
  await call("Page.navigate", { url: `${its.scheme}://extensions/` }); await Bun.sleep(2_000);
  const turns = async (on: boolean): Promise<void> => { said(`turned ${on ? "on" : "off"}`, `${await run(`new Promise((done) => chrome.management.setEnabled("${ID}", ${on}, () => done(chrome.runtime.lastError?.message ?? "yes")))`)}, told ${await until(async () => await extension() === (on ? "on" : "off"), 15_000)}`); };
  await turns(true); await turns(false); await turns(true); settings("on");
  const gone = run(`new Promise((done) => chrome.management.uninstall("${ID}", () => done(chrome.runtime.lastError?.message ?? "yes")))`); await Bun.sleep(2_000);
  const enter = isMac ? does("osascript", "-e", 'tell application "System Events" to key code 36') : does("powershell", "-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')");
  said("taken away", `${await gone}, by Enter: ${enter}, told ${await until(async () => await extension() === undefined, 15_000)}`); settings("taken away");
  start("--profile-directory=Profile 1", `--user-data-dir=${folder}`, "about:blank");
  said("a second profile is told", await until(async () => (await mine())?.profiles?.length === 2, 25_000)); await look("two of them");
  await call("Browser.close").catch(() => undefined);
}
said("closed", await until(async () => !(await mine())?.runs, 15_000)); await lock("closed"); await look("closed");
one = start(`--user-data-dir=${folder}`, "about:blank"); said("it runs again", await until(async () => (await mine())?.runs, 20_000)); await Bun.sleep(3_000); await lock("runs again");
if (isMac) said("  pkill", does("pkill", "-KILL", "-f", its.app)); else said("  taskkill", does("taskkill", "/F", "/T", "/IM", its.exe.split("/").at(-1)!));
await Bun.sleep(1_500); await lock("killed"); await look("killed");
if (!isMac) {
  // as a PC leaves it that lost its power
  writeFileSync(join(folder, "lockfile"), ""); await lock("left behind"); await look("with a lock that was left behind");
  one = start(`--user-data-dir=${folder}`, "about:blank"); await Bun.sleep(5_000); await lock("runs with that"); await look("runs with that"); said("  taskkill", does("taskkill", "/F", "/T", "/IM", its.exe.split("/").at(-1)!)); await Bun.sleep(1_000);
}
// as the person starts it, on the folder that it has by itself
if (isMac) said("  open", does("open", "-a", its.app)); else start("about:blank");
const own: Place = { platform: process.platform, env: process.env, home: homedir() }, there = async () => (await ownBrowsers(own)).browsers.find((one) => one.id === id);
said("as the person starts it, it runs", await until(async () => (await there())?.runs, 30_000)); said("and who uses it is told", await until(async () => (await there())?.profiles?.length, 40_000)); await look("on the folder that it has by itself", own);
if (isMac) said("  pkill", does("pkill", "-KILL", "-f", its.app)); else said("  taskkill", does("taskkill", "/F", "/T", "/IM", its.exe.split("/").at(-1)!));
one.kill(); process.exit(0);

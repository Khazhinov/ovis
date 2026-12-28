// bun handover.ts <browser> <folder of the extension>: on a throwaway Windows. Can the connect page of the extension, whose address has the
// key in it, be opened in a browser that runs, with no program started that has it on its command line? The key is made here and never printed.
import { dlopen, FFIType, ptr, read } from "bun:ffi";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const [exe = "", extension = ""] = process.argv.slice(2), ID = "mmlmfjhmonkocbjadbfplnigmagldckm", dir = mkdtempSync(join(tmpdir(), "a person's 폴더 ")), port = 9400 + Math.floor(Math.random() * 400), name = basename(exe);
let bad = 0;
const is = (what: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1; console.log(`${ok ? "ok  " : "BAD "} ${what}: ${JSON.stringify(got)}${ok ? "" : `, wanted ${JSON.stringify(want)}`}`); };
const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => new Response(`<!doctype html><title>${new URL(request.url).pathname}</title>`, { headers: { "content-type": "text/html" } }) });
const at = (path: string): string => `http://127.0.0.1:${site.port}${path}`;

const user32 = dlopen("user32.dll", {
  FindWindowExW: { args: [FFIType.i64, FFIType.i64, FFIType.ptr, FFIType.ptr], returns: FFIType.i64 },
  GetWindowTextW: { args: [FFIType.i64, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
  GetWindowThreadProcessId: { args: [FFIType.i64, FFIType.ptr], returns: FFIType.u32 },
  AllowSetForegroundWindow: { args: [FFIType.u32], returns: FFIType.i32 },
  SendMessageTimeoutW: { args: [FFIType.i64, FFIType.u32, FFIType.i64, FFIType.ptr, FFIType.u32, FFIType.u32, FFIType.ptr], returns: FFIType.i64 },
  GetForegroundWindow: { args: [], returns: FFIType.i64 },
}).symbols;
const wide = (text: string): Buffer => Buffer.from(`${text}\0`, "utf16le"), ONLY_MESSAGES = -3n, KIND = wide("Chrome_MessageWindow");
/** The window by which the browser that has this folder hears of a second start (chrome/browser/process_singleton_win.cc). */
function windowOf(folder: string): bigint { return BigInt(user32.FindWindowExW(ONLY_MESSAGES, 0n, ptr(KIND), ptr(wide(folder)))); }
function all(): string[] {
  const names: string[] = [];
  for (let one = 0n; (one = BigInt(user32.FindWindowExW(ONLY_MESSAGES, one, ptr(KIND), null))) !== 0n;) { const text = Buffer.alloc(2048), long = user32.GetWindowTextW(one, ptr(text), 1024); names.push(text.toString("utf16le", 0, long * 2)); }
  return names;
}
/** What a second start of Chrome says to the first: START, its folder and its command line, each up to a NUL. */
function handsOver(folder: string, args: readonly string[]): { found: boolean; sent: boolean; taken: boolean; ms: number } {
  const from = performance.now(), window = windowOf(folder);
  if (window === 0n) return { found: false, sent: false, taken: false, ms: performance.now() - from };
  const said = wide(`START\0${process.cwd()}\0${[exe, ...args].map((one) => `"${one}"`).join(" ")}\0`), message = Buffer.alloc(24), answer = Buffer.alloc(8), pid = Buffer.alloc(4);
  message.writeUInt32LE(said.length, 8);
  message.writeBigUInt64LE(BigInt(ptr(said)), 16);
  user32.GetWindowThreadProcessId(window, ptr(pid));
  const sent = user32.SendMessageTimeoutW(window, 0x4a, 0n, ptr(message), 2, 20_000, ptr(answer));
  said.fill(0);
  return { found: true, sent: BigInt(sent) !== 0n, taken: answer.readBigUInt64LE(0) !== 0n, ms: Math.round((performance.now() - from) * 10) / 10 };
}

const person = (tells: boolean, page: string) => spawn(exe, ["--no-first-run", "--no-default-browser-check", `--load-extension=${extension}`, `--disable-extensions-except=${extension}`, `--user-data-dir=${dir}`, "--profile-directory=Default", ...(tells ? [`--remote-debugging-port=${port}`] : []), page], { stdio: "ignore" });
const reach = async (url: string) => {
  const until = Date.now() + 40_000;
  for (;;) {
    const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((answer) => answer.json(), () => []) as { url: string; type: string; webSocketDebuggerUrl: string }[], tab = tabs.find((one) => one.type === "page" && one.url.startsWith(url));
    if (tab) {
      const socket = new WebSocket(tab.webSocketDebuggerUrl), waits = new Map<number, (value: any) => void>(); let id = 0;
      await new Promise((over) => { socket.onopen = over; });
      socket.onmessage = ({ data }) => { const said = JSON.parse(String(data)); waits.get(said.id)?.(said); };
      return (method: string, params = {}) => Promise.race([new Promise<any>((over) => { waits.set(++id, over); socket.send(JSON.stringify({ id, method, params })); }), Bun.sleep(5_000).then((): any => ({}))]);
    }
    if (Date.now() > until) throw new Error(`no page ${url}: ${JSON.stringify(tabs.map((one) => one.url))}`);
    await Bun.sleep(100);
  }
};

/** Windows writes down every start of a program with its command line; how many of them since then have these words. The words go by the environment and not on a command line. */
const powershell = (script: string, more: Record<string, string> = {}): string => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "-"], { input: `$ProgressPreference = 'SilentlyContinue'\n${script}\n`, env: { ...process.env, ...more } }).stdout.toString().trim();
powershell("auditpol /set /subcategory:'{0CCE922B-69AE-11D9-BED3-505054503030}' /success:enable | Out-Null; New-Item -Force HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System\\Audit | Out-Null; Set-ItemProperty HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System\\Audit ProcessCreationIncludeCmdLine_Enabled 1");
const starts = (words: string, since: Date): { starts: number; have: number } => JSON.parse(powershell(`$all = @(Get-WinEvent -FilterHashtable @{LogName='Security';Id=4688;StartTime=[DateTime]::Parse($env:SINCE).ToLocalTime()} -ErrorAction SilentlyContinue)
$have = @($all | Where-Object { $_.Message.Contains($env:WORDS) }).Count
ConvertTo-Json -Compress @{ starts = $all.Count; have = $have }`, { WORDS: words, SINCE: since.toISOString() }) || '{"starts":-1,"have":-1}');

console.log(`${name}; session ${powershell("(Get-Process -Id $PID).SessionId")}, ${powershell("whoami /groups | Select-String 'Mandatory Label' | ForEach-Object { $_.ToString().Trim() -replace '\\s+', ' ' }")}`);
person(true, at("/first"));
const tab = await reach(at("/first"));
console.log(`     ${((await fetch(`http://127.0.0.1:${port}/json/version`).then((answer) => answer.json())) as { Browser: string }).Browser}`);
await Bun.sleep(2_500);
await tab("Page.navigate", { url: `chrome-extension://${ID}/manage.html` });
let key = "";
for (let tries = 0; tries < 40 && !key; tries++) { await Bun.sleep(250); key = (await tab("Runtime.evaluate", { expression: "location.protocol === 'chrome-extension:' ? localStorage.getItem('auth-token') : ''", returnByValue: true })).result?.result?.value ?? ""; }
is("the extension has made its key", key.length > 10, true);
await tab("Browser.close");
for (let tries = 0; tries < 100 && windowOf(dir) !== 0n; tries++) await Bun.sleep(100);
is("no such window once it is closed", windowOf(dir) === 0n, true);
is("nothing is handed over to a closed one", handsOver(dir, ["about:blank"]).found, false);

// as the person starts it: nothing tells of it
const began = performance.now();
person(false, at("/mine"));
while (windowOf(dir) === 0n && performance.now() - began < 30_000) await Bun.sleep(20);
console.log(`     it hears of a second start after ${Math.round(performance.now() - began)} ms; windows of that kind: ${all().length}, with the folder's own name: ${all().includes(dir)}`);
await Bun.sleep(4_000);

async function connects(how: "message" | "program"): Promise<void> {
  const path = `/extension/${crypto.randomUUID()}`, came = Promise.withResolvers<{ send(text: string): unknown; close(): void }>(), since = new Date(), from = performance.now(), heard: Record<string, any>[] = [];
  const server = Bun.serve<undefined>({ hostname: "127.0.0.1", port: 0, fetch: (request, server) => new URL(request.url).pathname === path && server.upgrade(request) ? undefined : new Response(null, { status: 404 }),
    websocket: { open: (socket) => { came.resolve(socket as never); }, message: (_, text) => { heard.push(JSON.parse(String(text))); }, close: () => {} } });
  const address = `chrome-extension://${ID}/connect.html?${new URLSearchParams({ mcpRelayUrl: `ws://127.0.0.1:${server.port}${path}`, client: JSON.stringify({ name: "Ovis" }), protocolVersion: "3", tabGroupTitle: "Ovis", tabGroupColor: "blue", background: "true", token: key })}`;
  const args = [`--user-data-dir=${dir}`, "--profile-directory=Default", "--open-in-background", address];
  if (how === "message") console.log(`     handed over by a message: ${JSON.stringify(handsOver(dir, args))}`); else spawn(exe, args, { detached: true, stdio: "ignore" }).unref();
  const wire = await Promise.race([came.promise, Bun.sleep(15_000).then(() => null)]);
  is(`${how}: the extension connects`, wire !== null, true);
  if (wire) {
    console.log(`     after ${Math.round(performance.now() - from)} ms`);
    wire.send(JSON.stringify({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true, waitForDebuggerOnStart: true, flatten: true } }));
    wire.send(JSON.stringify({ id: 2, method: "Target.createTarget", params: { url: at(`/${how}`) } }));
    for (let tries = 0; tries < 200 && !heard.some(({ id }) => id === 2); tries++) await Bun.sleep(20);
    is(`${how}: and makes a page`, typeof heard.find(({ id }) => id === 2)?.["result"]?.targetId, "string");
  }
  await Bun.sleep(1_500);
  const seen = starts(key, since);
  is(`${how}: programs that were started with the key on their command line`, seen.have > 0, how === "program");
  console.log(`     ${seen.have} of ${seen.starts} that Windows wrote down`);
  wire?.close();
  await server.stop(true);
  await Bun.sleep(1_000);
}
await connects("message");
await connects("program");
await connects("message");
// a folder that is written another way is the same to the person, and another one to the browser
is("the folder by another way of writing it is not found", [windowOf(dir.toUpperCase()) !== 0n, windowOf(`${dir}\\`) !== 0n], [true, false]);
writeFileSync(join(tmpdir(), "folder.txt"), dir);
console.log(existsSync(join(dir, "lockfile")) ? "     its lockfile is there" : "     no lockfile");
spawnSync("taskkill", ["/F", "/T", "/IM", name], { stdio: "ignore" });
void read;
console.log(bad === 0 ? "IT WORKS" : `${bad} BAD`);
process.exit(bad === 0 ? 0 : 1);

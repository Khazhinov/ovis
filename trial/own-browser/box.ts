// Plays the person in a throwaway machine: their browser with the extension in it, and the compiled Ovis that connects to it.
//   bun box.ts <ovis-server> <browser> <store|folder of the extension> <what ...>      The key is never printed.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
const [server = "", exe = "", from = "store", ...whats] = process.argv.slice(2), ID = "mmlmfjhmonkocbjadbfplnigmagldckm", dir = mkdtempSync(join(tmpdir(), "person-")), port = 9400 + Math.floor(Math.random() * 400);
const file = join(dir, "a file.txt"); writeFileSync(file, "words");
const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
  const { pathname } = new URL(request.url), headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
  if (pathname === "/in") headers["set-cookie"] = "s=yes; Path=/; Max-Age=9999";
  return new Response(`<!doctype html><title>${pathname}</title><h1>${/s=yes/.test(request.headers.get("cookie") ?? "") ? "signed in" : "signed out"}</h1>`, { headers });
} });
const at = (path: string): string => `http://127.0.0.1:${site.port}${path}`;
const person = (tells: boolean, page: string) => spawn(exe, ["--no-first-run", "--no-default-browser-check", ...(process.platform === "darwin" ? ["--use-mock-keychain"] : []), ...(process.platform === "linux" ? ["--password-store=basic"] : []), ...(from === "store" ? [] : [`--load-extension=${from}`]), `--user-data-dir=${dir}`, ...(tells ? [`--remote-debugging-port=${port}`] : []), page], { stdio: "ignore" });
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
const name = basename(exe);
person(true, at("/in"));
const tab = await reach(at("/in")), started = performance.now();
console.log(`${name}: ${((await fetch(`http://127.0.0.1:${port}/json/version`).then((answer) => answer.json())) as { Browser: string }).Browser}`);
if (from === "store") {
  const place = join(dir, "Default", "Extensions", ID);
  while (!existsSync(place) && performance.now() - started < 60_000) await Bun.sleep(200);
  console.log(`the store's extension came after ${Math.round(performance.now() - started)} ms: ${existsSync(place) ? readdirSync(place).join() : "no"}`);
}
await Bun.sleep(3_000);
await tab("Page.navigate", { url: `chrome-extension://${ID}/manage.html` });
let key = "";
for (let tries = 0; tries < 40 && !key; tries++) { await Bun.sleep(250); key = (await tab("Runtime.evaluate", { expression: "location.protocol === 'chrome-extension:' ? localStorage.getItem('auth-token') : ''", returnByValue: true })).result?.result?.value ?? ""; }
if (!key) { console.log(`the extension made no key: ${JSON.stringify((await tab("Runtime.evaluate", { expression: "location.href + ' ' + document.body.innerText.slice(0, 200)", returnByValue: true })).result?.result?.value)}`); process.exit(1); }
await tab("Browser.close");
await Bun.sleep(3_000);
// from now on as the person starts it: nothing tells of it
const browser = person(false, at("/mine"));
await Bun.sleep(5_000);
/** the lists of processes in which the key was, and in how many */
const lists = { looked: 0, seen: 0 }; let looks = true;
const list = (): string => process.platform === "linux" ? readdirSync("/proc").filter((pid) => /^\d+$/.test(pid)).map((pid) => { try { return readFileSync(`/proc/${pid}/cmdline`, "utf8"); } catch { return ""; } }).join("\n") : process.platform === "darwin" ? spawnSync("ps", ["-axww", "-o", "command="], { encoding: "utf8", maxBuffer: 1e8 }).stdout : "";
for (const what of whats) {
  Object.assign(lists, { looked: 0, seen: 0 }); looks = true;
  const looking = (async () => { while (looks) { lists.looked += 1; if (list().includes(key)) lists.seen += 1; await Bun.sleep(2); } })();
  console.log(`--- ${name}, ${what}`);
  const given = what === "connect" ? [`extension://chrome?${new URLSearchParams({ executablePath: exe, userDataDir: dir })}`, at("/agent")] : [at("/agent")];
  const program = spawn(server, ["own-probe", what, ...given], { env: { ...process.env, KEY: key, EXE: exe, DIR: dir, SOME_FILE: file }, stdio: ["ignore", "pipe", "pipe"] });
  const over = setTimeout(() => program.kill(), 40_000);
  for (const stream of [program.stdout, program.stderr]) { stream.setEncoding("utf8"); let rest = ""; stream.on("data", (text: string) => { rest += text; const lines = rest.split("\n"); rest = lines.pop()!; for (const line of lines) console.log(line.replaceAll(key, "<key>").slice(0, 500)); }); }
  const code = await new Promise((done) => program.once("exit", done)); clearTimeout(over); looks = false; await looking;
  console.log(`it ended with ${code}${what === "import" || process.platform === "win32" ? "" : `; the key stood in ${lists.seen} of ${lists.looked} lists of processes`}`);
  await Bun.sleep(1_000);
}
browser.kill(); process.exit(0);

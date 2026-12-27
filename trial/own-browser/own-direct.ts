/**
 * Trial only: the extension without Playwright. Its protocol 3 is Chrome's own over a WebSocket of this PC, a flat one as over
 * the pipe of the Ovis browser: a page comes as `Target.attachedToTarget` with a session, on which everything else is asked.
 */
import { spawn } from "node:child_process";
import { readlinkSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";

const ID = "mmlmfjhmonkocbjadbfplnigmagldckm", key = process.env["KEY"] ?? "", { EXE = "", DIR = "" } = process.env;
type Said = Record<string, unknown>;

/** Chrome's own way of handing an address to the browser that has the profile, as a second start of it does (process_singleton_posix.cc): no program is started, so that nothing stands in the list of them. */
const handsOver = (address: string, more: string[]): Promise<string> => new Promise((resolve, reject) => {
  const socket = connect(readlinkSync(join(DIR, "SingletonSocket")));
  socket.once("connect", () => { socket.write(["START", process.cwd(), EXE, ...more, address].join("\0")); });
  socket.once("data", (data) => { resolve(data.toString()); socket.destroy(); });
  socket.once("error", reject);
});

export async function direct(how: string, [page = "about:blank"]: string[]): Promise<never> {
  let from = performance.now();
  const path = `/extension/${crypto.randomUUID()}`, came = Promise.withResolvers<{ send(text: string): unknown }>(), hears = new Set<(said: Said) => void>();
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch: (request, server) => new URL(request.url).pathname === path && server.upgrade(request) ? undefined : new Response(null, { status: 404 }),
    websocket: { idleTimeout: 0, maxPayloadLength: 256 * 1024 * 1024, open: (socket) => { came.resolve(socket); }, message: (_, text) => { const said = JSON.parse(String(text)) as Said; for (const hear of [...hears]) hear(said); }, close: (_, code, reason) => { console.log(`the extension left: ${code} ${reason}`); } },
  });
  const params = new URLSearchParams({ mcpRelayUrl: `ws://127.0.0.1:${server.port}${path}`, client: JSON.stringify({ name: "Ovis" }), protocolVersion: "3", tabGroupTitle: "Ovis", tabGroupColor: "blue", background: "true", token: key });
  const address = `chrome-extension://${ID}/connect.html?${params}`, more = [`--user-data-dir=${DIR}`, "--profile-directory=Default", "--open-in-background"];
  if (how.includes("socket")) console.log(`handed over by the browser's own socket: ${await handsOver(address, more)}`);
  else spawn(EXE, [...more, address], { detached: true, stdio: "ignore" }).unref();
  const wire = await Promise.race([came.promise, Bun.sleep(15_000).then(() => { console.log("FAILED: nothing came in 15 s"); process.exit(1); })]) as { send(text: string): unknown };
  console.log(`connected in ${Math.round(performance.now() - from)} ms, memory ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
  let count = 0;
  const waits = new Map<number, (said: Said) => void>(), heard: Said[] = [];
  hears.add((said) => { if (typeof said["id"] === "number") waits.get(said["id"])?.(said); else heard.push(said); });
  const ask = (method: string, params: Said = {}, sessionId?: string, limit = 4_000): Promise<Said> => {
    const id = ++count, { promise, resolve } = Promise.withResolvers<Said>();
    waits.set(id, resolve);
    wire.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
    return Promise.race([promise, Bun.sleep(limit).then((): Said => ({ error: { message: `no answer in ${limit / 1000} s` } }))]);
  };
  const told = (method: string, sessionId?: string): Said[] => heard.filter((said) => said["method"] === method && (sessionId === undefined || said["sessionId"] === sessionId)).map((said) => said["params"] as Said);
  const until = async (so: () => boolean): Promise<boolean> => { for (let tries = 0; tries < 400 && !so(); tries++) await Bun.sleep(10); return so(); };
  await ask("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  from = performance.now();
  const { result: made } = await ask("Target.createTarget", { url: "about:blank" });
  await until(() => told("Target.attachedToTarget").some(({ targetInfo }) => (targetInfo as Said)["targetId"] === (made as Said)["targetId"]));
  const { sessionId: session } = told("Target.attachedToTarget").find(({ targetInfo }) => (targetInfo as Said)["targetId"] === (made as Said)["targetId"]) as { sessionId: string };
  console.log(`a page of its own after ${Math.round(performance.now() - from)} ms`);
  const says = async (label: string, asked: Promise<Said>): Promise<Said> => { const said = await asked, error = said["error"] as { message: string } | undefined; console.log(`   ${error ? "no " : "yes"} ${label}${error ? `: ${error.message.slice(0, 140)}` : ""}`); return (said["result"] ?? {}) as Said; };
  const evaluate = async (expression: string): Promise<unknown> => (((await ask("Runtime.evaluate", { expression, returnByValue: true }, session))["result"] as Said)?.["result"] as Said)?.["value"];
  await says("Page.enable", ask("Page.enable", {}, session));
  await says("Page.setLifecycleEventsEnabled", ask("Page.setLifecycleEventsEnabled", { enabled: true }, session));
  await says("Page.setInterceptFileChooserDialog", ask("Page.setInterceptFileChooserDialog", { enabled: true }, session));
  await says("Target.setAutoAttach on the page, which has it wait (windows and frames)", ask("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, session));
  await says("Emulation.setFocusEmulationEnabled", ask("Emulation.setFocusEmulationEnabled", { enabled: true }, session));
  await says("Page.startScreencast", ask("Page.startScreencast", { format: "jpeg", quality: 60 }, session));
  let frames = 0;
  hears.add(({ method, params, sessionId }) => { if (method === "Page.screencastFrame" && sessionId === session) { frames += 1; void ask("Page.screencastFrameAck", { sessionId: (params as Said)["sessionId"] }, session); } });
  await says("Page.navigate", ask("Page.navigate", { url: page }, session));
  await until(() => told("Page.lifecycleEvent", session).some(({ name }) => name === "firstPaint"));
  console.log(`the page says: ${String(await evaluate("document.querySelector('h1')?.textContent"))}; first paint told: ${told("Page.lifecycleEvent", session).some(({ name }) => name === "firstPaint")}; frames ${frames}`);
  const picture = await says("Page.captureScreenshot", ask("Page.captureScreenshot", { format: "jpeg" }, session));
  console.log(`a picture of ${Buffer.from(String(picture["data"] ?? ""), "base64").length} bytes`);
  await says("Emulation.setDeviceMetricsOverride", ask("Emulation.setDeviceMetricsOverride", { width: 700, height: 500, deviceScaleFactor: 1.5, mobile: false }, session));
  await says("Emulation.clearDeviceMetricsOverride", ask("Emulation.clearDeviceMetricsOverride", {}, session));
  await evaluate(`document.body.insertAdjacentHTML("beforeend", '<input id=i style="position:fixed;left:20px;top:100px;width:300px;height:40px"><input type=file id=f style="position:fixed;left:20px;top:200px;width:300px;height:40px"><button id=w style="position:fixed;left:20px;top:300px;width:200px;height:40px" onclick="open(\\'/window\\', \\'\\', \\'width=500,height=400\\')">w</button><button id=d style="position:fixed;left:20px;top:400px;width:200px;height:40px" onclick="this.textContent = confirm(\\'Really?\\')">d</button>')`);
  const press = async (x: number, y: number): Promise<void> => { for (const type of ["mousePressed", "mouseReleased"]) await ask("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, session); };
  await press(100, 120);
  await says("Input.insertText", ask("Input.insertText", { text: "한글 뷁" }, session));
  console.log(`a press and Korean: ${String(await evaluate("document.querySelector('#i').value"))}`);
  await press(60, 220);
  const chooser = await until(() => told("Page.fileChooserOpened", session).length > 0);
  console.log(`a field for a file is told: ${chooser}`);
  if (chooser) await says("DOM.setFileInputFiles", ask("DOM.setFileInputFiles", { files: [process.env["SOME_FILE"]!], backendNodeId: told("Page.fileChooserOpened", session)[0]!["backendNodeId"] }, session));
  console.log(`the field has: ${String(await evaluate("document.querySelector('#f').files[0]?.name"))}`);
  void press(60, 420);
  const asked = await until(() => told("Page.javascriptDialogOpening", session).length > 0);
  console.log(`a dialog is told: ${asked}`);
  if (asked) await says("Page.handleJavaScriptDialog", ask("Page.handleJavaScriptDialog", { accept: true }, session));
  console.log(`the page got: ${String(await evaluate("document.querySelector('#d').textContent"))}`);
  const before = told("Target.attachedToTarget").length;
  void press(60, 320);
  const opened = await until(() => told("Target.attachedToTarget").length > before);
  const window = told("Target.attachedToTarget").at(-1)!;
  console.log(`a window that the page opens: ${opened ? `told, waits before its first script: ${String(window["waitingForDebugger"])}, opened by our page: ${(window["targetInfo"] as Said)["openerId"] === (made as Said)["targetId"]}` : "not told"}`);
  for (const [label, method, given] of [["Storage.getCookies (the whole browser's)", "Storage.getCookies", {}], ["Network.getAllCookies", "Network.getAllCookies", {}], ["Target.getTargets (the person's tabs)", "Target.getTargets", {}], ["Target.attachToTarget", "Target.attachToTarget", { targetId: (made as Said)["targetId"], flatten: true }]] as const) await says(label, ask(method, given, session));
  await says("Browser.setDownloadBehavior", ask("Browser.setDownloadBehavior", { behavior: "default" }));
  await says("Emulation.addScreen", ask("Emulation.addScreen", { left: 2000, top: 0, width: 800, height: 600 }, session));
  console.log(`what came of events: ${[...new Set(heard.map(({ method }) => String(method)))].sort().join(" ")}`);
  console.log(`memory ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
  await says("Target.closeTarget", ask("Target.closeTarget", { targetId: (made as Said)["targetId"] }));
  process.exit(0);
}

import "../client/old.ts";
import type { Way } from "../client/way.ts";
import { destination } from "../ways/server.ts";
import { makePcs, words } from "./story.ts";
import { socket } from "./socket.ts";

const pcs = makePcs();
const home = location.pathname + "#";
const way: Way = {
  home, served: false, page: null, drawsIn: "about:blank",
  today: () => home + "/",
  download: async () => "failed",
  async address(url, signal) {
    const response = await way.fetch(url, { signal });
    if (!response.ok) throw new Error("No such demo file");
    const blob = await response.blob();
    if (signal.aborted) throw signal.reason;
    const address = URL.createObjectURL(blob);
    signal.addEventListener("abort", () => URL.revokeObjectURL(address), { once: true });
    return address;
  },
  async fetch(url, init) {
    const request = new Request(new URL(url, "https://demo.invalid"), init);
    const { pathname, searchParams } = new URL(request.url), { other, path } = destination(pathname);
    const pc = pcs.get(other ?? "");
    if (!pc || !path || path === "/v1/counts") return new Response(null, { status: 404 });
    return pc.fetch(request, path, searchParams, pcs);
  },
  openSocket(url) {
    const { pathname, searchParams } = new URL(url, "https://demo.invalid"), { other, looksAt, what } = destination(pathname);
    const pc = pcs.get(other ?? "");
    // Events come over fetch. No browser on a remote PC can be opened here.
    if (!pc || !looksAt || what !== "terminal") throw new Error("No such demo terminal");
    return socket(pc.terminal(decodeURIComponent(looksAt)), searchParams);
  },
};
Object.assign(window, { ovisWay: way });

const bar = document.getElementById("demo")!, select = bar.querySelector("select")!;
bar.querySelector("b")!.textContent = words.demo;
bar.querySelector("span")!.textContent = words.notice;
bar.querySelector("small")!.textContent = words.short;
select.value = words.lang;
select.setAttribute("aria-label", words.language);
select.onchange = () => { location.replace(`${location.pathname}?lang=${select.value}`); };
const app = (window as { Capacitor?: { nativePromise(plugin: string, method: string, args: object): Promise<void> } }).Capacitor;
if (app) {
  const leave = bar.querySelector("button")!;
  leave.hidden = false;
  leave.textContent = words.leave;
  leave.onclick = () => { void app.nativePromise("HerdrShell", "disconnect", {}); };
} else {
  const install = bar.querySelector("a")!;
  install.hidden = false;
  install.textContent = words.install;
}

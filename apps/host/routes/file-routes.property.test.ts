import { afterAll, beforeAll, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, promises, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fc } from "../../../packages/protocol/property.test-helpers.ts";
import { FILMS } from "../../../packages/wire/page.ts";
import { createServer } from "../index.ts";
import { setFilePoolOptions } from "../platform/file-pool.ts";
import { type FileTask, runFileTask } from "../services/files/file-tasks.ts";
import type { UntilEnds } from "../services/files/file-view.ts";
import { filmsFor, handleFileRequest } from "./file-routes.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "films-"))), MIB = 1024 * 1024, roots = process.env["OVIS_MEDIA_ROOTS"];
let app: ReturnType<typeof createServer>, origin = "";
beforeAll(() => {
  process.env["OVIS_MEDIA_ROOTS"] = join(root, "shared");
  // a thread of its own knows only what stood there as Ovis was started
  setFilePoolOptions({ inline: (task) => runFileTask(task as FileTask) });
  app = createServer({ port: 0, hostname: "127.0.0.1", token: "", stateDir: join(root, "state"), machines: false, registerBridge: false, terminalAttach: false, sidecar: false });
  origin = `http://127.0.0.1:${app.port}`;
});
afterAll(async () => { await app.stop(); setFilePoolOptions(); if (roots === undefined) delete process.env["OVIS_MEDIA_ROOTS"]; else process.env["OVIS_MEDIA_ROOTS"] = roots; rmSync(root, { recursive: true, force: true }); });

/** Where a film may lie, seen from the page. The owner of the PC lets pages play what is in the shared folder. */
const WAYS = { beside: "", below: "takes/of today/", shared: "../../shared/", above: "../", hidden: ".kept/", gone: "gone/" };
/** A film or a sound that a page names, or what it says to be one: how large it is, and in which element it stands. */
interface Film { name: string; kind: string; at: keyof typeof WAYS; size: number; element: "video" | "audio" | "source"; plain: boolean }
const film = fc.record({
  name: fc.constantFrom("demo", "my film", "한 장면", "a&b", "100%"), kind: fc.constantFrom("mp4", "webm", "mp3", "wav", "txt"), at: fc.constantFrom("beside", "beside", "beside", ...Object.keys(WAYS)),
  size: fc.constantFrom(3, 70_000, 8 * MIB, 8 * MIB + 1, 40 * MIB), element: fc.constantFrom("video", "audio", "source"), plain: fc.boolean(),
}) as fc.Arbitrary<Film>;
/** So a page names it: as it is called, or with the signs of an address. */
const written = ({ name, kind, at, plain }: Film, n: number): string => {
  const path = `${WAYS[at]}${n} ${name}.${kind}`;
  return plain && !path.includes("%") ? path.replaceAll("&", "&amp;") : path.split("/").map(encodeURIComponent).join("/");
};
const drawn = ({ element }: Film, src: string): string => element === "source" ? `<video controls><source src="${src}"></video>` : `<${element} controls src="${src}"></${element}>`;

it("plays each film and sound of a page, however large it is and from any place in it, and gives the page no other file (#1188)", async () => {
  let count = 0;
  await fc.assert(fc.asyncProperty(fc.array(film, { minLength: 1, maxLength: 4 }), fc.double({ min: 0, max: 1, noNaN: true }), async (films, place) => {
    const folder = join(root, `${count++}`, "out"), page = join(folder, "report.html"), pathOf = ({ name, kind, at }: Film, n: number): string => join(folder, `${WAYS[at]}${n} ${name}.${kind}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(page, films.map((one, n) => drawn(one, written(one, n))).join("\n"));
    for (const [n, one] of films.entries()) if (one.at !== "gone") {
      mkdirSync(dirname(pathOf(one, n)), { recursive: true });
      // all that is behind it is empty, and takes no room on the disk
      writeFileSync(pathOf(one, n), `${n} ${one.name}`.slice(0, one.size));
      truncateSync(pathOf(one, n), one.size);
    }
    const ask = (headers: Record<string, string> = {}): Promise<Response> => fetch(`${origin}/v1/files?${new URLSearchParams({ path: page, page: "" })}`, { headers });
    const answer = await ask(), tag = answer.headers.get("etag")!, all: string[] = [];
    new HTMLRewriter().on("video[src], audio[src], source[src]", { element: (one) => { all.push(one.getAttribute("src")!); } }).transform(await answer.text());
    const frame = (await fetch(`${origin}/v1/page`)).headers, large: string[] = [];
    for (const [n, one] of films.entries()) {
      const src = all[n]!, path = pathOf(one, n);
      if (one.at === "above" || one.at === "hidden" || one.at === "gone" || one.kind === "txt") { expect(src).toBe(written(one, n)); continue; }
      if (src.startsWith("data:")) { expect(Buffer.from(src.slice(src.indexOf(",") + 1), "base64").equals(readFileSync(path))).toBe(true); continue; }
      large.push(src);
      expect(src).toStartWith(origin + FILMS);
      // the frame that draws the page may ask for it, and in no other folder
      const policy = / media-src ([^;]*);/.exec(frame.get("content-security-policy")!)![1]!.split(" "), opens = new URLPattern(JSON.parse(/^\((".*")\)$/.exec(frame.get("connection-allowlist")!)![1]!) as string);
      expect([policy.filter((one) => !/^(?:data|blob):$/.test(one)), opens.test(src), opens.test(`${origin}/v1/files?path=${page}`)]).toEqual([[origin + FILMS], true, false]);
      // a player asks from any place on, and hears how much there is
      const from = Math.floor(place * (one.size - 1)), to = Math.min(one.size, from + 1_000), part = await fetch(src, { headers: { range: `bytes=${from}-${to - 1}` } });
      expect([part.status, part.headers.get("content-range"), part.headers.get("content-type")?.split("/")[0]]).toEqual([206, `bytes ${from}-${to - 1}/${one.size}`, /^(?:mp4|webm)$/.test(one.kind) ? "video" : "audio"]);
      expect(Buffer.from(await part.arrayBuffer()).equals(readFileSync(path).subarray(from, to))).toBe(true);
    }
    // what plays goes on while the page is the same, and one that was made anew is another page
    expect((await ask({ "if-none-match": tag })).status).toBe(304);
    if (large.length > 0) {
      const n = all.indexOf(large[0]!), path = pathOf(films[n]!, n);
      expect((await fetch(large[0]!, { method: "HEAD" })).status).toBe(200);
      utimesSync(path, 1_000, 1_000);
      expect([(await fetch(large[0]!)).status, (await ask({ "if-none-match": tag })).status]).toEqual([404, 200]);
    }
    rmSync(dirname(folder), { recursive: true });
  }), {
    numRuns: 15,
    examples: [[[{ name: "demo", kind: "mp4", at: "beside", size: 9 * MIB, element: "video", plain: true }], 0.5]],
  });
}, 60_000);

it("plays no more of a film of a page once the right of who had that drawn has ended, at whatever moment that is, and never again from its address (#7788)", async () => {
  const folder = join(root, "over"), film = join(folder, "film.mp4"), size = 3 * MIB;
  mkdirSync(folder);
  writeFileSync(film, "");
  truncateSync(film, size);
  const who = { requestHost: "pc:7317", forwarded: false, client: "10.0.0.2", access: { level: "full", via: "device", role: "drive", device: { id: "phone", label: "Phone", role: "drive" } } } as const;
  await fc.assert(fc.asyncProperty(fc.nat(size - 1), fc.nat(14), fc.boolean(), fc.boolean(), async (from, parts, isAwaited, isDrawn) => {
    const ends = new Set<() => void>(), until: UntilEnds = (end) => { ends.add(end); return () => { ends.delete(end); }; }, over = (): void => { for (const end of ends) end(); };
    const films = filmsFor(new Request("http://pc:7317/v1/files?page"), who, until)!, { films: [given], keep } = await films.of(join(folder, "report.html"), ["film.mp4"]);
    const plays = async (): Promise<Response> => (await handleFileRequest(new Request(given!.address, { headers: { range: `bytes=${from}-` } }), new URL(given!.address), new URL(given!.address).pathname, who))!;
    keep();
    films.done();
    if (!isDrawn) {
      over();
      return expect((await plays()).status).toBe(404);
    }
    const answer = await plays(), reader = answer.body!.getReader();
    let came = 0, isWhole = false;
    const read = async (): Promise<void> => { const { done, value } = await reader.read(); isWhole = done; came += value?.length ?? 0; };
    for (let n = 0; n < parts && !isWhole; n++) await read();
    const before = came, last = isAwaited && !isWhole ? read() : null;
    over();
    const how = await (async () => { await last; while (!isWhole) await read(); return "whole"; })().catch(() => "cut");
    expect([answer.status, came, how]).toEqual([206, before, before === size - from && isWhole ? "whole" : "cut"]);
    expect((await plays()).status).toBe(404);
    // and it is closed
    const open = (): string[] => readdirSync("/proc/self/fd").filter((fd) => { try { return readlinkSync(`/proc/self/fd/${fd}`) === film; } catch { return false; } });
    if (process.platform === "linux") for (let tries = 0; open().length > 0; tries++) { expect(tries).toBeLessThan(20_000); await promises.stat(film); }
  }), { numRuns: 60, examples: [[0, 2, false, true], [0, 2, true, true], [0, 0, false, false]] });
});

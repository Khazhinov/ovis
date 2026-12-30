import { expect, it } from "bun:test";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { extname, join } from "node:path";
import { fc } from "../protocol/property.test-helpers.ts";
import { Lab } from "./core-lab.fixture.ts";
import { createNext, type Next } from "./index.ts";

const name: fc.Arbitrary<string> = fc.oneof(fc.constantFrom("shot.png", "사진 1.png", "a'b \"c\" $HOME.jpg", "../../.ssh/config", ".env", "two\nlines.txt", "", "-n", `${"긴 이름 ".repeat(60)}.pdf`), fc.string({ maxLength: 12, unit: "grapheme" }));
/** How it is sent: all of it at once, or in pieces that end at these parts of it, each of which may come twice, as after an answer that was lost. */
const sent = fc.oneof(fc.constant("at once" as const), fc.array(fc.record({ to: fc.double({ min: 0, max: 1, noNaN: true }), twice: fc.boolean() }), { maxLength: 4 }));

async function send(next: Next, name: string, bytes: Uint8Array<ArrayBuffer>, how: "at once" | { to: number; twice: boolean }[]): Promise<{ path?: string }> {
  const post = async (what: string, query: Record<string, string>, body: Uint8Array<ArrayBuffer> | null = null): Promise<{ path?: string }> => {
    const answer = (await next.fetch(new Request(`http://pc/v1/panes/t1/${what}?${new URLSearchParams({ name, ...query })}`, { method: "POST", body })))!, said = await answer.text();
    if (!answer.ok) throw new Error(`${answer.status} ${said}`);
    return JSON.parse(said) as { path?: string };
  };
  if (how === "at once") return await post("files", {}, bytes);
  const its = { of: crypto.randomUUID(), by: "window", sum: "", size: String(bytes.length) }, ends = [...new Set([...how.map(({ to }) => Math.floor(to * bytes.length)), bytes.length])].sort((a, b) => a - b);
  let last = await post("pieces", its), at = 0;
  for (const [n, end] of ends.entries()) {
    for (let times = how[n]?.twice ? 2 : 1; times > 0; times--) last = await post("pieces", { ...its, at: String(at) }, bytes.slice(at, end));
    at = end;
  }
  return last;
}

it.skipIf(process.platform === "win32")("hands a file for a pane on another machine to that machine, once and whole, where its programs find it, and keeps nothing of it here (#4926)", async () => {
  using lab = new Lab();
  const next = createNext(lab.runtime);
  try {
    await fc.assert(fc.asyncProperty(name, /* so many bytes, or these */ fc.oneof(fc.nat({ max: 5_000 }), fc.uint8Array({ maxLength: 2_000 })), sent, async (name, file, how) => {
      const bytes = typeof file === "number" ? new Uint8Array(file).fill(7) : new Uint8Array(file);
      for (const before of readdirSync(lab.files)) rmSync(join(lab.files, before));
      const { path } = await send(next, name, bytes, how);
      expect([path === undefined ? undefined : readFileSync(path).equals(bytes), readdirSync(lab.files).map((name) => join(lab.files, name)), readdirSync(lab.folder)]).toEqual([true, [path!], []]);
      // an agent knows a picture by the end of its name
      if (/^\.(?:png|jpg|pdf|txt)$/.test(extname(name))) expect(extname(path!)).toBe(extname(name));
    }), { numRuns: 60, examples: [
      ["shot.png", new Uint8Array([1, 2, 3]), "at once"], ["shot.png", new Uint8Array([1, 2, 3]), [{ to: 0.5, twice: true }]],
      // more than herdr-core takes at once
      ["film.mp4", 8 * 1024 * 1024 + 5, []], ["film.mp4", 20_000_000, "at once"],
    ] });
  } finally { await next.stop(); }
});

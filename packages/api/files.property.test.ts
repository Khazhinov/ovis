import { afterAll, expect, it, spyOn } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import * as os from "node:os";
import { join } from "node:path";
import { fc } from "../protocol/property.test-helpers.ts";
import { createNext, type Next } from "./index.ts";
import type { Runtime } from "./runtime.ts";

const root = realpathSync(mkdtempSync(join(os.tmpdir(), "files-"))), home = spyOn(os, "homedir").mockReturnValue(root);
afterAll(() => { home.mockRestore(); rmSync(root, { recursive: true, force: true }); });
const none = (): never => { throw new Error("Only files"); };
/** Ovis with a pane in this folder. */
const inFolder = (folder: string): Next => createNext({ kind: "herdr", read: none, state: none, screen: none, history: none, type: none, change: none, open: none, watched: none, seen: none, running: async () => ({ folder, processes: [], session: null }) } satisfies Runtime);

/** A letter may be one sign, or taken apart into itself and its marks, as a Mac writes it. */
const FORMS = ["NFC", "NFD"] as const;
type Form = (typeof FORMS)[number];
/** One of the folders on the way, or the file: its name, how the disk has that written, and how whoever asks for it writes it. */
interface Step { name: string; there: Form; asked: Form }
const name = fc.string({ unit: fc.constantFrom("é", "Å", "ñ", "ệ", "한", "글", "が", "a", "7", "-"), minLength: 1, maxLength: 6 }).map((letters) => `ö${letters}`);
const step: fc.Arbitrary<Step> = fc.record({ name, there: fc.constantFrom(...FORMS), asked: fc.constantFrom(...FORMS) });

it("finds a file by its path, by the end of that and by some letters, however these are written there and here (#1219)", async () => {
  let runs = 0;
  await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 2 }), step, fc.boolean(), async (above, file, hasTwin) => {
    const folder = join(root, `${++runs}`), next = inFolder(folder);
    const steps = [...above, { ...file, name: `${file.name}.md` }], written = (which: "there" | "asked", all = steps): string => join(...all.map((one) => one.name.normalize(one[which])));
    const path = join(folder, written("there"));
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "the one");
    // another file whose name is the same but for how its letters are written: a Mac has only one of the two
    const twin = join(path, "..", steps.at(-1)!.name.normalize(file.there === "NFC" ? "NFD" : "NFC")), isTwo = hasTwin && !existsSync(twin);
    if (isTwo) writeFileSync(twin, "the other one");
    const ask = async (address: string, asked: Record<string, string>): Promise<Response> => (await next.fetch(new Request(`http://pc/v1/${address}?${new URLSearchParams(asked)}`)))!;
    // the very one that was asked for comes first
    const wanted = isTwo && file.asked !== file.there ? "the other one" : "the one";
    try {
      for (const asked of [written("asked"), join(folder, written("asked")), `~/${runs}/${written("asked")}`]) {
        const answer = await ask("files", { pane: "p", path: asked, meant: "" });
        expect([asked, answer.status, await answer.text()]).toEqual([asked, 200, wanted]);
      }
      // the page is told where it is, and opens it there
      const at = join(folder, written("asked")), plain = await ask("files", { pane: "p", path: at });
      if (existsSync(at)) expect(await plain.text()).toBe(wanted);
      else expect(((await plain.json()) as { error: { files: string[] } }).error.files.map((one) => one.normalize("NFC"))).toEqual([path.normalize("NFC")]);
      // an agent leaves out the folders before it
      const end = steps.at(-1)!.name.normalize(file.asked), named = await ask("files", { pane: "p", path: join(folder, "gone", end), named: end, ...!isTwo && { meant: "" } });
      if (!isTwo) expect([named.status, await named.text()]).toEqual([200, "the one"]);
      else expect(((await named.json()) as { error: { files: string[] } }).error.files.sort()).toEqual([path, twin].sort());
      const found = await ask("panes/p/files", { named: file.name.normalize(file.asked) });
      expect(((await found.json()) as { files: string[] }).files.map((one) => join(folder, one)).sort()).toEqual([path, ...isTwo ? [twin] : []].sort());
    } finally { rmSync(folder, { recursive: true }); }
  }), { numRuns: 40, examples: [[[{ name: "보고서", there: "NFD", asked: "NFC" }], { name: "요약", there: "NFD", asked: "NFC" }, false], [[], { name: "요약", there: "NFC", asked: "NFD" }, true]] });
});

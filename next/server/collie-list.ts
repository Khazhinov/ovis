import { lstatSync, readFileSync } from "node:fs";
import * as z from "zod/mini";
import { COLLIE } from "../protocol/v1.ts";
import { writePrivate } from "./private.ts";

/** What a person says of one: its name in one line, what it is for, and which of the drawn faces it has. */
export const About = z.object({ name: z.string().check(z.trim(), z.minLength(1), z.maxLength(40), z.regex(/^\P{Cc}+$/u)), about: z.string().check(z.trim(), z.maxLength(500)), face: z.string().check(z.regex(/^[a-z]{1,20}$/)) });
export type About = z.infer<typeof About>;
/** `made`: its folders may be missing yet. `away`: it was put away, and its program may still run. */
const Row = z.extend(About, { id: z.string().check(z.regex(/^collie-[0-9a-f]{8}$/)), at: z.number(), state: z.enum(["made", "there", "away"]) });
export type Row = z.infer<typeof Row>;
const Kept = z.object({ first: z.optional(About), others: z.array(Row).check(z.refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length)) });

/** Which Collies there are beside the first one, and what each is called; of the first one only what somebody has said of it. A list that cannot be read is left as it is, and nothing is written over it. */
export class CollieList {
  #known: z.infer<typeof Kept> = { others: [] };
  /** Whether it could be read. */
  readonly isWhole: boolean = true;

  constructor(private readonly path: string) {
    if (!lstatSync(path, { throwIfNoEntry: false })) return;
    try { this.#known = Kept.parse(JSON.parse(readFileSync(path, "utf8"))); } catch (error) {
      this.isWhole = false;
      console.error(`Only the first Collie is here: ${path} cannot be read (${error instanceof Error ? error.message : String(error)})`);
    }
  }

  get others(): readonly Row[] { return this.#known.others; }
  /** What somebody has said of this one; undefined for the first one until then. */
  about(id: string): About | undefined { return id === COLLIE ? this.#known.first : this.#known.others.find((row) => row.id === id); }

  /** Each throws where it cannot be written down, and then all is as it was. */
  add(about: About, isFree: (id: string) => boolean): Row {
    let id: string;
    do id = `${COLLIE}-${crypto.randomUUID().slice(0, 8)}`; while (this.about(id) || !isFree(id));
    const row: Row = { ...about, id, at: Date.now(), state: "made" };
    this.#write({ ...this.#known, others: [...this.#known.others, row] });
    return row;
  }
  change(id: string, about: About): void {
    if (id === COLLIE) return this.#write({ ...this.#known, first: about });
    this.#put(id, about);
  }
  turn(id: string, state: Row["state"]): void { this.#put(id, { state }); }

  #put(id: string, more: Partial<Row>): void {
    if (!this.about(id)) throw new Error(`There is no ${id}`);
    this.#write({ ...this.#known, others: this.#known.others.map((row) => row.id === id ? { ...row, ...more } : row) });
  }
  #write(known: z.infer<typeof Kept>): void {
    if (!this.isWhole) throw new Error("The list of the Collies cannot be read, so nothing is written over it");
    writePrivate(this.path, JSON.stringify(known));
    this.#known = known;
  }
}

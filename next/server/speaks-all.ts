import { homedir, inShells, locate, shellHas } from "../agents/homes.ts";
import type { CollieAgent } from "../protocol/v1.ts";
import { type Speaks, USUAL_PLACES, whyNot } from "./speaks.ts";
import { CLAUDE_SPEAKS } from "./speaks-claude.ts";
import { CODEX_SPEAKS, Told } from "./speaks-codex.ts";

/** Every agent that a Collie can be, the one that is taken without a choice first. */
const ALL: readonly Speaks[] = [CLAUDE_SPEAKS, CODEX_SPEAKS];
export const speaksOf = (id: string | undefined): Speaks | undefined => ALL.find((one) => one.id === id);

const find = ({ id, places }: Speaks): ReturnType<typeof locate> => locate(id, undefined, [...places.map((place) => place.replace("$HOME", homedir())), ...USUAL_PLACES]);
/** Which of them can be taken on this PC now, and why not the others. Each program is asked itself, with all of the person's surroundings. */
export const agentsHere = (): Promise<CollieAgent[]> => Promise.all(ALL.map(async (speaks): Promise<CollieAgent> => {
  const { id, name, signedIn, isTold } = speaks, one = { id, name }, found = await find(speaks);
  if (!found) return { ...one, why: "not_installed" };
  const asked = Bun.spawn(["/bin/sh", "-c", signedIn], { cwd: homedir(), env: found.env, stdin: "ignore", stdout: isTold ? "pipe" : "ignore", stderr: "ignore", timeout: ASKED_MS });
  const said = isTold ? await new Response(asked.stdout).text() : "", why = whyNot(await asked.exited);
  if (why !== "lacks") return why ? { ...one, why } : one;
  // it is started in a terminal, whose shell may have what a service has not
  const { needs = "" } = Told.parse(JSON.parse(said));
  return await shellHas(needs) ? one : { ...one, why, needs };
}));
const ASKED_MS = 10_000;

/** What `signedOut` is, asked anew. */
const looked = async (): Promise<string[]> => process.platform === "win32" ? [] : (await Promise.all(ALL.map(async (speaks) => {
  const found = await find(speaks), script = `(${speaks.signedOut}) 2> /dev/null && echo out`;
  if (!found) return [];
  const asked = Bun.spawn(["/bin/sh", "-c", script], { cwd: homedir(), env: found.env, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: ASKED_MS });
  // the settings of the shell that it is started in may have a key, or name another home, which no service reads
  return (await new Response(asked.stdout).text()).trim() === "out" && (await inShells(script, found.env["PATH"])).every((said) => said === "out") ? speaks.id : [];
}))).flat();
let looks: Promise<string[]> | undefined;
/** With which of them nobody is signed in on this PC, by what each says itself, here and in the person's own shell. What nobody can say is left out. Who asks meanwhile has the same answer. */
export const signedOut = (): Promise<string[]> => looks ??= looked().finally(() => { looks = undefined; });

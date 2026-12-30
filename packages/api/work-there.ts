import { AGENTS } from "../agents/index.ts";
import type { Runtime } from "./runtime.ts";

type Exec = NonNullable<Runtime["exec"]>;

/** Asks the shell of whoever has that machine, with all that their own files give it: many a program is known to it alone. */
const ASK = 'PATH=$PATH:$HOME/.local/bin; export PATH; exec "${SHELL:-/bin/sh}" -ilc "$1"';
/** Its answers stand behind this. What else it says as it starts is none. */
const SAYS = "ovis:";
const ANSWER = new RegExp(`^${SAYS}([\\w-]+) (?:(?:alias )?[\\w-]+='?)?((?:~|/)[\\w./+@-]*/[\\w.+@-]+)'?$`, "gm");

const known = new WeakMap<Exec, { at: number; places: Promise<Map<string, string>> }>();
/** By its name, where each agent's program is on that machine: the whole path, as on this PC. Looked for again after a minute, or sooner for whoever went to install one. */
export function placesThere(exec: Exec, fresh = false): Promise<Map<string, string>> {
  let before = known.get(exec);
  if (!before || Date.now() - before.at > (fresh ? 3_000 : 60_000)) {
    known.set(exec, before = { at: Date.now(), places: find(exec) });
    // one that was not reached is asked again
    before.places.catch(() => known.delete(exec));
  }
  return before.places;
}

async function find(exec: Exec): Promise<Map<string, string>> {
  const programs = new Set(AGENTS.flatMap((agent) => agent.start?.({})[0] ?? []));
  const { out } = await exec(["/bin/sh", "-c", ASK, "sh", ["echo", `echo "${SAYS}home $HOME/."`, ...Array.from(programs, (program) => `echo "${SAYS}${program} $(command -v ${program})"`)].join("; ")]);
  const said = Array.from(out.toString().matchAll(ANSWER), ([, name, path]) => [name!, path!] as const), home = said.find(([name]) => name === "home")?.[1].slice(0, -2) ?? "~";
  return new Map(said.flatMap(([name, path]) => programs.has(name) ? [[name, path.replace(/^~/, home)]] : []));
}

const FOLDER = `case $1 in "~"|"~/"*) set -- "$HOME\${1#"~"}" ;; esac
case $1 in /*) cd -- "$1" && pwd -P ;; *) exit 1 ;; esac`;
/** A folder of that machine by the name that a shell in it has for it; null where there is none. */
export async function folderThere(exec: Exec, folder: string): Promise<string | null> {
  const { code, out } = await exec(["/bin/sh", "-c", FOLDER, "sh", folder]);
  return code === 0 ? out.toString().replace(/\n$/, "") : null;
}

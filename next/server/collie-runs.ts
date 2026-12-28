import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeSync } from "node:fs";
import { join } from "node:path";
import { writePrivate } from "./private.ts";
import { quoted } from "./speaks.ts";

/** So much of what a command says is told, from its end; once it has said so much, or runs so long, it is ended. */
const MOST_TOLD = 60_000, MOST_SAID = 10_000_000, USUAL_MS = 120_000, LONGEST_MS = 3_600_000;
/** Between two looks at it; so long it may take to begin, and to end once it is told to. */
const LOOK_MS = 50, BEGINS_MS = 5_000, ENDS_MS = 2_000;

/**
 * What the shell in the terminal of an agent does beside it: it waits at a pipe for the name of a command that Ovis wrote down, and
 * runs that as the person would, in a group of processes of its own, so that all of it can be ended. It outlives Ovis with that
 * terminal. By the shells and the `perl` that every Linux and Mac has. The pipe is there once somebody reads from it.
 * `PERL_BADLANG`: where a language is set that the PC has not, `perl` would say so in what the command says.
 */
export const RUNNER = `(mkdir -m 700 "$D/runs" && mkfifo -m 600 "$D/runs/new" && exec 3<>"$D/runs/new" && mv "$D/runs/new" "$D/runs/next" || exit
while read -r n <&3; do
  c="$D/runs/$n"; [ -f "$c/command" ] && [ ! -e "$c/group" ] || continue
  PERL_BADLANG=0 perl -e 'delete $ENV{PERL_BADLANG}; setpgrp(0, 0); open(my $g, ">", "$ARGV[0]/group.new") or exit 126; print $g $$; close $g; rename("$ARGV[0]/group.new", "$ARGV[0]/group") or exit 126; my $c = do { local $/; open(my $f, "<", "$ARGV[0]/command") or exit 126; <$f> }; exec("/bin/sh", "-c", $c); exit 127' "$c" < /dev/null > "$c/out" 2>&1 3<&- &
  p=$!; { wait "$p"; echo $? > "$c/code.new"; mv "$c/code.new" "$c/code"; }
done) & R=$!`;

export interface Ran { text: string; isError: boolean }
const read = (path: string): string | null => { try { return readFileSync(path, "utf8"); } catch { return null; } };
/** What stands at the end of a file, and how much there is in all. */
function endOf(path: string): { text: string; size: number } {
  let file: number | undefined;
  try {
    file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const { size } = fstatSync(file), bytes = Buffer.alloc(Math.min(size, MOST_TOLD)), got = readSync(file, bytes, 0, bytes.length, size - bytes.length);
    return { text: bytes.subarray(0, got).toString().replace(/^\uFFFD+/, ""), size };
  } catch { return { text: "", size: 0 }; } finally { if (file !== undefined) closeSync(file); }
}

/** The commands of one start of an agent; `run` is the folder of that. */
export class Runs {
  readonly #folder: string;
  constructor(run: string) { this.#folder = join(run, "runs"); }

  /** Writes a command down and has it run in `home`. False where nothing of it can have begun. */
  begin(name: string, command: string, home: string): boolean {
    const its = join(this.#folder, name);
    try {
      mkdirSync(its, { mode: 0o700 });
      writePrivate(join(its, "new"), `cd ${quoted(home)} || exit\n${command}`);
      const pipe = openSync(join(this.#folder, "next"), constants.O_WRONLY | constants.O_NONBLOCK);
      try { renameSync(join(its, "new"), join(its, "command")); writeSync(pipe, `${name}\n`); } finally { closeSync(pipe); }
      return true;
    } catch { return false; }
  }

  /** What came of it, also of one that an Ovis before this one began. `stops`: somebody wants it ended. `leaves`: Ovis ends, and it goes on for the next one: null then. */
  async over(name: string, { ms = USUAL_MS, stops, leaves }: { ms?: number | undefined; stops: AbortSignal; leaves?: () => boolean }): Promise<Ran | null> {
    const its = join(this.#folder, name), since = Date.now(), lasts = Math.min(Math.max(ms, 1_000), LONGEST_MS), group = (): number => Number(read(join(its, "group"))) || 0;
    let code: string | null = null, why = "";
    for (; (code = read(join(its, "code"))) === null; await Bun.sleep(LOOK_MS)) {
      if (leaves?.()) return null;
      const now = Date.now() - since, isThere = this.#runs();
      why = stops.aborted ? "The person stopped it." : now > lasts ? `It was ended after ${Math.round(lasts / 1_000)} seconds. Take more time for it, or hand on what goes on for long.` : endOf(join(its, "out")).size > MOST_SAID ? "It was ended, as it said too much." : "";
      if (why && group() > 0) { await this.#ends(its, group()); break; }
      // a command that has not begun is not to begin any more
      if (why) { try { renameSync(join(its, "command"), join(its, "never")); return { text: `${why} It had not begun.`, isError: true }; } catch { break; } }
      if (group() === 0 && !existsSync(join(its, "command"))) return { text: "It was not begun, as Ovis ended just then.", isError: true };
      if (!isThere || (group() === 0 && now > BEGINS_MS)) { why = "Nobody knows how it ended: it may have been done, in part or not at all. Look before you do it once more."; break; }
    }
    const { text, size } = endOf(join(its, "out")), ended = code === null ? why : code.trim() === "0" ? "" : `It ended with ${code.trim()}.`;
    return { text: [size > MOST_TOLD ? `(${size} bytes in all, this is the end of them)` : "", text, ended].filter(Boolean).join("\n") || "It said nothing.", isError: ended !== "" };
  }
  /** Whether the shell that runs them is there. */
  #runs(): boolean { try { closeSync(openSync(join(this.#folder, "next"), constants.O_WRONLY | constants.O_NONBLOCK)); return true; } catch { return false; } }
  /** Ends all of its group, and lets no other one be ended for it: a number is given anew only once nobody of the group is left. */
  async #ends(its: string, group: number): Promise<void> {
    for (const sign of ["SIGTERM", "SIGKILL"] as const) {
      if (group > 1 && !existsSync(join(its, "code"))) try { process.kill(-group, sign); } catch { return; }
      for (const end = Date.now() + ENDS_MS; Date.now() < end; await Bun.sleep(LOOK_MS)) if (lstatSync(join(its, "code"), { throwIfNoEntry: false })) return;
    }
  }
}

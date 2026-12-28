import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve, sep } from "node:path";
import type { Such } from "../protocol/v1.ts";
import { placeOf, plainly, shut } from "./allows.ts";

/**
 * What a person allows a Collie for the rest of a conversation, on the card of one question: "such things". `files`: to write and
 * change files in this folder and below it. `command`: `does` says which program and what it is to do, as `git commit` or `bun run
 * build`, whatever else is said to it, with all that it names in this folder or below it.
 */
export type { Such };

/** Each time anew, as a yes to one says nothing of the next: what sends or publishes, signs in, pays, has other rights, reaches other PCs, or ends what somebody else runs. */
const ASKED = new Set(("sudo doas su pkexec ssh scp sftp rsync curl wget nc ncat socat telnet ftp gh glab hub aws gcloud az kubectl helm terraform pulumi ansible vercel netlify wrangler fly flyctl heroku firebase stripe op pass security gpg "
  + "ssh-keygen ssh-add docker podman systemctl launchctl service crontab at kill pkill killall dd mkfs mount umount shutdown reboot halt open xdg-open osascript claude codex agy gemini omo tmux screen herdr herdr-core ovis psql mysql redis-cli").split(" "));
/** These run another command, or change what the next ones mean: what that is nobody reads here. */
const HIDES = new Set("sh bash zsh fish dash ksh csh tcsh eval exec source . env xargs nohup time timeout nice ionice setsid watch parallel command builtin trap alias unalias export set unset shopt function coproc script expect awk gawk mawk busybox perl ruby php lua osascript pwsh powershell cmd find fd entr direnv nix-shell chroot unshare strace gdb".split(" "));
const isSent = /(?:^|[:_\-./])(?:push|publish|unpublish|deploy|release|ship|upload|submit|login|logout|adduser|whoami|token|secrets?|credentials?|auth|exec|dlx|x)(?:$|[:_\-./])/i;
/** What these do is said by their first word, or by the two where the first is one of `RUNS`. */
const VERBS = new Set("git npm pnpm yarn bun deno cargo go uv poetry pip pip3 pipenv rustup gradle gradlew mvn dotnet swift composer bundle mix flutter dart turbo nx just task hatch rye pdm conda brew apt apt-get dnf pacman".split(" ")), RUNS = new Set(["run", "run-script", "tool", "compose", "workspace"]);
/** They run a file that is named to them. */
const FILES = new Set(["node", "bun", "deno", "python", "python3", "tsx", "ts-node"]);
/** Of git what changes how it works from then on, or runs what it is told. */
const GIT_ASKED = new Set("config remote credential filter-branch bisect difftool mergetool daemon send-email svn p4 http-push send-pack submodule hook maintenance".split(" "));
const GIT_HIDES = /^(?:-x|-c|-i|--exec(?:=|$)|--interactive|--upload-pack|--receive-pack|--config|--ext-diff|--textconv|--open-files-in-pager|-O|--output|--template|--gpg-sign|-S|--force|-f$|--mirror)/;

interface Part { words: string[]; /** What stands before it. */ after: string }
/** `"$(cat <<'EOF' … EOF)"`, as agents write a message of several lines: a shell takes every sign in it as it is. */
const TOLD = /"\$\(cat <<'([A-Za-z_]+)'\n([^]*?)\n\1\n?[ \t]*\)"/y;
const TOKEN = /[ \t]*(?:(&&|\|\|?|;)|(?:2>&1|&?[12]?>\/dev\/null)(?=[ \t|;&\n]|$)|((?:'[^']*'|"[^"$`\\!]*"|[\p{L}\p{N}_./~:=,@%+-]+)+))[ \t]*/uy;
/** The commands that are joined in this one, each with its words as the program gets them. Null for all in which a shell works something out first, writes into a file or goes on by itself. */
export function partsOf(command: string): Part[] | null {
  const text = command.trim(), parts: Part[] = [{ words: [], after: "" }];
  for (let at = 0; at < text.length;) {
    TOLD.lastIndex = TOKEN.lastIndex = at;
    const told = TOLD.exec(text), one = told ? null : TOKEN.exec(text), { words } = parts.at(-1)!;
    if (told) { words.push(told[2]!); at = TOLD.lastIndex; continue; }
    if (!one || one[0] === "") return null;
    const [, next, word] = one;
    if (next) { if (words.length === 0) return null; parts.push({ words: [], after: next }); } else if (word !== undefined) {
      if (/^~(?!\/|$)/.test(word)) return null;
      words.push(word.replace(/^~(?=\/|$)/, homedir()).replace(/'([^']*)'|"([^"]*)"/g, (_, single: string | undefined, double: string | undefined) => single ?? double ?? ""));
    }
    at = TOKEN.lastIndex;
  }
  return parts.at(-1)!.words.length === 0 ? null : parts;
}

const isThere = (path: string): boolean => { try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch (error) { return !["ENAMETOOLONG", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code!); } };
const isIn = (place: string, folder: string): boolean => place === folder || place.startsWith(folder.endsWith(sep) ? folder : folder + sep);
/** Whether nothing that a word names lies outside of the folder. Of one that is not there yet the folder is asked that it is to be in. */
function staysIn(word: string, folder: string): boolean {
  return [word, word.slice(word.indexOf("=") + 1), word.replace(/^-{1,2}[A-Za-z]/, "")].every((one) => {
    // a word without a slash may be the name of a link as well
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(one)) return false;
    // a link that leads nowhere yet is not one that is not there
    for (let place = resolve(folder, one); ; place = resolve(place, "..")) { const real = placeOf(place); if (real !== null) return isIn(real, folder); if (place === "/" || isThere(place)) return false; }
  });
}
/** So wide a right nobody gives: these, and what is above them. */
const isTooWide = (folder: string): boolean => isIn(placeOf(homedir()) ?? homedir(), folder) || folder === "/tmp" || folder === "/private/tmp";

/** What one command does, in the words of `Such`; null where it is asked about each time. */
function doesOf([program = "", ...args]: string[], folder: string): string | null {
  if (!/^(?:\.\/)?[\p{L}\p{N}_][\p{L}\p{N}_./+-]*$/u.test(program) || (program.includes("/") && !staysIn(program, folder))) return null;
  const name = program.split("/").at(-1)!;
  if (ASKED.has(name) || HIDES.has(name)) return null;
  if (!args.every((arg) => staysIn(arg, folder))) return null;
  if (name === "rm" || name === "rmdir" || name === "unlink") return args.some((arg) => /^-[^-]*[rRf]|^--(?:recursive|force)/.test(arg)) || args.some((arg) => resolve(folder, arg) === folder) ? null : name;
  // `sed` runs a command by a letter of its script, and writes elsewhere by another
  if (name === "sed") return args.filter((arg) => !arg.startsWith("-")).slice(0, 1).every((script) => /^(?:\d+(?:,\d+)?p|s([/|#,])(?:(?!\1)[^\\])*\1(?:(?!\1)[^\\])*\1[gip]*)$/i.test(script)) && args.every((arg) => !arg.startsWith("-") || /^-(?:n|E|r|i)$/.test(arg)) ? "sed" : null;
  if (name === "tar" || name === "zip" || name === "rg" || name === "grep" || name === "sort") return args.some((arg) => /^(?:--(?:to-command|use-compress-program|checkpoint-action|rsh-command|info-script|new-volume-script|unzip-command|pre|compress-program)|-[^-]*[IFT])/.test(arg)) ? null : name;
  if (name === "make" || name === "gmake") return args.some((arg) => arg.includes("=") || arg.startsWith("-") && !/^-j\d*$/.test(arg) || isSent.test(arg)) ? null : [name, ...args.filter((arg) => !arg.startsWith("-")).toSorted()].join(" ");
  // `-m` of Python names a module, which is a program like any other
  if (/^python3?$/.test(name) && args[0] === "-m") return args[1] && /^[\w.]+$/.test(args[1]) && !isSent.test(args[1]) && !["http.server", "code", "pdb"].includes(args[1]) ? `${name} -m ${args[1]}` : null;
  if (!VERBS.has(name) && !FILES.has(name)) return /^(?:npx|bunx|pnpx|uvx)$/.test(name) ? (args[0] && !args[0].startsWith("-") && !isSent.test(args[0]) ? `${name} ${args[0]}` : null) : isSent.test(name) ? null : program;
  const [verb = "", what = ""] = args;
  // an option before the verb may be a setting that runs something
  if (!verb || verb.startsWith("-") || isSent.test(verb)) return null;
  if (name === "git") return GIT_ASKED.has(verb) || args.some((arg) => GIT_HIDES.test(arg)) ? null : `git ${verb}`;
  if (!RUNS.has(verb)) return `${name} ${verb}`;
  return !what || what.startsWith("-") || isSent.test(what) ? null : `${name} ${verb} ${what}`;
}

/** What is to be allowed for all of this command to go by itself; null where a part of it is asked about each time, or nobody can read here what it does. `home`: where it begins. */
export function suchOf(tool: string, input: Record<string, unknown>, home: string, closed: readonly string[]): Such[] | null {
  const isClosed = shut(closed), all: Such[] = [], text = typeof input["command"] === "string" ? input["command"] : "", path = typeof input["file_path"] === "string" ? input["file_path"] : "";
  if (tool === "Write" || tool === "Edit") {
    const folder = isAbsolute(path) ? placeOf(resolve(path, "..")) : null;
    // the card says this path: with a link on the way it would be another one
    if (folder === null || resolve(path) !== path || resolve(folder, path.split("/").at(-1)!) !== path || (isThere(path) && placeOf(path) !== path) || isTooWide(folder) || isClosed(path) || /(?:^|\/)\.[^/]+|(?:^|\/)(?:AGENTS|CLAUDE|ABOUT)\.md$/.test(path.slice(folder.length))) return null;
    return /(?:^|\/)\.git(?:\/|$)/.test(folder) ? null : [{ of: "files", folder }];
  }
  if (tool !== "Bash" || isClosed(text) || input["run_in_background"] === true || input["dangerouslyDisableSandbox"] === true) return null;
  const parts = partsOf(text);
  let folder = placeOf(home);
  for (const { words, after } of parts ?? []) {
    if (words[0] === "cd") {
      // only where it is certain that it went there is the next one known to be there
      folder = words.length === 2 && (after === "" || after === "&&") && folder !== null ? placeOf(resolve(folder, words[1]!)) : null;
      if (folder === null) return null;
      continue;
    }
    if (folder === null) return null;
    let its = words, at = folder;
    if (its[0] === "git" && its[1] === "-C" && its[2] !== undefined) { const there = placeOf(resolve(folder, its[2])); if (there === null) return null; [its, at] = [["git", ...its.slice(3)], there]; }
    // what only looks goes by itself as it is, at the places that it means here
    const meant = /^(?:ls|stat|du)$/.test(its[0]!) ? [its[0]!, ...its.slice(1).filter((word) => word.startsWith("-")), ...its.slice(1).some((word) => !word.startsWith("-")) ? its.slice(1).filter((word) => !word.startsWith("-")).map((word) => resolve(at, word)) : [at]] : its;
    if (plainly(meant.map((word) => `'${word.replaceAll("'", "'\\''")}'`).join(" "), isClosed) !== null || (after === "|" && /^(?:head|tail|wc|cat|sort|uniq|grep|tr|cut)$/.test(its[0]!) && doesOf(its, at) !== null)) continue;
    const does = isTooWide(at) ? null : doesOf(its, at);
    if (does === null) return null;
    all.push({ of: "command", folder: at, does });
  }
  // after a `cd` that may not have happened nothing is certain
  return parts && !parts.some(({ words }, i) => words[0] === "cd" && parts[i + 1] && parts[i + 1]!.after !== "&&") && all.length > 0 ? all.filter((one, i) => all.findIndex((other) => same(one, other)) === i) : null;
}
export const same = (one: Such, other: Such): boolean => one.of === other.of && one.folder === other.folder && one.does === other.does;
/** Whether all of it was allowed, in its folder or one above. */
export const isAllowed = (wanted: readonly Such[] | null, allowed: readonly Such[]): boolean => wanted !== null && wanted.length > 0 && wanted.every((one) => allowed.some((other) => one.of === other.of && isIn(one.folder, other.folder) && one.does === other.does));

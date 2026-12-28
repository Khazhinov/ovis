import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve, sep } from "node:path";
import type { Such } from "../protocol/v1.ts";
import { opens, placeOf, shut } from "./allows.ts";

/**
 * What a person allows a Collie for the rest of a conversation, on the card of one question: "such things". `files`: to write and
 * change files in this folder and below it. `command`: `does` says which program and what it is to do, as `git commit` or `bun run
 * build`, whatever else is said to it, with all that it names in this folder or below it.
 */
export type { Such };

/** Each time anew, as a yes to one says nothing of the next: what sends or publishes, signs in, pays, has other rights, reaches other PCs, or ends what somebody else runs. */
const ASKED = new Set(("sudo doas su pkexec ssh scp sftp rsync curl wget nc ncat socat telnet ftp gh glab hub aws gcloud az kubectl helm terraform pulumi ansible vercel netlify wrangler fly flyctl heroku firebase stripe op pass security gpg "
  + "keyctl secret-tool pwsafe bw lpass vault doppler sops age gopass kwallet-query certutil stripe paypal chown chgrp install setfacl ssh-keygen ssh-add docker podman systemctl launchctl service crontab at kill pkill killall dd mkfs mount umount shutdown reboot halt open xdg-open osascript claude codex agy gemini omo tmux screen herdr herdr-core ovis psql mysql redis-cli").split(" "));
/** These run another command, or change what the next ones mean: what that is nobody reads here. */
const HIDES = new Set("if then else elif fi for while until do done case esac select in function coproc repeat foreach end noglob nocorrect hash enable type autoload zmodload emulate disown jobs fg bg wait exit return break continue shift read mapfile printenv sh bash zsh fish dash ksh csh tcsh eval exec source . env xargs nohup time timeout nice ionice setsid watch parallel command builtin trap alias unalias export set unset shopt function coproc script expect awk gawk mawk busybox perl ruby php lua osascript pwsh powershell cmd find fd entr direnv nix-shell chroot unshare strace gdb".split(" "));
const isSent = /(?:^|[^a-z])(?:push|publish|unpublish|deploy|release|ship|upload|submit|login|logout|adduser|whoami|token|pay|payments?|charge|transfer|buy|checkout-session|send|mail|post|tweet|sync-up|secrets?|credentials?|auth|exec|dlx|x)(?:$|[^a-z])/i;
/** What these do is said by their first word, or by the two where the first is one of `RUNS`. */
const VERBS = new Set("git npm pnpm yarn bun deno cargo go uv poetry pip pip3 pipenv rustup gradle gradlew mvn dotnet swift composer bundle mix flutter dart turbo nx just task hatch rye pdm conda brew apt apt-get dnf pacman".split(" ")), RUNS = new Set(["run", "run-script", "tool", "compose", "workspace"]);
/** They run a file that is named to them. */
const FILES = new Set(["node", "bun", "deno", "python", "python3", "tsx", "ts-node"]);
/** Of git what changes how it works from then on, or runs what it is told. */
const GIT_ASKED = new Set("config remote credential filter-branch bisect difftool mergetool daemon send-email svn p4 http-push send-pack submodule hook maintenance".split(" "));
const GIT_HIDES = /^(?:-x|-c|-i|--exec(?:=|$)|--interactive|--upload-pack|--receive-pack|--config|--ext-diff|--textconv|--open-files-in-pager|-O|--output|--template|--gpg-sign|-S|--force|-f$|--mirror)/;

/** A word as its program gets it. `open`: with something that a shell works out first: what, nobody knows here (`any`), or names of files that begin with `text` (`names`), or what a command says that is judged by itself (`said`). */
interface Word { text: string; open?: "any" | "said" | "names" }
interface Part { words: Word[]; /** What stands before it. */ after: string; /** The files it writes what it says into. */ writes: Word[]; /** It is given words to read. */ isFed?: true }
/** A name that means nothing to any shell or program: one letter, or small ones but for those of zsh. */
const NAME = /^([A-Za-z]|(?!(?:path|fpath|cdpath|manpath|mailpath|module_path|prompt|status|pipestatus|argv|options|commands|aliases|functions|signals|psvar|watch|histchars)=)[a-z][a-z0-9_]+)=/;
/** So many times a loop is gone through at the most. */
const MOST_TIMES = 40;
/**
 * The commands that are joined in this one, also those inside `$( )`, each with its words. Null for all in which something goes on
 * by itself, or stands that is not read here, as loops and what a shell works out in other ways.
 */
export function partsOf(command: string, known = new Map<string, Word>()): Part[] | null {
  const text = command.replaceAll("\\\n", " ").trim(), parts: Part[] = [], inner: Part[] = [], later: { end: string; isPlain: boolean }[] = [];
  let part: Part = { words: [], after: "", writes: [] }, at = 0;
  /** The words inside `$( )` from here on, judged by themselves. False where they cannot be read. */
  const within = (): boolean => {
    let depth = 1, end = at;
    for (let quote = ""; end < text.length && depth > 0; end += 1) {
      const sign = text[end]!;
      if (quote) { if (sign === quote) quote = ""; else if (sign === "\\" && quote === '"') end += 1; } else if (sign === "'" || sign === '"') quote = sign; else if (sign === "\\") end += 1; else if (sign === "(") depth += 1; else if (sign === ")") depth -= 1;
    }
    // the message of a commit, as agents write one of several lines: its words are taken as they are
    const told = /^cat <<'([A-Za-z_]+)'\n([^]*?)\n\1[ \t]*\n?[ \t]*\)/.exec(text.slice(at));
    if (told) { at += told[0].length; return true; }
    const all = depth === 0 ? partsOf(text.slice(at, end - 1), new Map(known)) : null;
    if (!all) return false;
    inner.push(...all);
    at = end;
    return true;
  };
  const word = (): Word | null => {
    const from = at;
    let said = "", open: Word["open"];
    const variable = (): boolean => {
      const [all, name = ""] = /^\$(?:([A-Za-z]|[a-z][a-z0-9_]+)(?!\w)|\{([A-Za-z]|[a-z][a-z0-9_]+)\})/.exec(text.slice(at))?.filter((one) => one !== undefined) ?? [], is = known.get(name);
      if (all) { at += all.length; if (is && !open) { said += is.text; open = is.open; } else open = "any"; return true; }
      const own = /^\$(?:HOME\b|\{HOME\}|[?#])/.exec(text.slice(at))?.[0];
      if (own) { at += own.length; if (!open) said += own.includes("HOME") ? homedir() : "0"; return true; }
      const other = /^\$(?:\w+|\{\w+\}|[$!])/.exec(text.slice(at))?.[0];
      if (!other) return false;
      at += other.length;
      open = "any";
      return true;
    };
    for (; at < text.length;) {
      const sign = text[at]!;
      if (sign === "'") { const end = text.indexOf("'", at + 1); if (end < 0) return null; if (!open) said += text.slice(at + 1, end); at = end + 1; continue; }
      if (sign === '"') {
        for (at += 1; text[at] !== '"';) {
          if (at >= text.length || text[at] === "`") return null;
          if (text[at] === "$") { if (text.startsWith("$(", at) && text[at + 2] !== "(") { at += 2; if (!within()) return null; open = open === "any" ? open : "said"; } else if (!variable()) { if (/[\w({[]/.test(text[at + 1] ?? "")) return null; if (!open) said += "$"; at += 1; } continue; }
          if (text[at] === "\\" && /["\\$`]/.test(text[at + 1] ?? "")) at += 1;
          if (!open) said += text[at]!;
          at += 1;
        }
        at += 1;
        continue;
      }
      if (sign === "$") { if (text.startsWith("$(", at) && text[at + 2] !== "(") { at += 2; if (!within()) return null; open = open === "any" ? open : "said"; continue; } if (!variable()) return null; continue; }
      if (sign === "\\") { const next = text[at + 1]; if (next === undefined) return null; if (!open) said += next; at += 2; continue; }
      if (sign === "*" || sign === "?") { if (text.slice(at).match(/^[^\s;|&]*/)![0].includes("..")) return null; open ??= "names"; at += 1; continue; }
      if (sign === "~" && at === from) { if (!/^~(?=[/\s;|&]|$)/.test(text.slice(at))) return null; said += homedir(); at += 1; continue; }
      if (sign === "=" && at === from) return null;
      if (!/[\p{L}\p{N}_./:=,@%+~^#-]/u.test(sign)) break;
      if (!open) said += sign;
      at += 1;
    }
    return at === from ? null : { text: said, ...open && { open } };
  };
  const ends = (next: string): boolean => {
    if (part.words.length === 0 && part.writes.length === 0) { if (next !== "\n" || part.after === "|") return false; return true; }
    parts.push(part);
    part = { words: [], after: next === "\n" ? ";" : next, writes: [] };
    return true;
  };
  for (; at < text.length;) {
    if (/[ \t]/.test(text[at]!)) { at += 1; continue; }
    if (text[at] === "#") { while (at < text.length && text[at] !== "\n") at += 1; continue; }
    if (text[at] === "\n") {
      if (!ends("\n")) return null;
      at += 1;
      for (const { end, isPlain } of later.splice(0)) {
        const rest = text.slice(at), over = rest.startsWith(`${end}\n`) || rest === end ? 0 : rest.search(new RegExp(`\\n${end}(?:\\n|$)`));
        if (over < 0) return null;
        const told = rest.slice(0, over);
        if (!isPlain && /[$`\\]/.test(told)) return null;
        at += over === 0 ? end.length : over + 1 + end.length;
      }
      continue;
    }
    const loop = part.words.length === 0 && part.writes.length === 0 && part.after !== "|" ? /^for[ \t]+([a-z][a-z0-9_]*|[A-Za-z])[ \t]+in[ \t]+([^;\n]+?)[ \t]*[;\n]\s*do\s+([^]*?)\s*[;\n]\s*done(?=[ \t]*(?:[;\n|]|&&|$))/.exec(text.slice(at)) : null;
    if (loop) {
      const [whole = "", name = "", list = "", body = ""] = loop, values = partsOf(`echo ${list}`, new Map(known))?.[0]?.words.slice(1);
      if (!values || values.length > MOST_TIMES || values.some(({ open }) => open) || /(?:^|[;\n])\s*(?:for|while|until|case|cd|done)\b/.test(body)) return null;
      for (const value of values) { const all = partsOf(body, new Map([...known, [name, value]])); if (!all) return null; parts.push(...all.map((one, i) => i === 0 && one.after === "" ? { ...one, after: ";" } : one)); }
      at += whole.length;
      // what is said by all of it goes on to the next one
      const next = /^[ \t]*(\||;|\n|&&)?/.exec(text.slice(at))!;
      at += next[0].length;
      part = { words: [], after: next[1] === "\n" ? ";" : next[1] ?? "", writes: [] };
      continue;
    }
    const between = /^(?:&&|\|\||\||;)/.exec(text.slice(at))?.[0];
    if (between) { if (/^(?:\|&|;;)/.test(text.slice(at)) || !ends(between)) return null; at += between.length; continue; }
    const lost = /^(?:2>&1|1>&2|>&2|(?:&|[12])?>>?[ \t]*\/dev\/null|<[ \t]*\/dev\/null)(?=[ \t\n|;&)]|$)/.exec(text.slice(at))?.[0];
    if (lost) { at += lost.length; continue; }
    const [fed, quote, end] = /^<<(['"]?)([A-Za-z_]+)\1(?=[ \t\n|;&]|$)/.exec(text.slice(at)) ?? [];
    if (fed) { later.push({ end: end!, isPlain: quote !== "" }); part.isFed = true; at += fed.length; continue; }
    const into = /^(?:&|[12])?>>?[ \t]*(?![>&(])/.exec(text.slice(at))?.[0], from = into ? undefined : /^<[ \t]*(?![<(>&])/.exec(text.slice(at))?.[0];
    at += (into ?? from ?? "").length;
    const start = at, one = word();
    if (!one) return null;
    if (into) { part.writes.push(one); continue; }
    if (from) { part.isFed = true; part.words.push(one); continue; }
    const letter = part.words.length === 0 ? NAME.exec(text.slice(start)) : null;
    if (letter) {
      // one that stands by itself is known from then on
      if (!/^[ \t]*(?:[;\n]|&&|$)/.test(text.slice(at)) || part.after === "||" || part.after === "|") return null;
      known.set(letter[1]!, { ...one, text: one.text.slice(letter[0].length) });
      at += /^[ \t]*(?:;|\n|&&)?/.exec(text.slice(at))![0].length;
      continue;
    }
    part.words.push(one);
  }
  if (later.length > 0 || (part.words.length === 0 && (part.after !== "" && !/[;\n]\s*$/.test(text) && parts.length > 0 && part.after !== ";"))) return null;
  if (part.words.length > 0 || part.writes.length > 0) parts.push(part);
  return parts.length === 0 || parts.length > 400 || parts.some(({ words }) => words.length === 0 || (words[0]!.open !== undefined)) ? null : [...inner.map((one) => ({ ...one, after: "$" })), ...parts];
}

const isThere = (path: string): boolean => { try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch (error) { return !["ENAMETOOLONG", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code!); } };
const isIn = (place: string, folder: string): boolean => place === folder || place.startsWith(folder.endsWith(sep) ? folder : folder + sep);
/** Whether nothing that a word names lies outside of the folder. Of one that is not there yet the folder is asked that it is to be in. */
function staysIn({ text, open }: Word, folder: string): boolean {
  if (open === "any" || open === "said") return false;
  return [text, text.slice(text.indexOf("=") + 1), text.replace(/^-{1,2}[A-Za-z]/, "")].every((one) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(one)) return false;
    // a word without a slash may be the name of a link as well, and a link that leads nowhere yet is not one that is not there
    for (let place = resolve(folder, open ? `${one}.` : one, open ? ".." : "."); ; place = resolve(place, "..")) { const real = placeOf(place); if (real !== null) return isIn(real, folder) && !(open && hasWayOut(real, folder)); if (place === "/" || isThere(place)) return false; }
  });
}
const hasWayOut = (place: string, folder: string): boolean => { try { return readdirSync(place, { withFileTypes: true }).some((entry) => entry.isSymbolicLink() && !isIn(placeOf(resolve(place, entry.name)) ?? "/", folder)); } catch { return true; } };
/** So wide a right nobody gives: these, and what is above them. */
const isTooWide = (folder: string): boolean => isIn(placeOf(homedir()) ?? homedir(), folder) || ["/tmp", "/private/tmp", "/etc", "/usr", "/var", "/opt"].includes(folder);
/** What a person thinks of as one folder of work: that of its repository, where it is in one. */
function whole(folder: string): string {
  for (let at = folder; !isTooWide(at); at = resolve(at, "..")) if (existsSync(resolve(at, ".git"))) return at;
  return folder;
}
/** What agents, git and shells go by: with it one would be told otherwise what to do. */
const GUIDES = /(?:^|\/)(?:\.[^/]+|(?:AGENTS|CLAUDE|ABOUT|GEMINI)\.md)(?:\/|$)/i;
const isGuide = (path: string): boolean => GUIDES.test(path.replace(/(?:^|\/)\.{1,2}(?=\/|$)/g, "").replace(/^\/+/, "")) && !/(?:^|\/)\.(?:gitignore|gitattributes|editorconfig|prettierrc|nvmrc)$/.test(path);

/** They tell what is in files and change nothing, whatever stands behind them but for `NOT`. */
const LOOKS = new Set("cat nl head tail wc cut sort uniq tr grep egrep fgrep rg sed awk find fd ls stat du tree file diff cmp jq column comm paste rev tac basename dirname realpath readlink echo printf pwd date true false test [ which seq sleep strings md5sum sha256sum shasum".split(" "));
const NOT: Readonly<Record<string, RegExp>> = {
  sort: /^(?:-[^-]*[oT]|--(?:output|compress|temp))/, rg: /^(?:--(?:pre|hostname-bin|search-zip|hidden|no-ignore|unrestricted)|-[^-]*[uz.])/, find: /^-(?:exec|ok|delete|fprint|fls)/, fd: /^(?:-[^-]*[xXHIu]|--(?:exec|hidden|no-ignore|unrestricted))/,
  tree: /^(?:-[^-]*o|--output)/, file: /^(?:-[^-]*[CmzZ]|--(?:compile|magic|uncompress))/, jq: /\benv\b|\$ENV|\binput_filename\b|^(?:-[^-]*L|--(?:rawfile|slurpfile|from-file))/, date: /^(?:-s|--set)/, awk: /system|getline|\||>|ENVIRON|^-[fivEl]|^--|@/, printf: /^-v/, stat: /^$/, diff: /^--(?:to-file|from-file)/,
};
/** A script of `sed` that prints, leaves out or puts one word for another: others can run a command, or write a file. */
const SED = /^(?:(?:(?:\d+|\$|\/(?:[^/\\\n]|\\.)*\/)(?:,(?:\d+|\$|\+\d+|\/(?:[^/\\\n]|\\.)*\/))?)?!?[pdq]|(?:(?:\d+|\$)(?:,(?:\d+|\$))?)?s([/|#,])(?:(?!\1)[^\\\n]|\\[^\n])*\1(?:(?!\1)[^\\\n]|\\[^\n])*\1[gip\d]*)(?:[;\n] *(?:(?:\d+|\$)(?:,(?:\d+|\$|\+\d+))?)?!?[pdq])*;?$/;
const isSed = (args: readonly Word[]): boolean => { const said = args.filter(({ text }) => !/^-(?:n|E|r|i|s|nE|En|i\.bak)$/.test(text)), scripts = said.flatMap(({ text }, i) => text === "-e" ? [] : said[i - 1]?.text === "-e" || (i === 0 && !said.some(({ text }) => text === "-e")) ? [text] : []); return scripts.length > 0 && scripts.every((script) => SED.test(script)) && !said.some(({ text }) => text.startsWith("-") && text !== "-e"); };
/** Of the system what no program but its own is to read. */
const SHADOW = /^\/(?:private\/)?etc\/(?:g?shadow|gpasswd|security|sudoers|ssh|ssl\/private|NetworkManager|wpa_supplicant|krb5\.keytab|master\.passwd)|^\/(?:private\/)?(?:root|var\/(?:root|lib|db))(?:\/|$)/;
/** So many names are looked through at the most for one of keys, below a folder that is to be read whole. */
const MOST_NAMES = 5_000;
function hasKeys(folder: string, isClosed: (path: string) => boolean): boolean {
  let left = MOST_NAMES;
  const has = (at: string): boolean => readdirSync(at, { withFileTypes: true }).some((entry) => { const path = resolve(at, entry.name); return (left -= 1) < 0 || isClosed(path) || (entry.isDirectory() && has(path)); });
  try { return has(folder); } catch (error) { return (error as NodeJS.ErrnoException).code !== "ENOTDIR"; }
}
/** Whether a command does no more than tell what is in files, none of which is of keys. */
function isLook(name: string, args: readonly Word[], folder: string, isClosed: (path: string) => boolean): boolean {
  if (!LOOKS.has(name) || args.some(({ text, open }) => open === "any" || (open === "said" && name !== "echo" && name !== "printf") || NOT[name]?.test(text))) return false;
  if (name === "echo" || name === "printf") return true;
  if (name === "sed" && (!isSed(args) || args.some(({ text }) => /^-[^-]*i/.test(text)))) return false;
  if (name === "uniq" && args.filter(({ text }) => !text.startsWith("-")).length > 1) return false;
  const isDeep = /^[ef]?grep$/.test(name) && args.some(({ text }) => /^(?:-[^-]*[rR]|--(?:dereference-)?recursive|--directories)/.test(text)) && !args.some(({ text }) => /^--include=\*\.(?!(?:key|pem|env|p12|pfx|kdbx|asc|gpg)$)[a-z0-9]+$/i.test(text));
  return args.every(({ text, open }) => {
    const path = resolve(folder, text), at = open ? resolve(`${path}.`, "..") : path, place = placeOf(at);
    if (isClosed(path) || SHADOW.test(path) || (place !== null && SHADOW.test(place))) return false;
    if (place === null) return open === "names" || !isThere(at);
    if (open) try { return !readdirSync(place).some((entry) => isClosed(resolve(place, entry)) && (!entry.startsWith(".") || /(?:^|\/)\.[^/]*$/.test(text))) && !hasWayOut(place, "/"); } catch { return false; }
    return opens(place, []) !== null && !isClosed(place) && !(isDeep && !text.startsWith("-") && hasKeys(place, isClosed));
  });
}
/** They make, move and change files, and nothing else. */
const CHANGES = new Set("mkdir touch cp mv tee rm rmdir unlink sed".split(" "));

/** What one command does, in the words of `Such`; null where it is asked about each time. */
function doesOf([first, ...rest]: readonly Word[], folder: string, isFed: boolean): string | null {
  const program = first!.text, args = rest.map(({ text }) => text), name = program.split("/").at(-1)!;
  if (!/^(?:\.\/)?[\p{L}\p{N}_][\p{L}\p{N}_./+-]*$/u.test(program) || (program.includes("/") && !staysIn(first!, folder))) return null;
  if (ASKED.has(name) || HIDES.has(name)) return null;
  // what agents and git go by is changed with a question, by whatever option it is named
  if (!(name === "git" && ["add", "commit"].includes(args[0] ?? "")) && args.some((arg) => [arg, arg.slice(arg.indexOf("=") + 1), arg.replace(/^-{1,2}[A-Za-z]/, "")].some((one) => !/^-|\s/.test(one) && isGuide(isAbsolute(one) ? one.slice(whole(folder).length) : one)))) return null;
  if (name === "chmod") return args.every((arg) => arg.startsWith("-") ? arg === "-v" : !/^(?:[ugoa]*[+=-]|\d)/.test(arg) || /^(?:[ugoa]*[+-][rx]+|u\+[rwx]+|0?[67][0-5][0-5])$/.test(arg)) ? name : null;
  // what is said to somebody, as the message of a commit, may be worked out: it names no place
  if (!rest.every((word, i) => staysIn(word, folder) || (/^-(?:a?m|-message)$/.test(args[i - 1] ?? "") && word.open !== "any"))) return null;
  if (name === "tar" || name === "zip") return args.some((arg) => /^(?:--(?:to-command|use-compress-program|checkpoint-action|rsh-command|info-script|new-volume-script|unzip-command)|-[^-]*[IFTP])/.test(arg)) ? null : name;
  if (name === "make" || name === "gmake") return isFed || args.some((arg) => arg.includes("=") || arg.startsWith("-") && !/^-j\d*$/.test(arg) || isSent.test(arg)) ? null : [name, ...args.filter((arg) => !arg.startsWith("-")).toSorted()].join(" ");
  // `-m` of Python names a module, which is a program like any other
  if (/^python3?$/.test(name) && args[0] === "-m" && args[1] === "pip") return doesOf([{ text: "pip" }, ...rest.slice(2)], folder, isFed);
  if (/^python3?$/.test(name) && args[0] === "-m") return args[1] && /^[\w.]+$/.test(args[1]) && !isSent.test(args[1]) && !["http.server", "code", "pdb"].includes(args[1]) ? `${name} -m ${args[1]}` : null;
  if (/^(?:npx|bunx|pnpx|uvx)$/.test(name)) return args[0] && !args[0].startsWith("-") && !isSent.test(args[0]) ? `${name} ${args[0]}` : null;
  const [verb = "", what = ""] = args;
  // a program that reads what it is to do is one that hides another
  if (FILES.has(name) && (isFed || !verb || verb.startsWith("-")) && !/^--(?:test|check|version)$/.test(verb)) return null;
  if (!VERBS.has(name) && !FILES.has(name)) {
    // a word that is no file may be what it is to do
    const does = /^[^-./][^/.]*$/.test(verb) && !existsSync(resolve(folder, verb)) ? verb : "";
    return isSent.test(name) || isSent.test(does.replace(/([a-z])([A-Z])/g, "$1-$2")) ? null : does ? `${program} ${does}` : program;
  }
  // an option before the verb may be a setting that runs something
  if (!verb || (verb.startsWith("-") && !/^--(?:test|check|version)$/.test(verb)) || isSent.test(verb)) return null;
  if (args.some((arg) => /^(?:-[a-zA-Z]*g[a-zA-Z]*|--(?:global|user|system|location|prefix|root|target|break-system-packages)(?:=.*)?)$/.test(arg)) && FETCHES.has(verb)) return null;
  if (name === "git") return !GIT_OWN.has(verb) || GIT_ASKED.has(verb) || args.some((arg) => GIT_HIDES.test(arg)) || (verb === "reset" && args.includes("--hard")) || (verb === "clean") ? null : `git ${verb}`;
  // a file that is run is the thing itself: another one of the folder is no other
  if (FILES.has(name) && /[./]/.test(verb)) return name;
  // what is fetched is the thing itself: another one is another thing
  if (FETCHES.has(verb)) return [name, verb, ...args.slice(1).filter((arg) => !arg.startsWith("-")).toSorted()].join(" ");
  if (!RUNS.has(verb)) return `${name} ${verb}`;
  return !what || what.startsWith("-") || isSent.test(what) ? null : `${name} ${verb} ${what}`;
}
/** What git does itself: any other word is a program of that name. */
const GIT_OWN = new Set("add am apply archive branch bundle checkout cherry-pick clone commit fetch format-patch gc init merge mv notes pull range-diff rebase reflog repack reset restore revert rm sparse-checkout stash switch tag worktree write-tree update-index prune fsck count-objects status log diff show grep ls-files rev-parse blame shortlog describe merge-base cat-file ls-tree rev-list name-rev merge-tree commit-tree merge-file check-ignore diff-tree".split(" "));
/** They bring programs of others here. */
const FETCHES = new Set("install i add ci get sync tap download clone".split(" "));
const GIT_LOOKS = new Set("status log diff show grep ls-files rev-parse blame shortlog describe merge-base cat-file ls-tree rev-list name-rev".split(" "));

/** What is to be allowed for all of this command to go by itself; null where a part of it is asked about each time, or nobody can read here what it does. `home`: where it begins. */
export function suchOf(tool: string, input: Record<string, unknown>, home: string, closed: readonly string[]): Such[] | null {
  const isClosed = shut(closed), all: Such[] = [], text = typeof input["command"] === "string" ? input["command"] : "", path = typeof input["file_path"] === "string" ? input["file_path"] : "";
  /** `from`: where the command is run, all of which is one folder with what is below it. */
  const writes = (at: string, from?: string): boolean => {
    const folder = placeOf(resolve(at, ".."));
    // the card says this path: with a link on the way it would be another one
    if (folder === null || resolve(at) !== at || resolve(folder, at.split("/").at(-1)!) !== at || (isThere(at) && placeOf(at) !== at) || isTooWide(folder) || isClosed(at)) return false;
    const own = from !== undefined && whole(from), its = own && !isTooWide(own) && isIn(folder, own) ? own : whole(folder);
    if (isGuide(at.slice(its.length)) || /(?:^|\/)\.git(?:\/|$)/.test(its)) return false;
    all.push({ of: "files", folder: its });
    return true;
  };
  if (tool === "Write" || tool === "Edit") return isAbsolute(path) && writes(path) ? all : null;
  if (tool !== "Bash" || isClosed(text) || input["run_in_background"] === true || input["dangerouslyDisableSandbox"] === true) return null;
  const parts = partsOf(text);
  let folder = placeOf(home);
  for (const [i, { words: said, after, writes: into, isFed = false }] of (parts ?? []).entries()) {
    let words: readonly Word[] = said;
    // these run the command behind them as it stands
    for (let its; (its = /^(?:timeout(?: -k \S+| --kill-after=\S+)? \d+[smh]?|time|nice(?: -n \d+)?) (?=\S)/.exec(`${words.map(({ text, open }) => open || /\s|^$/.test(text) ? "?" : text).join(" ")} `)?.[0]);) words = words.slice(its.trim().split(" ").length);
    if (words.length === 0) return null;
    if (words[0]!.text === "set" && words.length > 1 && words.slice(1).every(({ text, open }) => !open && /^(?:[-+][eux]+|-[eux]*o|pipefail)$/.test(text))) continue;
    const name = words[0]!.text.split("/").at(-1)!, args = words.slice(1);
    if (folder === null) return null;
    if (name === "cd" && words[0]!.text === "cd") {
      // into one that is there: what comes behind it is there too
      if (["|", "||", "$"].includes(after) || ["|", "||"].includes(parts![i + 1]?.after ?? "") || into.length > 0 || args.length !== 1 || args[0]!.open) return null;
      folder = placeOf(resolve(folder, args[0]!.text));
      if (folder === null || !statSync(folder).isDirectory()) return null;
      continue;
    }
    const here = folder;
    if (!into.every((one) => !one.open && writes(resolve(here, one.text), here))) return null;
    if (isLook(name, args, here, isClosed) || (name === "tee" && after === "|" && args.length === 0)) { all.push({ of: "looks", folder: "/" }); continue; }
    let its: readonly Word[] = words, at = here;
    if (name === "git" && words[1]?.text === "-C" && words[2] && !words[2].open) { const there = placeOf(resolve(here, words[2].text)); if (there === null) return null; [its, at] = [[words[0]!, ...words.slice(3)], there]; }
    if (name === "git" && GIT_LOOKS.has(its[1]?.text ?? "") && its.slice(1).every(({ open, text }) => open !== "any" && !GIT_HIDES.test(text) && !isClosed(resolve(at, text)))) { all.push({ of: "looks", folder: "/" }); continue; }
    // one that only looks, but not so that it can be read here, is no other thing either
    if ((LOOKS.has(name) && !CHANGES.has(name)) || (name === "git" && GIT_LOOKS.has(its[1]?.text ?? ""))) return null;
    if (isTooWide(at)) return null;
    const root = whole(at);
    if (CHANGES.has(name)) {
      if (name === "sed" ? !isSed(args) : args.some(({ text }) => /^(?:-[^-]*[mtTZ]|--(?:mode|target|context|preserve|backup|suffix|attributes))/.test(text)) || (name.startsWith("rm") && args.some(({ open }) => open))) return null;
      if (name.startsWith("rm") && args.some(({ text }) => /^-[^-]*[rRf]|^--(?:recursive|force)/.test(text))) return null;
      const places = args.filter(({ text }, i) => !text.startsWith("-") && !(name === "sed" && SED.test(text) && i < 3));
      if (places.length === 0 || !places.every((one) => { const to = resolve(at, one.text); return !one.text.includes("=") && staysIn({ ...one, text: to }, root) && to !== root && !isGuide(to.slice(root.length)) && !isClosed(to); })) return null;
      all.push({ of: "files", folder: root });
      continue;
    }
    // each place is one of the whole folder, by where it is run
    const does = its.every((word) => !word.text.includes("..") || staysIn(word, at)) ? doesOf(its, at, isFed || after === "|" && FILES.has(name)) : null;
    if (does === null) return null;
    all.push({ of: "command", folder: root, does });
  }
  return parts && all.length > 0 ? all.filter((one, i) => all.findIndex((other) => same(one, other)) === i) : null;
}
export const same = (one: Such, other: Such): boolean => one.of === other.of && one.folder === other.folder && one.does === other.does;
/** Whether all of it was allowed, in its folder or one above. */
export const isAllowed = (wanted: readonly Such[] | null, allowed: readonly Such[]): boolean => wanted !== null && wanted.length > 0 && wanted.every((one) => allowed.some((other) => one.of === other.of && isIn(one.folder, other.folder) && one.does === other.does));

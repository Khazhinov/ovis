import { existsSync, lstatSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve, sep } from "node:path";
import type { Such } from "../protocol/v1.ts";
import { isKeyName, isOfSystem, opens, placeOf, shut } from "./allows.ts";

/**
 * What a person allows a Collie for the rest of a conversation, on the card of one question: "such things". `files`: to write and
 * change files in this folder and below it. `command`: `does` says which program and what it is to do, as `git commit` or `bun run
 * build`, whatever else is said to it, with all that it names in this folder or below it. Only what is known here is told: each other
 * shape of a command, option or way of naming a file is asked about each time.
 */
export type { Such };

const words = (text: string): Set<string> => new Set(text.split(/\s+/));
/** A script or a task that is called so sends, publishes, signs in or pays: it is asked about each time, as a yes to one says nothing of the next. */
const SENT = /(?:^|[^a-z])(?:push|publish|unpublish|deploy|release|ship|upload|submit|login|logout|adduser|whoami|token|pay|payments?|charge|transfer|buy|send|mail|post|tweet|sync|copy|secrets?|credentials?|auth|exec|dlx|x|remote|connect|tunnel|destroy|delete|remove|drop|reset|purge|wipe|prune|migrate|seed|clean|clobber|uninstall)(?:$|[^a-z])/i;
/** These are so also as a part of a longer word. */
const STEMS = /publish|deploy|upload|sendmail|uninstall|destroy|logout/i;
const isSent = (text: string): boolean => STEMS.test(text) || SENT.test(text.replace(/([a-z])([A-Z])/g, "$1-$2"));

/** A word as its program gets it. */
interface Word { text: string }
interface Part { words: Word[]; /** What stands before it, and where in the command that is. */ after: "" | "&&" | ";"; from: number }
const MOST_LETTERS = 8_000, MOST_PARTS = 20;
/** What stands between two commands, or a word, some of it in quotes. Nothing else is read: no sign with which a shell works something out, joins otherwise, or writes. */
const PIECE = /[ \t]*(?:(&&|;)|((?:'[^'\0]*'|"(?:[^"$`\\!\0]|\\["\\$`])*"|[\p{L}\p{N}_./:=,@%+-])+)(?=[ \t;&]|$))[ \t]*/uy;

/** The plain commands in this one, joined by `&&` or `;` alone, each with its words. Null for each other shape. */
export function partsOf(command: string): Part[] | null {
  // no other blank is one to a shell
  const text = command.replace(/^[ \t]+|(?<![ \t])[ \t]+$/g, ""), parts: Part[] = [];
  if (text.length > MOST_LETTERS) return null;
  let part: Part = { words: [], after: "", from: 0 };
  PIECE.lastIndex = 0;
  for (let at = 0; at < text.length; at = PIECE.lastIndex) {
    const [, next, word] = PIECE.exec(text) ?? [];
    if (word !== undefined) { if (word.startsWith("=")) return null;
      // quotes keep it from the shell, but some of its own words, and many a program, work out what they are given
      if (/\$[({[]|`/.test(word)) return null; part.words.push({ text: word.replace(/'([^']*)'|"((?:[^"\\]|\\.)*)"/gu, (_, plain?: string, quoted = "") => plain ?? (quoted as string).replace(/\\(.)/gu, "$1")) }); continue; }
    if (next === undefined || part.words.length === 0) return null;
    parts.push(part);
    part = { words: [], after: next as "&&" | ";", from: text.indexOf(next, at) };
  }
  if (part.words.length > 0) parts.push(part); else if (part.after !== ";") return null;
  return parts.length === 0 || parts.length > MOST_PARTS || parts.reduce((sum, { words }) => sum + words.length, 0) > MOST_WORDS ? null : parts;
}

/** Each may be a file that is to be looked at. */
const MOST_WORDS = 200;

const isThere = (path: string): boolean => { try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch (error) { return !["ENAMETOOLONG", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code!); } };
/** What cannot be looked at counts for one. */
const isLink = (path: string): boolean => { try { return lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true; } catch { return true; } };
const isFolder = (path: string): boolean => { try { return statSync(path).isDirectory(); } catch { return false; } };
const isIn = (place: string, folder: string): boolean => place === folder || place.startsWith(folder.endsWith(sep) ? folder : folder + sep);
/** A way up behind a name goes from where that leads to, which may be a link. */
const goesBack = (path: string): boolean => { const names = path.split("/").filter((name) => name !== "" && name !== "."); return names.slice(names.findIndex((name) => name !== "..")).includes("..") && names.some((name) => name !== ".."); };
/** The one place that a word names; null where that cannot be told, or where a link stands on the way or at its end: it may lead elsewhere by the time the command goes there. Only one right below `/` is the system's own, as /tmp of a Mac. What is not there yet is in the folder that it is to be in. */
function placeIn(text: string, folder: string): string | null {
  if (text.length > 1_000 || goesBack(text) || text.includes("\0")) return null;
  const wanted = resolve(folder, text), top = `/${wanted.split("/")[1]!}`, straight = resolve(placeOf(top) ?? top, `./${wanted.slice(top.length)}`);
  for (let place = wanted, rest = "."; ; rest = `./${place.split("/").at(-1)!}/${rest}`, place = resolve(place, "..")) {
    const real = placeOf(place);
    if (real !== null) return resolve(real, rest) === straight ? straight : null;
    // a link that leads nowhere yet is not one that is not there
    if (place === "/" || isThere(place)) return null;
  }
}
/** Words in one line, so that no two lists of them read alike. */
const line = (all: readonly string[]): string => all.map((one) => /^[^\s"\\]+$/.test(one) ? one : JSON.stringify(one)).join(" ");
/** What a word may name: itself, what stands behind a letter with a dash, or an `@`, and each piece of it. */
const readings = ({ text }: Word): string[] => [...new Set([text, ...text.split(/[=,:]/), text.slice(text.indexOf("=") + 1)].flatMap((one) => [one, one.replace(/^-{1,2}[A-Za-z]/, ""), one.replace(/^@/, "")]))];
/** Whether nothing that a word names lies outside of the folder, or is on another PC. */
const staysIn = (word: Word, folder: string, root = folder): boolean => readings(word).every((one) => { const place = placeIn(one, folder); return !/^[a-z][a-z0-9+.-]*:\/\//i.test(one) && place !== null && isIn(place, root); });
/** So wide a right nobody gives: these, and what is above them. */
const isTooWide = (folder: string): boolean => isIn(placeOf(homedir()) ?? homedir(), folder) || ["/tmp", "/private/tmp", "/etc", "/usr", "/var", "/opt"].includes(folder);
/** What a person thinks of as one folder of work: that of its repository, where it is in one. */
function whole(folder: string): string {
  for (let at = folder; !isTooWide(at); at = resolve(at, "..")) if (existsSync(resolve(at, ".git"))) return at;
  return folder;
}
/** What agents, git and shells go by: with it one would be told otherwise what to do. */
const GUIDES = /(?:^|\/)(?:\.[^/]+|(?:AGENTS|CLAUDE|ABOUT|GEMINI)\.md)(?:\/|$)/i;
const isGuide = (path: string): boolean => GUIDES.test(path.replace(/(?:^|\/)\.{1,2}(?=\/|$)/g, "").replace(/^\/+/, "")) && !/(?:^|\/)\.(?:gitignore|editorconfig)$/.test(path);
/** What says which program a later command runs, or brings: to change it is asked about each time, by a command and by its own tool. */
const isRunBy = (path: string): boolean => /(?:^|\/)(?:node_modules(?:\/|$)|(?:package|deno|turbo|nx|project|composer|biome|bunfig|lerna|rush)\.(?:jsonc?|toml)|[^/]*[.-]lock(?:b|\.\w+)?|npm-shrinkwrap\.json|pnpm-(?:lock|workspace)\.yaml|[jt]sconfig[^/]*|[^/]*\.config\.[^/]+|(?:gnu)?makefile[^/]*|(?:just|task|rake|gem|docker|container|proc|jenkins|brew|vagrant|cake|earth)file[^/]*|(?:docker-)?compose[^/]*\.ya?ml|cmakelists\.txt|build\.rs|cargo\.toml|go\.(?:mod|sum|work)|pyproject\.toml|(?:conftest|setup|noxfile|tasks|fabfile|sitecustomize|usercustomize|__init__|__main__)\.py|(?:setup|tox|pytest|mypy)\.(?:cfg|ini)|(?:ruff|rustfmt|clippy)\.toml|requirements[^/]*\.txt|pom\.xml|(?:mvnw|gradlew)[^/]*|gradle(?:\/|$)|mix\.exs|package\.swift|pubspec\.yaml|[^/]*\.(?:sh|bash|zsh|fish|ps1|bat|cmd|mk|cmake|gradle|kts|sln|csproj|fsproj|props|targets|pth|gemspec|service))$/i.test(path) || /(?:^|\/)(?:node_modules|gradle)\//i.test(path);
/** So much of a place as is to be looked at: from the repository on, as that itself may lie anywhere. Where there is none all of it counts, or a folder of packages would be one of work. */
const from = (place: string, root: string): string => existsSync(resolve(root, ".git")) ? place.slice(root.length) : place;
/** Whether it says what agents, git or a later command do. */
const isSet = (place: string, root: string): boolean => isGuide(from(place, root)) || isRunBy(from(place, root));

/** They tell what is in the files that are named to them, or how those in a folder are called, and change nothing, by these options alone. None that goes through a folder and tells what it found in there. */
const LOOKS: Readonly<Record<string, RegExp>> = {
  cat: /^-[nbsAETetuv]+$/, nl: /^-(?:ba|w\d+)$/, head: /^-(?:[ncq]?\d*|c)$/, tail: /^-(?:[ncq]?\+?\d*)$/, wc: /^-[lwcmL]+$/, cut: /^-(?:[dfcs].*)$/, sort: /^-(?:[nrufhVbg]+|k[\d.,nrh]*|t.?)$/, uniq: /^-[cdiu]+$/,
  grep: /^(?:-[niEFGvlLcowhHsqxaPABCme]+\d*|--color=never|--)$/, rg: /^(?:-[niNlcwFSsvoHIxPABCmetT]+\d*|--(?:files|no-heading|line-number|type=\w+|color=never|count|sort=path)|--)$/, sed: /^-(?:[nEr]+|e)$/,
  ls: /^-[1aAlhtrSRdFinpG]+$/, stat: /^(?:-[cf].*|-L)$/, du: /^-(?:[hskcm]+|d\d+)$/, diff: /^(?:-[uqNwbBiy]+\d*|--(?:brief|color=never))$/, cmp: /^-[ls]$/, jq: /^-[rcsenjSM]+$/, md5sum: /^$/, sha256sum: /^$/, shasum: /^-a$/, strings: /^-n?\d*$/, file: /^-b$/,
  echo: /^/, basename: /^$/, dirname: /^$/, realpath: /^$/, readlink: /^-f$/, pwd: /^$/, date: /^-u$/, true: /^$/, false: /^$/, which: /^$/, seq: /^$/, sleep: /^$/,
};
/** So many words these need at the least, that a file is among them. */
const READS: Readonly<Record<string, number>> = { cat: 1, nl: 1, head: 1, tail: 1, wc: 1, cut: 1, sort: 1, uniq: 1, grep: 2, sed: 1, jq: 2, md5sum: 1, sha256sum: 1, shasum: 1, strings: 1, diff: 2, cmp: 2 };
/** Its older names. */
const nameOf = (name: string): string => name === "egrep" || name === "fgrep" ? "grep" : name;
/** A script of `sed` that prints, leaves out or puts one word for another: others can run a command, or write a file. */
const SED = /^(?:(?:(?:\d+|\$|\/(?:[^/\\\n]|\\.)*\/)(?:,(?:\d+|\$|\+\d+|\/(?:[^/\\\n]|\\.)*\/))?)?!?[pdq]|(?:(?:\d+|\$)(?:,(?:\d+|\$))?)?s([/|#,])(?:(?!\1)[^\\\n]|\\[^\n])*\1(?:(?!\1)[^\\\n]|\\[^\n])*\1[gip\d]*)(?:[;\n] *(?:(?:\d+|\$)(?:,(?:\d+|\$|\+\d+))?)?!?[pdq])*;?$/;
/** The scripts among its words, by where they stand; null where one of them is not read here. */
function scripts(args: readonly Word[]): Set<number> | null {
  const by = args.flatMap(({ text }, i) => text === "-e" ? [i + 1] : []), at = by.length > 0 ? by : [args.findIndex(({ text }) => !text.startsWith("-"))];
  return at.every((i) => args[i] !== undefined && SED.test(args[i].text)) ? new Set(at) : null;
}
/** What `find` tells names by, and which of that has a word behind it that names no file. */
const FINDS = /^(?:-(?:name|iname|path|ipath|type|maxdepth|mindepth|newer|size|mtime|mmin|empty|not|prune|print|o|or|a|and)|!)$/, ASKS_FOR = /^-(?:i?name|i?path|type|maxdepth|mindepth|size|mtime|mmin)$/;
type Closed = (path: string) => boolean;
/** Whether a file has a second name, which may be that of a key, or lie outside. */
const isShared = (place: string): boolean => { try { const is = statSync(place, { throwIfNoEntry: false }); return is !== undefined && is.isFile() && is.nlink > 1; } catch { return true; } };
/** Before anything else, of each word of a command, whatever that does with it: where it is a file or a folder, no link is on the way, no other name leads to it, and it is none of keys. */
const isPlain = (word: Word, folder: string, isClosed: Closed): boolean => readings(word).every((one) => {
  const path = resolve(folder, one);
  if (!isThere(path)) return true;
  const place = placeIn(one, folder);
  return place !== null && !isClosed(place) && !isShared(place) && (isFolder(place) || !isKeyName(place, true));
});
/** Whether what a word may name can be read: nothing of keys, by its name or by where that leads. */
const mayRead = ({ text }: Word, folder: string, isClosed: Closed): boolean => { const place = placeIn(text, folder); return !isClosed(resolve(folder, text)) && !isClosed(text) && place !== null && !isClosed(place) && !isOfSystem(place) && (!isThere(place) || opens(place, []) !== null); };
/** Whether a command does no more than tell what is in files, none of which is of keys. */
function isLook(program: string, args: readonly Word[], folder: string, isClosed: Closed): boolean {
  if (program === "echo") return true;
  if (program === "find") return args.every((word, i) => word.text.startsWith("-") || word.text === "!" ? FINDS.test(word.text) : ASKS_FOR.test(args[i - 1]?.text ?? "") || mayRead(word, folder, isClosed));
  const name = nameOf(program), options = Object.hasOwn(LOOKS, name) ? LOOKS[name] : undefined, isOption = ({ text }: Word): boolean => text.startsWith("-") && text !== "-";
  if (!options || !args.every((word) => !isOption(word) || options.test(word.text))) return false;
  const script = name === "sed" ? scripts(args) : null, names = args.filter((word, i) => !isOption(word) && !script?.has(i));
  if (name === "sed" && !script) return false;
  // the second file of these is written
  if ((name === "uniq" && names.length > 1) || (name === "date" && names.some(({ text }) => !text.startsWith("+")))) return false;
  if (name === "jq" && args.some(({ text }) => /\benv\b|\$ENV|\$__|\b(?:include|import|input_filename|get_search_list|debug|halt_error)\b/.test(text))) return false;
  // without a file these read what comes to them, and nobody knows here what that is
  if (names.some(({ text }) => text === "-") || names.length < (READS[name] ?? 0)) return false;
  if (!names.every((word) => mayRead(word, folder, isClosed))) return false;
  // a folder is named only to those that tell how things are called and how large they are
  if (!["ls", "stat", "du", "file", "basename", "dirname", "realpath", "readlink", "rg"].includes(name) && names.slice(name === "jq" ? 1 : 0).some(({ text }) => isFolder(resolve(folder, text)))) return false;
  // of what is in a file only those tell that are given its name: whoever searches a folder reaches files that nobody has named, and which of them has a word tells of a key as well
  if (name === "rg") return args.some(({ text }) => text === "--files") || (names.length > 1 && names.slice(1).every(({ text }) => isThere(resolve(folder, text)) && !isFolder(resolve(folder, text))));
  return true;
}
/** Whether a file at this place may be changed by a yes to change files in `root`, by a command and by its own tool alike. */
const mayChange = (place: string, root: string, isClosed: Closed): boolean => isIn(place, root) && place !== root && !isShared(place) && !isSet(place, root) && !isClosed(place) && (isFolder(place) || !isKeyName(place, true));
/** They make, move and change files, by these options alone. */
const CHANGES: Readonly<Record<string, RegExp>> = { mkdir: /^-[pv]+$/, touch: /^$/, cp: /^-[pvn]+$/, mv: /^-[nv]+$/, sed: /^(?:-[nEr]*i(?:\.bak)?|-[nEr]+|-e)$/ };

/** By the words of its table: `verb`, the options that change nothing of what it is, and behind `:` those with which it is another thing and is called so. A `verb` of `-` is none. */
type Table = Readonly<Record<string, string>>;
const SCRIPT = "--silent|--if-present", INSTALL = "--ignore-scripts|--frozen-lockfile|--immutable|--lockfile-only|--package-lock-only|--prefer-offline|--no-audit|--no-fund|--silent";
const NODE: Table = { test: `${SCRIPT}|--bail|--bail=\\d+|--coverage|--timeout=\\d+|--run|-t`, t: SCRIPT, run: SCRIPT, "run-script": SCRIPT, start: SCRIPT, install: INSTALL, i: INSTALL, ci: INSTALL, outdated: "--json", ls: "--depth=\\d+|--all", list: "--depth=\\d+|--all", why: "", ...Object.fromEntries(["build", "lint", "check", "format", "typecheck", "type-check", "dev"].map((script) => [script, SCRIPT])) };
const CARGO = "--release|--all|--workspace|--all-targets|--all-features|--no-default-features|--features(?:=[\\w,/-]+)?|--features|-p|--package|--lib|--bins|--tests|--locked|--offline|--no-run|--no-deps|-q|--quiet|-v";
/** What each program is known to do, and by which options. Any other word or option is asked about. */
const PROGRAMS: Readonly<Record<string, Table>> = {
  npm: NODE, pnpm: NODE, yarn: NODE, bun: NODE,
  cargo: { test: CARGO, build: CARGO, check: CARGO, clippy: CARGO, bench: CARGO, doc: CARGO, run: CARGO, tree: "--depth|--duplicates|-d", fmt: "--all:--check" },
  go: { test: "-v|-race|-short|-cover|-run|-run=\\S+|-count=\\d+|-timeout=\\w+", build: "-v|-race", vet: "", fmt: "" },
  deno: { test: "", check: "", lint: "", fmt: ":--check" },
  dotnet: { build: "-c|--no-restore", test: "-c|--no-build|--no-restore" }, swift: { build: "-c", test: "" }, flutter: { analyze: "", test: "" }, dart: { analyze: "", test: "" },
  tsc: { "-": "--pretty|--build|-b|--incremental|--listFiles|--outDir|--rootDir|--strict|--skipLibCheck:--noEmit" }, tsgo: { "-": "--pretty|--build|-b|--incremental:--noEmit" },
  eslint: { "-": "--max-warnings(?:=\\d+)?|--ext|--quiet|--cache:--fix" }, prettier: { "-": "--log-level:--check|-c|--write|-w|--list-different|-l" }, biome: { check: ":--write", lint: ":--write", format: ":--write" }, oxlint: { "-": "--quiet:--fix" }, oxfmt: { "-": ":--check" },
  vitest: { "-": "--run|--coverage|-t", run: "--coverage|-t" }, jest: { "-": "--runInBand|-i|--coverage|-t" }, vite: { build: "" },
  pytest: { "-": "-q|-qq|-x|-v|-vv|-s|-k|-m|--lf|--ff|--maxfail=\\d+|--tb=\\w+|--durations=\\d+" }, ruff: { check: ":--fix", format: ":--check" }, mypy: { "-": "--strict" }, pyright: { "-": "" }, black: { "-": "-q:--check" }, isort: { "-": "-q:--check|--check-only" },
  gofmt: { "-": "-s:-l|-w" }, rustfmt: { "-": ":--check" }, shellcheck: { "-": "-x" }, shfmt: { "-": "-i:-l|-w" },
};
/** Options by which a program says more or less, and does the same. */
const SHOWS = /^(?:-q|-qq|-v|-vv|-s|--quiet|--silent|--pretty|--listFiles|--json|--no-audit|--no-fund|--tb=\w+|--durations=\d+|--max-warnings=\d+)$/;
/** And those that surely have no value behind them. */
const ALONE = /^(?:-q|-qq|-v|-vv|-s|-x|-b|-w|-l|--(?:quiet|silent|pretty|json|check|write|fix|noEmit|build|cache|run|coverage|bail|release|list-different|strict))$/;
/** Of these each word is one more thing to do. */
const TASKS = words("make gmake gradle gradlew mvn turbo nx just task mix");
/** They run a file that is named to them: the yes is for that file. */
const FILES = words("node bun deno python python3 tsx ts-node");
/** What Python has, or people add to it, to test and to look over a program. */
const MODULES = words("pytest mypy ruff black isort pyright");

/** What git does in this repository alone, or with the remotes that are set up for it, and by which options. */
const GIT: Table = {
  add: "-A|--all|-u|-v|--", commit: "-m|-am|-a|--message|-q|--quiet|--amend|--no-edit|--allow-empty", branch: "-a|-r|-v|-vv|--all|--list|--show-current", switch: "-c|--create", checkout: "-b", restore: "--staged|--", stash: "-m|-u|--include-untracked", tag: "-l|--list|-a|-m",
  fetch: "", pull: "", merge: "--no-ff|--ff-only|--no-edit", "cherry-pick": "", revert: "--no-edit", rebase: "", mv: "", rm: "--",
  status: "-s|-sb|-b|-u|--short|--branch|--porcelain(?:=v[12])?|--untracked-files=\\w+", "ls-files": "-[mdocs]+|--others|--exclude-standard|--modified|--cached|--deleted", "rev-parse": "--short(?:=\\d+)?|--abbrev-ref|--show-toplevel|--verify|--is-inside-work-tree|--show-prefix|-q", "merge-base": "--is-ancestor", describe: "--tags|--always|--abbrev=\\d+", shortlog: "-[sne]+",
  log: "-\\d+|-n|-n\\d+|--(?:oneline|stat|shortstat|numstat|name-only|name-status|graph|all|decorate|no-decorate|merges|no-merges|reverse|first-parent|follow|(?:max-count|since|until|after|before|author|date|format|pretty)=[^]*)|--", "rev-list": "--count|--all|--max-count=\\d+", "ls-tree": "-r|--name-only", "check-ignore": "-[vq]+", worktree: "--porcelain",
  // without one of these they print what is in the files, also of times before, where a key may have been
  diff: "--stat|--shortstat|--numstat|--name-only|--name-status|--cached|--staged|--quiet|--", show: "--stat|--shortstat|--numstat|--name-only|--name-status|--oneline|--",
};
const GIT_LOOKS = words("status ls-files rev-parse merge-base describe shortlog log rev-list ls-tree check-ignore diff show");
/** Whether an option is one of this list. */
const isOf = (list: string, option: string): boolean => list !== "" && new RegExp(`^(?:${list})$`).test(option);

/** What git does, in the words of `Such`. `looks` where that is all. */
function gitDoes([, first, ...rest]: readonly Word[], folder: string, root: string, isClosed: Closed): string | null {
  const verb = first?.text ?? "", args = rest.map(({ text }) => text), options = args.filter((arg) => arg.startsWith("-")), has = (...all: string[]): boolean => all.some((one) => options.includes(one));
  // a link may lead to another repository
  if (isLink(resolve(root, ".git")) || !Object.hasOwn(GIT, verb) || !options.every((option) => isOf(GIT[verb]!, option))) return null;
  const isSaid = (i: number): boolean => ["commit", "tag", "stash"].includes(verb) && /^(?:-a?m|--message)$/.test(args[i - 1] ?? ""), named = rest.filter(({ text }, i) => !text.startsWith("-") && !isSaid(i));
  // a name with a colon is a file as it was in a commit, or on another PC
  if (named.some((word) => word.text.includes(":") || isClosed(word.text) || isClosed(resolve(folder, word.text)) || !staysIn(word, folder, root))) return null;
  // by its number it may be a file as well, which is printed whatever the options are
  if (verb === "show" && !named.every(({ text }) => /^HEAD(?:[~^]\d*)*$/.test(text))) return null;
  if (GIT_LOOKS.has(verb)) return (verb === "diff" || verb === "show") && !options.some((option) => /^--(?:\w*stat|name-only|name-status)$/.test(option)) ? null : "looks";
  const names = named.map(({ text }) => text), isPlace = names.some((name) => isThere(resolve(folder, name)) || name === ".");
  /** With each branch, commit or place it goes to, as another one is another thing. */
  const told = line(["git", verb, ...names]);
  switch (verb) {
    case "worktree": return names.length === 1 && names[0] === "list" ? "looks" : null;
    // where nothing is said, or it is said in an editor, that is another program
    case "commit": return has("-m", "-am", "--message", "--no-edit") && args.every((arg, i) => !/^(?:-a?m|--message)$/.test(arg) || args[i + 1] !== undefined) ? "git commit" : null;
    case "tag": return has("-a") !== has("-m") && !has("-l", "--list") ? null : line(["git", verb, ...options.filter((option) => option !== "-m").toSorted(), ...names]);
    case "branch": return line(["git", verb, ...options.toSorted(), ...names]);
    case "cherry-pick": case "rebase": return told;
    case "merge": return has("--no-edit", "--ff-only") ? told : null;
    case "revert": return has("--no-edit") ? told : null;
    // a branch: what is taken back of files is lost
    case "checkout": case "switch": return isPlace || names.length !== 1 ? null : told;
    case "restore": return has("--staged") ? "git restore --staged" : null;
    case "stash": return names.length <= 1 && ["push", "pop", "apply", "list"].includes(names[0] ?? "push") ? `git stash ${names[0] ?? "push"}` : null;
    // from just there, and just that
    case "fetch": case "pull": return names.length <= 2 && !isPlace && names.every((name) => /^[\w][\w./-]*$/.test(name)) ? told : null;
    case "mv": return names.length === 2 && !names.some((name) => !mayChange(resolve(folder, name), root, isClosed) || isFolder(resolve(folder, name))) ? "git mv" : null;
    // by its signs git itself finds more than one
    case "rm": return names.length === 1 && !/[*?[\]\\]/.test(names[0]!) && mayChange(resolve(folder, names[0]!), root, isClosed) && !isFolder(resolve(folder, names[0]!)) ? "git rm" : null;
    default: return `git ${verb}`;
  }
}

/** What one command does, in the words of `Such`; null where it is asked about each time. */
function doesOf([first, ...rest]: readonly Word[], folder: string, root: string, isClosed: Closed): string | null {
  const program = first?.text ?? "", args = rest.map(({ text }) => text);
  if (!rest.every((word) => staysIn(word, folder) && !isClosed(resolve(folder, word.text))) || args.some((arg) => (arg.includes(":") && !/^\w[\w:-]*$/.test(arg)) || /* what a program makes several names of may be `..` then */ /[{}()[\]]/.test(arg)) || rest.flatMap(readings).some((one) => !/\s/.test(one) && isGuide(from(resolve(folder, one), root)))) return null;
  const options = args.filter((arg) => arg.startsWith("-")), plain = args.filter((arg) => !arg.startsWith("-"));
  /** All that is said to it but files and folders there, and options of which nothing but its own words depends: with another one it is another thing. What stands behind an option may be its value, however it is called. */
  const says = (from: number): string[] => args.filter((arg, i) => i >= from && (arg.startsWith("-") ? !SHOWS.test(arg) : (args[i - 1]?.startsWith("-") === true && !ALONE.test(args[i - 1]!)) || (!isThere(resolve(folder, arg)) && arg !== "./...")));
  /** A file of the folder that is run: which one, by its whole place, as another folder may have one that is called so. */
  const file = (text: string): string | null => { const place = placeIn(text, folder); return /[./]/.test(text) && place !== null && isIn(place, root) && isThere(place) && !isFolder(place) && !isClosed(place) && !isGuide(from(place, root)) && !isSent(text) ? place : null; };
  if (program.includes("/")) { const own = file(program); return own === null || options.length > 0 || plain.some(isSent) ? null : line([own, ...args]); }
  if (program === "chmod") return args.length === 2 && /^[ugoa]*\+x$/.test(args[0]!) && !isFolder(resolve(folder, args[1]!)) ? `chmod ${args[0]}` : null;
  if (program === "rm") return args.length === 1 && options.length === 0 && mayChange(resolve(folder, args[0]!), root, isClosed) && !isFolder(resolve(folder, args[0]!)) ? "rm" : null;
  if (TASKS.has(program)) return plain.length === 0 || !options.every((option) => /^(?:-j\d*|--parallel|--no-daemon|--offline|--quiet|-q)$/.test(option)) || plain.some((task) => !/^[\w:.-]+$/.test(task) || isSent(task)) ? null : line([program, ...plain.toSorted()]);
  const [verb = "", ...others] = args, inner = (from: number): string | null => { const does = Object.hasOwn(PROGRAMS, args[from] ?? "") && !Object.hasOwn(PROGRAMS[args[from]!]!, "run") || args[from] === "vitest" ? doesOf(rest.slice(from), folder, root, isClosed) : null; return does && `${line([program, ...args.slice(0, from)])} ${does}`; };
  if (/^python3?$/.test(program) && verb === "-m") return MODULES.has(others[0] ?? "") ? inner(1) : null;
  // one that is not there would be brought from the net
  if (program === "npx" || program === "bunx") { for (let at = folder; isIn(at, root); at = resolve(at, "..")) { const place = placeOf(resolve(at, "node_modules/.bin", verb || "?")); if (place) return isIn(place, root) ? inner(0) : null; } return null; }
  if ((program === "uv" || program === "poetry") && verb === "run") return inner(1);
  if (FILES.has(program)) { const own = file(program === "deno" || program === "bun" ? verb === "run" ? others[0] ?? "" : verb : verb); if (own !== null) return options.length > 0 || plain.some((arg) => !/[./]/.test(arg) && isSent(arg)) ? null : line([program, own, ...args.slice(args.indexOf(verb === "run" ? others[0]! : verb) + 1)]); }
  const table = Object.hasOwn(PROGRAMS, program) ? PROGRAMS[program]! : null;
  if (!table) return null;
  const isScript = table === NODE && /^(?:test|build|lint|check|format|typecheck|dev|start)[:-][a-z0-9:-]+$/.test(verb), key = Object.hasOwn(table, verb) && verb !== "-" ? verb : isScript ? "start" : Object.hasOwn(table, "-") ? "-" : null;
  if (key === null || isSent(verb)) return null;
  const [same = "", other = ""] = table[key]!.split(/:(?=-|$)/), marks = options.filter((option) => isOf(other, option)).toSorted();
  if (!options.every((option) => isOf(same, option) || isOf(other, option))) return null;
  // settings by another name than the usual one are a file like any other to whoever changes them
  if (program.startsWith("ts") && plain.some((arg) => /\.json$/i.test(arg))) return null;
  // without one of these they print all that they are given
  if (["prettier", "gofmt", "shfmt"].includes(program) && marks.length === 0) return null;
  if (table !== NODE) return line([program, ...key === "-" ? [] : [key], ...says(key === "-" ? 0 : 1)]);
  // what is brought by its name is another thing each time
  if (/^(?:install|i|ci)$/.test(key) && plain.length > 1) return null;
  if (key !== "run" && key !== "run-script") return plain.slice(1).some((arg) => !/[./]/.test(arg) && isSent(arg)) ? null : line([program, verb, ...says(1)]);
  const script = plain[1] ?? "";
  return !/^[\w][\w:.-]*$/.test(script) || plain.slice(1).some(isSent) ? null : line([program, key, ...plain.slice(1)]);
}

/** What git and `rm` do to the files of the folder. A program that is allowed may do so too, but that could reach by itself whatever a part behind it would. */
const MOVES = /^(?:rm$|git (?:rm|mv|switch|checkout|merge|rebase|cherry-pick|revert|pull|stash (?:push|pop|apply))(?: |$))/;
/** What is to be allowed for all of this command to go by itself; null where a part of it is asked about each time, or nobody can read here what it does, or look where it goes. `home`: where it begins. */
export function suchOf(...asked: Parameters<typeof judged>): Such[] | null { try { return judged(...asked); } catch { return null; } }
function judged(tool: string, input: Record<string, unknown>, home: string, closed: readonly string[]): Such[] | null {
  const isClosed = shut(closed), all: Such[] = [], text = typeof input["command"] === "string" ? input["command"] : "", path = typeof input["file_path"] === "string" ? input["file_path"] : "";
  if (tool === "Write" || tool === "Edit") {
    const folder = placeOf(resolve(path, "..")), its = folder && whole(folder);
    // the card says this path: with a link on the way it would be another one
    if (!isAbsolute(path) || !folder || !its || resolve(path) !== path || resolve(folder, path.split("/").at(-1)!) !== path || (isThere(path) && placeOf(path) !== path) || isTooWide(folder) || !mayChange(path, its, isClosed) || /(?:^|\/)\.git(?:\/|$)/.test(its)) return null;
    return [{ of: "files", folder: its }];
  }
  if (tool !== "Bash" || text.length > MOST_LETTERS || isClosed(text) || input["run_in_background"] === true || input["dangerouslyDisableSandbox"] === true) return null;
  const parts = partsOf(text);
  let folder = placeOf(home), isMoved = false;
  for (const { words: said, after } of parts ?? []) {
    let its: readonly Word[] = said;
    if (folder === null) return null;
    if (its[0]!.text === "set" && its.length > 1 && its.slice(1).every(({ text }) => /^(?:-[eux]+|-[eux]*o|pipefail)$/.test(text))) continue;
    if (its[0]!.text === "cd") {
      // only before all else, and into one that is there as this is judged; a plain name may be found elsewhere, by CDPATH
      const to = its[1]?.text;
      if (isMoved || after === "&&" || all.length > 0 || its.length !== 2 || !to || !/^(?:\/|\.{1,2}(?:\/|$))/.test(to) || isClosed(resolve(folder, to))) return null;
      folder = placeIn(to, folder);
      if (folder === null || !isFolder(folder) || isClosed(folder) || isOfSystem(folder)) return null;
      isMoved = true;
      continue;
    }
    // it runs the command behind it as it stands
    if (its[0]!.text === "timeout" && /^\d+[smh]?$/.test(its[1]?.text ?? "")) its = its.slice(2);
    if (its.length === 0) return null;
    const here = folder, program = its[0]!.text, args = its.slice(1), at = program === "git" && args[0]?.text === "-C" && args[1] ? resolve(here, args[1].text) : here;
    if (!its.every((word) => isPlain(word, here, isClosed) && (at === here || isPlain(word, at, isClosed)))) return null;
    if (isLook(program, args, here, isClosed)) { all.push({ of: "looks", folder: "/" }); continue; }
    if (program === "git") {
      let at = here;
      if (args[0]?.text === "-C" && args[1]) { const there = placeIn(args[1].text, here); if (there === null || !isFolder(there) || isClosed(there) || isOfSystem(there)) return null; [its, at] = [[its[0]!, ...args.slice(2)], there]; }
      const does = gitDoes(its, at, whole(at), isClosed);
      if (does === null || (does !== "looks" && isTooWide(at)) || (does === "git rm" && all.some((one) => /^(?:git )?rm$/.test(one.does ?? "")))) return null;
      all.push(does === "looks" ? { of: "looks", folder: "/" } : { of: "command", folder: whole(at), does });
      continue;
    }
    if (isTooWide(here)) return null;
    const root = whole(here);
    if (Object.hasOwn(CHANGES, program)) {
      const script = program === "sed" ? scripts(args) : new Set<number>(), places = args.filter(({ text }, i) => !text.startsWith("-") && !script?.has(i));
      if (!script || places.length === 0 || !args.every(({ text }, i) => script.has(i) || !text.startsWith("-") || CHANGES[program]!.test(text))) return null;
      if (!places.every(({ text }) => { const named = resolve(here, text), to = placeIn(text, here); return to !== null && mayChange(to, root, isClosed) && !isSet(named, root) && !isClosed(named); })) return null;
      // of a whole folder nobody says what is in it; into one, it is written to what is called so in there, which may be a link
      const last = places.at(-1)!.text;
      if ((program === "cp" || program === "mv") && (places.length < 2 || places.slice(0, -1).some(({ text }) => isFolder(resolve(here, text))))) return null;
      if ((program === "cp" || program === "mv") && isFolder(resolve(here, last)) && !places.slice(0, -1).every(({ text }) => { const to = placeIn(`${last}/${text.split("/").filter(Boolean).at(-1) ?? ""}`, here); return to !== null && mayChange(to, root, isClosed); })) return null;
      all.push({ of: "files", folder: root });
      continue;
    }
    const does = doesOf(its, here, root, isClosed);
    // one file, and not one after the other
    if (does === null || (/^(?:git )?rm$/.test(does) && all.some((one) => /^(?:git )?rm$/.test(one.does ?? "")))) return null;
    all.push({ of: "command", folder: root, does });
  }
  // each part is judged by the files as they are now. One that changes some goes alone, or the next would meet others
  if (all.length > 1 && all.some(({ of, does = "" }) => of === "files" || MOVES.test(does))) return null;
  return parts && all.length > 0 ? all.filter((one, i) => all.findIndex((other) => same(one, other)) === i) : null;
}
/** The command as it was judged: where its `cd` does not get there after all, nothing behind that runs, as it would in another folder with a `;`. */
export function inItsFolder(command: string): string {
  const parts = partsOf(command) ?? [], next = parts[parts.findIndex(({ words }) => words[0]!.text === "cd") + 1], text = command.replace(/^[ \t]+/, "");
  return next?.after !== ";" || !parts.some(({ words }) => words[0]!.text === "cd") ? command : `${text.slice(0, next.from)} && { ${text.slice(next.from + 1).replace(/[ \t;]+$/, "")}; }`;
}
export const same = (one: Such, other: Such): boolean => one.of === other.of && one.folder === other.folder && one.does === other.does;
/** Whether all of it was allowed, in its folder or one above. */
export const isAllowed = (wanted: readonly Such[] | null, allowed: readonly Such[]): boolean => wanted !== null && wanted.length > 0 && wanted.every((one) => allowed.some((other) => one.of === other.of && isIn(one.folder, other.folder) && one.does === other.does));

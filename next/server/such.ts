import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve, sep } from "node:path";
import type { Such } from "../protocol/v1.ts";
import { opens, placeOf, shut } from "./allows.ts";

/**
 * What a person allows a Collie for the rest of a conversation, on the card of one question: "such things". `files`: to write and
 * change files in this folder and below it. `command`: `does` says which program and what it is to do, as `git commit` or `bun run
 * build`, whatever else is said to it, with all that it names in this folder or below it. Only what is known here is told: each other
 * shape of a command, option or way of naming a file is asked about each time.
 */
export type { Such };

const words = (text: string): Set<string> => new Set(text.split(/\s+/));
/** Each time anew, as a yes to one says nothing of the next: what sends or publishes, signs in, pays, has other rights, reaches other PCs, brings programs for all of the PC, or ends what somebody else runs. */
const ASKED = words(`sudo doas su pkexec ssh scp sftp rsync curl wget nc ncat socat telnet ftp lftp mosh ssh-copy-id sshfs rclone aria2c http https xh gh glab hub aws gcloud gsutil az azcopy s3cmd mc b2 kubectl helm terraform pulumi ansible ansible-playbook vercel netlify wrangler fly flyctl heroku firebase railway supabase
  serverless sls sam cdk eb doctl hcloud surge ngrok cloudflared tailscale wg restic borg stripe paypal twilio op pass security gpg keyctl secret-tool pwsafe bw lpass vault doppler sops age gopass kwallet-query certutil mail mailx mutt sendmail swaks chown chgrp install setfacl ssh-keygen ssh-add ssh-agent docker podman nerdctl systemctl launchctl service crontab at
  batch kill pkill killall dd mkfs mount umount shutdown reboot halt open xdg-open osascript claude codex agy gemini omo tmux screen herdr herdr-core ovis psql mysql mongosh redis-cli brew apt apt-get dnf yum pacman snap flatpak conda pip pip3 pipx gem rustup ln shred truncate patch tar unzip bsdtar cpio 7z rm rmdir unlink`);
/** These run another command, or change what the next ones mean: what that is nobody reads here. */
const HIDES = words(`if then else elif fi for while until do done case esac select in function coproc repeat foreach end noglob nocorrect hash enable type autoload zmodload emulate disown jobs fg bg wait exit return break continue shift read mapfile printenv sh bash zsh fish dash ksh csh tcsh eval exec source . env xargs nohup time timeout nice ionice setsid watch
  parallel command builtin trap alias unalias export set unset shopt script expect awk gawk mawk busybox perl ruby php lua pwsh powershell cmd find fd entr direnv nix nix-shell chroot unshare strace gdb cd pushd popd git`);
const SENT = /(?:^|[^a-z])(?:push|publish|unpublish|deploy|release|ship|upload|submit|login|logout|adduser|whoami|token|pay|payments?|charge|transfer|buy|checkout-session|send|mail|post|tweet|sync|copy|secrets?|credentials?|auth|exec|dlx|x|remote|connect|tunnel|destroy)(?:$|[^a-z])/i;
const isSent = (text: string): boolean => SENT.test(text.replace(/([a-z])([A-Z])/g, "$1-$2"));

/** A word as its program gets it. */
interface Word { text: string }
interface Part { words: Word[]; /** What stands before it. */ after: "" | "&&" | ";" }
const MOST_LETTERS = 8_000, MOST_PARTS = 20;
/** What stands between two commands, or a word, some of it in quotes. Nothing else is read: no sign with which a shell works something out, joins otherwise, or writes. */
const PIECE = /[ \t]*(?:(&&|;)|((?:'[^'\0]*'|"(?:[^"$`\\!\0]|\\["\\$`])*"|[\p{L}\p{N}_./:=,@%+-])+)(?=[ \t;&]|$))[ \t]*/uy;

/** The plain commands in this one, joined by `&&` or `;` alone, each with its words. Null for each other shape. */
export function partsOf(command: string): Part[] | null {
  const text = command.trim(), parts: Part[] = [];
  if (text.length > MOST_LETTERS) return null;
  let part: Part = { words: [], after: "" };
  PIECE.lastIndex = 0;
  for (let at = 0; at < text.length; at = PIECE.lastIndex) {
    const [, next, word] = PIECE.exec(text) ?? [];
    if (word !== undefined) { if (word.startsWith("=")) return null; part.words.push({ text: word.replace(/'([^']*)'|"((?:[^"\\]|\\.)*)"/gu, (_, plain?: string, quoted = "") => plain ?? (quoted as string).replace(/\\(.)/gu, "$1")) }); continue; }
    if (next === undefined || part.words.length === 0) return null;
    parts.push(part);
    part = { words: [], after: next as "&&" | ";" };
  }
  if (part.words.length > 0) parts.push(part); else if (part.after !== ";") return null;
  return parts.length === 0 || parts.length > MOST_PARTS ? null : parts;
}

const isThere = (path: string): boolean => { try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch (error) { return !["ENAMETOOLONG", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code!); } };
const isFolder = (path: string): boolean => { try { return statSync(path).isDirectory(); } catch { return false; } };
const isIn = (place: string, folder: string): boolean => place === folder || place.startsWith(folder.endsWith(sep) ? folder : folder + sep);
/** A way up behind a name goes from where that leads to, which may be a link. */
const goesBack = (path: string): boolean => { const names = path.split("/").filter((name) => name !== "" && name !== "."); return names.slice(names.findIndex((name) => name !== "..")).includes("..") && names.some((name) => name !== ".."); };
/** The one place that a word names, as its links lead; null where that cannot be told. What is not there yet is where the folder that it is to be in leads to. */
function placeIn(text: string, folder: string): string | null {
  if (text.length > 1_000 || goesBack(text) || text.includes("\0")) return null;
  for (let place = resolve(folder, text), rest = "."; ; rest = `./${place.split("/").at(-1)!}/${rest}`, place = resolve(place, "..")) {
    const real = placeOf(place);
    if (real !== null) return resolve(real, rest);
    // a link that leads nowhere yet is not one that is not there
    if (place === "/" || isThere(place)) return null;
  }
}
/** What a word may name: itself, what stands behind a letter with a dash, or an `@`, and each piece of it. */
const readings = ({ text }: Word): string[] => [...new Set([text, ...text.split(/[=,:]/), text.slice(text.indexOf("=") + 1)].flatMap((one) => [one, one.replace(/^-{1,2}[A-Za-z]/, ""), one.replace(/^@/, "")]))];
/** Whether nothing that a word names lies outside of the folder, or is on another PC. */
const staysIn = (word: Word, folder: string): boolean => readings(word).every((one) => { const place = placeIn(one, folder); return !/^[a-z][a-z0-9+.-]*:\/\//i.test(one) && place !== null && isIn(place, folder); });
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

/** They tell what is in files and change nothing, by these options alone. */
const LOOKS: Readonly<Record<string, RegExp>> = {
  cat: /^-[nbsAETetuv]+$/, nl: /^-(?:ba|w\d+)$/, head: /^-(?:[ncq]?\d*|c)$/, tail: /^-(?:[ncq]?\+?\d*)$/, wc: /^-[lwcmL]+$/, cut: /^-(?:[dfcs].*)$/, sort: /^-(?:[nrufhVbg]+|k[\d.,nrh]*|t.?)$/, uniq: /^-[cdiu]+$/, tr: /^-[cdsC]+$/,
  grep: /^(?:-[niEFGvlLcowhHsqxaPrABCme]+\d*|--(?:include|exclude|exclude-dir)=[^/]+|--color=never|--)$/, rg: /^(?:-[niNlcwFSsvoHIxPABCmetgT]+\d*|--(?:files|no-heading|line-number|type=\w+|glob=[^/]+|color=never|files-with-matches|count|stats|sort=path)|--)$/, sed: /^-[nEr]+$/,
  ls: /^-[1aAlhtrSRdFinpG]+$/, stat: /^(?:-[cf].*|-L)$/, du: /^-(?:[hskcm]+|d\d+)$/, diff: /^(?:-[uqNwbBiy]+\d*|--(?:brief|color=never))$/, cmp: /^-[ls]$/, jq: /^-[rcsenjSM]+$/, md5sum: /^$/, sha256sum: /^$/, shasum: /^-a$/, strings: /^-n?\d*$/, file: /^-b$/,
  echo: /^/, printf: /^(?!-)/, basename: /^$/, dirname: /^$/, realpath: /^$/, readlink: /^-f$/, pwd: /^$/, date: /^-u$/, true: /^$/, false: /^$/, test: /^-[a-zA-Z]$|^-(?:eq|ne|lt|gt|le|ge)$/, which: /^$/, seq: /^$/, sleep: /^$/,
};
/** Its older names. */
const nameOf = (name: string): string => name === "egrep" || name === "fgrep" ? "grep" : name;
/** A script of `sed` that prints, leaves out or puts one word for another: others can run a command, or write a file. */
const SED = /^(?:(?:(?:\d+|\$|\/(?:[^/\\\n]|\\.)*\/)(?:,(?:\d+|\$|\+\d+|\/(?:[^/\\\n]|\\.)*\/))?)?!?[pdq]|(?:(?:\d+|\$)(?:,(?:\d+|\$))?)?s([/|#,])(?:(?!\1)[^\\\n]|\\[^\n])*\1(?:(?!\1)[^\\\n]|\\[^\n])*\1[gip\d]*)(?:[;\n] *(?:(?:\d+|\$)(?:,(?:\d+|\$|\+\d+))?)?!?[pdq])*;?$/;
/** The scripts among its words, by where they stand; null where one of them is not read here. */
function scripts(args: readonly Word[]): Set<number> | null {
  const by = args.flatMap(({ text }, i) => text === "-e" ? [i + 1] : []), at = by.length > 0 ? by : [args.findIndex(({ text }) => !text.startsWith("-"))];
  return at.every((i) => args[i] !== undefined && SED.test(args[i].text)) ? new Set(at) : null;
}
/** What `find` tells names by. */
const FINDS = /^(?:-(?:name|iname|path|ipath|type|maxdepth|mindepth|newer|size|mtime|mmin|empty|not|prune|print|o|or|a|and|H|P)|!)$/;
/** Of the system what no program but its own is to read. */
const SHADOW = /^\/(?:private\/)?etc\/(?:g?shadow|gpasswd|security|sudoers|ssh|ssl\/private|NetworkManager|wpa_supplicant|krb5\.keytab|master\.passwd)|^\/(?:private\/)?(?:root|var\/(?:root|lib|db))(?:\/|$)/;
/** So many names are looked through at the most for one of keys, below a folder that is to be read whole. */
const MOST_NAMES = 5_000;
/** `isHidden`: what begins with a dot is read as well. */
function hasKeys(folder: string, isClosed: (path: string) => boolean, isHidden: boolean): boolean {
  let left = MOST_NAMES;
  const has = (at: string): boolean => readdirSync(at, { withFileTypes: true }).some((entry) => {
    if ((!isHidden && entry.name.startsWith(".")) || entry.name === "node_modules" && !isHidden) return false;
    const path = resolve(at, entry.name);
    return (left -= 1) < 0 || isClosed(path) || (entry.isDirectory() && has(path));
  });
  try { return has(folder); } catch (error) { return (error as NodeJS.ErrnoException).code !== "ENOTDIR"; }
}
type Closed = (path: string) => boolean;
/** Whether what a word may name can be read: nothing of keys, by its name or by where that leads. */
const mayRead = ({ text }: Word, folder: string, isClosed: Closed): boolean => { const place = placeIn(text, folder); return !isClosed(resolve(folder, text)) && !isClosed(text) && place !== null && !isClosed(place) && !SHADOW.test(place) && (!isThere(place) || opens(place, []) !== null); };
/** Whether a command does no more than tell what is in files, none of which is of keys. */
function isLook(program: string, args: readonly Word[], folder: string, isClosed: Closed): boolean {
  if (program === "echo" || program === "printf") return program === "echo" || !args[0]?.text.startsWith("-");
  if (program === "find") return args.every((word, i) => word.text.startsWith("-") || word.text === "!" ? FINDS.test(word.text) : FINDS.test(args[i - 1]?.text ?? "") || mayRead(word, folder, isClosed));
  if (program === "[") return args.at(-1)?.text === "]" && isLook("test", args.slice(0, -1), folder, isClosed);
  const name = nameOf(program), options = Object.hasOwn(LOOKS, name) ? LOOKS[name] : undefined, isOption = ({ text }: Word): boolean => text.startsWith("-") && text !== "-";
  if (!options || !args.every((word) => !isOption(word) || options.test(word.text))) return false;
  const script = name === "sed" ? scripts(args) : null, names = args.filter((word, i) => !isOption(word) && !script?.has(i));
  if (name === "sed" && !script) return false;
  // the second file of these is written
  if ((name === "uniq" && names.length > 1) || (name === "date" && names.some(({ text }) => !text.startsWith("+")))) return false;
  if (name === "jq" && args.some(({ text }) => /\benv\b|\$ENV|\$__|\b(?:include|import|input_filename|get_search_list|debug|halt_error)\b/.test(text))) return false;
  if (!names.every((word) => mayRead(word, folder, isClosed))) return false;
  // of two folders it tells what is in the files of both
  if (name === "diff" && names.some(({ text }) => isFolder(resolve(folder, text)))) return false;
  const flags = args.filter(isOption).map(({ text }) => text), below = (isHidden: boolean): boolean => [...names, ...names.length < 2 ? [{ text: "." }] : []].every(({ text }) => { const place = placeIn(text, folder); return place !== null && (!isThere(place) || !hasKeys(place, isClosed, isHidden)); });
  if (name === "rg") return !flags.some((flag) => /^--glob|^-[^-]*g/.test(flag)) && below(false);
  if (name === "grep" && flags.some((flag) => /^-[^-]*r/.test(flag))) return flags.some((flag) => /^--include=\*\.(?!(?:key|pem|env|p12|pfx|kdbx|asc|gpg|crt|cer|jks|keystore|ovpn)$)[a-z0-9]+$/i.test(flag)) && !flags.some((flag) => /^--include=(?!\*\.[a-z0-9]+$)/i.test(flag)) || below(true);
  return true;
}
/** They make, move and change files, by these options alone. */
const CHANGES: Readonly<Record<string, RegExp>> = { mkdir: /^-[pv]+$/, touch: /^$/, cp: /^-[rRpvn]+$/, mv: /^-[nv]+$/, rm: /^-v$/, sed: /^(?:-[nEr]*i(?:\.bak)?|-[nEr]+|-e)$/ };

/** Programs whose first word says what they do, and the words that are known of them; any other is asked about. */
const VERBS = words("npm pnpm yarn bun deno cargo go uv poetry dotnet swift composer bundle flutter dart hatch rye pdm");
const DOES = words("test t build b check clippy lint format fmt vet doc docs bench tree list ls why outdated run run-script start dev typecheck type-check analyze clean install i add ci get remove uninstall coverage unit e2e watch preview generate");
/** They look over, build or test what is in the folder, whatever is said to them. */
const TOOLS = words("tsc tsgo eslint prettier biome oxlint oxfmt stylelint vite vitest jest mocha ava webpack rollup esbuild tsup next astro svelte-check vue-tsc knip markdownlint pytest ruff mypy black isort flake8 pyright pylint gofmt rustfmt rustc shellcheck shfmt clang-format clang-tidy cmake ctest ninja cspell size-limit");
/** Of these each word is one more thing to do. */
const TASKS = words("gradle gradlew mvn turbo nx just task mix make gmake");
/** They run a file that is named to them. */
const FILES = words("node bun deno python python3 tsx ts-node");
/** They bring what others made into the folder: another one is another thing. */
const FETCHES = words("install i add ci get tap download");
/** What Python has, or people add to it, to test and to look over a program. */
const MODULES = words("pytest unittest mypy ruff black flake8 isort pylint pyright compileall json.tool venv");
/** Of git what it does in this repository alone, and what its options may not begin to say: those are taken shortened too. */
const GIT = words("add branch checkout cherry-pick commit fetch merge mv pull rebase restore revert rm stash switch tag worktree status log diff show grep ls-files rev-parse blame shortlog describe merge-base cat-file ls-tree rev-list name-rev diff-tree check-ignore");
const GIT_NOT = ["--exec", "--interactive", "--upload-pack", "--receive-pack", "--config", "--ext-diff", "--textconv", "--filters", "--open-files-in-pager", "--output", "--template", "--gpg-sign", "--force", "--mirror", "--hard", "--recurse-submodules", "--no-index", "--git-dir", "--work-tree", "--strategy", "--edit", "--patch", "--prune", "--delete", "--unsafe-paths", "--directory", "--trailer", "--file", "--pathspec-from-file", "--rebase-merges", "--autosquash", "--cleanup"];
/** What tells of a repository no more than names, numbers and what somebody wrote with a commit. */
const GIT_LOOKS: Readonly<Record<string, RegExp>> = {
  status: /^(?:-[sbu]+|--(?:short|branch|porcelain(?:=v[12])?|untracked-files=\w+))$/, "ls-files": /^(?:-[mdocs]+|--(?:others|exclude-standard|modified|cached|deleted))$/, "rev-parse": /^(?:--(?:short(?:=\d+)?|abbrev-ref|show-toplevel|verify|is-inside-work-tree|show-prefix)|-q)$/, "merge-base": /^--is-ancestor$/, describe: /^--(?:tags|always|abbrev=\d+)$/, shortlog: /^-[sne]+$/,
  log: /^(?:-\d+|-n\d*|--(?:oneline|stat|shortstat|numstat|name-only|name-status|graph|all|decorate|no-decorate|merges|no-merges|reverse|first-parent|follow|(?:max-count|since|until|after|before|author|grep|date|format|pretty)=.*)|--)$/, "rev-list": /^--(?:count|all|max-count=\d+)$/, "ls-tree": /^(?:-r|--name-only)$/, "check-ignore": /^-[vq]+$/,
  // without one of these they print what is in the files, also of times before, where a key may have been
  diff: /^(?:--(?:stat|shortstat|numstat|name-only|name-status|cached|staged|quiet)|--)$/, show: /^(?:--(?:stat|shortstat|numstat|name-only|name-status|oneline)|--)$/,
};

/** What git does, in the words of `Such`. `looks` where that is all. */
function gitDoes([, first, ...rest]: readonly Word[], folder: string, isClosed: Closed): string | null {
  const verb = first?.text ?? "", args = rest.map(({ text }) => text);
  if (!GIT.has(verb)) return null;
  const isMessage = (i: number): boolean => verb === "commit" && /^-(?:a?m|-message)$/.test(args[i - 1] ?? "");
  for (const [i, word] of rest.entries()) {
    if (isMessage(i)) continue;
    const { text } = word, [option = ""] = text.split("=");
    if (isClosed(text) || isClosed(resolve(folder, text))) return null;
    if (text.startsWith("--") && text !== "--" ? GIT_NOT.some((not) => not.startsWith(option) || option.startsWith(not)) : /^-[^-]*[OcxXSfFDCeEitp]/.test(text) && !(verb === "commit" && /^-a?m$/.test(text)) && !(verb === "grep" && /^-[niIlLwFEecvhH]+$/.test(text)) && !(["switch", "stash", "branch"].includes(verb) && text === "-c")) return null;
    // a name with a colon is on another PC, but for what stands in a commit
    if (/^[^/\s]+:/.test(text) && !["show", "cat-file", "diff", "log", "rev-parse", "blame"].includes(verb)) return null;
    if (!text.startsWith("-") && !/^[\w@{}^~.-]+:/.test(text) && !staysIn(word, folder)) return null;
    // what agents and git go by comes back only with a question
    if (["checkout", "restore", "rm", "mv"].includes(verb) && isGuide(text)) return null;
  }
  if ((verb === "diff" || verb === "show") && !args.some((arg) => /^--(?:\w+stat|stat|name-only|name-status)$/.test(arg))) return null;
  if (Object.hasOwn(GIT_LOOKS, verb)) return args.every((arg) => !arg.startsWith("-") || GIT_LOOKS[verb]!.test(arg)) ? "looks" : null;
  // these print it as well
  if (["grep", "blame", "cat-file", "diff-tree", "name-rev"].includes(verb)) return null;
  if (verb === "rm" && args.some((arg) => /^-[^-]*r/.test(arg))) return null;
  // a way to join is a program of that name
  if (["merge", "rebase", "pull", "cherry-pick", "revert"].includes(verb) && args.some((arg) => /^-[^-]*s/.test(arg))) return null;
  if ((verb === "worktree" && !["add", "list"].includes(args[0] ?? "")) || (verb === "stash" && ["drop", "clear"].includes(args[0] ?? "")) || (verb === "tag" && args.includes("-d")) || (verb === "branch" && args.some((arg) => /^-[dD]/.test(arg)))) return null;
  return `git ${verb}`;
}

/** What one command does, in the words of `Such`; null where it is asked about each time. */
function doesOf([first, ...rest]: readonly Word[], folder: string): string | null {
  const program = first?.text ?? "", args = rest.map(({ text }) => text), name = program.split("/").at(-1)!;
  if (!/^(?:\.\/)?[\p{L}\p{N}_][\p{L}\p{N}_./+-]*$/u.test(program) || (program.includes("/") && !staysIn(first!, folder))) return null;
  if (ASKED.has(name) || HIDES.has(name) || Object.hasOwn(LOOKS, nameOf(name)) || Object.hasOwn(CHANGES, name) || isSent(name)) return null;
  const root = whole(folder), [verb = "", what = ""] = args;
  if (args.some((arg) => [arg, arg.slice(arg.indexOf("=") + 1), arg.replace(/^-{1,2}[A-Za-z]/, "")].some((one) => !/^-|\s/.test(one) && isGuide(isAbsolute(one) ? one.slice(root.length) : one)))) return null;
  if (name === "chmod") return args.every((arg) => !arg.startsWith("-") && (!/^(?:[ugoa]*[+=-]|\d)/.test(arg) || /^(?:[ugoa]*\+[rx]+|u\+[rwx]+)$/.test(arg))) && rest.every((word) => staysIn(word, folder)) ? name : null;
  if (!rest.every((word) => staysIn(word, folder))) return null;
  // a name with a colon may be a place on another PC; that of a script stands where a script is called
  if (args.some((arg, i) => /^[^/\s=-][^/\s]*:/.test(arg) && !(verb === "run" && i === 1) && !TASKS.has(name))) return null;
  const plain = args.filter((arg) => !arg.startsWith("-"));
  /** The command that a program runs for another one is judged as if it stood by itself. */
  const inner = (from: number): string | null => { const does = rest[from] && !rest[from].text.startsWith("-") && !rest[from].text.includes("/") ? doesOf(rest.slice(from), folder) : null; return does && [name, ...args.slice(0, from), does].join(" "); };
  if (TASKS.has(name)) return plain.length === 0 || args.some((arg) => arg.includes("=") || (arg.startsWith("-") && !/^(?:-j\d*|--(?:parallel|no-daemon|offline|quiet)|-q)$/.test(arg)) || isSent(arg)) ? null : [name, ...plain.toSorted()].join(" ");
  if (/^python3?$/.test(name) && verb === "-m") return MODULES.has(what) && !(what === "venv" && plain.length > 2) ? `${name} -m ${what}` : null;
  if (/^(?:npx|bunx|pnpx|uvx)$/.test(name)) return inner(0);
  if (["uv", "poetry", "hatch", "pdm", "rye"].includes(name) && verb === "run") return FILES.has(what) || /[./]/.test(what) ? null : inner(1);
  // a program that reads what it is to do is one that hides another
  if (FILES.has(name) && /[./]/.test(verb) && !verb.startsWith("-")) return name;
  if (FILES.has(name) && !VERBS.has(name)) return /^--(?:test|check|version)$/.test(verb) ? `${name} ${verb}` : null;
  // one of the folder is known by its place, and by what it is told to do first
  if (!VERBS.has(name)) return plain.some((arg) => !/[/.]/.test(arg) && isSent(arg)) || !(program.includes("/") || TOOLS.has(name)) ? null : /^[^-./][^/.]*$/.test(verb) && !existsSync(resolve(folder, verb)) ? `${program} ${verb}` : program;
  if (!DOES.has(verb) && !(["npm", "pnpm", "yarn", "bun"].includes(name) && /^(?:test|build|lint|check|format|typecheck|dev|start)[:-][a-z0-9:-]+$/.test(verb) && !isSent(verb))) return null;
  if (FETCHES.has(verb) && ["cargo", "go", "uv", "dotnet", "dart", "flutter", "swift", "deno"].includes(name)) return null;
  if (args.some((arg) => /^(?:-[a-zA-Z]*[gC][a-zA-Z]*|-(?:exec|toolexec|vettool|overlay|modfile)(?:=.*)?|--(?:global|user|system|location|prefix|root|target|cwd|dir|registry|config|preload|require|import|eval|script-shell|shell|runner|allow-.*)(?:=.*)?)$/.test(arg))) return null;
  if (plain.slice(1).some((arg) => !/[/.]/.test(arg) && isSent(arg))) return null;
  // what is run by a name of the net is brought from there
  if (["go", "deno"].includes(name) && verb === "run" && !/^\.{0,2}\/?[\w-]/.test(what) || (name === "go" && verb === "run" && !isThere(resolve(folder, what))) || (name === "deno" && what.includes(":"))) return null;
  // what is fetched is the thing itself: another one is another thing
  if (FETCHES.has(verb)) return [name, verb, ...plain.slice(1).toSorted()].join(" ");
  if (verb !== "run" && verb !== "run-script") return `${name} ${verb}`;
  return !/^[\w./:@-]+$/.test(what) || what.startsWith("-") || isSent(what) ? null : `${name} ${verb} ${what}`;
}

/** What is to be allowed for all of this command to go by itself; null where a part of it is asked about each time, or nobody can read here what it does. `home`: where it begins. */
export function suchOf(tool: string, input: Record<string, unknown>, home: string, closed: readonly string[]): Such[] | null {
  const isClosed = shut(closed), all: Such[] = [], text = typeof input["command"] === "string" ? input["command"] : "", path = typeof input["file_path"] === "string" ? input["file_path"] : "";
  if (tool === "Write" || tool === "Edit") {
    const folder = placeOf(resolve(path, "..")), its = folder && whole(folder);
    // the card says this path: with a link on the way it would be another one
    if (!isAbsolute(path) || !folder || !its || resolve(path) !== path || resolve(folder, path.split("/").at(-1)!) !== path || (isThere(path) && placeOf(path) !== path) || isTooWide(folder) || isClosed(path) || isGuide(path.slice(its.length)) || /(?:^|\/)\.git(?:\/|$)/.test(its)) return null;
    return [{ of: "files", folder: its }];
  }
  if (tool !== "Bash" || isClosed(text) || input["run_in_background"] === true || input["dangerouslyDisableSandbox"] === true) return null;
  const parts = partsOf(text);
  let folder = placeOf(home), isMoved = false;
  for (const { words: said, after } of parts ?? []) {
    let its: readonly Word[] = said;
    if (folder === null) return null;
    if (its[0]!.text === "set" && its.length > 1 && its.slice(1).every(({ text }) => /^(?:-[eux]+|-[eux]*o|pipefail)$/.test(text))) continue;
    if (its[0]!.text === "cd") {
      // only before all else, and into one that is there as this is judged; a plain name may be found elsewhere, by CDPATH
      const to = its[1]?.text;
      if (isMoved || after === "&&" || all.length > 0 || its.length !== 2 || !to || !/^(?:\/|\.{1,2}(?:\/|$))/.test(to) || goesBack(to)) return null;
      folder = placeOf(resolve(folder, to));
      if (folder === null || !statSync(folder).isDirectory()) return null;
      isMoved = true;
      continue;
    }
    // it runs the command behind it as it stands
    if (its[0]!.text === "timeout" && /^\d+[smh]?$/.test(its[1]?.text ?? "")) its = its.slice(2);
    if (its.length === 0) return null;
    const here = folder, program = its[0]!.text, args = its.slice(1);
    if (isLook(program, args, here, isClosed)) { all.push({ of: "looks", folder: "/" }); continue; }
    if (program === "git") {
      let at = here;
      if (args[0]?.text === "-C" && args[1]) { const there = placeIn(args[1].text, here); if (there === null || !isThere(there)) return null; [its, at] = [[its[0]!, ...args.slice(2)], there]; }
      const does = gitDoes(its, whole(at), isClosed);
      if (does === null || (does !== "looks" && isTooWide(at))) return null;
      all.push(does === "looks" ? { of: "looks", folder: "/" } : { of: "command", folder: whole(at), does });
      continue;
    }
    if (isTooWide(here)) return null;
    const root = whole(here);
    if (Object.hasOwn(CHANGES, program)) {
      const script = program === "sed" ? scripts(args) : new Set<number>(), places = args.filter(({ text }, i) => !text.startsWith("-") && !script?.has(i));
      if (!script || places.length === 0 || !args.every(({ text }, i) => script.has(i) || !text.startsWith("-") || CHANGES[program]!.test(text))) return null;
      if (!places.every(({ text }) => { const named = resolve(here, text), to = placeIn(text, here); return to !== null && isIn(to, root) && to !== root && [to, named].every((one) => !isGuide(one.slice(root.length)) && !isClosed(one)); })) return null;
      // into a folder, it is written to what is called so in there, which may be a link; and a whole folder over one that is there may meet many
      const last = places.at(-1)!.text;
      if ((program === "cp" || program === "mv") && isFolder(resolve(here, last)) && (args.some(({ text }) => /^-[^-]*[rRp]/.test(text)) || !places.slice(0, -1).every(({ text }) => { const to = placeIn(`${last}/${text.split("/").filter(Boolean).at(-1) ?? ""}`, here); return to !== null && isIn(to, root) && !isGuide(to.slice(root.length)) && !isClosed(to); }))) return null;
      all.push({ of: "files", folder: root });
      continue;
    }
    const does = doesOf(its, here);
    if (does === null) return null;
    all.push({ of: "command", folder: root, does });
  }
  return parts && all.length > 0 ? all.filter((one, i) => all.findIndex((other) => same(one, other)) === i) : null;
}
export const same = (one: Such, other: Such): boolean => one.of === other.of && one.folder === other.folder && one.does === other.does;
/** Whether all of it was allowed, in its folder or one above. */
export const isAllowed = (wanted: readonly Such[] | null, allowed: readonly Such[]): boolean => wanted !== null && wanted.length > 0 && wanted.every((one) => allowed.some((other) => one.of === other.of && isIn(one.folder, other.folder) && one.does === other.does));

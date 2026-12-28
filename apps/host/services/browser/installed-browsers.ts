/**
 * The browsers that are installed on this PC and that Ovis can run for its pages (headless-page.ts): Chrome, Chromium, Edge and
 * Brave, each where its maker puts it. OVIS_CHROME_PATH names one instead, wherever that is.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, join } from "node:path";

/** What is looked at: this PC, but in a test. `apps`: where a Mac has the ones of all who use it. */
export interface Place { readonly platform: NodeJS.Platform; readonly env: NodeJS.ProcessEnv; readonly apps: string }
export const HERE: Place = { platform: process.platform, env: process.env, apps: "/Applications" };

export const EDGE = "Edge";
const NAMES: Record<string, string> = { edge: EDGE, brave: "Brave", chromium: "Chromium", chrome: "Chrome" };
export const nameOf = (id: string): string => NAMES[id] ?? id;
/** The name of any, by that of its file or of the one that a link leads to, which the link's may say nothing of. */
function called(program: string): string {
  let file = program;
  try { file = realpathSync(program); } catch { /* as it is named */ }
  const files = `${basename(program)} ${basename(file)}`.toLowerCase(), id = Object.keys(NAMES).find((one) => files.includes(one));
  return id ? nameOf(id) : basename(program).replace(/\.exe$/i, "");
}
/** The one that OVIS_CHROME_PATH names. */
export const NAMED = "named";

export interface Installed { readonly id: string; readonly name: string; readonly program: string }

/**
 * Where each may be. By itself the PC takes the first one that is there, and has what was signed in to in that one: what is looked for
 * from now on goes to the end, so that a PC stays with the one it had.
 */
function places({ platform, env, apps: ofAll }: Place): (readonly [id: string, program: string | null])[] {
  type Named = readonly [id: string, name: string];
  const folders = platform === "win32" ? [env["ProgramFiles"], env["ProgramFiles(x86)"], env["LOCALAPPDATA"]].filter((folder) => folder !== undefined) : [];
  const commands = (...all: Named[]) => all.map(([id, name]) => [id, Bun.which(name, { PATH: env["PATH"] ?? "" })] as const);
  const apps = (...all: Named[]) => platform !== "darwin" ? [] : all.flatMap(([id, name]) => [ofAll, join(env["HOME"] ?? "", "Applications")].map((folder) => [id, join(folder, `${name}.app`, "Contents/MacOS", name)] as const));
  const programs = (...all: Named[]) => folders.flatMap((folder) => all.map(([id, path]) => [id, join(folder, path)] as const));
  return [
    ...commands(["chrome", "google-chrome-stable"], ["chrome", "google-chrome"], ["chromium", "chromium-browser"], ["chromium", "chromium"], ["brave", "brave-browser"], ["edge", "microsoft-edge"], ["chrome", "chrome"]),
    ...apps(["chrome", "Google Chrome"], ["chromium", "Chromium"], ["edge", "Microsoft Edge"], ["brave", "Brave Browser"]),
    ...programs(["chrome", "Google/Chrome/Application/chrome.exe"], ["edge", "Microsoft/Edge/Application/msedge.exe"]),
    ...commands(["edge", "microsoft-edge-stable"], ["brave", "brave-browser-stable"], ["brave", "brave"]),
    ...programs(["brave", "BraveSoftware/Brave-Browser/Application/brave.exe"], ["chromium", "Chromium/Application/chrome.exe"]),
  ];
}

/** Every command of a Snap leads to the one that starts them all, and Ubuntu's `chromium-browser` is a script that starts one. */
function isSnap(program: string): boolean {
  try { return basename(realpathSync(program)) === "snap" || statSync(program).size < 65_536 && readFileSync(program, "utf8").includes("/snap/bin/"); } catch { return false; }
}

/** Those that are there, first the one that the PC takes by itself. A Snap is one of them only where nothing else is: it may not write where Ovis keeps the profiles. */
export function installedBrowsers(place = HERE): Installed[] {
  const there = places(place).filter((one): one is [string, string] => one[1] !== null && existsSync(one[1])), named = place.env["OVIS_CHROME_PATH"];
  if (named) {
    const known = there.find(([, program]) => program === named)?.[0];
    return existsSync(named) ? [{ id: NAMED, name: known ? nameOf(known) : called(named), program: named }] : [];
  }
  const free = there.filter(([, program]) => !isSnap(program)), first = new Map<string, string>();
  for (const [id, program] of free.length > 0 ? free : there) if (!first.has(id)) first.set(id, program);
  return [...first].map(([id, program]) => ({ id, name: nameOf(id), program }));
}

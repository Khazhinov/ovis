/**
 * The browsers that whoever has this PC uses themselves: which are there, whether one runs, who uses it (its profiles), and in
 * which of those the extension is that lets Ovis in. Ovis's own is another one (headless-page.ts).
 *
 * What is read of them is the names of the profiles and what the settings of one say of that extension. Both stand beside much
 * that is nobody's business, of which nothing is kept or told: accounts, and the sites that were allowed something. A browser
 * writes them some 10 s late, and a new profile or a switch is told of only then.
 *
 * Each is known as its maker installs it, with the folder that it has by itself: no beta, none in a box of its own as a Snap or a
 * Flatpak is, and none that was started with another folder.
 */
import { existsSync, realpathSync } from "node:fs";
import { open, readdir, readFile, readlink } from "node:fs/promises";
import { connect } from "node:net";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import * as z from "zod/mini";
import type { OwnBrowsers } from "../../../../next/protocol/v1.ts";
import { windowsSessionId } from "../../herdr-host/windows-herdr-start.ts";
import { compareReleaseTriples } from "../../platform/semver.ts";

type Profile = NonNullable<OwnBrowsers["browsers"][number]["profiles"]>[number];

/** Microsoft's Playwright Extension, which each of them takes from Chrome's store, and the first version that Ovis was seen to reach a browser by. */
const EXTENSION = "mmlmfjhmonkocbjadbfplnigmagldckm", LEAST = "0.7.0";

/** By its name: the commands on Linux, the app on a Mac and the program on Windows, and the folder on each. That on Windows has the program too. */
const BROWSERS = [
  { id: "chrome", name: "Chrome", commands: ["google-chrome-stable"], app: "Google Chrome", exe: "chrome.exe", linux: "google-chrome", darwin: "Google/Chrome", win32: "Google/Chrome" },
  { id: "edge", name: "Edge", commands: ["microsoft-edge-stable", "microsoft-edge"], app: "Microsoft Edge", exe: "msedge.exe", linux: "microsoft-edge", darwin: "Microsoft Edge", win32: "Microsoft/Edge" },
  { id: "brave", name: "Brave", commands: ["brave-browser-stable", "brave"], app: "Brave Browser", exe: "brave.exe", linux: "BraveSoftware/Brave-Browser", darwin: "BraveSoftware/Brave-Browser", win32: "BraveSoftware/Brave-Browser" },
] as const;
type Browser = (typeof BROWSERS)[number];

/** What is looked at: this PC, but in a test. */
export interface Place { readonly platform: NodeJS.Platform; readonly env: NodeJS.ProcessEnv; readonly home: string }

function isThere({ commands, app, exe, win32 }: Browser, { platform, env, home }: Place): boolean {
  if (platform === "darwin") return ["/", home].some((at) => existsSync(join(at, "Applications", `${app}.app/Contents/MacOS`, app)));
  if (platform === "win32") return ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].some((at) => env[at] && existsSync(join(env[at], win32, "Application", exe)));
  const found = commands.flatMap((name) => Bun.which(name, { PATH: env["PATH"] ?? "" }) ?? []);
  // every command of a Snap leads to the one that starts them all
  return found.some((command) => basename(realpathSync(command)) !== "snap");
}

function folderOf({ linux, darwin, win32 }: Browser, { platform, env, home }: Place): string {
  if (platform === "darwin") return join(home, "Library/Application Support", darwin);
  return platform === "win32" ? join(env["LOCALAPPDATA"] ?? "", win32, "User Data") : join(env["XDG_CONFIG_HOME"] || join(home, ".config"), linux);
}

/** Whether somebody listens at that socket. */
const answers = (path: string): Promise<boolean> => new Promise((says) => {
  const line = connect(path, () => { line.destroy(); says(true); }).once("error", () => says(false));
});

/** Whether it runs on that folder. What it has there while it runs may stay without it: on Linux and a Mac its socket tells, on Windows that nobody else may write to its lock. */
async function runs(folder: string, { platform }: Place): Promise<boolean> {
  if (platform === "win32") return await open(join(folder, "lockfile"), "r+").then((lock) => lock.close().then(() => false), (error: NodeJS.ErrnoException) => error.code !== "ENOENT");
  // where the link leads: a socket's own path may have some 100 letters at most
  return await readlink(join(folder, "SingletonSocket")).then(answers, () => false);
}

const Named = z.object({ name: z.string(), is_using_default_name: z.optional(z.boolean()), gaia_name: z.optional(z.string()), gaia_given_name: z.optional(z.string()) });
const LocalState = z.object({ profile: z.optional(z.object({ last_used: z.optional(z.string()), info_cache: z.optional(z.record(z.string(), Named)) })) });
/** Why it is turned off, if it is: a number in browsers of before. */
const Settings = z.object({ extensions: z.object({ settings: z.object({ [EXTENSION]: z.object({ disable_reasons: z.optional(z.union([z.number(), z.array(z.number())])) }) }) }) });
const read = async <Schema extends z.ZodMiniType>(schema: Schema, ...path: string[]): Promise<z.output<Schema>> => schema.parse(JSON.parse(await readFile(join(...path), "utf8")));

async function extensionIn(profile: string): Promise<Profile["extension"]> {
  // `0.7.0_0`. The next version stands beside the one before for a while
  const versions = (await readdir(join(profile, "Extensions", EXTENSION)).catch(() => [])).flatMap((name) => /^(.+)_\d+$/.exec(name)?.[1] ?? []);
  if (versions.length === 0) return undefined;
  // Linux has it in the one, a Mac and Windows in the other
  const settings = await Promise.all(["Preferences", "Secure Preferences"].map((name) => read(Settings, profile, name).then(({ extensions }) => extensions.settings[EXTENSION].disable_reasons, () => undefined)));
  if (settings.some((reasons) => typeof reasons === "number" ? reasons > 0 : reasons?.length)) return "off";
  return versions.some((version) => compareReleaseTriples(version, LEAST) !== -1) ? "on" : "old";
}

/** As Chrome shows a profile: by who is signed in there, and by its own name where nobody is; by both where somebody gave it that name, or the same one has another profile. */
function nameOf(profile: z.output<typeof Named>, all: readonly z.output<typeof Named>[]): string {
  const whose = ({ gaia_given_name: given, gaia_name: whole }: z.output<typeof Named>): string | undefined => given || whole, { name, is_using_default_name: isDefault } = profile, who = whose(profile);
  if (!who) return name;
  return name.toLowerCase() === who.toLowerCase() || isDefault && all.filter((one) => whose(one) === who).length === 1 ? who : `${who} (${name})`;
}

async function profilesIn(folder: string): Promise<Profile[] | undefined> {
  try {
    const { info_cache: all = {}, last_used: last = "" } = (await read(LocalState, folder, "Local State")).profile ?? {};
    return await Promise.all(Object.entries(all).sort(([a], [b]) => Number(b === last) - Number(a === last))
      .map(async ([id, profile]) => ({ id, name: nameOf(profile, Object.values(all)), extension: await extensionIn(join(folder, id)) })));
  } catch (error) { return (error as NodeJS.ErrnoException).code === "ENOENT" ? [] : undefined; }
}

/** What a command prints, or null where it fails or is none. */
async function printed(env: NodeJS.ProcessEnv, name: string, ...args: string[]): Promise<string | null> {
  const command = Bun.which(name, { PATH: env["PATH"] ?? "" });
  if (command === null) return null;
  const child = Bun.spawn([command, ...args], { env, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 2_000 }), text = await new Response(child.stdout).text();
  return await child.exited === 0 ? text : null;
}

/** Whether whoever has this PC is signed in at a screen of it, on which a browser of theirs can be started. */
async function hasScreen({ platform, env }: Place): Promise<boolean> {
  // the services' session has none
  if (platform === "win32") return windowsSessionId() !== 0;
  if (platform === "darwin") return await printed(env, "launchctl", "print", `gui/${process.getuid?.()}`) !== null;
  // a desktop that came after this service tells it to systemd, if to anybody
  const theirs = Object.fromEntries((await printed(env, "systemctl", "--user", "show-environment") ?? "").split("\n").map((line) => line.split(/=(.*)/s, 2)));
  for (const { DISPLAY, WAYLAND_DISPLAY: wayland, XDG_RUNTIME_DIR: folder = "" } of [env, { ...env, ...theirs }]) {
    // one of another PC, as through SSH, has a name before the colon
    const x = /^:(\d+)/.exec(DISPLAY ?? "")?.[1];
    if (x !== undefined && await answers(`/tmp/.X11-unix/X${x}`) || wayland && await answers(wayland.startsWith("/") ? wayland : join(folder, wayland))) return true;
  }
  return false;
}

/** What a person is told of them, on a device that may use this PC. */
export async function ownBrowsers(place: Place = { platform: process.platform, env: process.env, home: homedir() }): Promise<OwnBrowsers> {
  const [screen, ...browsers] = await Promise.all([hasScreen(place).catch(() => false), ...BROWSERS.filter((browser) => isThere(browser, place)).map(async (browser) => {
    const folder = folderOf(browser, place);
    return { id: browser.id, name: browser.name, runs: await runs(folder, place), profiles: await profilesIn(folder) };
  })]);
  // one that runs has found a screen, whatever this service is told of it
  return { screen: screen || browsers.some(({ runs }) => runs), browsers };
}

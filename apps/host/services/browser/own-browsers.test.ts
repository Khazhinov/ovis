import { expect, it as test } from "bun:test";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { withTempDir } from "../../../../packages/protocol/fs-test-helpers.ts";
import { ownBrowsers, type Place } from "./own-browsers.ts";

/** These PCs are made of what Windows has not, that of Windows too: scripts, sockets with a path, and a folder where a lock would be. */
const it = test.skipIf(process.platform === "win32");
const ID = "mmlmfjhmonkocbjadbfplnigmagldckm";
const put = (path: string, what: unknown = ""): void => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof what === "string" ? what : JSON.stringify(what)); };
/** A command of a PC, which prints that and ends so. */
const command = (path: string, says = "", code = 0): void => { put(path, `#!/bin/sh\ncat <<'END'\n${says}\nEND\nexit ${code}\n`); chmodSync(path, 0o755); };
/** Somebody listens there while it is looked at. */
async function listening<T>(path: string, looks: () => Promise<T>): Promise<T> {
  const server = createServer((line) => { line.destroy(); });
  await new Promise<void>((is) => { server.listen(path, is); });
  try { return await looks(); } finally { server.close(); }
}
/** A PC, and a browser's folder on it with these profiles, `last` of which was used last. `extension`: its versions, and what the settings in that file say of it. */
function pcOf(home: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv = {}) {
  const place: Place = { platform, env: { PATH: join(home, "bin"), ...env }, home };
  return {
    place, looks: () => ownBrowsers(place),
    /** Its folder is there, as a browser leaves it that was used: with whose accounts those are, too. */
    used: (folder: string, profiles: Record<string, { name: string; versions?: string[]; reasons?: number | number[]; file?: string; [more: string]: unknown }>, last?: string): void => {
      put(join(home, folder, "Local State"), { os_crypt: { encrypted_key: "a key" }, profile: { last_used: last, info_cache: Object.fromEntries(Object.entries(profiles).map(([id, its]) => [id, { user_name: "kim@example.com", ...its }])) } });
      for (const [id, { versions = [], reasons, file = "Preferences" }] of Object.entries(profiles)) {
        for (const version of versions) put(join(home, folder, id, "Extensions", ID, version, "manifest.json"));
        put(join(home, folder, id, file), { profile: { content_settings: { "https://bank.example": 1 } }, extensions: { settings: { other: { disable_reasons: [1] }, ...versions.length && { [ID]: { path: `${ID}/${versions.at(-1)}`, ...reasons !== undefined && { disable_reasons: reasons } } } } } });
      }
    },
  };
}

it("finds the browsers of whoever has a PC with Linux, which one runs, who uses it, and in which profile the extension is", () => withTempDir("ovis-own-", async (home) => {
  const { place, looks, used } = pcOf(home, "linux", { WAYLAND_DISPLAY: "wayland-7", XDG_RUNTIME_DIR: join(home, "run") }), chrome = ".config/google-chrome";
  for (const name of ["google-chrome-stable", "microsoft-edge", "snap"]) command(join(home, "bin", name));
  // it is in a box of its own, with other folders
  symlinkSync(join(home, "bin/snap"), join(home, "bin/brave"));
  used(chrome, {
    Default: { name: "Your Chrome", versions: ["0.7.0_0"], reasons: [] },
    "Profile 1": { name: "Work", versions: ["0.7.0_0"], reasons: [1] },
    "Profile 2": { name: "Old", versions: ["0.5.1_0"] },
    // it has just come: the one before goes later
    "Profile 3": { name: "New", versions: ["0.5.1_0", "0.7.0_0"] },
    "Profile 4": { name: "None" },
  }, "Profile 1");
  mkdirSync(join(home, "run"));
  symlinkSync(join(home, "run/chrome"), join(home, chrome, "SingletonSocket"));
  const own = await listening(join(home, "run/chrome"), looks);
  expect(own).toEqual({
    screen: true,
    browsers: [
      { id: "chrome", name: "Chrome", runs: true, profiles: [
        { id: "Profile 1", name: "Work", extension: "off" }, { id: "Default", name: "Your Chrome", extension: "on" }, { id: "Profile 2", name: "Old", extension: "old" }, { id: "Profile 3", name: "New", extension: "on" }, { id: "Profile 4", name: "None", extension: undefined },
      ] },
      // nobody has used it yet
      { id: "edge", name: "Edge", runs: false, profiles: [] },
    ],
  });
  // what stands beside that is told to nobody
  expect(JSON.stringify(own)).not.toMatch(/kim@|a key|bank/);
  // it was killed: all that it had there is there still. And nobody has a screen that it told of
  expect(await looks()).toMatchObject({ screen: false, browsers: [{ runs: false }, { runs: false }] });
  put(join(home, chrome, "Local State"), "{ half of i");
  expect((await looks()).browsers[0]!.profiles).toBeUndefined();
  // whoever keeps their settings elsewhere has those of the browsers there, too
  expect((await ownBrowsers({ ...place, env: { ...place.env, XDG_CONFIG_HOME: join(home, "elsewhere") } })).browsers[0]!.profiles).toEqual([]);
  expect(await ownBrowsers({ ...place, env: { PATH: "" } })).toEqual({ screen: false, browsers: [] });
}));

it("finds a screen that came after Ovis was started, as its desktop tells the services, and none that is another PC's", () => withTempDir("ovis-own-", async (home) => {
  const socket = join(home, "wayland-0"), tells = async (says: string, env: NodeJS.ProcessEnv = {}): Promise<boolean> => { command(join(home, "bin/systemctl"), says); return await listening(socket, async () => (await pcOf(home, "linux", { PATH: `${join(home, "bin")}:/usr/bin:/bin`, ...env }).looks()).screen); };
  expect(await tells(`LANG=en_US.UTF-8\nXDG_RUNTIME_DIR=${home}\nWAYLAND_DISPLAY=wayland-0`)).toBe(true);
  expect(await tells("LANG=en_US.UTF-8")).toBe(false);
  expect(await tells("", { DISPLAY: "localhost:10.0" })).toBe(false);
  expect(await tells(`XDG_RUNTIME_DIR=/run/user/1\nWAYLAND_DISPLAY=${socket}`)).toBe(true);
  // that session is over
  expect(await tells(`WAYLAND_DISPLAY=${home}/wayland-1`)).toBe(false);
}));

it("finds them on a Mac by their apps, also in somebody's own folder, and a screen where they are signed in at one", () => withTempDir("ovis-own-", async (home) => {
  const { looks, used } = pcOf(home, "darwin", { PATH: `${join(home, "bin")}:/usr/bin:/bin` });
  put(join(home, "Applications/Brave Browser.app/Contents/MacOS/Brave Browser"));
  // the settings that its system guards stand in a file of their own, and browsers of before counted the reasons
  used("Library/Application Support/BraveSoftware/Brave-Browser", { Default: { name: "Personal", versions: ["0.7.0_0"], reasons: 1, file: "Secure Preferences" } });
  command(join(home, "bin/launchctl"), "gui/501 = {}");
  // a Mac that this runs on may have others of its own
  const its = ({ browsers }: Awaited<ReturnType<typeof looks>>) => browsers.find(({ id }) => id === "brave");
  const own = await looks();
  expect([own.screen, its(own)]).toEqual([true, { id: "brave", name: "Brave", runs: false, profiles: [{ id: "Default", name: "Personal", extension: "off" }] }]);
  command(join(home, "bin/launchctl"), "Could not find domain", 113);
  expect((await looks()).screen).toBe(own.browsers.some(({ runs }) => runs));
}));

it("finds them on Windows where they are installed for all or for one, and that one runs by its lock", () => withTempDir("ovis-own-", async (home) => {
  const { looks, used } = pcOf(home, "win32", { "ProgramFiles(x86)": join(home, "x86"), LOCALAPPDATA: join(home, "local") });
  put(join(home, "x86/Microsoft/Edge/Application/msedge.exe"));
  put(join(home, "local/Google/Chrome/Application/chrome.exe"));
  used("local/Google/Chrome/User Data", { Default: { name: "Person 1", versions: ["0.7.0_0"], reasons: 0, file: "Secure Preferences" } });
  // a folder is as closed to somebody who would write to it as the lock of a browser that runs
  mkdirSync(join(home, "local/Google/Chrome/User Data/lockfile"));
  // that PC lost its power as this one ran
  put(join(home, "local/Microsoft/Edge/User Data/lockfile"));
  expect(await looks()).toEqual({ screen: true, browsers: [{ id: "chrome", name: "Chrome", runs: true, profiles: [{ id: "Default", name: "Person 1", extension: "on" }] }, { id: "edge", name: "Edge", runs: false, profiles: [] }] });
}));

it("calls a profile as Chrome does: by who is signed in, and by its own name where that is needed to tell it", () => withTempDir("ovis-own-", async (home) => {
  const { looks, used } = pcOf(home, "darwin");
  put(join(home, "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
  const names = async (...profiles: { name: string; [more: string]: unknown }[]): Promise<string[]> => { used("Library/Application Support/Google/Chrome", Object.fromEntries(profiles.map((profile, i) => [`Profile ${i}`, profile]))); return (await looks()).browsers[0]!.profiles!.map(({ name }) => name); };
  const byItself = { is_using_default_name: true };
  expect(await names({ name: "Person 1", ...byItself }, { name: "Person 2", ...byItself, gaia_name: "Kim Minsu", gaia_given_name: "Minsu" }, { name: "Shop", gaia_name: "Lee Jiwoo" }, { name: "park", gaia_given_name: "Park" })).toEqual(["Person 1", "Minsu", "Lee Jiwoo (Shop)", "Park"]);
  expect(await names({ name: "Person 1", ...byItself, gaia_given_name: "Minsu" }, { name: "Person 2", ...byItself, gaia_given_name: "Minsu" })).toEqual(["Minsu (Person 1)", "Minsu (Person 2)"]);
}));

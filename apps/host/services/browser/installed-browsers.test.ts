import { expect, it } from "bun:test";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { withTempDir } from "../../../../packages/protocol/fs-test-helpers.ts";
import { installedBrowsers, type Place } from "./installed-browsers.ts";

/** A PC of that kind, whose folders are all in `dir`, and what is found there of the programs that it has: by its own name, and where. */
function pc(dir: string, platform: NodeJS.Platform, more: NodeJS.ProcessEnv = {}) {
  const env: NodeJS.ProcessEnv = { PATH: join(dir, "bin"), HOME: join(dir, "home"), ...more }, place: Place = { platform, env, apps: join(dir, "Applications") };
  return {
    env,
    has: (...paths: string[]): void => {
      for (const path of paths) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), "#!/bin/sh\n");
        chmodSync(join(dir, path), 0o755);
      }
    },
    links: (path: string, to: string): void => { mkdirSync(dirname(join(dir, path)), { recursive: true }); symlinkSync(to, join(dir, path)); },
    found: (): string[] => installedBrowsers(place).map(({ id, name, program }) => `${id} ${name} ${program.slice(dir.length + 1)}`),
  };
}

it.skipIf(process.platform === "win32")("finds each browser of a Linux PC once, first the one that it always took, whatever name its maker gave the command", () => withTempDir("ovis-installed-", (dir) => {
  const { has, found } = pc(dir, "linux");
  expect(found()).toEqual([]);
  has("bin/brave", "bin/microsoft-edge-stable");
  expect(found()).toEqual(["edge Edge bin/microsoft-edge-stable", "brave Brave bin/brave"]);
  has("bin/microsoft-edge", "bin/brave-browser", "bin/chromium", "bin/google-chrome", "bin/google-chrome-stable");
  expect(found()).toEqual(["chrome Chrome bin/google-chrome-stable", "chromium Chromium bin/chromium", "brave Brave bin/brave-browser", "edge Edge bin/microsoft-edge"]);
}));

it.skipIf(process.platform === "win32")("takes a Snap only where nothing else is, by its command or by the script that Ubuntu has for it", () => withTempDir("ovis-installed-", (dir) => {
  const { has, links, found } = pc(dir, "linux");
  has("usr/snap");
  links("bin/chromium", join(dir, "usr/snap"));
  expect(found()).toEqual(["chromium Chromium bin/chromium"]);
  writeFileSync(join(dir, "bin/chromium-browser"), '#!/bin/sh\nexec /snap/bin/chromium "$@"\n', { mode: 0o755 });
  expect(found()).toEqual(["chromium Chromium bin/chromium-browser"]);
  has("bin/brave-browser");
  expect(found()).toEqual(["brave Brave bin/brave-browser"]);
}));

it("finds those of a Mac in the folder of all who use it, else in their own", () => withTempDir("ovis-installed-", (dir) => {
  const { has, found } = pc(dir, "darwin"), app = (name: string): string => join(`${name}.app`, "Contents/MacOS", name);
  has(join("home/Applications", app("Google Chrome")), join("Applications", app("Brave Browser")), join("home/Applications", app("Brave Browser")), join("Applications", app("Microsoft Edge")), join("Applications", app("Chromium")));
  expect(found()).toEqual([["chrome Chrome", "home/Applications", "Google Chrome"], ["chromium Chromium", "Applications", "Chromium"], ["edge Edge", "Applications", "Microsoft Edge"], ["brave Brave", "Applications", "Brave Browser"]]
    .map(([is, folder, name]) => `${is} ${join(folder!, app(name!))}`));
}));

it("finds those of a Windows PC, Brave too: of the whole PC before those of one person, Edge before a Chrome of theirs alone", () => withTempDir("ovis-installed-", (dir) => {
  const { env, has, found } = pc(dir, "win32", { ProgramFiles: join(dir, "all"), "ProgramFiles(x86)": join(dir, "all86"), LOCALAPPDATA: join(dir, "own") });
  // whoever uses the PC could put this there
  has("Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  expect(found()).toEqual([]);
  has("own/Google/Chrome/Application/chrome.exe", "all86/Microsoft/Edge/Application/msedge.exe", "own/BraveSoftware/Brave-Browser/Application/brave.exe", "own/Chromium/Application/chrome.exe");
  const others = [`brave Brave ${join("own", "BraveSoftware/Brave-Browser/Application/brave.exe")}`, `chromium Chromium ${join("own", "Chromium/Application/chrome.exe")}`];
  expect(found()).toEqual([`edge Edge ${join("all86", "Microsoft/Edge/Application/msedge.exe")}`, `chrome Chrome ${join("own", "Google/Chrome/Application/chrome.exe")}`, ...others]);
  has("all/Google/Chrome/Application/chrome.exe");
  expect(found()).toEqual([`chrome Chrome ${join("all", "Google/Chrome/Application/chrome.exe")}`, `edge Edge ${join("all86", "Microsoft/Edge/Application/msedge.exe")}`, ...others]);
  // the program of Chromium is called as that of Chrome
  env["OVIS_CHROME_PATH"] = join(dir, "own", "Chromium/Application/chrome.exe");
  expect(found()).toEqual([`named Chromium ${join("own", "Chromium/Application/chrome.exe")}`]);
}));

it.skipIf(process.platform === "win32")("has only the one that OVIS_CHROME_PATH names, by the name of its file, or of the one that a link leads to", () => withTempDir("ovis-installed-", (dir) => {
  const { env, has, links, found } = pc(dir, "linux");
  has("bin/google-chrome", "opt/msedge", "opt/browser", "opt/vivaldi.exe");
  links("opt/web", join(dir, "opt/msedge"));
  links("opt/Brave Browser", join(dir, "opt/browser"));
  const named = (path: string): string[] => { env["OVIS_CHROME_PATH"] = join(dir, path); return found(); };
  for (const [path, name] of [["bin/google-chrome", "Chrome"], ["opt/msedge", "Edge"], ["opt/web", "Edge"], ["opt/Brave Browser", "Brave"], ["opt/vivaldi.exe", "vivaldi"]] as const) expect(named(path)).toEqual([`named ${name} ${path}`]);
  // and none where that is not there
  expect(named("opt/none")).toEqual([]);
}));

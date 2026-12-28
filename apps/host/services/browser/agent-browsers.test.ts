import { expect, it, spyOn } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { withTempDir } from "../../../../packages/protocol/fs-test-helpers.ts";
import { AgentBrowsers } from "./agent-browsers.ts";
import { NotStarted } from "./controlled-page.ts";
import { fakePage } from "./page-wire.test-helpers.ts";

const COMMANDS = { chrome: "google-chrome", chromium: "chromium", edge: "microsoft-edge", brave: "brave-browser" };
const EVENTS = { onFrame: () => undefined, onExit: () => undefined };

/** A PC that has some of them, and Ovis there: its browsers do not run, and say only how they would. */
interface Pc {
  state: string;
  /** Where it keeps what was chosen. */
  file: string;
  env: NodeJS.ProcessEnv;
  /** It has these from now on, and no other. */
  has: (...ids: (keyof typeof COMMANDS)[]) => void;
  /** Ovis, started anew. */
  ovis: () => AgentBrowsers;
  /** Where the next page opens: in which browser and which folder, and whether that is to be told as a new one. */
  opens: (ovis: AgentBrowsers) => Promise<string>;
  /** How many programs it has had for its browsers until now. */
  programs: () => number;
  /** That folder is a profile that some browser has had, which keeps that of itself there. */
  had: (folder: string, state?: object) => void;
}
function withPc(run: (pc: Pc) => Promise<void>): Promise<void> {
  return withTempDir("ovis-browsers-", async (dir) => {
    const bin = join(dir, "bin"), state = join(dir, "state"), env: NodeJS.ProcessEnv = { PATH: bin };
    let last = "", programs = 0;
    mkdirSync(state);
    await run({
      state, env, file: join(state, "agent-browser.json"), programs: () => programs,
      has(...ids) {
        rmSync(bin, { recursive: true, force: true });
        mkdirSync(bin);
        for (const id of ids) writeFileSync(join(bin, COMMANDS[id]), "", { mode: 0o755 });
      },
      ovis: () => new AgentBrowsers(state, { platform: "linux", env, apps: "" }, (starts) => {
        programs += 1;
        return {
          openPage: async () => {
            const its = starts();
            if (!its) throw new Error("none is there");
            last = `${its.name} ${basename(its.profile)}${its.anew ? " anew" : ""}`;
            expect(its.program).toBe(env["OVIS_CHROME_PATH"] ?? join(bin, COMMANDS[its.name.toLowerCase() as keyof typeof COMMANDS]));
            // as it does when it runs there
            mkdirSync(its.profile, { recursive: true });
            return fakePage("about:blank", () => undefined, { browser: its.name });
          },
        };
      }),
      async opens(ovis) {
        const { browser } = await ovis.openPage(EVENTS);
        expect(last).toStartWith(browser);
        return last;
      },
      had(folder, its = {}) {
        mkdirSync(join(state, folder), { recursive: true });
        writeFileSync(join(state, folder, "Local State"), JSON.stringify(its));
      },
    });
  });
}
const none = (): number => 0;

it.skipIf(process.platform === "win32")("opens pages in the one that the PC took first, or in the one that somebody chose, each on a profile of its own, also after a new start", () => withPc(async ({ has, ovis, opens, programs, state }) => {
  has("chrome", "brave");
  const first = ovis();
  expect(first.choice(none)).toEqual({ browsers: [{ id: "chrome", name: "Chrome", pages: 0 }, { id: "brave", name: "Brave", pages: 0 }], chosen: null, auto: "chrome", opens: "chrome" });
  // to look at it changes nothing
  expect([first.opens(), readdirSync(state)]).toEqual(["Chrome", []]);
  expect(await opens(first)).toBe("Chrome agent-browser");
  expect(first.choose("brave")).toBe(true);
  expect([first.opens(), await opens(first)]).toEqual(["Brave", "Brave agent-browser-brave"]);
  // two of them would write into the same profile
  expect([await opens(first), first.choose(null), await opens(first), first.choose("brave"), programs()]).toEqual(["Brave agent-browser-brave", true, "Chrome agent-browser", true, 2]);
  expect(first.choice((name) => name === "Chrome" ? 2 : 1)).toMatchObject({ browsers: [{ id: "chrome", pages: 2 }, { id: "brave", pages: 1 }], chosen: "brave", auto: "chrome", opens: "brave" });
  const second = ovis();
  expect(await opens(second)).toBe("Brave agent-browser-brave");
  // one that is not there, or that nobody knows
  expect([second.choose("edge"), second.choose("another"), second.opens()]).toEqual([false, false, "Brave"]);
  expect(second.choose(null)).toBe(true);
  expect(await opens(second)).toBe("Chrome agent-browser");
}));

it.skipIf(process.platform === "win32")("stays with the first one, and its profile, though another is installed later that it would have taken before that", () => withPc(async ({ has, ovis, opens }) => {
  has("brave");
  const pc = ovis();
  expect(await opens(pc)).toBe("Brave agent-browser");
  has("chrome", "brave");
  expect([await opens(pc), await opens(ovis())]).toEqual(["Brave agent-browser", "Brave agent-browser"]);
  expect(pc.choice(none)).toMatchObject({ auto: "brave", opens: "brave" });
  expect(pc.choose("chrome")).toBe(true);
  expect(await opens(pc)).toBe("Chrome agent-browser-chrome");
}));

it.skipIf(process.platform === "win32")("goes to one that is there when the chosen one or the first is gone, says so, and comes back to it", () => withPc(async ({ has, had, ovis, opens }) => {
  has("chrome", "chromium", "brave");
  const pc = ovis();
  pc.choose("brave");
  await opens(pc);
  has("chrome", "chromium");
  expect(await opens(pc)).toBe("Chrome agent-browser");
  expect(pc.choice(none)).toEqual({ browsers: [{ id: "chrome", name: "Chrome", pages: 0 }, { id: "chromium", name: "Chromium", pages: 0 }, { id: "brave", name: "Brave", gone: true }], chosen: "brave", auto: "chrome", opens: "chrome" });
  // the first one gone as well: whoever had signed in to sites there has nobody chosen this
  had("agent-browser");
  has("chromium");
  expect(await opens(pc)).toBe("Chromium agent-browser-chromium anew");
  has("chrome", "chromium");
  expect(await opens(pc)).toBe("Chrome agent-browser");
  has("brave", "chrome");
  expect(await opens(pc)).toBe("Brave agent-browser-brave");
  has();
  expect(pc.choice(none)).toEqual({ browsers: [{ id: "brave", name: "Brave", gone: true }], chosen: "brave", auto: null, opens: null });
  expect(pc.opens()).toBeUndefined();
  await expect(opens(pc)).rejects.toThrow("none is there");
  // one that comes then is found
  has("brave");
  expect(await opens(pc)).toBe("Brave agent-browser-brave");
}));

it.skipIf(process.platform === "win32")("tries one that does not start once for each page, and has no other take its place", () => withPc(async ({ env, has, state }) => {
  has("chrome", "brave");
  const tried: string[] = [], pc = new AgentBrowsers(state, { platform: "linux", env, apps: "" }, (starts) => ({
    openPage: async () => {
      const { name } = starts()!;
      tried.push(name);
      throw new NotStarted(name, "it ended at once");
    },
  }));
  pc.choose("brave");
  for (const pages of [1, 2]) {
    await expect(pc.openPage(EVENTS)).rejects.toThrow("Brave did not start: it ended at once");
    expect(tried).toEqual(Array.from({ length: pages }, () => "Brave"));
  }
  expect([pc.opens(), pc.choice(none).chosen]).toEqual(["Brave", "brave"]);
  // a person has another one
  pc.choose("chrome");
  await expect(pc.openPage(EVENTS)).rejects.toThrow("Chrome did not start");
}));

it.skipIf(process.platform === "win32")("has Edge on a folder of its own, and nobody on the one that Edge had, also once that is deleted; and it is told as new to whoever did not choose it", () => withPc(async ({ has, had, ovis, opens, state }) => {
  const again = (): void => { for (const name of readdirSync(state)) rmSync(join(state, name), { recursive: true }); };
  has("edge");
  expect(await opens(ovis())).toBe("Edge agent-browser-edge");
  // from before there was a choice: whose the folder was, by what its browser keeps of itself there, and who comes now
  for (const [its, id, now] of [[{ edge: {} }, "edge", "Edge agent-browser-edge"], [{ browser: {} }, "edge", "Edge agent-browser-edge"], [{ edge: {} }, "chrome", "Chrome agent-browser-chrome"]] as const) {
    again();
    had("agent-browser", its);
    has(id);
    expect([await opens(ovis()), await opens(ovis())]).toEqual([`${now} anew`, `${now} anew`]);
    rmSync(join(state, "agent-browser"), { recursive: true });
    expect(await opens(ovis())).toBe(now);
  }
  again();
  had("agent-browser", { edge: {} });
  has("chrome", "edge");
  const pc = ovis();
  pc.choose("chrome");
  expect(await opens(pc)).toBe("Chrome agent-browser-chrome");
  // one that is not Edge's stays whose it is, whatever stands there
  for (const text of ['{"browser":{}}', "damaged", "null"]) {
    again();
    had("agent-browser");
    writeFileSync(join(state, "agent-browser", "Local State"), text);
    expect(await opens(ovis())).toBe("Chrome agent-browser");
  }
}));

it.skipIf(process.platform === "win32")("has nobody choose where OVIS_CHROME_PATH names one, which takes over the folder of no other, and the PC goes on as before once it names none", () => withPc(async ({ has, had, ovis, opens, env, state }) => {
  const path = join(state, "..", "my browser"), named = async (): Promise<string> => { const pc = ovis(); expect([pc.choose("chrome"), pc.choose(null)]).toEqual([false, false]); expect(pc.choice(none)).toEqual({ browsers: [], chosen: null, auto: null, opens: null, fixed: env["OVIS_CHROME_PATH"]! }); return opens(pc); };
  has("chrome", "brave");
  writeFileSync(path, "", { mode: 0o755 });
  // the folder is whose it was before there was a choice, and the first one's once the PC has taken one: also where that is named itself
  env["OVIS_CHROME_PATH"] = path;
  expect(await named()).toBe("my browser agent-browser");
  delete env["OVIS_CHROME_PATH"];
  expect(await opens(ovis())).toBe("Chrome agent-browser");
  for (const [program, now] of [[path, "my browser agent-browser-my browser"], [join(env["PATH"]!, "brave-browser"), "Brave agent-browser-brave"], [join(env["PATH"]!, "google-chrome"), "Chrome agent-browser"]] as const) {
    env["OVIS_CHROME_PATH"] = program;
    expect(await named()).toBe(now);
  }
  delete env["OVIS_CHROME_PATH"];
  expect(await opens(ovis())).toBe("Chrome agent-browser");
  const between = ovis();
  between.choose("brave");
  await opens(between);
  env["OVIS_CHROME_PATH"] = join(env["PATH"]!, "brave-browser");
  expect(await named()).toBe("Brave agent-browser-brave");
  had("agent-browser", { edge: {} });
  env["OVIS_CHROME_PATH"] = path;
  expect(await named()).toBe("my browser agent-browser-my browser anew");
  delete env["OVIS_CHROME_PATH"];
  expect(await opens(ovis())).toBe("Brave agent-browser-brave");
}));

it.skipIf(process.platform === "win32")("writes once which one is the first, leaves there what it does not know, and says no more of it than what somebody chooses", () => withPc(async ({ has, ovis, opens, file }) => {
  const kept = (): unknown => JSON.parse(readFileSync(file, "utf8"));
  has("chrome", "brave");
  const pc = ovis();
  await opens(pc);
  expect(kept()).toEqual({ first: "chrome" });
  writeFileSync(file, '{"first":"chrome","chosen":"brave","of a newer Ovis":1}');
  await opens(pc);
  expect(kept()).toEqual({ first: "chrome", chosen: "brave", "of a newer Ovis": 1 });
  expect([await opens(ovis()), ovis().choose(null), kept()]).toEqual(["Brave agent-browser-brave", true, { first: "chrome", chosen: null, "of a newer Ovis": 1 }]);
}));

it.skipIf(process.platform === "win32")("keeps no choice that cannot be written, but opens pages; and one that cannot be read is put aside and made anew", () => withPc(async ({ has, ovis, opens, file }) => {
  const warned = spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    has("chrome", "brave");
    writeFileSync(file, "damaged");
    // where that cannot be put aside nothing is written
    mkdirSync(`${file}.bad`);
    const pc = ovis();
    expect(await opens(pc)).toBe("Chrome agent-browser");
    expect(warned).toHaveBeenCalledTimes(1);
    expect(() => pc.choose("brave")).toThrow();
    expect([await opens(pc), readFileSync(file, "utf8")]).toEqual(["Chrome agent-browser", "damaged"]);
    rmSync(`${file}.bad`, { recursive: true });
    expect(pc.choose("brave")).toBe(true);
    expect([await opens(ovis()), pc.choose(null), await opens(ovis()), readFileSync(`${file}.bad`, "utf8")]).toEqual(["Brave agent-browser-brave", true, "Chrome agent-browser", "damaged"]);
    // nor does what is no file there hold up Ovis as that starts
    for (const one of [file, `${file}.bad`]) rmSync(one);
    mkdirSync(file);
    expect([ovis().choose("brave"), await opens(ovis())]).toEqual([true, "Brave agent-browser-brave"]);
  } finally { warned.mockRestore(); }
}));

it.skipIf(process.platform === "win32")("looks for browsers once a minute for a panel, and at once where a page opens or somebody is about to choose", () => withPc(async ({ has, ovis }) => {
  has("chrome");
  const pc = ovis();
  expect(pc.opens()).toBe("Chrome");
  has("brave");
  expect(pc.opens()).toBe("Chrome");
  const now = Date.now(), clock = spyOn(Date, "now").mockImplementation(() => now + 61_000);
  try { expect(pc.opens()).toBe("Brave"); } finally { clock.mockRestore(); }
  has("chrome");
  expect(pc.choice(none).browsers.map(({ name }) => name)).toEqual(["Chrome"]);
}));

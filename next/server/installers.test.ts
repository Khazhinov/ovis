import { expect, it, spyOn } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { homedir } from "../agents/homes.ts";
import type { Pane } from "../protocol/v1.ts";
import { createNext } from "./index.ts";
import { Installers } from "./installers.ts";
import type { Reading, Runtime } from "./runtime.ts";

const HOME = process.platform === "win32" ? "USERPROFILE" : "HOME";
type Tab = [name: string | null, ...panes: string[]];
/** Workspaces by their names, each with its tabs. Every shell stands in `folder`, and `agent` is the pane that has one. */
const readingOf = (workspaces: Record<string, Tab[]>, folder: string | undefined, agent?: string): Reading => ({
  version: "1", marks: new Map(),
  workspaces: Object.entries(workspaces).map(([name, tabs]) => ({ kind: "workspace", id: name, name, panes: tabs.flatMap(([, ...panes]) => panes), tabs: tabs.map((_, at) => `${name}:${at}`) })),
  tabs: Object.entries(workspaces).flatMap(([workspace, tabs]) => tabs.map(([name, first, second]) => ({ kind: "tab" as const, id: `${workspace}:${name}`, name, shape: second ? { split: "right" as const, share: .5, first: { pane: first! }, second: { pane: second } } : { pane: first! }, alone: null }))),
  panes: Object.values(workspaces).flat().flatMap(([, ...panes]) => panes).map((id) => ({ kind: "pane", id, agent: id === agent ? { id: "claude", name: "Claude Code" } : null, status: "idle", given: null, titled: null, terminal: id, folder: "/tmp/of-the-installer", ...folder !== undefined && { shellIn: folder } })),
});
/** `installers`: what has read the same PC before. */
const has = (workspaces: Record<string, Tab[]>, folder: string | undefined, agent?: string, installers = new Installers()): [pane: string, agent: string][] => [...installers.of(readingOf(workspaces, folder, agent))];

it("knows a terminal as an installer's only while it is as that left it", () => {
  const had = process.env[HOME], root = realpathSync(mkdtempSync(join(tmpdir(), "next-installers-"))), home = process.env[HOME] = join(root, "me");
  try {
    // in a workspace of its own on a new PC, and else in a tab of the first one
    expect(has({ "Install Claude Code": [[null, "a"]] }, home)).toEqual([["a", "claude"]]);
    expect(has({ shop: [["notes", "a"], ["Install Codex", "b"]] }, home)).toEqual([["b", "codex"]]);
    // another one comes into the workspace of the first, or that is tried again
    expect(has({ "Install Claude Code": [[null, "a"], ["Install Codex", "b"], ["Install Claude Code", "c"]] }, home)).toEqual([["b", "codex"], ["c", "claude"], ["a", "claude"]]);
    expect(has({ "Install Claude Code": [[null, "a"], ["Install Codex", "b"], [null, "c"]] }, home)).toEqual([["b", "codex"]]);
    expect(has({ "Install Claude Code": [[null, "a"]] }, undefined)).toEqual([["a", "claude"]]);
    // an agent runs in it, another terminal stands beside it or in another tab of its workspace, or its shell is elsewhere
    expect(has({ "Install Claude Code": [[null, "a"]] }, home, "a")).toEqual([]);
    expect(has({ shop: [["Install Codex", "a", "b"]] }, home)).toEqual([]);
    expect(has({ "Install Claude Code": [[null, "a"], [null, "b"]] }, home)).toEqual([]);
    expect(has({ "Install Claude Code": [[null, "a"]] }, join(home, "shop"))).toEqual([]);
    // names that somebody gave
    for (const name of ["Install notes", "Install", "install claude code", "Install Claude Code 2", "Installer"]) expect(has({ [name]: [[name, "a"]] }, home)).toEqual([]);
    // the home folder may be a link, and a shell stands where that leads
    symlinkSync(root, process.env[HOME] = join(root, "link"), "junction");
    for (const folder of [root, process.env[HOME]]) expect(has({ "Install Claude Code": [[null, "a"]] }, folder)).toEqual([["a", "claude"]]);
  } finally {
    if (had === undefined) delete process.env[HOME]; else process.env[HOME] = had;
    rmSync(root, { recursive: true, force: true });
  }
});

it("takes no terminal for an installer's that came into its workspace later, whatever is closed there", () => {
  const home = homedir(), installers = new Installers(), now = (...tabs: Tab[]) => has(tabs.length > 0 ? { "Install Claude Code": tabs } : {}, home, undefined, installers);
  expect(now([null, "a"])).toEqual([["a", "claude"]]);
  // somebody opens one beside it, and closes that of the installer
  expect(now([null, "a"], [null, "mine"])).toEqual([]);
  expect(now([null, "mine"])).toEqual([]);
  // beside another installer's too
  expect(now([null, "a"], ["Install Codex", "b"])).toEqual([["b", "codex"], ["a", "claude"]]);
  expect(now(["Install Codex", "b"])).toEqual([["b", "codex"]]);
  expect(now(["Install Codex", "b"], [null, "mine"])).toEqual([["b", "codex"]]);
  // a runtime gives a number again: what is opened once that is gone is another one
  expect(now()).toEqual([]);
  expect(now([null, "c"])).toEqual([["c", "claude"]]);
  // whose it is cannot be told where several stood there from the first
  expect(now()).toEqual([]);
  expect(now([null, "a"], [null, "mine"])).toEqual([]);
  expect(now([null, "mine"])).toEqual([]);
  // nor into the tab that has its name
  expect(now()).toEqual([]);
  expect(now(["Install Codex", "b"])).toEqual([["b", "codex"]]);
  expect(now(["Install Codex", "b", "mine"])).toEqual([]);
  expect(now(["Install Codex", "mine"])).toEqual([]);
});

it("writes that down once it can again, and tells of it once", () => {
  const folder = mkdtempSync(join(tmpdir(), "installers-")), file = join(folder, "new", "next-installers.json"), installers = new Installers(file), warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    const now = () => has({ "Install Claude Code": [[null, "a"]] }, homedir(), undefined, installers);
    expect([now(), now()]).toEqual([[["a", "claude"]], [["a", "claude"]]]);
    mkdirSync(join(folder, "new"));
    now();
    expect([warn.mock.calls.length, existsSync(file)]).toEqual([1, true]);
  } finally { warn.mockRestore(); rmSync(folder, { recursive: true, force: true }); }
});

it("knows after a restart which terminal was the installer's, and goes by the first reading where nobody can tell", async () => {
  const folder = mkdtempSync(join(tmpdir(), "installers-")), file = join(folder, "next-installers.json"), home = homedir(), of = (...tabs: Tab[]) => ({ "Install Claude Code": tabs });
  try {
    // each time by another Ovis
    const now = (...tabs: Tab[]) => has(of(...tabs), home, undefined, new Installers(file));
    expect([now([null, "a"]), now([null, "a"], [null, "mine"]), now([null, "mine"]), now([null, "a"])]).toEqual([[["a", "claude"]], [], [], [["a", "claude"]]]);
    for (const broken of ["", "null", "[", "7"]) {
      writeFileSync(file, broken);
      expect([broken, now([null, "b"])]).toEqual([broken, [["b", "claude"]]]);
    }
    // a whole one keeps it in its own folder
    const told = async (...tabs: Tab[]): Promise<(string | undefined)[]> => {
      const next = createNext({ kind: "herdr", read: async () => readingOf(of(...tabs), home) } as unknown as Runtime, folder), reader = (await next.fetch(new Request("http://pc/v1/events")))!.body!.getReader();
      let text = "";
      while (!text.includes("\n\n")) text += new TextDecoder().decode((await reader.read()).value);
      await reader.cancel();
      await next.stop();
      return (JSON.parse(text.slice("data: ".length)) as { entities: Pane[] }).entities.flatMap((one) => one.kind === "pane" ? [one.installs] : []);
    };
    expect([await told([null, "b"]), await told([null, "b"], [null, "mine"]), await told([null, "mine"])]).toEqual([["claude"], [undefined, undefined], [undefined]]);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

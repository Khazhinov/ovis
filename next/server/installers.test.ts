import { expect, it } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { homedir } from "../agents/homes.ts";
import { Installers } from "./installers.ts";
import type { Reading } from "./runtime.ts";

const HOME = process.platform === "win32" ? "USERPROFILE" : "HOME";
type Tab = [name: string | null, ...panes: string[]];
/** Workspaces by their names, each with its tabs. Every shell stands in `folder`, and `agent` is the pane that has one. `installers`: what has read the same PC before. */
const has = (workspaces: Record<string, Tab[]>, folder: string | undefined, agent?: string, installers = new Installers()): [pane: string, agent: string][] => [...installers.of({
  workspaces: Object.entries(workspaces).map(([name, tabs]) => ({ kind: "workspace", id: name, name, panes: tabs.flatMap(([, ...panes]) => panes), tabs: tabs.map((_, at) => `${name}:${at}`) })),
  tabs: Object.entries(workspaces).flatMap(([workspace, tabs]) => tabs.map(([name, first, second]) => ({ kind: "tab" as const, id: `${workspace}:${name}`, name, shape: second ? { split: "right" as const, share: .5, first: { pane: first! }, second: { pane: second } } : { pane: first! }, alone: null }))),
  panes: Object.values(workspaces).flat().flatMap(([, ...panes]) => panes).map((id) => ({ kind: "pane", id, agent: id === agent ? { id: "claude", name: "Claude Code" } : null, status: "idle", given: null, titled: null, terminal: id, folder: "/tmp/of-the-installer", ...folder !== undefined && { shellIn: folder } })),
} satisfies Pick<Reading, "workspaces" | "tabs" | "panes">)];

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
});

import { readFileSync, realpathSync } from "node:fs";
import { relative } from "node:path";
import { homedir } from "../agents/homes.ts";
import { AGENT_DISPLAY_NAMES } from "../protocol/settings-agents.ts";
import { panesIn } from "../protocol/shape.ts";
import { writePrivate } from "./private.ts";
import type { Reading } from "./runtime.ts";

/** What the host calls the tab it opens for an agent's own installer, or the workspace, where there was none for that (apps/host/panes/agent-catalog-install.ts), and the agent. */
const NAMES: ReadonlyMap<string, string> = new Map(Object.entries(AGENT_DISPLAY_NAMES).map(([agent, name]) => [`Install ${name}`, agent]));
/** The home folder may be a link, and a shell may stand where that leads. */
function isHome(folder: string): boolean {
  const home = homedir(), real = (): string => { try { return realpathSync(home); } catch { return home; } };
  return relative(home, folder) === "" || relative(real(), folder) === "";
}

/**
 * The terminals that are as an agent's own installer left them, each with that agent: alone in what was opened for it,
 * no agent in them, and the shell where it was opened. Whoever puts another one beside it, starts an agent in it or goes
 * elsewhere with it works there.
 */
export class Installers {
  /** By the workspace that was opened for one, the terminal that stood alone in it as it was read first; null for none. What comes into it later is somebody's own, also once that one is closed. */
  #first = new Map<string, string | null>();

  /** `file` keeps that over a restart; null keeps it only while this runs. */
  constructor(private readonly file: string | null = null) {
    if (file) try { this.#first = new Map(Object.entries(JSON.parse(readFileSync(file, "utf8")) as Record<string, string | null>)); } catch { /* none yet */ }
  }

  of({ workspaces, tabs, panes }: Pick<Reading, "workspaces" | "tabs" | "panes">): ReadonlyMap<string, string> {
    const alone = new Map(tabs.flatMap(({ name, shape }) => { const agent = NAMES.get(name ?? ""), [pane, ...others] = panesIn(shape); return agent !== undefined && others.length === 0 ? [[pane!, agent] as const] : []; }));
    // the workspace that was opened for the first one has the tabs of those after it too
    const opened = workspaces.flatMap(({ id, name, panes }) => { const agent = NAMES.get(name); return agent === undefined ? [] : [{ id, agent, own: panes.filter((pane) => !alone.has(pane)) }]; });
    const kept = this.#asText();
    for (const id of this.#first.keys()) if (!opened.some((one) => one.id === id)) this.#first.delete(id);
    for (const { id, agent, own } of opened) {
      const pane = own.length === 1 ? own[0]! : null;
      if (!this.#first.has(id)) this.#first.set(id, pane);
      if (pane !== null && this.#first.get(id) === pane) alone.set(pane, agent);
    }
    if (this.file && this.#asText() !== kept) try { writePrivate(this.file, this.#asText()); } catch (error) { console.warn(error); }
    for (const { id, agent, shellIn } of alone.size > 0 ? panes : []) if (agent || (shellIn !== undefined && !isHome(shellIn))) alone.delete(id);
    return alone;
  }

  #asText(): string { return JSON.stringify(Object.fromEntries(this.#first)); }
}

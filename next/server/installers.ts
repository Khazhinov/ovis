import { realpathSync } from "node:fs";
import { relative } from "node:path";
import { homedir } from "../agents/homes.ts";
import { AGENT_DISPLAY_NAMES } from "../protocol/settings-agents.ts";
import { panesIn } from "../protocol/shape.ts";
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
export function installersOf({ workspaces, tabs, panes }: Pick<Reading, "workspaces" | "tabs" | "panes">): ReadonlyMap<string, string> {
  const alone = new Map<string, string>();
  // the workspace that was opened for the first one has the tabs of those after it too
  for (const { name, panes } of [...tabs.map(({ name, shape }) => ({ name, panes: panesIn(shape) })), ...workspaces]) {
    const agent = NAMES.get(name ?? ""), [pane, ...others] = panes.filter((id) => !alone.has(id));
    if (agent !== undefined && pane !== undefined && others.length === 0) alone.set(pane, agent);
  }
  for (const { id, agent, shellIn } of alone.size > 0 ? panes : []) if (agent || (shellIn !== undefined && !isHome(shellIn))) alone.delete(id);
  return alone;
}

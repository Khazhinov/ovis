import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen } from "lucide-react";
import type { HerdrMods, SpaceFolder } from "../../../../packages/protocol/herdr-mods.ts";
import { apiFetch } from "../lib/host.ts";
import "./HerdrMods.css";

const empty: HerdrMods = { groups: [], limits: [], left: false };
export const Mods = createContext(empty);

export function useHostMods(enabled: boolean) {
  const [data, setData] = useState(empty);
  useEffect(() => {
    if (!enabled) { setData(empty); return; }
    const busy = new Set<string>();
    const controller = new AbortController();
    const refresh = async (part: "groups" | "limits") => {
      if (document.hidden || busy.has(part)) return;
      busy.add(part);
      let next = empty;
      try {
        const response = await apiFetch("/api/herdr-ui?mods=" + part, { cache: "no-store", signal: controller.signal });
        const data = response.ok ? await response.json() : null;
        if (Array.isArray(data?.groups) && Array.isArray(data?.limits)) next = data;
      } catch { /* A missing mod only affects its own section. */ }
      busy.delete(part);
      if (!controller.signal.aborted) setData((previous) => part === "groups"
        ? { ...previous, groups: next.groups }
        : { ...previous, limits: next.limits, left: next.left });
    };
    const update = () => { void refresh("groups"); void refresh("limits"); };
    update();
    const timer = setInterval(update, 10000);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled]);
  return enabled ? data : empty;
}

const names: Record<string, string> = { codex: "Codex", claude: "Claude", antigravity: "Agy", opencode: "OpenCode", gemini: "Gemini" };
export function AgentLimits() {
  const { limits, left } = useContext(Mods);
  if (!limits.length) return null;
  return <details className="host-limits" open>
    <summary>Limits · {left ? "remaining" : "used"}</summary>
    {limits.map((row, index) => <div className="host-meter" key={index} data-stale={row.stale || undefined}>
      <strong>{Object.hasOwn(names, row.agent) ? names[row.agent] : row.agent} {row.label}{row.credits > 0 && " +" + row.credits}</strong>
      {row.text && <span>{row.text}</span>}
      {row.windows.map((w, i) => {
        const value = w.used === null ? null : Math.round(left ? 100 - w.used : w.used);
        const reset = w.reset && w.reset * 1000 > Date.now() ? new Date(w.reset * 1000) : null;
        return <span key={i} title={reset?.toLocaleString()}>
          {w.name} <b>{value === null ? "?" : value + "%"}</b>
          {value !== null && <i><i style={{ width: Math.max(0, Math.min(100, value)) + "%", background: (w.used ?? 0) >= 90 ? "#ee816d" : (w.used ?? 0) >= 70 ? "#dca844" : "#56b99e" }} /></i>}
          {reset && <small>{reset.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small>}
        </span>;
      })}
    </div>)}
  </details>;
}

type Space = { workspace_id: string; agent_status: string };
type Group = { workspace: Space; children: readonly Space[] };
type Heading = { folder: SpaceFolder; depth: number; count: number; status: string; open: boolean };
const priority = ["blocked", "done", "working", "idle"];

export function groupSpaces<T extends Group>(groups: SpaceFolder[], rows: T[], folded: Map<string, boolean>, filtering: boolean) {
  const remaining = new Map(rows.map((row) => [row.workspace.workspace_id, row]));
  const visited = new Set<string>();
  function visit(folder: SpaceFolder, depth: number): { entries: (Heading | T)[]; spaces: Space[] } {
    if (visited.has(folder.id) || depth > 32) return { entries: [], spaces: [] };
    visited.add(folder.id);
    const own: T[] = [];
    for (const id of folder.spaces) {
      const row = remaining.get(id);
      if (row) { own.push(row); remaining.delete(id); }
    }
    const nested = groups.filter((g) => g.parent === folder.id).map((g) => visit(g, depth + 1));
    const spaces = [...own.flatMap((row) => [row.workspace, ...row.children]), ...nested.flatMap((child) => child.spaces)];
    if (!spaces.length) return { entries: [], spaces };
    const open = filtering || !(folded.get(folder.id) ?? folder.folded);
    const status = priority.find((state) => spaces.some((s) => s.agent_status === state)) ?? "unknown";
    const heading = { folder, depth, count: spaces.length, status, open };
    return { entries: open ? [heading, ...nested.flatMap((child) => child.entries), ...own] : [heading], spaces };
  }
  const entries = groups.filter((g) => !g.parent).flatMap((g) => visit(g, 0).entries);
  return [...entries, ...remaining.values()];
}

export function folderButton(entry: Heading, toggle: (id: string, open: boolean) => void, filtering: boolean): ReactNode {
  const { folder, depth, count, status, open } = entry;
  const Caret = open ? ChevronDown : ChevronRight;
  const Icon = open ? FolderOpen : Folder;
  return <li key={"folder-" + folder.id}>
    <button className="host-folder" type="button" style={{ paddingInlineStart: Math.min(depth, 4) * 12 + 4 }}
      aria-expanded={open} disabled={filtering} onClick={() => toggle(folder.id, open)}>
      <Caret size={15} /><Icon size={16} /><strong>{folder.name}</strong>
      <span data-status={status} aria-label={status} title={status} role="img" />{count}
    </button>
  </li>;
}

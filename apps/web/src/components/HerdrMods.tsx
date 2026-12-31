import { sidebarAgents } from "../../../../packages/protocol/agent-roster.ts";
import type { SessionSnapshot } from "../../../../packages/protocol/protocol.ts";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Gauge, Star } from "lucide-react";
import type { HerdrMods, SpaceFolder } from "../../../../packages/protocol/herdr-mods.ts";
import { apiFetch } from "../lib/host.ts";
import { AgentMark } from "./AgentMark.tsx";
import "./HerdrMods.css";

const empty: HerdrMods = { groups: [], limits: [], left: false };
export const Mods = createContext<HerdrMods & { toggleFavorite?: (id: string, on: boolean) => void }>(empty);

export function useHostMods(enabled: boolean) {
  const version = useRef(0);
  const [data, setData] = useState(empty);
  useLayoutEffect(() => {
    if (!enabled) { setData(empty); return; }
    const busy = new Set<string>();
    const controller = new AbortController();
    const refresh = async (part: "groups" | "limits") => {
      if (document.hidden || busy.has(part)) return;
      busy.add(part);
      const start = version.current;
      let next = empty;
      try {
        const response = await apiFetch("/api/herdr-ui?mods=" + part, { priority: "high", cache: "no-store", signal: controller.signal });
        const data = response.ok ? await response.json() : null;
        if (Array.isArray(data?.groups) && Array.isArray(data?.limits)) next = data;
      } catch { /* A missing mod only affects its own section. */ }
      busy.delete(part);
      if (!controller.signal.aborted) setData((previous) => part === "groups"
        ? { ...previous, groups: next.groups, favorites: start === version.current ? next.favorites : previous.favorites }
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
  const toggleFavorite = async (id: string, on: boolean) => {
    try {
      const response = await apiFetch("/api/herdr-ui?favorite=" + encodeURIComponent(id) + "&on=" + Number(on),
        { method: "POST", headers: { "x-herdr-machine": "1" } });
      if (!response.ok) throw new Error();
      version.current++;
      setData((prev) => {
        if (!prev.favorites) return prev;
        const ids = new Set(prev.favorites);
        if (on) ids.add(id);
        else ids.delete(id);
        return { ...prev, favorites: [...ids] };
      });
    } catch { window.alert("Could not update favorites. Check the host connection."); }
  };
  return enabled ? { ...data, toggleFavorite } : empty;
}

export function folderPath(groups: SpaceFolder[], id: string) {
  const path: string[] = [];
  const seen = new Set<string>();
  let group = groups.find((g) => g.spaces.includes(id));
  while (group && !seen.has(group.id)) {
    seen.add(group.id);
    path.unshift(group.name);
    const parent = group.parent;
    group = parent ? groups.find((g) => g.id === parent) : undefined;
  }
  return path.join(" › ");
}

export function FavoritesButton({ snapshot, onSelect, className }: {
  snapshot: SessionSnapshot | null; onSelect: (id: string) => void; className: string;
}) {
  const { favorites, groups, toggleFavorite } = useContext(Mods);
  const panel = useId();
  if (!favorites) return null;
  const rows = sidebarAgents(snapshot).filter(({ pane }) => favorites.includes(pane.pane_id));
  return <>
    <button type="button" className={`icon-button host-star ${className}`} popoverTarget={panel}
      aria-label="Favorite agents" title="Favorite agents"><Star aria-hidden="true" fill={rows.length ? "currentColor" : "none"} /></button>
    <div id={panel} className="host-favorites-panel" popover="auto" role="region" aria-label="Favorite agents">
      <h2>Favorite agents · {rows.length}</h2>
      {!rows.length && <p>Open the ••• menu on an agent or right-click it and choose Add to favorites.</p>}
      {rows.map(({ pane, workspace, agent, canonicalAgent }) => {
        const name = agent?.title?.trim() || pane.title || canonicalAgent || pane.pane_id;
        const path = [folderPath(groups, workspace.workspace_id), workspace.label].filter(Boolean).join(" › ");
        return <div key={pane.pane_id}>
          <button type="button" onClick={() => { document.getElementById(panel)?.hidePopover(); onSelect(pane.pane_id); }}>
            <AgentMark agent={canonicalAgent ?? "terminal"} size={18} />
            <span><strong>{name}</strong><small>{path}</small></span>
          </button>
          <button className="host-star" type="button" aria-label={"Remove from favorites: " + name}
            onClick={() => toggleFavorite?.(pane.pane_id, false)}><Star size={17} fill="currentColor" /></button>
        </div>;
      })}
    </div>
  </>;
}

const names: Record<string, string> = { codex: "Codex", claude: "Claude", antigravity: "Agy", opencode: "OpenCode", gemini: "Gemini" };
const resetDate = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const resetTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

export function LimitsButton({ className }: { className: string }) {
  const { limits } = useContext(Mods);
  if (!limits.length) return null;
  return <>
    <button type="button" className={`icon-button host-limits-toggle ${className}`} popoverTarget="host-limits-panel"
      aria-label="Agent limits" title="Agent limits"><Gauge aria-hidden="true" /></button>
    <div id="host-limits-panel" popover="auto" role="region" aria-label="Agent limits"><AgentLimits panel /></div>
  </>;
}

export function AgentLimits({ panel = false }: { panel?: boolean }) {
  const { limits, left } = useContext(Mods);
  if (!limits.length) return null;
  const title = "Limits · " + (left ? "remaining" : "used");
  const meters = limits.map((row, index) => {
    const name = Object.hasOwn(names, row.agent) ? names[row.agent] : row.agent;
    const first = limits[index - 1]?.agent !== row.agent;
    const last = limits[index + 1]?.agent !== row.agent;
    return <div className="host-meter" key={index} data-stale={row.stale || undefined}>
      <div className="host-meter-mark" title={name} data-branch={first ? undefined : last ? "end" : "middle"}>
        {first && <AgentMark agent={row.agent === "antigravity" ? "agy" : row.agent} size={17} />}
      </div>
      <strong title={name}>{row.label || "All"}{row.credits > 0 && " +" + row.credits}</strong>
      {row.text && <span>{row.text}</span>}
      {row.windows.map((w, i) => {
        const value = w.used === null ? null : Math.round(left ? 100 - w.used : w.used);
        const reset = w.reset && w.reset * 1000 > Date.now() ? new Date(w.reset * 1000) : null;
        return <span key={i} title={reset?.toLocaleString()}>
          {w.name} <b>{value === null ? "?" : value + "%"}</b>
          {value !== null && <i><i style={{ width: Math.max(0, Math.min(100, value)) + "%", background: (w.used ?? 0) >= 90 ? "#ee816d" : (w.used ?? 0) >= 70 ? "#dca844" : "#56b99e" }} /></i>}
          {reset && <small>{resetDate.format(reset)} <time dateTime={reset.toISOString()}>{resetTime.format(reset)}</time></small>}
        </span>;
      })}
    </div>;
  });
  return panel ? <div className="host-limits"><h2>{title}</h2>{meters}</div>
    : <details className="host-limits" open><summary>{title}</summary>{meters}</details>;
}

type Space = { workspace_id: string; agent_status: string };
type Group = { workspace: Space; children: readonly Space[] };
type Heading<T> = { entries: (Heading<T> | T)[]; folder: SpaceFolder; depth: number; count: number; status: string; open: boolean };
const priority = ["blocked", "done", "working", "idle"];

export function groupSpaces<T extends Group>(groups: SpaceFolder[], rows: T[], folded: Map<string, boolean>, filtering: boolean) {
  const remaining = new Map(rows.map((row) => [row.workspace.workspace_id, row]));
  const visited = new Set<string>();
  function visit(folder: SpaceFolder, depth: number): { entries: (Heading<T> | T)[]; spaces: Space[] } {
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
    const entries = open ? [...nested.flatMap((child) => child.entries), ...own] : [];
    return { entries: [{ folder, depth, count: spaces.length, status, open, entries }], spaces };
  }
  const entries = groups.filter((g) => !g.parent).flatMap((g) => visit(g, 0).entries);
  return [...entries, ...remaining.values()];
}

export function visibleWorkspaceRows<T extends Group>(entries: (Heading<T> | T)[]): T[] {
  return entries.flatMap((entry) => "workspace" in entry ? [entry] : visibleWorkspaceRows(entry.entries));
}

export function renderSpaceTree<T extends Group>(entries: (Heading<T> | T)[], toggle: (id: string, open: boolean) => void,
  filtering: boolean, renderGroup: (row: T) => ReactNode): ReactNode {
  return entries.map((entry) => {
    if ("workspace" in entry) return renderGroup(entry);
    const { folder, depth, count, status, open } = entry;
    const Caret = open ? ChevronDown : ChevronRight;
    const Icon = open ? FolderOpen : Folder;
    return <li key={"folder-" + folder.id}>
      <button className="host-folder" type="button" aria-expanded={open} disabled={filtering} onClick={() => toggle(folder.id, open)}>
        <Caret size={15} /><Icon size={16} /><strong>{folder.name}</strong>
        <span data-status={status} aria-label={status} title={status} role="img" />{count}
      </button>
      {open && <ul className="host-children" aria-label={folder.name} data-deep={depth >= 4 || undefined}>
        {renderSpaceTree(entry.entries, toggle, filtering, renderGroup)}
      </ul>}
    </li>;
  });
}

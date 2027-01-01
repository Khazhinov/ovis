import { expect, test } from "bun:test";
import { act, createElement } from "react";
import { openPage } from "../lib/page.fixture.ts";
import { groupSpaces, spacePath, Mods, useSidebarLimits, visibleWorkspaceRows } from "./HerdrMods.tsx";

import { filterWorkspaceGroups } from "../lib/sidebarFilter.ts";

const rows = ["a", "b", "c"].map((workspace_id) => ({
  workspace: { workspace_id, agent_status: workspace_id === "b" ? "blocked" : "idle" }, children: [],
}));
const groups = [
  { id: "root", name: "Projects", parent: null, folded: true, spaces: ["a", "a", "gone"] },
  { id: "child", name: "Nested", parent: "root", folded: false, spaces: ["b"] },
];
test("space paths distinguish duplicate names through folded parents and stop at cycles", () => {
  expect(spacePath(groups, "a", "common")).toBe("Projects / common");
  expect(spacePath(groups, "b", "common")).toBe("Projects / Nested / common");
  expect(spacePath(groups, "c", "common")).toBe("common");
  expect(spacePath(groups.map((g) => ({ ...g, parent: "child" })), "b", "common")).toBe("Nested / common");
});

test("groups preserve unassigned workspaces, count descendants and expose matching rows on search", () => {
  const closed = groupSpaces(groups, rows, new Map(), false);
  expect(closed).toEqual([expect.objectContaining({ count: 2, status: "blocked", open: false }), rows[2]!]);
  const opened = groupSpaces(groups, rows, new Map([["root", false]]), false);
  expect(opened).toEqual(groupSpaces(groups, rows, new Map(), true));
  expect(opened).toEqual([expect.objectContaining({
    entries: [expect.objectContaining({ entries: [rows[1]!] }), rows[0]!],
  }), rows[2]!]);
  expect(visibleWorkspaceRows(opened)).toEqual([rows[1]!, rows[0]!, rows[2]!]);
  expect(visibleWorkspaceRows(closed)).toEqual([rows[2]!]);
});
test("no host folders or broken references cannot hide workspaces", () => {
  expect(groupSpaces([], rows, new Map(), false)).toEqual(rows);
  expect(groupSpaces(groups.map((g) => ({ ...g, parent: "child" })), rows, new Map(), false)).toEqual(rows);
});

test("a favorite keeps its folder trail, excludes siblings and leaves normal folds intact", () => {
  const kept = filterWorkspaceGroups(rows, new Set(["b"]));
  const tree = groupSpaces(groups, kept, new Map(), true);
  expect(tree).toEqual([expect.objectContaining({ count: 1, entries: [expect.objectContaining({ entries: [rows[1]!] })] })]);
  expect(visibleWorkspaceRows(tree)).toEqual([rows[1]!]);
  expect(visibleWorkspaceRows(groupSpaces(groups, rows, new Map(), false))).toEqual([rows[2]!]);
});

test("drawer limits remember both choices without hiding desktop limits", async () => {
  const page = openPage();
  const row = { agent: "antigravity", label: "Flow", credits: 0, stale: false, text: "fallback", windows: [],
    counts: [{ name: "video", value: "200 left" }, { name: "images 24h", value: "9 used" }], detail: "Daily usage" };
  function Footer({ drawer }: { drawer: boolean }) {
    const { panel, button } = useSidebarLimits(drawer);
    return createElement("footer", null, panel, button);
  }
  const render = (drawer: boolean) => page.render(createElement(Mods.Provider,
    { value: { groups: [], limits: [row], left: false } }, createElement(Footer, { drawer })));
  const panel = () => page.one<HTMLElement>("#host-limits-panel");
  const toggle = () => act(async () => { page.one<HTMLButtonElement>(".host-limits-toggle").click(); });
  try {
    await render(true);
    expect(page.one("summary").textContent).toContain("video200 leftimages 24h9 used");
    expect(page.one("details").textContent).toContain("Daily usage");
    expect(panel().hasAttribute("popover")).toBe(false);
    expect(panel().hidden).toBe(false);
    await act(async () => { page.one<HTMLButtonElement>(".host-limits-hide").click(); });
    expect(panel().hidden).toBe(true);
    await page.render(null);
    await render(true);
    expect(panel().hidden).toBe(true);
    expect(page.one(".host-limits-toggle").getAttribute("aria-expanded")).toBe("false");
    await render(false);
    expect(panel().hidden).toBe(false);
    expect(page.container.querySelector("button")).toBeNull();
    await render(true);
    expect(panel().hidden).toBe(true);
    await toggle();
    await page.render(null);
    await render(true);
    expect(panel().hidden).toBe(false);
  } finally { await page.close(); }
});

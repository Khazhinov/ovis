import { expect, test } from "bun:test";
import { groupSpaces, visibleWorkspaceRows } from "./HerdrMods.tsx";

import { filterWorkspaceGroups } from "../lib/sidebarFilter.ts";

const rows = ["a", "b", "c"].map((workspace_id) => ({
  workspace: { workspace_id, agent_status: workspace_id === "b" ? "blocked" : "idle" }, children: [],
}));
const groups = [
  { id: "root", name: "Projects", parent: null, folded: true, spaces: ["a", "a", "gone"] },
  { id: "child", name: "Nested", parent: "root", folded: false, spaces: ["b"] },
];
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

import { expect, test } from "bun:test";
import { groupSpaces } from "./HerdrMods.tsx";

const rows = ["a", "b", "c"].map((workspace_id) => ({
  workspace: { workspace_id, agent_status: workspace_id === "b" ? "blocked" : "idle" }, children: [],
}));
const groups = [
  { id: "root", name: "Projects", parent: null, folded: true, spaces: ["a", "a", "gone"] },
  { id: "child", name: "Nested", parent: "root", folded: false, spaces: ["b"] },
];
test("groups preserve unassigned workspaces, count descendants and expose matching rows on search", () => {
  const closed = groupSpaces(groups, rows, new Map(), false);
  expect(closed).toEqual([expect.objectContaining({ count: 2, status: "blocked", open: false }), rows[2]]);
  const opened = groupSpaces(groups, rows, new Map([["root", false]]), false);
  expect(opened).toEqual(groupSpaces(groups, rows, new Map(), true));
  expect(opened.flatMap((entry) => "workspace" in entry ? [entry.workspace.workspace_id] : [])).toEqual(["b", "a", "c"]);
});
test("no host folders or broken references cannot hide workspaces", () => {
  expect(groupSpaces([], rows, new Map(), false)).toEqual(rows);
  expect(groupSpaces(groups.map((g) => ({ ...g, parent: "child" })), rows, new Map(), false)).toEqual(rows);
});

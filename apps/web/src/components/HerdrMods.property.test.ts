import { expect, test } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { groupSpaces, visibleWorkspaceRows } from "./HerdrMods.tsx";

test("a folder only hides its descendants and never duplicates a workspace", () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 9 })), (ids) => {
    const rows = Array.from({ length: 10 }, (_, id) => ({
      workspace: { workspace_id: String(id), agent_status: "idle" }, children: [],
    }));
    const folder = { id: "root", name: "Root", parent: null, folded: true, spaces: ids.map(String) };
    const grouped = (search: boolean) => visibleWorkspaceRows(groupSpaces([folder], rows, new Map(), search));
    expect(grouped(false)).toEqual(rows.filter((_, id) => !ids.includes(id)));
    expect(grouped(true).map((row) => row.workspace.workspace_id).sort()).toEqual(rows.map((row) => row.workspace.workspace_id));
  }));
});

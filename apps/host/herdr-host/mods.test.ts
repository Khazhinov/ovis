import { expect, test } from "bun:test";
import { folders } from "./mods.ts";

test("project only the configured host's group IDs, stripping exactly one machine prefix", () => {
  const item = { id: "a", name: "Tools", machine: "dev", spaces: ["dev/one", "dev2/two", "dev/dev/three", null], private: "unused" };
  expect(folders([item, item, null], "dev")).toEqual([{ id: "a", name: "Tools", spaces: ["one"], parent: null, folded: false }]);
  expect(folders([item], "dev2")).toEqual([]);
  expect(folders(undefined, "")).toEqual([]);
});

import { expect, test } from "bun:test";
import { folders } from "./mods.ts";

test("project only the configured host's group IDs, stripping exactly one machine prefix", () => {
  const item = { id: "a", name: "Tools", machine: "dev", spaces: ["dev/one", "dev2/two", "dev/dev/three", null], private: "unused" };
  expect(folders([item, item, null], "dev")).toEqual([{ id: "a", name: "Tools", spaces: ["one"], parent: null, folded: false }]);
  expect(folders([item], "dev2")).toEqual([]);
  expect(folders(undefined, "")).toEqual([]);
});

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { herdrMods, setFavorite } from "./mods.ts";

test("stars survive a session change, keep other machines and fail closed on damaged data", async () => {
  const home = await mkdtemp(join(tmpdir(), "space-stars-"));
  const env = { OVIS_RUNTIME: "herdr-core", OVIS_HERDR_MACHINE: "dev", OVIS_HERDR_APP_HOME: home, OVIS_HC_MACHINE: "" };
  const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  try {
    const path = join(home, "space-favorites.json");
    expect((await herdrMods("groups")).favorites).toBeUndefined();
    await mkdir(join(home, "mods/space-groups"), { recursive: true });
    for (const name of ["main.js", "star.svg"]) await writeFile(join(home, "mods/space-groups", name), "");
    expect((await herdrMods("groups")).favorites).toEqual([]);
    await writeFile(path, '["other/s1","dev/a/b"]');
    expect(await setFavorite("other/s1", true)).toBe(false);
    await Promise.all([setFavorite("s1", true), setFavorite("s2", true)]);
    expect((await herdrMods("groups")).favorites?.sort()).toEqual(["s1", "s2"]);
    await setFavorite("s1", false);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(["other/s1", "dev/a/b", "dev/s2"]);
    await writeFile(path, "{}");
    expect((await herdrMods("groups")).favorites).toBeUndefined();
    await expect(setFavorite("s2", true)).rejects.toThrow();
    expect(await readFile(path, "utf8")).toBe("{}");
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(home, { recursive: true });
  }
});

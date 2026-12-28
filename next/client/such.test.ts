import { expect, it } from "bun:test";
import { Such } from "../protocol/v1.ts";

// it belongs to a browser: what it reads of one while it loads
Object.assign(globalThis, { matchMedia: globalThis.matchMedia ?? (() => ({ matches: false })) });
Object.defineProperty(navigator, "language", { value: "en", configurable: true });
const { insideOf, shortOf, WORDS } = await import("./such.ts");

it("leaves out nothing of what is allowed, also not a kind that only a newer PC knows", () => {
  const all = [{ of: "looks", folder: "/" }, { of: "files", folder: "/shop" }, { of: "command", folder: "/shop", does: "git commit" }, { of: "sends", folder: "/shop" }].map((one) => Such.parse(one));
  expect(all.map(({ of }) => of)).toEqual(["looks", "files", "command", "other"]);
  expect(insideOf(all)).toBe([WORDS.looks, WORDS.other, WORDS.inside("/shop", `${WORDS.files}, git commit`), WORDS.later].join("\n"));
});

it("tells folders that are called the same apart, and others by their name alone", () => {
  const at = (folder: string): Such => ({ of: "files", folder }), all = [at("/projects/a/shop"), at("/projects/b/shop"), at("/projects/blog")];
  expect(all.map((one) => shortOf(one, all))).toEqual(["a/shop", "b/shop", "blog"].map((folder) => WORDS.short(WORDS.files, folder)));
});

it("tells a file that is run by its place in the folder", () => {
  const runs = (does: string): string => insideOf([{ of: "command", folder: "/shop", does }]);
  expect(["node /shop/pages/make.js", "/shop/build.sh", "git commit", "node /shop/nested/shop/check.js", "git branch feature/shop/thing", "git branch featurething", "\"/shop/check one\"", "bun run /shop/a.ts"].map(runs)).toEqual(["node pages/make.js", "./build.sh", "git commit", "node nested/shop/check.js", "git branch feature/shop/thing", "git branch featurething", "\"./check one\"", "bun run /shop/a.ts"].map((does) => `${WORDS.inside("/shop", does)}\n${WORDS.later}`));
});

import { expect, it } from "bun:test";
import { Such } from "../protocol/v1.ts";

// it belongs to a browser: what it reads of one while it loads
Object.assign(globalThis, { matchMedia: globalThis.matchMedia ?? (() => ({ matches: false })) });
Object.defineProperty(navigator, "language", { value: "en", configurable: true });
const { insideOf, WORDS } = await import("./such.ts");

it("leaves out nothing of what is allowed, also not a kind that only a newer PC knows", () => {
  const all = [{ of: "looks", folder: "/" }, { of: "files", folder: "/shop" }, { of: "command", folder: "/shop", does: "git commit" }, { of: "sends", folder: "/shop" }].map((one) => Such.parse(one));
  expect(all.map(({ of }) => of)).toEqual(["looks", "files", "command", "other"]);
  expect(insideOf(all)).toBe([WORDS.looks, WORDS.other, WORDS.inside("/shop", `${WORDS.files}, git commit`)].join("\n"));
});

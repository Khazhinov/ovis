import * as settingsModule from "../lib/settings.ts";
import { DEFAULT_SETTINGS } from "../lib/settings-model.ts";
import { expect, spyOn, test } from "bun:test";
import { act } from "react";
import { openPage } from "../lib/page.fixture.ts";
import type { FollowUp } from "../lib/codexFollowUp.ts";
import { CodexFollowUp } from "./CodexFollowUp.tsx";

test("one tap waits for work, recalls the native entry once, and submits only the verified draft", async () => {
  const page = openPage("https://ovis.test/");
  const settings = spyOn(settingsModule, "useSettings").mockReturnValue(
    { settings: DEFAULT_SETTINGS, resolvedLanguage: "en" } as ReturnType<typeof settingsModule.useSettings>);
  try {
    const keys: string[] = [];
    let item: FollowUp = { state: "compact", text: "next" };
    await page.render(<CodexFollowUp read={() => item} press={({ key, modifiers }) => {
      keys.push((modifiers?.shift ? "shift+" : "") + key);
      item = { ...item, state: "draft" };
    }} />);
    await act(async () => page.one("button").click());
    expect(keys).toEqual([]);
    item = { ...item, state: "queued" };
    await act(async () => { await Bun.sleep(300); });
    expect(keys).toEqual(["shift+ArrowLeft", "Enter"]);
    expect(page.container.querySelector("button")).toBeNull();
  } finally { settings.mockRestore(); await page.close(); }
});

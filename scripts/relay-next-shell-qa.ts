/**
 * The new screens (next/client) in the hosted shell, in a real browser, over a real relay to a real PC: what the host of
 * the shell is asked for names nothing of the PC, all else goes through the relay, and the shell's policy is enforced and
 * clean. A shell without the new screens shows the earlier ones at the same address: so each step looks first which these are.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { runOnOwnHerdr } from "./own-herdr.ts";

await runOnOwnHerdr("the new screens over a relay", async () => {
  await import("./test-herdr.ts");
  const { paneRead, workspaceClose, workspaceCreate } = await import("../apps/host/herdr/client.ts");
  const { chromePath } = await import("./chrome-path.ts"), { assertCspClean, watchCsp } = await import("./csp-violations.ts"), { closeMarked } = await import("./relay-qa-teardown.ts");
  const { relayServerTree } = await import("./relay-browser-bridge.ts"), { relayShellHarness } = await import("./relay-shell-qa-harness.ts");
  const h = await relayShellHarness(await relayServerTree(), { next: true });
  const folder = mkdtempSync(join(tmpdir(), "ovis-relay-private-folder-"));
  try {
    assert.match(await (await fetch(`${h.origin}/`)).text(), /<meta name="ovis-next"/, "the shell was built without the new screens");
    await h.startPcRelay();
    h.browser = await chromium.launch({ executablePath: chromePath(), headless: true, args: ["--no-sandbox"] });
    writeFileSync(join(folder, "private-notes.md"), "# Private notes\n\nNobody else reads this.\n");
    const made = await workspaceCreate({ cwd: folder, label: "Private Plans" }), pane = made.root_pane.pane_id;
    const offer = await h.serverOffer(), id = offer.server_id, home = `${h.origin}/s/${id}/next/#`, at = `${home}/pc/${id}/pane/${encodeURIComponent(pane)}`;
    const { context, page } = await h.open({ width: 1440, height: 900 }), asked: string[] = [];
    context.on("request", (request) => { asked.push(request.url()); });
    const isNew = async (page: Page): Promise<void> => {
      await page.waitForURL((url) => url.pathname === `/s/${id}/next/`);
      await page.getByRole("link", { name: "Settings", exact: true }).first().waitFor();
      assert.equal(await page.locator(".app").count(), 0, "these are the earlier screens");
    };
    const reads = (page: Page): Promise<void> => page.getByText("Nobody else reads this.").waitFor();
    const from = h.hostRequests.length;
    try {
      await h.pairFrom(page, offer);
      await isNew(page);
      await page.goto(`${at}/terminal`);
      await page.reload();
      await isNew(page);
      // what is typed reaches the PC, by the relay alone
      await page.locator(".xterm-screen, [data-terminal], canvas").first().click();
      await page.keyboard.type("echo by-relay-$((20+3))\n");
      const end = Date.now() + 20_000;
      while (!(await paneRead({ paneId: pane, source: "recent", format: "text", lines: 50 })).text.includes("by-relay-23")) { assert.ok(Date.now() < end, "what was typed did not reach the PC"); await Bun.sleep(100); }
      await page.goto(`${at}/file/private-notes.md`);
      await reads(page);
      await page.reload();
      await reads(page);
      const other = await context.newPage();
      h.csp.push(await watchCsp(other));
      await other.goto(`${at}/file/private-notes.md`);
      await reads(other);
      await isNew(other);
      await page.goto(`${home}/settings/devices`);
      await page.getByRole("heading", { name: "PCs & devices", level: 1 }).waitFor();

      const seen = h.hostRequests.slice(from), named = [folder, basename(folder), "private-notes", "Private Plans", pane, made.workspace.workspace_id];
      assert.ok(seen.length > 0, "the host was asked for nothing, so nothing is shown");
      const leaked = seen.filter((line) => {
        const [, address = "/"] = line.split(" "), referer = /referer=(\S+)/.exec(line)?.[1];
        // the pane and its workspace have short names, which also stand in those of files: they count as a whole word
        const words = decodeURIComponent(line.replace(/\+/g, " ")).split(/[^\w:.\- ]+/), whole = words.join("\n");
        return named.some((name) => name.length > 5 ? decodeURIComponent(line).includes(name) || whole.includes(name) : words.includes(name))
          || [...new URL(address, h.origin).searchParams.keys()].some((key) => key !== "v") || (referer !== undefined && new URL(referer).search !== "");
      });
      assert.deepEqual(leaked, [], "the host of the shell was told of the PC's files, folder, workspace or pane");
      const beside = asked.filter((url) => /^https?:/.test(url) && new URL(url).origin !== h.origin);
      assert.deepEqual(beside, [], "something was asked for past the relay");
      assertCspClean(h.csp, "the new screens under the shell's enforced policy");
      console.log(`The new screens over a relay: terminal, file, a second tab, a reload and the settings; ${seen.length} requests to the host of the shell name nothing of the PC, none went past the relay, ${h.csp.length} pages under the policy without a violation.`);
    } finally {
      const device = (await h.saved(page, id))?.device_id;
      if (device) h.devices.revoke(device);
      await closeMarked(context);
      await workspaceClose(made.workspace.workspace_id);
    }
  } finally {
    if (h.browser) await closeMarked(h.browser);
    await h.site.stop(true);
    await h.service.shutdown();
    await h.service2.shutdown();
    await h.app.stop();
    await h.app2.stop();
    await h.relay?.stop();
    for (const dir of [h.stateDir, h.stateDir2, h.shellDir, folder]) rmSync(dir, { recursive: true, force: true });
  }
});

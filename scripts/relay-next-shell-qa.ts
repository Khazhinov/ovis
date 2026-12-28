/**
 * The new screens (next/client) in the hosted shell, in a real browser, over a real relay to a real PC: what the host of
 * the shell is asked for names nothing of the PC, all else goes through the relay, and the shell's policy is enforced and
 * clean. Of two PCs in one browser each alerts by its own subscription alone. A shell without the new screens shows the earlier ones at the same address: so each step looks first which these are.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { type BrowserContext, chromium, type Page } from "playwright-core";
import { runOnOwnHerdr } from "./own-herdr.ts";

await runOnOwnHerdr("the new screens over a relay", async () => {
  await import("./test-herdr.ts");
  const { paneRead, workspaceClose, workspaceCreate } = await import("../apps/host/herdr/client.ts");
  const { chromePath } = await import("./chrome-path.ts"), { assertCspClean, watchCsp } = await import("./csp-violations.ts"), { closeMarked } = await import("./relay-qa-teardown.ts");
  const { relayServerTree } = await import("./relay-browser-bridge.ts"), { bounded, deferred, relayShellHarness } = await import("./relay-shell-qa-harness.ts");
  const { startFakePushService } = await import("../apps/host/services/notify/push.fake.ts"), { decodeOffer } = await import("../packages/mux/relay-offer.ts");
  const h = await relayShellHarness(await relayServerTree(), { next: true });
  const folder = mkdtempSync(join(tmpdir(), "ovis-relay-private-folder-"));
  /** What `context` opens past the relay, and each document that it is given without the shell's policy. A socket to the relay is the harness's own, and no page tells of it. */
  const watch = (context: BrowserContext): { beside: string[]; bare: string[] } => {
    const beside: string[] = [], bare: string[] = [], hear = (page: Page): void => { page.on("websocket", (socket) => { beside.push(socket.url()); }); };
    context.pages().forEach(hear);
    context.on("page", hear);
    context.on("request", (request) => { if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== h.origin) beside.push(request.url()); });
    context.on("response", (response) => { if (response.request().resourceType() === "document" && response.url().startsWith(h.origin) && !response.headers()["content-security-policy"]) bare.push(response.url()); });
    return { beside, bare };
  };
  const isNew = async (page: Page, id: string): Promise<void> => {
    await page.waitForURL((url) => url.pathname === `/s/${id}/next/`);
    await page.getByRole("link", { name: "Settings", exact: true }).first().waitFor();
    assert.equal(await page.locator(".app").count(), 0, "these are the earlier screens");
  };
  try {
    assert.match(await (await fetch(`${h.origin}/`)).text(), /<meta name="ovis-next"/, "the shell was built without the new screens");
    await h.startPcRelay();
    h.browser = await chromium.launch({ executablePath: chromePath(), headless: true, args: ["--no-sandbox"] });
    writeFileSync(join(folder, "private-notes.md"), "# Private notes\n\nNobody else reads this.\n");
    const made = await workspaceCreate({ cwd: folder, label: "Private Plans" }), pane = made.root_pane.pane_id;
    const offer = await h.serverOffer(), id = offer.server_id, home = `${h.origin}/s/${id}/next/#`, at = `${home}/pc/${id}/pane/${encodeURIComponent(pane)}`;
    const { context, page, bridge } = await h.open({ width: 1440, height: 900 }), { beside, bare } = watch(context);
    const reads = (page: Page): Promise<void> => page.getByText("Nobody else reads this.").waitFor();
    const from = h.hostHeard.length;
    try {
      await h.pairFrom(page, offer);
      await isNew(page, id);
      await page.goto(`${at}/terminal`);
      await page.reload();
      await isNew(page, id);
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
      await isNew(other, id);
      await page.goto(`${home}/settings/devices`);
      await page.getByRole("heading", { name: "PCs & devices", level: 1 }).waitFor();

      const seen = h.hostHeard.slice(from), named = [folder, basename(folder), "private-notes", "Private Plans", pane, made.workspace.workspace_id];
      assert.ok(seen.length > 0, "the host was asked for nothing, so nothing is shown");
      const leaked = seen.filter((said) => {
        const [, address = "/"] = said.split(/[ \n]/), referer = /^referer: (\S+)/m.exec(said)?.[1];
        let plain = said.replace(/\+/g, " ");
        try { plain = decodeURIComponent(plain); } catch { /* as it came */ }
        // a pane and its workspace have short names, which also stand in those of files: they count as a whole word
        const words = new Set(plain.split(/[^\w:.-]+/));
        return named.some((name) => name.length > 5 ? plain.includes(name) : words.has(name))
          || [...new URL(address, h.origin).searchParams.keys()].some((key) => key !== "v") || (referer !== undefined && new URL(referer).search !== "");
      });
      assert.deepEqual(seen.filter((said) => !/^(?:GET|HEAD) /.test(said)), [], "something was sent to the host of the shell, which only gives files");
      assert.deepEqual(leaked, [], "the host of the shell was told of the PC's files, folder, workspace or pane");
      assert.deepEqual(beside, [], "something went past the relay");
      assert.ok(bridge.sockets.length > 0 && bridge.sockets.every(({ url }) => url.startsWith(`${h.RELAY}/`)), "the PC was not reached over the relay");
      assert.deepEqual(bare, [], "a page came without the policy");
      assertCspClean(h.csp, "the new screens under the shell's enforced policy");
      console.log(`The new screens over a relay: terminal, file, a second tab, a reload and the settings; ${seen.length} requests to the host of the shell name nothing of the PC, none went past the relay, ${h.csp.length} pages under the policy without a violation.`);
    } finally {
      const device = (await h.saved(page, id))?.device_id;
      if (device) h.devices.revoke(device);
      await closeMarked(context);
      await workspaceClose(made.workspace.workspace_id);
    }

    // two PCs in one browser: each has the subscription that was made on its own page, and its alert goes there alone
    h.synced2 = deferred<void>();
    const ask = (what: string): Promise<Response> => fetch(`${h.base2}/api/relay/${what}`, { method: "POST", headers: { origin: h.base2, "x-herdr-update": "1" } });
    assert.equal((await ask("start")).status, 200, "the relay of the second PC did not start");
    await bounded(h.synced2.promise, "the second PC at the relay");
    const second = decodeOffer((await (await ask("offer")).json() as { url: string }).url);
    assert.ok(second, "the second PC gave no link");
    const desk = { offer: await h.serverOffer(), app: h.app, fake: await startFakePushService() }, laptop = { offer: { ...second, name: "Laptop" }, app: h.app2, fake: await startFakePushService() };
    h.fakes.push(desk.fake, laptop.fake);
    const both = await h.open({ width: 1440, height: 900 }), watched = watch(both.context), ended: (() => void)[] = [];
    try {
      await both.context.grantPermissions(["notifications"], { origin: h.origin });
      await h.fakePushManager(both.context, { [desk.offer.server_id]: desk.fake.subscription, [laptop.offer.server_id]: laptop.fake.subscription });
      const holds = ({ app }: typeof desk, { fake }: typeof desk, device: string): boolean => app.context.services.core.push.status({ endpoint: fake.subscription.endpoint, keys: fake.subscription.keys }, device) !== null;
      const pages: [typeof desk, typeof desk, string][] = [];
      for (const [pc, other] of [[desk, laptop], [laptop, desk]] as const) {
        const page = pages.length === 0 ? both.page : await both.context.newPage(), server = pc.offer.server_id;
        if (page !== both.page) h.csp.push(await watchCsp(page));
        await h.pairFrom(page, pc.offer);
        await isNew(page, server);
        const device = (await h.saved(page, server))?.device_id;
        assert.ok(device, "the PC let no device in");
        ended.push(() => { pc.app.context.services.devices.revoke(device); });
        const end = Date.now() + 20_000;
        while (!holds(pc, pc, device)) { assert.ok(Date.now() < end, `${pc.offer.name} was not told where this device's alerts go`); await Bun.sleep(100); }
        pages.push([pc, other, device]);
      }
      for (const [pc, other, device] of pages) {
        assert.equal(holds(pc, other, device), false, `${pc.offer.name} knows where the alerts of the other PC go`);
        const before = other.fake.received.length;
        const { push } = pc.app.context.services.core;
        assert.equal(await push.sendTest(other.fake.subscription.endpoint), null, `${pc.offer.name} sends to the other PC's address`);
        // the settings in the hosted shell have no button for it yet
        await push.sendTest(pc.fake.subscription.endpoint);
        const alert = await pc.fake.waitFor(() => true, `the alert of ${pc.offer.name}`, 20_000);
        assert.ok(alert.vapidValid, "its signature is wrong");
        assert.equal(alert.vapidKey, pc.app.context.services.core.push.publicKey(), "another PC signed it");
        assert.equal(other.fake.received.length, before, `the alert of ${pc.offer.name} went to the other PC's address too`);
      }
      assert.notEqual(desk.app.context.services.core.push.publicKey(), laptop.app.context.services.core.push.publicKey(), "both PCs sign with one key");
      assert.deepEqual(watched, { beside: [], bare: [] }, "something went past the relay, or a page came without the policy");
      assertCspClean(h.csp, "the new screens of two PCs under the shell's enforced policy");
      console.log("The alerts of two PCs in one browser: each goes to its own subscription alone, signed by its own key.");
    } finally {
      for (const end of ended) end();
      await closeMarked(both.context);
    }
  } finally {
    if (h.browser) await closeMarked(h.browser);
    await h.site.stop(true);
    await h.service.shutdown();
    await h.service2.shutdown();
    await h.app.stop();
    await h.app2.stop();
    for (const fake of h.fakes) await fake.stop();
    await h.relay?.stop();
    for (const dir of [h.stateDir, h.stateDir2, h.shellDir, folder]) rmSync(dir, { recursive: true, force: true });
  }
});

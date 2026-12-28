import { deepEqual, equal } from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import type { BrowserChoice, Pc } from "../protocol/v1.ts";
import type { ScriptedPc } from "./server.ts";
import { address, atWork, browses, button, fills, news, PC, PLACE, SITE, typesThere } from "./ways.browser.ts";
import { box, gone, see, until, type Ways } from "./ways.ts";

/** What is installed on a PC of these ways. Nobody has chosen there. */
const three = (): BrowserChoice => ({ browsers: [{ id: "chrome", name: "Chrome", pages: 0 }, { id: "brave", name: "Brave", pages: 0 }, { id: "edge", name: "Edge", pages: 0 }], chosen: null, auto: "chrome", opens: "chrome" });
const menu = (page: Page): Locator => page.getByRole("dialog", { name: "Browser that pages on 쓰래드리퍼 open in", exact: true });
/** One of its rows: the first has behind it what the PC takes by itself. */
const one = (page: Page, name: string): Locator => menu(page).getByRole("radio", { name: name === "Automatic" ? /^Automatic/ : name, exact: true });
const isAt = (what: Locator): Promise<void> => until(() => what.evaluate((one) => one === one.ownerDocument.activeElement));

const sheet = (page: Page): Locator => page.getByRole("dialog", { name: "Settings", exact: true });
const list = (page: Page, pc = "쓰래드리퍼"): Locator => sheet(page).getByRole("combobox", { name: `Ovis browser: ${pc}`, exact: true });
/** How often somebody chose one there. */
const times = (pc: ScriptedPc): number => pc.parts.filter((asked) => asked === "PUT /v1/browsers").length;
/** Lets a PC say something else of its browsers, to whoever comes to the settings from now on. */
async function comes(page: Page, pc: ScriptedPc, open: (path: string) => Promise<void>, choice: BrowserChoice | null): Promise<void> {
  pc.choice = choice;
  await open("/settings/browser");
  await see(sheet(page).getByRole("heading", { name: "Ovis browser" }));
}

export const BROWSER_CHOICE_WAYS: Ways = {
  "a web page beside a chat: which browser of the PC it opens in stands over it and is chosen there, and an open page stays where it is unless they open it again": { ...PC, async walk({ page, pc, open }) {
    const browser = pc.browser("pay"), did = news(browser);
    browses(pc);
    pc.gone("question:q1");
    await open(PLACE);
    await see(page.getByText("No page is open here yet"));
    // a PC whose Ovis is older does not say it
    equal(await page.getByRole("button", { name: /^Browser: / }).count(), 0);
    pc.choice = three();
    browser.put(null);
    await button(page, "Browser: Chrome").click();
    await see(menu(page).getByText("Each browser keeps sign-ins of its own."));
    await see(one(page, "Automatic").getByText("Chrome", { exact: true }));
    equal(await menu(page).getByText(/^This page stays/).count(), 0);
    // the keyboard goes about in it, and chooses only with Enter
    await isAt(one(page, "Automatic"));
    for (const [key, name] of [["ArrowDown", "Chrome"], ["ArrowDown", "Brave"], ["ArrowDown", "Edge"], ["ArrowDown", "Automatic"], ["ArrowUp", "Edge"]] as const) {
      await page.keyboard.press(key);
      await isAt(one(page, name));
    }
    equal(await one(page, "Automatic").getAttribute("aria-checked"), "true");
    equal(pc.choice.chosen, null);
    await page.keyboard.press("Enter");
    await gone(menu(page));
    await isAt(button(page, "Browser: Edge"));
    equal(pc.choice.chosen, "edge");
    // it comes in at the one that is chosen, and Escape leaves it so
    await page.keyboard.press("Enter");
    await isAt(one(page, "Edge"));
    await page.keyboard.press("Escape");
    await gone(menu(page));
    await isAt(button(page, "Browser: Edge"));
    await address(page).fill(SITE);
    await page.keyboard.press("Enter");
    await did("open");
    await typesThere(page);
    // its button closes it as well, and the same once more changes nothing
    await button(page, "Browser: Edge").click();
    await see(one(page, "Edge"));
    equal(await menu(page).getByText(/^This page stays/).count(), 0);
    await button(page, "Browser: Edge").click();
    await gone(menu(page));
    await button(page, "Browser: Edge").click();
    await one(page, "Edge").click();
    await gone(menu(page));
    equal(times(pc), 1);
    // another one is for the next page: this one stays, and they say whether it goes. Until the PC has kept it nothing else is chosen
    const kept = pc.hold(/^PUT .*browsers$/);
    await button(page, "Browser: Edge").click();
    await one(page, "Brave").click();
    await see(menu(page).locator("[aria-disabled=true]").first());
    equal(await one(page, "Brave").getAttribute("aria-checked"), "true");
    for (const key of ["ArrowDown", "Enter"]) await page.keyboard.press(key);
    kept();
    await see(menu(page).getByText("This page stays in Edge. The next one opens in Brave."));
    equal(await menu(page).locator("[aria-disabled=true]").count(), 0);
    deepEqual([times(pc), pc.choice.chosen], [2, "brave"]);
    await see(menu(page).getByText("What you wrote in it is lost."));
    equal(await one(page, "Brave").getAttribute("aria-checked"), "true");
    await see(button(page, "Browser: Edge"));
    await page.keyboard.press("Escape");
    await did();
    // it says so also to who comes back to it, and the one that is chosen already lets it be as it is
    await button(page, "Browser: Edge").click();
    await see(menu(page).getByText("This page stays in Edge. The next one opens in Brave."));
    await one(page, "Brave").click();
    await gone(menu(page));
    equal(times(pc), 2);
    await button(page, "Browser: Edge").click();
    browser.stands = true;
    await menu(page).getByRole("button", { name: "Open this one again in Brave", exact: true }).click();
    await gone(menu(page));
    await did("close", "open");
    deepEqual(browser.did.at(-1), { type: "open", url: SITE });
    // another browser takes its time to start. The keyboard is in the page again then, as it was
    browser.put(null);
    await see(page.getByText("No page is open here yet"));
    browser.stands = false;
    browser.put({ url: SITE, taken: true });
    await see(button(page, "Browser: Brave"));
    await typesThere(page);
    await fills(page, browser);
    await page.keyboard.press("a");
    await did("down a", "up a");
  } },

  "a web page beside a chat: the page of an agent stays in its browser as another one is chosen, and only that agent opens it again": { ...PC, async walk({ page, pc, open }) {
    pc.choice = three();
    await atWork(page, pc);
    await open(PLACE);
    await button(page, "Browser: Chrome").click();
    await one(page, "Brave").click();
    await see(menu(page).getByText("This page stays in Chrome. The next one opens in Brave."));
    equal(await menu(page).getByRole("button", { name: /^Open this one again/ }).count(), 0);
    // a press beside it closes it, and the keyboard goes where that went, or nowhere: a space there is not to open it again
    const nowhere = page.locator(".box header");
    for (const beside of [nowhere, address(page)]) {
      if (await menu(page).count() === 0) await button(page, "Browser: Chrome").click();
      await see(one(page, "Automatic"));
      await beside.click({ position: { x: 4, y: 4 } });
      await gone(menu(page));
      await page.waitForTimeout(50);
      equal(await button(page, "Browser: Chrome").evaluate((one) => one === one.ownerDocument.activeElement), false);
    }
    await isAt(address(page));
    await see(button(page, "Browser: Chrome"));
    // back to the one that the page is in: there is nothing more to say
    await button(page, "Browser: Chrome").click();
    await one(page, "Automatic").click();
    await gone(menu(page));
    equal(pc.choice.chosen, null);
    // also while a person has it
    await button(page, "Take over").click();
    await button(page, "Browser: Chrome").click();
    await one(page, "Edge").click();
    await see(menu(page).getByText("This page stays in Chrome. The next one opens in Edge."));
    const browser = pc.browser("pay"), again = menu(page).getByRole("button", { name: "Open this one again in Edge", exact: true });
    equal(await again.count(), 0);
    // it is theirs once that agent is done with it: but not a window of it alone, nor once nobody has it, nor where it would have no pane any more
    browser.put({ driven: false });
    await see(again);
    for (const one of [{ front: "login", window: true as const }, { taken: false }]) {
      browser.put(one);
      await gone(again);
      browser.put({ front: "page", window: undefined, taken: true });
      await see(again);
    }
    // nor while there is no connection: the PC would only load it anew where it is
    pc.off = true;
    browser.cut();
    await gone(again);
    pc.off = false;
    await see(again);
    pc.browser("page1").put({ url: SITE, taken: true });
    pc.put({ ...pc.entities.get("pc") as Pc, pages: [{ id: "page1", pane: "gone" }] });
    await open("/pane/page1/web/-");
    await button(page, "Browser: Edge").click();
    await one(page, "Brave").click();
    await see(menu(page).getByText("This page stays in Edge. The next one opens in Brave."));
    equal(await menu(page).getByRole("button", { name: /^Open this one again/ }).count(), 0);
  } },

  "a web page beside a chat: a browser that is gone or does not start, one that the PC itself names and a PC that does not answer are told where one chooses": { ...PC, async walk({ page, pc, open }) {
    browses(pc);
    pc.gone("question:q1");
    pc.choice = { ...three(), browsers: [...three().browsers.slice(0, 2), { id: "edge", name: "Edge", gone: true }], chosen: "edge" };
    await open(PLACE);
    await button(page, "Browser: Chrome").click();
    await see(menu(page).getByText("Edge is not installed any more, so pages open in Chrome."));
    equal(await one(page, "Edge").count(), 0);
    await isAt(one(page, "Automatic"));
    // what is not kept is not shown as if it were
    pc.choiceFails = "PUT";
    for (const key of ["ArrowDown", "ArrowDown", "Enter"]) await page.keyboard.press(key);
    await see(menu(page).getByRole("alert").getByText("That did not work. Try again."));
    equal(await one(page, "Brave").getAttribute("aria-checked"), "false");
    equal(pc.choice.chosen, "edge");
    await isAt(one(page, "Brave"));
    pc.choiceFails = false;
    await page.keyboard.press("Enter");
    await gone(menu(page));
    await see(button(page, "Browser: Brave"));
    // whoever cannot be asked is asked again
    pc.choiceFails = true;
    await button(page, "Browser: Brave").click();
    await isAt(menu(page).getByRole("button", { name: "Could not look for browsers. Try again" }));
    pc.choiceFails = false;
    const answers = pc.hold(/^POST .*browsers$/);
    await page.keyboard.press("Enter");
    await see(menu(page).getByText("Looking for browsers…"));
    answers();
    await isAt(one(page, "Brave"));
    await page.keyboard.press("Escape");
    // the one that they chose does not start. They are asked right there for another, in which the page opens that they wanted
    const browser = pc.browser("pay"), did = news(browser), asks = async (): Promise<void> => { await address(page).fill(SITE); await page.keyboard.press("Enter"); await did("open"); };
    browser.stands = true;
    await asks();
    browser.say({ type: "failed", why: "browser" });
    await see(menu(page).getByText("Brave did not start on that PC.", { exact: true }));
    await isAt(one(page, "Brave"));
    // Ovis takes none by itself, and tries this one no second time
    await page.keyboard.press("Escape");
    await gone(menu(page));
    await see(page.getByText("Brave did not start on that PC. Choose another browser above, or install one there."));
    await did();
    equal(pc.choice.chosen, "brave");
    await button(page, "Browser: Brave").click();
    // nor does it where the other one is not kept
    pc.choiceFails = "PUT";
    await one(page, "Chrome").click();
    await see(menu(page).getByRole("alert").getByText("That did not work. Try again."));
    await did();
    pc.choiceFails = false;
    await one(page, "Chrome").click();
    await gone(menu(page));
    await did("open");
    deepEqual(browser.did.at(-1), { type: "open", url: SITE });
    equal(await page.getByText("did not start on that PC").count(), 0);
    // whoever writes to the agent by then goes on with that
    await page.getByRole("link", { name: "Chat", exact: true }).first().click();
    await box(page).click();
    browser.say({ type: "failed", why: "browser" });
    await see(page.getByText("Chrome did not start on that PC. Choose another browser above, or install one there."));
    await page.waitForTimeout(100);
    equal(await menu(page).count(), 0);
    await isAt(box(page));
    pc.choice = { browsers: [], chosen: null, auto: null, opens: null, fixed: "/opt/thorium/thorium" };
    browser.put(null);
    await button(page, "Browser: thorium").click();
    await see(menu(page).getByText("OVIS_CHROME_PATH on that PC names it, and it cannot be changed here: /opt/thorium/thorium"));
    equal(await menu(page).getByRole("radio").count(), 0);
    // there is no other to sign in to sites in
    equal(await menu(page).getByText("Each browser keeps sign-ins of its own.").count(), 0);
    await page.keyboard.press("Escape");
    await isAt(button(page, "Browser: thorium"));
    // without a connection there is nobody to ask
    pc.off = true;
    pc.cut();
    pc.browser("pay").cut();
    await until(() => button(page, "Browser: thorium").isDisabled());
  } },

  "the settings choose for each PC which of its browsers the pages of Ovis open in, and say first that it is none of the person's own windows": { ...PC, async walk({ page, pc, pcs, open }) {
    pc.gone("question:q1");
    const mini = pcs.get("mini")!, says = (what: string): Promise<void> => see(sheet(page).getByText(what, { exact: true })), stay = sheet(page).getByText(/open pages? stays? in/), shows = (): Promise<string> => list(page).innerText().then((text) => text.split("\n")[0]!);
    mini.choice = { browsers: [{ id: "edge", name: "Edge", pages: 1 }], chosen: null, auto: "edge", opens: "edge" };
    await comes(page, pc, open, { ...three(), browsers: three().browsers.map((one) => ({ ...one, pages: one.id === "chrome" ? 2 : 0 })) });
    equal((await sheet(page).getByText("Each browser keeps sign-ins of its own.").innerText()).startsWith("The browser windows and sign-ins that you use on the PC yourself are not used."), true);
    // of one browser there is nothing to choose, and a PC whose Ovis is older has to be brought on first
    equal(await sheet(page).getByRole("combobox").count(), 1);
    await see(sheet(page).locator("[data-row]").filter({ hasText: "맥미니" }).getByText("Edge", { exact: true }));
    await says("Update Ovis on this PC to choose its browser.");
    // which of them is the PC whose page this is
    equal(await sheet(page).getByText("This PC", { exact: true }).count(), 1);
    deepEqual([await shows(), await stay.count()], ["Automatic (Chrome)", 0]);
    const kept = pc.hold(/^PUT .*browsers$/);
    await list(page).click();
    await page.getByRole("option", { name: "Edge", exact: true }).click();
    // it is shown at once, and another one is chosen only once the PC has kept it
    await until(async () => await list(page).isDisabled() && await shows() === "Edge");
    kept();
    await says("2 open pages stay in Chrome.");
    deepEqual([await list(page).isDisabled(), await stay.count(), pc.choice!.chosen], [false, 1, "edge"]);
    pc.choiceFails = "PUT";
    await list(page).click();
    await page.getByRole("option", { name: "Brave", exact: true }).click();
    await says("Could not change it. Try again.");
    equal(await shows(), "Edge");
    pc.choiceFails = false;
    await list(page).click();
    await page.getByRole("option", { name: "Automatic (Chrome)", exact: true }).click();
    await gone(sheet(page).getByText("Could not change it. Try again."));
    equal(pc.choice!.chosen, null);
    // the search knows them by their names
    await sheet(page).getByRole("searchbox", { name: "Search settings" }).fill("brave");
    await see(sheet(page).getByRole("region", { name: "Search results" }).getByRole("combobox", { name: "Ovis browser: 쓰래드리퍼" }));
  } },

  "the settings say of a PC why there is no browser to choose": { ...PC, async walk({ page, pc, pcs, open }) {
    pc.gone("question:q1");
    // it stands alone: what is said is said of it
    pc.put({ ...pc.entities.get("pc") as Pc, others: [] });
    pcs.clear();
    pcs.set("", pc);
    const says = (what: string): Promise<void> => see(sheet(page).getByText(what, { exact: true })), none = async (): Promise<void> => equal(await sheet(page).getByRole("combobox").count(), 0);
    await comes(page, pc, open, { ...three(), browsers: [...three().browsers.slice(0, 2), { id: "edge", name: "Edge", gone: true }], chosen: "edge" });
    await says("Edge is not installed any more, so pages open in Chrome.");
    equal(await sheet(page).getByText("This PC", { exact: true }).count(), 0);
    await list(page).click();
    equal(await page.getByRole("option", { name: "Edge", exact: true }).getAttribute("aria-disabled"), "true");
    await page.getByRole("option", { name: "Brave", exact: true }).click();
    await gone(sheet(page).getByText("Edge is not installed any more, so pages open in Chrome."));
    await comes(page, pc, open, { browsers: [], chosen: null, auto: null, opens: null, fixed: "/opt/thorium/thorium" });
    await says("OVIS_CHROME_PATH on this PC names it: /opt/thorium/thorium");
    await none();
    await comes(page, pc, open, { browsers: [], chosen: null, auto: null, opens: null });
    await says("Chrome, Edge, Brave or Chromium has to be installed on this PC.");
    await none();
    pc.choiceFails = true;
    await comes(page, pc, open, three());
    await says("This PC's browsers could not be read.");
    pc.choiceFails = false;
    await sheet(page).getByRole("button", { name: "Retry", exact: true }).click();
    await see(list(page));
    // it is asked nothing while it cannot answer, and nothing by a device that may not choose
    pc.off = true;
    pc.cut();
    await says("No connection");
    pc.off = false;
    await see(list(page));
    pc.watch = true;
    pc.cut();
    await says("This device can only watch.");
    await none();
    let asked = 0;
    page.on("request", (request) => { if (new URL(request.url()).pathname === "/v1/browsers") asked += 1; });
    await comes(page, pc, open, three());
    await says("This device can only watch.");
    equal(asked, 0);
  } },
};

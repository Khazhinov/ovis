import { deepEqual, equal, ok } from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import type { AgentCatalogResponse } from "../protocol/settings-agents.ts";
import type { Agents, Pane, Pc, Workspace } from "../protocol/v1.ts";
import type { ScriptedPc } from "./server.ts";
import { gone, see, until, type Ways } from "./ways.ts";

const DESKTOP = { size: { width: 1280, height: 800 }, device: { platform: "Linux x86_64", touch: 0 } } as const, PHONE = { size: { width: 390, height: 844 } } as const;
type One = Agents["agents"][number];
const CLAUDE: One = { id: "claude", name: "Claude Code", first: true, permissions: ["acceptEdits", "plan"] }, CODEX: One = { id: "codex", name: "Codex", first: true };

/** Nothing is open on this PC, it knows of no other, and it has these agents, with which somebody is signed in. */
function empty(pc: ScriptedPc, ...agents: One[]): void {
  pc.gone(...[...pc.entities.keys()].filter((key) => key !== "pc"));
  pc.put({ ...pc.entities.get("pc") as Pc, workspaces: [], others: [] });
  Object.assign(pc, { knowsAgents: true, agents, signedOut: [] });
}
/** A workspace with one terminal in it, as it is opened on another device, or for the installer of an agent. */
function terminal(pc: ScriptedPc, id: string, name: string, agent: Pane["agent"] = null, folder = "/home/me/shop", installs?: string): void {
  const now = pc.entities.get("pc") as Pc, home = `${id}-home`;
  pc.terminal(id).print("$ ");
  pc.put({ kind: "pane", id, title: name, agent, folder, status: "idle", ...installs && { installs } } as Pane, { kind: "tab", id: `${id}-tab`, name: null, shape: { pane: id }, alone: null }, { kind: "workspace", id: home, name, folder, panes: [id], tabs: [`${id}-tab`] } as Workspace, { ...now, workspaces: [...now.workspaces, home] });
}
/** What the host opens for an installer where there is nothing yet (apps/host/panes/agent-catalog-install.ts), and what is left as somebody closes that. */
const opens = (pc: ScriptedPc, agent = CLAUDE): void => terminal(pc, "count", `Install ${agent.name}`, null, "/home/me", agent.id);
const closes = (pc: ScriptedPc): void => { pc.begun = {}; pc.ends("count"); };
const COMMANDS: Record<string, string> = { claude: "curl -fsSL https://claude.ai/install.sh | bash", codex: "curl -fsSL https://chatgpt.com/codex/install.sh | sh" };
/** What can be installed there, and of that what is there already. */
const catalogOf = (...there: string[]): AgentCatalogResponse => ({ platform: "linux", agents: [["pi", "Pi"], ["claude", "Claude Code"], ["codex", "Codex"], ["letta", "Letta"]].map(([id, name]) => {
  const installed = there.includes(id!);
  return { id: id!, name: name!, detect: { binaries: [id!] }, sign_in: null, install: { primary: { command: COMMANDS[id!] ?? `install ${id}` } }, no_install: null, min_version: null, state: { installed, binary: installed ? `/usr/local/bin/${id}` : null, on_path: installed, version: installed ? "1.0.0" : null, version_error: null, meets_min_version: installed ? true : null } };
}) });

const place = (page: Page): Locator => page.getByRole("region", { name: "New work", exact: true });
const words = (page: Page): Locator => place(page).getByRole("textbox", { name: "First message (optional)", exact: true });
const button = (page: Page, name: string | RegExp): Locator => place(page).getByRole("button", { name, exact: true });
const agent = (page: Page): Locator => place(page).getByRole("combobox", { name: "Agent", exact: true });
const asks = (page: Page): Locator => place(page).getByRole("heading", { name: "What should it do?", level: 1 });
const hasKeyboard = (on: Locator): Promise<void> => until(() => on.evaluate((one) => one === document.activeElement));
const path = (page: Page): string => new URL(page.url()).pathname;
/** What was asked of the PC, without the ids that each start gets. */
const begun = (pc: ScriptedPc): unknown[] => pc.layouts.map((change) => JSON.parse(JSON.stringify(change, (key, value) => key === "request" ? undefined : value as unknown)) as unknown);

/** On its side a phone is as wide as a window on a PC, and what stands where nothing is open is drawn in another place there. */
async function turned(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await until(() => place(page).evaluate((one) => one.closest("[role=dialog]") !== null === innerWidth < 769));
}
/** A finger of the browser's own that goes up the page, in Chromium. */
async function swipesUp(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!, own = await page.context().newCDPSession(page), at = (part: number) => [{ x: width / 3, y: height * (.7 - .5 * part) }];
  await own.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let step = 1; step <= 10; step++) { await own.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / 10) }); await Bun.sleep(16); }
  await own.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** Whether it can be pressed where it stands, and not behind the foot of the list. */
const canPress = (on: Locator): Promise<boolean> => on.evaluate((one) => { const { left, top, width, height } = one.getBoundingClientRect(), there = document.elementFromPoint(left + width / 2, top + height / 2); return there !== null && one.contains(there); });

export const BEGIN_WAYS: Ways = {
  "where nothing is open new work begins right there: with the words and one Enter, by the agent that this PC has": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await open("/");
    await see(asks(page));
    equal(await agent(page).innerText(), "Claude Code");
    await see(button(page, "Directory: Home folder"));
    // of what is there already nothing is said
    equal(await place(page).getByText(/install|sign/i).count(), 0);
    await see(page.locator(".list").getByText("Nothing is open on this PC."));
    // whoever has a keyboard writes at once, and an Enter alone begins nothing
    await hasKeyboard(words(page));
    await page.keyboard.press("Enter");
    await page.keyboard.type("Read the notes");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("and list what is left");
    await page.keyboard.press("Enter");
    await until(() => path(page).startsWith("/pane/"));
    deepEqual(begun(pc), [{ do: "new_workspace", folder: "~", start: { agent: "claude", first: { text: "Read the notes\nand list what is left" } } }]);
    await gone(place(page));
    // once it is over nothing of it is left in what stands there again
    pc.ends(decodeURIComponent(path(page).split("/")[2]!));
    await see(asks(page));
    equal(await words(page).inputValue(), "");
    equal(pc.layouts.length, 1);
  } },

  "where nothing is open no chat is fetched beside what begins there, and it is once that stands": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    const agents = pc.hold(/^agents$/);
    // by the page: its worker keeps all files for a time without a connection
    let chat = false;
    page.on("request", (request) => { chat ||= /\/face-[^/]*\.js/.test(request.url()); });
    await open("/");
    await until(() => pc.parts.includes("agents"));
    // on a slow line the form would stand behind all of it
    await Bun.sleep(400);
    equal(chat, false);
    agents();
    await see(asks(page));
    await until(() => chat);
  } },

  "where nothing is open the PC lists the models of an agent only once somebody looks there, or has chosen one": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, { ...CLAUDE, models: true, efforts: ["low", "high"] });
    pc.offers.set("claude", { models: [{ id: "opus", name: "Opus 5.6", efforts: ["low", "high"], usual: "high" }] });
    // it starts a program of the agent for that
    const asked = (): number => pc.came.filter((one) => one.endsWith("/v1/agents/claude/models")).length;
    await open("/");
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the notes");
    await Bun.sleep(500);
    equal(asked(), 0);
    await button(page, "Permissions and model").click();
    await place(page).getByRole("combobox", { name: "Model" }).selectOption({ label: "Opus 5.6" });
    await button(page, "Permissions and model: Opus 5.6").click();
    await gone(place(page).getByRole("combobox", { name: "Model" }));
    await see(button(page, "Permissions and model: Opus 5.6"));
    // that of the settings is called by its name too
    await words(page).fill("");
    pc.put({ ...pc.entities.get("pc") as Pc, settings: { claudeLaunchModel: "opus", claudeLaunchEffort: "low" } });
    await page.evaluate("sessionStorage.clear()");
    await page.reload();
    await see(button(page, "Permissions and model: Opus 5.6 · low"));
  } },

  "on a phone the first work begins in the list with one press, and that place is gone on every device once an agent works": { ...PHONE, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await open("/");
    await see(asks(page));
    // the keyboard of a phone comes for who asks for it
    equal(await words(page).evaluate((one) => one === document.activeElement), false);
    const other = await page.context().newPage();
    await other.goto(page.url());
    // an app just opened leads to what comes, until somebody touches it
    await asks(other).tap();
    await button(page, "Start").tap();
    await until(() => path(page).startsWith("/pane/"));
    deepEqual(begun(pc), [{ do: "new_workspace", folder: "~", start: { agent: "claude" } }]);
    await gone(place(other));
    await see(other.locator(".list .agents"));
    await page.goBack();
    await until(() => path(page) === "/");
    await see(page.locator(".list .agents"));
    equal(await place(page).count(), 0);
  } },

  "where nobody is signed in the place says so and signs in there, asks before it takes the place of a sign-in, and what was written waits": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    pc.signedOut = ["claude"];
    pc.signInRefusal = { code: "account_confirmation_required", message: "There is a sign-in" };
    pc.signIn = { ...pc.signIn, url: "https://claude.ai/oauth?code=1", wants_code: true };
    await open("/");
    const dialog = page.getByRole("dialog", { name: "Sign in to Claude Code" }), said = place(page).getByText("Claude Code needs you to sign in.");
    await see(said);
    await see(place(page).getByText("You do that on Claude's own page."));
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the notes");
    // nobody signs in without a press, nor over a sign-in that is there without another one
    await button(page, "Sign in").click();
    await see(dialog.getByText("This PC already has a sign-in for Claude Code. Continuing may replace it."));
    deepEqual(pc.signIns, []);
    await page.keyboard.press("Escape");
    await gone(dialog);
    await see(said);
    await button(page, "Sign in").click();
    await dialog.getByRole("button", { name: "Continue", exact: true }).click();
    const code = dialog.getByRole("textbox", { name: "Paste the code the page shows" });
    deepEqual(await dialog.getByRole("link", { name: "Open sign-in page" }).getAttribute("href"), "https://claude.ai/oauth?code=1");
    await code.fill("abc#state");
    await code.press("Enter");
    await until(() => pc.signIns.length === 2);
    deepEqual(pc.signIns, ["claude true true true", "/code one abc#state"]);
    pc.signedOut = [];
    pc.signIn = { ...pc.signIn, wants_code: false, ended: true, succeeded: true };
    // it closes by itself, and one goes on where one was
    await gone(dialog);
    await gone(said);
    await hasKeyboard(words(page));
    equal(await words(page).inputValue(), "Read the notes");
    await page.keyboard.press("Enter");
    await until(() => pc.layouts.length === 1);
    deepEqual(begun(pc), [{ do: "new_workspace", folder: "~", start: { agent: "claude", first: { text: "Read the notes" } } }]);
  } },

  "of two agents the one that somebody is signed in with is taken, and the other one says what it lacks once it is chosen": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE, CODEX);
    pc.signedOut = ["claude"];
    await open("/");
    const said = place(page).getByText("Claude Code needs you to sign in."), picks = async (name: string): Promise<void> => { await agent(page).click(); await page.getByRole("option", { name, exact: true }).click(); };
    await see(asks(page));
    equal(await agent(page).innerText(), "Codex");
    equal(await place(page).getByText(/sign in/).count(), 0);
    await picks("Claude Code");
    await see(said);
    // it is not for Ovis to forbid it: whoever knows better begins all the same
    ok(await button(page, "Start").isEnabled());
    await picks("Codex");
    await gone(said);
    // a plain terminal needs no words
    await picks("Shell");
    await see(place(page).getByRole("heading", { name: "New workspace", level: 1 }));
    equal(await words(page).count(), 0);
    // somebody signed in elsewhere, as in a terminal: it is known to whoever looks at the page again
    pc.signedOut = [];
    await picks("Claude Code");
    await see(said);
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    await gone(said);
  } },

  "on a PC without an agent one is installed right there, seen from two windows, and the first work begins in the same place": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.begun = {};
    await open("/");
    const none = (on: Page): Locator => place(on).getByRole("heading", { name: "No agent on this PC yet", level: 1 });
    await see(none(page));
    deepEqual(await place(page).getByRole("listitem").locator("b").allTextContents(), ["Claude Code", "Codex"]);
    // what a press does is said before it
    await see(place(page).getByText("curl -fsSL https://claude.ai/install.sh | bash", { exact: true }));
    await see(place(page).getByText("Install opens a terminal on this PC and runs the maker's own install command in it."));
    const other = await page.context().newPage();
    await other.goto(page.url());
    await see(none(other));
    deepEqual(pc.installs, []);
    await button(page, "Install Claude Code").click();
    await until(() => pc.installs.length === 1);
    // the terminal of the installer is nobody's work: the place stays, and says what goes on, also to whoever looks from elsewhere or loads the page again
    opens(pc);
    const installing = (on: Page): Locator => place(on).getByRole("heading", { name: "Installing Claude Code…", level: 1 });
    for (const each of [page, other]) { await see(installing(each)); await see(button(each, "Installing Claude Code… Open terminal")); equal(path(each), "/"); }
    await other.reload();
    await see(installing(other));
    equal(await place(other).getByRole("button", { name: /^(?:Try installing|Install) Claude Code/ }).count(), 0);
    await button(other, "Installing Claude Code… Open terminal").click();
    await until(() => path(other) === "/pane/count/terminal");
    await other.goBack();
    await see(installing(other));
    // its file is there a moment before it can be started
    pc.catalog = catalogOf("claude");
    await Bun.sleep(3_500);
    await see(installing(page));
    pc.agents = [CLAUDE];
    for (const each of [page, other]) { await see(asks(each)); equal(await agent(each).innerText(), "Claude Code"); }
    equal(path(page), "/");
    await button(page, "Start").click();
    await until(() => path(page).startsWith("/pane/"));
    deepEqual(begun(pc), [{ do: "new_workspace", folder: "~", start: { agent: "claude" } }]);
    deepEqual(pc.installs, ["claude"]);
    await gone(place(other));
  } },

  "an installer that ends without its agent says so in every window, and nothing is left of it once its terminal is closed": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.begun = {};
    await open("/");
    await button(page, "Install Claude Code").click();
    await until(() => pc.installs.length === 1);
    opens(pc);
    await see(place(page).getByRole("heading", { name: "Installing Claude Code…", level: 1 }));
    pc.begun = { claude: { pane_id: "count", ended: true } };
    const why = (on: Page): Locator => place(on).getByRole("alert").filter({ hasText: "Claude Code did not install. Its installer has ended. The terminal shows why." }), none = (on: Page): Locator => place(on).getByRole("heading", { name: "No agent on this PC yet", level: 1 });
    await see(why(page));
    await see(none(page));
    // also to whoever comes to it only then
    const other = await page.context().newPage();
    await other.goto(page.url());
    await see(why(other));
    await why(other).getByRole("button", { name: "Open terminal" }).click();
    await until(() => path(other) === "/pane/count/terminal");
    await other.goBack();
    // another try from there is seen here as well
    await button(other, "Try installing Claude Code again").click();
    for (const each of [page, other]) await see(place(each).getByRole("heading", { name: "Installing Claude Code…", level: 1 }));
    deepEqual(pc.installs, ["claude", "claude"]);
    pc.begun = { claude: { pane_id: "count", ended: true } };
    for (const each of [page, other]) await see(why(each));
    closes(pc);
    for (const each of [page, other]) { await see(button(each, "Install Claude Code")); await see(none(each)); equal(await place(each).getByRole("alert").count(), 0); }
    // what somebody puts right in the terminal itself is known here
    await button(page, "Install Claude Code").click();
    await until(() => pc.installs.length === 3);
    opens(pc);
    pc.begun = { claude: { pane_id: "count", ended: true } };
    for (const each of [page, other]) await see(why(each));
    pc.catalog = catalogOf("claude");
    pc.agents = [CLAUDE];
    for (const each of [page, other]) await see(asks(each));
  } },

  "what the PC says of an install that ended is no word on the next one, neither while that is asked for nor once it runs": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    opens(pc);
    pc.begun = { claude: { pane_id: "count", ended: true } };
    await open("/");
    const why = place(page).getByRole("alert").filter({ hasText: "Claude Code did not install." }), begins = pc.hold(/^agent-catalog\/install$/);
    /** The page looks again, and is answered once that is called. */
    const looks = async (): Promise<() => void> => { const asked = (): number => pc.parts.filter((path) => path === "agent-catalog").length, before = asked(), answer = pc.hold(/^agent-catalog$/); await until(() => asked() > before); return answer; };
    await see(why);
    const first = await looks();
    await button(page, "Try installing Claude Code again").click();
    first();
    await until(() => pc.installs.length === 1);
    (await looks())();
    await Bun.sleep(300);
    await see(button(page, "Installing Claude Code…"));
    equal(await why.count(), 0);
    const last = await looks();
    begins();
    await see(button(page, "Installing Claude Code… Open terminal"));
    pc.begun = { claude: { pane_id: "count", ended: true } };
    last();
    await Bun.sleep(300);
    await see(button(page, "Installing Claude Code… Open terminal"));
    equal(await why.count(), 0);
    // what it says of that one after this counts
    await see(why);
  } },

  "an agent that comes just as the page asks what there is can be started a moment later, and one that Ovis cannot start is not asked for on and on": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    const answers = pc.hold(/^agent-catalog$/);
    await open("/");
    await until(() => pc.parts.includes("agent-catalog"));
    // which can be started was answered before that
    pc.catalog = catalogOf("claude");
    pc.agents = [CLAUDE];
    answers();
    await see(asks(page));
    equal(await agent(page).innerText(), "Claude Code");
    pc.catalog = catalogOf("letta");
    pc.agents = [];
    await page.clock.install();
    await page.reload();
    await see(place(page).getByRole("heading", { name: "New workspace", level: 1 }));
    const asked = (): number => pc.came.filter((one) => one.includes("/v1/agents?")).length, before = asked();
    await page.clock.fastForward(3_500);
    await until(() => asked() === before + 1);
    for (let i = 0; i < 4; i += 1) { await page.clock.fastForward(3_500); await Bun.sleep(100); }
    equal(asked(), before + 1);
  } },

  "an install that takes too long says so, and another one that is begun elsewhere after it is seen here": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.begun = {};
    await page.clock.install();
    await open("/");
    await button(page, "Install Claude Code").click();
    await until(() => pc.installs.length === 1);
    opens(pc);
    const runs = button(page, "Installing Claude Code… Open terminal"), said = (why: string): Locator => place(page).getByRole("alert").getByText(why);
    const long = said("It is not certain whether Claude Code is installed. It takes too long. Look at its terminal before you try again."), over = said("Claude Code did not install. Its installer has ended. The terminal shows why.");
    await see(runs);
    await page.clock.fastForward(10 * 60_000);
    await see(long);
    // it goes on being said of the same one
    await page.clock.fastForward(10_000);
    await Bun.sleep(300);
    equal(await runs.count(), 0);
    pc.ends("count");
    terminal(pc, "again", "Install Claude Code", null, "/home/me", "claude");
    pc.begun = { claude: { pane_id: "again", ended: false } };
    await see(runs);
    await gone(long);
    await runs.click();
    await until(() => path(page) === "/pane/again/terminal");
    await page.goBack();
    await see(runs);
    await page.clock.fastForward(10 * 60_000);
    await see(long);
    // but not once that has ended
    pc.begun = { claude: { pane_id: "again", ended: true } };
    await until(async () => { await page.clock.fastForward(3_000); return await over.isVisible(); });
    await gone(long);
  } },

  "an install that is refused says why there, and other agents and a plain terminal are one press away": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.installRefusal = { code: "platform_unsupported", message: "Ovis has no install commands for this operating system" };
    await open("/");
    await button(page, "Install Codex").click();
    await see(place(page).getByRole("alert").getByText("Codex did not install. Ovis has no install commands for this operating system"));
    await see(button(page, "Try installing Codex again"));
    await button(page, "2 other agents").click();
    const settings = page.getByRole("dialog", { name: "Settings", exact: true });
    await see(settings.getByRole("heading", { name: "Agents", level: 1 }));
    // one that is installed there is known here as they close
    pc.agents = [CLAUDE];
    await page.keyboard.press("Escape");
    await gone(settings);
    await see(asks(page));
    pc.agents = [];
    await page.reload();
    await button(page, "Just open a terminal").click();
    await until(() => path(page).startsWith("/pane/"));
    deepEqual(begun(pc).at(-1), { do: "new_workspace", folder: "~" });
  } },

  "a PC that does not say what it has, or has an agent that Ovis cannot start, has the form with a plain terminal": { ...DESKTOP, async walk({ page, pc, open }) {
    const shell = async (): Promise<void> => {
      await open("/");
      await see(place(page).getByRole("heading", { name: "New workspace", level: 1 }));
      equal(await agent(page).innerText(), "Shell");
      equal(await place(page).getByText(/install/i).count(), 0);
    };
    // an older one says nothing of whether it knows its agents
    empty(pc);
    pc.knowsAgents = false;
    pc.signedOut = null;
    await shell();
    pc.knowsAgents = true;
    pc.catalogFail = true;
    await shell();
    pc.catalogFail = false;
    pc.catalog = catalogOf("letta");
    await shell();
    await button(page, "Start").click();
    await until(() => path(page).startsWith("/pane/"));
    deepEqual(begun(pc), [{ do: "new_workspace", folder: "~" }]);
  } },

  "a device that only watches is told that nothing is open, and is offered nothing": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.watch = true;
    await open("/");
    await see(page.getByRole("main").getByText("Nothing is open on this PC."));
    await page.setViewportSize({ width: 390, height: 844 });
    await see(page.locator(".list").getByText("Nothing is open on this PC."));
    await Bun.sleep(500);
    equal(await place(page).count(), 0);
    equal(pc.forbidden, 0);
    equal(pc.signedOutAsks, 0);
  } },

  "a small phone reaches all of the place with a finger": { size: { width: 667, height: 375 }, on: "chromium", async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    await open("/");
    const last = button(page, "Just open a terminal"), start = button(page, "Start");
    await last.waitFor();
    equal(await canPress(last), false);
    await swipesUp(page);
    await until(() => canPress(last));
    pc.agents = [{ ...CLAUDE, models: true, efforts: ["low", "high"] }];
    await page.reload();
    await start.waitFor();
    equal(await canPress(start), false);
    await swipesUp(page);
    await until(() => canPress(start));
    // also with all that unfolds in it
    await button(page, "Permissions and model").tap();
    await see(place(page).getByRole("combobox", { name: "Permissions" }));
    equal(await canPress(start), false);
    for (let swipes = 0; swipes < 4 && !await canPress(start); swipes += 1) { await swipesUp(page); await Bun.sleep(400); }
    ok(await canPress(start));
    // what was chosen there is said in words, also once it is folded away again
    await place(page).getByRole("combobox", { name: "Permissions" }).selectOption("plan");
    await button(page, "Permissions and model: Plan").tap();
    await gone(place(page).getByRole("combobox", { name: "Permissions" }));
    await see(button(page, "Permissions and model: Plan").getByText("Plan", { exact: true }));
    // nothing of it is wider than the phone
    equal(await page.evaluate("document.documentElement.scrollWidth > innerWidth"), false);
  } },

  "on a phone a workspace without an agent gets its first one as a tab there, and another folder a workspace of its own": { ...PHONE, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    terminal(pc, "log", "shop");
    await open("/");
    await see(asks(page));
    await see(page.locator(".list").getByRole("link", { name: /shop/ }));
    await words(page).fill("Read the notes");
    await button(page, "Start").tap();
    await until(() => pc.layouts.length === 1);
    deepEqual(begun(pc), [{ do: "new_tab", workspace: "log-home", folder: "/home/me/shop", start: { agent: "claude", first: { text: "Read the notes" } } }]);
    await until(() => path(page).startsWith("/pane/"));
    const id = decodeURIComponent(path(page).split("/")[2]!);
    // the PC has not told yet that the agent runs, and the place does not come back for that
    await page.goBack();
    await until(() => path(page) === "/");
    for (let i = 0; i < 10; i += 1) { equal(await place(page).count(), 0); await Bun.sleep(50); }
    pc.ends(id);
    await see(asks(page));
    await button(page, "Directory: shop").tap();
    const folder = place(page).getByRole("textbox", { name: "Directory", exact: true });
    equal(await folder.inputValue(), "/home/me/shop");
    await folder.fill("/home/me/web");
    await button(page, "Start").tap();
    await until(() => pc.layouts.length === 2);
    deepEqual(begun(pc)[1], { do: "new_workspace", folder: "/home/me/web", start: { agent: "claude" } });
  } },

  "beside a workspace without an agent the list has a row that begins the first one there, until an agent works": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CODEX);
    // an installer's terminal is no work
    opens(pc, CODEX);
    // what was begun last on this device was a plain terminal, and the row says otherwise
    await page.addInitScript("localStorage.setItem('ovis:new-session-agent', '')");
    await open("/pane/count/terminal");
    const row = page.locator(".list").getByRole("link", { name: "Start Codex" });
    await Bun.sleep(3_500);
    equal(await row.count(), 0);
    terminal(pc, "log", "shop");
    await see(row);
    await row.click();
    const form = page.getByRole("dialog", { name: /^New tab/ });
    await until(async () => await form.getByRole("combobox", { name: "Agent", exact: true }).innerText() === "Codex");
    await form.getByRole("button", { name: "Start", exact: true }).click();
    await until(() => pc.layouts.length === 1);
    deepEqual(begun(pc), [{ do: "new_tab", workspace: "log-home", folder: "/home/me/shop", start: { agent: "codex" } }]);
    await gone(row);
    await Bun.sleep(300);
    equal(await row.count(), 0);
  } },

  "an agent that is installed meanwhile is offered beside a workspace that has none, once the settings are closed or its installer is done": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc);
    pc.catalog = catalogOf();
    pc.begun = {};
    terminal(pc, "log", "shop");
    await open("/pane/log/terminal");
    const row = (name: string): Locator => page.locator(".list").getByRole("link", { name: `Start ${name}` }), asked = (): number => pc.came.filter((one) => one.includes("/v1/agents?")).length;
    await until(() => asked() === 1);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await see(page.getByRole("dialog", { name: "Settings", exact: true }));
    pc.agents = [CODEX];
    await page.keyboard.press("Escape");
    await see(row("Codex"));
    pc.agents = [];
    await page.reload();
    const before = asked();
    await until(() => asked() > before);
    // somebody begins it on another device
    const looks = pc.parts.length;
    pc.begun = { claude: { pane_id: "count", ended: false } };
    opens(pc);
    await until(() => pc.parts.slice(looks).includes("agent-catalog"));
    equal(await row("Claude Code").count() + await row("Codex").count(), 0);
    pc.catalog = catalogOf("claude");
    pc.agents = [CLAUDE];
    await see(row("Claude Code"));
  } },

  "a phone that is turned while the first work is on its way begins nothing twice, and loses no word where the PC refuses it": { ...PHONE, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    const answers = pc.hold(/^\/v1\/layout$/);
    pc.refuses = "There is no room for another terminal.";
    await open("/");
    await words(page).fill("Read the notes");
    await button(page, "Start").tap();
    await until(() => pc.parts.includes("/v1/layout"));
    await turned(page);
    await see(place(page).getByRole("status").getByText("Starting…"));
    equal(await button(page, "Start").count(), 0);
    answers();
    await until(async () => await words(page).inputValue() === "Read the notes");
    await see(place(page).getByText("There is no room for another terminal."));
    equal(pc.layouts.length, 1);
    pc.refuses = null;
    await button(page, "Start").tap();
    await until(() => pc.layouts.length === 2);
    deepEqual(begun(pc)[1], { do: "new_workspace", folder: "~", start: { agent: "claude", first: { text: "Read the notes" } } });
  } },

  "what somebody has begun before they turned their phone is waited for until its agent is there, or none has come of it": { ...PHONE, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await page.clock.install();
    // the PC answers before it tells of the terminal
    const answers = [pc.hold(/^\/v1\/layout$/)];
    pc.onChange = () => Promise.resolve("late");
    await open("/");
    const on = place(page).getByRole("status").getByText("Starting…"), begins = async (): Promise<void> => {
      await button(page, "Start").tap();
      await until(() => pc.parts.filter((one) => one === "/v1/layout").length === answers.length);
      await turned(page);
      await see(on);
      answers.at(-1)!();
      await until(() => pc.layouts.length === answers.length);
      for (let i = 0; i < 8; i += 1) { equal(await button(page, "Start").count(), 0); await Bun.sleep(50); }
    };
    await begins();
    await turned(page);
    await see(on);
    // it has ended at once, and is never told of
    await page.clock.fastForward(10_000);
    await see(button(page, "Start"));
    answers.push(pc.hold(/^\/v1\/layout$/));
    await begins();
    terminal(pc, "late", "me", null, "/home/me");
    await see(page.locator(".list a[href*='/pane/late']"));
    for (let i = 0; i < 8; i += 1) { equal(await button(page, "Start").count(), 0); await Bun.sleep(50); }
    terminal(pc, "late", "me", CLAUDE, "/home/me");
    await until(async () => await place(page).count() === 0);
    equal(pc.layouts.length, 2);
  } },

  "nothing leads away from whoever writes where nothing is open, nor takes their words: neither another device nor a cut": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await open("/");
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the");
    // somebody begins on another device meanwhile
    terminal(pc, "log", "shop", CLAUDE);
    await see(page.locator(".list").getByRole("link", { name: /shop/ }));
    await page.keyboard.type(" notes");
    equal(path(page), "/");
    // longer than a cut that nobody is told of
    pc.off = true;
    pc.cut();
    await see(place(page).getByRole("status").filter({ hasText: "No connection" }));
    ok(await button(page, "Start").isDisabled());
    await page.keyboard.type(" here");
    pc.off = false;
    await until(() => button(page, "Start").isEnabled());
    equal(await words(page).inputValue(), "Read the notes here");
    await hasKeyboard(words(page));
    // the device may only watch from now on, and then more again
    for (const watches of [true, false]) {
      pc.watch = watches;
      pc.cut();
      await until(async () => await button(page, "Start").isDisabled() === watches);
      await Bun.sleep(300);
      equal(await button(page, "Start").isDisabled(), watches);
      equal(await words(page).inputValue(), "Read the notes here");
    }
    // whoever takes their words back is led to what is open
    await words(page).fill("");
    await until(() => path(page).startsWith("/pane/log"));
  } },

  "what is written where nothing is open and in the window of new work is one": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await open("/");
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the notes");
    await page.getByRole("button", { name: /^PCs: / }).click();
    await page.getByRole("menuitem", { name: "New work" }).click();
    const form = page.getByRole("dialog", { name: "New workspace" }), its = form.getByRole("textbox", { name: "First message (optional)", exact: true });
    await until(async () => await its.inputValue() === "Read the notes");
    await its.fill("Read them all");
    await page.keyboard.press("Escape");
    await gone(form);
    await until(async () => await words(page).inputValue() === "Read them all");
    await hasKeyboard(words(page));
    equal(pc.layouts.length, 0);
  } },

  "in a narrow window whoever closes the settings is back at their link, and not in the words above it": { size: { width: 390, height: 844 }, device: DESKTOP.device, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    await open("/");
    await see(words(page));
    // Safari leaves the keyboard on the page as a link is pressed
    await page.evaluate("document.activeElement.blur(); document.querySelector(\"footer a[href$='/settings']\").click()");
    const settings = page.getByRole("dialog", { name: "Settings", exact: true });
    await see(settings);
    await page.goBack();
    await gone(settings);
    await hasKeyboard(page.getByRole("link", { name: "Settings", exact: true }));
  } },

  "by the keyboard alone the folder and the permissions are chosen where nothing is open": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    pc.files.set("/~/web/a.ts", "a");
    await open("/");
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the notes");
    await page.keyboard.press("Tab");
    await hasKeyboard(agent(page));
    await page.keyboard.press("Tab");
    await hasKeyboard(button(page, "Directory: Home folder"));
    equal(await button(page, "Directory: Home folder").getAttribute("aria-expanded"), "false");
    await page.keyboard.press("Enter");
    // the folders of the PC are there at once
    await see(button(page, "web"));
    await button(page, "web").press("Enter");
    await until(async () => await place(page).getByRole("textbox", { name: "Directory", exact: true }).inputValue() !== "~" && await button(page, "Use this folder").isEnabled());
    await button(page, "Use this folder").press("Enter");
    // it is chosen, and folds again
    await hasKeyboard(button(page, "Directory: web"));
    await page.keyboard.press("Tab");
    await hasKeyboard(button(page, "Permissions and model"));
    await page.keyboard.press("Enter");
    await place(page).getByRole("combobox", { name: "Permissions" }).selectOption("plan");
    await see(button(page, "Permissions and model: Plan"));
    await button(page, "Permissions and model: Plan").press("Enter");
    await words(page).press("Enter");
    await until(() => pc.layouts.length === 1);
    const [change] = begun(pc) as { folder: string }[];
    ok(change!.folder.endsWith("~/web"), change!.folder);
    deepEqual({ ...change, folder: "" }, { do: "new_workspace", folder: "", start: { agent: "claude", permission: "plan", first: { text: "Read the notes" } } });
  } },

  "a start that the PC refuses says why where nothing is open, and one without an answer that it may have begun": { ...DESKTOP, async walk({ page, pc, open }) {
    empty(pc, CLAUDE);
    pc.refuses = "There is no room for another terminal.";
    await open("/");
    await hasKeyboard(words(page));
    await page.keyboard.type("Read the notes");
    await page.keyboard.press("Enter");
    await see(place(page).getByRole("status").getByText("There is no room for another terminal."));
    equal(await words(page).inputValue(), "Read the notes");
    pc.refuses = null;
    pc.onChange = () => null;
    pc.loseNext = 1;
    await button(page, "Start").click();
    await see(place(page).getByRole("status").getByText("No answer from the PC. It may have started all the same: look in the list first."));
    await see(button(page, "Start all the same"));
    equal(pc.layouts.length, 2);
  } },

  "where another PC has work open that comes first, and nobody waits for what is on one that is off": { ...DESKTOP, async walk({ page, pc, pcs, open }) {
    pc.gone(...[...pc.entities.keys()].filter((key) => key !== "pc"));
    pc.put({ ...pc.entities.get("pc") as Pc, workspaces: [] });
    Object.assign(pc, { knowsAgents: true, agents: [CLAUDE], signedOut: [] });
    await open("/");
    await see(page.getByRole("main").getByText("Pick an agent on the left."));
    equal(await place(page).count(), 0);
    for (const id of ["mini", "hatch"]) { pcs.get(id)!.off = true; pcs.get(id)!.cut(); }
    await see(asks(page));
    // it says on which PC that is
    await see(place(page).getByText("쓰래드리퍼", { exact: true }));
  } },
};

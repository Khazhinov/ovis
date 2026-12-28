/**
 * POST /api/agent-catalog/install: an agent's official install command run where the user sees it.
 * The server picks the command from the catalog by the agent's id and this PC's platform; a request
 * never carries a command. It opens a terminal tab and types the command into its shell, so every
 * line shows and Ctrl+C stops it; nothing is run in the background. What was installed is read
 * again through GET /api/agent-catalog.
 * The dispatcher in index.ts runs the access gate first: a watching device cannot reach this.
 */
import { homedir } from "node:os";
import { AGENT_CATALOG, catalogPlatform, commandProblems, type AgentCatalogEntry, type AgentCatalogResponse, type AgentTabStarted, type CatalogPlatform } from "../../../packages/protocol/agent-catalog.ts";
import { hcMachine } from "../herdr-core/runtime.ts";
import { paneProcessInfo, sessionSnapshot, tabClose, tabCreate, workspaceCreate } from "../herdr/client.ts";
import { ovisWriter, admitted, inputController } from "../terminal/input-ledger.ts";
import { badRequest, conflictResponse, jsonResponse, readJsonObject, setRequestRoute } from "../platform/http.ts";
import { errorResponse } from "../herdr/worded-errors.ts";
import { paneShell } from "../agents/common/shell-agent.ts";
import type { PaneShell } from "../platform/shell-quote.ts";
import { descendantProcesses, windowsProcessTable, type ProcessRow } from "../platform/windows-processes.ts";

export const INSTALL_PATH = "/api/agent-catalog/install";

async function openTab(label: string, home: string): Promise<{ paneId: string; tabId: string; workspaceId: string }> {
  const snapshot = await sessionSnapshot();
  const workspace = snapshot.workspaces[0];
  const options = { cwd: home, label };
  const created = workspace ? await tabCreate({ ...options, workspaceId: workspace.workspace_id }) : await workspaceCreate(options);
  return { paneId: created.root_pane.pane_id, tabId: created.tab.tab_id, workspaceId: created.tab.workspace_id };
}

const SHELL_WAIT_MS = 10_000;
const INSTALL_START_MS = 120_000;
const INSTALL_CAP_MS = 30 * 60_000;
/** An installer has none of its programs in front for a moment between two of them: it is told to have ended once that lasts so long. */
const QUIET_MS = 1_000;
/** One that ends at once, as without a network, is seen by nobody: so long after its line was typed it is told to have ended, unless it is seen to run after all. */
const UNSEEN_MS = 15_000;

export interface InstallClock { now(): number; sleep(ms: number, signal?: AbortSignal): Promise<void> }
const realClock: InstallClock = {
  now: () => Date.now(),
  sleep: (ms, signal) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
  }),
};

const TIMED_OUT = Symbol("timed out");
async function within<T>(work: Promise<T>, ms: number, clock: InstallClock): Promise<T | typeof TIMED_OUT> {
  const settled = new AbortController();
  try {
    return await Promise.race([work, clock.sleep(ms, settled.signal).then((): typeof TIMED_OUT => TIMED_OUT)]);
  } finally {
    settled.abort();
  }
}

/**
 * The shell running in a new pane: POSIX off Windows; on Windows the one herdr reports in front once
 * it starts, or null when herdr names neither PowerShell nor cmd.exe within `waitMs` in all, slow
 * answers included. Nothing is typed into a shell that is not known.
 */
async function shellOf(paneId: string, platform: CatalogPlatform, waitMs: number, clock: InstallClock): Promise<PaneShell | null> {
  if (platform !== "windows") return "posix";
  const deadline = clock.now() + waitMs;
  for (;;) {
    const left = deadline - clock.now();
    if (left <= 0) return null;
    const info = await within(paneProcessInfo(paneId), left, clock);
    if (info === TIMED_OUT) return null;
    const argv0 = info?.foreground_processes?.[0]?.argv?.[0];
    const shell = argv0 === undefined ? null : paneShell(argv0);
    if (shell !== null && shell !== "posix") return shell;
    const pause = Math.min(250, deadline - clock.now());
    if (pause <= 0) return null;
    await clock.sleep(pause);
  }
}

async function closeUnstarted(tabId: string): Promise<void> {
  await tabClose(tabId).catch(() => undefined);
}

const shellUnknown = () => conflictResponse("shell_unknown", "Ovis could not tell which shell the new tab runs, so it typed nothing there");

/** The fields the route takes; any other field is refused, so a request cannot carry a command or a platform. */
const INSTALL_FIELDS: readonly string[] = ["agent", "alternative"];

/** `quietSince` and `over` are what `begun` saw: since when no installer runs in its tab, and that it has ended, whatever somebody runs there after it. */
type Running = { paneId: string | null; typedAt: number | null; seenRunning: boolean; quietSince: number | null; over: boolean };

/** Types `text` into the pane's shell and runs it: the Enter a person presses (CR) on POSIX, the Enter key on Windows (see shell-agents.ts). */
async function typeAndRun(paneId: string, text: string, shell: PaneShell): Promise<void> {
  if (shell === "posix") {
    await inputController.sendText(ovisWriter("agent"), paneId, `${text}\r`);
    return;
  }
  await inputController.sendText(ovisWriter("agent"), paneId, text);
  await inputController.sendKeys(ovisWriter("agent"), paneId, ["Enter"]);
}

export class AgentInstaller {
  constructor(
    private readonly platform: CatalogPlatform | null = catalogPlatform(process.platform),
    private readonly home: string = homedir(),
    private readonly options: { shellWaitMs?: number; startWindowMs?: number; capMs?: number; processTable?: () => Promise<ProcessRow[]>; clock?: InstallClock } = {},
  ) {}

  get #clock(): InstallClock {
    return this.options.clock ?? realClock;
  }

  async #inNewTab(tabId: string, work: () => Promise<Response | null>, refused: () => Response): Promise<Response> {
    let response: Response | null;
    try {
      response = await work();
    } catch (error) {
      await closeUnstarted(tabId);
      throw error;
    }
    if (response === null) {
      await closeUnstarted(tabId);
      return refused();
    }
    return response;
  }

  async handle(request: Request, pathname: string): Promise<Response | null> {
    if (pathname !== INSTALL_PATH) return null;
    setRequestRoute(pathname);
    if (request.method !== "POST") return badRequest("method_not_allowed", "use POST");
    const body = await readJsonObject(request);
    if (body instanceof Response) return body;
    const extra = Object.keys(body).filter((field) => !INSTALL_FIELDS.includes(field));
    if (extra.length > 0) return badRequest("unknown_field", `This route does not take ${extra.join(", ")}`);
    const entry = AGENT_CATALOG.find((candidate) => candidate.id === body["agent"]);
    if (!entry) return badRequest("unknown_agent", "Name an agent from GET /api/agent-catalog");
    // another machine of the core: this PC's commands, paths and home folder are not that machine's
    if (hcMachine() !== null) return conflictResponse("other_machine", "Install agents from a terminal on this machine: Ovis cannot run them there for it");
    if (this.platform === null) return conflictResponse("platform_unsupported", "Ovis has no install commands for this operating system");
    try {
      return await this.#install(entry, this.platform, body);
    } catch (error) {
      return errorResponse(error);
    }
  }

  readonly #running = new Map<string, Running>();

  /**
   * Whether a program other than the shell runs in the pane: one herdr names in front off Windows;
   * on Windows, where herdr names only the shell, one below the shell in the process table. Null
   * when that cannot be read.
   */
  async #programRunning(paneId: string, platform: CatalogPlatform): Promise<boolean | null> {
    const info = await paneProcessInfo(paneId).catch(() => undefined);
    const shellPid = info?.shell_pid;
    if (typeof shellPid !== "number") return null;
    if (platform === "windows") {
      const rows = await (this.options.processTable ?? windowsProcessTable)();
      return rows.length === 0 ? null : descendantProcesses(rows, shellPid).length > 0;
    }
    const front = info?.foreground_processes ?? [];
    return front.length === 0 ? null : front.some((process) => process.pid !== shellPid);
  }

  /** Whether an install is to be spoken of: its tab is there, and it began within INSTALL_CAP_MS. */
  async #isThere({ paneId, typedAt }: Running): Promise<boolean> {
    if (typedAt !== null && this.#clock.now() - typedAt >= (this.options.capMs ?? INSTALL_CAP_MS)) return false;
    return (await sessionSnapshot()).panes.some((pane) => pane.pane_id === paneId);
  }

  /**
   * The installs begun here, by agent: the tab each runs in while that is there, and whether its installer has
   * ended, so that a window that did not begin one, or was loaded again, can follow it too. On Windows a
   * script runs in the shell itself between the programs it starts, so no end is told there.
   */
  async begun(): Promise<NonNullable<AgentCatalogResponse["installs"]>> {
    const { platform } = this;
    if (platform === null) return {};
    const told = await Promise.all([...this.#running].map(async ([agent, running]) => {
      const { paneId } = running;
      if (paneId === null || !(await this.#isThere(running))) return [];
      if (running.over || platform === "windows") return [[agent, { pane_id: paneId, ended: running.over }] as const];
      const program = await this.#programRunning(paneId, platform), now = this.#clock.now();
      if (program) running.seenRunning = true;
      running.quietSince = program === false ? running.quietSince ?? now : null;
      const quiet = running.quietSince === null ? 0 : now - running.quietSince;
      running.over = running.seenRunning && quiet >= QUIET_MS;
      return [[agent, { pane_id: paneId, ended: running.over || (program === false && !running.seenRunning && running.typedAt !== null && now - running.typedAt >= UNSEEN_MS) }] as const];
    }));
    return Object.fromEntries(told.flat());
  }

  /**
   * Whether an earlier install still runs. It does while its own request starts it, and while its
   * installer runs in its tab. It ends when its tab closes, when the tab is back at its shell after
   * the installer was seen running (success or failure alike), when no installer was seen running
   * within INSTALL_START_MS of the command being typed, or at INSTALL_CAP_MS whatever the tab shows.
   * Finding the agent installed never ends it: an installer may put its binary in place first.
   */
  async #stillRunning(running: Running, platform: CatalogPlatform): Promise<boolean> {
    if (running.paneId === null || running.typedAt === null) return true;
    if (!(await this.#isThere(running))) return false;
    const program = await this.#programRunning(running.paneId, platform);
    if (program !== false) {
      if (program) running.seenRunning = true;
      return true;
    }
    return !running.seenRunning && this.#clock.now() - running.typedAt < (this.options.startWindowMs ?? INSTALL_START_MS);
  }

  async #install(entry: AgentCatalogEntry, platform: CatalogPlatform, body: Record<string, unknown>): Promise<Response> {
    const install = entry.install[platform];
    if (install === null) return conflictResponse("no_install_command", entry.no_install[platform] ?? "No official install command for this operating system");
    const index = body["alternative"];
    if (index !== undefined && !(Number.isInteger(index) && (index as number) >= 0 && (index as number) < install.alternatives.length)) {
      return badRequest("invalid_alternative", "alternative is the index of one of the platform's alternatives");
    }
    const method = index === undefined ? install.primary : install.alternatives[index as number]!;
    // the catalog's own check again, right before the text is typed: a command that fails it never runs
    if (commandProblems(entry).length > 0) return conflictResponse("command_refused", "This install command is not one of the vendor's own; it was not run");
    const held = this.#running.get(entry.id);
    // checked again after the wait: two requests that both saw an ended install do not both start one
    if (held !== undefined && (await this.#stillRunning(held, platform) || this.#running.get(entry.id) !== held)) {
      return conflictResponse("install_running", `${entry.name} is already being installed on this PC. Wait for its tab to finish, or close it.`);
    }
    const running: Running = { paneId: null, typedAt: null, seenRunning: false, quietSince: null, over: false };
    this.#running.set(entry.id, running);
    let started = false;
    try {
      const { paneId, tabId, workspaceId } = await openTab(`Install ${entry.name}`, this.home);
      running.paneId = paneId;
      let shell: PaneShell | null = null;
      // the look at the tab's shell runs once the pane's write gate admitted the line, held until it is typed
      // (apps/host/terminal/input-ledger.ts)
      return await this.#inNewTab(tabId, () => admitted(paneId, ovisWriter("agent"), async () => {
        shell = await shellOf(paneId, platform, this.options.shellWaitMs ?? SHELL_WAIT_MS, this.#clock);
        return shell === null || shell !== method.shell ? null : undefined;
      }, async () => {
        await typeAndRun(paneId, method.command, shell!);
        running.typedAt = this.#clock.now();
        started = true;
        return jsonResponse({ pane_id: paneId, workspace_id: workspaceId, command: method.command, shell: shell! } satisfies AgentTabStarted);
      }), () => shell === null ? shellUnknown() : conflictResponse("shell_mismatch", `This command is for ${method.shell}; the new tab runs ${shell}. Choose the other command.`));
    } finally {
      if (!started && this.#running.get(entry.id) === running) this.#running.delete(entry.id);
    }
  }
}

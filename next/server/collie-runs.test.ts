import { afterEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { until } from "./collie.fixture.ts";
import { RUNNER, Runs } from "./collie-runs.ts";

const runs = it.skipIf(process.platform === "win32"), open: (() => unknown)[] = [], never = new AbortController().signal;
afterEach(async () => { for (const ends of open.splice(0).reverse()) await ends(); });
/** The runner in a shell of its own, as the terminal of an agent has it. */
async function there() {
  const all = realpathSync(mkdtempSync(join(tmpdir(), "runs-"))), run = join(all, "run"), home = join(all, "ho'me");
  open.push(() => { rmSync(all, { recursive: true, force: true }); });
  for (const folder of [run, home]) mkdirSync(folder);
  const shell = Bun.spawn(["sh", "-c", `${RUNNER}\nwait $R`], { env: { ...process.env, D: run, LC_ALL: "xx_XX.UTF-8" }, stdin: "ignore", stdout: "ignore", stderr: "inherit", detached: true });
  const ends = async (): Promise<void> => { try { process.kill(-shell.pid, "SIGKILL"); } catch { /* it has ended */ } await shell.exited; };
  open.push(ends);
  await until(() => existsSync(join(run, "runs/next")));
  return { run, home, ends, at: new Runs(run), of: (name: string, file: string) => join(run, "runs", name, file) };
}
const lives = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

runs("runs a command in the home as it is written, and tells what it said and how it ended", async () => {
  const { home, at } = await there();
  expect(at.begin("a", `pwd; echo "it's \\"$((1 + 1))\\""; echo lost >&2; exit 3`, home)).toBe(true);
  expect(await at.over("a", { stops: never })).toEqual({ text: `${home}\nit's "2"\nlost\n\nIt ended with 3.`, isError: true });
  // and finds the surroundings as they were
  expect(at.begin("b", 'test -z "${PERL_BADLANG+x}"', home)).toBe(true);
  expect(await at.over("b", { stops: never })).toEqual({ text: "It said nothing.", isError: false });
}, 20_000);

runs("never runs one twice, and tells another Ovis what came of it", async () => {
  const { run, home, at } = await there(), count = join(home, "count");
  expect(at.begin("a", "echo once >> count", home)).toBe(true);
  await at.over("a", { stops: never });
  expect([at.begin("a", "echo once >> count", home), await new Runs(run).over("a", { stops: never })]).toEqual([false, { text: "It said nothing.", isError: false }]);
  expect(readFileSync(count, "utf8")).toBe("once\n");
}, 20_000);

runs("ends all that a command has begun once somebody stops it, or its time is over, and lets one go that has not begun", async () => {
  const { home, at, of } = await there(), stops = new AbortController();
  at.begin("a", "sleep 60 & echo $! > child; wait", home);
  await until(() => existsSync(join(home, "child")) && readFileSync(join(home, "child"), "utf8") !== "");
  const child = Number(readFileSync(join(home, "child"), "utf8")), over = at.over("a", { stops: stops.signal });
  // it waits for the one before it
  at.begin("b", "echo b > b", home);
  stops.abort();
  const late = at.over("b", { stops: stops.signal });
  expect(await over).toMatchObject({ isError: true, text: expect.stringContaining("The person stopped it.") });
  expect(await late).toEqual({ text: "The person stopped it. It had not begun.", isError: true });
  await until(() => !lives(child));
  at.begin("c", "sleep 60", home);
  expect(await at.over("c", { ms: 1_000, stops: never })).toMatchObject({ isError: true, text: expect.stringContaining("after 1 seconds") });
  expect([existsSync(join(home, "b")), existsSync(of("b", "group"))]).toEqual([false, false]);
}, 30_000);

runs("says that nobody knows where the shell that ran it is gone, and begins nothing without one", async () => {
  const { home, at, of, ends } = await there();
  at.begin("a", "echo begun; sleep 60", home);
  await until(() => existsSync(of("a", "out")) && readFileSync(of("a", "out"), "utf8") === "begun\n");
  const group = Number(readFileSync(of("a", "group"), "utf8"));
  await ends();
  expect(await at.over("a", { stops: never })).toMatchObject({ isError: true, text: expect.stringMatching(/^begun\n\nNobody knows how it ended/) });
  expect(at.begin("b", "echo b > b", home)).toBe(false);
  process.kill(-group, "SIGKILL");
}, 20_000);

runs("tells the end of what is long, and ends one that says too much", async () => {
  const { home, at } = await there();
  at.begin("a", "seq 1 30000; echo last", home);
  const { text, isError } = (await at.over("a", { stops: never }))!;
  expect([text.length < 61_000, text.startsWith("("), text.endsWith("30000\nlast\n"), isError]).toEqual([true, true, true, false]);
  at.begin("b", "yes", home);
  expect(await at.over("b", { stops: never })).toMatchObject({ isError: true, text: expect.stringContaining("it said too much") });
}, 30_000);

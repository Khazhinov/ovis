import { coreConnection, hcMachine, runtime } from "../herdr-core/runtime.ts";
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import type { HerdrMods, LimitRow, SpaceFolder } from "../../../packages/protocol/herdr-mods.ts";

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
}
const label = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 96) : "";
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;

export function folders(value: unknown, machine: string): SpaceFolder[] {
  const groups = new Map<string, SpaceFolder>();
  const prefix = machine ? machine + "/" : "";
  for (const group of records(value)) {
    const id = label(group["id"]), name = label(group["name"]);
    if ((group["machine"] ?? "") !== machine || !id || !name || groups.has(id)) continue;
    const raw: unknown = group["spaces"];
    const spaces = Array.isArray(raw) ? raw.flatMap((item: unknown) =>
      typeof item === "string" && item.startsWith(prefix) && !item.slice(prefix.length).includes("/") ? [item.slice(prefix.length)] : []) : [];
    groups.set(id, { id, name, parent: label(group["parent"]) || null, folded: group["folded"] === true, spaces });
  }
  return [...groups.values()];
}

async function config(path: string) {
  const info = await stat(path);
  if (!info.isFile() || info.size > 4_194_304) throw new Error("Invalid mod data");
  return JSON.parse(await readFile(path, "utf8"));
}

async function readGroups(home: string): Promise<SpaceFolder[]> {
  await stat(join(home, "mods/space-groups/main.js"));
  const shared = await config(join(home, "shared.json"));
  return folders(shared?.["space-groups"]?.groups, process.env["OVIS_HERDR_MACHINE"] ?? "");
}

async function readLimits(home: string): Promise<Pick<HerdrMods, "limits" | "left">> {
  const script = process.env["OVIS_AGENT_LIMITS_SCRIPT"];
  if (!script || !isAbsolute(script)) return { limits: [], left: false };
  await stat(join(home, "mods/agent-limits/main.js"));
  const source = await config(join(home, "mods/agent-limits/source.json"));
  // Never execute commands from a mod file or a request. Only run the operator's configured collector.
  if ((source?.on ?? "") !== (process.env["OVIS_HERDR_MACHINE"] ?? "") || !Array.isArray(source.argv) || !source.argv.includes(script)) return { limits: [], left: false };
  const { stdout } = await promisify(execFile)("python3", ["-B", script], { timeout: 30000, maxBuffer: 262144 });
  const data = JSON.parse(stdout);
  const limits: LimitRow[] = [];
  for (const a of records(data?.agents)) {
    const agent = label(a["id"]);
    if (!agent) continue;
    const rows = records(a["rows"]);
    for (const [index, row] of (rows.length ? rows : [a]).entries()) {
      const seen = number(a["seen"]);
      const windows = records(row["windows"]).map((w) => ({
        name: label(w["name"]), used: number(w["used"]), reset: number(w["resets_at"]),
      }));
      const text = label(row["text"]);
      if (!windows.length && !text) continue;
      limits.push({ agent, label: label(row["label"]), text, windows, stale: !seen || Date.now() / 1000 - seen > 10800,
        credits: index === 0 ? number(records([a["resets"]])[0]?.["available"]) ?? 0 : 0 });
    }
  }
  return { limits, left: data?.show === "left" };
}

const favorite = "kit.favorite";

async function enabled(home: string) {
  return isAbsolute(home) && runtime() === "herdr-core" && !hcMachine()
    && (await stat(join(home, "mods/agent-favorites/main.js"))).isFile();
}

async function readFavorites(home: string) {
  if (!await enabled(home)) return undefined;
  const { terminals } = await coreConnection().call("terminal.list", { labels: { [favorite]: "1" } });
  return terminals.filter((t) => t.state === "live" && t.labels[favorite] === "1").map((t) => t.address);
}

export async function setFavorite(id: string, on: boolean) {
  if (!/^t[a-z0-9]+$/.test(id) || !await enabled(process.env["OVIS_HERDR_APP_HOME"] ?? "")) return false;
  await coreConnection().call("terminal.label", { terminal: id, labels: { [favorite]: on ? "1" : "" } });
  return true;
}

const empty: HerdrMods = { groups: [], limits: [], left: false };
let cached: { until: number; result: ReturnType<typeof readLimits> } | undefined;

export async function herdrMods(part: "groups" | "limits" | "1"): Promise<HerdrMods> {
  const home = process.env["OVIS_HERDR_APP_HOME"];
  if (!home || !isAbsolute(home)) return empty;
  const [groups, favorites] = part === "limits" ? [[], undefined] : await Promise.all([
    readGroups(home).catch(() => []), readFavorites(home).catch(() => undefined),
  ]);
  if (part === "groups") return { ...empty, groups, favorites };
  if (!cached || Date.now() >= cached.until) {
    const result = readLimits(home).catch(() => ({ limits: [], left: false }));
    // While a collector refreshes, reuse a recent result for fast PWA reloads.
    const previous = cached && Date.now() < cached.until + 60000 ? cached.result : null;
    const entry = { until: Infinity, result: previous ?? result };
    cached = entry;
    void result.then(() => { entry.result = result; entry.until = Date.now() + 8000; });
  }
  return { groups, favorites, ...await cached.result };
}

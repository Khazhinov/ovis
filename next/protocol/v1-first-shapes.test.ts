// @ts-nocheck
import { deepEqual, equal, ok } from "node:assert/strict";
import * as zod from "./v1-first.ts";
import * as mini from "./v1-first-lite.ts";

const pane = { kind: "pane", id: "pay", agent: { id: "claude", name: "Claude" }, status: "idle", title: "Pay", folder: "/work" };
const tab = { kind: "tab", id: "pay-tab", name: null, shape: { pane: "pay" }, alone: null };
const workspace = { kind: "workspace", id: "checkout", name: "checkout", panes: ["pay"], tabs: ["pay-tab"] };
const pc = { kind: "pc", name: "desk", runtime: "herdr", version: "1", problem: null, workspaces: ["checkout"] };

const samples: Record<string, unknown> = {
  Status: "idle",
  OtherPc: { id: "mini", name: "mini", way: "address" },
  Stopped: { restart: "run-2", panes: [{ pane: "pay", agent: { id: "claude", name: "Claude" }, at: 1 }] },
  Pin: { kind: "pane", id: "pay" },
  Pc: pc, Workspace: workspace, Shape: tab.shape, Tab: tab, Pane: pane, Question: { kind: "question", id: "q", pane: "pay", asked: 1, text: "Go?", about: null, options: [{ id: "yes", label: "Yes", detail: null }], many: false, write: false }, Limit: { kind: "limit", id: "limit", agent: "claude", account: "a", plan: null, read: null, windows: [], extra: null, problem: null },
  Entity: pc, Event: { type: "all", pc: "", entities: [pc, workspace, tab, pane] },
  Writing: { type: "writing", pane: "pay", conversation: null, after: null, keep: 0, text: "" },
  Receipt: { request: "550e8400-e29b-41d4-a716-446655440000", result: "delivered" },
  Changed: { pane: "new-pane" }, Failure: { error: { code: "gone", message: "No PC" } },
};

function schema(name: string, library: typeof zod | typeof mini): any { return (library as any)[name]; }
function outcome(schema: any, value: unknown): { ok: boolean; data?: unknown } {
  const result = schema.safeParse(value);
  return result.success ? { ok: true, data: result.data } : { ok: false };
}
function same(name: string, value: unknown): void {
  const old = outcome(schema(name, zod), value), now = outcome(schema(name, mini), value);
  equal(now.ok, old.ok, `${name}: mini and zod disagree on ${JSON.stringify(value).slice(0, 160)}`);
  if (old.ok && now.ok) deepEqual(now.data, old.data, `${name}: accepted values differ`);
}

it("keeps every first-picture schema's answer the same for made-up and broken inputs", () => {
  for (const [name, sample] of Object.entries(samples)) {
    same(name, sample);
    if (sample && typeof sample === "object" && !Array.isArray(sample)) {
      const extra = { ...(sample as Record<string, unknown>), extra_from_newer_pc: { ignored: true } };
      same(name, extra);
      const first = Object.keys(sample as Record<string, unknown>)[0]!;
      const missing = { ...(sample as Record<string, unknown>) };
      delete missing[first];
      same(name, missing);
      const deep = structuredClone(sample) as Record<string, unknown>;
      const nested = Object.values(deep).find((value) => value && typeof value === "object" && !Array.isArray(value)) as Record<string, unknown> | undefined;
      if (nested) nested.wrong_kind_from_pc = 42;
      else deep[first] = { wrong_kind_from_pc: 42 };
      same(name, deep);
    }
  }
  const huge = { ...(samples.Pc as Record<string, unknown>), name: "x".repeat(1_000_000) };
  same("Pc", huge);
  ok(outcome(schema("Entity", mini), { kind: "newer", id: "x" }).ok === false, "unknown entity is refused by both");
});

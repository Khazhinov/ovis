import { expect, test } from "bun:test";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { captureCodexDelivery, CodexDeliveries } from "./codex-delivery.ts";

test("terminal sends need one fresh exact item in the same process and never borrow an RPC receipt", async () => {
  const dir = await mkdtemp(join(tmpdir(), "receipt-"));
  try {
    const file = join(dir, "session.jsonl");
    const event = (text: string, id: string, thread = "here") => JSON.stringify({
      type: "event_msg", timestamp: new Date().toISOString(), payload: {
        type: "item_completed", thread_id: thread,
        item: { type: "UserMessage", id, client_id: id, content: [{ type: "text", text }] },
      },
    }) + "\n";
    await writeFile(file, JSON.stringify({ type: "session_meta", payload: { id: "here" } }) + "\n" + event("send", "old"));
    const deliveries = new CodexDeliveries<string>();
    const anchor = await captureCodexDelivery(file);
    const add = (text: string, id: string | null = null) => deliveries.add("p", text, anchor, Date.now(), text, id);
    add("send"); add("duplicate"); add("rpc", "request");
    await appendFile(file, event("send", "1", "there") + event("send!", "2") + event("rpc", "3")
      + event("duplicate", "4") + event("duplicate", "5"));
    expect(await deliveries.reconcile("p", file)).toEqual([]);
    await appendFile(file, event("send", "6") + event("rpc", "request"));
    expect(await deliveries.reconcile("p", file, async () => false)).toEqual([]);
    expect(await deliveries.reconcile("p", file, async () => true)).toEqual(["send", "rpc"]);
    expect(await deliveries.reconcile("p", file)).toEqual([]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

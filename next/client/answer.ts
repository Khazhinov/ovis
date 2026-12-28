import { useEffect, useState } from "react";
import { within } from "./outbox.ts";
import type { PcView } from "./pc.ts";
import { fetch } from "./way.ts";

/** How long something is waited for that a PC knows. */
export const PATIENCE_MS = 20_000;

/** One question to a PC, which is lost rather than waited for without end. */
export async function get<T>(pc: PcView, path: string, left?: AbortSignal): Promise<T | null> {
  const got = await fetch(pc.address + path, { signal: within(PATIENCE_MS, left) });
  if (got.status >= 500) throw new Error(String(got.status));
  return got.ok ? await got.json() as T : null;
}

/** What a PC answers, and again once it is connected or `fresh` is another; null until then. */
export function useAnswer<T>(pc: PcView, path: string | null, fresh = ""): T | null {
  const [answer, setAnswer] = useState<{ path: string; value: T } | null>(null), [lost, setLost] = useState(0), live = pc.connection === "live";
  useEffect(() => {
    if (path === null || !live) return;
    const stop = new AbortController(), again = (): void => { if (!stop.signal.aborted) timer = setTimeout(() => setLost((times) => times + 1), 3_000); };
    // somebody may still be typing it
    let timer = setTimeout(() => {
      get<T>(pc, path, stop.signal).then((value) => { if (value) setAnswer({ path, value }); }, again);
    }, answer ? 300 : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [pc.address, path, fresh, live, lost]);
  return answer?.path === path ? answer!.value : null;
}

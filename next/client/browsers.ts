import { useEffect, useState } from "react";
import { BrowserChoice } from "../protocol/v1.ts";
import { within } from "./outbox.ts";
import type { PcView } from "./pc.ts";
import { fetch } from "./way.ts";

const PATIENCE_MS = 15_000;

/** What a PC says of it: `older` is one that does not know the question, and null has not answered yet. */
type Told = BrowserChoice | "older" | "failed" | null;

async function asked(address: string, chosen?: string | null): Promise<BrowserChoice | "older"> {
  const answer = await fetch(`${address}/v1/browsers`, { signal: within(PATIENCE_MS), ...chosen === undefined ? { method: "POST" } : { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ chosen }) } });
  if (answer.status === 404) return "older";
  if (!answer.ok) throw new Error(String(answer.status));
  return BrowserChoice.parse(await answer.json());
}

/** In which of its browsers a PC opens web pages, as it says once somebody looks (`on`), and the way to choose another one. */
export function useBrowsers({ address }: Pick<PcView, "address">, on = true) {
  const [told, setTold] = useState<Told>(null), [saves, setSaves] = useState<string | null>(), [unsaved, setUnsaved] = useState(false), [asks, setAsks] = useState(0);
  useEffect(() => {
    if (!on) return;
    let over = false;
    setTold(null);
    void asked(address).catch(() => "failed" as const).then((now) => { if (!over) setTold(now); });
    return () => { over = true; };
  }, [address, on, asks]);
  const choose = async (chosen: string | null): Promise<BrowserChoice | null> => {
    setSaves(chosen);
    setUnsaved(false);
    const now = await asked(address, chosen).catch(() => null);
    setSaves(undefined);
    if (now === null || now === "older") { setUnsaved(true); return null; }
    setTold(now);
    return now;
  };
  return { told, /** What is being chosen just now. */ saves, unsaved, choose, again: () => setAsks(asks + 1) };
}

/** By its name, one of the browsers of a PC. */
export const nameIn = ({ browsers }: BrowserChoice, one: string | null): string | undefined => browsers.find(({ id }) => id === one)?.name;

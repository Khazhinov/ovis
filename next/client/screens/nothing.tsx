import { type ComponentProps, useEffect, useState } from "react";
import { Awaited } from "../awaited.tsx";
import { later } from "../later.ts";
import { beginsFor } from "../pcs.ts";

export const useBegin = later(() => import("../begin.tsx"));
/** So long it waits for a PC that has not answered yet: what is open there comes before it. */
const WAIT_PC_MS = 3_000;
/** Where nothing is open what begins the first work stands there itself: in the middle of a wide window, or in the list of a phone. */
export function Begin(given: ComponentProps<typeof import("../begin.tsx").Begin>) {
  const { pcs, pc } = given, begin = useBegin(), [since] = useState(Date.now), [, look] = useState(0);
  // an agent that was begun here just now is there in a moment
  const waits = Math.max(0, pcs.some(({ seen, connection }) => seen === null && connection === "connecting") ? since + WAIT_PC_MS - Date.now() : 0, ...[...pc.entities.values()].map((one) => one.kind === "pane" && !one.agent ? beginsFor(pc.address, one.id) : 0));
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => look((times) => times + 1), waits + 1);
    return () => clearTimeout(timer);
  });
  return begin && !waits ? <begin.Begin key={pc.address} {...given} /> : <div className="m-auto p-8 [animation:opens_.2s_.8s_backwards]"><Awaited part={useBegin} /></div>;
}

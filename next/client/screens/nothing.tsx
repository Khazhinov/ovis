import type { ComponentProps } from "react";
import { Awaited } from "../awaited.tsx";
import { later } from "../later.ts";

/** What begins the first work, and what the list has until an agent works. */
export const useBegin = later(() => import("../begin.tsx"));
/** Where nothing is open what begins the first work stands there itself: in the middle of a wide window, or in the list of a phone. */
export function Begin(given: ComponentProps<typeof import("../begin.tsx").Begin>) {
  const begin = useBegin();
  return begin ? <begin.Begin key={given.pc.address} {...given} /> : <div className="m-auto p-8 [animation:opens_.2s_.8s_backwards]"><Awaited part={useBegin} /></div>;
}

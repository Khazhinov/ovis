import { ArrowUp, X } from "lucide-react";
import { PENDING_SEND_CLASS } from "./chatClasses.ts";
import { useLayoutEffect, useRef, useState } from "react";
import { followUpKey, type FollowUp } from "../lib/codexFollowUp.ts";
import { useT } from "../lib/i18n.ts";
import type { KeyBarKeyItem } from "../lib/keyBar.ts";

export function CodexFollowUp({ read, press }: { read: () => FollowUp | null; press: (item: KeyBarKeyItem) => void }) {
  const t = useT();
  const [offer, setOffer] = useState<FollowUp | null>(null);
  const [waiting, setWaiting] = useState(false);
  const request = useRef<{ item: FollowUp; deadline: number; recalled: boolean } | null>(null);
  const cancel = () => { request.current = null; setWaiting(false); };

  useLayoutEffect(() => {
    const update = () => {
      const current = document.hidden ? null : read();
      const pending = request.current;
      if (pending) {
        if (!current || Date.now() >= pending.deadline || current.text !== pending.item.text) {
          cancel();
        } else {
          const key = followUpKey(pending.item, current, pending.recalled);
          if (key === "ArrowLeft") {
            pending.recalled = true;
            pending.deadline = Date.now() + 2000;
            press({ type: "key", key, modifiers: { shift: true, alt: false, ctrl: false } });
          } else if (key === "Enter") {
            cancel();
            setOffer(null);
            press({ type: "key", key, modifiers: { shift: false, alt: false, ctrl: false } });
          }
          return;
        }
      }
      const next = current?.state === "draft" ? null : current;
      setOffer((old) => old?.text === next?.text && old?.state === next?.state ? old : next);
    };
    update();
    const timer = setInterval(update, waiting ? 80 : 400);
    document.addEventListener("visibilitychange", cancel);
    document.addEventListener("keydown", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", cancel);
      document.removeEventListener("keydown", cancel);
      window.removeEventListener("blur", cancel);
    };
  }, [read, press, waiting]);

  if (!offer) return null;
  return <button type="button" className={`codex-follow-up ${PENDING_SEND_CLASS}`}
    onClick={() => {
      if (request.current) { cancel(); return; }
      const current = read();
      if (!current || current.state === "draft" || current.text !== offer.text) return;
      request.current = { item: current, recalled: false, deadline: Date.now() + 120000 };
      setWaiting(true);
    }}>
    {waiting ? <X aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
    <span>{waiting ? t("Cancel") : t("Send now")}{offer.state === "compact" && " · after compaction"}</span>
  </button>;
}

import type { ScreenRows } from "./terminalScreen.ts";

export type FollowUp = { state: "compact" | "queued" | "draft"; text: string };

const words = (text: string) => text.trim().replace(/\s+/gu, " ");

// Only the live panel between a busy indicator and an empty composer authorizes
// recall. A clipped preview needs a unique original from this pane as well.
export function codexFollowUp(screen: ScreenRows, rows: number, sent: readonly string[] = []): FollowUp | null {
  const { baseY, cursorX, cursorY } = screen;
  if (screen.viewportY !== baseY || cursorY < 1 || rows - cursorY > 8) return null;
  const raw = (y: number) => screen.getLine(baseY + y)?.translateToString(true) ?? "";
  const line = (y: number) => raw(y).trim();
  if (!/^\S+(?:\s+\S+){0,3}\s+(?:default|minimal|none|low|medium|high|xhigh|max|ultra)(?: fast)?\s*·/i.test(
    line(cursorY + 1) || line(cursorY + 2))) return null;
  let start = cursorY;
  while (start > 0 && /^  \S/.test(raw(start))) start--;
  const prompt = /^[›»] (.+)$/.exec(line(start));
  if (!prompt) return null;
  const above: string[] = [];
  for (let y = start - 1; y >= Math.max(0, start - 14); y--) {
    const row = line(y);
    if (!row) continue;
    const status = /^[•◦]\s*(Working|Compacting context|Reviewing approval request)\s*\((?:\d+[hms]\s*)+[•·]\s*esc to (?:interrupt\)|interrup?…)$/.exec(row);
    if (!status) { above.unshift(raw(y)); continue; }
    const compact = status[1] === "Compacting context";
    if (compact && /^└\s*Making room to continue\.$/.test(above[0]?.trim() ?? "")) above.shift();
    if (status[1] === "Reviewing approval request" && /^└\s/.test(above[0]?.trim() ?? "")) above.shift();
    if (!above.length && !compact && (start < cursorY || cursorX > 2)) {
      const draft = [prompt[1]!];
      for (let i = start + 1; i <= cursorY; i++) draft.push(line(i));
      return { state: "draft", text: words(draft.join(" ")) };
    }
    if (start !== cursorY || cursorX !== 2 || prompt[1] !== "Ask Codex to do anything") return null;
    if (!/^[•◦]\s*Queued follow-up inputs$/.test(above.shift()?.trim() ?? "") ||
        !/^shift\+←\s+edit last queued message$/i.test(above.pop()?.trim() ?? "")) return null;
    const first = /^↳\s+(.+)$/.exec(above.shift()?.trim() ?? "")?.[1];
    if (!first || /^[!/?]/.test(first) || above.some((s) => !/^ {4,}[^\s↳]/.test(s))) return null;
    let text = words([first, ...above].join(" "));
    if (text.endsWith("…")) {
      const prefix = text.slice(0, -1).trimEnd();
      if (prefix.length < 16) return null;
      const matches = sent.map(words).filter((s) => s.startsWith(prefix) && s.length > prefix.length);
      if (matches.length !== 1) return null;
      text = matches[0]!;
    }
    if (text === "Ask Codex to do anything") return null;
    return { state: compact ? "compact" : "queued", text };
  }
  return null;
}

// Each key requires fresh evidence. Never paste a copy of a native queued item.
export function followUpKey(item: FollowUp, current: FollowUp | null, recalled: boolean) {
  if (!current || current.text !== item.text) return null;
  if (recalled) return current.state === "draft" ? "Enter" : null;
  return current.state === "queued" ? "ArrowLeft" : null;
}

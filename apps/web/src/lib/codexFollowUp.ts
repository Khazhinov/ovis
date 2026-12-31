import type { ScreenRows } from "./terminalScreen.ts";

export type FollowUp = { state: "compact" | "queued" | "draft"; text: string };

// Read only the live composer and the panel immediately above it. A question hides
// the edit hint. Never recall an ambiguous, clipped or command-like preview.
export function codexFollowUp(screen: ScreenRows, rows: number): FollowUp | null {
  const { baseY, cursorX, cursorY } = screen;
  if (screen.viewportY !== baseY || cursorY < 1 || rows - cursorY > 8) return null;
  const line = (y: number) => screen.getLine(baseY + y)?.translateToString(true).trim() ?? "";
  const prompt = /^[›»] (.+)$/.exec(line(cursorY));
  if (!prompt || !/^\S+(?:\s+\S+){0,3}\s+(?:default|minimal|none|low|medium|high|xhigh|max|ultra)(?: fast)?\s*·/i.test(
    line(cursorY + 1) || line(cursorY + 2))) return null;
  const above: string[] = [];
  for (let y = cursorY - 1; y >= Math.max(0, cursorY - 14); y--) {
    const row = line(y);
    if (!row) continue;
    const status = /^[•◦]\s*(Working|Compacting context)\s*\((?:\d+[hms]\s*)+[•·]\s*esc to interrupt\)$/.exec(row);
    if (status) {
      const compact = status[1] === "Compacting context";
      if (!above.length && !compact && cursorX > 2) return { state: "draft", text: prompt[1]! };
      if (cursorX !== 2 || prompt[1] !== "Ask Codex to do anything") return null;
      if (compact && /^└\s*Making room to continue\.$/.test(above[0] ?? "")) above.shift();
      if (!/^[•◦]\s*Queued follow-up inputs$/.test(above.shift() ?? "") ||
          !/^shift\+←\s+edit last queued message$/i.test(above.pop() ?? "") || above.length !== 1) return null;
      const text = /^↳\s+(.+)$/.exec(above[0]!)?.[1];
      if (!text || /^[!/?]/.test(text) || text.endsWith("…") || text === "Ask Codex to do anything") return null;
      return { state: compact ? "compact" : "queued", text };
    }
    above.unshift(row);
  }
  return null;
}

// Each key requires fresh evidence. Never paste a copy of a native queued item.
export function followUpKey(item: FollowUp, current: FollowUp | null, recalled: boolean) {
  if (!current || current.text !== item.text) return null;
  if (recalled) return current.state === "draft" ? "Enter" : null;
  return current.state === "queued" ? "ArrowLeft" : null;
}

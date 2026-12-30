import type { openTerminal, Screen, TerminalOptions, TerminalView } from "./index.ts";
import { type KeyModes, keyBytes } from "./viewTyping.ts";
import { bracketTextForPaste } from "./terminalInput/clipboard.ts";

/*
 * The terminal that the phone app draws itself, in the place of `openTerminal`'s (apps/mobile/ios/OvisTerminal). A trial: it shows,
 * scrolls and types, to be measured beside the page's own. What it lacks is empty here: marks, links, search, folded lines,
 * pictures and the question for a password.
 */

type Post = (message: unknown[]) => void;
const post = (): Post | null => {
  const { webkit, ovisTerminal } = globalThis as { webkit?: { messageHandlers?: Record<string, { postMessage: Post } | undefined> }; ovisTerminal?: { postMessage: (message: string) => void } };
  const handler = webkit?.messageHandlers?.["ovisTerminal"];
  // Android takes text alone
  return handler ? (message) => handler.postMessage(message) : ovisTerminal ? (message) => ovisTerminal.postMessage(JSON.stringify(message)) : null;
};
export const nativeTerminal = (): boolean => post() !== null && localStorage.getItem("ovis:native-terminal") === "1";

const ANSI = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"] as const;
const FALLBACK = ["#1d1f21", "#cc6666", "#b5bd68", "#f0c674", "#81a2be", "#b294bb", "#8abeb7", "#c5c8c6", "#666666", "#d54e53", "#b9ca4a", "#e7c547", "#7aa6da", "#c397d8", "#70c0b1", "#eaeaea"];

export function openNativeTerminal(host: HTMLElement, options: TerminalOptions): ReturnType<typeof openTerminal> {
  const say = post()!, utf8 = new TextEncoder();
  let decoder = new TextDecoder(), columns = 80, rows = 24, cell: [number, number] = [options.size * 0.6, options.size * 1.32], { size, lineHeight, colors } = options, seen: ((told: unknown) => void) | null = null;
  const modes: KeyModes = { arrows: false, otherKeys: 0 };
  const typed = (text: string): void => options.typed(utf8.encode(text), false, false);
  const field = Object.assign(document.createElement("textarea"), { readOnly: true, tabIndex: -1 });
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none";
  field.addEventListener("focus", () => { field.blur(); say(["focus", true]); });
  host.append(field);
  host.dataset["renderer"] = "native";
  (globalThis as { __ovisTerminal?: (told: [string, unknown]) => void }).__ovisTerminal = ([what, value]) => {
    if (what === "typed") typed(value as string);
    else if (what === "wheel") for (let left = Math.abs(value as number); left > 0; left--) typed(`\x1b[<${(value as number) < 0 ? 64 : 65};${columns >> 1};${rows >> 1}M`);
    else if (what === "cell") { cell = value as [number, number]; options.drawn(); }
    else if (what === "seen") seen?.(value);
  };
  (globalThis as { __ovisTerminalSeen?: () => Promise<unknown> }).__ovisTerminalSeen = () => new Promise((done) => { seen = done; say(["seen"]); });
  const paint = (): void => say(["colors", [colors.foreground ?? "#c5c8c6", colors.background ?? "#1d1f21", colors.cursor ?? "#c5c8c6", ...ANSI.map((name, i) => colors[name] ?? FALLBACK[i]!)]]);
  say(["open", columns, rows, size, lineHeight]);
  paint();
  const place = (): void => { const { x, y, width, height } = host.getBoundingClientRect(); say(["place", x + scrollX + 8, y + scrollY, width - 16, height]); };
  const boxes = new ResizeObserver(place);
  boxes.observe(host);
  addEventListener("resize", place);
  place();
  const type = (text: string): void => { say(["commit"]); typed(text); };
  return {
    show: async ({ columns: across, rows: down, bytes, history, kept }: Screen) => { [columns, rows] = [across, down]; decoder = new TextDecoder(); say(["show", across, down, history, kept === true, decoder.decode(bytes, { stream: true })]); options.drawn(); },
    write: async (bytes: Uint8Array) => { say(["write", decoder.decode(bytes, { stream: true })]); },
    room: () => { const { clientWidth, clientHeight } = host; return clientWidth > 0 ? { columns: Math.max(2, Math.floor((clientWidth - 16) / cell[0])), rows: Math.max(1, Math.floor(clientHeight / cell[1])) } : null; },
    look: (look: { size?: number; lineHeight?: number; colors?: typeof colors }) => {
      if (look.colors) { colors = look.colors; paint(); }
      if ((look.size ?? size) !== size || (look.lineHeight ?? lineHeight) !== lineHeight) say(["look", size = look.size ?? size, lineHeight = look.lineHeight ?? lineHeight]);
    },
    get columns() { return columns; }, get rows() { return rows; }, get cell(): [number, number] { return [Math.round(cell[0] * devicePixelRatio), Math.round(cell[1] * devicePixelRatio)]; },
    type, press: (key: string, held: Parameters<typeof keyBytes>[1]) => type(keyBytes(key, held, modes)), paste: (text: string) => type(bracketTextForPaste(text, false)), brackets: false,
    send: (text: string) => type(`${text}\r`), sent: () => Promise.resolve(), commit: () => say(["commit"]), focus: () => say(["focus", true]), blur: () => say(["focus", false]), field,
    // a finger is the app's own: nothing of it comes to the page
    swipes: "nothing", swipesIn: "", oneRow: false, whole: false, wheelStep: cell[1] * 3, wheel: () => {}, scroll: () => false, pan: () => false,
    reading: () => null, screen: () => null, resized: () => {}, lift: () => {}, fold: () => {}, asks: () => false,
    top: 0, revision: 0, behind: 0, toEnd: () => {}, cellAt: () => ({ row: 0, col: 0 }), holds: () => false, cells: () => [], get place() { const { top, bottom } = host.getBoundingClientRect(); return { top, bottom, row: cell[1] }; },
    range: null, word: (at: { row: number; col: number }) => ({ start: at, end: at }), mark: () => {}, find: () => [], reads: () => "", places: () => {}, markEnds: null, marked: () => "", taken: () => () => "", plain: () => "", handles: () => null,
    dispose: () => { boxes.disconnect(); removeEventListener("resize", place); field.remove(); say(["close"]); },
  } as unknown as TerminalView;
}

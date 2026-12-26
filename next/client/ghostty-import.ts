import { type GhosttyConfigRead, type GhosttyImport, ghosttyImport } from "../../packages/terminal/index.ts";
import { bring, hasRoom } from "./own-themes.ts";
import type { PcView } from "./pc.ts";
import { set } from "./settings.ts";
import { editThemes, themesNow } from "./settings-sync.ts";
import { used } from "./used.ts";
import { fetch } from "./way.ts";

export interface Report extends GhosttyImport { files: readonly string[]; /** Its colours found no place among the brought themes. */ full: boolean }
/** Why nothing was read, by the name the PC gives it, and where it looked. */
export interface Failure { failed: string; paths?: readonly string[] }

/**
 * Has the PC read its Ghostty config, at `path` or where Ghostty looks, and takes from it what Ovis has a setting for, by
 * today's rules (packages/terminal/themes/ghosttyConfig.ts). `keepsHistory`: this device keeps what the setting of that is for.
 * `later`: hears what is so instead where another device took the last room for its colours meanwhile.
 */
export async function importGhostty(path: string, own: PcView, keepsHistory: boolean, later: (report: Report) => void): Promise<Report | Failure> {
  const got = await fetch(`${own.address}/api/ghostty-config${path === "" ? "" : `?path=${encodeURIComponent(path)}`}`, { cache: "no-store" }), body: unknown = await got.json().catch(() => null);
  if (!got.ok || body === null) {
    const { code, paths } = (body as { error?: { code?: string; paths?: unknown } } | null)?.error ?? {};
    // an Ovis from before this has no such address
    return { failed: code === "not_found" ? got.status === 404 ? "old" : "other" : code ?? "other", ...Array.isArray(paths) && { paths: paths.map(String) } };
  }
  const read = body as GhosttyConfigRead, result = ghosttyImport(read, keepsHistory), { theme } = result, taken: Report = { ...result, files: read.files, full: false };
  const refused: Report = { ...taken, applied: result.applied.filter(({ setting }) => setting !== "colors"), full: true }, full = theme !== null && !hasRoom(themesNow(), theme);
  for (const [name, value] of Object.entries(result.patch)) set(name, value, own);
  if (theme && !full) editThemes({ ...bring(theme), refused: () => later(refused) }, own);
  used("ghostty_import");
  return full ? refused : taken;
}

import { join, resolve } from "node:path";

/** The same relative files for GitHub Pages and the two phone apps. No PC, shell, worker or test hooks. */
export function buildDemo(directory: string): void {
  const root = join(import.meta.dirname, "../..");
  const result = Bun.spawnSync([process.execPath, "--bun", join(root, "node_modules/.bin/vite"), "build", "next/client",
    "--config", "next/demo/vite.config.ts", "--outDir", resolve(directory), "--emptyOutDir", "--logLevel", "warn"], { cwd: root });
  if (result.exitCode !== 0) throw new Error(`Cannot build the demo:\n${result.stderr.toString()}`);
}

if (import.meta.main) {
  if (!process.argv[2]) throw new Error("Usage: bun next/demo/build.ts <directory>");
  buildDemo(process.argv[2]);
}

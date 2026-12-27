import { buildDemo } from "../next/demo/build.ts";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "_site");

const copies: Array<[from: string, to: string]> = [
  ["install.sh", "install.sh"],
  ["install.ps1", "install.ps1"],
  ["apps/web/public/favicon.ico", "favicon.ico"],
  ["apps/web/public/favicon.png", "favicon.png"],
  ["apps/web/public/apple-touch-icon.png", "apple-touch-icon.png"],
];

rmSync(out, { recursive: true, force: true });
for (const [from, to] of copies) {
  const target = join(out, to);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(root, from), target);
}
writeFileSync(join(out, ".nojekyll"), "");

const demo = join(out, "demo");
buildDemo(demo);
// The earlier iframe was also linked directly. Keep its bookmarks without a second copy of the assets.
mkdirSync(join(demo, "app"), { recursive: true });
writeFileSync(join(demo, "app", "index.html"), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Ovis demo</title><script>location.replace("../" + location.search + location.hash)</script><a href="../">Ovis demo</a>`);

const files = new Bun.Glob("**/*").scanSync({ cwd: out, dot: true });
let bytes = 0;
for (const file of files) bytes += Bun.file(join(out, file)).size;
console.log(`_site: ${(bytes / 1024 / 1024).toFixed(1)} MB`);

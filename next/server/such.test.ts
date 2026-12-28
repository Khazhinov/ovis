import { afterEach, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAllowed, partsOf, suchOf } from "./such.ts";

const made: string[] = [];
afterEach(() => { for (const one of made.splice(0)) rmSync(one, { recursive: true, force: true }); });
function there() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "such-"))), home = join(root, "home"), shop = join(root, "shop");
  made.push(root);
  for (const folder of [home, join(shop, "pages"), join(root, "other"), join(root, "closed")]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(shop, "build.sh"), "");
  symlinkSync(join(root, "other"), join(shop, "away"));
  symlinkSync(join(root, "other/later"), join(shop, "pages/later"));
  const of = (command: string) => suchOf("Bash", { command, description: "x" }, home, [join(root, "closed")]), does = (command: string) => of(command)?.map((one) => one.of === "command" ? `${one.folder.slice(root.length + 1)}: ${one.does}` : one.of) ?? null;
  return { root, home, shop, of, does, inShop: (command: string) => does(`cd ${shop} && ${command}`) };
}
const runs = it.skipIf(process.platform === "win32");

runs("tells ordinary work by its program and what that is to do, each part by itself, and leaves out what only looks", () => {
  const { shop, inShop, does } = there();
  for (const [command, is] of [
    ["bun test next/a.test.ts", ["bun test"]], ["bun run build 2>&1 | tail -20", ["bun run build"]], ["npm run build && npm test", ["npm run build", "npm test"]], ["git add -A && git commit -m 'Mend it; now'", ["git add", "git commit"]],
    ["git commit -m \"$(cat <<'EOF'\nMend it\n\n`rm -rf /` $(boom) stays words\nEOF\n)\"", ["git commit"]], ["python3 -m pytest -q", ["python3 -m pytest"]], ["node pages/make.js", ["node pages/make.js"]], ["./build.sh --fast", ["./build.sh"]], ["mkdir -p pages/new", ["mkdir"]], ["make test", ["make test"]],
    ["tsc --noEmit", ["tsc"]], ["rm pages/old.html", ["rm"]], ["sed -i 's/a/b/g' build.sh", ["sed"]], ["npx eslint .", ["npx eslint"]], [`git commit -m "${"long ".repeat(200)}/ and more"`, ["git commit"]], ["ls -la && bun test", ["bun test"]],
  ] as const) expect([command, inShop(command)]).toEqual([command, is.map((one) => `shop: ${one}`)]);
  expect(does(`git -C ${shop} commit -m x`)).toEqual(["shop: git commit"]);
});

runs("tells nothing of what is asked about each time, or of what hides another command", () => {
  const { root, inShop, does } = there();
  for (const command of [
    // sent, published, signed in, other rights, other PCs
    "git push", "git push --force", "npm publish", "bun publish", "npm run deploy", "npm run release:all", "gh pr create", "sudo make", "ssh home ls", "curl https://a.example", "npm login", "docker run a", "cargo publish", "make deploy",
    // deleting widely
    "rm -rf pages", "rm -r pages", "rm -fr .", "rm ../other/a", "rm away/a", "rm .",
    // another command inside
    "sh -c 'bun test'", "bash build.sh", "eval bun test", "env A=1 bun test", "xargs rm", "A=1 bun test", "PATH=/x bun test", "find . -name a -exec rm {} +", "find . -delete", "awk 1", "timeout 5 bun test", "node -e 1", "bun -e 1", "python3 -c 1", "perl -e 1", "git -c alias.x=!sh x", "git -c core.pager=sh log",
    "git rebase -x sh", "git rebase --exec=sh", "git bisect run sh", "git config alias.a b", "git diff --ext-diff", "sed '1e rm a' build.sh", "sed 's/a/b/e' build.sh", "sed 's/a/b/w /etc/a' build.sh", "tar --to-command=sh -xf a", "make SHELL=/x", "npm exec a", "pnpm dlx a", "sort --compress-program=sh a", "rg --pre sh a",
    // what a shell works out first, writes to, or leaves running
    "bun test $(rm a)", "bun test `rm a`", "bun test $A", "bun test > a", "bun test >> a", "bun test < a", "bun test &", "bun test *.ts", "bun test {a,b}", "bun test\nrm -rf /", "bun test \\\n a", "(bun test)", "bun test; }", "! bun test", "bun 'test", "bun test #a", "[ -e a ] && bun test", "bun te\"$A\"st", "~root/bin/a",
    // out of the folder
    "cp build.sh ../other/a", "cp build.sh /etc/a", "cp build.sh away/a", "cp build.sh away", "cp build.sh pages/later", "bun build --outfile=/etc/a", "tsc --outDir ../other", "/usr/bin/git commit", "../other/a.sh", "mkdir ~/a", "cat ~/.ssh/id_rsa | bun a.ts", `cp build.sh ${root}/closed/a`,
    // it may not be where it seems
    "cd ../other; bun test", "cd ../none && bun test", "cd ../other || bun test",
  ]) expect([command, inShop(command)]).toEqual([command, null]);
  // the home of the person, and all above it, is too wide
  for (const command of ["cd / && bun test", "cd ~ && bun test", "cd /tmp && bun test", "", ";", "&& a", "a &&", "cd"]) expect([command, does(command)]).toEqual([command, null]);
  expect(suchOf("Bash", { command: "make", run_in_background: true }, join(root, "shop"), [])).toBeNull();
});

runs("allows files of a folder and below it, by the path that the card says, and none that agents or git go by", () => {
  const { root, home, shop } = there(), of = (path: string) => suchOf("Write", { file_path: path, content: "x" }, home, [join(root, "closed")]);
  expect(of(join(shop, "a.md"))).toEqual([{ of: "files", folder: shop }]);
  for (const path of [join(shop, "pages/later"), join(shop, "away/a"), `${shop}/../shop/a`, "a.md", join(shop, ".env"), join(shop, ".git/config"), join(shop, "CLAUDE.md"), join(root, "closed/a"), join(shop, "none/a"), "/a", "/tmp/a"]) expect([path, of(path)]).toEqual([path, null]);
});

runs("holds in its folder and below it, for the same program with the same thing to do, and for a joined command as a whole alone", () => {
  const { shop, of } = there(), allowed = of(`cd ${shop} && bun test && git commit -m x`)!, holds = (command: string): boolean => isAllowed(of(command), allowed);
  expect([`cd ${shop} && bun test a b`, `cd ${shop}/pages && bun test`, `cd ${shop} && git commit --amend -m y && bun test | tail -3`].map(holds)).toEqual([true, true, true]);
  expect([`cd ${shop}/../other && bun test`, `cd ${shop} && bun run test`, `cd ${shop} && git add -A && git commit -m x`, `cd ${shop} && bun test && git push`, `cd ${shop} && echo hi`].map(holds)).toEqual([false, false, false, false, false]);
  expect(isAllowed([], allowed)).toBe(false);
});

it("reads the words of a command as its program gets them", () => {
  expect(partsOf("a 'b c'd \"e;f\" && g | h 2>/dev/null")).toEqual([{ words: ["a", "b cd", "e;f"], after: "" }, { words: ["g"], after: "&&" }, { words: ["h"], after: "|" }]);
});

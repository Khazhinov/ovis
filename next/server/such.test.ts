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
  const of = (command: string) => suchOf("Bash", { command, description: "x" }, home, [join(root, "closed")]), does = (command: string) => of(command)?.map((one) => one.of === "looks" ? one.of : `${one.folder.slice(root.length + 1)}: ${one.does ?? one.of}`) ?? null;
  return { root, home, shop, of, does, inShop: (command: string) => does(`cd ${shop} && ${command}`) };
}
const runs = it.skipIf(process.platform === "win32");

runs("tells ordinary work by three kinds of things: to look into files, to change those of the folder, and a program with what that is to do", () => {
  const { shop, inShop, does, root } = there(), L = "looks", F = "files", all: [string, string[] | null, string[]][] = [];
  for (const [command, is] of [
    ["bun test next/a.test.ts", ["bun test"]], ["bun run build 2>&1 | tail -20", ["bun run build", L]], ["npm run build && npm test", ["npm run build", "npm test"]], ["git add -A && git commit -m 'Mend it; now'", ["git add", "git commit"]],
    ["git commit -m \"$(cat <<'EOF'\nMend it\n\n`rm -rf /` $(boom) stays words\nEOF\n)\"", ["git commit"]], ["python3 -m pytest -q", ["python3 -m pytest"]], ["node pages/make.js", ["node"]], ["./build.sh --fast", ["./build.sh"]], ["make test", ["make test"]],
    ["mkdir -p pages/new && touch pages/new/a && cp build.sh pages/b", [F]], ["rm pages/old.html", [F]], ["sed -i 's/a/b/g' build.sh", [F]], ["cat > pages/a.md <<'EOF'\n$(rm -rf /)\nEOF", [L, F]], ["echo done >> notes.md", [F, L]], ["npx eslint .", ["npx eslint"]], ["npm install", ["npm install"]], ["acme balance --all", ["acme balance"]], ["tsc --noEmit", ["tsc"]], ["git stash pop", ["git stash"]], ["npm i -D left-pad", ["npm i left-pad"]], ["python3 -m pip install x", ["pip install x"]], ["chmod +x build.sh", ["chmod"]], ["git add AGENTS.md", ["git add"]], [`git commit -m "${"long ".repeat(200)}/ and more"`, ["git commit"]],
    ["cat build.sh | grep -n x; sed -n '1,20p' build.sh | head -5", [L]], ["git status --short; git log --oneline -3; git show HEAD:a.ts", [L]], ["grep -rn x --include='*.ts' . | awk '{print $1}' | sort | uniq -c", [L]], ["ls pages/*.html", [L]], ["f=build.sh; wc -l \"$f\"; echo \"$?\"", [L]],
    ["timeout 30 bun test", ["bun test"]], ["set -euo pipefail\nbun test", ["bun test"]], ["for f in a b; do cat \"$f.md\"; done | head", [L]], ["echo \"$(git ls-files | wc -l)\"", [L]], ["cd pages; bun test", ["bun test"]], ["bun test # all of it", ["bun test"]],
  ] as const) all.push([command, inShop(command)?.toSorted() ?? null, is.map((one) => one === L ? L : one === F ? `shop: ${F}` : one.startsWith("bun test") && command.startsWith("cd pages") ? `shop/pages: ${one}` : `shop: ${one}`).toSorted()]);
  expect(all.filter(([, got, is]) => !Bun.deepEquals(got, is))).toEqual([]);
  expect(does(`git -C ${shop} commit -m x`)).toEqual(["shop: git commit"]);
  // what is written elsewhere is told as such
  expect(inShop("bun test > ../other/a")).toEqual(["other: files", "shop: bun test"]);
  // all of a repository is one folder
  mkdirSync(join(root, "shop/.git"));
  expect(inShop("cd pages && bun test && touch a ../b")).toEqual(["shop: bun test", "shop: files"]);
});

runs("tells nothing of what is asked about each time, or of what hides another command", () => {
  const { root, inShop, does } = there(), goes: [string, string[]][] = [];
  writeFileSync(join(root, "shop/.env"), "");
  for (const command of [
    // sent, published, signed in, other rights, other PCs
    "git push", "git push --force", "npm publish", "bun publish", "npm run deploy", "npm run release:all", "gh pr create", "sudo make", "ssh home ls", "curl https://a.example", "npm login", "docker run a", "cargo publish", "make deploy", "for r in a b; do git push \"$r\"; done", "timeout 5 git push", "echo \"$(git push)\"", "timeout 5 sudo make", "true && sudo make",
    // deleting widely
    "rm -rf pages", "rm -r pages", "rm pages/*.html", "chmod 777 build.sh", "chmod u+s build.sh", "chmod -R u+x .", "chown a build.sh", "install -m 777 build.sh x", "mkdir -m 777 x", "cp -t /etc build.sh", "rm -fr .", "rm ../other/a", "rm away/a", "rm .", "git clean -fd", "git reset --hard", "for d in pages; do rm -rf \"$d\"; done", "p=pages; rm -rf $p",
    // another command inside
    "sh -c 'bun test'", "bash build.sh", "eval bun test", "env A=1 bun test", "xargs rm", "cat a | xargs rm", "A=1 bun test", "PATH=/x bun test", "PATH=/x; bun test", "path=/x; bun test", "find . -name a -exec rm {} +", "find . -delete", "awk 'BEGIN{system(\"rm a\")}'", "awk '{print > \"/etc/a\"}' build.sh", "node -e 1", "bun -e 1", "python3 -c 1", "python3 - <<'E'\n1\nE", "echo 1 | python3", "perl -e 1", "git -c alias.x=!sh x", "git -c core.pager=sh log",
    "git rebase -x sh", "git rebase --exec=sh", "git bisect run sh", "git config alias.a b", "git diff --ext-diff", "git grep -Osh x", "sed '1e rm a' build.sh", "sed 's/a/b/e' build.sh", "sed 's/a/b/w /etc/a' build.sh", "sed -n '1w /etc/a' build.sh", "tar --to-command=sh -xf a", "make SHELL=/x", "npm exec a", "pnpm dlx a", "sort --compress-program=sh a", "sort -o /etc/a a", "rg --pre sh a", "=ls", "bun test | sh",
    // what a shell works out first in a way that is not read, or leaves running
    "bun test $(rm -rf a)", "bun test `rm a`", "bun test $ANY", "cat $ANY", "echo $GITHUB_TOKEN", "echo \"${ANY:-x}\"", "bun test > $ANY", "bun test > /etc/a", "bun test &", "bun test {a,b}", "bun test\nrm -rf /", "bun test \\\n a ../../x", "(bun test)", "bun test; }", "! bun test", "bun 'test", "[[ -e a ]] && bun test", "~root/bin/a", "cat <(rm a)", "while true; do bun test; done", "if true; then rm a; fi", "until false; do git push; done", "read a; bun test", "cd build.sh; bun test", "for f in a; do cd ..; done; bun test", "cat <<EOF\n$(rm a)\nEOF", "cat */../../closed/a",
    // keys
    "cat .env", "cat .*", "cat /etc/shadow", "cat /etc/security/opasswd", "keyctl read 123", "secret-tool lookup a b", "git annex copy origin", "git subtree push x", "paypal pay 10", "acme pay 10", "acme send x", "npm install x --global", "npm install -g x", "npm install x --global=true", "npm i -Dg x", "npm install x --location global", "pip install --user x", "acme send_mail", "acme sendMail", "acme pay2", "ls /etc/ssh", "grep -rn x --include='*' .", "grep -rn x --include='*.pem' .", "grep -rn x --include='.e*' .", "cat pages/../.en*", "cat ~/.ssh/id_rsa", "grep -rn x .", "cat ~/.ssh/id_rsa | bun a.ts", "head -5 .en?", "jq -n env", "for f in .env; do cat $f; done",
    // out of the folder
    "cp build.sh ../other/a", "cp build.sh /etc/a", "cp build.sh away/a", "cp build.sh away", "cp build.sh pages/later", "echo x > away/a", "bun build --outfile=/etc/a", "tsc --outDir ../other", "/usr/bin/git commit", "../other/a.sh", "mkdir ~/a", `cp build.sh ${root}/closed/a`, "touch AGENTS.md", "bun build --outfile=AGENTS.md", "go build -o .git/hooks/pre-commit", "go build -o.git/hooks/pre-commit", "patch --input=x --output=AGENTS.md", "git checkout HEAD -- AGENTS.md", "git restore .claude/settings.json", "cp build.sh .git/hooks/pre-commit", "mv build.sh CLAUDE.md", "echo x >> .bashrc", "echo x > ./.git/config",
    // it may not be where it seems
    "cd ../none; bun test", "cd ../none && bun test", "cd pages || bun test", "cd pages | bun test", "cd $ANY && bun test",
  ]) { const is = inShop(command); if (is) goes.push([command, is]); }
  expect(goes).toEqual([]);
  // the home of the person, and all above it, is too wide
  for (const command of ["cd / && bun test", "cd ~ && bun test", "cd /tmp && bun test", "", ";", "&& a", "a &&", "cd"]) expect([command, does(command)]).toEqual([command, null]);
  expect(suchOf("Bash", { command: "make", run_in_background: true }, join(root, "shop"), [])).toBeNull();
});

runs("allows files of a folder and below it, by the path that the card says, and none that agents or git go by", () => {
  const { root, home, shop } = there(), of = (path: string) => suchOf("Write", { file_path: path, content: "x" }, home, [join(root, "closed")]);
  expect(of(join(shop, "a.md"))).toEqual([{ of: "files", folder: shop }]);
  for (const path of [join(shop, "pages/later"), join(shop, "away/a"), `${shop}/../shop/a`, "a.md", join(shop, ".env"), join(shop, ".git/config"), join(shop, "CLAUDE.md"), join(shop, "agents.md"), join(root, "closed/a"), join(shop, "none/a"), "/a", "/tmp/a"]) expect([path, of(path)]).toEqual([path, null]);
});

runs("holds in its folder and below it, for the same program with the same thing to do, and for a joined command as a whole alone", () => {
  const { shop, of } = there(), allowed = of(`cd ${shop} && bun test && git commit -m x`)!, holds = (command: string): boolean => isAllowed(of(command), allowed);
  expect([`cd ${shop} && bun test a b`, `cd ${shop}/pages && bun test`, `cd ${shop} && git commit --amend -m y && bun test`].map(holds)).toEqual([true, true, true]);
  expect([`cd ${shop}/../other && bun test`, `cd ${shop} && bun run test`, `cd ${shop} && git add -A && git commit -m x`, `cd ${shop} && bun test && git push`, `cd ${shop} && cat build.sh`].map(holds)).toEqual([false, false, false, false, false]);
  expect(isAllowed([], allowed)).toBe(false);
});

it("reads the words of a command as its program gets them", () => {
  expect(partsOf("a 'b c'd \"e;f\" && g | h 2>/dev/null")?.map(({ words, after }) => [after, ...words.map(({ text }) => text)])).toEqual([["", "a", "b cd", "e;f"], ["&&", "g"], ["|", "h"]]);
});

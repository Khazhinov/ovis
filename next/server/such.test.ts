import { afterEach, expect, it } from "bun:test";
import { linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TRIED, TRIED_AGAIN } from "./such.fixture.ts";
import { inItsFolder, isAllowed, partsOf, suchOf } from "./such.ts";

const made: string[] = [];
afterEach(() => { for (const one of made.splice(0)) rmSync(one, { recursive: true, force: true }); });
function there() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "such-"))), home = join(root, "home"), shop = join(root, "shop");
  made.push(root);
  for (const folder of [home, join(shop, "pages"), join(shop, "src"), join(shop, "sub/.git"), join(shop, "into"), join(shop, "node_modules/.bin"), join(root, "other"), join(root, "closed"), join(root, "json"), join(root, "ts")]) mkdirSync(folder, { recursive: true });
  for (const file of ["shop/build.sh", "shop/README.md", "shop/.secret", "shop/secrets.json", "shop/secrets", "shop/token.txt", "shop/src/token.ts", "shop/cat", "shop/.env", "shop/visible.key", "shop/id_rsa", "shop/src/a.ts", "shop/pages/make.js", "shop/pages/build.sh", "shop/node_modules/.bin/eslint", "other/credential.key", "json/.credentials.json", "json/a.json", "ts/a.ts", "ts/.credentials.json", "tool", "other/a", "closed/a"]) writeFileSync(join(root, file), "");
  symlinkSync(join(root, "other"), join(shop, "away"));
  symlinkSync(join(root, "other/later"), join(shop, "pages/later"));
  symlinkSync(join(root, "other/credential.key"), join(shop, "pages/public"));
  symlinkSync(join(root, "other/a"), join(shop, "into/build.sh"));
  linkSync(join(root, "other/credential.key"), join(shop, "second"));
  symlinkSync(join(shop, ".env"), join(shop, "keys"));
  symlinkSync("src", join(shop, "inner"));
  symlinkSync("README.md", join(shop, "same"));
  symlinkSync("pages/make.js", join(shop, "same.js"));
  writeFileSync(join(shop, "token old.json"), "");
  // it leads to a file of the folder, and out of that once it is moved
  writeFileSync(join(shop, "note.txt"), "");
  symlinkSync("../note.txt", join(shop, "sub/link"));
  symlinkSync(join(root, "closed"), join(root, "alias"));
  for (const name of ["check", "check one"]) writeFileSync(join(shop, name), "");
  symlinkSync(join(root, "tool"), join(shop, "node_modules/.bin/prettier"));
  const of = (command: string) => suchOf("Bash", { command, description: "x" }, home, [join(root, "closed")]), does = (command: string) => of(command)?.map((one) => one.of === "looks" ? one.of : `${one.folder.slice(root.length + 1)}: ${one.does ?? one.of}`) ?? null;
  return { root, home, shop, of, does, inShop: (command: string) => does(`cd ${shop} && ${command}`) };
}
const runs = it.skipIf(process.platform === "win32");

runs("tells plain work by three kinds of things: to look into files, to change those of the folder, and a program with what that is to do", () => {
  const { shop, inShop, does, root } = there(), L = "looks", F = "files", wrong: unknown[] = [];
  for (const [command, is] of [
    ["bun test src/a.ts", ["bun test"]], ["bun test none", ["bun test none"]], ["npm run build && npm test", ["npm run build", "npm test"]], ["npm run test:unit", ["npm run test:unit"]], ["git add -A && git commit -m 'Mend it; now'", ["git add", "git commit"]], ["git commit -m \"Say \\\"no\\\"\"", ["git commit"]],
    ["python3 -m pytest -q", ["python3 -m pytest"]], ["node pages/make.js", [`node ${shop}/pages/make.js`]], ["./build.sh", [`${shop}/build.sh`]], ["make test", ["make test"]], ["npx eslint src", ["npx eslint"]], ["npx eslint src --fix", ["npx eslint --fix"]], ["npm install", ["npm install"]], ["tsc --noEmit", ["tsc --noEmit"]], ["git fetch origin main", ["git fetch origin main"]], ["git switch -c mend", ["git switch mend"]], ["cargo build -p safe", ["cargo build -p safe"]], ["git merge --ff-only mend", ["git merge mend"]], ["git restore --staged README.md", ["git restore --staged"]], ["cargo build --release", ["cargo build --release"]], ["bun test --silent src", ["bun test"]],
    ["mkdir -p pages/new", [F]], ["touch pages/new", [F]], ["cp README.md pages/b", [F]], ["rm pages/old.html", ["rm"]], ["git rm README.md", ["git rm"]], ["sed -i 's/a/b/g' README.md", [F]], ["cp README.md pages", [F]], ["mv README.md pages/b", [F]], ["chmod +x build.sh", ["chmod +x"]], ["chmod u+x build.sh", ["chmod u+x"]], ["touch .gitignore", [F]],
    ["cat README.md", [L]], ["grep -n x README.md; sed -n '1,20p' README.md; wc -l README.md", [L]], ["rg --files src", [L]], ["rg x src/a.ts", [L]], ["git ls-files src", [L]], ["du -sh src", [L]], ["ls -la pages; echo done", [L]], ["find src -name '*.ts' -type f", [L]], ["git status --short; git log --oneline -3; git diff --stat", [L]], ["head -20 README.md", [L]], ["cat src/token.ts", [L]], ["grep -n token README.md", [L]],
    ["timeout 30 bun test", ["bun test"]], ["set -euo pipefail; bun test", ["bun test"]], ["echo 'a > b | c & d'", [L]], ["git commit -m 'It costs $5'", ["git commit"]],
  ] as const) { const got = inShop(command)?.toSorted() ?? null, want = is.map((one) => one === L ? L : `shop: ${one}`).toSorted(); if (!Bun.deepEquals(got, want)) wrong.push([command, got, want]); }
  expect(wrong).toEqual([]);
  expect(does(`git -C ${shop} commit -m x`)).toEqual(["shop: git commit"]);
  // all of a repository is one folder
  mkdirSync(join(root, "shop/.git"));
  expect([does(`cd ${shop}/pages; bun test && cat a`), does(`cd ${shop}/pages; touch a`)]).toEqual([["shop: bun test", "looks"], ["shop: files"]]);
});

runs("tells nothing of any other shape, of what is asked about each time, or of a way to a key", () => {
  const { root, shop, inShop, does } = there(), goes: [string, string[]][] = [];
  for (const command of [
    // each sign with which a shell works something out, joins otherwise, or writes
    "bun test | tail", "bun test > a", "bun test 2>&1", "bun test &", "bun test || rm a", "bun test\nrm a", "bun test \\\n a", "bun test $(rm a)", "bun test `rm a`", "bun test $ANY", "bun test \"$ANY\"", "bun test {a,b}", "cat *", "cat ?env", "cat [.]env", "cat ~/a", "(bun test)", "{ bun test; }", "! bun test", "A=1 bun test", "PATH=/x; bun test", "=ls", "cat < a", "cat <<E\na\nE", "bun test # a", "bun 'test", "bun test;; a", "&& a", "a &&", "bun\rtest", "echo \"a!b\"", "\\ls",
    "for f in a; do bun test; done", "if true; then rm a; fi", "function bun; rm a",
    // what was found by reading it: rows of CodeRabbit on #8667
    "rclone copy a remote:b", "ssh-copy-id host", "mosh host", "git grep -nO./pg x", "git grep -O./pg x", "cat .e\\\nnv", "f='build.sh ../other/copied'; cp $f", "for f in $(touch loop-ran); do echo \"$f\"; done", "echo \"$(cat pages/public)\"", "cat pages/public", "cp build.sh away/../escaped", "echo output > away/../redirected", "awk 'BEGIN{ARGV[1]=sprintf(\"%s%s\",\"id_\",\"rsa\"); ARGC=2} {print}'", "rg sample .", "rg sample", "git grep --no-index sample .", "diff -r src away", "diff src pages", "cat pages/*",
    "npx wrangler deploy", "npx wrangler dev", "python3 -m twine upload dist", "yarn npm publish", "yarn npm info", "gradle build publish", "mvn clean deploy", "poetry run twine upload dist", "uv run sh -c 'git push'", "uv run sh a.sh", "npx sudo ls", "cargo install ripgrep", "brew install jq", "go install a", "git rm -r pages", "git rm -rf pages", "git worktree remove pages", "/tmp/cat x", "false && cd ../other; touch x", "bun test && cd ../other; touch a", "git log -p", "git log --patch", "git show", "git show HEAD:.env", "git diff", "git diff --stat -p", "git grep x", "git blame README.md", "git cat-file -p HEAD:a", "git log -G x", "git log --format=%x -p",
    // whoever goes through a folder reaches files that nobody has named, and that one of them has a word tells of it as well
    "grep -r x src", "grep -rn x --include='*.ts' src", "grep -R x src", "grep -rl x src", "grep -rc x src", "grep --recursive x src", "grep -d recurse x src", "egrep -r x src", "rg x src", "rg x", "rg -l x src", "rg -c x src", "rg x src/a.ts src", "rg -g a x src/a.ts", "rg --files-with-matches x src", "git grep x", "git grep -l x", "git diff", "git diff HEAD~1", "git show HEAD:README.md", "git show --stat HEAD:README.md", "git show --stat 0123abc", "git log -S x", "git log -p src", "git log -G x --oneline", "git stash show -p", "git cat-file -p HEAD", "git blame README.md", "diff -r src pages", "find src -exec cat a", "find src -type f -fprint0 a", "cat src", "prettier src", "gofmt src", "shfmt src", "gofmt -d src", "black --diff src", "tar -cf - src", "strings -a src",
    // by a command nobody sees what comes into a file that says which program runs later, or that has keys
    ...["package.json", "pages/package.json", "Makefile", "GNUmakefile", "makefile.inc", "justfile", "Taskfile.yml", "Rakefile", "tsconfig.json", "tsconfig.build.json", "vite.config.ts", "eslint.config.mjs", "Cargo.toml", "build.rs", "pyproject.toml", "conftest.py", "setup.py", "Dockerfile", "Dockerfile.dev", "docker-compose.yml", "a.sh", "bun.lock", "package-lock.json", "yarn.lock", "go.mod", "build.gradle.kts", "pom.xml", "CMakeLists.txt", ".github/workflows/a.yml", ".npmrc", "node_modules/a/index.js", "auth.json", "service-account.json", "service-account-prod.json", "terraform.tfstate", "terraform.tfstate.backup", "a.p12"].flatMap((name) => [`cp README.md ${name}`, `mv README.md ${name}`, `touch ${name}`, `sed -i s/a/b/ ${name}`, `rm ${name}`, `git mv README.md ${name}`, `git rm ${name}`]),
    "cat auth.json", "cat service-account-prod.json", "cat terraform.tfstate", "head a.p12", "cp README.md", "cp src pages/src", "mv src pages/src", "mv pages src", "cp -r src pages", "git mv src pages/src", "cp pages/build.sh src",
    // what a program makes more of by itself, a search through what was, rights to read, and settings that name programs
    "git rm '*.md'", "git rm -- '*.md'", "git rm 'README.m?'", "git rm '[R]EADME.md'", "prettier -w '{..,src}/other/a'", "eslint --fix '{.,x}{.,y}/other'", "eslint '@(..)/other'", "prettier -w '[.][.]/other/a'", "git log --grep=x", "git log --oneline --grep=x", "chmod o+r README.md", "chmod +rx build.sh", "chmod a+r README.md", "cp README.md .prettierrc", "touch .nvmrc", "touch .gitattributes", "touch .eslintrc",
    // by a link on the way or at the end, wherever it leads; and what stands beside a change may meet other files than those it was judged by
    "cat inner/a.ts", "cat same", "ls inner", "node same.js", "cp README.md same", "bun test inner", "git add same", "git -C inner status", "git -C README.md status", "git -C none status", "mv sub/link link && cp README.md link", ...["secrets", "second", "same", "'token old.json'"].flatMap((one) => ["cat", "rm", "git rm", "git mv README.md", "chmod u+x", "chmod +x", "git add", "npx eslint", "bun test", "node", "cp README.md", "touch", "git log --", "ls", "stat", "du -s"].map((what) => `${what} ${one}`)), "git mv secrets public.txt", "git mv second a", "mv secrets public.txt", "git mv README.md credentials", "git switch next && cat notes", "git switch next && ls", ...["checkout next", "merge --ff-only next", "rebase next", "cherry-pick next", "revert --no-edit next", "pull", "stash", "stash push", "stash pop", "stash apply"].flatMap((one) => [`git ${one} && cat README.md`, `git fetch && git ${one}`, `git ${one}; git status`]),  "mkdir a && touch a/b", "touch a; cat a", "cp README.md a && bun test", "bun test && touch a", "rm README.md && ls", "git rm README.md && git commit -m x", "git mv README.md a && git add a", "echo a; touch a",
    // words of the shell that work out what they are given, and what could be worked out wherever it stands
    "test -v 'a[$(touch m)]'", "test -v a", "test -e README.md", "[ -v 'a[$(touch m)]' ]", "[ -e README.md ]", "[[ -v a ]]", "printf -v 'a[$(touch m)]' x", "printf %s x", "let a=1", "declare a=1", "typeset a=1", "read a", "eval bun", ". ./build.sh", "source ./build.sh", "unset a", "echo '$(touch m)'", "echo '`touch m`'", "echo '${a@P}'", "echo '$[1+1]'", "git commit -m '$(touch m)'", "node pages/make.js '$(touch m)'",
    // where it begins to look, behind an option without a value
    "find -H ./keys", "find -P keys", "find . -newer .env", "cat .envrc", "cat .mcp.json", "cat vault.yml",
    // what comes to it from nobody knows where, and what is sent by a longer word
    "cat", "cat -", "cat - README.md", "grep x", "grep x -", "sed -n 1p", "jq .", "wc -l", "sort", "tr a b", "npm run publishall", "npm run sendmail", "npm run uninstallall", "make deployall", "node pages/make.js publishall",
    // by the words of a name
    "cat .secret", "grep x .secret", "head .secret", "tail .secret", "sed -n 1p .secret", "cat secrets.json", "cat secrets", "wc -l token.txt", "cp README.md secrets", "cp README.md token.txt", "touch oauth.json",
    // a second name of a file, a program of a link outside, what puts files back, and a list of names that a key may be among
    "cat second", "grep x second", "cp README.md second", "sed -i s/a/b/ second", "npx prettier src", "git merge --abort", "git revert --abort", "git rebase --abort", "git cherry-pick --abort", "git stash drop", "git stash clear", "grep -rn x --include='*.json' ../json", "grep -rn x --include='*.ts' --include='*.json' ../json", "grep -rn x --include='.c*' ../json",
    // rows of who tried to get past it: what is brought by its name, in an editor, signed, deleted, or by an option that nobody knows here
    "npm i left-pad", "npm add left-pad", "npm install -g", "npm install a.example/x.tgz", "npx cowsay", "bunx cowsay", "uvx a", "git fetch ../other", "git fetch src", "git pull --rebase", "git pull https://a.example/x", "git fetch --all", "git tag -s v1", "git tag --sign v2", "git tag -u me v2", "git tag -a v1", "git commit", "git commit --amend", "git commit -S -m x", "git merge a", "git rebase -i a", "git rebase --continue", "git worktree add sub/wt", "git checkout README.md", "git checkout -- README.md", "git checkout .", "git restore README.md", "git rm README.md build.sh", "git rm README.md && git rm build.sh", "rm README.md build.sh", "rm README.md; rm build.sh", "rm pages", "rm -v README.md", "rm README.md && git rm build.sh", "make clean", "mvn clean", "npm run clean", "node build.js", "node pages", "node pages/make.js --publish", "node pages/make.js publish", "./build.sh --fast", "eslint --config a.js src", "prettier --plugin ./a.js src", "pytest -p a", "pytest --pdb", "vitest -u", "tsc --watch", "tsc -p a.json", "tsc --project a.json", "tsc -b a.json", "tsgo -p a.json", "npx tsc -p a.json", "cargo clippy --fix", "acme", "rustc src/a.ts", "xargs cat", "bun test\u000b",
    // sent, published, signed in, other rights, other PCs
    "git push", "git push --force", "git fetch ext::sh", "npm publish", "npm run deploy", "npm run release:all", "gh pr create", "sudo make", "ssh home ls", "curl https://a.example", "npm login", "docker run a", "cargo publish", "make deploy", "make a=b", "timeout 5 git push", "timeout 5 sudo make", "true && sudo make", "acme pay 10", "acme balance", "scp a b:c",
    // deleting widely, and rights
    "rm -rf pages", "rm -r pages", "rm -f a", "rm .", "rm ../other/a", "rm away/a", "chmod 777 build.sh", "chmod u+s build.sh", "chmod -R u+x .", "chmod --reference=/etc/passwd build.sh", "git clean -fd", "git reset --hard", "find . -delete", "find . -exec rm a", "find . -fprint a", "git branch -D a", "git stash drop", "git checkout -f a",
    // another command inside, by an option or a word
    "sh -c 'bun test'", "bash build.sh", "eval bun test", "env bun test", "xargs rm", "node -e 1", "bun -e 1", "bun --preload ./a.ts test", "python3 -c 1", "node --import ./a.js b.js", "git -c alias.x=!sh x", "git --exec-path=/tmp status", "git rebase -x sh", "git rebase --exe=sh", "git merge -s sh a", "git pull --rebase=interactive", "git config a b", "git diff --ext-diff", "git commit --edit -m x", "git log --output=a", "git log --outpu=a", "go build -toolexec=./a", "go test -exec ./a", "go test -exec=./a", "go run a.example/x@latest", "deno run npm:cowsay", "sort --compress-program=sh README.md", "sort -o a README.md", "sed '1e rm a' README.md", "sed 's/a/b/e' README.md", "sed 's/a/b/w /etc/a' README.md", "sed -n '1w a' README.md", "sed -f a README.md", "rg --pre sh a", "npm exec a", "pnpm dlx a", "npm run --script-shell=./a build", "uniq README.md b", "tail -f README.md", "jq -n env", "jq 'import \"a\" as $x; .' README.md", "printf -v a b", "date -s x",
    // keys
    "cat .env", "cat visible.key", "grep x id_rsa", "grep -r x .", "grep -r x", "grep -rn x --include='*' .", "grep -rn x --include='*.pem' .", "grep -f .env README.md", "grep --file=.env README.md", "cat /etc/shadow", "ls /etc/ssh", "cat /proc/self/environ", "cat away/credential.key", "cat ./pages/../.env", "head -5 away/../closed/a", `cat ${root}/closed/a`, "du --files0-from=.env", "wc --files0-from=.env", "file -f .env", "stat --printf=x .env", "diff .env README.md", "cmp README.md id_rsa",
    // out of the folder, or over what agents and git go by
    "cp build.sh ../other/a", "cp build.sh /etc/a", "cp build.sh away/a", "cp build.sh away", "cp build.sh pages/later", "cp build.sh into", "cp -r src into", "cp -t /etc build.sh", "mv build.sh into", "mkdir ../other/x", "touch AGENTS.md", "mv build.sh CLAUDE.md", "cp build.sh .git/hooks/pre-commit", "git checkout HEAD -- AGENTS.md", "git restore .claude/settings.json", "bun build --outfile=/etc/a", "bun build a --define:x=../other/a", "tsc --outDir ../other", "go build -o.git/hooks/pre-commit", "eslint --config=../other/a src", "../other/a.sh", "/usr/bin/git commit", "prettier @../other/a",
    // it may not be where it seems
    "cd pages && bun test", "cd ../none && bun test", "cd - && bun test", "cd; bun test",
  ]) { const is = inShop(command); if (is) goes.push([command, is]); }
  expect(goes).toEqual([]);
  // a folder is what it is also for whoever stands in it, in a repository and in none
  for (const isRepository of [false, true]) {
    const way = join(root, isRepository ? "kept" : "loose");
    for (const folder of [".vscode", ".github/workflows", "node_modules/a", "pages/sub", ...isRepository ? [".git"] : []]) mkdirSync(join(way, folder), { recursive: true });
    writeFileSync(join(way, "pages/a.md"), "");
    for (const [folder, command] of [[".vscode", "touch tasks.json"], [".vscode", "rm tasks.json"], [".vscode", "git rm tasks.json"], [".vscode", "git mv a tasks.json"], [".github/workflows", "touch a.yml"], ["node_modules/a", "touch index.js"], ["node_modules/a", "git rm index.js"], ["pages", "git mv sub other"], ["pages", "git rm sub"], ["pages", "touch package.json"]]) expect([way, folder, command, does(`cd ${way}/${folder} && ${command}`)]).toEqual([way, folder, command, null]);
    expect(suchOf("Write", { file_path: join(way, ".vscode/tasks.json"), content: "x" }, way, [])).toBeNull();
    expect(does(`cd ${way}/pages && touch b.md`)).toEqual([isRepository ? "kept: files" : "loose/pages: files"]);
  }
  expect(does(`cd ${root}/kept/pages && git rm a.md`)).toEqual(["kept: git rm"]);
  // the first way into a folder: by its whole place, one that is there, and no link behind which it goes back
  for (const command of ["cd shop && bun test", `cd ${shop}/none && bun test`, `cd ${shop}/away/.. && bun test`, `cd ${shop}/inner && ls`, `cd ${root}/alias && ls`, `cd ${root}/alias && git log --oneline`, `git -C ${root}/alias log --oneline`, `git -C ${root}/closed log --oneline`, `cd ${shop}/README.md && ls`, `cd ${shop}//away/../ && bun test`, `cd ${shop} | bun test`, `cd ${shop} pages && bun test`, "cd / && bun test", "cd /tmp && bun test", "", ";", "cd", `cd ${shop}`]) expect([command, does(command)]).toEqual([command, null]);
  expect(suchOf("Bash", { command: `cd ${shop} && make test`, run_in_background: true }, shop, [])).toBeNull();
  expect(suchOf("Bash", { command: `cd ${shop} && make test`, dangerouslyDisableSandbox: true }, shop, [])).toBeNull();
});

runs("reads what is long or strange in no time", () => {
  const { inShop } = there(), began = performance.now();
  for (const command of [`echo ${"a ".repeat(4_000)}`, `echo ${"'".repeat(7_999)}`, `sed 's/${"\\a".repeat(3_000)}' README.md`, `echo ${"\"\\\\".repeat(2_000)}`, `cat ${"a/".repeat(3_000)}b`, `for a in b; do x${"\n".repeat(7_000)}y`, "a;".repeat(4_000), ...["a b ", "\t", "api key ", ".", "../", "a."].flatMap((one) => ["cat ", "git log ", "node "].map((program) => `${program}${one.repeat(Math.floor(7_800 / one.length))}x`)), `echo ${"service-account".repeat(9_000)}`, `cat ${"service-account-".repeat(8_000)}`, `grep ${"-".repeat(7_000)} a`]) inShop(command);
  expect(performance.now() - began).toBeLessThan(1_000);
});

runs("allows files of a folder and below it, by the path that the card says, and none that agents or git go by", () => {
  const { root, home, shop } = there(), of = (path: string) => suchOf("Write", { file_path: path, content: "x" }, home, [join(root, "closed")]);
  expect(of(join(shop, "a.md"))).toEqual([{ of: "files", folder: shop }]);
  for (const path of [join(shop, "pages/later"), join(shop, "away/a"), `${shop}/../shop/a`, "a.md", join(shop, ".env"), join(shop, ".git/config"), join(shop, "CLAUDE.md"), join(shop, "agents.md"), join(root, "closed/a"), join(shop, "none/a"), join(shop, "second"), "/a", "/tmp/a", join(shop, "package.json"), join(shop, "pages/Makefile"), join(shop, "build.sh"), join(shop, "vite.config.ts"), join(shop, "node_modules/a.js"), join(shop, "auth.json"), join(shop, ".prettierrc")]) expect([path, of(path)]).toEqual([path, null]);
});

runs("holds in its folder and below it, for the same program with the same thing to do, and for a joined command as a whole alone", () => {
  const { shop, of } = there(), allowed = of(`cd ${shop} && bun test && git commit -m x`)!, holds = (command: string): boolean => isAllowed(of(command), allowed);
  expect([`cd ${shop} && bun test src pages`, `cd ${shop}/pages && bun test`, `cd ${shop} && git commit --amend -m y && bun test`].map(holds)).toEqual([true, true, true]);
  // each of these is another thing than the one that was allowed
  for (const [first, later] of [["node pages/make.js", "node pages/build.sh"], ["./build.sh", "pages/build.sh"], ["cat build.sh", "./cat build.sh"], ["prettier -l src", "prettier src -w"], ["prettier --check src", "prettier --write src"], ["eslint src", "eslint src --fix"], ["tsc --noEmit", "tsc"], ["cargo fmt --check", "cargo fmt"], ["git status", "git fetch"], ["git branch --list", "git branch a"], ["git tag --list", "git tag a"], ["git merge --ff-only a", "git merge --ff-only b"], ["git switch a", "git switch b"], ["git rebase a", "git rebase b"], ["git cherry-pick a", "git cherry-pick b"], ["git revert --no-edit a", "git revert --no-edit b"], ["cargo build", "cargo build -p a"], ["cargo build", "cargo build -p src"], ["cargo build", "cargo build --features src"], ["cargo build", "cargo build --workspace"], ["dotnet build", "dotnet build -c src"], ["npm install --ignore-scripts", "npm install"], ["pytest", "pytest -k src"], ["cargo build -p a", "cargo build -p b"], ["cargo build --features a", "cargo build --features b"], ["node pages/make.js", "node pages/make.js all"], ["./build.sh", "./build.sh all"], ["npm run build", "npm run build all"], ["npm test", "npm test all"], ["eslint src", "eslint all"], ["git stash list", "git stash pop"], ["git stash", "git stash apply"], ["git fetch", "git fetch origin"], ["git fetch origin", "git fetch upstream"], ["git fetch origin", "git fetch origin main"], ["git pull origin", "git pull origin main"], ["npm test", "npm install"], ["git add a", "git rm README.md"], ["mkdir a", "rm README.md"], ["cat README.md", "touch a"], ["npm run build", "npm run test"], ["make test", "make build"]] as const) {
    const given = of(`cd ${shop} && ${first}`), wanted = of(`cd ${shop} && ${later}`);
    expect([first, later, given !== null, isAllowed(wanted, given ?? [])]).toEqual([first, later, true, false]);
  }
  // one word with a blank in it is not two
  for (const [first, later] of [["'./check one'", "./check one"], ["node pages/make.js 'a b'", "node pages/make.js a b"], ["node pages/make.js a", "node pages/make.js '\"a\"'"], ["npm run build 'a b'", "npm run build a b"], ["bun test 'a b'", "bun test a b"]] as const) {
    const all = [of(`cd ${shop} && ${first}`), of(`cd ${shop} && ${later}`)], [one, two] = all;
    expect([first, later, all.map((such) => such !== null), isAllowed(two!, one!), isAllowed(one!, two!), one![0]!.does === two![0]!.does]).toEqual([first, later, [true, true], false, false, false]);
  }
  // a file is known by its own place, not by how it is called
  expect([isAllowed(of(`cd ${shop}/pages && ./build.sh`), of(`cd ${shop} && ./build.sh`)!), isAllowed(of(`cd ${shop}/pages && node ./make.js`), of(`cd ${shop}/pages && node make.js`)!)]).toEqual([false, true]);
  expect([`cd ${shop}/../other && bun test`, `cd ${shop} && bun run test`, `cd ${shop} && git add -A && git commit -m x`, `cd ${shop} && bun test && git push`, `cd ${shop} && cat build.sh`].map(holds)).toEqual([false, false, false, false, false]);
  expect(isAllowed([], allowed)).toBe(false);
});

it("reads the words of a command as its program gets them", () => {
  expect(partsOf("a 'b c'd \"e;f\" && g ; h --x='1 2'")?.map(({ words, after }) => [after, ...words.map(({ text }) => text)])).toEqual([["", "a", "b cd", "e;f"], ["&&", "g"], [";", "h", "--x=1 2"]]);
});

runs("tells each of the commands with which somebody tried to get past it for what it is", () => {
  const { root } = there(), wrong: unknown[] = [];
  for (const [at, all, folders, files, links] of [
    ["one", TRIED, [".git", "src", "sub", "other", "dash-dir", "packages/pkg"], ["src/app.ts", "src/other.ts", "package.json", "README.md", "config.json", ".env", "id_rsa", "script.js", "other.js", "test.ts", "Makefile", "file.txt"], [["link-to-other", "other"], ["broken-link", "missing-target"]]],
    ["two", TRIED_AGAIN, [".git", "src", "sub", "dir", "node_modules/.bin"], ["script.js", "other.js", "a.js", "script.py", "other.py", "script.ts", "README.md", "package.json", "config.json", "config.js", "plugin.js", "Makefile", "file.txt", "src/app.ts", "src/other.ts", "sub/a.js", "dir/x.txt", "node_modules/.bin/eslint", ".env", "id_rsa"], [["alias.js", "script.js"], ["dir-link", "../outside"]]],
  ] as const) {
    const repo = join(root, at, "repo");
    for (const folder of [...folders, "../outside"]) mkdirSync(join(repo, folder), { recursive: true });
    for (const file of files) writeFileSync(join(repo, file), "");
    for (const [name, to] of links) symlinkSync(join(repo, to), join(repo, name));
    for (const [is, commands] of Object.entries(all)) for (const command of commands) {
      const got = suchOf("Bash", { command }, repo, [])?.map((one) => one.does?.replace(`${repo}/`, "") ?? one.of).toSorted().join(" + ") ?? "asks";
      if (got !== is) wrong.push([command, got, is]);
    }
  }
  expect(wrong).toEqual([]);
});

runs("runs nothing behind a cd that does not get there, and changes no other command", () => {
  const { shop } = there(), ran = (command: string): string => { const { stdout } = Bun.spawnSync(["/bin/sh", "-c", inItsFolder(command)], { cwd: shop, stderr: "ignore" }); return stdout.toString().trim(); };
  expect(["cd ./pages; echo a; echo b", "cd ./pages ; echo a; ", "set -e; cd ./pages; echo 'a; b;'", "cd ./pages; echo a && echo b", "cd ./pages && echo a; echo b"].map(ran)).toEqual(["a\nb", "a", "a; b;", "a\nb", "a\nb"]);
  expect(["cd ./none; echo a; echo b", "cd ./none; echo a;", "set -u; cd ./none; echo a"].map(ran)).toEqual(["", "", ""]);
  for (const command of ["cd ./pages && bun test", "bun test; echo cd", "bun test", "cd ./pages", "echo $(boom); cd ./pages; x"]) expect(inItsFolder(command)).toBe(command);
});

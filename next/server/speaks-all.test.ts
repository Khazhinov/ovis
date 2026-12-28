import { afterEach, beforeEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signedOut } from "./speaks-all.ts";

const posix = it.skipIf(process.platform === "win32"), NAMES = ["HOME", "PATH", "SHELL", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "ANTHROPIC_API_KEY"] as const, SECRET = "MADE-UP-SECRET";
let root = "", before: (string | undefined)[] = [];
/** As the real 2.1.358 and 0.144 say it (29 December 2026), where a home is empty. */
const CLAUDE = `[ "$1 $2" = "auth status" ] || exit 9
if [ -n "$ANTHROPIC_API_KEY" ]; then printf '{\\n  "loggedIn": true,\\n  "authMethod": "api_key"\\n}\\n'; exit 0; fi
printf '{\\n  "loggedIn": false,\\n  "authMethod": "none"\\n}\\n'; exit 1`;
const CODEX = `read -r l; echo '{"id":"i","result":{}}'; read -r l; read -r l; echo '{"id":"c","result":{"config":{}}}'; read -r l; echo '{"id":"a","result":{"account":null,"requiresOpenaiAuth":true}}'; cat > /dev/null`;
/** A program of the person's, or their shell, which is given `-ilc` or `-ic` and the command. */
const put = (name: string, script: string): string => { const path = join(root, "bin", name); writeFileSync(path, `#!/bin/sh\necho "$1" >> "${root}/${name}-asked"\n${script}\n`, { mode: 0o755 }); return path; };
const asked = (name: string): string[] => existsSync(join(root, `${name}-asked`)) ? readFileSync(join(root, `${name}-asked`), "utf8").trim().split("\n") : [];
const shell = (settings = ":"): void => { process.env["SHELL"] = put("shell", `${settings}\nexec /bin/sh -c "$2"`); };
beforeEach(() => {
  before = NAMES.map((name) => process.env[name]);
  for (const name of NAMES) delete process.env[name];
  root = mkdtempSync(join(tmpdir(), "speaks-"));
  mkdirSync(join(root, "bin"));
  Object.assign(process.env, { HOME: root, PATH: `${join(root, "bin")}:/usr/bin:/bin` });
  put("claude", CLAUDE);
  put("codex", CODEX);
  shell();
});
afterEach(() => {
  for (const [at, name] of NAMES.entries()) if (before[at] === undefined) delete process.env[name]; else process.env[name] = before[at];
  rmSync(root, { recursive: true, force: true });
});

posix("says with which agents nobody is signed in, once for all who ask at the same time", async () => {
  const all = await Promise.all([signedOut(), signedOut()]);
  expect(all).toEqual([["claude", "codex"], ["claude", "codex"]]);
  // here, in a login shell, and in the one of a terminal
  expect(asked("claude")).toEqual(["auth", "auth", "auth"]);
  expect(asked("shell").filter((how) => how === "-ic")).toHaveLength(2);
  // and anew for the next one: somebody may have signed in since
  process.env["ANTHROPIC_API_KEY"] = SECRET;
  expect(await signedOut()).toEqual(["codex"]);
});

posix("believes the settings of either shell, which may have a key or name another home", async () => {
  for (const [settings, left] of [
    [`[ "$1" = -ic ] && export ANTHROPIC_API_KEY=${SECRET}`, ["codex"]], [`[ "$1" = -ilc ] && export ANTHROPIC_API_KEY=${SECRET}`, ["codex"]],
    [`[ "$1" = -ic ] && export CLAUDE_CONFIG_DIR="$HOME/second"`, ["codex"]], [`export CODEX_HOME="$HOME/second"`, ["claude"]],
    // what a shell says by itself is no answer
    ["echo out; echo", ["claude", "codex"]],
  ] as const) {
    shell(settings);
    expect([settings, await signedOut()]).toEqual([settings, [...left]]);
  }
});

posix("says nothing of what it is not told", async () => {
  // a shell that does not do what it is asked
  process.env["SHELL"] = put("shell", "echo hello");
  expect(await signedOut()).toEqual([]);
  shell();
  // one from before there was such a question, one that fails, and one that says something else
  for (const script of ["echo \"error: unknown command 'auth'\" >&2; exit 1", "exit 1", "echo '{ \"loggedIn\": null }'; exit 1", "echo 'Not logged in'; exit 1", "kill -9 $$"]) {
    put("claude", script);
    expect([script, await signedOut()]).toEqual([script, ["codex"]]);
  }
  put("codex", "exit 3");
  expect(await signedOut()).toEqual([]);
});

posix("finds the programs in the usual places too, where neither this process nor the shell looks", async () => {
  const usual = join(root, ".claude", "local");
  mkdirSync(usual, { recursive: true });
  writeFileSync(join(usual, "claude"), `#!/bin/sh\n${CLAUDE}\n`, { mode: 0o755 });
  rmSync(join(root, "bin", "claude"));
  rmSync(join(root, "bin", "codex"));
  process.env["PATH"] = "/usr/bin:/bin";
  expect((await signedOut()).filter((id) => id === "claude")).toEqual(["claude"]);
});

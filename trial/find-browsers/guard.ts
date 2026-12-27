// bun guard.ts <seconds> <browser>: find.ts, ended after so long whatever it waits for
import { spawn } from "node:child_process";
import { join } from "node:path";
const child = spawn(process.execPath, [join(import.meta.dirname, "find.ts"), ...process.argv.slice(3)], { stdio: ["ignore", "inherit", "inherit"] });
const over = setTimeout(() => { console.log("KILLED: it did not end by itself"); child.kill("SIGKILL"); }, Number(process.argv[2]) * 1000);
child.once("exit", (code) => { clearTimeout(over); process.exit(code ?? 1); });

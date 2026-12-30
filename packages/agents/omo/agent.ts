import { type Agent, option } from "../agent.ts";
import { aside } from "./aside.ts";
import { commands } from "./commands.ts";
import { models, runs as ran } from "./models.ts";
import { topic } from "../pi/agent.ts";
import { UNSEEN } from "../pi/records.ts";
import { queued } from "../pi/screen.ts";
import { records } from "./records.ts";
import { activity, fails, input, press, question, unsaid, written } from "./screen.ts";

/** What OmO puts into the engine that it shares with pi. */
const isIt = (argv: readonly string[]): boolean => argv.some((word, at) => argv[at - 1] === "--extension" && /[\\/]omo-ai[\\/]/.test(word));

export const omo: Agent = {
  id: "omo", name: "OmO", program: /\/omo-ai\//, isIt, builtOn: "pi", alsoCalled: "claude", ownTitle: /^OmO - /,
  start: ({ model, resume }) => ["omo", ...model ? ["--model", model] : [], ...resume ? ["--session-id", resume] : []],
  first: [],
  permissions: option("--permission-preset", "ask", "read-only", "auto", "accept-edits", "workspace", "full-access"),
  shell: UNSEEN, question, press, input, unsaid, namesAtOnce: true, fails, written, activity, queued, commands, queueKey: "alt+enter", topic, aside, records, models, runs: ran,
};

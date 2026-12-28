import { later } from "./later.ts";
import { language } from "./words.ts";

/** The words about agents: their installs, accounts and settings. */
export const useAgentsWords = later(async () => (language === "ko" ? await import("./words/settings/agents-ko.ts") : language === "ja" ? await import("./words/settings/agents-ja.ts") : language === "zh" ? await import("./words/settings/agents-zh.ts") : await import("./words/settings/agents-en.ts")).agentsWords, "first");

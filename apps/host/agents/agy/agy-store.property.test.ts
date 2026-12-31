import { expect, test } from "bun:test";
import { fc } from "../../../../packages/protocol/property.test-helpers.ts";
import { agentProcesses } from "../../panes/transcript-paths.ts";
import { isAgyProcessName } from "./agy-store.ts";

test.skipIf(process.platform === "win32")("Chat recognizes a wrapper's agy.real for reading and sending, only by its exact name", () => {
  fc.assert(fc.property(fc.stringMatching(/^[a-z0-9_-]{0,16}$/), (suffix) => {
    const name = "agy.real" + suffix;
    const owner = { name, argv: ["/opt/bin/" + name] };
    expect(isAgyProcessName(name)).toBe(suffix === "");
    expect(agentProcesses([owner], "agy")).toEqual(suffix === "" ? [owner] : []);
    expect(agentProcesses([{ name, argv: ["sh", owner.argv[0]!] }], "agy")).toEqual([]);
    expect(agentProcesses([{ name }], "agy")).toEqual([]);
    expect(isAgyProcessName(name, "win32")).toBe(false);
  }), { examples: [[""], ["-helper"]] });
});

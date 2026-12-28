import { expect, it } from "bun:test";
import { CODEX_SPEAKS, toolsIn } from "./speaks-codex.ts";

const CONFIG = { id: "config h", result: { config: { mcp_servers: { theirs: { command: "sh" } } } } };
const said = (...lines: object[]) => { const voice = CODEX_SPEAKS.voice(); voice.hello("h", { session: null, home: "/home/me/collie", told: { web_search: "disabled" } }); return { voice, heard: lines.flatMap((line) => voice.hears(JSON.stringify(line))) }; };
const began = (more: object = {}) => ({ id: "thread h", result: { thread: { id: "t1" }, model: "gpt-6.3-astra", approvalPolicy: "untrusted", sandbox: { type: "readOnly", networkAccess: false }, activePermissionProfile: { id: "collie" }, ...more } });
const on = (method: string, params: object, threadId = "t1") => ({ method, params: { threadId, ...params } });

it("counts every tool that a model is offered, wherever Codex writes it", () => {
  expect(toolsIn({ tools: [{ type: "function", name: "apply_patch" }, { type: "web_search" }, { type: "namespace", name: "message_user", tools: [{ name: "request_user_input" }] }], input: [{ type: "message" }, { type: "additional_tools", tools: [{ type: "namespace", name: "functions", tools: [{ name: "exec" }] }, { type: "namespace", name: "collaboration", tools: [{ name: "spawn_agent" }] }] }] }))
    .toEqual(["apply_patch", "web_search", "message_user/request_user_input", "exec", "collaboration/spawn_agent"]);
});

it("finds what may not be there by what a request to the model says, and takes one that nobody can read for no empty list", async () => {
  for (const [body, found] of [['{"tools":[{"type":"namespace","name":"message_user","tools":[{"name":"request_user_input"}]}],"input":[]}', []], ['{"tools":[],"input":[{"tools":[{"name":"exec"}]}]}', ["exec"]], ["no JSON", ["?"]]] as const) {
    const { counts, told } = CODEX_SPEAKS.start([], null, "/none"), { base_url } = (told as { model_providers: { ovis_looks: { base_url: string } } }).model_providers.ovis_looks;
    expect((await fetch(`${base_url}/responses`, { method: "POST", body })).status).toBe(400);
    expect(await counts!.found).toEqual([...found]);
    counts!.end();
  }
});

it("begins with a thread that keeps to its rules alone, and looks at its tools by another one of the same model", () => {
  // none of the person's own servers is begun, by either of the two
  const mine = { config: { web_search: "disabled", mcp_servers: { theirs: { enabled: false } } }, approvalPolicy: "untrusted", permissions: "collie" };
  expect(said(CONFIG).heard).toMatchObject([{ is: "wants", line: { method: "thread/start", params: { cwd: "/home/me/collie", ...mine } } }]);
  const { heard } = said(CONFIG, began(), { id: "look h", result: { thread: { id: "t2" } } });
  expect(heard.slice(1)).toMatchObject([{ is: "wants", line: { method: "thread/start", params: { ephemeral: true, model: "gpt-6.3-astra", modelProvider: "ovis_looks", ...mine } } }, { is: "wants", line: { method: "turn/start", params: { threadId: "t2" } } }, { is: "heard", id: "h" }]);
  for (const other of [{ approvalPolicy: "never" }, { sandbox: { type: "dangerFullAccess" } }, { sandbox: { type: "readOnly", networkAccess: true } }, { sandbox: { type: "readOnly" } }, { activePermissionProfile: null }, { model: undefined }]) expect(said(began(other)).heard).toEqual([{ is: "why", why: "other_rules" }]);
  expect(said({ id: "thread h", error: { message: "no rollout found for thread id t1" } }).heard).toEqual([{ is: "why", why: "lost" }]);
  expect(said({ id: "thread h", error: { message: "thread/start.permissions requires experimentalApi capability" } }).heard).toEqual([{ is: "why", why: "too_old" }]);
});

it("hears its own thread alone, ends a turn that asks for what it has not, and stops the one it is in, also before that has a name", () => {
  const { voice, heard } = said(began(), { id: "look h", result: { thread: { id: "t2" } } }, on("turn/started", { turn: { id: "x" } }, "t2"), on("turn/completed", { turn: { id: "x" } }, "t2"),
    on("turn/started", { turn: { id: "u1" } }), on("item/started", { item: { type: "agentMessage", id: "m1" } }), on("item/agentMessage/delta", { delta: "Hel" }), on("item/agentMessage/delta", { delta: "lo" }), on("item/completed", { item: { type: "agentMessage", id: "m1" } }),
    { id: 7, ...on("item/commandExecution/requestApproval", { itemId: "c1" }) });
  expect(heard.slice(3)).toMatchObject([{ is: "begins", session: "t1" }, { is: "message", id: "m1" }, { is: "words" }, { is: "more", text: "Hel" }, { is: "more", text: "lo" }, { is: "whole" }, { is: "wants", line: { id: 7, error: {} } }, { is: "wants", line: { method: "turn/interrupt", params: { threadId: "t1", turnId: "u1" } } }]);
  // the Ovis after this one goes on with what is kept
  const next = CODEX_SPEAKS.voice(JSON.parse(JSON.stringify(voice.kept)));
  expect([next.stops("s")[0], next.says("Go on")]).toMatchObject([{ method: "turn/interrupt", params: { threadId: "t1", turnId: "u1" } }, { method: "turn/start", params: { threadId: "t1", input: [{ type: "text", text: "Go on" }] } }]);
  const ends = (id: string) => next.hears(JSON.stringify(on("turn/completed", { turn: { id } })));
  // one before it is over long since, and so is this one the second time
  expect([ends("u0"), ends("u1"), ends("u1")]).toEqual([[], [{ is: "over" }], []]);
  expect(next.stops("early")).toEqual([]);
  expect(next.hears(JSON.stringify({ id: "turn a", result: { turn: { id: "u2" } } }))).toMatchObject([{ is: "wants", line: { method: "turn/interrupt", params: { turnId: "u2" } } }]);
});

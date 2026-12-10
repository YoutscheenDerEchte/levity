// Tests für den Neustart eines Unteragenten mit anderem Modell (Steuer-Prompt, Zuordnung, Freigabe).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AgentNode } from "../src/shared/protocol";
import { buildRestartPrompt, canRestart, findReplacement, isSubagentModel, parseRestartPrompt } from "../src/shared/restart";
import { BrainReader, mapState } from "../src/agents/brain";

const node = (o: Partial<AgentNode>): AgentNode => ({
  id: "x", parentId: "main", typeName: "research", role: "Notes Reader", state: "idle", prompt: "Read notes",
  tokens: { input: 0, output: 0, cache: 0 }, stepCount: 0, steps: [], messages: [], ...o,
});

test("buildRestartPrompt carries id, args and the verbatim brief; header round-trips", () => {
  const brief = 'Line one with "quotes" and \\backslash\nLine two `code`';
  const text = buildRestartPrompt({ id: "sub-1", role: 'Role "Q"', typeName: "self", model: "flash_lite", workspace: "branch", brief });
  assert.match(text, /manage_subagents with Action "kill" and ConversationIds \["sub-1"\]/);
  assert.match(text, /TypeName "self", Role "Role \\"Q\\"", Model "flash_lite", Workspace "branch"/);
  assert.ok(text.includes(`<<<LEVITY_BRIEF\n${brief}\nLEVITY_BRIEF>>>`));
  assert.deepEqual(parseRestartPrompt(text), { role: 'Role "Q"', model: "flash_lite" });
});

test("buildRestartPrompt omits Workspace when inherited", () => {
  const text = buildRestartPrompt({ id: "a", role: "R", typeName: "research", model: "inherit", workspace: "inherit", brief: "b" });
  assert.ok(!text.includes("Workspace"));
  assert.match(text, /Model "inherit"/);
});

test("parseRestartPrompt ignores normal user messages", () => {
  assert.equal(parseRestartPrompt("Please restart the build"), undefined);
  assert.equal(parseRestartPrompt("[Levity] something else"), undefined);
});

test("isSubagentModel accepts only agy's four values", () => {
  for (const m of ["inherit", "flash_lite", "flash", "pro"]) assert.ok(isSubagentModel(m));
  for (const m of ["claude-opus-5-5-low", "", undefined, 3]) assert.ok(!isSubagentModel(m));
});

test("canRestart: only live direct children with a brief", () => {
  assert.ok(canRestart(node({}), "main"));
  assert.ok(!canRestart(node({ parentId: "other" }), "main")); // Enkel
  assert.ok(!canRestart(node({ state: "killed" }), "main"));
  assert.ok(!canRestart(node({ replacedBy: { id: "y", model: "pro" } }), "main"));
  assert.ok(!canRestart(node({ prompt: undefined }), "main"));
  assert.ok(!canRestart(node({}), undefined));
});

test("findReplacement picks the new sibling with same role/type started after the request", () => {
  const since = Date.parse("2026-12-09T12:00:00Z");
  const p = { oldId: "old", parentId: "main", role: "Notes Reader", typeName: "research", model: "pro" as const, since };
  const nodes = [
    node({ id: "old", startedAt: "2026-12-09T11:00:00Z", state: "killed" }),
    node({ id: "earlier", startedAt: "2026-12-09T11:30:00Z" }), // gleiche Rolle, aber vorher gestartet
    node({ id: "other-role", role: "Other", startedAt: "2026-12-09T12:00:05Z" }),
    node({ id: "new", startedAt: "2026-12-09T12:00:04Z" }),
  ];
  assert.equal(findReplacement(nodes, p)?.id, "new");
  assert.equal(findReplacement(nodes, p, new Set(["new"])), undefined);
});

test("mapState reports killed subagents separately", () => {
  assert.equal(mapState("SUBAGENT_STATE_KILLED", undefined, false), "killed");
  assert.equal(mapState("SUBAGENT_STATE_DONE", undefined, false), "done");
});

test("readTree exposes requested Model, Workspace and the full brief", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "levity-restart-"));
  const sys = (id: string, ...p: string[]) => path.join(root, id, ".system_generated", ...p);
  const write = (f: string, c: unknown) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(c)); };
  const long = "x".repeat(3000);
  try {
    write(sys("M", "subagents", "S.json"), { conversationId: "S", subagentDescriptor: { typeName: "self", role: "Sleeper" }, state: "SUBAGENT_STATE_ALIVE" });
    write(sys("S", "messages", "in.json"), {
      id: "in", sender: "M", recipient: "S", content: long, timestamp: "2026-12-09T12:00:00Z",
      sourceMetadata: { tool: { toolCall: { id: "call1", name: "invoke_subagent", argumentsJson: JSON.stringify({ Model: "flash_lite", Workspace: "branch", Prompt: long, Role: "Sleeper", TypeName: "self" }) } } },
    });
    const [, sub] = new BrainReader(root).readTree("M", {});
    assert.equal(sub.requestedModel, "flash_lite");
    assert.equal(sub.workspaceMode, "branch");
    assert.equal(sub.prompt?.length, 3000); // ungekürzt, wird für den Neustart gebraucht
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

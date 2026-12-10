import { test } from "node:test";
import assert from "node:assert/strict";
import { argChoices, buildSlashItems, filterSlash, parseSlash, resolveArg } from "../webview/chat/slash";
import { chatMarkdown, formatTokens } from "../webview/chat/exportMarkdown";
import { reducer, initialState } from "../webview/chat/state";
import { commandLogMarkdown, recordCommand, type CommandEntry } from "../src/shared/commandLog";
import { mcpAddArgs, parseMcpConfig, parseScheduleArgs } from "../src/agy/tools";
import { accentColors } from "../src/shared/theme";
import type { ConfigOption } from "../src/shared/protocol";

const MODEL: ConfigOption = {
  id: "model", name: "Model", type: "select", currentValue: "gemini-3-pro",
  options: [{ value: "gemini-3-pro", name: "Gemini 3 Pro" }, { value: "gemini-3-flash", name: "Gemini 3 Flash" }, { value: "claude-x", name: "Claude Sonnet" }],
};

test("slash: Levity-, agy- und Vorlagen-Befehle, gefiltert und gruppiert", () => {
  const items = buildSlashItems([{ name: "compact", description: "Compact the context" }, { name: "goal", description: "Set a goal", input: { hint: "<goal>" } }],
    [{ id: "p1", name: "Code review", text: "Please review…" }]);
  const all = filterSlash(items, "");
  assert.equal(all[0].group, "levity");
  assert.ok(all.some((i) => i.group === "agy" && i.name === "compact"));
  assert.ok(all.some((i) => i.group === "prompt" && i.name === "code-review"));
  assert.equal(filterSlash(items, "exp")[0].name, "export");
  assert.equal(filterSlash(items, "mod")[0].name, "mode"); // kürzerer Name zuerst
  assert.ok(filterSlash(items, "markdown").some((i) => i.name === "export")); // Treffer in der Beschreibung
  assert.ok(filterSlash(items, "cpt").some((i) => i.name === "compact")); // Buchstabenfolge
  assert.equal(filterSlash(items, "zzzz").length, 0);
  assert.equal(items.find((i) => i.name === "goal")!.needsArg, true);
});

test("slash: parseSlash und Argumente", () => {
  assert.deepEqual(parseSlash("/model fla"), { name: "model", arg: "fla", hasSpace: true });
  assert.deepEqual(parseSlash("/exp"), { name: "exp", arg: "", hasSpace: false });
  assert.equal(parseSlash("hello /x"), null);
  const model = buildSlashItems([], []).find((i) => i.name === "model")!;
  assert.deepEqual(argChoices(model, [MODEL], "flash").map((c) => c.value), ["gemini-3-flash"]);
  assert.equal(argChoices(model, [MODEL], "").find((c) => c.current)?.value, "gemini-3-pro");
  assert.equal(resolveArg(model, [MODEL], "claude"), "claude-x");
  assert.equal(resolveArg(model, [MODEL], "gemini"), undefined); // mehrdeutig
  assert.equal(resolveArg(model, [MODEL], "gemini-3-pro"), "gemini-3-pro");
});

test("Verbrauch je Antwort und Markdown-Export", () => {
  let s = reducer(initialState, { type: "localPrompt", text: "Hi" });
  s = reducer(s, { type: "host", msg: { type: "turnStart" } });
  s = reducer(s, { type: "host", msg: { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello!" } } } });
  s = reducer(s, { type: "host", msg: { type: "turnEnd", stopReason: "end_turn", usage: { inputTokens: 12345, outputTokens: 50 } } });
  const usage = s.items.find((i) => i.kind === "usage");
  assert.ok(usage && usage.kind === "usage" && usage.usage.inputTokens === 12345);
  assert.equal(formatTokens(12345), "12.3k");
  const md = chatMarkdown("Test", s.items, { you: "You", agent: "agy", plan: "Plan", changes: "Changes", error: "Error", tokens: "Tokens", exportedAt: "Exported" }, new Date(0));
  assert.match(md, /^# Test/);
  assert.match(md, /## You\n\nHi/);
  assert.match(md, /## agy\n\nHello!/);
  assert.match(md, /↑12\.3k ↓50/);
});

test("Befehlsprotokoll aus execute-Aufrufen", () => {
  const log = new Map<string, CommandEntry>();
  assert.equal(recordCommand(log, { toolCallId: "r1", kind: "read" }), false);
  recordCommand(log, { toolCallId: "c1", kind: "execute", rawInput: { CommandLine: "npm test", Cwd: "C:/ws" }, status: "in_progress" }, 1000);
  recordCommand(log, { toolCallId: "c1", status: "completed", rawOutput: { exit_code: 1 } }, 2000);
  const e = log.get("c1")!;
  assert.equal(e.command, "npm test");
  assert.equal(e.exitCode, 1);
  assert.equal(e.at, 1000);
  const md = commandLogMarkdown("S", [e], { heading: "Log", empty: "none", exit: "exit", failed: "failed" });
  assert.match(md, /exit 1/);
  assert.match(md, /npm test/);
});

test("MCP-Konfiguration, Zeitpläne, Akzentfarben", () => {
  const list = parseMcpConfig({ mcpServers: {
    web: { serverUrl: "https://x/mcp", headers: { Authorization: "secret" }, disabled: false },
    fs: { command: "npx", args: ["-y", "srv"], env: { TOKEN: "secret" }, disabled: true },
  } });
  assert.deepEqual(list, [
    { name: "fs", type: "stdio", target: "npx -y srv", disabled: true },
    { name: "web", type: "http", target: "https://x/mcp", disabled: false },
  ]);
  assert.ok(!JSON.stringify(list).includes("secret"));
  assert.deepEqual(mcpAddArgs("fs", 'npx -y "my server" C:/w'), ["mcp", "add", "fs", "--", "npx", "-y", "my server", "C:/w"]);
  assert.deepEqual(mcpAddArgs("api", "https://x/mcp"), ["mcp", "add", "api", "https://x/mcp"]);
  assert.equal(mcpAddArgs("bad name", "x"), undefined);
  const sch = parseScheduleArgs(["CRON_TZ=Europe/Berlin 0 9 * * 1", "--reuse-conversation", "agentapi", "new-conversation", "--", "Weekly report"]);
  assert.deepEqual(sch, { cron: "0 9 * * 1", timeZone: "Europe/Berlin", prompt: "Weekly report", reuse: true });
  assert.equal(accentColors("nope").brand, accentColors("feather").brand);
});

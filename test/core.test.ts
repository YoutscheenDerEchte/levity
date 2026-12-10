import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState, reducer, type ChatState } from "../webview/chat/state";
import { toolSummary } from "../webview/chat/toolSummary";
import { parseUsage } from "../src/agy/usage";
import { baseName, normalizeAgyPath, parseFileLink, pathKey } from "../src/util/paths";
import { versionAtLeast, candidatePaths } from "../src/agy/locator";
import { PROBE_UPDATES, USAGE_JSON } from "./fixtures";

function replay(updates: any[]): ChatState {
  let s: ChatState = reducer(initialState, { type: "host", msg: { type: "session", sessionId: "s1", configOptions: [] } });
  s = reducer(s, { type: "localPrompt", text: "List the files" });
  s = reducer(s, { type: "host", msg: { type: "turnStart" } });
  for (const u of updates) s = reducer(s, { type: "host", msg: { type: "update", update: u } });
  return reducer(s, { type: "host", msg: { type: "turnEnd", stopReason: "end_turn" } });
}

test("reducer: echte agy-Ereignisfolge ergibt saubere Zeitleiste", () => {
  const s = replay(PROBE_UPDATES);
  assert.deepEqual(s.items.map((i) => i.kind), ["user", "tool", "tool", "tool", "text"]);
  assert.equal(s.title, "File Operations And Content Verification");
  assert.equal(s.commands.length, 3);
  assert.deepEqual(s.context, { used: 14844, size: 1000000 });
  assert.equal(s.busy, false);
  const t1 = s.items[1] as any;
  assert.equal(t1.call.status, "completed");
  assert.equal(t1.call.rawInput.CommandLine, "Get-ChildItem | Select-Object Name"); // bleibt beim Merge erhalten
  const text = s.items[4] as any;
  assert.ok(text.text.startsWith("- The folder was empty"));
});

test("reducer: Abbruch erzeugt Hinweis, offene Werkzeuge werden beendet", () => {
  const s = replay([PROBE_UPDATES[4]]);
  // turnEnd mit end_turn → kein Hinweis
  assert.equal(s.items.filter((i) => i.kind === "notice").length, 0);
  let c = reducer(initialState, { type: "host", msg: { type: "turnStart" } });
  c = reducer(c, { type: "host", msg: { type: "update", update: PROBE_UPDATES[4] } });
  c = reducer(c, { type: "host", msg: { type: "turnEnd", stopReason: "cancelled" } });
  assert.equal(c.items.at(-1)?.kind, "notice");
  assert.ok((c.items[0] as any).endedAt);
});

test("reducer: Gedanken werden zusammengefasst und beim nächsten Eintrag geschlossen", () => {
  let s = initialState;
  for (const text of ["Let me ", "think."]) {
    s = reducer(s, { type: "host", msg: { type: "update", update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text } } } });
  }
  s = reducer(s, { type: "host", msg: { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done" } } } });
  assert.equal(s.items.length, 2);
  assert.equal((s.items[0] as any).text, "Let me think.");
  assert.ok((s.items[0] as any).endedAt);
});

test("reducer: Erlaubnis-Karte wird nach Antwort aufgelöst", () => {
  let s = reducer(initialState, { type: "host", msg: { type: "permission", requestId: 7, toolCall: { toolCallId: "x", kind: "execute" }, options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }] } });
  assert.equal((s.items[0] as any).resolved, false);
  s = reducer(s, { type: "permissionChoice", requestId: 7, optionId: "allow" });
  assert.equal((s.items[0] as any).resolved, true);
  assert.equal((s.items[0] as any).choice, "allow");
});

test("toolSummary: Befehle zeigen die Kommandozeile, Dateien den Dateinamen", () => {
  const s = replay(PROBE_UPDATES);
  const [t1, t2, t3] = s.items.slice(1, 4).map((i: any) => toolSummary(i.call));
  assert.deepEqual(t1, { label: "Run", detail: "Get-ChildItem | Select-Object Name", icon: "terminal", full: "Get-ChildItem | Select-Object Name" });
  assert.equal(t2.label, "Write");
  assert.equal(t2.detail, "hello.txt");
  assert.equal(t3.label, "Read");
});

test("reducer: eingereihte Nachrichten behalten ihre Erwähnungen", () => {
  const prompt = { text: "look at @a.ts", mentions: [{ rel: "a.ts", path: "C:/ws/a.ts" }], extras: { file: true }, attachments: ["a.ts"] };
  let s = reducer(initialState, { type: "enqueue", prompt });
  const { id, ...rest } = s.queue[0];
  assert.deepEqual(rest, prompt);
  assert.ok(id);
  s = reducer(s, { type: "enqueue", prompt: { text: "second" } });
  s = reducer(s, { type: "unqueue", id: s.queue[1].id! });
  assert.equal(s.queue.length, 1);
  s = reducer(s, { type: "dequeue" });
  assert.equal(s.queue.length, 0);
});

test("parseUsage: Gruppen und Buckets", () => {
  const g = parseUsage(USAGE_JSON);
  assert.equal(g.length, 2);
  assert.equal(g[0].buckets[0].remainingFraction, 0);
  assert.equal(g[0].buckets[1].disabled, true);
  assert.equal(g[1].buckets[0].window, "weekly");
});

test("Pfade: gemischte agy-Formate", () => {
  assert.equal(normalizeAgyPath("/C:/ws/a.txt"), "C:/ws/a.txt");
  assert.equal(normalizeAgyPath("file:///C:/ws/a%20b.txt"), "C:/ws/a b.txt");
  assert.equal(pathKey("C:\\WS\\a.txt"), pathKey("/C:/ws/a.txt"));
  assert.equal(baseName("C:\\ws\\hello.txt"), "hello.txt");
  assert.deepEqual(parseFileLink("file:///C:/ws/a.ts#L12-L20"), { path: "C:/ws/a.ts", line: 12 });
});

test("Locator: Versionsvergleich und Kandidaten", () => {
  assert.ok(versionAtLeast("1.5.27", "1.5.0"));
  assert.ok(!versionAtLeast("1.4.9", "1.5.0"));
  assert.ok(versionAtLeast("2.0.0", "1.5.0"));
  const c = candidatePaths("X:/custom/agy.exe", { PATH: "" } as any);
  assert.equal(c[0], "X:/custom/agy.exe");
  assert.ok(c.some((p) => p.includes(".gemini")));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentNode, TeamMember } from "../src/shared/protocol";
import { addMember, addParallel, connect, insertBetween, matchTeamRun, newMemberId, removeMember, rewire, stageGroups, startNow, teamStages, withIds, wouldCycle } from "../src/shared/team";
import { teamPrompt } from "../src/agents/studio";

const m = (id: string, agent: string, brief = "", after?: string[]): TeamMember => ({ id, agent, model: "inherit", brief, after });

test("withIds: fehlende IDs ergänzen, kaputte Verweise entfernen", () => {
  const out = withIds([{ agent: "a", model: "inherit", brief: "" }, { agent: "b", model: "pro", brief: "", after: ["m1", "m2", "x", "m1"] }]);
  assert.deepEqual(out.map((x) => x.id), ["m1", "m2"]);
  assert.deepEqual(out[1].after, ["m1"]);
  assert.equal("after" in out[0], false);
  assert.equal(newMemberId(out), "m3");
});

test("teamStages: Stufen aus Verbindungen, Kreise werden ignoriert", () => {
  const team = [m("s", "research"), m("r", "self", "", ["s"]), m("t", "self"), m("w", "self", "", ["r", "t"])];
  assert.deepEqual(teamStages(team), [0, 1, 0, 2]);
  assert.deepEqual(stageGroups(team), [[0, 2], [1], [3]]);
  assert.deepEqual(teamStages([m("a", "x", "", ["b"]), m("b", "x", "", ["a"])]).length, 2); // kein Absturz bei Kreis
  assert.equal(wouldCycle(team, "w", "s"), true); // s würde auf w aufbauen, w baut (indirekt) auf s auf
  assert.equal(wouldCycle(team, "s", "t"), false);
  assert.equal(wouldCycle(team, "s", "s"), true);
});

test("teamPrompt: ohne Verbindungen parallel, mit Verbindungen in Stufen", () => {
  const par = teamPrompt({ id: "t", name: "Duo", members: [m("a", "research", "find docs"), m("b", "self", "review")] }, "Check the API");
  assert.match(par, /in parallel with invoke_subagent/);
  assert.doesNotMatch(par, /Stage 1/);
  const staged = teamPrompt({ id: "t", name: "Pipe", members: [m("a", "research", "find docs"), m("b", "self", "review", ["a"])] }, "Check the API");
  assert.match(staged, /in 2 stages/);
  assert.match(staged, /Stage 1:\n1\. Subagent type "research" – find docs/);
  assert.match(staged, /Stage 2:\n2\. Subagent type "self" – review Give it the results of member 1\./);
});

const node = (id: string, typeName: string, prompt: string, state: AgentNode["state"], startedAt: string): AgentNode => ({
  id, parentId: "root", typeName, role: typeName, state, prompt, startedAt, tokens: { input: 10, output: 5, cache: 0 }, stepCount: 3,
  steps: [{ index: 2, kind: "tool", tool: "read_file", args: { path: "src/a.ts" } }], messages: [],
});

test("matchTeamRun: über Auftrag, sonst Typ in Startreihenfolge; Rest wartet", () => {
  const team = [m("a", "self", "Find bugs in src/cart.ts. Max 3 bullets."), m("b", "self", "List the missing tests for src/cart.ts"), m("c", "research", "", ["a"])];
  const nodes = [
    { ...node("root", "main", "", "running", "0"), parentId: null },
    node("n2", "self", "Context …\nList the missing tests for src/cart.ts please", "done", "2"),
    node("n1", "self", "Find bugs in src/cart.ts. Max 3 bullets.", "running", "1"),
  ];
  const live = matchTeamRun(team, nodes, "root");
  assert.equal(live[0].nodeId, "n1"); assert.equal(live[0].state, "running"); assert.equal(live[0].activity, "read_file src/a.ts");
  assert.equal(live[1].nodeId, "n2"); assert.equal(live[1].state, "done");
  assert.equal(live[2].state, "waiting"); assert.equal(live[2].tokens, 0);
});

test("Bearbeiten: Nachfolger, Verzweigung, Umhängen, Einfügen, Entfernen", () => {
  const base = withIds([m("a", "self"), m("b", "self", "", ["a"])]);
  const f = addMember(base, "research", ["a"]); // zweiter Nachfolger von a → Verzweigung
  assert.deepEqual(f.members.find((x) => x.id === f.id)?.after, ["a"]);
  const p = addParallel(base, "b", "browser"); // startet gleichzeitig mit b, direkt dahinter
  assert.deepEqual(p.members.map((x) => x.id), ["a", "b", p.id]);
  assert.deepEqual(p.members[2].after, ["a"]);
  assert.equal(connect(base, "b", "a"), null); // Kreis
  const moved = rewire(f.members, "a", "b", f.id)!; // Ende von a→b auf das neue Mitglied umhängen (schon verbunden)
  assert.equal(moved.find((x) => x.id === "b")?.after, undefined);
  assert.deepEqual(rewire(base, "a", "b", null)!.find((x) => x.id === "b")?.after, undefined); // kappen
  const ins = insertBetween(base, "a", "b", "research");
  assert.deepEqual(ins.members.find((x) => x.id === "b")?.after, [ins.id]);
  assert.deepEqual(teamStages(ins.members), [0, 2, 1]);
  assert.equal(startNow(base, "b")[1].after, undefined);
  assert.deepEqual(removeMember(ins.members, ins.id).find((x) => x.id === "b")?.after, ["a"]); // Kette bleibt erhalten
});

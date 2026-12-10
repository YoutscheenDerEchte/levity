import { test } from "node:test";
import assert from "node:assert/strict";
import { sideBySide, wordDiff } from "../webview/chat/sideDiff";

const text = (segs: { text: string }[] | undefined) => segs?.map((s) => s.text).join("") ?? null;

test("sideBySide: Beispiel aus Claude Code (ersetzt, eingefügt, gelöscht)", () => {
  const before = "- Milch\n- Brot\n- Butter\n- Kaffee\n\nNotiz: Samstag einkaufen.";
  const after = "- Milch\n- Vollkornbrot\n- Käse\n- Butter\n\nNotiz: Freitag einkaufen, Kaffee ist noch da.";
  const { rows, added, removed } = sideBySide(before, after);
  const flat = rows.map((r) => r.type === "skip" ? `skip ${r.count}` : `${r.left?.kind ?? "-"}:${text(r.left?.segs)} | ${r.right?.kind ?? "-"}:${text(r.right?.segs)}`);
  assert.deepEqual(flat, [
    "ctx:- Milch | ctx:- Milch",
    "del:- Brot | add:- Vollkornbrot",
    "-:null | add:- Käse",
    "ctx:- Butter | ctx:- Butter",
    "del:- Kaffee | -:null",
    "ctx: | ctx:",
    "del:Notiz: Samstag einkaufen. | add:Notiz: Freitag einkaufen, Kaffee ist noch da.",
  ]);
  assert.equal(added, 3);
  assert.equal(removed, 3);
});

test("wordDiff markiert nur die geänderten Wörter", () => {
  const { left, right } = wordDiff("Notiz: Samstag einkaufen.", "Notiz: Freitag einkaufen.");
  assert.deepEqual(left.filter((s) => s.changed).map((s) => s.text), ["Samstag"]);
  assert.deepEqual(right.filter((s) => s.changed).map((s) => s.text), ["Freitag"]);
});

test("sideBySide klappt lange unveränderte Abschnitte ein", () => {
  const base = Array.from({ length: 20 }, (_, i) => `line ${i}`);
  const changed = [...base]; changed[10] = "line X";
  const { rows } = sideBySide(base.join("\n"), changed.join("\n"));
  assert.deepEqual(rows.map((r) => r.type === "skip" ? `skip ${r.count}` : r.left?.kind), ["skip 7", "ctx", "ctx", "ctx", "del", "ctx", "ctx", "ctx", "skip 6"]);
});

test("sideBySide: neue Datei → nur rechte Seite", () => {
  const { rows, added, removed } = sideBySide("", "a\nb\n");
  assert.equal(added, 2); assert.equal(removed, 0);
  assert.ok(rows.every((r) => r.type === "line" && !r.left && r.right?.kind === "add"));
});

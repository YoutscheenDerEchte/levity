import { test } from "node:test";
import assert from "node:assert/strict";
import { reconstruct } from "../src/editor/fullDiff";

const file = "a\nb\nc\nd\n";

test("reconstruct: offene Änderung → ganze Datei vorher/nachher", () => {
  assert.deepEqual(reconstruct(file, [{ oldText: "b\n", newText: "B\nB2\n" }], false), { before: file, after: "a\nB\nB2\nc\nd\n" });
});

test("reconstruct: schon angewandte Änderung → rückwärts", () => {
  const disk = "a\nB\nc\nd\n";
  assert.deepEqual(reconstruct(disk, [{ oldText: "b", newText: "B" }], true), { before: file, after: disk });
});

test("reconstruct: mehrere Ausschnitte, CRLF auf der Platte, $-Muster", () => {
  const disk = "x = 1\r\ny = 2\r\n";
  assert.deepEqual(reconstruct(disk, [{ oldText: "x = 1", newText: "x = $1" }, { oldText: "y = 2", newText: "y = 3" }], false),
    { before: "x = 1\ny = 2\n", after: "x = $1\ny = 3\n" });
});

test("reconstruct: neue Datei und Überschreiben", () => {
  assert.deepEqual(reconstruct(undefined, [{ oldText: null, newText: "hi\n" }], false), { before: "", after: "hi\n" });
  assert.deepEqual(reconstruct("old\n", [{ newText: "new\n" }], false), { before: "old\n", after: "new\n" });
  assert.deepEqual(reconstruct("new\n", [{ newText: "new\n" }]), { before: "", after: "new\n" });
});

test("reconstruct: Ausschnitt nicht gefunden → undefined", () => {
  assert.equal(reconstruct(file, [{ oldText: "zzz", newText: "q" }], false), undefined);
  assert.equal(reconstruct(undefined, [{ oldText: "a", newText: "b" }]), undefined);
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalPath } from "../src/editor/changes";

test("canonicalPath löst Kurznamen über den Ordner auf, auch für neue Dateien", () => {
  const dir = fs.realpathSync.native(os.tmpdir());
  assert.equal(canonicalPath(path.join(os.tmpdir(), "levity-does-not-exist.txt")), path.join(dir, "levity-does-not-exist.txt"));
  assert.equal(canonicalPath("/no/such/dir/x.txt"), "/no/such/dir/x.txt");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { provisionalTitle } from "../src/shared/title";

test("provisionalTitle nimmt die erste sinnvolle Zeile", () => {
  assert.equal(provisionalTitle("Fix the login bug\nmore details"), "Fix the login bug");
  assert.equal(provisionalTitle("\n\n  **Refactor** the `parser`  "), "Refactor the parser");
  assert.equal(provisionalTitle("/goal Create a file hello.txt"), "Create a file hello.txt");
  assert.equal(provisionalTitle("/usage"), undefined);
  assert.equal(provisionalTitle("   "), undefined);
});

test("provisionalTitle kürzt an Wortgrenzen", () => {
  const t = provisionalTitle("Please write a comprehensive test suite for the payment module and the invoices")!;
  assert.ok(t.endsWith("…"));
  assert.ok(t.length <= 49);
  assert.equal(t, "Please write a comprehensive test suite for the…");
});

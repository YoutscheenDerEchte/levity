// Tests für den Einstiegs-Assistenten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installCommand, isAuthError, setupStep } from "../src/agy/setup";

test("installCommand uses the official script per platform", () => {
  assert.equal(installCommand("win32"), "irm https://antigravity.google/cli/install.ps1 | iex");
  assert.equal(installCommand("darwin"), "curl -fsSL https://antigravity.google/cli/install.sh | bash");
  assert.equal(installCommand("linux"), installCommand("darwin"));
});

test("setupStep: update before install before login", () => {
  assert.equal(setupStep({ found: false, outdated: false, needsLogin: false }), "install");
  assert.equal(setupStep({ found: false, outdated: true, needsLogin: false }), "update");
  assert.equal(setupStep({ found: true, outdated: false, needsLogin: true }), "login");
  assert.equal(setupStep({ found: true, outdated: false, needsLogin: false }), "ready");
});

test("isAuthError recognizes sign-in problems but not ordinary errors", () => {
  for (const m of ["Authentication required", "You are not logged in. Run agy acp --login", "401 Unauthorized", "auth_required", "token expired"]) {
    assert.ok(isAuthError(m), m);
  }
  for (const m of ["RESOURCE_EXHAUSTED (429): quota", "connect ECONNREFUSED", "The session is not ready yet.", undefined]) {
    assert.ok(!isAuthError(m), String(m));
  }
});

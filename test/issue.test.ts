import { test } from "node:test";
import assert from "node:assert/strict";
import { ISSUES_URL, issueUrl } from "../src/util/issue";

test("issueUrl füllt Versionen vor", () => {
  const url = new URL(issueUrl({ levity: "0.2.1", agy: "1.5.27", vscode: "1.120.0", os: "win32 10.0.26200" }));
  assert.equal(`${url.origin}${url.pathname}`, ISSUES_URL);
  const body = url.searchParams.get("body")!;
  assert.match(body, /- Levity: 0\.2\.1/);
  assert.match(body, /- agy: 1\.5\.27/);
  assert.match(body, /- OS: win32 10\.0\.26200/);
  assert.match(issueUrl({ levity: "1", vscode: "1", os: "x" }), /not\+found/);
});

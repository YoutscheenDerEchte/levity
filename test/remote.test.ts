import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { daemonPid, daemonPidFile, parseRemoteStatus } from "../src/agy/remote";

test("parseRemoteStatus: Name ohne Hinweis in Klammern, nicht registriert", () => {
  const r = parseRemoteStatus("Daemon status: not registered\nInstance name: km-pc-hidden-vapor (find it at https://antigravity.google.com)\n");
  assert.equal(r.status, "unregistered");
  assert.equal(r.instance, "km-pc-hidden-vapor");
  assert.equal(parseRemoteStatus("Daemon status: running\nInstance name: not assigned").instance, undefined);
});

test("daemonPid: PID-Datei + lebender Prozess", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "levity-rc-"));
  try {
    assert.equal(daemonPid(dir), undefined); // keine Datei
    fs.writeFileSync(daemonPidFile(dir), "5284\n");
    assert.equal(daemonPid(dir, () => true), 5284);
    assert.equal(daemonPid(dir, () => false), undefined);
    fs.writeFileSync(daemonPidFile(dir), String(process.pid));
    assert.equal(daemonPid(dir), process.pid); // echter Prozess
    fs.writeFileSync(daemonPidFile(dir), "kaputt");
    assert.equal(daemonPid(dir, () => true), undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { outputLines, percentOf, setupCommand, stripAnsi } from "../src/agy/installer";

test("stripAnsi removes colour and cursor codes", () => {
  assert.equal(stripAnsi("\u001b[32mOK\u001b[0m done\u001b[2K"), "OK done");
});

test("outputLines keeps only the last state of carriage-return progress", () => {
  assert.deepEqual(outputLines("Downloading 10%\rDownloading 55%\r\nInstalled\n\n"), ["Downloading 55%", "Installed"]);
});

test("percentOf reads progress values", () => {
  assert.equal(percentOf("Downloading… 42%"), 0.42);
  assert.equal(percentOf("Downloading 12.5 %"), 0.125);
  assert.equal(percentOf("no number here"), undefined);
  assert.equal(percentOf("250%"), undefined);
});

test("setupCommand uses the official script or agy update", () => {
  const win = setupCommand("install", undefined, "win32");
  assert.equal(win.file, "powershell.exe");
  assert.match(win.args.join(" "), /install\.ps1 \| iex/);
  assert.match(setupCommand("install", undefined, "linux").args.join(" "), /install\.sh \| bash/);
  assert.deepEqual(setupCommand("update", "/x/agy", "linux"), { file: "/x/agy", args: ["update"] });
});

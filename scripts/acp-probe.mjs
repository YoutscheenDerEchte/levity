// Phase 0 – Machbarkeitstest: spricht `agy acp` direkt per JSON-RPC (NDJSON über stdio) an
// und protokolliert jede Nachricht roh. Kein SDK, damit wir sehen, was agy wirklich sendet.
//
// Aufruf: node scripts/acp-probe.mjs <agy.exe> <workspace-dir> <log.jsonl> [model-id]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [agyPath, workspace, logFile, wantedModel = "claude-sonnet-5-5-low"] = process.argv.slice(2);
if (!agyPath || !workspace || !logFile) {
  console.error("usage: node acp-probe.mjs <agy> <workspace> <log.jsonl> [model]");
  process.exit(2);
}
const ws = path.resolve(workspace);
fs.mkdirSync(ws, { recursive: true });
const log = fs.createWriteStream(logFile, { flags: "w" });
const t0 = Date.now();
const rec = (dir, msg) => log.write(JSON.stringify({ t: Date.now() - t0, dir, msg }) + "\n");

const child = spawn(agyPath, ["acp"], {
  cwd: ws,
  env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
  stdio: ["pipe", "pipe", "pipe"],
});
child.stderr.on("data", (d) => rec("stderr", d.toString()));
child.on("exit", (code) => { rec("exit", { code }); });

let nextId = 1;
const pending = new Map();
function send(msg) { rec("out", msg); child.stdin.write(JSON.stringify(msg) + "\n"); }
function request(method, params, timeoutMs = 60000) {
  const id = nextId++;
  send({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => {
    const timer = setTimeout(() => { pending.delete(id); resolve({ timeout: true }); }, timeoutMs);
    pending.set(id, (m) => { clearTimeout(timer); resolve(m); });
  });
}

const insideWs = (p) => { const r = path.relative(ws, path.resolve(p)); return !r.startsWith("..") && !path.isAbsolute(r); };
const stats = { updates: {}, clientRequests: {} };

// Anfragen, die der Agent an uns (den Client) stellt
function handleClientRequest(m) {
  stats.clientRequests[m.method] = (stats.clientRequests[m.method] || 0) + 1;
  const reply = (result) => send({ jsonrpc: "2.0", id: m.id, result });
  const fail = (message) => send({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message } });
  switch (m.method) {
    case "session/request_permission": {
      const opts = m.params?.options ?? [];
      const allow = opts.find((o) => o.kind === "allow_once") ?? opts.find((o) => String(o.kind).startsWith("allow")) ?? opts[0];
      return allow ? reply({ outcome: { outcome: "selected", optionId: allow.optionId } }) : reply({ outcome: { outcome: "cancelled" } });
    }
    case "fs/read_text_file": {
      const p = m.params.path;
      if (!insideWs(p)) return fail("outside probe workspace");
      try {
        let content = fs.readFileSync(p, "utf8");
        if (m.params.line || m.params.limit) {
          const lines = content.split("\n"); const s = Math.max(0, (m.params.line ?? 1) - 1);
          content = lines.slice(s, m.params.limit ? s + m.params.limit : undefined).join("\n");
        }
        return reply({ content });
      } catch (e) { return fail(String(e)); }
    }
    case "fs/write_text_file": {
      const p = m.params.path;
      if (!insideWs(p)) return fail("outside probe workspace");
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, m.params.content, "utf8");
      return reply(null);
    }
    default:
      return send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "method not found" } });
  }
}

let buf = "";
child.stdout.on("data", (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch { rec("in-raw", line); continue; }
    rec("in", m);
    if (m.id !== undefined && m.method) handleClientRequest(m);
    else if (m.id !== undefined) { const cb = pending.get(m.id); if (cb) { pending.delete(m.id); cb(m); } }
    else if (m.method === "session/update") {
      const k = m.params?.update?.sessionUpdate ?? "?"; stats.updates[k] = (stats.updates[k] || 0) + 1;
    }
  }
});

const summary = {};
try {
  const init = await request("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
    clientInfo: { name: "levity-probe", title: "Levity probe", version: "0.0.0" },
  });
  summary.initialize = init.result ?? init.error ?? init;

  const sess = await request("session/new", { cwd: ws, mcpServers: [] });
  summary.sessionNew = sess.result ?? sess.error ?? sess;
  const sessionId = sess.result?.sessionId;
  if (!sessionId) throw new Error("no sessionId");

  // Modell wechseln (Gemini-Kontingent ist leer): beide bekannten Varianten probieren
  const models = sess.result?.models?.availableModels?.map((x) => x.modelId) ?? [];
  if (models.includes(wantedModel)) {
    const r = await request("session/set_model", { sessionId, modelId: wantedModel });
    summary.setModel = r.result ?? r.error ?? r;
  }
  const cfg = sess.result?.configOptions ?? [];
  const modelOpt = cfg.find((o) => o.category === "model" || o.id === "model");
  if (modelOpt) {
    const r = await request("session/set_config_option", { sessionId, configId: modelOpt.id, value: wantedModel });
    summary.setConfigOption = r.result ?? r.error ?? r;
  }

  const promptText = process.env.PROBE_PROMPT ?? "List the files in the current folder. Then create a file hello.txt containing the single line 'hello from levity'. Then read it back and tell me its content. Keep your answer short.";
  const prompt = await request("session/prompt", {
    sessionId,
    prompt: [{ type: "text", text: promptText }],
  }, 300000);
  summary.prompt = prompt.result ?? prompt.error ?? prompt;

  const list = await request("session/list", { cwd: ws }, 20000);
  summary.sessionList = list.result ?? list.error ?? list;
  if (process.env.PROBE_PROMPT) throw new Error("done (custom prompt, skipping cancel test)");

  // Abbruch testen: zweiter Prompt, nach 3 s cancel
  const p2 = request("session/prompt", { sessionId, prompt: [{ type: "text", text: "Count slowly from 1 to 200, one number per line." }] }, 60000);
  setTimeout(() => send({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId } }), 3000);
  const r2 = await p2;
  summary.cancelledPrompt = r2.result ?? r2.error ?? r2;
} catch (e) {
  summary.error = String(e);
} finally {
  summary.stats = stats;
  summary.helloTxt = fs.existsSync(path.join(ws, "hello.txt")) ? fs.readFileSync(path.join(ws, "hello.txt"), "utf8") : null;
  rec("summary", summary);
  console.log(JSON.stringify(summary, null, 2));
  child.kill();
  setTimeout(() => process.exit(0), 500);
}

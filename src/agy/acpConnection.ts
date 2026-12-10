// Minimaler ACP-Client: startet `agy acp` und spricht JSON-RPC 2.0 als NDJSON über stdio.
// Bewusst ohne SDK – das Verhalten von agy ist in docs/acp-capabilities.md vermessen.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";

export interface JsonRpcError { code: number; message: string; data?: unknown }

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export type ClientRequestHandler = (method: string, params: any) => Promise<unknown>;

export class AcpError extends Error {
  constructor(message: string, public readonly code?: number, public readonly data?: unknown) {
    super(message);
  }
}

/**
 * Events:
 *  - "notification" (method, params)
 *  - "exit" (code)
 *  - "stderr" (text)
 */
export class AcpConnection extends EventEmitter {
  private child?: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private buffer = "";
  private initResult?: any;
  private starting?: Promise<any>;

  constructor(
    private readonly agyPath: string,
    private readonly cwd: string | undefined,
    private readonly onClientRequest: ClientRequestHandler,
    private readonly log: (line: string) => void,
  ) {
    super();
  }

  get initialized(): any | undefined { return this.initResult; }
  get running(): boolean { return !!this.child && this.child.exitCode === null; }

  /** Startet den Prozess (einmalig) und führt `initialize` aus. */
  start(clientVersion: string): Promise<any> {
    if (this.starting) return this.starting;
    this.starting = this.doStart(clientVersion).catch((e) => { this.starting = undefined; throw e; });
    return this.starting;
  }

  private async doStart(clientVersion: string): Promise<any> {
    this.log(`[acp] spawn ${this.agyPath} acp (cwd=${this.cwd ?? "-"})`);
    const child = spawn(this.agyPath, ["acp"], {
      cwd: this.cwd,
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: process.env.AGY_CLI_DISABLE_AUTO_UPDATE ?? "true" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => this.onData(d));
    child.stderr.on("data", (d: string) => { this.log(`[acp:stderr] ${d.trimEnd()}`); this.emit("stderr", d); });
    child.on("error", (e) => this.log(`[acp] process error: ${e.message}`));
    child.on("exit", (code) => {
      this.log(`[acp] exited with code ${code}`);
      for (const p of this.pending.values()) p.reject(new AcpError(`agy exited (code ${code})`));
      this.pending.clear();
      this.child = undefined;
      this.initResult = undefined;
      this.starting = undefined;
      this.emit("exit", code);
    });

    this.initResult = await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "levity", title: "Levity", version: clientVersion },
    }, 60_000);
    return this.initResult;
  }

  request<T = any>(method: string, params: unknown, timeoutMs?: number): Promise<T> {
    if (!this.child) return Promise.reject(new AcpError("agy is not running"));
    const id = this.nextId++;
    this.write({ jsonrpc: "2.0", id, method, params });
    return new Promise<T>((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      if (timeoutMs) {
        timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new AcpError(`${method} timed out after ${timeoutMs} ms`));
        }, timeoutMs);
      }
      this.pending.set(id, {
        resolve: (v) => { if (timer) clearTimeout(timer); resolve(v as T); },
        reject: (e) => { if (timer) clearTimeout(timer); reject(e); },
      });
    });
  }

  notify(method: string, params: unknown): void {
    if (this.child) this.write({ jsonrpc: "2.0", method, params });
  }

  dispose(): void {
    try { this.child?.kill(); } catch { /* ignore */ }
    this.child = undefined;
  }

  private write(msg: unknown): void {
    this.child?.stdin.write(JSON.stringify(msg) + "\n");
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let i: number;
    while ((i = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, i).trim();
      this.buffer = this.buffer.slice(i + 1);
      if (!line) continue;
      let msg: any;
      try { msg = JSON.parse(line); } catch { this.log(`[acp] non-JSON line: ${line.slice(0, 200)}`); continue; }
      this.dispatch(msg);
    }
  }

  private dispatch(msg: any): void {
    if (msg.id !== undefined && msg.method) {
      // Anfrage des Agenten an uns
      this.onClientRequest(msg.method, msg.params).then(
        (result) => this.write({ jsonrpc: "2.0", id: msg.id, result: result ?? null }),
        (err: any) => this.write({
          jsonrpc: "2.0", id: msg.id,
          error: { code: err?.code ?? -32603, message: String(err?.message ?? err) },
        }),
      );
    } else if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new AcpError(msg.error.message ?? "ACP error", msg.error.code, msg.error.data));
      else p.resolve(msg.result);
    } else if (msg.method) {
      this.emit("notification", msg.method, msg.params);
    }
  }
}

// Schwarm-Wächter: erkennt Unteragenten, die sich im Kreis drehen, hängen oder auffällig viele Tokens verbrauchen.
// Ohne vscode-Abhängigkeit (testbar).
import type { AgentNode, AgentStep, WatchAlert } from "../shared/protocol";

export const LOOP_WINDOW = 8; // die letzten n Werkzeugaufrufe
export const LOOP_REPEATS = 4; // so oft derselbe Aufruf → Schleife
export const STALL_MS = 10 * 60_000;
export const BURN_WINDOW_MS = 5 * 60_000;
export const BURN_TOKENS = 1_500_000;

/** Derselbe Werkzeugaufruf (Name + Argumente) mehrfach unter den letzten Aufrufen? */
export function detectLoop(steps: AgentStep[]): string | undefined {
  const calls = steps.filter((s) => s.kind === "tool").slice(-LOOP_WINDOW);
  const count = new Map<string, number>();
  for (const c of calls) {
    const key = `${c.tool}:${JSON.stringify(c.args ?? {})}`;
    const n = (count.get(key) ?? 0) + 1;
    count.set(key, n);
    if (n >= LOOP_REPEATS) return c.tool;
  }
  return undefined;
}

/** Läuft laut agy noch, aber seit langem kein neuer Schritt (z. B. hängender Befehl). */
export function isStalled(n: AgentNode, now: number): boolean {
  return n.state === "running" && !!n.lastActivityAt && now - Date.parse(n.lastActivityAt) > STALL_MS;
}

export class Watchdog {
  private fired = new Set<string>();
  private samples = new Map<string, { at: number; tokens: number }[]>();

  /** Neue Warnungen (jede Art je Agent nur einmal). Der Hauptagent wird nicht überwacht. */
  check(nodes: AgentNode[], now = Date.now()): WatchAlert[] {
    const out: WatchAlert[] = [];
    for (const n of nodes) {
      if (!n.parentId || n.replacedBy || n.state === "done" || n.state === "killed" || n.state === "failed") continue;
      const tokens = n.tokens.input + n.tokens.output;
      const hist = (this.samples.get(n.id) ?? []).filter((s) => now - s.at <= BURN_WINDOW_MS);
      hist.push({ at: now, tokens });
      this.samples.set(n.id, hist);
      const fire = (kind: WatchAlert["kind"], detail: string) => {
        const key = `${n.id}:${kind}`;
        if (this.fired.has(key)) return;
        this.fired.add(key);
        out.push({ agentId: n.id, role: n.role, model: n.model, kind, detail });
      };
      const loop = n.state === "running" || n.state === "idle" ? detectLoop(n.steps) : undefined;
      if (loop) fire("loop", loop);
      if (isStalled(n, now)) fire("stalled", n.lastActivityAt!);
      const burned = tokens - hist[0].tokens;
      if (burned >= BURN_TOKENS) fire("burn", String(burned));
    }
    return out;
  }

  /** Nach einem Neustart oder für eine neue Antwort: Warnungen wieder zulassen. */
  reset(agentId?: string): void {
    if (!agentId) { this.fired.clear(); this.samples.clear(); return; }
    for (const k of [...this.fired]) if (k.startsWith(`${agentId}:`)) this.fired.delete(k);
    this.samples.delete(agentId);
  }
}

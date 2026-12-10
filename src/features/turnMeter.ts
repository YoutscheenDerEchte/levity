// Misst je Antwort den Kontingent-Verbrauch (vorher/nachher) und die Tokens je Agent; prüft ein optionales Budget.
import type { AgentNode, TurnReceipt, UsageGroup } from "../shared/protocol";
import { agentShares, maxUsed, quotaDelta, tokenSnapshot, type TokenSnapshot } from "../shared/receipt";

const BUDGET_POLL_MS = 60_000;

interface Run { started: number; before: Promise<UsageGroup[] | undefined>; tokens: TokenSnapshot; timer?: NodeJS.Timeout; budgetHit: boolean }

export interface TurnMeterDeps {
  freshUsage: () => Promise<UsageGroup[] | undefined>;
  nodes: (sessionId: string) => AgentNode[];
  /** Budget je Antwort in Prozent eines Wochenkontingents (0 = aus). */
  budget: () => number;
  onBudget: (key: object, usedPercent: number, budget: number) => void;
}

export class TurnMeter {
  private runs = new Map<object, Run>();

  constructor(private readonly deps: TurnMeterDeps) {}

  start(key: object, sessionId: string): void {
    this.stop(key);
    const run: Run = { started: Date.now(), before: this.deps.freshUsage().catch(() => undefined), tokens: tokenSnapshot(this.deps.nodes(sessionId)), budgetHit: false };
    if (this.deps.budget() > 0) run.timer = setInterval(() => void this.checkBudget(key, run), BUDGET_POLL_MS);
    this.runs.set(key, run);
  }

  private async checkBudget(key: object, run: Run): Promise<void> {
    const budget = this.deps.budget();
    if (run.budgetHit || budget <= 0) return;
    const [before, now] = [await run.before, await this.deps.freshUsage().catch(() => undefined)];
    const used = maxUsed(quotaDelta(before, now), "weekly") * 100;
    if (used >= budget && !run.budgetHit && this.runs.get(key) === run) {
      run.budgetHit = true;
      this.deps.onBudget(key, used, budget);
    }
  }

  /** Antwort fertig: Beleg berechnen (undefined, wenn es nichts Erwähnenswertes gibt). */
  async finish(key: object, sessionId: string): Promise<TurnReceipt | undefined> {
    const run = this.runs.get(key);
    this.stop(key);
    if (!run) return undefined;
    const before = await run.before;
    const after = await this.deps.freshUsage().catch(() => undefined);
    const buckets = quotaDelta(before, after);
    const { agents, totalTokens } = agentShares(run.tokens, this.deps.nodes(sessionId));
    // Ohne messbaren Verbrauch und ohne Unteragenten zeigt die Token-Zeile schon alles
    if (!buckets.length && !agents.some((a) => !a.main)) return undefined;
    return { buckets, agents, totalTokens, ms: Date.now() - run.started };
  }

  stop(key: object): void {
    const run = this.runs.get(key);
    if (run?.timer) clearInterval(run.timer);
    this.runs.delete(key);
  }

  dispose(): void {
    for (const k of [...this.runs.keys()]) this.stop(k);
  }
}

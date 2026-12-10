// Beobachtet den Agenten-Baum einer Sitzung und meldet Änderungen (Polling, gedrosselt).
import type { AgentNode, AgentSupport, SwarmState } from "../shared/protocol";
import { agentSupport, checkLayout } from "./brainCompat";
import { BrainReader } from "./brain";
import { readSwarm, swarmKey } from "./swarm";
import type { AgentDefinitions } from "./definitions";

const FAST_MS = 1000;
const SLOW_MS = 5000;

export class AgentWatcher {
  private timer?: NodeJS.Timeout;
  private last = "";
  private nodes: AgentNode[] = [];
  private swarm: SwarmState | null = null;
  private lastSwarm = "";
  private readErrors = 0;
  private support?: AgentSupport;
  private disposed = false;

  constructor(
    private readonly sessionId: string,
    private readonly reader: BrainReader,
    private readonly defs: AgentDefinitions,
    private readonly status: () => { busy: boolean; title: string },
    private readonly onChange: (nodes: AgentNode[]) => void,
    private readonly log: (s: string) => void,
    private readonly decorate: (nodes: AgentNode[]) => void = () => {},
    private readonly onSwarm: (swarm: SwarmState | null) => void = () => {},
    private readonly agyVersion: () => string | undefined = () => undefined,
    private readonly onSupport: (support: AgentSupport) => void = () => {},
  ) {
    this.tick();
  }

  get current(): AgentNode[] { return this.nodes; }
  get runningSubagents(): number { return this.nodes.filter((n) => n.parentId && n.state === "running").length; }
  get currentSwarm(): SwarmState | null { return this.swarm; }
  get currentSupport(): AgentSupport | undefined { return this.support; }

  private setSupport(s: AgentSupport): void {
    if (this.support && this.support.status === s.status && this.support.reason === s.reason && this.support.agyVersion === s.agyVersion) return;
    this.support = s;
    if (s.status === "unavailable") this.log(`[agents] brain folder not usable with agy ${s.agyVersion ?? "?"}: ${s.reason ?? ""}`);
    this.onSupport(s);
  }

  /** Sofort neu lesen (z. B. nach einem invoke_subagent-Aufruf). */
  poke(): void {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.tick();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private tick(): void {
    if (this.disposed) return;
    const { busy, title } = this.status();
    // Undokumentierte Struktur: erst prüfen, sonst Ansichten ausblenden statt Fehler zu werfen.
    let layout: { layout: string; reason?: string };
    try { layout = checkLayout(this.reader.root, this.sessionId); } catch (e) { layout = { layout: "unknown", reason: String(e) }; }
    this.setSupport(agentSupport(this.agyVersion(), layout, this.readErrors));
    if (this.support?.status === "unavailable") {
      if (this.nodes.length) { this.nodes = []; this.last = ""; this.onChange([]); }
      if (this.swarm) { this.swarm = null; this.lastSwarm = ""; this.onSwarm(null); }
      this.timer = setTimeout(() => this.tick(), SLOW_MS);
      return;
    }
    try {
      const nodes = this.reader.readTree(this.sessionId, { rootBusy: busy, rootTitle: title });
      for (const n of nodes) n.definition = this.defs.definitionFor(n.typeName);
      this.decorate(nodes);
      const key = JSON.stringify(nodes.map((n) => [n.id, n.state, n.stepCount, n.messages.length, n.tokens.output, n.role, n.model, n.replacedBy?.id]));
      this.nodes = nodes;
      if (key !== this.last) {
        this.last = key;
        this.onChange(nodes);
      }
      this.readErrors = 0;
    } catch (e) {
      this.readErrors++;
      this.log(`[agents] ${String(e)}`);
    }
    try {
      const swarm = readSwarm(this.reader.root, this.sessionId);
      const key = swarmKey(swarm);
      this.swarm = swarm;
      if (key !== this.lastSwarm) {
        this.lastSwarm = key;
        this.onSwarm(swarm);
      }
    } catch (e) {
      this.readErrors++;
      this.log(`[swarm] ${String(e)}`);
    }
    const active = busy || this.nodes.some((n) => n.parentId && n.state === "running") || !!this.swarm?.members.some((m) => m.activity === "working");
    this.timer = setTimeout(() => this.tick(), active ? FAST_MS : SLOW_MS);
  }
}

// Team-Vorlagen: Mitglieder-IDs, Verbindungen („baut auf“) als Stufen und die Zuordnung laufender
// Unteragenten zu Mitgliedern (Live-Ansicht im Studio). Ohne Node-Abhängigkeiten – auch in Webviews nutzbar.
import type { AgentNode, TeamMember } from "./protocol";

/** Stabile ID eines Mitglieds (ältere Vorlagen haben noch keine). */
export const memberId = (m: TeamMember, i: number): string => m.id ?? `m${i + 1}`;

/** Allen Mitgliedern eine ID geben; Verweise auf unbekannte oder eigene IDs entfernen. */
export function withIds(members: TeamMember[]): TeamMember[] {
  const ids = members.map(memberId);
  return members.map((m, i) => {
    const after = (m.after ?? []).filter((a, k, all) => a !== ids[i] && ids.includes(a) && all.indexOf(a) === k);
    const out: TeamMember = { ...m, id: ids[i] };
    if (after.length) out.after = after; else delete out.after;
    return out;
  });
}

/** Neue, noch nicht vergebene Mitglieds-ID. */
export function newMemberId(members: TeamMember[]): string {
  const ids = new Set(members.map(memberId));
  let n = members.length + 1;
  while (ids.has(`m${n}`)) n++;
  return `m${n}`;
}

/** Würde die Verbindung from → to (to baut auf from auf) einen Kreis erzeugen? */
export function wouldCycle(members: TeamMember[], from: string, to: string): boolean {
  if (from === to) return true;
  const list = withIds(members);
  const after = new Map(list.map((m) => [m.id!, m.after ?? []]));
  // Kreis, wenn from (direkt oder indirekt) schon auf to aufbaut
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...(after.get(cur) ?? []));
  }
  return false;
}

/**
 * Stufe je Mitglied (0 = startet sofort): eins nach der spätesten Stufe, auf der es aufbaut.
 * Verbindungen, die einen Kreis schließen würden, werden ignoriert.
 */
export function teamStages(members: TeamMember[]): number[] {
  const list = withIds(members);
  const index = new Map(list.map((m, i) => [m.id!, i]));
  const stage: (number | undefined)[] = list.map(() => undefined);
  const visiting = new Set<number>();
  const visit = (i: number): number => {
    if (stage[i] !== undefined) return stage[i]!;
    if (visiting.has(i)) return -1; // Kreis: diese Kante zählt nicht
    visiting.add(i);
    let s = 0;
    for (const a of list[i].after ?? []) {
      const j = index.get(a);
      if (j === undefined) continue;
      const up = visit(j);
      if (up >= 0) s = Math.max(s, up + 1);
    }
    visiting.delete(i);
    stage[i] = s;
    return s;
  };
  list.forEach((_, i) => visit(i));
  return stage.map((s) => s ?? 0);
}

// ---------- Bearbeiten (Formular und Leinwand nutzen dieselben Schritte) ----------

const idsOf = (members: TeamMember[]) => members.map(memberId);
const mapMember = (members: TeamMember[], id: string, fn: (m: TeamMember) => TeamMember) =>
  withIds(members.map((m, i) => (memberId(m, i) === id ? fn(m) : m)));

/** Neues Mitglied anhängen; `after` = Mitglieder, auf deren Ergebnis es wartet. */
export function addMember(members: TeamMember[], agent: string, after: string[] = []): { members: TeamMember[]; id: string } {
  const id = newMemberId(members);
  const known = after.filter((a) => idsOf(members).includes(a));
  return { members: withIds([...members, { id, agent, model: "inherit", brief: "", ...(known.length ? { after: known } : {}) }]), id };
}

/** Neues Mitglied, das gleichzeitig mit `id` startet (gleiche Vorgänger) – eine Verzweigung. */
export function addParallel(members: TeamMember[], id: string, agent = "self"): { members: TeamMember[]; id: string } {
  const src = withIds(members).find((m) => m.id === id);
  const res = addMember(members, agent, src?.after ?? []);
  // direkt hinter das Vorbild einsortieren
  const list = [...res.members];
  const added = list.pop()!;
  list.splice(list.findIndex((m) => m.id === id) + 1, 0, added);
  return { members: list, id: res.id };
}

/** Verbindung from → to anlegen (to wartet auf from). Liefert null bei Kreis oder Unsinn. */
export function connect(members: TeamMember[], from: string, to: string): TeamMember[] | null {
  const ids = idsOf(members);
  if (from === to || !ids.includes(from) || !ids.includes(to) || wouldCycle(members, from, to)) return null;
  return mapMember(members, to, (m) => (m.after?.includes(from) ? m : { ...m, after: [...(m.after ?? []), from] }));
}

export function disconnect(members: TeamMember[], from: string, to: string): TeamMember[] {
  return mapMember(members, to, (m) => ({ ...m, after: (m.after ?? []).filter((a) => a !== from) }));
}

/**
 * Ende einer Verbindung umhängen: from → oldTo wird from → newTo; newTo null = Verbindung kappen.
 * Liefert null, wenn die neue Verbindung einen Kreis bilden würde.
 */
export function rewire(members: TeamMember[], from: string, oldTo: string, newTo: string | null): TeamMember[] | null {
  if (newTo === oldTo) return withIds(members);
  const cut = disconnect(members, from, oldTo);
  return newTo ? connect(cut, from, newTo) : cut;
}

/** Neues Mitglied in die Verbindung from → to einfügen: from → neu → to. */
export function insertBetween(members: TeamMember[], from: string, to: string, agent: string): { members: TeamMember[]; id: string } {
  const res = addMember(members, agent, [from]);
  return { id: res.id, members: mapMember(res.members, to, (m) => ({ ...m, after: (m.after ?? []).map((a) => (a === from ? res.id : a)) })) };
}

/** Mitglied sofort starten lassen (keine Vorgänger mehr). */
export const startNow = (members: TeamMember[], id: string): TeamMember[] => mapMember(members, id, (m) => ({ ...m, after: [] }));

/** Mitglied entfernen; wer auf es gewartet hat, wartet stattdessen auf dessen Vorgänger. */
export function removeMember(members: TeamMember[], id: string): TeamMember[] {
  const list = withIds(members);
  const gone = list.find((m) => m.id === id);
  if (!gone) return list;
  return withIds(list.filter((m) => m.id !== id).map((m) =>
    m.after?.includes(id) ? { ...m, after: [...new Set(m.after.flatMap((a) => (a === id ? gone.after ?? [] : [a])))] } : m));
}

/** Mitglieder nach Stufe gruppiert (Indizes in die Mitgliederliste). */
export function stageGroups(members: TeamMember[]): number[][] {
  const st = teamStages(members);
  const groups: number[][] = [];
  st.forEach((s, i) => (groups[s] ??= []).push(i));
  return groups.filter(Boolean);
}

// ---------------- Live-Ansicht ----------------

export type MemberLiveState = "waiting" | "running" | "done" | "failed";
export interface MemberLive { state: MemberLiveState; nodeId?: string; activity?: string; tokens: number; steps: number; model?: string }

function activityOf(n: AgentNode): string | undefined {
  const s = n.steps[n.steps.length - 1];
  if (!s) return undefined;
  if (s.kind === "tool" && s.tool) {
    const arg = s.args && Object.values(s.args).find((v) => typeof v === "string") as string | undefined;
    return arg ? `${s.tool} ${arg.replace(/\s+/g, " ").slice(0, 60)}` : s.tool;
  }
  return s.text?.replace(/\s+/g, " ").slice(0, 90);
}

function liveState(n: AgentNode): MemberLiveState {
  if (n.state === "failed" || n.state === "killed") return "failed";
  if (n.state === "done" || n.state === "idle") return "done";
  return "running";
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Ordnet die direkten Unteragenten des Hauptagenten den Mitgliedern zu: zuerst über den Auftrag
 * (agy übernimmt den Brief meist wörtlich), dann über den Agententyp in Startreihenfolge.
 */
export function matchTeamRun(members: TeamMember[], nodes: AgentNode[], rootId: string): MemberLive[] {
  const kids = nodes.filter((n) => n.parentId === rootId && !n.replacedBy)
    .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""));
  const used = new Set<string>();
  const pick: (AgentNode | undefined)[] = members.map(() => undefined);
  members.forEach((m, i) => {
    const brief = norm(m.brief).slice(0, 48);
    if (brief.length < 12) return;
    const n = kids.find((k) => !used.has(k.id) && k.prompt && norm(k.prompt).includes(brief));
    if (n) { pick[i] = n; used.add(n.id); }
  });
  const order = teamStages(members).map((s, i) => [s, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
  for (const i of order) {
    if (pick[i]) continue;
    const n = kids.find((k) => !used.has(k.id) && norm(k.typeName) === norm(members[i].agent));
    if (n) { pick[i] = n; used.add(n.id); }
  }
  return pick.map((n) => n
    ? { state: liveState(n), nodeId: n.id, activity: activityOf(n), tokens: n.tokens.input + n.tokens.output, steps: n.stepCount, model: n.model }
    : { state: "waiting", tokens: 0, steps: 0 });
}

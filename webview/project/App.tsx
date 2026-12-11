// Projektseite: alles, was agy zu einem Ordner liest – Regeln, Agenten & Teams, Skills, MCP/Plugins,
// das agy-Projekt – und alle Sitzungen des Ordners samt Gehirn (Protokolle, Ausgaben, Notizen).
import { useEffect, useRef, useState } from "react";
import type { BrainInfo, HostToProject, ProjectData, ProjectFileInfo, ProjectSessionInfo, ProjectToHost } from "../../src/shared/protocol";
import { onHostMessage, post } from "../shared/vscode";
import { relativeTime, setLocale, t } from "../shared/i18n";
import { Icon } from "../shared/Icon";
import { TeamRunDialog, type RunnableTeam } from "../shared/TeamRun";

const send = (m: ProjectToHost) => post(m);
const STEP_LIMIT = 8;

export function App() {
  const [data, setData] = useState<ProjectData | null>(null);
  const [brains, setBrains] = useState<Record<string, BrainInfo>>({});
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [, setLang] = useState("en");
  const [runTeam, setRunTeam] = useState<RunnableTeam | null>(null);

  useEffect(() => {
    const off = onHostMessage<HostToProject>((m) => {
      if (m.type === "init") { setLocale(m.locale); setLang(m.locale); }
      if (m.type === "brain") setBrains((b) => ({ ...b, [m.sessionId]: m.brain }));
      if (m.type === "project") {
        setData(m.data);
        // Gehirne offener Sitzungen neu laden (es kommen laufend Schritte dazu)
        setOpen((o) => {
          const next = new Set(o);
          if (m.data.focus) next.add(m.data.focus);
          for (const id of next) send({ type: "loadBrain", sessionId: id });
          return next;
        });
      }
    });
    send({ type: "ready" });
    return off;
  }, []);

  const toggle = (id: string) => setOpen((o) => {
    const next = new Set(o);
    if (next.has(id)) next.delete(id);
    else { next.add(id); send({ type: "loadBrain", sessionId: id }); }
    return next;
  });

  if (!data) return <div className="pj-loading lv-muted">{t("Loading…")}</div>;

  return (
    <div className="pj">
      <header className="pj-head">
        <div className="pj-title">
          <Icon name="folder" size={18} />
          <div className="pj-title-text">
            <h1>{data.name}</h1>
            <span className="lv-mono lv-muted pj-path" title={data.folder}>{data.folder}</span>
          </div>
        </div>
        <div className="pj-head-actions">
          {!data.isWorkspace && (
            <button className="lv-btn secondary" onClick={() => send({ type: "openFolder" })} title={t("Opens the folder in a new VS Code window")}>
              <Icon name="link" /> {t("Open folder in VS Code")}
            </button>
          )}
          <button className="lv-btn" onClick={() => send({ type: "refresh" })} title={t("Refresh")} aria-label={t("Refresh")}><Icon name="refresh" /></button>
        </div>
      </header>

      <div className="pj-grid">
        <main className="pj-main">
          <Sessions data={data} brains={brains} open={open} toggle={toggle} />
        </main>
        <aside className="pj-side">
          <Rules data={data} />
          <Studio data={data} onRun={setRunTeam} />
          <Skills data={data} />
          <Tools data={data} />
          <AgyProject data={data} />
        </aside>
      </div>
      {runTeam && <TeamRunDialog team={runTeam} onClose={() => setRunTeam(null)}
        onRun={(task) => send({ type: "runTeam", teamId: runTeam.id, task })}
        onEdit={() => send({ type: "openStudio", focus: { tab: "teams", teamId: runTeam.id } })} />}
    </div>
  );
}

// ---------- Bausteine ----------

function Card({ icon, title, count, action, children }: { icon: string; title: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pj-card">
      <div className="pj-card-head">
        <Icon name={icon} />
        <h2>{title}</h2>
        {count !== undefined && count > 0 && <span className="pj-count">{count}</span>}
        <span className="pj-spacer" />
        {action}
      </div>
      <div className="pj-card-body">{children}</div>
    </section>
  );
}

function FileRow({ f, icon = "file", label }: { f: ProjectFileInfo; icon?: string; label?: string }) {
  return (
    <button className="pj-row" onClick={() => send({ type: "openFile", path: f.path })} title={f.path}>
      <Icon name={icon} />
      <span className="pj-row-name">{label ?? f.label}</span>
      {f.scope === "global" && <span className="pj-tag">{t("global")}</span>}
      {f.detail && <span className="pj-row-detail">{f.detail}</span>}
    </button>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <div className="pj-empty">{children}</div>;

// ---------- Karten ----------

function Rules({ data }: { data: ProjectData }) {
  const hasProjectRules = data.rules.some((r) => r.scope === "project");
  return (
    <Card icon="book" title={t("Rules")} count={data.rules.length}
      action={!hasProjectRules && <button className="lv-btn pj-mini" onClick={() => send({ type: "createRules" })}><Icon name="plus" size={12} /> AGENTS.md</button>}>
      {data.rules.length ? data.rules.map((r) => <FileRow key={r.path} f={r} icon="book" />)
        : <Empty>{t("No rules yet. AGENTS.md tells agy how this project works.")}</Empty>}
    </Card>
  );
}

function Studio({ data, onRun }: { data: ProjectData; onRun: (team: RunnableTeam) => void }) {
  return (
    <Card icon="agents" title={t("Agents & teams")} count={data.agents.length + data.teams.length}
      action={<button className="lv-btn pj-mini" onClick={() => send({ type: "openStudio" })}><Icon name="users" size={12} /> {t("Agent Studio")}</button>}>
      {data.teams.map((tm) => (
        <div key={tm.id} className="pj-row pj-row-static">
          <Icon name="users" />
          <span className="pj-row-name">{tm.name}</span>
          <span className="pj-row-detail">{tm.members.join(", ")}</span>
          <span className="pj-row-actions">
            <button className="lv-btn pj-icon" title={t("Run team")} aria-label={`${t("Run team")}: ${tm.name}`} onClick={() => onRun(tm)}><Icon name="play" size={12} /></button>
            <button className="lv-btn pj-icon" title={t("Edit")} aria-label={`${t("Edit")}: ${tm.name}`} onClick={() => send({ type: "openStudio", focus: { tab: "teams", teamId: tm.id } })}><Icon name="edit" size={12} /></button>
          </span>
        </div>
      ))}
      {data.agents.map((a) => (
        <button key={a.path} className="pj-row" onClick={() => send({ type: "openStudio", focus: { tab: "agents", path: a.path } })} title={a.description || a.path}>
          <Icon name="bot" />
          <span className="pj-row-name">{a.name}</span>
          {a.scope === "global" && <span className="pj-tag">{t("global")}</span>}
          <span className="pj-row-detail">{a.model}</span>
        </button>
      ))}
      {!data.agents.length && (
        <button className="pj-row pj-row-add" onClick={() => send({ type: "openStudio", focus: { tab: "agents", create: true } })}>
          <Icon name="plus" /> <span className="pj-row-name">{t("Create your first agent")}</span>
        </button>
      )}
    </Card>
  );
}

function Skills({ data }: { data: ProjectData }) {
  const n = data.skills.length + data.workflows.length;
  return (
    <Card icon="feather" title={t("Skills & workflows")} count={n}>
      {data.skills.map((s) => <FileRow key={s.path} f={s} icon="feather" />)}
      {data.workflows.map((w) => <FileRow key={w.path} f={w} icon="list" />)}
      {!n && <Empty>{t("No skills or workflows in .agents/ yet.")}</Empty>}
    </Card>
  );
}

function Tools({ data }: { data: ProjectData }) {
  const tl = data.tools;
  const n = (tl?.mcp.length ?? 0) + (tl?.plugins.length ?? 0) + (tl?.schedules.length ?? 0);
  return (
    <Card icon="plug" title={t("MCP & plugins")} count={n}
      action={<button className="lv-btn pj-mini" onClick={() => send({ type: "openCatalog" })}><Icon name="star" size={12} /> {t("Discover")}</button>}>
      {tl?.mcp.map((m) => (
        <div key={`m-${m.name}`} className={`pj-row pj-row-static ${m.disabled ? "off" : ""}`}>
          <Icon name="plug" /><span className="pj-row-name">{m.name}</span>
          <span className="pj-row-detail">{m.disabled ? t("disabled") : m.type}</span>
        </div>
      ))}
      {tl?.plugins.map((p) => (
        <div key={`p-${p.name}`} className={`pj-row pj-row-static ${p.enabled ? "" : "off"}`}>
          <Icon name="bolt" /><span className="pj-row-name">{p.name}</span>
          <span className="pj-row-detail">{p.enabled ? (p.version ? `v${p.version}` : t("plugin")) : t("disabled")}</span>
        </div>
      ))}
      {tl?.schedules.map((s) => (
        <button key={`s-${s.id}`} className="pj-row" onClick={() => send({ type: "openFile", path: s.path })} title={s.prompt}>
          <Icon name="clock" /><span className="pj-row-name">{s.name}</span>
          <span className="pj-row-detail lv-mono">{s.cron}</span>
        </button>
      ))}
      {data.config.map((c) => <FileRow key={c.path} f={c} icon="gear" />)}
      {!n && !data.config.length && <Empty>{t("No MCP servers or plugins yet.")}</Empty>}
    </Card>
  );
}

function AgyProject({ data }: { data: ProjectData }) {
  const p = data.agyProject;
  if (!p) return null;
  return (
    <Card icon="target" title={t("agy project")}
      action={<button className="lv-btn pj-mini" onClick={() => send({ type: "openFile", path: p.file })}><Icon name="file" size={12} /> {t("Open file")}</button>}>
      <div className="pj-kv"><span className="lv-muted">{t("Name")}</span><span>{p.name}</span></div>
      {p.grants.length ? (
        <>
          <div className="pj-sub">{t("Permissions granted")}</div>
          {p.grants.map((g) => <div key={g.key} className="pj-kv"><span className="lv-mono">{g.key}</span><span className="lv-muted">{g.value}</span></div>)}
        </>
      ) : <Empty>{t("No permissions granted yet.")}</Empty>}
    </Card>
  );
}

// ---------- Sitzungen ----------

function Sessions({ data, brains, open, toggle }: { data: ProjectData; brains: Record<string, BrainInfo>; open: Set<string>; toggle: (id: string) => void }) {
  return (
    <Card icon="message" title={t("Sessions")} count={data.sessions.length}>
      {data.sessions.length
        ? data.sessions.map((s) => <SessionItem key={s.sessionId} s={s} brain={brains[s.sessionId]} isOpen={open.has(s.sessionId)} focused={data.focus === s.sessionId} toggle={toggle} />)
        : <Empty>{t("No sessions in this folder yet.")}</Empty>}
    </Card>
  );
}

function SessionItem({ s, brain, isOpen, focused, toggle }: { s: ProjectSessionInfo; brain?: BrainInfo; isOpen: boolean; focused: boolean; toggle: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [focused]);
  return (
    <div ref={ref} className={`pj-session ${isOpen ? "open" : ""} ${focused ? "focused" : ""}`}>
      <div className="pj-session-head">
        <button className="pj-session-toggle" onClick={() => toggle(s.sessionId)} aria-expanded={isOpen}>
          <Icon name={isOpen ? "chev-down" : "chev-right"} size={12} />
          <span className={`lv-dot ${s.busy ? "run" : s.open ? "ok" : ""}`} />
          <span className="pj-session-title">{s.title}</span>
          <span className="lv-muted pj-session-time">{relativeTime(s.updatedAt)}</span>
        </button>
        <span className="pj-row-actions">
          <button className="lv-btn pj-icon" title={t("Open chat")} aria-label={`${t("Open chat")}: ${s.title}`} onClick={() => send({ type: "openSession", sessionId: s.sessionId, title: s.title })}><Icon name="message" size={13} /></button>
          <button className="lv-btn pj-icon" title={t("Replay")} aria-label={`${t("Replay")}: ${s.title}`} onClick={() => send({ type: "replay", sessionId: s.sessionId, title: s.title })}><Icon name="history" size={13} /></button>
        </span>
      </div>
      {isOpen && <BrainView s={s} brain={brain} />}
    </div>
  );
}

function BrainView({ s, brain }: { s: ProjectSessionInfo; brain?: BrainInfo }) {
  const [allSteps, setAllSteps] = useState(false);
  if (!brain) return <div className="pj-brain lv-muted">{t("Loading…")}</div>;
  if (!brain.exists) return <div className="pj-brain"><Empty>{t("agy has not saved files for this session yet")}</Empty></div>;
  const subs = brain.agents.filter((a) => a.parentId);
  const depth = (id: string): number => { let d = 0, cur = brain.agents.find((a) => a.id === id); while (cur?.parentId) { d++; cur = brain.agents.find((a) => a.id === cur!.parentId); } return d; };
  const steps = allSteps ? brain.steps : brain.steps.slice(-STEP_LIMIT);
  return (
    <div className="pj-brain">
      <div className="pj-brain-group">
        <div className="pj-sub">{t("Readable logs")}</div>
        <button className="pj-row" onClick={() => send({ type: "openLog", sessionId: s.sessionId, agentId: s.sessionId, title: s.title, name: s.title })}>
          <Icon name="message" /><span className="pj-row-name">{t("Conversation")}</span>
          <span className="pj-row-detail">{brain.messages ? `${brain.messages} ${t(brain.messages === 1 ? "message" : "messages")}` : ""}</span>
        </button>
        {subs.map((a) => (
          <button key={a.id} className="pj-row" style={{ paddingLeft: 8 + 14 * (depth(a.id) - 1) }}
            onClick={() => send({ type: "openLog", sessionId: s.sessionId, agentId: a.id, title: s.title, name: a.role })}>
            <Icon name="bot" /><span className="pj-row-name">{a.role}</span>
            <span className="pj-row-detail">{[a.typeName, a.model, `${a.steps} ${t("steps")}`].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
      </div>
      {brain.steps.length > 0 && (
        <div className="pj-brain-group">
          <div className="pj-sub">{t("Step outputs")} <span className="pj-count">{brain.steps.length}</span></div>
          {steps.map((f) => <FileRow key={f.path} f={f} icon="terminal" label={f.label.replace(/^Step\b/, t("Step"))} />)}
          {brain.steps.length > STEP_LIMIT && (
            <button className="pj-more" onClick={() => setAllSteps(!allSteps)}>
              {allSteps ? t("Show fewer") : t("Show all ({0})").replace("{0}", String(brain.steps.length))}
            </button>
          )}
        </div>
      )}
      {brain.scratch.length > 0 && (
        <div className="pj-brain-group">
          <div className="pj-sub">{t("Scratch files")}</div>
          {brain.scratch.map((f) => <FileRow key={f.path} f={f} />)}
        </div>
      )}
      {brain.uploads.length > 0 && (
        <div className="pj-brain-group">
          <div className="pj-sub">{t("Uploads")}</div>
          {brain.uploads.map((f) => <FileRow key={f.path} f={f} icon="download" />)}
        </div>
      )}
      <button className="pj-more" onClick={() => send({ type: "revealBrain", sessionId: s.sessionId })}><Icon name="brain" size={12} /> {t("Reveal brain folder")}</button>
    </div>
  );
}

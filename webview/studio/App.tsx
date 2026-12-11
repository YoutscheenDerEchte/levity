// Agent Studio: eigene Subagents per Formular statt Markdown, dazu Team-Vorlagen zum Starten mit einem Klick.
import { useEffect, useState } from "react";
import type { HostToStudio, StudioAgent, StudioFocus, StudioToHost, SubagentModel, TeamMember, TeamPreset } from "../../src/shared/protocol";
import { onHostMessage, post } from "../shared/vscode";
import { setLocale, t } from "../shared/i18n";
import { Icon } from "../shared/Icon";

const send = (m: StudioToHost) => post(m);
const KNOWN_TOOLS = ["read_file", "edit_file", "write_file", "run_command", "send_message"];
const POLICIES: { value: StudioAgent["commandExecutionPolicy"]; label: string }[] = [
  { value: "sandbox", label: "Sandbox (default)" },
  { value: "auto", label: "Auto" },
  { value: "eager", label: "Eager" },
  { value: "off", label: "Off – never run commands" },
];
const MEMBER_MODELS: SubagentModel[] = ["inherit", "flash_lite", "flash", "pro"];

const blank = (scope: StudioAgent["scope"]): StudioAgent => ({
  name: "", description: "", model: "inherit", tools: [], subagent: true, mainAgent: true,
  commandExecutionPolicy: "sandbox", body: "# System Prompt\n\n", scope,
});

export function App() {
  const [agents, setAgents] = useState<StudioAgent[]>([]);
  const [teams, setTeams] = useState<TeamPreset[]>([]);
  const [builtins, setBuiltins] = useState<string[]>([]);
  const [hasWs, setHasWs] = useState(true);
  const [tab, setTab] = useState<"agents" | "teams">("agents");
  const [edit, setEdit] = useState<{ agent: StudioAgent; previousPath?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [, setLang] = useState("en");
  // Aus der Seitenleiste: bestimmten Agenten/Team zeigen oder gleich einen neuen anlegen
  const [focus, setFocus] = useState<(StudioFocus & { n: number }) | null>(null);

  useEffect(() => {
    const off = onHostMessage<HostToStudio>((m) => {
      if (m.type === "init") { setLocale(m.locale); setLang(m.locale); setHasWs(m.hasWorkspace); }
      if (m.type === "state") { setAgents(m.agents); setTeams(m.teams); setBuiltins(m.builtins); }
      if (m.type === "error") { setError(m.message); setSaved(false); }
      if (m.type === "focus") { setTab(m.focus.tab); setFocus({ ...m.focus, n: Date.now() }); }
      if (m.type === "saved") {
        setError(null); setSaved(true);
        setEdit((e) => (e ? { ...e, previousPath: m.path } : e));
        setTimeout(() => setSaved(false), 1800);
      }
    });
    send({ type: "ready" });
    return off;
  }, []);

  useEffect(() => {
    if (!focus || focus.tab !== "agents") return;
    if (focus.create) { setError(null); setEdit({ agent: blank(hasWs ? "workspace" : "global") }); setFocus(null); return; }
    const x = agents.find((a) => a.path === focus.path);
    if (x) { setError(null); setEdit({ agent: x, previousPath: x.path }); setFocus(null); }
  }, [focus, agents, hasWs]);

  return (
    <div className="st">
      <header className="st-head">
        <div className="st-title"><span className="st-brand">Levity</span> {t("Agent Studio")}</div>
        <div className="st-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "agents"} className={tab === "agents" ? "on" : ""} onClick={() => setTab("agents")}><Icon name="bot" size={13} /> {t("Custom agents")}</button>
          <button role="tab" aria-selected={tab === "teams"} className={tab === "teams" ? "on" : ""} onClick={() => setTab("teams")}><Icon name="users" size={13} /> {t("Team presets")}</button>
        </div>
      </header>
      {error && <div className="st-error" role="alert"><Icon name="warn" size={13} /> {error}<button className="lv-btn" onClick={() => setError(null)}><Icon name="x" size={11} /></button></div>}
      {tab === "agents"
        ? <AgentsTab agents={agents} edit={edit} setEdit={(e) => { setError(null); setEdit(e); }} hasWs={hasWs} saved={saved} />
        : <TeamsTab teams={teams} agentNames={[...builtins, ...agents.filter((a) => a.subagent).map((a) => a.name)]}
            focus={focus?.tab === "teams" ? focus : null} onFocusDone={() => setFocus(null)} />}
    </div>
  );
}

function AgentsTab({ agents, edit, setEdit, hasWs, saved }: {
  agents: StudioAgent[]; edit: { agent: StudioAgent; previousPath?: string } | null;
  setEdit: (e: { agent: StudioAgent; previousPath?: string } | null) => void; hasWs: boolean; saved: boolean;
}) {
  const a = edit?.agent;
  const set = (patch: Partial<StudioAgent>) => a && setEdit({ ...edit!, agent: { ...a, ...patch } });
  const [customTool, setCustomTool] = useState("");
  return (
    <div className="st-split">
      <aside className="st-list">
        <button className="lv-btn primary st-new" onClick={() => setEdit({ agent: blank(hasWs ? "workspace" : "global") })}><Icon name="plus" size={12} /> {t("New agent")}</button>
        {agents.length === 0 && <p className="lv-muted st-empty">{t("No custom agents yet. Create one – agy can then delegate work to it.")}</p>}
        {agents.map((x) => (
          <button key={x.path} className={`st-item ${edit?.previousPath === x.path ? "on" : ""}`} onClick={() => setEdit({ agent: x, previousPath: x.path })}>
            <span className="st-item-name">{x.name}</span>
            <span className="st-item-meta">
              <span className="lv-pill">{x.scope === "global" ? t("Global") : t("Workspace")}</span>
              {x.model !== "inherit" && <span className="lv-pill">{x.model}</span>}
            </span>
            <span className="st-item-desc">{x.description}</span>
          </button>
        ))}
      </aside>
      {!a ? (
        <div className="st-placeholder lv-muted">
          <Icon name="bot" size={28} />
          <p>{t("Custom agents are Markdown files agy reads from .agents/agents (this workspace) or ~/.gemini/config/agents (all projects). Pick one or create a new agent.")}</p>
        </div>
      ) : (
        <form className="st-form" onSubmit={(e) => { e.preventDefault(); send({ type: "saveAgent", agent: a, previousPath: edit!.previousPath }); }}>
          <div className="st-row2">
            <label>{t("Name")}<input value={a.name} placeholder="docs-writer" onChange={(e) => set({ name: e.target.value.trim() })} required pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" /></label>
            <label>{t("Saved in")}
              <select value={a.scope} onChange={(e) => set({ scope: e.target.value as StudioAgent["scope"] })}>
                <option value="workspace" disabled={!hasWs}>{t("This workspace")} (.agents/agents)</option>
                <option value="global">{t("All projects")} (~/.gemini/config/agents)</option>
              </select>
            </label>
          </div>
          <label><span>{t("Description")} <span className="lv-muted">– {t("agy reads it to decide when to delegate")}</span></span>
            <textarea rows={2} value={a.description} onChange={(e) => set({ description: e.target.value })} required />
          </label>
          <div className="st-field">
            <span>{t("Model")}</span>
            <div className="st-seg" role="radiogroup">
              {(["inherit", "flash", "pro"] as const).map((m) => (
                <button type="button" key={m} role="radio" aria-checked={a.model === m} className={a.model === m ? "on" : ""} onClick={() => set({ model: m })}>
                  {m === "inherit" ? t("Same as parent") : m === "flash" ? "Flash" : "Pro"}
                </button>
              ))}
            </div>
          </div>
          <div className="st-field">
            <span>{t("Allowed tools")} <span className="lv-muted">– {t("none selected: agy decides")}</span></span>
            <div className="st-chips">
              {[...new Set([...KNOWN_TOOLS, ...a.tools])].map((tool) => (
                <button type="button" key={tool} className={`st-chip ${a.tools.includes(tool) ? "on" : ""}`} aria-pressed={a.tools.includes(tool)}
                  onClick={() => set({ tools: a.tools.includes(tool) ? a.tools.filter((x) => x !== tool) : [...a.tools, tool] })}>
                  {a.tools.includes(tool) && <Icon name="check" size={10} />} {tool}
                </button>
              ))}
              <input className="st-chip-input" placeholder={t("other tool…")} value={customTool} onChange={(e) => setCustomTool(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && customTool.trim()) { e.preventDefault(); set({ tools: [...new Set([...a.tools, customTool.trim()])] }); setCustomTool(""); }
                }} />
            </div>
          </div>
          <div className="st-row2">
            <label>{t("Shell commands")}
              <select value={a.commandExecutionPolicy} onChange={(e) => set({ commandExecutionPolicy: e.target.value as StudioAgent["commandExecutionPolicy"] })}>
                {POLICIES.map((p) => <option key={p.value} value={p.value}>{t(p.label)}</option>)}
              </select>
            </label>
            <div className="st-checks">
              <label className="st-check"><input type="checkbox" checked={a.subagent} onChange={(e) => set({ subagent: e.target.checked })} /> {t("agy may start it as a subagent")}</label>
              <label className="st-check"><input type="checkbox" checked={a.mainAgent} onChange={(e) => set({ mainAgent: e.target.checked })} /> {t("Selectable as main agent (/agents)")}</label>
            </div>
          </div>
          <label className="st-grow"><span>{t("Instructions")} <span className="lv-muted">– {t("the agent's system prompt (Markdown)")}</span></span>
            <textarea className="lv-mono st-body" value={a.body} onChange={(e) => set({ body: e.target.value })} required />
          </label>
          <div className="st-actions">
            <button type="submit" className="lv-btn primary">{saved ? <><Icon name="check" size={12} /> {t("Saved")}</> : t("Save")}</button>
            {edit!.previousPath && <>
              <button type="button" className="lv-btn secondary" onClick={() => send({ type: "tryAgent", name: a.name })}><Icon name="send" size={12} /> {t("Try in a new chat")}</button>
              <button type="button" className="lv-btn secondary" onClick={() => send({ type: "openFile", path: edit!.previousPath! })}><Icon name="file" size={12} /> {t("Open file")}</button>
              <span className="st-spacer" />
              <button type="button" className="lv-btn st-danger" onClick={() => send({ type: "deleteAgent", path: edit!.previousPath!, name: a.name })}><Icon name="trash" size={12} /> {t("Delete")}</button>
            </>}
          </div>
        </form>
      )}
    </div>
  );
}

function TeamsTab({ teams, agentNames, focus, onFocusDone }: {
  teams: TeamPreset[]; agentNames: string[]; focus: (StudioFocus & { n: number }) | null; onFocusDone: () => void;
}) {
  const [selId, setSelId] = useState<string | null>(teams[0]?.id ?? null);
  const [draft, setDraft] = useState<TeamPreset | null>(null);
  const [task, setTask] = useState("");
  const sel = teams.find((x) => x.id === selId) ?? null;
  useEffect(() => { setDraft(sel ? structuredClone(sel) : null); }, [selId, teams]);
  const saveAll = (list: TeamPreset[]) => send({ type: "saveTeams", teams: list });
  const setMember = (i: number, patch: Partial<TeamMember>) => draft && setDraft({ ...draft, members: draft.members.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(sel);
  const names = [...new Set([...agentNames, ...(draft?.members.map((m) => m.agent) ?? [])])];
  const newTeam = () => {
    const team: TeamPreset = { id: `t${Date.now().toString(36)}`, name: t("New team"), members: [{ agent: "self", model: "inherit", brief: "" }] };
    saveAll([...teams, team]); setSelId(team.id);
  };
  useEffect(() => {
    if (!focus) return;
    if (focus.create) newTeam();
    else if (focus.teamId && teams.some((x) => x.id === focus.teamId)) setSelId(focus.teamId);
    else return;
    onFocusDone();
  }, [focus, teams]);

  return (
    <div className="st-split">
      <aside className="st-list">
        <button className="lv-btn primary st-new" onClick={newTeam}><Icon name="plus" size={12} /> {t("New team")}</button>
        {teams.map((x) => (
          <button key={x.id} className={`st-item ${x.id === selId ? "on" : ""}`} onClick={() => setSelId(x.id)}>
            <span className="st-item-name">{x.name}</span>
            <span className="st-item-desc">{x.members.map((m) => m.agent).join(" · ")}</span>
          </button>
        ))}
      </aside>
      {!draft ? <div className="st-placeholder lv-muted"><Icon name="users" size={28} /><p>{t("A team preset starts several subagents in parallel, each with its own model and brief.")}</p></div> : (
        <div className="st-form">
          <label>{t("Team name")}<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <div className="st-field">
            <span>{t("Members")}</span>
            <div className="st-members">
              {draft.members.map((m, i) => (
                <div key={i} className="st-member">
                  <select value={m.agent} onChange={(e) => setMember(i, { agent: e.target.value })} aria-label={t("Agent")}>
                    {names.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <select value={m.model} onChange={(e) => setMember(i, { model: e.target.value as SubagentModel })} aria-label={t("Model")}>
                    {MEMBER_MODELS.map((v) => <option key={v} value={v}>{v === "inherit" ? t("Same as parent") : v === "flash_lite" ? "Flash Lite" : v === "flash" ? "Flash" : "Pro"}</option>)}
                  </select>
                  <input value={m.brief} placeholder={t("What should this member do?")} onChange={(e) => setMember(i, { brief: e.target.value })} />
                  <button className="lv-btn" title={t("Remove")} onClick={() => setDraft({ ...draft, members: draft.members.filter((_, k) => k !== i) })} disabled={draft.members.length <= 1}><Icon name="trash" size={12} /></button>
                </div>
              ))}
              <button className="sb-link st-add" onClick={() => setDraft({ ...draft, members: [...draft.members, { agent: "self", model: "inherit", brief: "" }] })}><Icon name="plus" size={11} /> {t("Add member")}</button>
            </div>
          </div>
          <div className="st-actions">
            <button className="lv-btn primary" disabled={!dirty} onClick={() => saveAll(teams.map((x) => (x.id === draft.id ? draft : x)))}>{t("Save")}</button>
            <span className="st-spacer" />
            <button className="lv-btn st-danger" onClick={() => { saveAll(teams.filter((x) => x.id !== draft.id)); setSelId(null); }}><Icon name="trash" size={12} /> {t("Delete team")}</button>
          </div>
          <div className="st-run">
            <label>{t("Task for the team")}<textarea rows={3} value={task} placeholder={t("e.g. Review the changes in src/payments and suggest fixes")} onChange={(e) => setTask(e.target.value)} /></label>
            <button className="lv-btn primary" disabled={!task.trim() || dirty} title={dirty ? t("Save the team first") : undefined}
              onClick={() => { send({ type: "runTeam", teamId: draft.id, task }); setTask(""); }}>
              <Icon name="play" size={11} /> {t("Run team in a new chat")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

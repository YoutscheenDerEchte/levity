import { useEffect, useMemo, useState } from "react";
import type { HostToSidebar, SessionListItem, SetupInfo, SidebarState, SidebarToHost, ToolsState, UsageGroup } from "../../src/shared/protocol";
import { onHostMessage, post, getState, setState } from "../shared/vscode";
import { formatReset, relativeTime, setLocale, t } from "../shared/i18n";
import { Icon } from "../shared/Icon";
import logo from "../shared/logo.png?inline";

const send = (m: SidebarToHost) => post(m);

interface UiState { usageOpen: boolean; sessionsOpen: boolean; toolsOpen?: boolean; scope: "workspace" | "all"; query: string }

export function App() {
  const [state, setStateS] = useState<SidebarState | null>(null);
  const [ui, setUi] = useState<UiState>(() => getState<UiState>() ?? { usageOpen: true, sessionsOpen: true, scope: "workspace", query: "" });

  useEffect(() => {
    const off = onHostMessage<HostToSidebar>((m) => {
      if (m.type === "state") { setLocale(m.state.locale); setStateS(m.state); }
    });
    send({ type: "ready" });
    return off;
  }, []);

  useEffect(() => { setState(ui); }, [ui]);

  if (!state) return <div className="sb-loading"><span className="lv-dot run" /></div>;

  const ready = state.setup.step === "ready";
  const status = !state.agy.found ? t("agy not found") : !ready ? t("Not signed in") : `agy ${state.agy.version ?? ""}${state.tier ? ` · ${state.tier}` : ""}`;
  return (
    <div className="sb">
      <header className="sb-brand">
        <img className="sb-logo" src={logo} alt="" />
        <div className="sb-brand-text">
          <div className="sb-wordmark">Levity</div>
          <div className="sb-status" title={status}><span className={`lv-dot ${ready ? "ok" : state.agy.found ? "warn" : "err"}`} /> {status}</div>
        </div>
      </header>
      <button className="sb-cta" onClick={() => send({ type: "newSession" })} disabled={!state.agy.found}>
        <Icon name="plus" /> {t("New session")}
      </button>

      <Section title={t("Account & usage")} open={ui.usageOpen} onToggle={() => setUi({ ...ui, usageOpen: !ui.usageOpen })}
        action={<button className="lv-btn sb-icon" title={t("Refresh")} onClick={() => send({ type: "refresh" })}>
          <Icon name="refresh" spin={state.loading} />
        </button>}>
        <Account state={state} />
      </Section>

      <Section title={t("Session manager")} count={visibleSessions(state, ui).length || undefined} open={ui.sessionsOpen} onToggle={() => setUi({ ...ui, sessionsOpen: !ui.sessionsOpen })}>
        <SessionList state={state} ui={ui} setUi={setUi} />
      </Section>

      {state.agy.found && (
        <Section title={t("MCP, plugins & schedules")} count={state.tools ? (state.tools.mcp.filter((s) => !s.disabled).length + state.tools.plugins.filter((p) => p.enabled).length) || undefined : undefined} open={!!ui.toolsOpen} onToggle={() => setUi({ ...ui, toolsOpen: !ui.toolsOpen })}>
          <Tools tools={state.tools} />
        </Section>
      )}

      <div className="sb-spacer" />
      <footer className="sb-footer">
        <button className="lv-btn sb-support" onClick={() => send({ type: "sponsor" })}>
          <Icon name="heart" /> {t("Support Levity")}
        </button>
        <button className="lv-btn sb-icon" title={t("Report a problem")} onClick={() => send({ type: "reportIssue" })}><Icon name="bug" /></button>
        <button className="lv-btn sb-icon" title={t("What's new")} onClick={() => send({ type: "whatsNew" })}><Icon name="info" /></button>
        <button className="lv-btn sb-icon" title={t("Settings")} onClick={() => send({ type: "openSettings" })}><Icon name="gear" /></button>
      </footer>
    </div>
  );
}

function Toggle({ on, busy, label, onChange }: { on: boolean; busy?: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button className={`sb-toggle ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} title={on ? t("Enabled – click to disable") : t("Disabled – click to enable")}
      disabled={busy} onClick={() => onChange(!on)}><i /></button>
  );
}

function Tools({ tools }: { tools?: ToolsState }) {
  if (!tools) return <div className="lv-muted sb-tools-empty"><span className="lv-dot run" /> {t("Loading…")}</div>;
  const busy = tools.busy;
  return (
    <div className="sb-toolbox">
      <button className="lv-btn secondary sb-catalog-btn" onClick={() => send({ type: "openCatalog" })}>
        <Icon name="star" size={12} /> {t("Discover plugins & MCP servers")}
      </button>
      <div className="sb-tools-head">
        <span><Icon name="plug" size={12} /> {t("MCP servers")}</span>
        <button className="lv-btn sb-icon" title={t("Add MCP server")} onClick={() => send({ type: "mcpAdd" })}><Icon name="plus" /></button>
      </div>
      {tools.mcp.length === 0 && <div className="lv-muted sb-tools-empty">{t("No MCP servers configured.")}</div>}
      {tools.mcp.map((s) => (
        <div key={s.name} className={`sb-tool ${s.disabled ? "off" : ""}`} title={s.target}>
          <Toggle on={!s.disabled} busy={busy === s.name} label={s.name} onChange={(v) => send({ type: "mcpToggle", name: s.name, enable: v })} />
          <div className="sb-tool-main">
            <span className="sb-tool-name">{s.name} <span className="lv-pill">{s.type}</span></span>
            <span className="sb-tool-sub">{s.target}</span>
          </div>
          <button className="lv-btn sb-icon sb-tool-x" title={t("Remove")} onClick={() => send({ type: "mcpRemove", name: s.name })}><Icon name="trash" size={12} /></button>
        </div>
      ))}

      <div className="sb-tools-head">
        <span><Icon name="bolt" size={12} /> {t("Plugins")}</span>
        <button className="lv-btn sb-icon" title={t("Install plugin")} onClick={() => send({ type: "pluginInstall" })}><Icon name="plus" /></button>
      </div>
      {tools.pluginsError && <div className="sb-error">{tools.pluginsError}</div>}
      {!tools.pluginsError && tools.plugins.length === 0 && <div className="lv-muted sb-tools-empty">{t("No plugins installed.")}</div>}
      {tools.plugins.map((p) => (
        <div key={p.name} className={`sb-tool ${p.enabled ? "" : "off"}`} title={[p.source, p.skills.length ? `${t("Skills")}: ${p.skills.join(", ")}` : ""].filter(Boolean).join("\n")}>
          <Toggle on={p.enabled} busy={busy === p.name} label={p.name} onChange={(v) => send({ type: "pluginToggle", name: p.name, enable: v })} />
          <div className="sb-tool-main">
            <span className="sb-tool-name">{p.name} {p.version && <span className="lv-muted">{p.version}</span>}</span>
            <span className="sb-tool-sub">{p.source}</span>
          </div>
          <button className="lv-btn sb-icon sb-tool-x" title={t("Uninstall")} onClick={() => send({ type: "pluginRemove", name: p.name })}><Icon name="trash" size={12} /></button>
        </div>
      ))}

      <div className="sb-tools-head">
        <span><Icon name="clock" size={12} /> {t("Schedules")}</span>
        <button className="lv-btn sb-icon" title={t("New schedule (agy guides you)")} onClick={() => send({ type: "scheduleNew" })}><Icon name="plus" /></button>
      </div>
      {tools.schedules.length === 0 && <div className="lv-muted sb-tools-empty">{t("No schedules yet. agy creates them with /schedule.")}</div>}
      {tools.schedules.map((s) => (
        <div key={s.id} className="sb-tool" title={[s.description, s.prompt].filter(Boolean).join("\n\n")}>
          <div className="sb-tool-main" onClick={() => send({ type: "scheduleOpen", path: s.path })} role="button">
            <span className="sb-tool-name">{s.name}</span>
            <span className="sb-tool-sub"><code>{s.cron}</code>{s.timeZone ? ` · ${s.timeZone}` : ""}{s.reuse ? ` · ${t("continues conversation")}` : ""}</span>
          </div>
          <button className="lv-btn sb-icon sb-tool-x" title={t("Delete")} onClick={() => send({ type: "scheduleRemove", id: s.id, name: s.name })}><Icon name="trash" size={12} /></button>
        </div>
      ))}
      {tools.schedules.length > 0 && <div className="lv-muted sb-tools-note">{t("Schedules are switched on in agy's Automations dashboard.")}</div>}
    </div>
  );
}

function Section(props: { title: string; open: boolean; onToggle: () => void; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`sb-section ${props.open ? "open" : ""}`}>
      <header className="sb-section-head">
        <button className="sb-section-toggle" onClick={props.onToggle} aria-expanded={props.open}>
          <span className="sb-chev"><Icon name="chev-right" /></span> <span>{props.title}</span>
          {props.count !== undefined && <span className="sb-count">{props.count}</span>}
        </button>
        {props.action}
      </header>
      {props.open && <div className="sb-section-body">{props.children}</div>}
    </section>
  );
}

function Account({ state }: { state: SidebarState }) {
  if (state.setup.step !== "ready") return <Setup state={state} />;
  return (
    <div className="sb-account">

      {state.usage?.map((g) => <UsageGroupView key={g.name} group={g} />)}
      {state.usageError && (
        <div className="sb-card warn sb-small">
          <div>{state.usageError}</div>
          <button className="lv-btn primary" onClick={() => send({ type: "login" })}>{t("Sign in")}</button>
        </div>
      )}
    </div>
  );
}

/** Einstiegs-Assistent: installieren / aktualisieren → anmelden → fertig. */
function Setup({ state }: { state: SidebarState }) {
  const s = state.setup;
  const installDone = s.step === "login";
  const waiting = (kind: SetupInfo["waiting"]) => s.waiting === kind && (
    <div className="sb-setup-wait sb-small"><span className="lv-dot run" /> {t("Waiting… Levity checks automatically.")}</div>
  );
  return (
    <div className="sb-card sb-setup">
      <div className="sb-card-title"><img className="sb-logo-sm" src={logo} alt="" /> {t("Set up Levity")}</div>
      <ol className="sb-steps">
        <li className={installDone ? "done" : "active"}>
          <div className="sb-step-head">
            <span className="sb-step-num">{installDone ? <Icon name="check" size={11} /> : 1}</span>
            {s.step === "update" ? t("Update agy") : t("Install agy")}
            {installDone && state.agy.version && <span className="lv-muted sb-small">{state.agy.version}</span>}
          </div>
          {s.step === "install" && (
            <div className="sb-step-body">
              <div className="lv-muted sb-small">{t("Levity talks to the Antigravity CLI (agy). Install it with Google's official script:")}</div>
              <div className="sb-cmd">
                <code className="lv-mono">{s.installCommand}</code>
                <button className="lv-btn sb-icon" title={t("Copy")} onClick={() => send({ type: "copy", text: s.installCommand })}><Icon name="copy" size={12} /></button>
              </div>
              <div className="sb-row-gap">
                <button className="lv-btn primary" disabled={!!s.waiting} onClick={() => send({ type: "runInstall" })}>
                  <Icon name="terminal" size={12} /> {t("Install in terminal")}
                </button>
                <button className="lv-btn secondary" onClick={() => send({ type: "installHelp" })}>{t("Install guide")}</button>
              </div>
              {waiting("install")}
              <button className="sb-link sb-small" onClick={() => send({ type: "openSettings" })}>{t("Already installed? Set the path to agy")}</button>
            </div>
          )}
          {s.step === "update" && (
            <div className="sb-step-body">
              <div className="lv-muted sb-small">{t("agy {0} is too old – Levity needs {1} or newer.").replace("{0}", s.outdatedVersion ?? "?").replace("{1}", s.minVersion)}</div>
              <div className="sb-row-gap">
                <button className="lv-btn primary" disabled={!!s.waiting} onClick={() => send({ type: "runUpdate" })}>
                  <Icon name="terminal" size={12} /> {t("Update agy")}
                </button>
              </div>
              {waiting("update")}
            </div>
          )}
        </li>
        <li className={installDone ? "active" : "todo"}>
          <div className="sb-step-head"><span className="sb-step-num">2</span>{t("Sign in")}</div>
          {installDone && (
            <div className="sb-step-body">
              <div className="lv-muted sb-small">{t("agy needs your Google account. Sign-in opens in a terminal and your browser.")}</div>
              {s.loginError && <div className="sb-err sb-small sb-setup-error" title={s.loginError}>{s.loginError}</div>}
              <div className="sb-row-gap">
                <button className="lv-btn primary" disabled={!!s.waiting} onClick={() => send({ type: "login" })}>{t("Sign in")}</button>
              </div>
              {waiting("login")}
            </div>
          )}
        </li>
        <li className="todo">
          <div className="sb-step-head"><span className="sb-step-num">3</span>{t("Start your first session")}</div>
        </li>
      </ol>
      <details className="sb-proxy sb-small">
        <summary>{t("Problems with the download?")}</summary>
        <p className="lv-muted">{t("Behind a company proxy, set the HTTPS_PROXY environment variable. Some company firewalls block downloading .exe files – then ask your IT to allow the download from storage.googleapis.com.")}</p>
      </details>
      <button className="lv-btn secondary" onClick={() => send({ type: "refresh" })}><Icon name="refresh" size={12} spin={state.loading} /> {t("Check again")}</button>
    </div>
  );
}

function UsageGroupView({ group }: { group: UsageGroup }) {
  return (
    <div className="sb-usage-group">
      <div className="sb-usage-group-name" title={group.description}>{group.name}</div>
      {group.buckets.map((b) => {
        const used = Math.round((1 - b.remainingFraction) * 100);
        const label = b.window === "5h" ? t("5 hours") : b.window === "weekly" ? t("Weekly") : b.name;
        const level = used >= 100 ? "full" : used >= 80 ? "high" : "";
        return (
          <div key={b.id} className={`sb-usage ${b.disabled ? "disabled" : ""}`} title={b.description}>
            <div className="sb-usage-head">
              <span>{label}</span>
              <span className={level === "full" ? "sb-err" : ""}>{b.disabled ? "–" : used >= 100 ? t("limit reached") : `${used}%`}</span>
            </div>
            <div className="sb-bar"><div className={`sb-bar-fill ${level}`} style={{ width: `${b.disabled ? 0 : Math.min(100, used)}%` }} /></div>
            {b.resetTime && !b.disabled && <div className="sb-usage-reset">{t("Resets")} {formatReset(b.resetTime)}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** Die Sitzungen, die die Liste gerade zeigt (Bereich + Suche) – auch für die Zahl im Abschnittskopf. */
function visibleSessions(state: SidebarState, ui: UiState): SessionListItem[] {
  const key = (p?: string) => (p ?? "").replace(/^\/([A-Za-z]:)/, "$1").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  let list = state.sessions;
  if (ui.scope === "workspace" && state.workspaceCwd) list = list.filter((s) => s.open || key(s.cwd) === key(state.workspaceCwd));
  if (ui.query) list = list.filter((s) => s.title.toLowerCase().includes(ui.query.toLowerCase()));
  return list;
}

function SessionList({ state, ui, setUi }: { state: SidebarState; ui: UiState; setUi: (u: UiState) => void }) {
  const [searching, setSearching] = useState(!!ui.query);
  const sessions = useMemo(() => visibleSessions(state, ui), [state, ui]);
  const activeCount = state.sessions.filter((s) => s.open).length;

  return (
    <>
      <div className="sb-tools">
        <div className="sb-seg" role="tablist">
          <button role="tab" aria-selected={ui.scope === "workspace"} className={ui.scope === "workspace" ? "on" : ""} onClick={() => setUi({ ...ui, scope: "workspace" })}>
            <Icon name="folder" /> <span className="sb-seg-label">{t("This workspace")}</span>
          </button>
          <button role="tab" aria-selected={ui.scope === "all"} className={ui.scope === "all" ? "on" : ""} onClick={() => setUi({ ...ui, scope: "all" })}>
            <Icon name="globe" /> {t("All")}
          </button>
        </div>
        <span className="sb-active" title={`${t("Active")}: ${activeCount}`}><Icon name="bolt" /> {activeCount}</span>
        <button className="lv-btn sb-icon" title={t("Search sessions")} onClick={() => { setSearching(!searching); if (searching) setUi({ ...ui, query: "" }); }}>
          <Icon name="search" />
        </button>
      </div>
      {searching && (
        <input className="sb-search" autoFocus placeholder={t("Search sessions")} value={ui.query}
          onChange={(e) => setUi({ ...ui, query: e.target.value })} />
      )}
      {state.sessionsError && <div className="sb-card warn sb-small">{state.sessionsError}</div>}
      {sessions.length === 0 && !state.sessionsError && (
        <div className="sb-empty">
          <div>{t("No sessions yet")}</div>
          <div className="lv-muted sb-small">{t("Start a new session to talk to agy.")}</div>
        </div>
      )}
      <ul className="sb-list">
        {sessions.map((s) => <SessionRow key={s.sessionId} s={s} />)}
      </ul>
    </>
  );
}

function SessionRow({ s }: { s: SessionListItem }) {
  const rename = () => send({ type: "renameSession", sessionId: s.sessionId, title: s.title });
  const remove = () => send({ type: "deleteSession", sessionId: s.sessionId, title: s.title });
  return (
    <li className={`sb-row ${s.open ? "open" : ""}`} data-session={s.sessionId}>
      <button className="sb-item" onClick={() => send({ type: "openSession", sessionId: s.sessionId, title: s.title })} title={s.cwd}
        onKeyDown={(e) => {
          if (e.key === "F2") { e.preventDefault(); rename(); }
          if (e.key === "Delete") { e.preventDefault(); remove(); }
        }}>
        <span className={`lv-dot ${s.busy ? "run" : s.open ? "ok" : ""}`} />
        <span className="sb-item-title">{s.title}</span>
        {!!s.agents && <span className="sb-agents" title={`${s.agents} ${t(s.agents === 1 ? "agent running" : "agents running")}`}><Icon name="agents" size={11} />{s.agents}</span>}
        <span className="sb-item-time">{relativeTime(s.updatedAt)}</span>
      </button>
      <span className="sb-row-actions">
        <button className="lv-btn sb-icon" title={`${t("Rename")} (F2)`} onClick={rename}><Icon name="edit" size={13} /></button>
        <button className="lv-btn sb-icon" title={`${t("Delete")} (Del)`} onClick={remove} disabled={s.busy}><Icon name="trash" size={13} /></button>
      </span>
    </li>
  );
}

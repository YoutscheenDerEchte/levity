import { useEffect, useMemo, useState } from "react";
import type { HostToSidebar, SessionListItem, SetupInfo, SidebarState, SidebarToHost, StudioFocus, StudioSummary, ToolsState, UsageGroup } from "../../src/shared/protocol";
import { onHostMessage, post, getState, setState } from "../shared/vscode";
import { formatReset, relativeTime, setLocale, t } from "../shared/i18n";
import { Icon } from "../shared/Icon";
import logo from "../shared/logo.png?inline";
import { forecastExhaustion } from "../../src/shared/forecast";
import { AGE_HELP_URL } from "../../src/shared/eligibility";

/** Treffer der Volltextsuche (in Nachrichten), nach Sitzung. */
interface Hits { query: string; map: Map<string, string> }

const send = (m: SidebarToHost) => post(m);

interface UiState { usageOpen: boolean; sessionsOpen: boolean; agentsOpen?: boolean; toolsOpen?: boolean; scope: "workspace" | "all"; query: string }

export function App() {
  const [state, setStateS] = useState<SidebarState | null>(null);
  const [ui, setUi] = useState<UiState>(() => getState<UiState>() ?? { usageOpen: true, sessionsOpen: true, scope: "workspace", query: "" });
  const [hits, setHits] = useState<Hits | null>(null);

  useEffect(() => {
    const off = onHostMessage<HostToSidebar>((m) => {
      if (m.type === "state") { setLocale(m.state.locale); setStateS(m.state); }
      if (m.type === "searchResults") setHits({ query: m.query, map: new Map(m.hits.map((h) => [h.sessionId, h.snippet])) });
    });
    send({ type: "ready" });
    return off;
  }, []);

  useEffect(() => { setState(ui); }, [ui]);

  // Volltextsuche in den Gesprächen (ab 3 Zeichen, entprellt)
  useEffect(() => {
    const q = ui.query.trim();
    if (q.length < 3) { setHits(null); return; }
    const h = setTimeout(() => send({ type: "searchSessions", query: q }), 300);
    return () => clearTimeout(h);
  }, [ui.query]);
  const liveHits = hits && hits.query === ui.query.trim() ? hits.map : undefined;

  if (!state) return <div className="sb-loading"><span className="lv-dot run" /></div>;

  const ready = state.setup.step === "ready";
  const status = !state.agy.found ? t("agy not found") : !ready ? t("Not signed in") : `agy ${state.agy.version ?? ""}${state.tier ? ` · ${state.tier}` : ""}`;
  return (
    <div className="sb">
      <header className="sb-brand">
        <img className="sb-logo" src={logo} alt="" />
        <div className="sb-brand-text">
          <div className="sb-wordmark">Levity</div>
          <div className="sb-status" title={status}><span className={`lv-dot ${ready ? "ok" : state.agy.found ? "warn" : "err"}`} /> <span className="sb-status-text">{status}</span></div>
        </div>
        <button className="sb-cta" onClick={() => send({ type: "newSession" })} disabled={!ready} title={t("New session")}>
          <Icon name="plus" /> <span className="sb-cta-label">{t("New")}</span>
        </button>
      </header>

      <Section title={t("Account & usage")} open={ui.usageOpen} onToggle={() => setUi({ ...ui, usageOpen: !ui.usageOpen })}
        action={<button className="lv-btn sb-icon" title={t("Refresh")} onClick={() => send({ type: "refresh" })}>
          <Icon name="refresh" spin={state.loading} />
        </button>}>
        <Account state={state} />
      </Section>

      <Section title={t("Session manager")} count={visibleSessions(state, ui, liveHits).length || undefined} open={ui.sessionsOpen} onToggle={() => setUi({ ...ui, sessionsOpen: !ui.sessionsOpen })}>
        <SessionList state={state} ui={ui} setUi={setUi} hits={liveHits} />
      </Section>

      {state.studio && (
        <Section title={t("Agents & teams")} count={(state.studio.agents.length + state.studio.teams.length) || undefined}
          open={ui.agentsOpen !== false} onToggle={() => setUi({ ...ui, agentsOpen: ui.agentsOpen === false })}
          action={<button className="lv-btn sb-icon" title={t("Open Agent Studio")} onClick={() => send({ type: "openStudio" })}><Icon name="users" /></button>}>
          <Agents studio={state.studio} ready={ready} />
        </Section>
      )}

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
          <button className="sb-tool-main sb-tool-open" onClick={() => send({ type: "scheduleOpen", path: s.path })}>
            <span className="sb-tool-name">{s.name}</span>
            <span className="sb-tool-sub"><code>{s.cron}</code>{s.timeZone ? ` · ${s.timeZone}` : ""}{s.reuse ? ` · ${t("continues conversation")}` : ""}</span>
          </button>
          <button className="lv-btn sb-icon sb-tool-x" title={t("Delete")} onClick={() => send({ type: "scheduleRemove", id: s.id, name: s.name })}><Icon name="trash" size={12} /></button>
        </div>
      ))}
      {tools.schedules.length > 0 && <div className="lv-muted sb-tools-note">{t("Schedules are switched on in agy's Automations dashboard.")}</div>}
    </div>
  );
}

/** Abschnitt „Agenten & Teams“: Teams mit einem Klick starten, eigene Agenten öffnen, neu anlegen. */
function Agents({ studio, ready }: { studio: StudioSummary; ready: boolean }) {
  const open = (focus?: StudioFocus) => send({ type: "openStudio", focus });
  const model = (m: string) => (m === "pro" ? "Pro" : m === "flash" ? "Flash" : "");
  return (
    <div className="sb-toolbox sb-agentbox">
      <div className="sb-tools-head">
        <span><Icon name="users" size={12} /> {t("Team presets")}</span>
        <button className="lv-btn sb-icon" title={t("New team")} onClick={() => open({ tab: "teams", create: true })}><Icon name="plus" /></button>
      </div>
      {studio.teams.length === 0 && <div className="lv-muted sb-tools-empty">{t("No teams yet. A team starts several subagents in parallel.")}</div>}
      {studio.teams.map((tm) => (
        <div key={tm.id} className="sb-tool sb-agent">
          <button className="sb-tool-main sb-tool-open" title={t("Edit in Agent Studio")} onClick={() => open({ tab: "teams", teamId: tm.id })}>
            <span className="sb-tool-name">{tm.name}</span>
            <span className="sb-tool-sub">{tm.members.join(" · ")}</span>
          </button>
          <button className="lv-btn sb-run" disabled={!ready} title={t("Run this team in a new chat")} onClick={() => send({ type: "runTeam", teamId: tm.id })}>
            <Icon name="play" size={10} /> {t("Run")}
          </button>
        </div>
      ))}

      <div className="sb-tools-head">
        <span><Icon name="bot" size={12} /> {t("Custom agents")}</span>
        <button className="lv-btn sb-icon" title={t("New agent")} onClick={() => open({ tab: "agents", create: true })}><Icon name="plus" /></button>
      </div>
      {studio.agents.length === 0 ? (
        <div className="sb-agents-empty">
          <p className="lv-muted">{t("Custom agents are specialists agy can hand work to – a reviewer, a test writer, a docs writer …")}</p>
          <button className="lv-btn primary" onClick={() => open({ tab: "agents", create: true })}><Icon name="plus" size={12} /> {t("Create your first agent")}</button>
        </div>
      ) : studio.agents.map((a) => (
        <div key={a.path} className="sb-tool sb-agent" title={a.description}>
          <button className="sb-tool-main sb-tool-open" onClick={() => open({ tab: "agents", path: a.path })}>
            <span className="sb-tool-name">{a.name} <span className="lv-pill">{a.scope === "global" ? t("Global") : t("Project")}</span>{model(a.model) && <> <span className="lv-pill">{model(a.model)}</span></>}</span>
            <span className="sb-tool-sub">{a.description}</span>
          </button>
          <button className="lv-btn sb-icon sb-tool-x" title={t("Edit in Agent Studio")} onClick={() => open({ tab: "agents", path: a.path })}><Icon name="edit" size={12} /></button>
        </div>
      ))}
      <button className="lv-btn secondary sb-catalog-btn sb-studio-btn" onClick={() => open()}>
        <Icon name="users" size={12} /> {t("Open Agent Studio")}
      </button>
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
  const elig = state.eligibility && <Eligibility e={state.eligibility} canSwitch={state.account.canLogout} />;
  if (state.setup.step !== "ready") return <>{elig}<Setup state={state} /></>;
  const acc = state.account;
  return (
    <div className="sb-account">
      <div className="sb-who">
        <span className="sb-avatar"><Icon name="user" size={14} /></span>
        <div className="sb-who-text">
          <span className="sb-who-name">{state.tier ?? t("agy account")}</span>
          <span className="sb-who-sub">{acc.method ? `${t("Signed in")} ${methodLabel(acc.method)}` : t("Signed in")}</span>
        </div>
        {acc.canLogout && <>
          <button className="lv-btn sb-icon" title={t("Switch account")} onClick={() => send({ type: "logout", switchAccount: true })}><Icon name="swap" size={13} /></button>
          <button className="lv-btn sb-icon" title={t("Sign out")} onClick={() => send({ type: "logout" })}><Icon name="logout" size={13} /></button>
        </>}
      </div>
      {elig}
      {state.usage?.map((g) => <UsageGroupView key={g.name} group={g} />)}
      {state.remote && <Remote r={state.remote} />}
      {state.usageError && !state.eligibility && (
        <div className="sb-card warn sb-small">
          <div>{state.usageError}</div>
          <button className="lv-btn primary" onClick={() => send({ type: "login" })}>{t("Sign in")}</button>
        </div>
      )}
    </div>
  );
}

/** agy lehnt das Konto ab: verständlich erklären und den passenden Ausweg anbieten. */
function Eligibility({ e, canSwitch }: { e: NonNullable<SidebarState["eligibility"]>; canSwitch: boolean }) {
  const text = e.kind === "age"
    ? t("Google could not confirm that this account belongs to someone 18 or older. Check the birthday in your Google account or verify your age, then try again.")
    : e.kind === "verify"
      ? t("Google wants you to verify this account before it can use Antigravity.")
      : t("This Google account is not eligible for Antigravity.");
  return (
    <div className="sb-card warn sb-elig" role="alert">
      <div className="sb-elig-title"><Icon name="warn" size={13} /> {t("Account not eligible")}</div>
      <div className="sb-small">{text}</div>
      <div className="sb-elig-actions">
        {e.url && <button className="lv-btn primary" onClick={() => send({ type: "openUrl", url: e.url! })}>{t("Verify account")}</button>}
        {!e.url && e.kind === "age" && <button className="lv-btn primary" onClick={() => send({ type: "openUrl", url: AGE_HELP_URL })}>{t("Open Google account")}</button>}
        {canSwitch && <button className="lv-btn secondary" onClick={() => send({ type: "logout", switchAccount: true })}><Icon name="swap" size={11} /> {t("Use another account")}</button>}
        <button className="lv-btn" onClick={() => send({ type: "refresh" })}>{t("Check again")}</button>
      </div>
      <details className="sb-elig-raw"><summary>{t("agy's message")}</summary><div className="lv-mono">{e.message}</div></details>
    </div>
  );
}

/** Remote Control: agy-Sitzungen am Handy oder im Web weiterführen. */
function Remote({ r }: { r: NonNullable<SidebarState["remote"]> }) {
  const on = r.status === "running";
  const sub = r.busy ? t("Working…")
    : on ? `${t("Connected")}${r.instance ? ` · ${r.instance}` : ""}`
    : t("Continue sessions in the Antigravity app");
  return (
    <div className={`sb-remote ${on ? "on" : ""}`} title={r.error ?? r.text}>
      <span className="sb-remote-icon"><Icon name="phone" size={13} /></span>
      <div className="sb-who-text">
        <span className="sb-remote-name">{t("Remote Control")}{on && <span className="lv-dot ok" />}</span>
        <span className={`sb-who-sub ${r.error ? "sb-err" : ""}`}>{r.error ? r.error : sub}</span>
      </div>
      <button className={`lv-btn ${on ? "" : "secondary"}`} disabled={r.busy} onClick={() => send({ type: "remoteControl", action: on ? "stop" : "start" })}>
        {on ? t("Stop") : t("Start")}
      </button>
    </div>
  );
}

/** "Log in with Google" → "Google" usw. für die Kontozeile. */
function methodLabel(name: string): string {
  const m = /^log ?in with (.+)$/i.exec(name);
  return m ? t("via {0}").replace("{0}", m[1]) : name;
}

function GoogleMark() {
  return (
    <svg className="sb-g" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.96 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.28-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

/** Fortschritt einer Installation/Aktualisierung im Hintergrund. */
function JobProgress({ job }: { job: NonNullable<SetupInfo["job"]> }) {
  const [details, setDetails] = useState(false);
  const running = !job.error;
  const pct = job.progress !== undefined ? Math.round(job.progress * 100) : undefined;
  return (
    <div className={`sb-job ${job.error ? "failed" : ""}`}>
      {running && (
        <>
          <div className="sb-job-head">
            <span className="lv-dot run" />
            <span>{job.kind === "update" ? t("Updating agy…") : t("Installing agy…")}</span>
            {pct !== undefined && <span className="sb-job-pct">{pct}%</span>}
          </div>
          <div className={`sb-progress ${pct === undefined ? "indeterminate" : ""}`}><div style={pct !== undefined ? { width: `${pct}%` } : undefined} /></div>
          <div className="sb-job-status lv-muted" title={job.status}>{job.status ?? t("Downloading from Google…")}</div>
        </>
      )}
      {job.error && (
        <div className="sb-job-error">
          <div className="sb-job-head"><Icon name="warn" size={13} /> <span>{job.kind === "update" ? t("Update failed") : t("Installation failed")}</span></div>
          <div className="sb-small sb-setup-error" title={job.error}>{job.error}</div>
        </div>
      )}
      {job.log.length > 0 && (
        <>
          <button className="sb-link sb-small" onClick={() => setDetails(!details)}>{details ? t("Hide details") : t("Show details")}</button>
          {details && <pre className="sb-log lv-mono">{job.log.slice(-40).join("\n")}</pre>}
        </>
      )}
      <div className="sb-row-gap">
        {running
          ? <button className="lv-btn secondary" onClick={() => send({ type: "cancelSetupJob" })}>{t("Cancel")}</button>
          : <>
              <button className="lv-btn primary" onClick={() => send({ type: job.kind === "update" ? "runUpdate" : "runInstall" })}><Icon name="refresh" size={12} /> {t("Try again")}</button>
              <button className="lv-btn secondary" onClick={() => send({ type: "cancelSetupJob" })}>{t("Close")}</button>
            </>}
      </div>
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
  const methods = s.authMethods ?? [];
  const google = methods.find((m) => m.id === "oauth-personal");
  const others = methods.filter((m) => m.id !== "oauth-personal");
  return (
    <div className="sb-setup">
      <ol className="sb-steps">
        <li className={installDone ? "done" : "active"}>
          <div className="sb-step-head">
            <span className="sb-step-num">{installDone ? <Icon name="check" size={11} /> : 1}</span>
            {s.step === "update" ? t("Update agy") : installDone ? t("agy installed") : t("Install agy")}
            {installDone && state.agy.version && <span className="lv-muted sb-small sb-step-meta">{state.agy.version}</span>}
          </div>
          {s.step === "install" && (
            <div className="sb-step-body">
              {s.job ? <JobProgress job={s.job} /> : <>
                <div className="lv-muted sb-small">{t("Levity works with Google's Antigravity CLI (agy). It installs in about a minute.")}</div>
                <button className="lv-btn primary sb-big" disabled={!!s.waiting} onClick={() => send({ type: "runInstall" })}>
                  <Icon name="download" size={14} /> {t("Install agy")}
                </button>
                {waiting("install")}
                <details className="sb-more sb-small">
                  <summary>{t("More options")}</summary>
                  <div className="sb-more-body">
                    <button className="sb-link" onClick={() => send({ type: "openSettings" })}>{t("Already installed? Set the path to agy")}</button>
                    <button className="sb-link" onClick={() => send({ type: "installTerminal" })}>{t("Install in a terminal instead")}</button>
                    <button className="sb-link" onClick={() => send({ type: "installHelp" })}>{t("Install guide")}</button>
                    <div className="sb-cmd">
                      <code className="lv-mono">{s.installCommand}</code>
                      <button className="lv-btn sb-icon" title={t("Copy")} onClick={() => send({ type: "copy", text: s.installCommand })}><Icon name="copy" size={12} /></button>
                    </div>
                    <p className="lv-muted">{t("Behind a company proxy, set the HTTPS_PROXY environment variable. Some company firewalls block downloading .exe files – then ask your IT to allow the download from storage.googleapis.com.")}</p>
                  </div>
                </details>
              </>}
            </div>
          )}
          {s.step === "update" && (
            <div className="sb-step-body">
              {s.job ? <JobProgress job={s.job} /> : <>
                <div className="lv-muted sb-small">{t("agy {0} is too old – Levity needs {1} or newer.").replace("{0}", s.outdatedVersion ?? "?").replace("{1}", s.minVersion)}</div>
                <button className="lv-btn primary sb-big" disabled={!!s.waiting} onClick={() => send({ type: "runUpdate" })}>
                  <Icon name="download" size={14} /> {t("Update agy")}
                </button>
                {waiting("update")}
              </>}
            </div>
          )}
        </li>
        <li className={installDone ? "active" : "todo"}>
          <div className="sb-step-head"><span className="sb-step-num">2</span>{t("Sign in")}</div>
          {installDone && (
            <div className="sb-step-body">
              {s.signingIn ? (
                <div className="sb-signin-wait">
                  <div className="sb-job-head"><span className="lv-dot run" /> {t("Waiting for your browser…")}</div>
                  <div className="lv-muted sb-small">{t("Finish signing in on the page that just opened. Levity continues automatically.")}</div>
                  <div className="sb-row-gap">
                    {s.authUrl && <button className="lv-btn secondary" onClick={() => send({ type: "openUrl", url: s.authUrl! })}>{t("Open sign-in page")}</button>}
                    <button className="lv-btn secondary" onClick={() => send({ type: "cancelLogin" })}>{t("Cancel")}</button>
                  </div>
                </div>
              ) : <>
                <div className="lv-muted sb-small">{t("Sign in with the Google account you use for Antigravity.")}</div>
                {s.loginError && <div className="sb-err sb-small sb-setup-error" title={s.loginError}>{s.loginError}</div>}
                <button className="sb-google" disabled={!!s.waiting} onClick={() => send({ type: "login", methodId: google?.id })}>
                  <GoogleMark /> {t("Continue with Google")}
                </button>
                {waiting("login")}
                <details className="sb-more sb-small">
                  <summary>{t("Other sign-in options")}</summary>
                  <div className="sb-more-body">
                    {others.map((m) => (
                      <button key={m.id} className="sb-link" title={m.description} onClick={() => send({ type: "login", methodId: m.id })}>{m.name}</button>
                    ))}
                    <button className="sb-link" onClick={() => send({ type: "loginTerminal" })}>{t("Sign in in a terminal")}</button>
                  </div>
                </details>
              </>}
            </div>
          )}
        </li>
        <li className="todo">
          <div className="sb-step-head"><span className="sb-step-num">3</span>{t("Start your first session")}</div>
        </li>
      </ol>
      <button className="sb-link sb-small sb-recheck" onClick={() => send({ type: "refresh" })}><Icon name="refresh" size={11} spin={state.loading} /> {t("Check again")}</button>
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
            {(() => {
              const at = forecastExhaustion(b);
              return at ? <div className="sb-usage-forecast" title={t("Projected from your average pace in this window")}><Icon name="clock" size={10} /> {t("At this pace: empty")} {formatReset(new Date(at).toISOString())}</div> : null;
            })()}
          </div>
        );
      })}
    </div>
  );
}

/** Die Sitzungen, die die Liste gerade zeigt (Bereich + Suche) – auch für die Zahl im Abschnittskopf. */
function visibleSessions(state: SidebarState, ui: UiState, hits?: Map<string, string>): SessionListItem[] {
  const key = (p?: string) => (p ?? "").replace(/^\/([A-Za-z]:)/, "$1").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  let list = state.sessions;
  if (ui.scope === "workspace" && state.workspaceCwd) list = list.filter((s) => s.open || key(s.cwd) === key(state.workspaceCwd));
  if (ui.query) list = list.filter((s) => s.title.toLowerCase().includes(ui.query.toLowerCase()) || hits?.has(s.sessionId));
  return list;
}

function SessionList({ state, ui, setUi, hits }: { state: SidebarState; ui: UiState; setUi: (u: UiState) => void; hits?: Map<string, string> }) {
  const [searching, setSearching] = useState(!!ui.query);
  const sessions = useMemo(() => visibleSessions(state, ui, hits), [state, ui, hits]);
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
        <input className="sb-search" autoFocus placeholder={t("Search titles and messages")} value={ui.query}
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
        {sessions.map((s) => <SessionRow key={s.sessionId} s={s} snippet={hits?.get(s.sessionId)} query={ui.query.trim()} />)}
      </ul>
    </>
  );
}

/** Fundstelle mit hervorgehobenem Suchbegriff. */
function Snippet({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return <span className="sb-snippet">{text}</span>;
  return <span className="sb-snippet">{text.slice(0, i)}<mark>{text.slice(i, i + query.length)}</mark>{text.slice(i + query.length)}</span>;
}

function SessionRow({ s, snippet, query }: { s: SessionListItem; snippet?: string; query: string }) {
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
        {snippet && <Snippet text={snippet} query={query} />}
      </button>
      <span className="sb-row-actions">
        <button className="lv-btn sb-icon" title={t("Swarm replay")} onClick={() => send({ type: "replaySession", sessionId: s.sessionId, title: s.title })}><Icon name="history" size={13} /></button>
        <button className="lv-btn sb-icon" title={`${t("Rename")} (F2)`} onClick={rename}><Icon name="edit" size={13} /></button>
        <button className="lv-btn sb-icon" title={`${t("Delete")} (Del)`} onClick={remove} disabled={s.busy}><Icon name="trash" size={13} /></button>
      </span>
    </li>
  );
}

// Darstellung der einzelnen Zeitleisten-Einträge: Gedanken, Werkzeugaufrufe, Pläne, Erlaubnisse.
import { useEffect, useState } from "react";
import type { ChatToHost, ToolCall } from "../../src/shared/protocol";
import { commandResult, diffs, duration, inputText, outputText, shortPath, toolSummary } from "./toolSummary";
import { Icon } from "../shared/Icon";
import { post } from "../shared/vscode";
import { t } from "../shared/i18n";
import { Markdown } from "./Markdown";

const send = (m: ChatToHost) => post(m);

// ---------- Komponenten ----------

export function Bullet({ tone }: { tone: "ok" | "err" | "run" | "muted" }) {
  return <span className={`tl-bullet ${tone}`} aria-hidden="true" />;
}

export function ThoughtBlock({ text, startedAt, endedAt }: { text: string; startedAt: number; endedAt?: number }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (endedAt) return;
    const h = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(h);
  }, [endedAt]);
  const label = endedAt ? `${t("Thought")} · ${duration(endedAt - startedAt)}` : `${t("Thinking…")} ${duration(Date.now() - startedAt)}`;
  return (
    <div className="tl-row">
      <Bullet tone={endedAt ? "muted" : "run"} />
      <div className="tl-body">
        <button className="thought-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span>{label}</span> {text && <Icon name={open ? "chev-down" : "chev-right"} size={12} />}
        </button>
        {open && text && <div className="thought-text"><Markdown text={text} /></div>}
      </div>
    </div>
  );
}

export type PermissionBadge = "allowed" | "denied" | "cancelled";

export function ToolBlock({ call, startedAt, endedAt, permission }: { call: ToolCall; startedAt: number; endedAt?: number; permission?: PermissionBadge }) {
  const [expanded, setExpanded] = useState(false);
  const { label, detail, icon, full } = toolSummary(call);
  const status = call.status ?? "in_progress";
  const tone = status === "completed" ? "ok" : status === "failed" ? "err" : status === "pending" ? "muted" : "run";
  const inp = inputText(call);
  const cmd = call.kind === "execute" ? commandResult(call) : undefined;
  const out = cmd ? cmd.text : outputText(call);
  const exitCode = cmd?.exitCode;
  const ds = diffs(call);
  const showIn = !!inp && call.kind !== "edit" && call.kind !== "read" && inp !== detail;
  const outLines = out?.split("\n") ?? [];
  const truncated = !expanded && outLines.length > 6;

  return (
    <div className="tl-row">
      <Bullet tone={tone as any} />
      <div className="tl-body">
        <div className="tool-head">
          <Icon name={icon} size={13} />
          <span className="tool-label">{label}</span>
          <span className="tool-detail lv-mono" title={full}>{detail}</span>
          {permission && (
            <span className={`tool-badge ${permission === "allowed" ? "ok" : "err"}`}>
              <Icon name={permission === "allowed" ? "check" : "x"} size={10} />
              {permission === "allowed" ? t("allowed") : permission === "cancelled" ? t("cancelled") : t("denied")}
            </span>
          )}
          {exitCode !== undefined && (
            <span className={`tool-badge ${exitCode === 0 ? "ok" : "err"}`} title={`${t("Exit code")} ${exitCode}`}>
              {exitCode === 0 ? "✓" : "✗"} {exitCode}
            </span>
          )}
          {endedAt && <span className="tool-time">{duration(endedAt - startedAt)}</span>}
        </div>
        {(showIn || out || (call.kind === "execute" && inp)) && (
          <div className="io">
            {call.kind === "execute" && inp && inp !== detail && <IoRow tag="IN" text={inp} />}
            {showIn && call.kind !== "execute" && <IoRow tag="IN" text={inp!} />}
            {out && (
              <IoRow tag="OUT" text={truncated ? outLines.slice(0, 6).join("\n") : out} error={status === "failed" || (exitCode !== undefined && exitCode !== 0)}
                more={outLines.length > 6 ? (expanded ? "−" : `+${outLines.length - 6}`) : undefined}
                onMore={() => setExpanded(!expanded)} />
            )}
          </div>
        )}
        {ds.map((d, i) => <DiffPreview key={i} {...d} />)}
      </div>
    </div>
  );
}

function IoRow({ tag, text, error, more, onMore }: { tag: string; text: string; error?: boolean; more?: string; onMore?: () => void }) {
  return (
    <div className={`io-row ${error ? "err" : ""}`}>
      <span className="io-tag">{tag}</span>
      <pre className="io-text lv-mono">{text}</pre>
      {more && <button className="io-more" onClick={onMore}>{more}</button>}
    </div>
  );
}

export function DiffPreview({ path, oldText, newText }: { path: string; oldText?: string | null; newText: string }) {
  const oldLines = oldText ? oldText.split("\n") : [];
  const newLines = newText.split("\n");
  const added = newLines.filter((l) => !oldLines.includes(l)).length;
  const removed = oldLines.filter((l) => !newLines.includes(l)).length;
  const preview = newLines.filter((l) => !oldLines.includes(l)).slice(0, 8);
  return (
    <div className="diff">
      <div className="diff-head">
        <Icon name="file" size={12} />
        <span className="lv-mono" title={path}>{shortPath(path)}</span>
        <span className="diff-add">+{added}</span>
        {removed > 0 && <span className="diff-del">−{removed}</span>}
        <span className="diff-spacer" />
        <button className="lv-btn diff-open" onClick={() => send({ type: "showDiff", path, oldText, newText })}>
          <Icon name="diff" size={12} /> {t("Show diff")}
        </button>
      </div>
      {preview.length > 0 && (
        <pre className="diff-body lv-mono">{preview.map((l, i) => <div key={i} className="diff-line add">+ {l}</div>)}</pre>
      )}
    </div>
  );
}

export function PlanBlock({ entries }: { entries: { content: string; status: string }[] }) {
  return (
    <div className="tl-row">
      <Bullet tone="muted" />
      <div className="tl-body">
        <div className="tool-head"><Icon name="list" size={13} /><span className="tool-label">Plan</span></div>
        <ul className="plan">
          {entries.map((e, i) => (
            <li key={i} className={`plan-item ${e.status}`}>
              <span className="plan-box">{e.status === "completed" ? <Icon name="check" size={11} /> : e.status === "in_progress" ? <span className="lv-dot run" /> : null}</span>
              <span>{e.content}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PermissionCard(props: {
  requestId: number; toolCall: ToolCall; options: { optionId: string; name: string; kind: string }[];
  resolved: boolean; choice?: string; onChoose: (requestId: number, optionId: string | null) => void;
}) {
  const { label, detail, full } = toolSummary(props.toolCall);
  const kind = props.toolCall.kind;
  const verb = kind === "execute" ? t("wants to run") : kind === "edit" ? t("wants to edit") : t("needs permission");
  const ds = diffs(props.toolCall);
  const allow = props.options.filter((o) => o.kind.startsWith("allow"));
  const reject = props.options.filter((o) => !o.kind.startsWith("allow"));

  if (props.resolved) {
    const ok = props.choice && props.options.find((o) => o.optionId === props.choice)?.kind.startsWith("allow");
    return (
      <div className="tl-row">
        <Bullet tone={ok ? "ok" : "err"} />
        <div className="tl-body perm-done lv-muted">
          {label} <span className="lv-mono" title={full}>{detail}</span> · {ok ? t("Allow") : props.choice === "cancelled" ? t("Cancelled") : t("Deny")}
        </div>
      </div>
    );
  }

  return (
    <div className="perm" role="alertdialog" aria-label={`agy ${verb}`}>
      <div className="perm-title"><Icon name="warn" size={13} /> agy {verb}</div>
      <div className="perm-detail lv-mono" title={full}>{kind === "execute" ? detail : `${label}: ${detail}`}</div>
      {ds.map((d, i) => <DiffPreview key={i} {...d} />)}
      <div className="perm-actions">
        {allow.map((o, i) => (
          <button key={o.optionId} className={`lv-btn ${i === 0 ? "primary" : "secondary"}`} autoFocus={i === 0}
            onClick={() => props.onChoose(props.requestId, o.optionId)}>
            <Icon name="check" size={12} /> {o.name || t("Allow")}
          </button>
        ))}
        {reject.map((o) => (
          <button key={o.optionId} className="lv-btn secondary" onClick={() => props.onChoose(props.requestId, o.optionId)}>
            <Icon name="x" size={12} /> {o.name || t("Deny")}
          </button>
        ))}
      </div>
    </div>
  );
}

const VERBS = ["Levitating", "Floating", "Drifting", "Hovering", "Gliding", "Soaring", "Pondering", "Weaving", "Untangling"];

export function Working({ since }: { since?: number }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * VERBS.length));
  const [, tick] = useState(0);
  useEffect(() => {
    const a = setInterval(() => setI((x) => (x + 1) % VERBS.length), 3200);
    const b = setInterval(() => tick((x) => x + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  return (
    <div className="working" aria-live="polite">
      <span className="working-dots"><i /><i /><i /></span>
      <span className="working-verb">{VERBS[i]}…</span>
      {since && <span className="working-time">{duration(Date.now() - since)}</span>}
    </div>
  );
}

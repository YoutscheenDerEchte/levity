// Kontingent-Übersicht als Karte im Chat (Antwort auf /usage).
import type { UsageGroup } from "../../src/shared/protocol";
import { formatReset, t } from "../shared/i18n";
import { Bullet } from "./Blocks";
import { Icon } from "../shared/Icon";

export function QuotaCard({ groups, error, loading }: { groups?: UsageGroup[]; error?: string; loading?: boolean }) {
  return (
    <div className="tl-row usage-card">
      <Bullet tone={error ? "err" : "muted"} />
      <div className="tl-body">
        <div className="qc-title">{t("Usage")}</div>
        {loading && <div className="qc-muted"><Icon name="refresh" size={12} spin /> {t("Loading usage…")}</div>}
        {error && <div className="qc-err">{error}</div>}
        {!loading && !error && !groups?.length && <div className="qc-muted">{t("No usage data available.")}</div>}
        {groups?.map((g) => (
          <div key={g.name} className="qc-group">
            <div className="qc-group-name" title={g.description}>{g.name}</div>
            {g.buckets.map((b) => {
              const used = Math.round((1 - b.remainingFraction) * 100);
              const label = b.window === "5h" ? t("5 hours") : b.window === "weekly" ? t("Weekly") : b.name;
              const level = used >= 100 ? "full" : used >= 80 ? "high" : "";
              return (
                <div key={b.id} className={`qc-row ${b.disabled ? "disabled" : ""}`} title={b.description}>
                  <span className="qc-label">{label}</span>
                  <div className="qc-bar"><div className={`qc-fill ${level}`} style={{ width: `${b.disabled ? 0 : Math.min(100, used)}%` }} /></div>
                  <span className={`qc-val ${level === "full" ? "qc-err" : ""}`}>{b.disabled ? "–" : used >= 100 ? t("limit reached") : `${used}%`}</span>
                  {b.resetTime && !b.disabled && <span className="qc-reset">{t("Resets")} {formatReset(b.resetTime)}</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

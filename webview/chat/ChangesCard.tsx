// Änderungskarte am Ende einer Antwort: welche Dateien agy geändert hat, mit Diff und Rückgängig.
import type { ChangeSet, ChatToHost } from "../../src/shared/protocol";
import { Icon } from "../shared/Icon";
import { t } from "../shared/i18n";
import { post } from "../shared/vscode";
import { Bullet } from "./Blocks";

const send = (m: ChatToHost) => post(m);

export function ChangesCard({ set, undone }: { set: ChangeSet; undone: string[] }) {
  const isUndone = (p: string) => undone.includes(p);
  const added = set.files.reduce((n, f) => n + f.added, 0);
  const removed = set.files.reduce((n, f) => n + f.removed, 0);
  const open = set.files.filter((f) => f.undoable && !isUndone(f.path));
  const label = set.files.length === 1 ? t("1 file changed") : `${set.files.length} ${t("files changed")}`;
  return (
    <div className="tl-row">
      <Bullet tone="ok" />
      <div className="tl-body">
        <div className="changes-card">
          <div className="changes-head">
            <Icon name="diff" size={13} />
            <strong>{label}</strong>
            <span className="changes-plus">+{added}</span>
            <span className="changes-minus">−{removed}</span>
            <span className="cb-spacer" />
            {open.length > 1 && (
              <button className="lv-btn changes-undo-all" onClick={() => send({ type: "undoChanges", setId: set.id })}>
                <Icon name="refresh" size={12} /> {t("Undo all")}
              </button>
            )}
          </div>
          {set.files.map((f) => {
            const done = isUndone(f.path);
            const name = f.rel.slice(f.rel.lastIndexOf("/") + 1);
            const dir = f.rel.includes("/") ? f.rel.slice(0, f.rel.lastIndexOf("/")) : "";
            return (
              <div key={f.path} className={`changes-row ${done ? "undone" : ""}`}>
                <span className={`changes-status ${f.status}`} title={t(f.status === "added" ? "new file" : f.status === "deleted" ? "deleted" : "modified")}>
                  {f.status === "added" ? "A" : f.status === "deleted" ? "D" : "M"}
                </span>
                <button className="changes-file" onClick={() => send({ type: "showChange", setId: set.id, path: f.path })} title={f.path}>
                  <span className="changes-name">{name}</span>
                  {dir && <span className="changes-dir lv-muted">{dir}</span>}
                </button>
                {f.undoable && <span className="changes-stat"><span className="changes-plus">+{f.added}</span> <span className="changes-minus">−{f.removed}</span></span>}
                {done ? (
                  <span className="lv-muted changes-note">{t("undone")}</span>
                ) : f.undoable ? (
                  <button className="lv-btn changes-undo" title={t("Undo this file")} onClick={() => send({ type: "undoChanges", setId: set.id, paths: [f.path] })}>
                    <Icon name="refresh" size={12} />
                  </button>
                ) : (
                  <span className="lv-muted changes-note" title={t("The original state of this file is unknown.")}>{t("no undo")}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Files, X } from "lucide-react";
import type { ImportFailure, ImportPreview } from "../domain/diary";
import { formatWrittenAt } from "../lib/dates";
import { entryExcerpt } from "../lib/text";
import { useI18n } from "../i18n";

interface ImportDialogProps {
  previews: ImportPreview[];
  failures: ImportFailure[];
  onConfirm: (fingerprints: string[]) => void;
  onClose: () => void;
}

function canImport(preview: ImportPreview): boolean {
  return !preview.duplicateEntryId && Boolean(preview.bodyMd);
}

export function ImportDialog({
  previews,
  failures,
  onConfirm,
  onClose,
}: ImportDialogProps) {
  const { t } = useI18n();
  const importable = useMemo(() => previews.filter(canImport), [previews]);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(importable.map((preview) => preview.fingerprint)),
  );

  useEffect(() => {
    setSelected(new Set(importable.map((preview) => preview.fingerprint)));
  }, [importable]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const duplicateCount = previews.filter(
    (preview) => preview.duplicateEntryId,
  ).length;
  const warningCount =
    failures.length +
    previews.filter((preview) => preview.warnings.length > 0).length;

  function togglePreview(preview: ImportPreview) {
    if (!canImport(preview)) {
      return;
    }
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(preview.fingerprint)) {
        next.delete(preview.fingerprint);
      } else {
        next.add(preview.fingerprint);
      }
      return next;
    });
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="dialog dialog--batch"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-dialog-title"
      >
        <header className="dialog__header">
          <div>
            <span className="dialog__icon">
              <Files size={20} />
            </span>
            <div>
              <h2 id="import-dialog-title">{t.importDialog.title}</h2>
              <p>{t.importDialog.subtitle(previews.length)}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t.importDialog.closeAria}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content">
          <dl className="import-details">
            <div>
              <dt>{t.importDialog.importableLabel}</dt>
              <dd>{t.importDialog.countEntries(importable.length)}</dd>
            </div>
            <div>
              <dt>{t.importDialog.selectedLabel}</dt>
              <dd>{t.importDialog.countEntries(selected.size)}</dd>
            </div>
            <div>
              <dt>{t.importDialog.dupWarnLabel}</dt>
              <dd>
                {duplicateCount} / {warningCount}
              </dd>
            </div>
          </dl>

          {duplicateCount > 0 && (
            <div className="notice notice--warning">
              <AlertCircle size={17} />
              {t.importDialog.dupNotice(duplicateCount)}
            </div>
          )}

          {importable.length > 0 && (
            <div className="notice notice--success">
              <CheckCircle2 size={17} />
              {t.importDialog.readyNotice}
            </div>
          )}

          <div
            className="batch-import-list"
            aria-label={t.importDialog.listAria}
          >
            {previews.map((preview) => {
              const disabled = !canImport(preview);
              return (
                <label
                  className={`batch-import-item ${
                    disabled ? "is-disabled" : ""
                  }`}
                  key={`${preview.relativePath}-${preview.fingerprint}`}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(preview.fingerprint)}
                    disabled={disabled}
                    onChange={() => togglePreview(preview)}
                  />
                  <div>
                    <div className="batch-import-item__title">
                      <strong>
                        {preview.suggestedTitle || t.importDialog.untitled}
                      </strong>
                      <span>
                        {preview.entryDate}
                        {preview.writtenAt
                          ? t.importDialog.writtenAt(
                              formatWrittenAt(preview.writtenAt),
                            )
                          : ""}
                      </span>
                    </div>
                    <p>{preview.relativePath}</p>
                    {entryExcerpt(preview.bodyMd) !== preview.suggestedTitle && (
                      <small>{entryExcerpt(preview.bodyMd)}</small>
                    )}
                    {preview.duplicateEntryId && (
                      <em>{t.importDialog.dupSkipped}</em>
                    )}
                    {preview.warnings.map((warning) => (
                      <em key={warning}>{warning}</em>
                    ))}
                  </div>
                </label>
              );
            })}

            {failures.map((failure) => (
              <div
                className="batch-import-item is-disabled"
                key={failure.fileName}
              >
                <AlertCircle size={16} />
                <div>
                  <p>{failure.fileName}</p>
                  <em>{failure.message}</em>
                </div>
              </div>
            ))}
          </div>
        </div>

        <footer className="dialog__footer">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
          >
            {t.importDialog.cancel}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={selected.size === 0}
            onClick={() => onConfirm([...selected])}
          >
            {t.importDialog.confirm(selected.size)}
          </button>
        </footer>
      </section>
    </div>
  );
}

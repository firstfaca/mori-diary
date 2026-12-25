import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Files, X } from "lucide-react";
import type { ImportFailure, ImportPreview } from "../domain/diary";
import { formatWrittenAt } from "../lib/dates";
import { entryExcerpt } from "../lib/text";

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
              <h2 id="import-dialog-title">批量导入预览</h2>
              <p>找到 {previews.length} 个日记文件，原始 TXT 不会被修改</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭导入预览"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content">
          <dl className="import-details">
            <div>
              <dt>可导入</dt>
              <dd>{importable.length} 篇</dd>
            </div>
            <div>
              <dt>已选择</dt>
              <dd>{selected.size} 篇</dd>
            </div>
            <div>
              <dt>重复 / 警告</dt>
              <dd>
                {duplicateCount} / {warningCount}
              </dd>
            </div>
          </dl>

          {duplicateCount > 0 && (
            <div className="notice notice--warning">
              <AlertCircle size={17} />
              {duplicateCount} 个重复内容或日期已自动跳过。
            </div>
          )}

          {importable.length > 0 && (
            <div className="notice notice--success">
              <CheckCircle2 size={17} />
              日期、写作时间和编码已解析；下方标题仅为正文摘要，导入后标题保持为空。
            </div>
          )}

          <div className="batch-import-list" aria-label="待导入日记">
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
                      <strong>{preview.suggestedTitle || "无标题日记"}</strong>
                      <span>
                        {preview.entryDate}
                        {preview.writtenAt
                          ? ` · 落笔 ${formatWrittenAt(preview.writtenAt)}`
                          : ""}
                      </span>
                    </div>
                    <p>{preview.relativePath}</p>
                    {entryExcerpt(preview.bodyMd) !== preview.suggestedTitle && (
                      <small>{entryExcerpt(preview.bodyMd)}</small>
                    )}
                    {preview.duplicateEntryId && (
                      <em>重复内容或日期，已跳过</em>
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
            取消
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={selected.size === 0}
            onClick={() => onConfirm([...selected])}
          >
            导入选中的 {selected.size} 篇
          </button>
        </footer>
      </section>
    </div>
  );
}

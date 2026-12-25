import { useEffect, useMemo, useState } from "react";
import { History, RotateCcw, X } from "lucide-react";
import type { EntryRevision } from "../domain/diary";
import { formatFullDateTime } from "../lib/dates";
import { computeLineDiff } from "../lib/diff";
import { countCharacters } from "../lib/text";
import { useI18n } from "../i18n";

interface RevisionDrawerProps {
  open: boolean;
  revisions: EntryRevision[];
  isLoading: boolean;
  currentTitle: string;
  currentBody: string;
  onRestore: (revision: EntryRevision) => void;
  onClose: () => void;
}

export function RevisionDrawer({
  open,
  revisions,
  isLoading,
  currentTitle,
  currentBody,
  onRestore,
  onClose,
}: RevisionDrawerProps) {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    if (open && revisions.length > 0) {
      setSelectedId((prev) =>
        prev && revisions.some((r) => r.id === prev) ? prev : revisions[0].id,
      );
    } else if (!open) {
      setSelectedId(null);
    }
  }, [open, revisions]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  const selected =
    revisions.find((r) => r.id === selectedId) ?? revisions[0] ?? null;

  const diffLines = useMemo(() => {
    if (!selected) {
      return [];
    }
    return computeLineDiff(currentBody, selected.bodyMd);
  }, [currentBody, selected]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        className="revision-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t.revisions.ariaLabel}
      >
        <header className="revision-drawer__header">
          <div>
            <History size={18} />
            <div>
              <h2>{t.revisions.title}</h2>
              <p>{t.revisions.subtitle(revisions.length)}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t.revisions.closeAria}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        {isLoading ? (
          <div className="revision-drawer__empty">{t.revisions.loading}</div>
        ) : revisions.length === 0 ? (
          <div className="revision-drawer__empty">
            <p>{t.revisions.emptyTitle}</p>
            <small>{t.revisions.emptyHint}</small>
          </div>
        ) : (
          <div className="revision-drawer__body">
            <div
              className="revision-list"
              role="listbox"
              aria-label={t.revisions.listAria}
            >
              {revisions.map((rev) => (
                <button
                  type="button"
                  key={rev.id}
                  role="option"
                  aria-selected={selected?.id === rev.id}
                  className={`revision-item ${
                    selected?.id === rev.id ? "is-active" : ""
                  }`}
                  onClick={() => setSelectedId(rev.id)}
                >
                  <strong>{formatFullDateTime(rev.savedAt)}</strong>
                  <span>{t.revisions.charCount(countCharacters(rev.bodyMd))}</span>
                </button>
              ))}
            </div>

            {selected && (
              <div className="revision-diff">
                <div className="revision-diff__header">
                  <div>
                    <strong>{t.revisions.diffTitle}</strong>
                    <span>{t.revisions.diffHint}</span>
                  </div>
                  <button
                    type="button"
                    className="primary-button primary-button--compact"
                    onClick={() => onRestore(selected)}
                  >
                    <RotateCcw size={14} />
                    {t.revisions.restoreButton}
                  </button>
                </div>

                {selected.title !== currentTitle && (
                  <div className="revision-title-diff">
                    <span>{t.revisions.titleChange}</span>
                    <del>{currentTitle || t.revisions.untitled}</del>
                    <span>→</span>
                    <ins>{selected.title || t.revisions.untitled}</ins>
                  </div>
                )}

                <div className="diff-lines">
                  {diffLines.map((line, idx) => (
                    <div
                      key={idx}
                      className={`diff-line diff-line--${line.kind}`}
                    >
                      <span className="diff-line__marker">
                        {line.kind === "added"
                          ? "+"
                          : line.kind === "removed"
                            ? "-"
                            : " "}
                      </span>
                      <span className="diff-line__text">
                        {line.text || "\u00A0"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

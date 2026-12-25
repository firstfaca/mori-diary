import { useEffect, useMemo, useState } from "react";
import { History, RotateCcw, X } from "lucide-react";
import type { EntryRevision } from "../domain/diary";
import { formatFullDateTime } from "../lib/dates";
import { computeLineDiff } from "../lib/diff";
import { countCharacters } from "../lib/text";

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
        aria-label="编辑历史版本"
      >
        <header className="revision-drawer__header">
          <div>
            <History size={18} />
            <div>
              <h2>编辑历史</h2>
              <p>共保留 {revisions.length} 个历史快照（回滚前会自动保存当前版本）</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭历史抽屉"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        {isLoading ? (
          <div className="revision-drawer__empty">正在加载历史快照…</div>
        ) : revisions.length === 0 ? (
          <div className="revision-drawer__empty">
            <p>这篇日记还没有历史修订记录。</p>
            <small>每次修改间隔超过 5 分钟时，系统会自动留存一份历史快照。</small>
          </div>
        ) : (
          <div className="revision-drawer__body">
            <div className="revision-list" role="listbox" aria-label="快照列表">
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
                  <span>{countCharacters(rev.bodyMd)} 字</span>
                </button>
              ))}
            </div>

            {selected && (
              <div className="revision-diff">
                <div className="revision-diff__header">
                  <div>
                    <strong>与当前内容的差异</strong>
                    <span>
                      绿底为该历史版本内容，红底为当前版本独有内容
                    </span>
                  </div>
                  <button
                    type="button"
                    className="primary-button primary-button--compact"
                    onClick={() => onRestore(selected)}
                  >
                    <RotateCcw size={14} />
                    恢复此版本
                  </button>
                </div>

                {selected.title !== currentTitle && (
                  <div className="revision-title-diff">
                    <span>标题变更：</span>
                    <del>{currentTitle || "（无标题）"}</del>
                    <span>→</span>
                    <ins>{selected.title || "（无标题）"}</ins>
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

import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  Download,
  FileDown,
  Heart,
  History,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EntryDraft } from "../domain/diary";
import { appendOrReplaceTrailingTimestamp } from "../domain/diaryText";
import type { SaveState } from "../hooks/useAutoSave";
import {
  formatEntryDate,
  formatUpdatedAt,
  formatWrittenAt,
} from "../lib/dates";
import { MarkdownView, highlightText } from "../lib/markdown";
import { countCharacters, normalizeTags } from "../lib/text";

export type { SaveState };

interface EditorProps {
  draft: EntryDraft | null;
  isTrash: boolean;
  isEditing: boolean;
  isFocusMode: boolean;
  isLoadingEntry: boolean;
  saveState: SaveState;
  lastSavedAt: string | null;
  highlightQuery: string;
  onChange: (draft: EntryDraft, options?: { immediate?: boolean }) => void;
  onEditingChange: (isEditing: boolean, draftToSave?: EntryDraft) => void;
  onToggleFocusMode: () => void;
  onOpenRevisions: () => void;
  onExportSingle: (format: "md" | "txt") => void;
  onExportSinglePdf: () => void;
  onSave: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onPermanentlyDelete: () => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
}

export function Editor({
  draft,
  isTrash,
  isEditing,
  isFocusMode,
  isLoadingEntry,
  saveState,
  lastSavedAt,
  highlightQuery,
  onChange,
  onEditingChange,
  onToggleFocusMode,
  onOpenRevisions,
  onExportSingle,
  onExportSinglePdf,
  onSave,
  onDelete,
  onRestore,
  onPermanentlyDelete,
  onCompositionStart,
  onCompositionEnd,
}: EditorProps) {
  const [tagText, setTagText] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setTagText(draft?.tags.join(", ") ?? "");
  }, [draft?.id]);

  useEffect(() => {
    if (!draft) {
      return;
    }
    const normalizedLocal = normalizeTags(tagText).join(",");
    const normalizedDraft = draft.tags.join(",");
    if (normalizedLocal !== normalizedDraft) {
      setTagText(draft.tags.join(", "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.tags]);

  useEffect(() => {
    if (!exportMenuOpen) {
      return;
    }
    function handleOutside(event: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [exportMenuOpen]);

  useEffect(() => {
    if (isEditing && !isTrash && bodyTextareaRef.current) {
      bodyTextareaRef.current.focus();
    }
  }, [isEditing, isTrash, draft?.id]);

  if (isLoadingEntry && !draft) {
    return (
      <main className="editor editor--empty" aria-busy="true">
        <div className="empty-editor">
          <span className="empty-editor__mark">M</span>
          <h2>正在打开日记…</h2>
        </div>
      </main>
    );
  }

  if (!draft) {
    return (
      <main className="editor editor--empty">
        <div className="empty-editor">
          <span className="empty-editor__mark">M</span>
          <h2>选择一篇日记</h2>
          <p>或者按 Ctrl + N，给今天留下一点文字。</p>
        </div>
      </main>
    );
  }

  const isReadOnly = isTrash || !isEditing;
  const charCount = countCharacters(draft.bodyMd);

  const saveLabel =
    saveState === "saving"
      ? "正在保存…"
      : saveState === "dirty"
        ? "未保存"
        : saveState === "error"
          ? "保存失败 · 点击重试"
          : lastSavedAt
            ? `已保存 ${formatUpdatedAt(lastSavedAt)}`
            : "已保存";

  function handleBodyKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Tab" &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      const target = event.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextBody = `${draft!.bodyMd.slice(0, start)}  ${draft!.bodyMd.slice(end)}`;
      onChange({ ...draft!, bodyMd: nextBody });
      window.requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  }

  function handleInsertTimestamp() {
    if (!draft || isReadOnly) {
      return;
    }
    const nextBody = appendOrReplaceTrailingTimestamp(draft.bodyMd);
    onChange({ ...draft, bodyMd: nextBody });
  }

  function handleTagInputChange(nextText: string) {
    setTagText(nextText);
    if (!draft) {
      return;
    }
    onChange({ ...draft, tags: normalizeTags(nextText) });
  }

  return (
    <main
      className={`editor ${isReadOnly ? "editor--readonly" : ""} ${
        isFocusMode ? "editor--focus" : ""
      }`}
      aria-label="日记编辑器"
    >
      <header className="editor__toolbar">
        <div className="editor__toolbar-left">
          <button
            type="button"
            className={`save-status save-status--${saveState}`}
            onClick={() => {
              if (saveState === "error" || saveState === "dirty") {
                onSave();
              }
            }}
            disabled={saveState === "saved" || saveState === "saving"}
            title={
              saveState === "error"
                ? "点击立即重试保存"
                : saveState === "dirty"
                  ? "按 Ctrl+S 可立即保存"
                  : undefined
            }
          >
            {saveState === "saving" ? (
              <Save size={14} />
            ) : saveState === "error" ? (
              <AlertCircle size={14} />
            ) : saveState === "dirty" ? (
              <span className="save-dot" aria-hidden="true" />
            ) : (
              <Check size={14} />
            )}
            {saveLabel}
          </button>

          {!isTrash && (
            <div className="editor-mode" role="group" aria-label="浏览和编辑模式">
              <button
                type="button"
                className={!isEditing ? "is-active" : ""}
                aria-pressed={!isEditing}
                onClick={() =>
                  onEditingChange(false, {
                    ...draft,
                    tags: normalizeTags(tagText),
                  })
                }
              >
                <BookOpen size={14} />
                浏览
              </button>
              <button
                type="button"
                className={isEditing ? "is-active" : ""}
                aria-pressed={isEditing}
                onClick={() => onEditingChange(true)}
              >
                <Pencil size={14} />
                编辑
              </button>
            </div>
          )}
        </div>

        <div className="editor__actions">
          {!isTrash && (
            <>
              {isEditing && (
                <button
                  type="button"
                  className="icon-button"
                  title="插入或更新当前落笔时间 (Ctrl+Shift+T)"
                  aria-label="插入落笔时间"
                  onClick={handleInsertTimestamp}
                >
                  <Clock3 size={17} />
                </button>
              )}
              <button
                type="button"
                className={`icon-button ${draft.isFavorite ? "is-favorite" : ""}`}
                title={draft.isFavorite ? "取消收藏" : "收藏"}
                aria-label={draft.isFavorite ? "取消收藏" : "收藏"}
                onClick={() =>
                  onChange(
                    { ...draft, isFavorite: !draft.isFavorite },
                    { immediate: true },
                  )
                }
              >
                <Heart
                  size={17}
                  fill={draft.isFavorite ? "currentColor" : "none"}
                />
              </button>
              <button
                type="button"
                className="icon-button"
                title="查看编辑历史版本"
                aria-label="编辑历史"
                onClick={onOpenRevisions}
              >
                <History size={17} />
              </button>
              <div className="menu-anchor" ref={exportMenuRef}>
                <button
                  type="button"
                  className="icon-button"
                  title="导出当前日记"
                  aria-label="导出当前日记"
                  aria-expanded={exportMenuOpen}
                  onClick={() => setExportMenuOpen((v) => !v)}
                >
                  <Download size={17} />
                </button>
                {exportMenuOpen && (
                  <div className="popover-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportSinglePdf();
                      }}
                    >
                      <FileDown size={14} />
                      导出 PDF (.pdf)
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportSingle("md");
                      }}
                    >
                      导出 Markdown (.md)
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportSingle("txt");
                      }}
                    >
                      导出纯文本 (.txt)
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="icon-button"
                title={
                  isFocusMode ? "退出专注模式 (Ctrl+\\)" : "专注模式 (Ctrl+\\)"
                }
                aria-label={isFocusMode ? "退出专注模式" : "专注模式"}
                onClick={onToggleFocusMode}
              >
                {isFocusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
              {isEditing && (
                <button
                  type="button"
                  className="icon-button"
                  title="立即保存 (Ctrl+S)"
                  aria-label="立即保存"
                  onClick={onSave}
                >
                  <Save size={17} />
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                title="移到回收站"
                aria-label="移到回收站"
                onClick={onDelete}
              >
                <Trash2 size={17} />
              </button>
            </>
          )}
          {isTrash && (
            <>
              <button type="button" className="text-button" onClick={onRestore}>
                <RotateCcw size={16} />
                恢复
              </button>
              <button
                type="button"
                className="text-button text-button--danger"
                onClick={onPermanentlyDelete}
              >
                <Trash2 size={16} />
                永久删除
              </button>
            </>
          )}
        </div>
      </header>

      <div className="editor__content">
        <div className="editor__date-row">
          {isReadOnly ? (
            <div className="editor__readonly-date">
              <CalendarDays size={15} />
              <span>{formatEntryDate(draft.entryDate, true)}</span>
            </div>
          ) : (
            <label>
              <CalendarDays size={15} />
              <span className="sr-only">日记日期</span>
              <input
                type="date"
                value={draft.entryDate}
                onChange={(event) =>
                  onChange({ ...draft, entryDate: event.target.value })
                }
              />
            </label>
          )}
          <div className="editor__date-meta">
            {draft.writtenAt && (
              <time dateTime={draft.writtenAt}>
                <Clock3 size={13} />
                落笔 {formatWrittenAt(draft.writtenAt)}
              </time>
            )}
            <span>{charCount.toLocaleString("zh-CN")} 字</span>
          </div>
        </div>

        {isReadOnly ? (
          <>
            {draft.title.trim() && (
              <h1 className="editor__readonly-title">
                {highlightText(draft.title, highlightQuery)}
              </h1>
            )}
            {draft.tags.length > 0 && (
              <div className="editor__readonly-meta">
                {draft.tags.map((tag) => (
                  <span key={tag} className="meta-badge meta-badge--tag">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
            <article
              className="editor__reading-pane"
              aria-label="日记正文"
              onDoubleClick={() => {
                if (!isTrash) {
                  onEditingChange(true);
                }
              }}
              title={isTrash ? undefined : "双击可快速进入编辑模式"}
            >
              <MarkdownView
                content={draft.bodyMd}
                highlightQuery={highlightQuery}
              />
            </article>
          </>
        ) : (
          <>
            <input
              className="editor__title"
              value={draft.title}
              onChange={(event) =>
                onChange({ ...draft, title: event.target.value })
              }
              onCompositionStart={onCompositionStart}
              onCompositionEnd={onCompositionEnd}
              placeholder="标题（可选）"
              aria-label="日记标题"
            />

            <div className="editor__metadata">
              <label className="tag-input">
                <span>标签</span>
                <input
                  value={tagText}
                  onChange={(event) => handleTagInputChange(event.target.value)}
                  onBlur={() => setTagText(normalizeTags(tagText).join(", "))}
                  placeholder="日常, 阅读（逗号分隔）"
                  aria-label="日记标签"
                />
              </label>
            </div>

            <textarea
              ref={bodyTextareaRef}
              className="editor__body"
              value={draft.bodyMd}
              onChange={(event) =>
                onChange({ ...draft, bodyMd: event.target.value })
              }
              onKeyDown={handleBodyKeyDown}
              onCompositionStart={onCompositionStart}
              onCompositionEnd={onCompositionEnd}
              placeholder="今天发生了什么？"
              aria-label="日记正文"
              spellCheck={false}
            />
          </>
        )}
      </div>
    </main>
  );
}

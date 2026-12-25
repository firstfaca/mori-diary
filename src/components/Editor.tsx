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
import { useI18n } from "../i18n";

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
  const { locale, t } = useI18n();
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
          <h2>{t.editor.opening}</h2>
        </div>
      </main>
    );
  }

  if (!draft) {
    return (
      <main className="editor editor--empty">
        <div className="empty-editor">
          <span className="empty-editor__mark">M</span>
          <h2>{t.editor.emptyTitle}</h2>
          <p>{t.editor.emptyDesc}</p>
        </div>
      </main>
    );
  }

  const isReadOnly = isTrash || !isEditing;
  const charCount = countCharacters(draft.bodyMd);

  const saveLabel =
    saveState === "saving"
      ? t.editor.saving
      : saveState === "dirty"
        ? t.editor.dirty
        : saveState === "error"
          ? t.editor.saveError
          : lastSavedAt
            ? t.editor.savedAt(formatUpdatedAt(lastSavedAt))
            : t.editor.saved;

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
      aria-label={t.editor.regionLabel}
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
                ? t.editor.retrySaveTitle
                : saveState === "dirty"
                  ? t.editor.saveShortcutTitle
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
            <div
              className="editor-mode"
              role="group"
              aria-label={t.editor.modeGroupAria}
            >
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
                {t.editor.browse}
              </button>
              <button
                type="button"
                className={isEditing ? "is-active" : ""}
                aria-pressed={isEditing}
                onClick={() => onEditingChange(true)}
              >
                <Pencil size={14} />
                {t.editor.edit}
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
                  title={t.editor.insertTimestampTitle}
                  aria-label={t.editor.insertTimestampAria}
                  onClick={handleInsertTimestamp}
                >
                  <Clock3 size={17} />
                </button>
              )}
              <button
                type="button"
                className={`icon-button ${draft.isFavorite ? "is-favorite" : ""}`}
                title={draft.isFavorite ? t.editor.unfavorite : t.editor.favorite}
                aria-label={
                  draft.isFavorite ? t.editor.unfavorite : t.editor.favorite
                }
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
                title={t.editor.revisionsTitle}
                aria-label={t.editor.revisionsAria}
                onClick={onOpenRevisions}
              >
                <History size={17} />
              </button>
              <div className="menu-anchor" ref={exportMenuRef}>
                <button
                  type="button"
                  className="icon-button"
                  title={t.editor.exportTitle}
                  aria-label={t.editor.exportTitle}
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
                      {t.editor.exportPdf}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportSingle("md");
                      }}
                    >
                      {t.editor.exportMd}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportSingle("txt");
                      }}
                    >
                      {t.editor.exportTxt}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="icon-button"
                title={
                  isFocusMode
                    ? t.editor.exitFocusTitle
                    : t.editor.enterFocusTitle
                }
                aria-label={
                  isFocusMode ? t.editor.exitFocusAria : t.editor.enterFocusAria
                }
                onClick={onToggleFocusMode}
              >
                {isFocusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
              {isEditing && (
                <button
                  type="button"
                  className="icon-button"
                  title={t.editor.saveNowTitle}
                  aria-label={t.editor.saveNowAria}
                  onClick={onSave}
                >
                  <Save size={17} />
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                title={t.editor.moveToTrash}
                aria-label={t.editor.moveToTrash}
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
                {t.editor.restore}
              </button>
              <button
                type="button"
                className="text-button text-button--danger"
                onClick={onPermanentlyDelete}
              >
                <Trash2 size={16} />
                {t.editor.deletePermanently}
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
              <span>{formatEntryDate(draft.entryDate, true, locale)}</span>
            </div>
          ) : (
            <label>
              <CalendarDays size={15} />
              <span className="sr-only">{t.editor.entryDateLabel}</span>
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
                {t.editor.writtenAt(formatWrittenAt(draft.writtenAt))}
              </time>
            )}
            <span>{t.editor.charCount(charCount)}</span>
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
              aria-label={t.editor.bodyAria}
              onDoubleClick={() => {
                if (!isTrash) {
                  onEditingChange(true);
                }
              }}
              title={isTrash ? undefined : t.editor.doubleClickHint}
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
              placeholder={t.editor.titlePlaceholder}
              aria-label={t.editor.titleAria}
            />

            <div className="editor__metadata">
              <label className="tag-input">
                <span>{t.editor.tagsLabel}</span>
                <input
                  value={tagText}
                  onChange={(event) => handleTagInputChange(event.target.value)}
                  onBlur={() => setTagText(normalizeTags(tagText).join(", "))}
                  placeholder={t.editor.tagsPlaceholder}
                  aria-label={t.editor.tagsAria}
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
              placeholder={t.editor.bodyPlaceholder}
              aria-label={t.editor.bodyAria}
              spellCheck={false}
            />
          </>
        )}
      </div>
    </main>
  );
}

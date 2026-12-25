import { useCallback, useEffect, useRef, useState } from "react";
import type { AppRepository } from "../data/apiRepository";
import type { AppLocale, DiaryEntry, EntryDraft } from "../domain/diary";
import { getMessages } from "../i18n";
import {
  appendOrReplaceTrailingTimestamp,
  isValidCalendarDateKey,
  writtenAtFromTrailingTimestamp,
} from "../domain/diaryText";
import { normalizeTags } from "../lib/text";

export type SaveState = "saved" | "dirty" | "saving" | "error";

const AUTO_SAVE_DELAY_MS = 2000;

declare global {
  interface Window {
    __moriFlushBeforeClose?: () => Promise<boolean>;
  }
}

export function entryToDraft(entry: DiaryEntry): EntryDraft {
  return {
    id: entry.id,
    entryDate: entry.entryDate,
    writtenAt: entry.writtenAt,
    title: entry.title,
    bodyMd: entry.bodyMd,
    isFavorite: entry.isFavorite,
    tags: [...entry.tags],
  };
}

export function normalizeDraft(draft: EntryDraft): EntryDraft {
  return {
    ...draft,
    writtenAt: isValidCalendarDateKey(draft.entryDate)
      ? writtenAtFromTrailingTimestamp(draft.entryDate, draft.bodyMd)
      : null,
    tags: normalizeTags(draft.tags),
  };
}

export function hasDraftContent(draft: EntryDraft): boolean {
  return Boolean(
    draft.title.trim() ||
      draft.bodyMd.trim() ||
      draft.tags.length > 0 ||
      draft.isFavorite,
  );
}

function areDraftsEqual(left: EntryDraft, right: EntryDraft): boolean {
  const a = normalizeDraft(left);
  const b = normalizeDraft(right);
  return (
    a.id === b.id &&
    a.entryDate === b.entryDate &&
    a.writtenAt === b.writtenAt &&
    a.title === b.title &&
    a.bodyMd === b.bodyMd &&
    a.isFavorite === b.isFavorite &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, idx) => tag === b.tags[idx])
  );
}

interface UseAutoSaveOptions {
  repository: AppRepository;
  selectedEntry: DiaryEntry | null;
  unsavedNewDraft: EntryDraft | null;
  reloadToken: number;
  autoAppendTimestamp: boolean;
  locale: AppLocale;
  activeDates: Set<string>;
  onSaved: (entry: DiaryEntry, wasCreated: boolean) => void;
  onToast: (message: string) => void;
}

export function useAutoSave({
  repository,
  selectedEntry,
  unsavedNewDraft,
  reloadToken,
  autoAppendTimestamp,
  locale,
  activeDates,
  onSaved,
  onToast,
}: UseAutoSaveOptions) {
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const latestDraftRef = useRef<EntryDraft | null>(null);
  const persistedEntryRef = useRef<DiaryEntry | null>(null);
  const isPersistedRef = useRef<boolean>(false);
  const isComposingRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const needsResaveRef = useRef<boolean>(false);

  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const activeDatesRef = useRef(activeDates);
  activeDatesRef.current = activeDates;
  const autoAppendRef = useRef(autoAppendTimestamp);
  autoAppendRef.current = autoAppendTimestamp;
  const localeRef = useRef(locale);
  localeRef.current = locale;

  const targetId = unsavedNewDraft?.id ?? selectedEntry?.id ?? null;

  // Only reset draft when switching to a different entry or on explicit external reload (revision restore / DB switch)
  useEffect(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (unsavedNewDraft) {
      const next = normalizeDraft(unsavedNewDraft);
      setDraft(next);
      latestDraftRef.current = next;
      persistedEntryRef.current = null;
      isPersistedRef.current = false;
      setSaveState("saved");
      setLastSavedAt(null);
      return;
    }

    if (selectedEntry) {
      const next = entryToDraft(selectedEntry);
      setDraft(next);
      latestDraftRef.current = next;
      persistedEntryRef.current = selectedEntry;
      isPersistedRef.current = true;
      setSaveState("saved");
      setLastSavedAt(selectedEntry.updatedAt);
      return;
    }

    setDraft(null);
    latestDraftRef.current = null;
    persistedEntryRef.current = null;
    isPersistedRef.current = false;
    setSaveState("saved");
    setLastSavedAt(null);
    // Intentionally keyed on targetId + reloadToken so saving the current entry never wipes continued typing!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, reloadToken]);

  // Keep deletedAt metadata in sync if the selected entry is soft-deleted/restored externally
  useEffect(() => {
    if (
      selectedEntry &&
      persistedEntryRef.current &&
      selectedEntry.id === persistedEntryRef.current.id &&
      selectedEntry.deletedAt !== persistedEntryRef.current.deletedAt
    ) {
      persistedEntryRef.current = selectedEntry;
    }
  }, [selectedEntry]);

  const isDirty = useCallback((candidate: EntryDraft | null): boolean => {
    if (!candidate) {
      return false;
    }
    if (!isPersistedRef.current) {
      return hasDraftContent(candidate);
    }
    const persisted = persistedEntryRef.current;
    if (!persisted || persisted.deletedAt) {
      return false;
    }
    return !areDraftsEqual(entryToDraft(persisted), candidate);
  }, []);

  const performSingleSave = useCallback(
    async (keepalive = false): Promise<boolean> => {
      const current = latestDraftRef.current;
      if (!current) {
        return true;
      }

      let normalized = normalizeDraft(current);

      if (!isValidCalendarDateKey(normalized.entryDate)) {
        setSaveState("error");
        onToastRef.current(getMessages(localeRef.current).toasts.invalidDate);
        return false;
      }

      if (!isPersistedRef.current) {
        if (!hasDraftContent(normalized)) {
          setSaveState("saved");
          return true;
        }
        if (
          autoAppendRef.current &&
          normalized.bodyMd.trim() &&
          !normalized.writtenAt
        ) {
          const stampedBody = appendOrReplaceTrailingTimestamp(
            normalized.bodyMd,
          );
          normalized = normalizeDraft({ ...normalized, bodyMd: stampedBody });
          // Update visible draft only if user hasn't typed further while we prepared
          if (
            latestDraftRef.current &&
            areDraftsEqual(latestDraftRef.current, current)
          ) {
            setDraft(normalized);
            latestDraftRef.current = normalized;
          }
        }
        const now = new Date().toISOString();
        const newEntry: DiaryEntry = {
          ...normalized,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          importFingerprint: null,
        };
        setSaveState("saving");
        try {
          if (keepalive && repository.createKeepalive) {
            await repository.createKeepalive(newEntry);
            isPersistedRef.current = true;
            persistedEntryRef.current = newEntry;
            return true;
          }
          const created = await repository.create(newEntry);
          isPersistedRef.current = true;
          persistedEntryRef.current = created;
          setLastSavedAt(created.updatedAt);
          onSavedRef.current(created, true);

          if (
            latestDraftRef.current &&
            latestDraftRef.current.id === created.id &&
            areDraftsEqual(latestDraftRef.current, normalized)
          ) {
            setSaveState("saved");
          } else {
            setSaveState("dirty");
            needsResaveRef.current = true;
          }
          return true;
        } catch (error) {
          setSaveState("error");
          const msgs = getMessages(localeRef.current).toasts;
          if (
            error instanceof Error &&
            error.message === "ENTRY_DATE_EXISTS"
          ) {
            onToastRef.current(msgs.duplicateDate);
          } else {
            onToastRef.current(msgs.createEntryFailed);
          }
          return false;
        }
      }

      const persisted = persistedEntryRef.current;
      if (!persisted || persisted.deletedAt) {
        setSaveState("saved");
        return true;
      }
      if (areDraftsEqual(entryToDraft(persisted), normalized)) {
        setSaveState("saved");
        return true;
      }

      setSaveState("saving");
      try {
        if (keepalive && repository.saveKeepalive) {
          await repository.saveKeepalive(normalized);
          return true;
        }
        const saved = await repository.save(normalized);
        persistedEntryRef.current = saved;
        setLastSavedAt(saved.updatedAt);
        onSavedRef.current(saved, false);

        // NEVER overwrite latestDraftRef if user typed more characters while save was in flight!
        if (
          latestDraftRef.current &&
          latestDraftRef.current.id === saved.id &&
          areDraftsEqual(latestDraftRef.current, normalized)
        ) {
          setSaveState("saved");
        } else {
          setSaveState("dirty");
          needsResaveRef.current = true;
        }
        return true;
      } catch (error) {
        setSaveState("error");
        const msgs = getMessages(localeRef.current).toasts;
        if (error instanceof Error && error.message === "ENTRY_DATE_EXISTS") {
          onToastRef.current(msgs.duplicateDate);
        } else {
          onToastRef.current(msgs.autoSaveFailed);
        }
        return false;
      }
    },
    [repository],
  );

  const flush = useCallback(
    async (options?: {
      keepalive?: boolean;
      overrideDraft?: EntryDraft;
    }): Promise<boolean> => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (options?.overrideDraft) {
        const normalized = normalizeDraft(options.overrideDraft);
        latestDraftRef.current = normalized;
        setDraft(normalized);
      }

      if (inFlightRef.current) {
        needsResaveRef.current = true;
        await inFlightRef.current;
        if (needsResaveRef.current) {
          needsResaveRef.current = false;
          return flush({ keepalive: options?.keepalive });
        }
        return true;
      }

      const task = (async () => {
        let ok = await performSingleSave(options?.keepalive);
        while (ok && needsResaveRef.current) {
          needsResaveRef.current = false;
          ok = await performSingleSave(options?.keepalive);
        }
        return ok;
      })();

      inFlightRef.current = task;
      try {
        return await task;
      } finally {
        inFlightRef.current = null;
      }
    },
    [performSingleSave],
  );

  const scheduleAutoSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (isComposingRef.current) {
      return;
    }
    if (!isDirty(latestDraftRef.current)) {
      setSaveState("saved");
      return;
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (!isComposingRef.current) {
        void flush();
      }
    }, AUTO_SAVE_DELAY_MS);
  }, [flush, isDirty]);

  const updateDraft = useCallback(
    (nextRaw: EntryDraft, options?: { immediate?: boolean }) => {
      const prev = latestDraftRef.current;
      // Only run date collision check when the user actually changed entryDate
      if (
        prev &&
        nextRaw.entryDate !== prev.entryDate &&
        nextRaw.entryDate &&
        isValidCalendarDateKey(nextRaw.entryDate)
      ) {
        const persistedDate = persistedEntryRef.current?.entryDate;
        if (
          nextRaw.entryDate !== persistedDate &&
          activeDatesRef.current.has(nextRaw.entryDate)
        ) {
          onToastRef.current("这一天已经有一篇日记，不能重复选择。");
          return;
        }
      }

      const normalized = normalizeDraft(nextRaw);
      latestDraftRef.current = normalized;
      setDraft(normalized);

      if (isDirty(normalized)) {
        setSaveState("dirty");
        if (options?.immediate) {
          void flush();
        } else {
          scheduleAutoSave();
        }
      } else {
        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        setSaveState("saved");
      }
    },
    [flush, isDirty, scheduleAutoSave],
  );

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const handleCompositionEnd = useCallback(() => {
    isComposingRef.current = false;
    scheduleAutoSave();
  }, [scheduleAutoSave]);

  // Register Electron close-flush hook + browser visibilitychange & beforeunload
  useEffect(() => {
    window.__moriFlushBeforeClose = async () => {
      if (isDirty(latestDraftRef.current) || inFlightRef.current) {
        await flush();
      }
      return true;
    };

    function handleVisibilityChange() {
      if (
        document.visibilityState === "hidden" &&
        isDirty(latestDraftRef.current)
      ) {
        void flush({ keepalive: true });
      }
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (isDirty(latestDraftRef.current)) {
        void flush({ keepalive: true });
        event.preventDefault();
        event.returnValue = "";
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      delete window.__moriFlushBeforeClose;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [flush, isDirty]);

  return {
    draft,
    saveState,
    lastSavedAt,
    isPersisted: isPersistedRef.current,
    updateDraft,
    flush,
    handleCompositionStart,
    handleCompositionEnd,
    hasUnsavedChanges: () => isDirty(latestDraftRef.current),
  };
}

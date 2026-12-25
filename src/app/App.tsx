import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiDiaryRepository,
  type AppRepository,
  type RuntimeStorageInfo,
} from "../data/apiRepository";
import {
  type BackupInfo,
  type DiaryEntry,
  type DiaryEntrySummary,
  type DiaryImportItem,
  type DiaryStatistics,
  type EntryDraft,
  type EntryFilter,
  type EntryRevision,
  type ImportFailure,
  type ImportPreview,
  type LibraryMeta,
  type OnThisDayItem,
  type PdfExportRequest,
  type UpdateStatus,
} from "../domain/diary";
import {
  appendOrReplaceTrailingTimestamp,
  buildEntryExcerpt,
} from "../domain/diaryText";
import { BackupDialog } from "../components/BackupDialog";
import {
  ConfirmDialog,
  type ConfirmDialogState,
} from "../components/ConfirmDialog";
import { Editor } from "../components/Editor";
import { EntryList } from "../components/EntryList";
import { ImportDialog } from "../components/ImportDialog";
import { OnThisDayView } from "../components/OnThisDayView";
import { RevisionDrawer } from "../components/RevisionDrawer";
import { SettingsDialog } from "../components/SettingsDialog";
import { Sidebar, type AppView } from "../components/Sidebar";
import { StatsPage } from "../components/StatsPage";
import { useAutoSave } from "../hooks/useAutoSave";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useMidnightTick } from "../hooks/useMidnightTick";
import { useThemeAndSettings } from "../hooks/useThemeAndSettings";
import { I18nProvider, getMessages } from "../i18n";
import { downloadTextFile } from "../lib/download";
import { createId } from "../lib/ids";
import { countCharacters } from "../lib/text";
import { previewDiaryFiles } from "../lib/txtImporter";

export type { AppRepository };

const defaultRepository = new ApiDiaryRepository();

const emptyMeta: LibraryMeta = {
  counts: { all: 0, today: 0, favorites: 0, trash: 0 },
  totalCharacterCount: 0,
  tags: [],
  entryDates: [],
  availableYears: [],
};

interface AppProps {
  repository?: AppRepository;
}

export function App({ repository = defaultRepository }: AppProps) {
  const today = useMidnightTick();
  const {
    settings,
    effectiveTheme,
    hydrateFromServer,
    updateSettings,
    cycleTheme,
    toggleLocale,
  } = useThemeAndSettings(repository);
  const t = useMemo(() => getMessages(settings.locale), [settings.locale]);
  const tRef = useRef(t);
  tRef.current = t;

  const [meta, setMeta] = useState<LibraryMeta>(emptyMeta);
  const [summaries, setSummaries] = useState<DiaryEntrySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<DiaryEntry | null>(null);
  const [unsavedNewDraft, setUnsavedNewDraft] = useState<EntryDraft | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [view, setView] = useState<AppView>("diary");
  const [filter, setFilter] = useState<EntryFilter>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [sortMode, setSortMode] = useState<"date" | "relevance">("date");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingEntry, setIsLoadingEntry] = useState(false);
  const [storageInfo, setStorageInfo] = useState<RuntimeStorageInfo | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [onThisDayItems, setOnThisDayItems] = useState<OnThisDayItem[]>([]);
  const [isLoadingOnThisDay, setIsLoadingOnThisDay] = useState(false);

  const [statistics, setStatistics] = useState<DiaryStatistics | null>(null);
  const [statisticsError, setStatisticsError] = useState<string | null>(null);
  const [isStatisticsLoading, setIsStatisticsLoading] = useState(false);
  const [statisticsRange, setStatisticsRange] = useState({
    startDate: "",
    endDate: "",
  });
  const [writingTimeRange, setWritingTimeRange] = useState({
    start: "21:00",
    end: "03:00",
  });

  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisions, setRevisions] = useState<EntryRevision[]>([]);
  const [isLoadingRevisions, setIsLoadingRevisions] = useState(false);

  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const [importPreviews, setImportPreviews] = useState<ImportPreview[]>([]);
  const [importFailures, setImportFailures] = useState<ImportFailure[]>([]);

  const txtInputRef = useRef<HTMLInputElement>(null);
  const listRequestIdRef = useRef(0);
  const entryRequestIdRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const entryDatesSet = useMemo(
    () => new Set(meta.entryDates),
    [meta.entryDates],
  );

  const refreshMetaAndOnThisDay = useCallback(async () => {
    const [nextMeta, nextOnThisDay] = await Promise.all([
      repository.getLibraryMeta(today),
      repository.getOnThisDay(today),
    ]);
    setMeta(nextMeta);
    setOnThisDayItems(nextOnThisDay);
    return nextMeta;
  }, [repository, today]);

  const fetchSummaries = useCallback(
    async (
      targetFilter: EntryFilter,
      targetQuery: string,
      targetYear: number | null,
      targetSort: "date" | "relevance",
    ): Promise<DiaryEntrySummary[]> => {
      const requestId = ++listRequestIdRef.current;
      setIsLoadingList(true);
      try {
        const list = await repository.listSummaries({
          kind: targetFilter.kind,
          date: targetFilter.kind === "date" ? targetFilter.date : undefined,
          tag: targetFilter.kind === "tag" ? targetFilter.tag : undefined,
          q: targetQuery.trim() || undefined,
          year:
            targetFilter.kind !== "date" && targetFilter.kind !== "today"
              ? (targetYear ?? undefined)
              : undefined,
          sort: targetQuery.trim() ? targetSort : "date",
        });
        if (requestId === listRequestIdRef.current) {
          setSummaries(list);
        }
        return list;
      } finally {
        if (requestId === listRequestIdRef.current) {
          setIsLoadingList(false);
        }
      }
    },
    [repository],
  );

  const loadFullEntry = useCallback(
    async (id: string | null) => {
      const requestId = ++entryRequestIdRef.current;
      if (!id) {
        setSelectedEntry(null);
        setIsLoadingEntry(false);
        return null;
      }
      setIsLoadingEntry(true);
      try {
        const full = await repository.getById(id);
        if (requestId === entryRequestIdRef.current) {
          setSelectedEntry(full);
        }
        return full;
      } catch {
        if (requestId === entryRequestIdRef.current) {
          setSelectedEntry(null);
        }
        return null;
      } finally {
        if (requestId === entryRequestIdRef.current) {
          setIsLoadingEntry(false);
        }
      }
    },
    [repository],
  );

  const handleEntrySaved = useCallback(
    (saved: DiaryEntry, wasCreated: boolean) => {
      setSelectedEntry(saved);
      if (wasCreated) {
        setUnsavedNewDraft(null);
        setSelectedId(saved.id);
      }

      const summary = toEntrySummary(saved);
      setSummaries((current) => {
        const idx = current.findIndex((item) => item.id === saved.id);
        if (idx >= 0) {
          const next = [...current];
          next[idx] = { ...summary, matchSnippet: current[idx].matchSnippet };
          return next.sort(compareSummariesByDate);
        }
        return [summary, ...current].sort(compareSummariesByDate);
      });

      void refreshMetaAndOnThisDay().catch(() => {});
    },
    [refreshMetaAndOnThisDay],
  );

  const {
    draft,
    saveState,
    lastSavedAt,
    updateDraft,
    flush: flushAutoSave,
    handleCompositionStart,
    handleCompositionEnd,
  } = useAutoSave({
    repository,
    selectedEntry,
    unsavedNewDraft,
    reloadToken,
    autoAppendTimestamp: settings.autoAppendTimestamp,
    locale: settings.locale,
    activeDates: entryDatesSet,
    onSaved: handleEntrySaved,
    onToast: showToast,
  });

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      let lastError: unknown;

      for (let attempt = 0; attempt < 8 && !cancelled; attempt += 1) {
        try {
          const [info, nextMeta, initialSummaries, nextOnThisDay] =
            await Promise.all([
              repository.getStorageInfo(),
              repository.getLibraryMeta(today),
              repository.listSummaries({ kind: "all" }),
              repository.getOnThisDay(today),
              hydrateFromServer(),
            ]);

          if (cancelled) {
            return;
          }

          setStorageInfo(info);
          setStorageError(null);
          setMeta(nextMeta);
          setSummaries(initialSummaries);
          setOnThisDayItems(nextOnThisDay);
          setIsLoadingList(false);

          const initialId = initialSummaries[0]?.id ?? null;
          setSelectedId(initialId);
          if (initialId) {
            await loadFullEntry(initialId);
          }
          if (!cancelled) {
            setIsInitializing(false);
          }
          return;
        } catch (error) {
          lastError = error;
          await delay(250 * (attempt + 1));
        }
      }

      if (!cancelled) {
        setIsInitializing(false);
        setIsLoadingList(false);
        setStorageError(
          lastError instanceof Error
            ? lastError.message
            : tRef.current.toasts.storageConnectFailed,
        );
      }
    }

    void initialize();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repository]);

  useEffect(() => {
    if (isInitializing || storageError) {
      return;
    }
    void refreshMetaAndOnThisDay().catch(() => {});
  }, [today, isInitializing, storageError, refreshMetaAndOnThisDay]);

  useEffect(() => {
    if (!query.trim()) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (isInitializing || storageError) {
      return;
    }
    void fetchSummaries(
      filter,
      debouncedQuery,
      selectedYear,
      sortMode,
    ).catch(() => {});
  }, [
    isInitializing,
    storageError,
    filter,
    debouncedQuery,
    selectedYear,
    sortMode,
    fetchSummaries,
  ]);

  useEffect(() => {
    if (view !== "stats" || isInitializing) {
      return;
    }
    let cancelled = false;
    setIsStatisticsLoading(true);
    setStatisticsError(null);
    void repository
      .getStatistics({
        startDate: statisticsRange.startDate || null,
        endDate: statisticsRange.endDate || null,
      })
      .then((nextStats) => {
        if (!cancelled) {
          setStatistics(nextStats);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStatisticsError(
            error instanceof Error
              ? error.message
              : tRef.current.toasts.statsLoadFailed,
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsStatisticsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    view,
    statisticsRange,
    meta.totalCharacterCount,
    meta.counts.all,
    repository,
    isInitializing,
  ]);

  useEffect(() => {
    if (view !== "on-this-day" || isInitializing) {
      return;
    }
    let cancelled = false;
    setIsLoadingOnThisDay(true);
    void repository
      .getOnThisDay(today)
      .then((items) => {
        if (!cancelled) {
          setOnThisDayItems(items);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsLoadingOnThisDay(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [view, today, repository, isInitializing]);

  useEffect(() => {
    txtInputRef.current?.setAttribute("webkitdirectory", "");
    txtInputRef.current?.setAttribute("directory", "");
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (isInitializing || storageError || !repository.getUpdateStatus) {
      return;
    }
    let cancelled = false;
    const fetchStatus = () => {
      void repository
        .getUpdateStatus?.()
        .then((status) => {
          if (!cancelled) {
            setUpdateStatus(status);
          }
        })
        .catch(() => {});
    };
    fetchStatus();
    // Re-poll once after startup background update check completes (~5.5s)
    const timer = window.setTimeout(fetchStatus, 5500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isInitializing, storageError, repository]);

  useEffect(() => {
    if (
      !repository.getUpdateStatus ||
      (updateStatus?.state !== "downloading" &&
        updateStatus?.state !== "checking")
    ) {
      return;
    }
    let cancelled = false;
    const interval = window.setInterval(() => {
      void repository
        .getUpdateStatus?.()
        .then((status) => {
          if (!cancelled) {
            setUpdateStatus(status);
          }
        })
        .catch(() => {});
    }, 450);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [repository, updateStatus?.state]);

  const reloadCurrentView = useCallback(
    async (preferredId?: string | null) => {
      const [nextSummaries] = await Promise.all([
        fetchSummaries(filter, debouncedQuery, selectedYear, sortMode),
        refreshMetaAndOnThisDay(),
      ]);
      const targetId =
        preferredId && nextSummaries.some((item) => item.id === preferredId)
          ? preferredId
          : (nextSummaries[0]?.id ?? null);
      setUnsavedNewDraft(null);
      setSelectedId(targetId);
      await loadFullEntry(targetId);
      setReloadToken((t) => t + 1);
    },
    [
      debouncedQuery,
      fetchSummaries,
      filter,
      loadFullEntry,
      refreshMetaAndOnThisDay,
      selectedYear,
      sortMode,
    ],
  );

  const handleNew = useCallback(async () => {
    await flushAutoSave();
    setRevisionsOpen(false);
    setView("diary");

    try {
      const todayMatches = await repository.listSummaries({
        kind: "date",
        date: today,
      });
      if (todayMatches.length > 0) {
        const existing = todayMatches[0];
        setUnsavedNewDraft(null);
        setFilter({ kind: "all" });
        setQuery("");
        setDebouncedQuery("");
        setSelectedYear(null);
        setSelectedId(existing.id);
        setEditingEntryId(existing.id);
        await loadFullEntry(existing.id);
        showToast(tRef.current.toasts.todayExistsOpened);
        return;
      }

      const newDraft: EntryDraft = {
        id: createId(),
        entryDate: today,
        writtenAt: null,
        title: "",
        bodyMd: "",
        isFavorite: false,
        tags: [],
      };
      setFilter({ kind: "all" });
      setQuery("");
      setDebouncedQuery("");
      setSelectedYear(null);
      setSelectedEntry(null);
      setSelectedId(newDraft.id);
      setUnsavedNewDraft(newDraft);
      setEditingEntryId(newDraft.id);
    } catch {
      showToast(tRef.current.toasts.createFailed);
    }
  }, [flushAutoSave, loadFullEntry, repository, showToast, today]);

  const handleSelect = useCallback(
    async (id: string) => {
      if (id === selectedId && !unsavedNewDraft) {
        return;
      }
      await flushAutoSave();
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      setRevisionsOpen(false);
      setSelectedId(id);
      await loadFullEntry(id);
    },
    [flushAutoSave, loadFullEntry, selectedId, unsavedNewDraft],
  );

  const handleViewChange = useCallback(
    async (nextView: AppView) => {
      await flushAutoSave();
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      setRevisionsOpen(false);
      setIsFocusMode(false);
      setView(nextView);
    },
    [flushAutoSave],
  );

  const handleFilterChange = useCallback(
    async (nextFilter: EntryFilter) => {
      await flushAutoSave();
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      setRevisionsOpen(false);
      setView("diary");
      setFilter(nextFilter);

      try {
        const nextList = await fetchSummaries(
          nextFilter,
          debouncedQuery,
          selectedYear,
          sortMode,
        );
        const firstId = nextList[0]?.id ?? null;
        setSelectedId(firstId);
        await loadFullEntry(firstId);
      } catch {
        showToast(tRef.current.toasts.listLoadFailed);
      }
    },
    [
      debouncedQuery,
      fetchSummaries,
      flushAutoSave,
      loadFullEntry,
      selectedYear,
      showToast,
      sortMode,
    ],
  );

  const handleJumpToDate = useCallback(
    async (date: string) => {
      await flushAutoSave();
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      setRevisionsOpen(false);
      setView("diary");
      setQuery("");
      setDebouncedQuery("");
      setSelectedYear(null);
      const nextFilter: EntryFilter = { kind: "date", date };
      setFilter(nextFilter);
      const [y, m] = date.split("-").map(Number);
      setCalendarMonth(new Date(y, (m || 1) - 1, 1));

      try {
        const list = await fetchSummaries(nextFilter, "", null, "date");
        const targetId = list[0]?.id ?? null;
        setSelectedId(targetId);
        await loadFullEntry(targetId);
      } catch {
        showToast(tRef.current.toasts.openDateFailed);
      }
    },
    [fetchSummaries, flushAutoSave, loadFullEntry, showToast],
  );

  const handleRandomEntry = useCallback(async () => {
    await flushAutoSave();
    try {
      const random = await repository.getRandomEntry(selectedId ?? undefined);
      if (!random) {
        showToast(tRef.current.toasts.noRandomEntries);
        return;
      }
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      setRevisionsOpen(false);
      setView("diary");
      setFilter({ kind: "all" });
      setQuery("");
      setDebouncedQuery("");
      setSelectedYear(null);
      setSelectedId(random.id);
      const [y, m] = random.entryDate.split("-").map(Number);
      setCalendarMonth(new Date(y, (m || 1) - 1, 1));
      await loadFullEntry(random.id);
      showToast(tRef.current.toasts.randomOpened(random.entryDate));
    } catch {
      showToast(tRef.current.toasts.randomFailed);
    }
  }, [flushAutoSave, loadFullEntry, repository, selectedId, showToast]);

  const handleEditingChange = useCallback(
    async (nextIsEditing: boolean, draftToSave?: EntryDraft) => {
      if (!nextIsEditing) {
        await flushAutoSave({ overrideDraft: draftToSave });
        setEditingEntryId(null);
        if (unsavedNewDraft && !selectedEntry) {
          setUnsavedNewDraft(null);
          const fallbackId = summaries[0]?.id ?? null;
          setSelectedId(fallbackId);
          if (fallbackId) {
            await loadFullEntry(fallbackId);
          }
        }
        return;
      }
      const activeId = unsavedNewDraft?.id ?? selectedId;
      if (activeId && !selectedEntry?.deletedAt) {
        setEditingEntryId(activeId);
      }
    },
    [
      flushAutoSave,
      loadFullEntry,
      selectedEntry,
      selectedId,
      summaries,
      unsavedNewDraft,
    ],
  );

  const handleDelete = useCallback(async () => {
    if (unsavedNewDraft && !selectedEntry) {
      setUnsavedNewDraft(null);
      setEditingEntryId(null);
      const nextId = summaries[0]?.id ?? null;
      setSelectedId(nextId);
      await loadFullEntry(nextId);
      return;
    }
    if (!selectedId) {
      return;
    }
    await flushAutoSave();
    try {
      setEditingEntryId(null);
      setRevisionsOpen(false);
      await repository.softDelete(selectedId);
      showToast(tRef.current.toasts.movedToTrash);
      await reloadCurrentView(null);
    } catch {
      showToast(tRef.current.toasts.moveToTrashFailed);
    }
  }, [
    flushAutoSave,
    loadFullEntry,
    reloadCurrentView,
    repository,
    selectedEntry,
    selectedId,
    showToast,
    summaries,
    unsavedNewDraft,
  ]);

  const handleRestore = useCallback(async () => {
    if (!selectedId) {
      return;
    }
    try {
      await repository.restore(selectedId);
      setEditingEntryId(null);
      setFilter({ kind: "all" });
      showToast(tRef.current.toasts.restored);
      const [nextList] = await Promise.all([
        fetchSummaries({ kind: "all" }, "", null, "date"),
        refreshMetaAndOnThisDay(),
      ]);
      const target = nextList.some((e) => e.id === selectedId)
        ? selectedId
        : (nextList[0]?.id ?? null);
      setSelectedId(target);
      await loadFullEntry(target);
      setReloadToken((t) => t + 1);
    } catch (error) {
      if (error instanceof Error && error.message === "ENTRY_DATE_EXISTS") {
        showToast(tRef.current.toasts.restoreConflict);
      } else {
        showToast(tRef.current.toasts.restoreFailed);
      }
    }
  }, [
    fetchSummaries,
    loadFullEntry,
    refreshMetaAndOnThisDay,
    repository,
    selectedId,
    showToast,
  ]);

  const handlePermanentlyDelete = useCallback(() => {
    if (!selectedId) {
      return;
    }
    const targetId = selectedId;
    const msgs = tRef.current.toasts;
    setConfirmState({
      title: msgs.permDeleteTitle,
      message: msgs.permDeleteMessage,
      confirmLabel: msgs.permDeleteConfirm,
      danger: true,
      onConfirm: async () => {
        try {
          await repository.permanentlyDelete(targetId);
          setEditingEntryId(null);
          showToast(tRef.current.toasts.permDeleted);
          await reloadCurrentView(null);
        } catch {
          showToast(tRef.current.toasts.permDeleteFailed);
        }
      },
    });
  }, [reloadCurrentView, repository, selectedId, showToast]);

  const handleOpenRevisions = useCallback(async () => {
    if (!selectedEntry) {
      showToast(tRef.current.toasts.noRevisionsUnsaved);
      return;
    }
    await flushAutoSave();
    setRevisionsOpen(true);
    setIsLoadingRevisions(true);
    try {
      const list = await repository.listRevisions(selectedEntry.id);
      setRevisions(list);
    } catch {
      showToast(tRef.current.toasts.revisionsLoadFailed);
      setRevisions([]);
    } finally {
      setIsLoadingRevisions(false);
    }
  }, [flushAutoSave, repository, selectedEntry, showToast]);

  const handleRestoreRevision = useCallback(
    (revision: EntryRevision) => {
      if (!selectedEntry) {
        return;
      }
      const msgs = tRef.current.toasts;
      setConfirmState({
        title: msgs.restoreRevTitle,
        message: msgs.restoreRevMessage,
        confirmLabel: msgs.restoreRevConfirm,
        onConfirm: async () => {
          try {
            const restored = await repository.restoreRevision(
              selectedEntry.id,
              revision.id,
            );
            setSelectedEntry(restored);
            setReloadToken((t) => t + 1);
            setRevisionsOpen(false);
            handleEntrySaved(restored, false);
            showToast(tRef.current.toasts.revRestored);
          } catch {
            showToast(tRef.current.toasts.revRestoreFailed);
          }
        },
      });
    },
    [handleEntrySaved, repository, selectedEntry, showToast],
  );

  const handleExportSingle = useCallback(
    async (format: "md" | "txt") => {
      if (!selectedId || (unsavedNewDraft && !selectedEntry)) {
        showToast(tRef.current.toasts.saveBeforeExport);
        return;
      }
      await flushAutoSave();
      try {
        const result = await repository.exportSingleEntry(selectedId, format);
        downloadTextFile(result.fileName, result.content, result.mimeType);
        showToast(tRef.current.toasts.exportedFile(result.fileName));
      } catch {
        showToast(tRef.current.toasts.exportSingleFailed);
      }
    },
    [
      flushAutoSave,
      repository,
      selectedEntry,
      selectedId,
      showToast,
      unsavedNewDraft,
    ],
  );

  const handleExportPdf = useCallback(
    async (request: Partial<PdfExportRequest>) => {
      await flushAutoSave();
      if (!repository.exportPdf) {
        window.print();
        return;
      }
      setIsBackupBusy(true);
      try {
        const result = await repository.exportPdf(request);
        if (result.cancelled) {
          return;
        }
        if (result.filePath) {
          showToast(
            tRef.current.toasts.exportedPdf(
              result.exportedCount ?? 1,
              result.filePath,
            ),
          );
          return;
        }
        if (result.html) {
          openHtmlForBrowserPrint(result.html);
          showToast(tRef.current.toasts.openedPrintPreview);
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "NO_ENTRIES_TO_EXPORT"
        ) {
          showToast(tRef.current.toasts.pdfNoEntries);
        } else if (
          error instanceof Error &&
          error.message === "INVALID_DATE_RANGE"
        ) {
          showToast(tRef.current.toasts.pdfInvalidRange);
        } else {
          showToast(tRef.current.toasts.pdfExportFailed);
        }
      } finally {
        setIsBackupBusy(false);
      }
    },
    [flushAutoSave, repository, showToast],
  );

  const handleExportSinglePdf = useCallback(() => {
    if (!selectedId || (unsavedNewDraft && !selectedEntry)) {
      showToast(tRef.current.toasts.saveBeforeExportPdf);
      return;
    }
    void handleExportPdf({ entryId: selectedId });
  }, [handleExportPdf, selectedEntry, selectedId, showToast, unsavedNewDraft]);

  const loadBackups = useCallback(async () => {
    setIsLoadingBackups(true);
    try {
      const list = await repository.listBackups();
      setBackups(list);
    } catch {
      setBackups([]);
    } finally {
      setIsLoadingBackups(false);
    }
  }, [repository]);

  const handleOpenBackupCenter = useCallback(async () => {
    await flushAutoSave();
    setBackupDialogOpen(true);
    await loadBackups();
  }, [flushAutoSave, loadBackups]);

  const handleCreateManualSnapshot = useCallback(async () => {
    setIsBackupBusy(true);
    try {
      await flushAutoSave();
      const backupPath = await repository.createDatabaseBackup("manual");
      await loadBackups();
      showToast(
        tRef.current.toasts.snapshotCreated(
          backupPath.split(/[\\/]/).at(-1) ?? backupPath,
        ),
      );
    } catch {
      showToast(tRef.current.toasts.snapshotCreateFailed);
    } finally {
      setIsBackupBusy(false);
    }
  }, [flushAutoSave, loadBackups, repository, showToast]);

  const handleRestoreSnapshot = useCallback(
    (backup: BackupInfo) => {
      if (!repository.restoreFromBackup) {
        showToast(tRef.current.toasts.snapshotRestoreUnavailable);
        return;
      }
      const msgs = tRef.current.toasts;
      setConfirmState({
        title: msgs.restoreSnapTitle,
        message: msgs.restoreSnapMessage(backup.fileName),
        confirmLabel: msgs.restoreSnapConfirm,
        danger: true,
        onConfirm: async () => {
          setIsBackupBusy(true);
          try {
            const result = await repository.restoreFromBackup!(backup.fileName);
            setStorageInfo(result.info);
            setBackupDialogOpen(false);
            setFilter({ kind: "all" });
            setQuery("");
            setDebouncedQuery("");
            await reloadCurrentView(null);
            showToast(tRef.current.toasts.snapRestored);
          } catch (error) {
            showToast(
              tRef.current.toasts.snapRestoreFailed(
                error instanceof Error ? error.message : undefined,
              ),
            );
          } finally {
            setIsBackupBusy(false);
          }
        },
      });
    },
    [reloadCurrentView, repository, showToast],
  );

  const handleExportDirectory = useCallback(
    async (format: "md" | "txt") => {
      if (!repository.exportDirectory) {
        showToast(tRef.current.toasts.exportDirUnavailable);
        return;
      }
      setIsBackupBusy(true);
      try {
        await flushAutoSave();
        const result = await repository.exportDirectory(format);
        if (!result.cancelled) {
          showToast(
            tRef.current.toasts.exportedDir(
              result.exportedCount ?? 0,
              result.outputDirectory ?? "",
            ),
          );
        }
      } catch {
        showToast(tRef.current.toasts.exportDirFailed);
      } finally {
        setIsBackupBusy(false);
      }
    },
    [flushAutoSave, repository, showToast],
  );

  const handleTxtFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList) {
        return;
      }
      const files = [...fileList];
      try {
        const existingSummaries = await repository.listSummaries({
          kind: "all",
        });
        const result = await previewDiaryFiles(files, existingSummaries);
        if (result.previews.length === 0 && result.failures.length === 0) {
          showToast(tRef.current.toasts.noTxtFound);
          return;
        }
        setImportPreviews(result.previews);
        setImportFailures(result.failures);
      } catch {
        showToast(tRef.current.toasts.readDirFailed);
      } finally {
        if (txtInputRef.current) {
          txtInputRef.current.value = "";
        }
      }
    },
    [repository, showToast],
  );

  const handleImportConfirm = useCallback(
    async (fingerprints: string[]) => {
      const selectedFingerprints = new Set(fingerprints);
      const selectedPreviews = importPreviews.filter(
        (preview) =>
          selectedFingerprints.has(preview.fingerprint) &&
          !preview.duplicateEntryId &&
          preview.bodyMd,
      );
      if (selectedPreviews.length === 0) {
        return;
      }
      const now = new Date().toISOString();
      const importedItems: DiaryImportItem[] = selectedPreviews.map(
        (preview) => ({
          entry: {
            id: createId(),
            entryDate: preview.entryDate,
            writtenAt: preview.writtenAt,
            title: "",
            bodyMd: preview.bodyMd,
            isFavorite: false,
            tags: [tRef.current.toasts.importedTag],
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            importFingerprint: preview.fingerprint,
          },
          source: {
            relativePath: preview.relativePath,
            modifiedAt: preview.modifiedAt,
            byteLength: preview.byteLength,
          },
        }),
      );

      try {
        const result = await repository.importMany(importedItems);
        setImportPreviews([]);
        setImportFailures([]);
        setFilter({ kind: "all" });
        setEditingEntryId(null);
        showToast(
          tRef.current.toasts.importDone(result.imported, result.skipped),
        );
        setStorageInfo(await repository.getStorageInfo());
        await reloadCurrentView(importedItems[0]?.entry.id ?? null);
      } catch {
        showToast(tRef.current.toasts.importTxFailed);
      }
    },
    [importPreviews, reloadCurrentView, repository, showToast],
  );

  const handleOpenDatabase = useCallback(async () => {
    if (!repository.openDatabase) {
      showToast(tRef.current.toasts.openDbUnavailable);
      return;
    }
    await flushAutoSave();
    try {
      const info = await repository.openDatabase();
      if (!info) {
        return;
      }
      setStorageInfo(info);
      setStorageError(null);
      setSettingsDialogOpen(false);
      setQuery("");
      setDebouncedQuery("");
      setSelectedYear(null);
      setFilter({ kind: "all" });
      setView("diary");
      setEditingEntryId(null);
      setStatistics(null);
      setStatisticsError(null);
      await hydrateFromServer();
      await reloadCurrentView(null);
      showToast(tRef.current.toasts.openedDb(info.databasePath));
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : tRef.current.toasts.openDbFailed,
      );
    }
  }, [flushAutoSave, hydrateFromServer, reloadCurrentView, repository, showToast]);

  const handleOpenDefaultDatabase = useCallback(async () => {
    if (!repository.openDefaultDatabase) {
      return;
    }
    await flushAutoSave();
    try {
      const info = await repository.openDefaultDatabase();
      setStorageInfo(info);
      setSettingsDialogOpen(false);
      setFilter({ kind: "all" });
      setView("diary");
      await hydrateFromServer();
      await reloadCurrentView(null);
      showToast(tRef.current.toasts.backToDefaultDb);
    } catch {
      showToast(tRef.current.toasts.backToDefaultDbFailed);
    }
  }, [flushAutoSave, hydrateFromServer, reloadCurrentView, repository, showToast]);

  const handleOpenDataFolder = useCallback(async () => {
    if (!repository.openDataFolder) {
      showToast(tRef.current.toasts.openFolderUnavailable);
      return;
    }
    try {
      await repository.openDataFolder();
    } catch {
      showToast(tRef.current.toasts.openFolderFailed);
    }
  }, [repository, showToast]);

  const handleChangeDataDirectory = useCallback(() => {
    if (!repository.changeDataDirectory) {
      showToast(tRef.current.toasts.changeDirUnavailable);
      return;
    }
    const msgs = tRef.current.toasts;
    setConfirmState({
      title: msgs.changeDirTitle,
      message: msgs.changeDirMessage,
      confirmLabel: msgs.changeDirConfirm,
      onConfirm: async () => {
        await flushAutoSave();
        try {
          const result = await repository.changeDataDirectory!();
          if (result.cancelled || !result.info) {
            return;
          }
          setStorageInfo(result.info);
          setStorageError(null);
          setSettingsDialogOpen(false);
          setQuery("");
          setDebouncedQuery("");
          setSelectedYear(null);
          setFilter({ kind: "all" });
          setView("diary");
          setEditingEntryId(null);
          setStatistics(null);
          setStatisticsError(null);
          await hydrateFromServer();
          await reloadCurrentView(null);
          if (result.migrated) {
            showToast(
              tRef.current.toasts.changeDirMigrated(
                result.dataRoot ?? result.info.databasePath,
                result.copiedBackups ?? 0,
              ),
            );
          } else {
            showToast(
              tRef.current.toasts.changeDirSwitched(
                result.dataRoot ?? result.info.databasePath,
              ),
            );
          }
        } catch (error) {
          if (
            error instanceof Error &&
            error.message === "CANNOT_USE_INSTALL_DIR"
          ) {
            showToast(tRef.current.toasts.changeDirBlockedInstallDir);
          } else {
            showToast(
              tRef.current.toasts.changeDirFailed(
                error instanceof Error ? error.message : undefined,
              ),
            );
          }
        }
      },
    });
  }, [flushAutoSave, hydrateFromServer, reloadCurrentView, repository, showToast]);

  const handleCheckUpdates = useCallback(async () => {
    if (!repository.checkForUpdates) {
      return;
    }
    setUpdateStatus((prev) =>
      prev ? { ...prev, state: "checking", error: null } : prev,
    );
    try {
      const next = await repository.checkForUpdates();
      setUpdateStatus(next);
    } catch (error) {
      setUpdateStatus((prev) =>
        prev
          ? {
              ...prev,
              state: "error",
              error: error instanceof Error ? error.message : "CHECK_FAILED",
            }
          : prev,
      );
    }
  }, [repository]);

  const handleDownloadUpdate = useCallback(async () => {
    if (!repository.downloadUpdate) {
      return;
    }
    try {
      const next = await repository.downloadUpdate();
      setUpdateStatus(next);
    } catch (error) {
      setUpdateStatus((prev) =>
        prev
          ? {
              ...prev,
              state: "error",
              error: error instanceof Error ? error.message : "DOWNLOAD_FAILED",
            }
          : prev,
      );
    }
  }, [repository]);

  const handleInstallUpdate = useCallback(async () => {
    if (!repository.installUpdate) {
      return;
    }
    await flushAutoSave();
    try {
      const result = await repository.installUpdate();
      if (result.action === "installer") {
        showToast(tRef.current.toasts.updateLaunchingInstaller);
      } else if (result.action === "reveal") {
        showToast(tRef.current.toasts.updateRevealedPortable);
      }
    } catch {
      showToast(tRef.current.toasts.updateInstallFailed);
    }
  }, [flushAutoSave, repository, showToast]);

  const handleOpenReleases = useCallback(async () => {
    if (repository.openReleasesPage) {
      try {
        await repository.openReleasesPage();
        return;
      } catch {
        // fallback to window.open
      }
    }
    window.open(
      updateStatus?.releaseUrl ||
        "https://github.com/firstfaca/mori-diary/releases",
      "_blank",
      "noopener,noreferrer",
    );
  }, [repository, updateStatus?.releaseUrl]);

  const handleRenameTag = useCallback(
    (tag: string) => {
      const msgs = tRef.current.toasts;
      setConfirmState({
        title: msgs.renameTagTitle(tag),
        message: msgs.renameTagMessage,
        confirmLabel: msgs.renameTagConfirm,
        inputInitialValue: tag,
        inputPlaceholder: msgs.renameTagPlaceholder,
        onConfirm: async (newName) => {
          if (!newName || newName === tag) {
            return;
          }
          try {
            await repository.renameTag(tag, newName);
            if (filter.kind === "tag" && filter.tag === tag) {
              setFilter({ kind: "tag", tag: newName });
            }
            await reloadCurrentView(selectedId);
            showToast(tRef.current.toasts.tagRenamed(newName));
          } catch {
            showToast(tRef.current.toasts.tagRenameFailed);
          }
        },
      });
    },
    [filter, reloadCurrentView, repository, selectedId, showToast],
  );

  const handleDeleteTag = useCallback(
    (tag: string) => {
      const msgs = tRef.current.toasts;
      setConfirmState({
        title: msgs.deleteTagTitle(tag),
        message: msgs.deleteTagMessage,
        confirmLabel: msgs.deleteTagConfirm,
        danger: true,
        onConfirm: async () => {
          try {
            await repository.deleteTag(tag);
            if (filter.kind === "tag" && filter.tag === tag) {
              setFilter({ kind: "all" });
            }
            await reloadCurrentView(selectedId);
            showToast(tRef.current.toasts.tagDeleted(tag));
          } catch {
            showToast(tRef.current.toasts.tagDeleteFailed);
          }
        },
      });
    },
    [filter, reloadCurrentView, repository, selectedId, showToast],
  );

  const stepEntry = useCallback(
    (delta: number) => {
      if (view !== "diary" || summaries.length === 0) {
        return;
      }
      const currentIdx = summaries.findIndex((item) => item.id === selectedId);
      const nextIdx =
        currentIdx < 0
          ? 0
          : Math.max(0, Math.min(summaries.length - 1, currentIdx + delta));
      const target = summaries[nextIdx];
      if (target && target.id !== selectedId) {
        void handleSelect(target.id);
      }
    },
    [handleSelect, selectedId, summaries, view],
  );

  useKeyboardShortcuts({
    onNew: () => void handleNew(),
    onSave: () => void flushAutoSave(),
    onFocusSearch: () => {
      if (view !== "diary") {
        setView("diary");
      }
      setIsFocusMode(false);
      window.setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>(
          '[data-testid="search-input"]',
        );
        input?.focus();
        input?.select();
      }, 20);
    },
    onToggleEdit: () => {
      if (view !== "diary" || !draft || selectedEntry?.deletedAt) {
        return;
      }
      const currentlyEditing = editingEntryId === draft.id;
      void handleEditingChange(!currentlyEditing);
    },
    onToggleFocusMode: () => {
      if (view === "diary") {
        setIsFocusMode((prev) => !prev);
      }
    },
    onInsertTimestamp: () => {
      if (
        view !== "diary" ||
        !draft ||
        editingEntryId !== draft.id ||
        selectedEntry?.deletedAt
      ) {
        return;
      }
      updateDraft({
        ...draft,
        bodyMd: appendOrReplaceTrailingTimestamp(draft.bodyMd),
      });
    },
    onPrevEntry: () => stepEntry(-1),
    onNextEntry: () => stepEntry(1),
    onEscape: () => {
      if (confirmState) {
        setConfirmState(null);
      } else if (revisionsOpen) {
        setRevisionsOpen(false);
      } else if (backupDialogOpen) {
        setBackupDialogOpen(false);
      } else if (settingsDialogOpen) {
        setSettingsDialogOpen(false);
      } else if (importPreviews.length > 0 || importFailures.length > 0) {
        setImportPreviews([]);
        setImportFailures([]);
      } else if (isFocusMode) {
        setIsFocusMode(false);
      } else if (editingEntryId) {
        void handleEditingChange(false);
      } else if (query) {
        setQuery("");
      }
    },
  });

  const handleTriggerImport = useCallback(() => {
    txtInputRef.current?.click();
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsDialogOpen(true);
    if (repository.getUpdateStatus) {
      void repository
        .getUpdateStatus()
        .then(setUpdateStatus)
        .catch(() => {});
    }
  }, [repository]);

  const handleCloseMobile = useCallback(() => {
    setMobileNavOpen(false);
  }, []);

  const handleToggleMobile = useCallback(() => {
    setMobileNavOpen((prev) => !prev);
  }, []);

  const isDesktopRuntime = Boolean(
    storageInfo?.isDesktop ||
      (typeof document !== "undefined" &&
        document.querySelector('meta[name="mori-token"]')),
  );

  return (
    <I18nProvider locale={settings.locale}>
    <div className={`app-shell ${isFocusMode ? "app-shell--focus" : ""}`}>
      {!isFocusMode && (
        <Sidebar
          view={view}
          filter={filter}
          tags={meta.tags}
          counts={meta.counts}
          onThisDayCount={onThisDayItems.length}
          totalCharacterCount={meta.totalCharacterCount}
          month={calendarMonth}
          todayKey={today}
          entryDates={entryDatesSet}
          availableYears={meta.availableYears}
          effectiveTheme={effectiveTheme}
          storageInfo={storageInfo}
          availableUpdateVersion={
            updateStatus &&
            (updateStatus.state === "available" ||
              updateStatus.state === "downloaded")
              ? updateStatus.latestVersion
              : null
          }
          mobileOpen={mobileNavOpen}
          onCloseMobile={handleCloseMobile}
          onViewChange={(nextView) => void handleViewChange(nextView)}
          onFilterChange={(nextFilter) => void handleFilterChange(nextFilter)}
          onMonthChange={setCalendarMonth}
          onNew={() => void handleNew()}
          onImport={handleTriggerImport}
          onOpenBackupCenter={() => void handleOpenBackupCenter()}
          onOpenSettings={handleOpenSettings}
          onRenameTag={handleRenameTag}
          onDeleteTag={handleDeleteTag}
          onThemeToggle={cycleTheme}
          onLocaleToggle={toggleLocale}
        />
      )}

      {view === "diary" ? (
        <>
          {!isFocusMode && (
            <EntryList
              entries={summaries}
              filter={filter}
              query={query}
              selectedId={selectedId}
              availableYears={meta.availableYears}
              selectedYear={selectedYear}
              sortMode={sortMode}
              isLoading={isInitializing || isLoadingList}
              onQueryChange={setQuery}
              onYearChange={setSelectedYear}
              onSortModeChange={setSortMode}
              onSelect={(id) => void handleSelect(id)}
              onRandomEntry={() => void handleRandomEntry()}
              onToggleMobileNav={handleToggleMobile}
            />
          )}
          <Editor
            draft={draft}
            isTrash={Boolean(selectedEntry?.deletedAt)}
            isEditing={Boolean(draft && editingEntryId === draft.id)}
            isFocusMode={isFocusMode}
            isLoadingEntry={isInitializing || isLoadingEntry}
            saveState={saveState}
            lastSavedAt={lastSavedAt}
            highlightQuery={debouncedQuery}
            onChange={updateDraft}
            onEditingChange={(nextIsEditing, draftToSave) =>
              void handleEditingChange(nextIsEditing, draftToSave)
            }
            onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
            onOpenRevisions={() => void handleOpenRevisions()}
            onExportSingle={(format) => void handleExportSingle(format)}
            onExportSinglePdf={handleExportSinglePdf}
            onSave={() => void flushAutoSave()}
            onDelete={() => void handleDelete()}
            onRestore={() => void handleRestore()}
            onPermanentlyDelete={handlePermanentlyDelete}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
        </>
      ) : view === "on-this-day" ? (
        <OnThisDayView
          todayKey={today}
          items={onThisDayItems}
          isLoading={isLoadingOnThisDay}
          onSelectDate={(date) => void handleJumpToDate(date)}
          onRandomEntry={() => void handleRandomEntry()}
          onToggleMobileNav={handleToggleMobile}
        />
      ) : (
        <StatsPage
          statistics={statistics}
          isLoading={isStatisticsLoading}
          error={statisticsError}
          range={statisticsRange}
          writingTimeRange={writingTimeRange}
          onRangeChange={setStatisticsRange}
          onWritingTimeRangeChange={setWritingTimeRange}
          onSelectDate={(date) => void handleJumpToDate(date)}
          onToggleMobileNav={handleToggleMobile}
        />
      )}

      <input
        ref={txtInputRef}
        className="sr-only"
        type="file"
        accept=".txt,text/plain"
        multiple
        aria-label={t.toasts.chooseDirAria}
        onChange={(event) => void handleTxtFiles(event.target.files)}
      />

      {(importPreviews.length > 0 || importFailures.length > 0) && (
        <ImportDialog
          previews={importPreviews}
          failures={importFailures}
          onConfirm={(fingerprints) => void handleImportConfirm(fingerprints)}
          onClose={() => {
            setImportPreviews([]);
            setImportFailures([]);
          }}
        />
      )}

      <RevisionDrawer
        open={revisionsOpen}
        revisions={revisions}
        isLoading={isLoadingRevisions}
        currentTitle={draft?.title ?? ""}
        currentBody={draft?.bodyMd ?? ""}
        onRestore={handleRestoreRevision}
        onClose={() => setRevisionsOpen(false)}
      />

      <BackupDialog
        open={backupDialogOpen}
        backups={backups}
        availableYears={meta.availableYears}
        isLoading={isLoadingBackups}
        isBusy={isBackupBusy}
        storageInfo={storageInfo}
        canExportDirectory={Boolean(
          repository.exportDirectory && isDesktopRuntime,
        )}
        canRestoreSnapshot={Boolean(repository.restoreFromBackup)}
        onCreateSnapshot={() => void handleCreateManualSnapshot()}
        onRestoreSnapshot={handleRestoreSnapshot}
        onExportDirectory={(format) => void handleExportDirectory(format)}
        onExportPdfBook={(request) => void handleExportPdf(request)}
        onClose={() => setBackupDialogOpen(false)}
      />

      <SettingsDialog
        open={settingsDialogOpen}
        settings={settings}
        storageInfo={storageInfo}
        updateStatus={updateStatus}
        canManageStorage={Boolean(repository.openDatabase && isDesktopRuntime)}
        canCheckUpdates={Boolean(repository.checkForUpdates)}
        onUpdateSettings={(partial) => void updateSettings(partial)}
        onOpenDataFolder={() => void handleOpenDataFolder()}
        onChangeDataDirectory={handleChangeDataDirectory}
        onOpenDatabase={() => void handleOpenDatabase()}
        onOpenDefaultDatabase={() => void handleOpenDefaultDatabase()}
        onCheckUpdates={() => void handleCheckUpdates()}
        onDownloadUpdate={() => void handleDownloadUpdate()}
        onInstallUpdate={() => void handleInstallUpdate()}
        onOpenReleases={() => void handleOpenReleases()}
        onClose={() => setSettingsDialogOpen(false)}
      />

      <ConfirmDialog
        state={confirmState}
        onClose={() => setConfirmState(null)}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {storageError && (
        <div className="storage-error" role="alert">
          <strong>{t.toasts.storageErrorTitle}</strong>
          <span>
            {isDesktopRuntime
              ? t.toasts.storageErrorDesktop(storageError)
              : t.toasts.storageErrorWeb(storageError)}
          </span>
        </div>
      )}
    </div>
    </I18nProvider>
  );
}

function toEntrySummary(entry: DiaryEntry): DiaryEntrySummary {
  return {
    id: entry.id,
    entryDate: entry.entryDate,
    writtenAt: entry.writtenAt,
    title: entry.title,
    excerpt: buildEntryExcerpt(entry.bodyMd),
    charCount: countCharacters(entry.bodyMd),
    isFavorite: entry.isFavorite,
    tags: [...entry.tags],
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    deletedAt: entry.deletedAt,
    importFingerprint: entry.importFingerprint,
  };
}

function compareSummariesByDate(
  a: DiaryEntrySummary,
  b: DiaryEntrySummary,
): number {
  const byDate = b.entryDate.localeCompare(a.entryDate);
  if (byDate !== 0) {
    return byDate;
  }
  const aTime = a.writtenAt ?? a.updatedAt;
  const bTime = b.writtenAt ?? b.updatedAt;
  return bTime.localeCompare(aTime);
}

function openHtmlForBrowserPrint(html: string): void {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const popup = window.open(url, "_blank");
  if (popup) {
    popup.addEventListener("load", () => {
      popup.print();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  } else {
    URL.revokeObjectURL(url);
    window.print();
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

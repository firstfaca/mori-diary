import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  Heart,
  Menu,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import type { DiaryEntrySummary, EntryFilter } from "../domain/diary";
import {
  formatEntryDateSmart,
  formatUpdatedAt,
  formatWrittenAt,
} from "../lib/dates";
import { highlightText } from "../lib/markdown";
import { useI18n, type AppMessages } from "../i18n";

interface EntryListProps {
  entries: DiaryEntrySummary[];
  filter: EntryFilter;
  query: string;
  selectedId: string | null;
  availableYears: number[];
  selectedYear: number | null;
  sortMode: "date" | "relevance";
  isLoading: boolean;
  onQueryChange: (query: string) => void;
  onYearChange: (year: number | null) => void;
  onSortModeChange: (sort: "date" | "relevance") => void;
  onSelect: (id: string) => void;
  onRandomEntry: () => void;
  onToggleMobileNav?: () => void;
}

const ITEM_HEIGHT = 124;
const OVERSCAN = 6;

function filterTitle(filter: EntryFilter, t: AppMessages): string {
  switch (filter.kind) {
    case "today":
      return t.entryList.filterToday;
    case "favorites":
      return t.entryList.filterFavorites;
    case "trash":
      return t.entryList.filterTrash;
    case "tag":
      return `# ${filter.tag}`;
    case "date":
      return filter.date;
    default:
      return t.entryList.filterAll;
  }
}

export const EntryList = memo(function EntryList({
  entries,
  filter,
  query,
  selectedId,
  availableYears,
  selectedYear,
  sortMode,
  isLoading,
  onQueryChange,
  onYearChange,
  onSortModeChange,
  onSelect,
  onRandomEntry,
  onToggleMobileNav,
}: EntryListProps) {
  const { locale, t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) {
      return;
    }

    const updateHeight = () => {
      setViewportHeight(container.clientHeight);
    };
    updateHeight();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateHeight);
    return () => window.removeEventListener("resize", updateHeight);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [filter, query, selectedYear, sortMode]);

  const currentYear = new Date().getFullYear();

  const { startIndex, endIndex, totalHeight, offsetY } = useMemo(() => {
    const total = entries.length;
    if (total === 0) {
      return { startIndex: 0, endIndex: 0, totalHeight: 0, offsetY: 0 };
    }
    if (viewportHeight <= 0) {
      return {
        startIndex: 0,
        endIndex: Math.min(total, 40),
        totalHeight: total * ITEM_HEIGHT,
        offsetY: 0,
      };
    }
    const start = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - OVERSCAN);
    const visibleCount = Math.ceil(viewportHeight / ITEM_HEIGHT) + OVERSCAN * 2;
    const end = Math.min(total, start + visibleCount);
    return {
      startIndex: start,
      endIndex: end,
      totalHeight: total * ITEM_HEIGHT,
      offsetY: start * ITEM_HEIGHT,
    };
  }, [entries.length, scrollTop, viewportHeight]);

  const visibleSlice = useMemo(
    () => entries.slice(startIndex, endIndex),
    [entries, startIndex, endIndex],
  );

  const showFilterRow =
    filter.kind !== "date" &&
    filter.kind !== "today" &&
    (availableYears.length > 1 || Boolean(query.trim()) || selectedYear !== null);

  return (
    <section className="entry-list-panel" aria-label={t.entryList.regionLabel}>
      <header className="entry-list-panel__header">
        <div className="entry-list-panel__title-group">
          {onToggleMobileNav && (
            <button
              type="button"
              className="icon-button mobile-nav-button"
              aria-label={t.entryList.openMobileNav}
              onClick={onToggleMobileNav}
            >
              <Menu size={18} />
            </button>
          )}
          <div>
            <h1>{filterTitle(filter, t)}</h1>
            <span>{t.entryList.countLabel(entries.length)}</span>
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          title={t.entryList.randomTitle}
          aria-label={t.entryList.randomAria}
          onClick={onRandomEntry}
        >
          <Shuffle size={16} />
        </button>
      </header>

      <label className="search-box">
        <Search size={16} />
        <input
          type="search"
          data-testid="search-input"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t.entryList.searchPlaceholder}
          aria-label={t.entryList.searchAria}
        />
        {query && (
          <button
            type="button"
            aria-label={t.entryList.clearSearchAria}
            onClick={() => onQueryChange("")}
          >
            <X size={15} />
          </button>
        )}
      </label>

      {showFilterRow && (
        <div
          className="entry-list-filters"
          aria-label={t.entryList.filterRowAria}
        >
          {availableYears.length > 1 && (
            <select
              aria-label={t.entryList.filterYearAria}
              value={selectedYear ?? ""}
              onChange={(event) =>
                onYearChange(
                  event.target.value ? Number(event.target.value) : null,
                )
              }
            >
              <option value="">{t.entryList.allYears}</option>
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {t.entryList.yearOption(year)}
                </option>
              ))}
            </select>
          )}
          {query.trim() && (
            <button
              type="button"
              className={`filter-chip ${sortMode === "relevance" ? "is-active" : ""}`}
              title={t.entryList.sortToggleTitle}
              onClick={() =>
                onSortModeChange(sortMode === "date" ? "relevance" : "date")
              }
            >
              <ArrowDownUp size={12} />
              {sortMode === "relevance"
                ? t.entryList.sortRelevance
                : t.entryList.sortDate}
            </button>
          )}
          {selectedYear !== null && (
            <button
              type="button"
              className="filter-chip filter-chip--clear"
              onClick={() => onYearChange(null)}
            >
              {t.entryList.reset}
            </button>
          )}
        </div>
      )}

      <div
        ref={scrollRef}
        className="entry-list"
        data-testid="entry-list"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        {isLoading && entries.length === 0 ? (
          <div className="entry-list-skeleton" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton-card">
                <div className="skeleton-line skeleton-line--short" />
                <div className="skeleton-line skeleton-line--wide" />
                <div className="skeleton-line" />
              </div>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="empty-list">
            <span>{t.entryList.emptyTitle}</span>
            <p>
              {query || selectedYear !== null
                ? t.entryList.emptyFiltered
                : t.entryList.emptyDefault}
            </p>
          </div>
        ) : (
          <div
            className="entry-list__spacer"
            style={{ height: `${totalHeight}px`, position: "relative" }}
          >
            <div
              className="entry-list__window"
              style={{ transform: `translateY(${offsetY}px)` }}
            >
              {visibleSlice.map((entry) => {
                const hasManualTitle = Boolean(entry.title.trim());
                const snippetText =
                  entry.matchSnippet ||
                  entry.excerpt ||
                  t.entryList.noContentExcerpt;

                return (
                  <button
                    type="button"
                    key={entry.id}
                    className={`entry-card ${
                      selectedId === entry.id ? "is-active" : ""
                    }`}
                    onClick={() => onSelect(entry.id)}
                    data-testid={`entry-${entry.id}`}
                  >
                    <div className="entry-card__date">
                      <span className="entry-card__date-label">
                        {formatEntryDateSmart(
                          entry.entryDate,
                          currentYear,
                          locale,
                        )}
                      </span>
                      <div className="entry-card__date-right">
                        {entry.isFavorite && (
                          <Heart
                            size={13}
                            fill="currentColor"
                            className="entry-card__heart"
                            aria-label={t.entryList.favoritedAria}
                          />
                        )}
                        <time dateTime={entry.writtenAt ?? entry.updatedAt}>
                          {entry.writtenAt
                            ? t.entryList.writtenAt(
                                formatWrittenAt(entry.writtenAt),
                              )
                            : t.entryList.editedAt(
                                formatUpdatedAt(entry.updatedAt),
                              )}
                        </time>
                      </div>
                    </div>

                    {hasManualTitle && (
                      <div className="entry-card__title">
                        <strong>{highlightText(entry.title, query)}</strong>
                      </div>
                    )}

                    <p
                      className={
                        hasManualTitle
                          ? "entry-card__excerpt"
                          : "entry-card__excerpt entry-card__excerpt--lead"
                      }
                    >
                      {highlightText(snippetText, query)}
                    </p>

                    <div className="entry-card__meta">
                      <div className="entry-card__tags">
                        {entry.tags.slice(0, 3).map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </div>
                      <div className="entry-card__stats">
                        {entry.charCount > 0 && (
                          <span className="char-pill">
                            {t.entryList.charCount(entry.charCount)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
});

import { memo } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  FileInput,
  Globe,
  HardDrive,
  Heart,
  History,
  Moon,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { EntryFilter, StorageInfo, TagCount } from "../domain/diary";
import { useI18n } from "../i18n";
import { Calendar } from "./Calendar";

export type AppView = "diary" | "stats" | "on-this-day";

interface SidebarProps {
  view: AppView;
  filter: EntryFilter;
  tags: TagCount[];
  counts: {
    all: number;
    today: number;
    favorites: number;
    trash: number;
  };
  onThisDayCount: number;
  totalCharacterCount: number;
  month: Date;
  todayKey: string;
  entryDates: Set<string>;
  availableYears: number[];
  effectiveTheme: "light" | "dark";
  storageInfo: StorageInfo | null;
  availableUpdateVersion?: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onViewChange: (view: AppView) => void;
  onFilterChange: (filter: EntryFilter) => void;
  onMonthChange: (month: Date) => void;
  onNew: () => void;
  onImport: () => void;
  onOpenBackupCenter: () => void;
  onOpenSettings: () => void;
  onRenameTag: (tag: string) => void;
  onDeleteTag: (tag: string) => void;
  onThemeToggle: () => void;
  onLocaleToggle: () => void;
}

function isActive(filter: EntryFilter, kind: EntryFilter["kind"]): boolean {
  return filter.kind === kind;
}

export const Sidebar = memo(function Sidebar({
  view,
  filter,
  tags,
  counts,
  onThisDayCount,
  totalCharacterCount,
  month,
  todayKey,
  entryDates,
  availableYears,
  effectiveTheme,
  storageInfo,
  availableUpdateVersion,
  mobileOpen,
  onCloseMobile,
  onViewChange,
  onFilterChange,
  onMonthChange,
  onNew,
  onImport,
  onOpenBackupCenter,
  onOpenSettings,
  onRenameTag,
  onDeleteTag,
  onThemeToggle,
  onLocaleToggle,
}: SidebarProps) {
  const { t, numberLocale } = useI18n();
  const activeDate = filter.kind === "date" ? filter.date : null;

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-scrim"
          role="presentation"
          onClick={onCloseMobile}
        />
      )}
      <aside className={`sidebar ${mobileOpen ? "is-mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            M
          </div>
          <div className="brand__text">
            <strong>Mori</strong>
            <span>{t.brandTagline}</span>
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="icon-button icon-button--small sidebar__mobile-close"
              aria-label={t.sidebar.closeNav}
              onClick={onCloseMobile}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="primary-button primary-button--wide"
          onClick={() => {
            onCloseMobile();
            onNew();
          }}
          data-testid="new-entry"
        >
          <Plus size={17} />
          <span>{t.sidebar.newEntry}</span>
          <kbd>Ctrl N</kbd>
        </button>

        <nav className="sidebar__nav" aria-label={t.sidebar.navLabel}>
          <button
            type="button"
            className={
              view === "diary" && isActive(filter, "today") ? "is-active" : ""
            }
            onClick={() => {
              onCloseMobile();
              onFilterChange({ kind: "today" });
            }}
          >
            <CalendarDays size={16} />
            <span>{t.sidebar.today}</span>
            <small>{counts.today}</small>
          </button>
          <button
            type="button"
            className={
              view === "diary" && isActive(filter, "all") ? "is-active" : ""
            }
            onClick={() => {
              onCloseMobile();
              onFilterChange({ kind: "all" });
            }}
          >
            <BookOpen size={16} />
            <span>{t.sidebar.all}</span>
            <small>{counts.all.toLocaleString(numberLocale)}</small>
          </button>
          <button
            type="button"
            className={view === "on-this-day" ? "is-active" : ""}
            onClick={() => {
              onCloseMobile();
              onViewChange("on-this-day");
            }}
          >
            <History size={16} />
            <span>{t.sidebar.onThisDay}</span>
            <small>{onThisDayCount}</small>
          </button>
          <button
            type="button"
            className={
              view === "diary" && isActive(filter, "favorites")
                ? "is-active"
                : ""
            }
            onClick={() => {
              onCloseMobile();
              onFilterChange({ kind: "favorites" });
            }}
          >
            <Heart size={16} />
            <span>{t.sidebar.favorites}</span>
            <small>{counts.favorites}</small>
          </button>
          <button
            type="button"
            className={
              view === "diary" && isActive(filter, "trash") ? "is-active" : ""
            }
            onClick={() => {
              onCloseMobile();
              onFilterChange({ kind: "trash" });
            }}
          >
            <Trash2 size={16} />
            <span>{t.sidebar.trash}</span>
            <small>{counts.trash}</small>
          </button>
          <button
            type="button"
            className={view === "stats" ? "is-active" : ""}
            onClick={() => {
              onCloseMobile();
              onViewChange("stats");
            }}
          >
            <BarChart3 size={16} />
            <span>{t.sidebar.stats}</span>
            <small>{totalCharacterCount.toLocaleString(numberLocale)}</small>
          </button>
        </nav>

        <Calendar
          month={month}
          activeDate={activeDate}
          entryDates={entryDates}
          availableYears={availableYears}
          todayKey={todayKey}
          onMonthChange={onMonthChange}
          onDateSelect={(date) => {
            onCloseMobile();
            onFilterChange({ kind: "date", date });
          }}
        />

        <section className="tag-section">
          <div className="sidebar__section-title">
            <span>{t.sidebar.tagsTitle}</span>
            <Tag size={14} />
          </div>
          <div className="tag-section__list">
            {tags.length === 0 ? (
              <p className="sidebar__empty">{t.sidebar.noTags}</p>
            ) : (
              tags.map((tag) => (
                <div
                  key={tag.name}
                  className={`tag-row ${
                    view === "diary" &&
                    filter.kind === "tag" &&
                    filter.tag === tag.name
                      ? "is-active"
                      : ""
                  }`}
                >
                  <button
                    type="button"
                    className="tag-row__main"
                    onClick={() => {
                      onCloseMobile();
                      onFilterChange({ kind: "tag", tag: tag.name });
                    }}
                  >
                    <span className="tag-dot" />
                    <span className="tag-row__name">{tag.name}</span>
                    <small>{tag.count}</small>
                  </button>
                  <div className="tag-row__actions">
                    <button
                      type="button"
                      className="tag-row__action"
                      aria-label={t.sidebar.renameTagAria(tag.name)}
                      title={t.sidebar.renameTagTitle}
                      onClick={() => onRenameTag(tag.name)}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="tag-row__action"
                      aria-label={t.sidebar.deleteTagAria(tag.name)}
                      title={t.sidebar.deleteTagTitle}
                      onClick={() => onDeleteTag(tag.name)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <div className="sidebar__footer">
          <div className="sidebar__tools">
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onImport();
              }}
            >
              <FileInput size={15} />
              <span>{t.sidebar.importTxt}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenBackupCenter();
              }}
            >
              <HardDrive size={15} />
              <span>{t.sidebar.backupExport}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
            >
              <Settings size={15} />
              <span>{t.sidebar.settings}</span>
            </button>
          </div>
          <div className="sidebar__quick-toggles">
            <button
              type="button"
              className="theme-toggle"
              onClick={onThemeToggle}
              aria-label={
                effectiveTheme === "light"
                  ? t.sidebar.switchToDarkAria
                  : t.sidebar.switchToLightAria
              }
            >
              {effectiveTheme === "light" ? <Moon size={15} /> : <Sun size={15} />}
              <span>
                {effectiveTheme === "light"
                  ? t.sidebar.switchToDark
                  : t.sidebar.switchToLight}
              </span>
            </button>
            <button
              type="button"
              className="theme-toggle locale-toggle"
              onClick={onLocaleToggle}
              aria-label={t.sidebar.switchLanguageAria}
              title={t.sidebar.switchLanguageTitle}
              data-testid="locale-toggle"
            >
              <Globe size={15} />
              <span>{t.sidebar.switchLanguageLabel}</span>
            </button>
          </div>
          {availableUpdateVersion && (
            <button
              type="button"
              className="sidebar__update-pill"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
            >
              <Sparkles size={13} />
              <span>{t.sidebar.updateAvailablePill(availableUpdateVersion)}</span>
            </button>
          )}
          <p className="sidebar__status">
            <span>
              {storageInfo
                ? storageInfo.isDefaultDatabase === false
                  ? t.sidebar.statusExternalDb
                  : t.sidebar.statusConnected
                : t.sidebar.statusConnecting}
            </span>
            <span>
              {storageInfo
                ? t.sidebar.statusSummary(counts.all, storageInfo.journalMode)
                : t.sidebar.statusOffline}
            </span>
          </p>
        </div>
      </aside>
    </>
  );
});

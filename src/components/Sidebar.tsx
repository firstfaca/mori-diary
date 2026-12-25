import { memo } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  FileInput,
  HardDrive,
  Heart,
  History,
  Moon,
  Pencil,
  Plus,
  Settings,
  Sun,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { EntryFilter, StorageInfo, TagCount } from "../domain/diary";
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
}: SidebarProps) {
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
            <span>安静地记录生活</span>
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="icon-button icon-button--small sidebar__mobile-close"
              aria-label="关闭侧栏"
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
          <span>写一篇日记</span>
          <kbd>Ctrl N</kbd>
        </button>

        <nav className="sidebar__nav" aria-label="日记分类">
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
            <span>今天</span>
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
            <span>全部日记</span>
            <small>{counts.all.toLocaleString("zh-CN")}</small>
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
            <span>那年今日</span>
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
            <span>收藏</span>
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
            <span>回收站</span>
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
            <span>统计</span>
            <small>{totalCharacterCount.toLocaleString("zh-CN")}</small>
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
            <span>标签</span>
            <Tag size={14} />
          </div>
          <div className="tag-section__list">
            {tags.length === 0 ? (
              <p className="sidebar__empty">还没有标签</p>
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
                      aria-label={`重命名标签 ${tag.name}`}
                      title="重命名标签"
                      onClick={() => onRenameTag(tag.name)}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="tag-row__action"
                      aria-label={`删除标签 ${tag.name}`}
                      title="删除标签"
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
              <span>导入 TXT 目录</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenBackupCenter();
              }}
            >
              <HardDrive size={15} />
              <span>备份与导出</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
            >
              <Settings size={15} />
              <span>偏好与存储设置</span>
            </button>
          </div>
          <button
            type="button"
            className="theme-toggle"
            onClick={onThemeToggle}
            aria-label={
              effectiveTheme === "light" ? "切换深色模式" : "切换浅色模式"
            }
          >
            {effectiveTheme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            <span>{effectiveTheme === "light" ? "深色模式" : "浅色模式"}</span>
          </button>
          <p className="sidebar__status">
            <span>
              {storageInfo
                ? storageInfo.isDefaultDatabase === false
                  ? "外部数据库"
                  : "SQLite 已连接"
                : "正在连接…"}
            </span>
            <span>
              {storageInfo
                ? `${counts.all.toLocaleString("zh-CN")} 篇 · ${storageInfo.journalMode}`
                : "本机离线存储"}
            </span>
          </p>
        </div>
      </aside>
    </>
  );
});

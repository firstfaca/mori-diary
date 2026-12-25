import { CalendarDays, Clock3, History, Menu, Shuffle } from "lucide-react";
import type { OnThisDayItem } from "../domain/diary";
import { formatEntryDate, formatWrittenAt } from "../lib/dates";

interface OnThisDayViewProps {
  todayKey: string;
  items: OnThisDayItem[];
  isLoading: boolean;
  onSelectDate: (date: string) => void;
  onRandomEntry: () => void;
  onToggleMobileNav?: () => void;
}

export function OnThisDayView({
  todayKey,
  items,
  isLoading,
  onSelectDate,
  onRandomEntry,
  onToggleMobileNav,
}: OnThisDayViewProps) {
  const month = Number(todayKey.slice(5, 7));
  const day = Number(todayKey.slice(8, 10));

  return (
    <main className="on-this-day-page" aria-label="那年今日">
      <header className="on-this-day-page__header">
        <div className="on-this-day-page__title-group">
          {onToggleMobileNav && (
            <button
              type="button"
              className="icon-button mobile-nav-button"
              aria-label="打开导航侧栏"
              onClick={onToggleMobileNav}
            >
              <Menu size={18} />
            </button>
          )}
          <div>
            <h1>那年今日</h1>
            <span>
              {month} 月 {day} 日 · 历年今日共留下 {items.length} 篇记忆
            </span>
          </div>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={onRandomEntry}
        >
          <Shuffle size={15} />
          随机重温一篇
        </button>
      </header>

      {isLoading ? (
        <div className="chart-empty">正在翻阅往年今日…</div>
      ) : items.length === 0 ? (
        <div className="on-this-day-empty">
          <span className="empty-editor__mark">
            <History size={24} />
          </span>
          <h2>往年的 {month} 月 {day} 日还没有记录</h2>
          <p>今天写下的文字，会在未来的这一天再次与你重逢。</p>
          <button
            type="button"
            className="secondary-button"
            onClick={onRandomEntry}
          >
            <Shuffle size={15} />
            随便翻开过去某一天
          </button>
        </div>
      ) : (
        <div className="on-this-day-timeline">
          {items.map(({ entry, yearsAgo }) => (
            <button
              type="button"
              key={entry.id}
              className="memory-card"
              onClick={() => onSelectDate(entry.entryDate)}
            >
              <div className="memory-card__badge">
                <strong>{yearsAgo} 年前</strong>
                <span>{entry.entryDate.slice(0, 4)}</span>
              </div>
              <div className="memory-card__body">
                <div className="memory-card__meta">
                  <span>
                    <CalendarDays size={13} />
                    {formatEntryDate(entry.entryDate, true)}
                  </span>
                  {entry.writtenAt && (
                    <span>
                      <Clock3 size={13} />
                      落笔 {formatWrittenAt(entry.writtenAt)}
                    </span>
                  )}
                  <span>{entry.charCount.toLocaleString("zh-CN")} 字</span>
                </div>
                {entry.title.trim() && <h3>{entry.title}</h3>}
                <p>{entry.excerpt || "（无正文摘要）"}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

import { CalendarDays, Clock3, History, Menu, Shuffle } from "lucide-react";
import type { OnThisDayItem } from "../domain/diary";
import { useI18n } from "../i18n";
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
  const { locale, t } = useI18n();
  const month = Number(todayKey.slice(5, 7));
  const day = Number(todayKey.slice(8, 10));

  return (
    <main className="on-this-day-page" aria-label={t.onThisDay.regionLabel}>
      <header className="on-this-day-page__header">
        <div className="on-this-day-page__title-group">
          {onToggleMobileNav && (
            <button
              type="button"
              className="icon-button mobile-nav-button"
              aria-label={t.onThisDay.openMobileNav}
              onClick={onToggleMobileNav}
            >
              <Menu size={18} />
            </button>
          )}
          <div>
            <h1>{t.onThisDay.title}</h1>
            <span>{t.onThisDay.subtitle(month, day, items.length)}</span>
          </div>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={onRandomEntry}
        >
          <Shuffle size={15} />
          {t.onThisDay.randomButton}
        </button>
      </header>

      {isLoading ? (
        <div className="chart-empty">{t.onThisDay.loading}</div>
      ) : items.length === 0 ? (
        <div className="on-this-day-empty">
          <span className="empty-editor__mark">
            <History size={24} />
          </span>
          <h2>{t.onThisDay.emptyTitle(month, day)}</h2>
          <p>{t.onThisDay.emptyDesc}</p>
          <button
            type="button"
            className="secondary-button"
            onClick={onRandomEntry}
          >
            <Shuffle size={15} />
            {t.onThisDay.emptyAction}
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
                <strong>{t.onThisDay.yearsAgo(yearsAgo)}</strong>
                <span>{entry.entryDate.slice(0, 4)}</span>
              </div>
              <div className="memory-card__body">
                <div className="memory-card__meta">
                  <span>
                    <CalendarDays size={13} />
                    {formatEntryDate(entry.entryDate, true, locale)}
                  </span>
                  {entry.writtenAt && (
                    <span>
                      <Clock3 size={13} />
                      {t.onThisDay.writtenAt(formatWrittenAt(entry.writtenAt))}
                    </span>
                  )}
                  <span>{t.onThisDay.charCount(entry.charCount)}</span>
                </div>
                {entry.title.trim() && <h3>{entry.title}</h3>}
                <p>{entry.excerpt || t.onThisDay.emptyExcerpt}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

import { memo, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import {
  buildCalendarMonth,
  formatMonth,
  shiftMonthSafe,
  shiftYearSafe,
} from "../lib/dates";
import { useI18n } from "../i18n";

interface CalendarProps {
  month: Date;
  activeDate: string | null;
  entryDates: Set<string>;
  availableYears: number[];
  todayKey: string;
  onMonthChange: (month: Date) => void;
  onDateSelect: (date: string) => void;
}

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const Calendar = memo(function Calendar({
  month,
  activeDate,
  entryDates,
  availableYears,
  todayKey,
  onMonthChange,
  onDateSelect,
}: CalendarProps) {
  const { locale, t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => month.getFullYear());

  const cells = useMemo(() => {
    const [y, m, d] = todayKey.split("-").map(Number);
    const todayDate = new Date(y, (m || 1) - 1, d || 1);
    return buildCalendarMonth(month, todayDate);
  }, [month, todayKey]);

  const yearOptions = useMemo(() => {
    const set = new Set(availableYears);
    set.add(new Date().getFullYear());
    set.add(month.getFullYear());
    return [...set].sort((a, b) => b - a);
  }, [availableYears, month]);

  function moveMonth(offset: number) {
    onMonthChange(shiftMonthSafe(month, offset));
  }

  function moveYear(offset: number) {
    onMonthChange(shiftYearSafe(month, offset));
  }

  function togglePicker() {
    if (!pickerOpen) {
      setPickerYear(month.getFullYear());
    }
    setPickerOpen((open) => !open);
  }

  function selectYearMonth(year: number, monthIndex: number) {
    onMonthChange(new Date(year, monthIndex, 1));
    setPickerOpen(false);
  }

  return (
    <section className="calendar" aria-label={t.calendar.regionLabel}>
      <div className="calendar__header">
        <button
          type="button"
          className="calendar__month-trigger"
          aria-expanded={pickerOpen}
          aria-label={t.calendar.quickJumpAria}
          onClick={togglePicker}
        >
          <strong>{formatMonth(month, locale)}</strong>
          <ChevronDown
            size={14}
            className={pickerOpen ? "is-rotated" : undefined}
          />
        </button>
        <div className="calendar__controls">
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label={t.calendar.prevYear}
            onClick={() => moveYear(-1)}
          >
            <ChevronsLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label={t.calendar.prevMonth}
            onClick={() => moveMonth(-1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label={t.calendar.nextMonth}
            onClick={() => moveMonth(1)}
          >
            <ChevronRight size={15} />
          </button>
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label={t.calendar.nextYear}
            onClick={() => moveYear(1)}
          >
            <ChevronsRight size={15} />
          </button>
        </div>
      </div>

      {pickerOpen ? (
        <div
          className="calendar__picker"
          role="region"
          aria-label={t.calendar.pickerLabel}
        >
          <div className="calendar__year-strip">
            {yearOptions.map((year) => (
              <button
                type="button"
                key={year}
                className={pickerYear === year ? "is-active" : ""}
                onClick={() => setPickerYear(year)}
              >
                {year}
              </button>
            ))}
          </div>
          <div className="calendar__month-grid">
            {MONTHS.map((m) => {
              const prefix = `${pickerYear}-${String(m).padStart(2, "0")}-`;
              const hasAny = [...entryDates].some((d) => d.startsWith(prefix));
              const isCurrent =
                month.getFullYear() === pickerYear && month.getMonth() === m - 1;
              return (
                <button
                  type="button"
                  key={m}
                  className={[
                    isCurrent ? "is-active" : "",
                    hasAny ? "has-entry" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => selectYearMonth(pickerYear, m - 1)}
                >
                  {t.calendar.monthLabel(m)}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div className="calendar__weekdays" aria-hidden="true">
            {t.calendar.weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="calendar__grid">
            {cells.map((cell) => (
              <button
                type="button"
                key={cell.key}
                className={[
                  "calendar__day",
                  !cell.inMonth ? "is-muted" : "",
                  cell.isToday ? "is-today" : "",
                  activeDate === cell.key ? "is-active" : "",
                  entryDates.has(cell.key) ? "has-entry" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={cell.key}
                aria-pressed={activeDate === cell.key}
                onClick={() => onDateSelect(cell.key)}
              >
                {cell.day}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
});

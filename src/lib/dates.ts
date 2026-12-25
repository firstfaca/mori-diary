import {
  eachDayOfInterval,
  format,
  getDay,
  isSameDay,
  parseISO,
  startOfMonth,
} from "date-fns";
import { enUS, zhCN } from "date-fns/locale";
import type { AppLocale } from "../domain/diary";

export function todayKey(now = new Date()): string {
  return format(now, "yyyy-MM-dd");
}

export function formatEntryDate(
  date: string,
  showYear = false,
  locale: AppLocale = "zh-CN",
): string {
  const parsed = parseISO(date);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  if (locale === "en") {
    return format(parsed, showYear ? "EEE, MMM d, yyyy" : "EEE, MMM d", {
      locale: enUS,
    });
  }
  return format(parsed, showYear ? "yyyy年M月d日 EEEE" : "M月d日 EEEE", {
    locale: zhCN,
  });
}

export function formatEntryDateSmart(
  date: string,
  currentYear?: number,
  locale: AppLocale = "zh-CN",
): string {
  const yearNow = currentYear ?? new Date().getFullYear();
  const entryYear = Number(date.slice(0, 4));
  return formatEntryDate(date, entryYear !== yearNow, locale);
}

export function formatMonth(date: Date, locale: AppLocale = "zh-CN"): string {
  if (locale === "en") {
    return format(date, "MMM yyyy", { locale: enUS });
  }
  return format(date, "yyyy年 M月", { locale: zhCN });
}

export function formatUpdatedAt(value: string): string {
  const parsed = parseISO(value);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return format(parsed, "HH:mm");
}

export function formatFullDateTime(value: string): string {
  const parsed = parseISO(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return format(parsed, "yyyy-MM-dd HH:mm:ss");
}

export function formatWrittenAt(value: string): string {
  const matched = value.match(/T(\d{2}:\d{2}:\d{2})/)?.[1];
  if (matched) {
    return matched;
  }
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? "" : format(parsed, "HH:mm:ss");
}

export function shiftMonthSafe(base: Date, monthOffset: number): Date {
  return new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
}

export function shiftYearSafe(base: Date, yearOffset: number): Date {
  return new Date(base.getFullYear() + yearOffset, base.getMonth(), 1);
}

export interface CalendarCell {
  key: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

export function buildCalendarMonth(month: Date, now = new Date()): CalendarCell[] {
  const first = startOfMonth(month);
  const leading = (getDay(first) + 6) % 7;
  const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - leading);
  const gridEnd = new Date(
    gridStart.getFullYear(),
    gridStart.getMonth(),
    gridStart.getDate() + 41,
  );

  return eachDayOfInterval({ start: gridStart, end: gridEnd }).map((day) => ({
    key: format(day, "yyyy-MM-dd"),
    day: day.getDate(),
    inMonth: day.getMonth() === month.getMonth(),
    isToday: isSameDay(day, now),
  }));
}

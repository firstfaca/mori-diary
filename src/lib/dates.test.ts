import { describe, expect, it } from "vitest";
import {
  appendOrReplaceTrailingTimestamp,
  isValidCalendarDateKey,
  writtenAtFromTrailingTimestamp,
} from "../domain/diaryText";
import { shiftMonthSafe, shiftYearSafe } from "./dates";
import { computeLineDiff } from "./diff";

describe("calendar and date/time edge cases", () => {
  it("moves across month-end dates without skipping February", () => {
    const jan31 = new Date(2026, 0, 31);
    const feb = shiftMonthSafe(jan31, 1);
    expect(feb.getFullYear()).toBe(2026);
    expect(feb.getMonth()).toBe(1);
    expect(feb.getDate()).toBe(1);
  });

  it("moves across leap years from Feb 29 without spilling into March", () => {
    const leapDay = new Date(2024, 1, 29);
    const nextYear = shiftYearSafe(leapDay, 1);
    expect(nextYear.getFullYear()).toBe(2025);
    expect(nextYear.getMonth()).toBe(1);
    expect(nextYear.getDate()).toBe(1);
  });

  it("validates real calendar dates including leap years", () => {
    expect(isValidCalendarDateKey("2024-02-29")).toBe(true);
    expect(isValidCalendarDateKey("2026-02-29")).toBe(false);
    expect(isValidCalendarDateKey("2026-02-30")).toBe(false);
    expect(isValidCalendarDateKey("2026-13-01")).toBe(false);
    expect(isValidCalendarDateKey("2026-12-20")).toBe(true);
  });

  it("rejects out-of-range trailing timestamps that could break statistics", () => {
    expect(
      writtenAtFromTrailingTimestamp("2026-06-01", "hello\n[24:00:00]"),
    ).toBeNull();
    expect(
      writtenAtFromTrailingTimestamp("2026-06-01", "hello\n[99:99:99]"),
    ).toBeNull();
    expect(
      writtenAtFromTrailingTimestamp("2026-06-01", "hello\n[23:59:59]"),
    ).toMatch(/^2026-06-01T23:59:59[+-]\d{2}:\d{2}$/);
  });

  it("appends or replaces trailing timestamp cleanly", () => {
    const sampleDate = new Date(2026, 5, 1, 2, 15, 30);
    expect(appendOrReplaceTrailingTimestamp("今天天气很好", sampleDate)).toBe(
      "今天天气很好\n[02:15:30]",
    );
    expect(
      appendOrReplaceTrailingTimestamp("今天天气很好\n[01:00:00]", sampleDate),
    ).toBe("今天天气很好\n[02:15:30]");
  });

  it("computes line diffs accurately for revision history", () => {
    const diff = computeLineDiff("第一行\n旧第二行\n第三行", "第一行\n新第二行\n第三行");
    expect(diff).toEqual([
      { kind: "same", text: "第一行" },
      { kind: "removed", text: "旧第二行" },
      { kind: "added", text: "新第二行" },
      { kind: "same", text: "第三行" },
    ]);
  });
});

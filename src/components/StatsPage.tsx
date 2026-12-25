import { useMemo, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  Clock3,
  Flame,
  Menu,
  RotateCcw,
} from "lucide-react";
import type { DailyDiaryStatistics, DiaryStatistics } from "../domain/diary";
import { useI18n } from "../i18n";
import { todayKey } from "../lib/dates";

interface StatsPageProps {
  statistics: DiaryStatistics | null;
  isLoading: boolean;
  error: string | null;
  range: {
    startDate: string;
    endDate: string;
  };
  writingTimeRange: {
    start: string;
    end: string;
  };
  onRangeChange: (range: { startDate: string; endDate: string }) => void;
  onWritingTimeRangeChange: (range: { start: string; end: string }) => void;
  onSelectDate: (date: string) => void;
  onToggleMobileNav?: () => void;
}

interface AggregatedPoint {
  key: string;
  label: string;
  targetDate: string;
  value: number;
  count: number;
}

const MIDNIGHT_HOURS_ORDER = [
  18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  16, 17,
];

export function StatsPage({
  statistics,
  isLoading,
  error,
  range,
  writingTimeRange,
  onRangeChange,
  onWritingTimeRangeChange,
  onSelectDate,
  onToggleMobileNav,
}: StatsPageProps) {
  const { locale, t, numberLocale } = useI18n();
  const [selectedHeatmapYear, setSelectedHeatmapYear] = useState<number | null>(
    null,
  );

  const availableYears = useMemo(() => {
    if (statistics?.availableYears && statistics.availableYears.length > 0) {
      return statistics.availableYears;
    }
    const years = new Set<number>();
    for (const day of statistics?.days ?? []) {
      years.add(Number(day.date.slice(0, 4)));
    }
    return [...years].sort((a, b) => b - a);
  }, [statistics]);

  const activeHeatmapYear =
    selectedHeatmapYear && availableYears.includes(selectedHeatmapYear)
      ? selectedHeatmapYear
      : (availableYears[0] ?? new Date().getFullYear());

  const { points: wordPoints, granularity } = useMemo(
    () => buildAggregatedWordPoints(statistics, locale),
    [statistics, locale],
  );

  const timeBounds = midnightCenteredTimeBounds(writingTimeRange);
  const writingTimePoints = useMemo(() => {
    const filtered = (statistics?.days ?? [])
      .filter(
        (day) =>
          day.writtenAtMinutes !== null &&
          isTimeInRange(day.writtenAtMinutes, writingTimeRange),
      )
      .map((day) => ({
        date: day.date,
        value: minutesToMidnightOffset(day.writtenAtMinutes ?? 0),
        label: formatMinutes(day.writtenAtMinutes ?? 0),
      }));
    return filtered;
  }, [statistics, writingTimeRange]);

  function applyPreset(preset: "30d" | "90d" | "1y" | "all") {
    if (preset === "all") {
      onRangeChange({ startDate: "", endDate: "" });
      return;
    }
    const end = new Date();
    const start = new Date(end);
    if (preset === "30d") {
      start.setDate(start.getDate() - 29);
    } else if (preset === "90d") {
      start.setDate(start.getDate() - 89);
    } else {
      start.setFullYear(start.getFullYear() - 1);
    }
    onRangeChange({ startDate: dateKey(start), endDate: todayKey(end) });
  }

  return (
    <main className="stats-page" aria-label={t.stats.regionLabel}>
      <header className="stats-page__header">
        <div className="stats-page__title-group">
          {onToggleMobileNav && (
            <button
              type="button"
              className="icon-button mobile-nav-button"
              aria-label={t.stats.openMobileNav}
              onClick={onToggleMobileNav}
            >
              <Menu size={18} />
            </button>
          )}
          <div>
            <h1>{t.stats.title}</h1>
            <span>
              {statistics
                ? t.stats.headerSummary(
                    statistics.totalCharacterCount,
                    statistics.entryCount,
                  )
                : isLoading
                  ? t.stats.loading
                  : t.stats.noData}
            </span>
          </div>
        </div>

        <div className="stats-controls" aria-label={t.stats.rangeAria}>
          <div
            className="stats-presets"
            role="group"
            aria-label={t.stats.presetsAria}
          >
            <button type="button" onClick={() => applyPreset("30d")}>
              {t.stats.preset30d}
            </button>
            <button type="button" onClick={() => applyPreset("90d")}>
              {t.stats.preset90d}
            </button>
            <button type="button" onClick={() => applyPreset("1y")}>
              {t.stats.preset1y}
            </button>
            <button
              type="button"
              className={!range.startDate && !range.endDate ? "is-active" : ""}
              onClick={() => applyPreset("all")}
            >
              {t.stats.presetAll}
            </button>
          </div>
          <label>
            <CalendarDays size={14} />
            <span>{t.stats.from}</span>
            <input
              type="date"
              value={range.startDate}
              onChange={(event) =>
                onRangeChange({ ...range, startDate: event.target.value })
              }
            />
          </label>
          <label>
            <CalendarDays size={14} />
            <span>{t.stats.to}</span>
            <input
              type="date"
              value={range.endDate}
              onChange={(event) =>
                onRangeChange({ ...range, endDate: event.target.value })
              }
            />
          </label>
          <button
            type="button"
            className="icon-button"
            aria-label={t.stats.clearRangeAria}
            title={t.stats.clearRangeTitle}
            onClick={() => onRangeChange({ startDate: "", endDate: "" })}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </header>

      {error && (
        <div className="stats-message" role="alert">
          {error}
        </div>
      )}

      <section className="stats-summary" aria-label={t.stats.overviewAria}>
        <MetricTile
          label={t.stats.metricChars}
          value={(statistics?.totalCharacterCount ?? 0).toLocaleString(numberLocale)}
          hint={t.stats.metricCharsHint(statistics?.entryCount ?? 0)}
        />
        <MetricTile
          label={t.stats.metricDays}
          value={(statistics?.activeDayCount ?? 0).toLocaleString(numberLocale)}
          hint={
            statistics?.startDate && statistics?.endDate
              ? `${statistics.startDate.slice(0, 4)} – ${statistics.endDate.slice(0, 4)}`
              : undefined
          }
        />
        <MetricTile
          label={t.stats.metricAvg}
          value={Math.round(
            statistics?.averageCharactersPerActiveDay ?? 0,
          ).toLocaleString(numberLocale)}
          hint={t.stats.metricAvgHint}
        />
        <MetricTile
          label={t.stats.metricStreak}
          value={t.stats.streakDays(statistics?.longestStreak ?? 0)}
          hint={
            statistics && statistics.currentStreak > 0
              ? t.stats.currentStreakHint(statistics.currentStreak)
              : t.stats.longestStreakHint
          }
        />
        <MetricTile
          label={t.stats.metricMaxDay}
          value={
            statistics?.maxCharacterDay
              ? statistics.maxCharacterDay.characterCount.toLocaleString(
                  numberLocale,
                )
              : "0"
          }
          hint={statistics?.maxCharacterDay?.date}
          onClick={
            statistics?.maxCharacterDay
              ? () => onSelectDate(statistics.maxCharacterDay!.date)
              : undefined
          }
        />
      </section>

      <section className="stats-chart-section">
        <div className="stats-chart-section__header">
          <div className="stats-chart-section__title">
            <Flame size={17} />
            <h2>{t.stats.heatmapTitle}</h2>
          </div>
          {availableYears.length > 0 && (
            <div
              className="year-pills"
              role="group"
              aria-label={t.stats.heatmapYearAria}
            >
              {availableYears.map((year) => (
                <button
                  type="button"
                  key={year}
                  className={activeHeatmapYear === year ? "is-active" : ""}
                  onClick={() => setSelectedHeatmapYear(year)}
                >
                  {year}
                </button>
              ))}
            </div>
          )}
        </div>
        <AnnualHeatmap
          year={activeHeatmapYear}
          days={statistics?.days ?? []}
          onSelectDate={onSelectDate}
        />
      </section>

      <section className="stats-chart-section">
        <div className="stats-chart-section__header">
          <div className="stats-chart-section__title">
            <BarChart3 size={17} />
            <h2>
              {t.stats.trendTitle}
              <small className="stats-subtitle">
                {" "}
                {t.stats.trendGranularity(granularity)}
              </small>
            </h2>
          </div>
        </div>
        <InteractiveTrendChart
          points={wordPoints}
          emptyLabel={isLoading ? t.stats.loading : t.stats.trendEmpty}
          onSelectDate={onSelectDate}
        />
      </section>

      <section className="stats-chart-section">
        <div className="stats-chart-section__header">
          <div className="stats-chart-section__title">
            <Clock3 size={17} />
            <h2>{t.stats.rhythmTitle}</h2>
          </div>
        </div>
        <HourlyRhythmChart
          distribution={statistics?.hourlyDistribution ?? []}
          emptyLabel={isLoading ? t.stats.loading : t.stats.rhythmEmpty}
        />
      </section>

      <section className="stats-chart-section">
        <div className="stats-chart-section__header">
          <div className="stats-chart-section__title">
            <Clock3 size={17} />
            <h2>{t.stats.scatterTitle}</h2>
          </div>
          <div
            className="stats-time-controls"
            aria-label={t.stats.scatterRangeAria}
          >
            <label>
              <span>{t.stats.from}</span>
              <input
                type="time"
                value={writingTimeRange.start}
                onChange={(event) =>
                  onWritingTimeRangeChange({
                    ...writingTimeRange,
                    start: event.target.value,
                  })
                }
              />
            </label>
            <label>
              <span>{t.stats.to}</span>
              <input
                type="time"
                value={writingTimeRange.end}
                onChange={(event) =>
                  onWritingTimeRangeChange({
                    ...writingTimeRange,
                    end: event.target.value,
                  })
                }
              />
            </label>
          </div>
        </div>
        <WritingTimeScatter
          points={writingTimePoints}
          yMin={timeBounds.min}
          yMax={timeBounds.max}
          emptyLabel={isLoading ? t.stats.loading : t.stats.scatterEmpty}
          onSelectDate={onSelectDate}
        />
      </section>
    </main>
  );
}

function MetricTile({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: string;
  hint?: string | null;
  onClick?: () => void;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        className="stats-metric stats-metric--clickable"
        onClick={onClick}
      >
        <span>{label}</span>
        <strong>{value}</strong>
        {hint && <small>{hint} →</small>}
      </button>
    );
  }
  return (
    <div className="stats-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function AnnualHeatmap({
  year,
  days,
  onSelectDate,
}: {
  year: number;
  days: DailyDiaryStatistics[];
  onSelectDate: (date: string) => void;
}) {
  const { locale, t, numberLocale } = useI18n();
  const [hovered, setHovered] = useState<{
    date: string;
    chars: number;
  } | null>(null);

  const { cells, totalWeeks, yearDaysCount, yearChars } = useMemo(() => {
    const yearMap = new Map<string, number>();
    let totalYearChars = 0;
    for (const d of days) {
      if (d.date.startsWith(`${year}-`)) {
        yearMap.set(d.date, d.characterCount);
        totalYearChars += d.characterCount;
      }
    }

    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    const startOffset = (start.getDay() + 6) % 7; // Monday = 0
    const result: Array<{
      date: string;
      week: number;
      weekday: number;
      chars: number;
      level: 0 | 1 | 2 | 3 | 4;
    }> = [];

    const cursor = new Date(start);
    let idx = startOffset;
    while (cursor <= end) {
      const key = dateKey(cursor);
      const chars = yearMap.get(key) ?? 0;
      const level: 0 | 1 | 2 | 3 | 4 =
        chars === 0
          ? 0
          : chars < 120
            ? 1
            : chars < 260
              ? 2
              : chars < 480
                ? 3
                : 4;
      result.push({
        date: key,
        week: Math.floor(idx / 7),
        weekday: idx % 7,
        chars,
        level,
      });
      cursor.setDate(cursor.getDate() + 1);
      idx += 1;
    }

    return {
      cells: result,
      totalWeeks: Math.ceil(idx / 7),
      yearDaysCount: yearMap.size,
      yearChars: totalYearChars,
    };
  }, [year, days]);

  const cellSize = 12;
  const gap = 3;
  const padLeft = locale === "en" ? 30 : 24;
  const padTop = 20;
  const svgWidth = padLeft + totalWeeks * (cellSize + gap) + 8;
  const svgHeight = padTop + 7 * (cellSize + gap) + 8;

  const monthMarkers = useMemo(() => {
    const seen = new Set<number>();
    const markers: Array<{ month: number; week: number }> = [];
    for (const c of cells) {
      const m = Number(c.date.slice(5, 7));
      if (!seen.has(m)) {
        seen.add(m);
        markers.push({ month: m, week: c.week });
      }
    }
    return markers;
  }, [cells]);

  return (
    <div className="heatmap-wrapper">
      <div className="heatmap-meta">
        <span>
          {t.stats.heatmapSummaryPrefix(year)}
          <strong>{yearDaysCount}</strong>
          {t.stats.heatmapSummaryMid}
          <strong>{yearChars.toLocaleString(numberLocale)}</strong>
          {t.stats.heatmapSummaryUnit}
        </span>
        <span className="heatmap-hover-info">
          {hovered
            ? hovered.chars > 0
              ? t.stats.heatmapHoverRecord(hovered.date, hovered.chars)
              : t.stats.heatmapHoverEmpty(hovered.date)
            : t.stats.heatmapHoverDefault}
        </span>
      </div>
      <div className="heatmap-scroll">
        <svg
          className="heatmap-svg"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={t.stats.heatmapAria(year)}
        >
          {monthMarkers.map((m) => (
            <text
              key={m.month}
              className="heatmap-label"
              x={padLeft + m.week * (cellSize + gap)}
              y={13}
            >
              {t.stats.heatmapMonth(m.month)}
            </text>
          ))}
          {t.stats.heatmapWeekdays.map((label, i) => (
            <text
              key={label}
              className="heatmap-label"
              x={2}
              y={padTop + i * 2 * (cellSize + gap) + 10}
            >
              {label}
            </text>
          ))}
          {cells.map((cell) => (
            <rect
              key={cell.date}
              className={`heatmap-cell heatmap-cell--l${cell.level}`}
              x={padLeft + cell.week * (cellSize + gap)}
              y={padTop + cell.weekday * (cellSize + gap)}
              width={cellSize}
              height={cellSize}
              rx={2.5}
              onMouseEnter={() =>
                setHovered({ date: cell.date, chars: cell.chars })
              }
              onMouseLeave={() => setHovered(null)}
              onClick={() => {
                if (cell.chars > 0) {
                  onSelectDate(cell.date);
                }
              }}
            >
              <title>
                {cell.chars > 0
                  ? t.stats.heatmapTooltipRecord(cell.date, cell.chars)
                  : t.stats.heatmapTooltipEmpty(cell.date)}
              </title>
            </rect>
          ))}
        </svg>
      </div>
      <div className="heatmap-legend" aria-hidden="true">
        <span>{t.stats.legendLess}</span>
        <i className="heatmap-cell--l0" />
        <i className="heatmap-cell--l1" />
        <i className="heatmap-cell--l2" />
        <i className="heatmap-cell--l3" />
        <i className="heatmap-cell--l4" />
        <span>{t.stats.legendMore}</span>
      </div>
    </div>
  );
}

function InteractiveTrendChart({
  points,
  emptyLabel,
  onSelectDate,
}: {
  points: AggregatedPoint[];
  emptyLabel: string;
  onSelectDate: (date: string) => void;
}) {
  const { t } = useI18n();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return <div className="chart-empty">{emptyLabel}</div>;
  }

  const width = 780;
  const height = 260;
  const padding = { top: 24, right: 24, bottom: 38, left: 62 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const domainMax = Math.max(
    10,
    ...points.map((point) => point.value),
  );

  const xFor = (index: number) =>
    padding.left +
    (points.length === 1
      ? plotWidth / 2
      : (index / (points.length - 1)) * plotWidth);
  const yFor = (value: number) =>
    padding.top + (1 - value / domainMax) * plotHeight;

  const linePath = points
    .map(
      (point, idx) =>
        `${idx === 0 ? "M" : "L"}${xFor(idx).toFixed(1)},${yFor(point.value).toFixed(1)}`,
    )
    .join(" ");

  const areaPath =
    points.length > 1
      ? `${linePath} L${xFor(points.length - 1).toFixed(1)},${(padding.top + plotHeight).toFixed(1)} L${xFor(0).toFixed(1)},${(padding.top + plotHeight).toFixed(1)} Z`
      : "";

  const labels = axisLabels(points);
  const activePoint =
    hoverIndex !== null && points[hoverIndex] ? points[hoverIndex] : null;

  function handleMouseMove(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padding.left) / plotWidth));
    const idx = Math.round(ratio * (points.length - 1));
    setHoverIndex(idx);
  }

  return (
    <div className="chart-container">
      <div className="chart-hover-bar">
        {activePoint ? (
          <span>
            {t.stats.trendHover(
              activePoint.label,
              activePoint.value,
              activePoint.count,
              Boolean(activePoint.targetDate),
            )}
          </span>
        ) : (
          <span>{t.stats.trendHoverDefault}</span>
        )}
      </div>
      <svg
        className="line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t.stats.trendAria}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIndex(null)}
        onClick={() => {
          if (activePoint?.targetDate) {
            onSelectDate(activePoint.targetDate);
          }
        }}
      >
        {[0, 0.5, 1].map((ratio) => {
          const val = Math.round(domainMax * (1 - ratio));
          const y = padding.top + plotHeight * ratio;
          return (
            <g key={ratio}>
              <line
                className="line-chart__grid"
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
              />
              <text className="line-chart__label" x={8} y={y + 4}>
                {t.stats.trendAxisValue(val)}
              </text>
            </g>
          );
        })}
        {areaPath && <path className="line-chart__area" d={areaPath} />}
        <path className="line-chart__line" d={linePath} />
        {activePoint && hoverIndex !== null && (
          <g className="line-chart__crosshair">
            <line
              x1={xFor(hoverIndex)}
              x2={xFor(hoverIndex)}
              y1={padding.top}
              y2={padding.top + plotHeight}
            />
            <circle
              className="line-chart__active-dot"
              cx={xFor(hoverIndex)}
              cy={yFor(activePoint.value)}
              r={5}
            />
          </g>
        )}
        {labels.map((label) => (
          <text
            key={label.index}
            className="line-chart__date"
            x={xFor(label.index)}
            y={height - 10}
          >
            {label.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

function HourlyRhythmChart({
  distribution,
  emptyLabel,
}: {
  distribution: number[];
  emptyLabel: string;
}) {
  const { t } = useI18n();
  const total = distribution.reduce((sum, v) => sum + v, 0);
  if (total === 0) {
    return <div className="chart-empty">{emptyLabel}</div>;
  }

  const maxCount = Math.max(1, ...distribution);
  const peakHour = distribution.indexOf(maxCount);

  return (
    <div className="rhythm-wrapper">
      <div className="chart-hover-bar">
        <span>
          {t.stats.rhythmPeakPrefix}
          <strong>
            {String(peakHour).padStart(2, "0")}:00 –{" "}
            {String((peakHour + 1) % 24).padStart(2, "0")}:00
          </strong>
          {t.stats.rhythmPeakSuffix(maxCount, Math.round((maxCount / total) * 100))}
        </span>
      </div>
      <div className="rhythm-bars" role="img" aria-label={t.stats.rhythmAria}>
        {MIDNIGHT_HOURS_ORDER.map((hour) => {
          const count = distribution[hour] ?? 0;
          const heightPct = Math.max(count > 0 ? 4 : 0, (count / maxCount) * 100);
          const isMidnight = hour === 0;
          const fromH = String(hour).padStart(2, "0");
          const toH = String((hour + 1) % 24).padStart(2, "0");
          return (
            <div
              key={hour}
              className={`rhythm-bar-col ${isMidnight ? "is-midnight" : ""}`}
              title={t.stats.rhythmBarTitle(fromH, toH, count)}
            >
              <div className="rhythm-bar-track">
                <div
                  className={`rhythm-bar-fill ${hour === peakHour ? "is-peak" : ""}`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <span>
                {hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WritingTimeScatter({
  points,
  yMin,
  yMax,
  emptyLabel,
  onSelectDate,
}: {
  points: Array<{ date: string; value: number; label: string }>;
  yMin: number;
  yMax: number;
  emptyLabel: string;
  onSelectDate: (date: string) => void;
}) {
  const { t } = useI18n();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Downsample visually if there are > 360 points while keeping full hover fidelity
  const displayPoints = useMemo(() => {
    if (points.length <= 360) {
      return points;
    }
    const stride = Math.ceil(points.length / 360);
    return points.filter((_, idx) => idx % stride === 0 || idx === points.length - 1);
  }, [points]);

  if (displayPoints.length === 0) {
    return <div className="chart-empty">{emptyLabel}</div>;
  }

  const width = 780;
  const height = 240;
  const padding = { top: 20, right: 24, bottom: 36, left: 58 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const domainMin = yMin;
  const domainMax = Math.max(yMax, domainMin + 1);

  const xFor = (index: number) =>
    padding.left +
    (displayPoints.length === 1
      ? plotWidth / 2
      : (index / (displayPoints.length - 1)) * plotWidth);
  const yFor = (value: number) =>
    padding.top + ((value - domainMin) / (domainMax - domainMin)) * plotHeight;

  const activePoint =
    hoverIdx !== null && displayPoints[hoverIdx] ? displayPoints[hoverIdx] : null;
  const labels = axisLabels(
    displayPoints.map((p) => ({ label: p.date.slice(0, 7) })),
  );

  function handleMouseMove(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padding.left) / plotWidth));
    setHoverIdx(Math.round(ratio * (displayPoints.length - 1)));
  }

  return (
    <div className="chart-container">
      <div className="chart-hover-bar">
        {activePoint ? (
          <span>{t.stats.scatterHover(activePoint.date, activePoint.label)}</span>
        ) : (
          <span>
            {t.stats.scatterDefault(
              points.length,
              points.length > displayPoints.length,
            )}
          </span>
        )}
      </div>
      <svg
        className="line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t.stats.scatterAria}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        onClick={() => {
          if (activePoint) {
            onSelectDate(activePoint.date);
          }
        }}
      >
        {[0, 0.5, 1].map((ratio) => {
          const val = Math.round(domainMin + (domainMax - domainMin) * ratio);
          const y = padding.top + plotHeight * ratio;
          return (
            <g key={ratio}>
              <line
                className="line-chart__grid"
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
              />
              <text className="line-chart__label" x={8} y={y + 4}>
                {formatMidnightOffset(val)}
              </text>
            </g>
          );
        })}
        {displayPoints.map((point, idx) => (
          <circle
            key={point.date}
            className={`scatter-dot ${hoverIdx === idx ? "is-hovered" : ""}`}
            cx={xFor(idx)}
            cy={yFor(point.value)}
            r={hoverIdx === idx ? 5 : 2.8}
          />
        ))}
        {labels.map((label) => (
          <text
            key={label.index}
            className="line-chart__date"
            x={xFor(label.index)}
            y={height - 10}
          >
            {label.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

function buildAggregatedWordPoints(
  statistics: DiaryStatistics | null,
  locale: "zh-CN" | "en",
): {
  points: AggregatedPoint[];
  granularity: "day" | "week" | "month";
} {
  if (!statistics || statistics.days.length === 0) {
    return { points: [], granularity: "day" };
  }

  const start = statistics.startDate ?? statistics.days[0].date;
  const end = statistics.endDate ?? statistics.days.at(-1)!.date;
  const spanDays = Math.max(1, diffCalendarDays(start, end) + 1);

  if (spanDays <= 120) {
    const counts = new Map(
      statistics.days.map((day) => [day.date, day.characterCount]),
    );
    const points: AggregatedPoint[] = [];
    const cursor = parseLocalDate(start);
    const endDate = parseLocalDate(end);
    while (cursor <= endDate && points.length <= 150) {
      const key = dateKey(cursor);
      const val = counts.get(key) ?? 0;
      points.push({
        key,
        label: key,
        targetDate: val > 0 ? key : "",
        value: val,
        count: val > 0 ? 1 : 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return { points, granularity: "day" };
  }

  if (spanDays <= 550) {
    const buckets = new Map<string, AggregatedPoint>();
    for (const day of statistics.days) {
      const d = parseLocalDate(day.date);
      const weekday = (d.getDay() + 6) % 7;
      d.setDate(d.getDate() - weekday);
      const weekKey = dateKey(d);
      const existing = buckets.get(weekKey);
      if (existing) {
        existing.value += day.characterCount;
        existing.count += 1;
        existing.targetDate = day.date;
      } else {
        buckets.set(weekKey, {
          key: weekKey,
          label: locale === "en" ? `Wk ${weekKey}` : `${weekKey} 周`,
          targetDate: day.date,
          value: day.characterCount,
          count: 1,
        });
      }
    }
    return {
      points: [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)),
      granularity: "week",
    };
  }

  const buckets = new Map<string, AggregatedPoint>();
  for (const day of statistics.days) {
    const monthKey = day.date.slice(0, 7);
    const existing = buckets.get(monthKey);
    if (existing) {
      existing.value += day.characterCount;
      existing.count += 1;
      existing.targetDate = day.date;
    } else {
      buckets.set(monthKey, {
        key: monthKey,
        label: monthKey,
        targetDate: day.date,
        value: day.characterCount,
        count: 1,
      });
    }
  }
  return {
    points: [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)),
    granularity: "month",
  };
}

function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffCalendarDays(start: string, end: string): number {
  const a = parseLocalDate(start);
  const b = parseLocalDate(end);
  return Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86_400_000,
  );
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function midnightCenteredTimeBounds(range: { start: string; end: string }) {
  const start = timeToMinutes(range.start);
  const end = timeToMinutes(range.end);
  const maxOffset =
    start <= end && start <= 720 && end >= 720
      ? 720
      : Math.max(
          1,
          Math.abs(minutesToMidnightOffset(start)),
          Math.abs(minutesToMidnightOffset(end)),
        );
  return { min: -maxOffset, max: maxOffset };
}

function isTimeInRange(
  minutes: number,
  range: { start: string; end: string },
): boolean {
  const start = timeToMinutes(range.start);
  const end = timeToMinutes(range.end);
  return start <= end
    ? minutes >= start && minutes <= end
    : minutes >= start || minutes <= end;
}

function minutesToMidnightOffset(minutes: number): number {
  return minutes <= 720 ? minutes : minutes - 1440;
}

function timeToMinutes(value: string): number {
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function formatMinutes(value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function formatMidnightOffset(value: number): string {
  return formatMinutes(value < 0 ? 1440 + value : value);
}

function axisLabels(points: Array<{ label: string }>) {
  if (points.length === 1) {
    return [{ index: 0, label: points[0].label }];
  }
  const middle = Math.floor((points.length - 1) / 2);
  return [
    { index: 0, label: points[0].label },
    { index: middle, label: points[middle].label },
    { index: points.length - 1, label: points[points.length - 1].label },
  ].filter(
    (item, index, list) =>
      list.findIndex((candidate) => candidate.index === item.index) === index,
  );
}

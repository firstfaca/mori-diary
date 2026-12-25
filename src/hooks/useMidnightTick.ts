import { useEffect, useState } from "react";
import { todayKey } from "../lib/dates";

export function useMidnightTick(): string {
  const [today, setToday] = useState<string>(() => todayKey());

  useEffect(() => {
    let timerId: number;

    function scheduleNextMidnight() {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        2,
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      timerId = window.setTimeout(() => {
        setToday(todayKey());
        scheduleNextMidnight();
      }, delayMs);
    }

    scheduleNextMidnight();
    return () => window.clearTimeout(timerId);
  }, []);

  return today;
}

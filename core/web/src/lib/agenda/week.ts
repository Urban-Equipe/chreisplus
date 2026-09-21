import type { FilterState } from "../filter/state";
import { getZurichParts, zurichMidnight } from "../zeit/zurich";
import { agendaFilterPath } from "./paths";

const SHORT: Record<string, string> = {
  Mon: "MO",
  Tue: "DI",
  Wed: "MI",
  Thu: "DO",
  Fri: "FR",
  Sat: "SA",
  Sun: "SO",
};
const LONG: Record<string, string> = {
  Mon: "Montag",
  Tue: "Dienstag",
  Wed: "Mittwoch",
  Thu: "Donnerstag",
  Fri: "Freitag",
  Sat: "Samstag",
  Sun: "Sonntag",
};
const ISO_DOW: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export type AgendaWeekDay = {
  dayKey: string;
  id: string;
  href: string;
  labelLong: string;
  labelShort: string;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function ymdKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addDaysYmd(
  year: number,
  month: number,
  day: number,
  delta: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function partsAtYmd(
  year: number,
  month: number,
  day: number,
): { weekday: string; dayKey: string } {
  const instant = zurichMidnight(year, month, day);
  const parts = getZurichParts(instant);
  return { weekday: parts.weekday, dayKey: ymdKey(year, month, day) };
}

export function agendaWeekDays(now: Date): AgendaWeekDay[] {
  const today = getZurichParts(now);
  const days: AgendaWeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysYmd(today.year, today.month, today.day, i);
    const { weekday, dayKey } = partsAtYmd(ymd.year, ymd.month, ymd.day);
    const id = `tag-${dayKey}`;
    days.push({
      dayKey,
      id,
      href: `#${id}`,
      labelLong: LONG[weekday] ?? weekday,
      labelShort: SHORT[weekday] ?? weekday.slice(0, 2).toUpperCase(),
    });
  }
  return days;
}

export function nextSaturdayDayKey(now: Date): string {
  const today = getZurichParts(now);
  const isoDow = ISO_DOW[today.weekday] ?? 1;
  const offset = (6 - isoDow + 7) % 7;
  const ymd = addDaysYmd(today.year, today.month, today.day, offset);
  return ymdKey(ymd.year, ymd.month, ymd.day);
}

export function fillWeekGroups<T>(
  week: AgendaWeekDay[],
  groups: [string, T[]][],
): [string, T[]][] {
  const byKey = new Map(groups);
  return week.map((day) => [day.dayKey, byKey.get(day.dayKey) ?? []]);
}

export function agendaZeitLocation(
  state: FilterState,
  now: Date,
  base: string,
): string | null {
  if (state.zeit === null) {
    return null;
  }
  const path = agendaFilterPath({ ...state, zeit: null }, base);
  if (state.zeit === "heute") {
    return `${path}${agendaWeekDays(now)[0].href}`;
  }
  if (state.zeit === "wochenende") {
    return `${path}#tag-${nextSaturdayDayKey(now)}`;
  }
  return path;
}

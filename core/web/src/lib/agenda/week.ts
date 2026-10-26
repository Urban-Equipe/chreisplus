import type { FilterState } from "../filter/state";
import type { TimeWindow } from "../zeit/windows";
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
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

export type AgendaWeekDay = {
  dayKey: string;
  id: string;
  href: string;
  labelLong: string;
  labelWeekday: string;
  labelShort: string;
  labelDate: string;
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

function parseAgendaYmd(
  key: string,
): { year: number; month: number; day: number } | null {
  const m = YMD.exec(key);
  if (m === null) {
    return null;
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isAgendaYmd(raw: string): boolean {
  return parseAgendaYmd(raw) !== null;
}

export function todayDayKey(now: Date): string {
  const today = getZurichParts(now);
  return ymdKey(today.year, today.month, today.day);
}

export function addDaysKey(dayKey: string, delta: number): string {
  const ymd = parseAgendaYmd(dayKey);
  if (ymd === null) {
    throw new Error(`Invalid day key: ${dayKey}`);
  }
  const next = addDaysYmd(ymd.year, ymd.month, ymd.day, delta);
  return ymdKey(next.year, next.month, next.day);
}

export function clampAgendaVon(von: string | null, now: Date): string | null {
  const today = todayDayKey(now);
  if (von === null || von <= today) {
    return null;
  }
  return von;
}

export function previousAgendaWeekStart(
  startKey: string,
  now: Date,
): string | null {
  const today = todayDayKey(now);
  if (startKey <= today) {
    return null;
  }
  const prev = addDaysKey(startKey, -7);
  return prev < today ? today : prev;
}

export function nextAgendaWeekStart(startKey: string): string {
  return addDaysKey(startKey, 7);
}

export const AGENDA_KALENDER_DOW = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];

const MONTH_HEADING = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  month: "long",
  year: "numeric",
});

const DAY_NAME = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export type AgendaKalenderCell = {
  dayKey: string | null;
  label: string;
  labelLong: string;
  disabled: boolean;
  selected: boolean;
  today: boolean;
};

export type AgendaKalenderMonth = {
  year: number;
  month: number;
  heading: string;
  prev: { year: number; month: number } | null;
  next: { year: number; month: number };
  cells: AgendaKalenderCell[];
};

function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function agendaVonHref(
  path: string,
  todayKey: string,
  dayKey: string,
): string {
  if (dayKey <= todayKey) {
    return path;
  }
  return `${path}von/${dayKey}/`;
}

export function agendaKalenderMonth(
  year: number,
  month: number,
  todayKey: string,
  selectedKey: string,
): AgendaKalenderMonth {
  const heading = MONTH_HEADING.format(zurichMidnight(year, month, 1));
  const isoDow = ISO_DOW[partsAtYmd(year, month, 1).weekday] ?? 1;
  const pad = isoDow - 1;
  const last = daysInMonth(year, month);
  const cells: AgendaKalenderCell[] = [];
  for (let i = 0; i < 42; i++) {
    const day = i - pad + 1;
    if (day < 1 || day > last) {
      cells.push({
        dayKey: null,
        label: "",
        labelLong: "",
        disabled: true,
        selected: false,
        today: false,
      });
      continue;
    }
    const dayKey = ymdKey(year, month, day);
    cells.push({
      dayKey,
      label: String(day),
      labelLong: DAY_NAME.format(zurichMidnight(year, month, day)),
      disabled: dayKey < todayKey,
      selected: dayKey === selectedKey,
      today: dayKey === todayKey,
    });
  }
  const prev = shiftMonth(year, month, -1);
  const prevLast = ymdKey(
    prev.year,
    prev.month,
    daysInMonth(prev.year, prev.month),
  );
  return {
    year,
    month,
    heading,
    prev: prevLast < todayKey ? null : prev,
    next: shiftMonth(year, month, 1),
    cells,
  };
}

function railDate(day: number, month: number): string {
  return `${day}.${month}.`;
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

export function agendaWeekDays(
  now: Date,
  fromKey: string | null = null,
): AgendaWeekDay[] {
  const startKey = clampAgendaVon(fromKey, now) ?? todayDayKey(now);
  const start = parseAgendaYmd(startKey);
  if (start === null) {
    throw new Error(`Invalid agenda start: ${startKey}`);
  }
  const days: AgendaWeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysYmd(start.year, start.month, start.day, i);
    const { weekday, dayKey } = partsAtYmd(ymd.year, ymd.month, ymd.day);
    const id = `tag-${dayKey}`;
    const weekdayLong = LONG[weekday] ?? weekday;
    const date = railDate(ymd.day, ymd.month);
    days.push({
      dayKey,
      id,
      href: `#${id}`,
      labelLong: `${weekdayLong}, ${date}`,
      labelWeekday: weekdayLong,
      labelShort: SHORT[weekday] ?? weekday.slice(0, 2).toUpperCase(),
      labelDate: date,
    });
  }
  return days;
}

export function agendaWeekWindow(startKey: string): TimeWindow {
  const start = parseAgendaYmd(startKey);
  if (start === null) {
    throw new Error(`Invalid agenda start: ${startKey}`);
  }
  const end = addDaysYmd(start.year, start.month, start.day, 7);
  return {
    start: zurichMidnight(start.year, start.month, start.day),
    end: zurichMidnight(end.year, end.month, end.day),
  };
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

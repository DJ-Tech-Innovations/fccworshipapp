import { MONTH_NAMES, TIMEZONE } from "./constants";

/** All calendar dates in the app are "YYYY-MM-DD" strings interpreted in Asia/Manila. */
export type IsoDate = string;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(v: string): boolean {
  const m = ISO_DATE_RE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function parseIsoDate(v: IsoDate): { year: number; month: number; day: number } {
  const m = ISO_DATE_RE.exec(v);
  if (!m) throw new Error(`Invalid date: ${v}`);
  return { year: +m[1], month: +m[2], day: +m[3] };
}

export function toIsoDate(year: number, month: number, day: number): IsoDate {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function utcDate(v: IsoDate): Date {
  const { year, month, day } = parseIsoDate(v);
  return new Date(Date.UTC(year, month - 1, day));
}

export function addDays(v: IsoDate, days: number): IsoDate {
  const d = utcDate(v);
  d.setUTCDate(d.getUTCDate() + days);
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(v: IsoDate): number {
  return utcDate(v).getUTCDay();
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((utcDate(b).getTime() - utcDate(a).getTime()) / 86_400_000);
}

/** Today's date in Asia/Manila. */
export function todayManila(now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** ISO-8601 timestamp with the Manila offset, e.g. 2026-11-28T23:10:05+08:00 */
export function nowManilaIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}+08:00`;
}

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Wed, December 16, 2026" — the format used in "Song Lineup" block headers. */
export function formatHeaderDate(v: IsoDate): string {
  const { year, month, day } = parseIsoDate(v);
  return `${WEEKDAYS_SHORT[dayOfWeek(v)]}, ${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

/** "Sunday, March 21" */
export function formatLongDate(v: IsoDate, withYear = false): string {
  const { year, month, day } = parseIsoDate(v);
  return `${WEEKDAYS_LONG[dayOfWeek(v)]}, ${MONTH_NAMES[month - 1]} ${day}${withYear ? `, ${year}` : ""}`;
}

/** "Mar 21" */
export function formatShortDate(v: IsoDate): string {
  const { month, day } = parseIsoDate(v);
  return `${MONTH_NAMES[month - 1].slice(0, 3)} ${day}`;
}

/** "DECEMBER 2026" — the month banner label in "Song Lineup". */
export function monthBannerLabel(v: IsoDate): string {
  const { year, month } = parseIsoDate(v);
  return `${MONTH_NAMES[month - 1].toUpperCase()} ${year}`;
}

/** Ordinal of a Sunday within its year (first Sunday = 1). */
export function sundayOrdinal(v: IsoDate): number {
  const { year } = parseIsoDate(v);
  const jan1 = toIsoDate(year, 1, 1);
  const firstSunday = addDays(jan1, (7 - dayOfWeek(jan1)) % 7);
  return Math.floor(daysBetween(firstSunday, v) / 7) + 1;
}

export function allSundaysOfYear(year: number): IsoDate[] {
  const jan1 = toIsoDate(year, 1, 1);
  let d = addDays(jan1, (7 - dayOfWeek(jan1)) % 7);
  const out: IsoDate[] = [];
  while (parseIsoDate(d).year === year) {
    out.push(d);
    d = addDays(d, 7);
  }
  return out;
}

export function relativeDayLabel(v: IsoDate, today: IsoDate = todayManila()): string | null {
  const diff = daysBetween(today, v);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  return null;
}

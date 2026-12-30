/**
 * Shared event date-range formatting, used by both the Events list/calendar
 * page and the dedicated EventDetail page so the two never drift.
 *
 * Single day  → "Nov 2, 2026"
 * Same month  → "Nov 2–5, 2026"
 * Same year   → "Dec 30 – Jan 2, 2027"
 * Cross-year  → "Dec 30, 2026 – Jan 2, 2027"
 */
import {
  addDays, addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isSameYear,
  startOfDay, startOfMonth, startOfWeek,
} from "date-fns";

/**
 * "2027-01-06" as that day in the reader's own time zone. `new Date(text)`
 * reads it as UTC, which shows the day before anywhere west of London.
 */
export function parseDay(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
}

/** Line under a date box: the chosen day in words. */
export function dateHint(value: string): string {
  const d = value ? parseDay(value) : null;
  return d && !isNaN(d.getTime()) ? format(d, "EEEE d MMMM yyyy") : "Day, month and year";
}

/** "09:00 – 17:00", or "" when the event has no time. */
export function eventTimes(event: { time?: string; endTime?: string }): string {
  return [event.time, event.endTime].filter(Boolean).join(" – ");
}

export type EventFilter = "upcoming" | "week" | "month" | "next-month" | "range" | "all";

/**
 * Whether any day of the event falls inside the filter. An event already
 * under way counts as upcoming until its last day is over. Either end of a
 * custom range can be left empty.
 */
export function eventMatches(event: { date: string; endDate?: string }, filter: EventFilter, range = { start: "", end: "" }, now = new Date()): boolean {
  const first = parseDay(event.date);
  const last = event.endDate ? parseDay(event.endDate) : first;
  const between = (from: Date | null, to: Date | null) => (!from || last >= startOfDay(from)) && (!to || first <= to);
  switch (filter) {
    case "upcoming": return between(now, null);
    case "week": return between(startOfWeek(now), endOfWeek(now));
    case "month": return between(startOfMonth(now), endOfMonth(now));
    case "next-month": { const n = addMonths(now, 1); return between(startOfMonth(n), endOfMonth(n)); }
    case "range": return between(range.start ? parseDay(range.start) : null, range.end ? parseDay(range.end) : null);
    default: return true;
  }
}

/** Whether the event runs on this day. */
export function eventOnDay(event: { date: string; endDate?: string }, day: Date): boolean {
  const d = startOfDay(day);
  return d >= parseDay(event.date) && d <= parseDay(event.endDate || event.date);
}

export interface EventRange {
  shortLabel: string;
  longLabel: string;
  isMultiDay: boolean;
  dayCount: number;
}

export function formatEventRange(event: { date: string; endDate?: string }): EventRange {
  const start = parseDay(event.date);
  const end = event.endDate ? parseDay(event.endDate) : start;
  const isMultiDay = !isSameDay(start, end);
  const dayCount = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  if (!isMultiDay) {
    return { shortLabel: format(start, "MMM d"), longLabel: format(start, "MMM d, yyyy"), isMultiDay: false, dayCount: 1 };
  }
  if (isSameMonth(start, end) && isSameYear(start, end)) {
    return {
      shortLabel: `${format(start, "MMM d")}–${format(end, "d")}`,
      longLabel: `${format(start, "MMM d")} – ${format(end, "d, yyyy")}`,
      isMultiDay: true,
      dayCount,
    };
  }
  if (isSameYear(start, end)) {
    return {
      shortLabel: `${format(start, "MMM d")} – ${format(end, "MMM d")}`,
      longLabel: `${format(start, "MMM d")} – ${format(end, "MMM d, yyyy")}`,
      isMultiDay: true,
      dayCount,
    };
  }
  return {
    shortLabel: `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`,
    longLabel: `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`,
    isMultiDay: true,
    dayCount,
  };
}

/** "Starts in 19 days", "Starts tomorrow", "On now"; nothing once it is over. */
export function startsIn(event: { date: string; endDate?: string }, now = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const first = parseDay(event.date);
  const last = event.endDate ? parseDay(event.endDate) : first;
  const days = Math.round((first.getTime() - today.getTime()) / 86400000);
  if (Number.isNaN(days) || last < today) return "";
  if (days <= 0) return "On now";
  return days === 1 ? "Starts tomorrow" : `Starts in ${days} days`;
}

/** Google Calendar deep-link, respecting multi-day endDate. */
export function getGoogleCalendarLink(event: any): string {
  const title = encodeURIComponent(event.title || "");
  const details = encodeURIComponent(event.description || "");
  const location = encodeURIComponent(event.location || "");
  const day = (d: Date) => format(d, "yyyyMMdd");
  const first = parseDay(event.date);
  const last = event.endDate ? parseDay(event.endDate) : first;
  const at = (d: Date, time: string) => `${day(d)}T${time.replace(":", "")}00`;
  const sameDay = isSameDay(first, last);
  // One day with both times: a timed entry. Otherwise whole days, where
  // Google counts the end date as the day after.
  const dates = sameDay && event.time && event.endTime && event.endTime > event.time
    ? `${at(first, event.time)}/${at(first, event.endTime)}`
    : `${day(first)}/${day(addDays(last, 1))}`;
  return `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&location=${location}&dates=${dates}`;
}

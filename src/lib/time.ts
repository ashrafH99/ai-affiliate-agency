import { DateTime } from "luxon";

/** Monday (YYYY-MM-DD) of the local week containing `at`. */
export function weekStartOf(at: Date, zone: string): string {
  return DateTime.fromJSDate(at, { zone }).startOf("week").toISODate()!;
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: "utc" }).plus({ days }).toISODate()!;
}

/** The week the team should be producing for: on Sunday that is tomorrow's week, otherwise the next one. */
export function nextWeekStart(at: Date, zone: string): string {
  return addDays(weekStartOf(at, zone), 7);
}

export function localDate(at: Date, zone: string): string {
  return DateTime.fromJSDate(at, { zone }).toISODate()!;
}

/** UTC instants of every publishing slot in a week, in order. */
export function weekSlots(weekStart: string, times: string[], zone: string): Date[] {
  const out: Date[] = [];
  for (let d = 0; d < 7; d++) {
    for (const t of [...times].sort()) {
      const [hour, minute] = t.split(":").map(Number);
      out.push(DateTime.fromISO(addDays(weekStart, d), { zone }).set({ hour, minute }).toJSDate());
    }
  }
  return out;
}

export function localDayBounds(at: Date, zone: string): [Date, Date] {
  const s = DateTime.fromJSDate(at, { zone }).startOf("day");
  return [s.toJSDate(), s.plus({ days: 1 }).toJSDate()];
}

export function localMonthBounds(at: Date, zone: string): [Date, Date] {
  const s = DateTime.fromJSDate(at, { zone }).startOf("month");
  return [s.toJSDate(), s.plus({ months: 1 }).toJSDate()];
}

export function fmt(at: Date | string, zone: string, format: string): string {
  const d = typeof at === "string" ? DateTime.fromISO(at, { zone }) : DateTime.fromJSDate(at, { zone });
  return d.setLocale("en-GB").toFormat(format);
}

/** Run with: npx tsx --test test/events.test.ts */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dateHint, eventMatches, eventOnDay, eventTimes, formatEventRange, getGoogleCalendarLink, parseDay, startsIn } from "../src/lib/eventDates";

const now = new Date(2027, 0, 29, 18, 0); // Friday 29 January 2027, evening
const week = { date: "2027-01-28", endDate: "2027-01-31" };

test("a stored date is the same day in every time zone", () => {
  const d = parseDay("2027-01-06");
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2027, 0, 6, 0]);
  assert.equal(dateHint("2027-01-06"), "Wednesday 6 January 2027");
  assert.equal(dateHint(""), "Day, month and year");
});
test("upcoming keeps an event until its last day is over", () => {
  assert.equal(eventMatches(week, "upcoming", undefined, now), true);
  assert.equal(eventMatches({ date: "2027-01-29" }, "upcoming", undefined, now), true);
  assert.equal(eventMatches({ date: "2027-01-28" }, "upcoming", undefined, now), false);
});
test("week and month filters count events that only overlap them", () => {
  assert.equal(eventMatches(week, "week", undefined, now), true);
  assert.equal(eventMatches({ date: "2027-01-30", endDate: "2027-02-02" }, "next-month", undefined, now), true);
  assert.equal(eventMatches({ date: "2027-01-31" }, "next-month", undefined, now), false);
  assert.equal(eventMatches({ date: "2027-01-01" }, "month", undefined, now), true);
});
test("a custom range works with either end empty", () => {
  assert.equal(eventMatches(week, "range", { start: "2027-01-31", end: "" }, now), true);
  assert.equal(eventMatches(week, "range", { start: "", end: "2027-01-27" }, now), false);
  assert.equal(eventMatches(week, "range", { start: "", end: "" }, now), true);
});
test("calendar days and ranges", () => {
  assert.equal(eventOnDay(week, new Date(2027, 0, 31, 23)), true);
  assert.equal(eventOnDay(week, new Date(2027, 1, 1)), false);
  assert.deepEqual([formatEventRange(week).shortLabel, formatEventRange(week).dayCount], ["Jan 28–31", 4]);
});
test("an event without a time shows none", () => {
  assert.equal(eventTimes({}), "");
  assert.equal(eventTimes({ time: "09:00", endTime: "17:00" }), "09:00 – 17:00");
});
test("Google Calendar link", () => {
  assert.match(getGoogleCalendarLink({ title: "A", ...week }), /dates=20270128\/20270201$/);
  assert.match(getGoogleCalendarLink({ title: "A", date: "2027-01-06", time: "10:00", endTime: "12:30" }), /dates=20270106T100000\/20270106T123000$/);
});
test("the preview counts whole days to an event, and says nothing once it is over", () => {
  assert.equal(startsIn({ date: "2027-02-02" }, now), "Starts in 4 days");
  assert.equal(startsIn({ date: "2027-01-30" }, now), "Starts tomorrow");
  assert.equal(startsIn({ date: "2027-01-29" }, now), "On now");
  assert.equal(startsIn(week, now), "On now");
  assert.equal(startsIn({ date: "2027-01-28" }, now), "");
});

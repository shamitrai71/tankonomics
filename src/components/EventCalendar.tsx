/**
 * Month calendar for events. Phones and tablets show up to three dots on a
 * day; computers show event names. Choosing a day lists that day's events below in
 * full; with no day chosen, the list is the whole month. Choosing the same
 * day again clears it.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek,
} from "date-fns";
import { eventOnDay, parseDay } from "../lib/eventDates";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const count = (n: number) => `${n} ${n === 1 ? "event" : "events"}`;

export function EventCalendar({ events, onOpen, renderEvent }: {
  events: any[];
  onOpen: (event: any) => void;
  renderEvent: (event: any) => ReactNode;
}) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [picked, setPicked] = useState<Date | null>(null);
  const today = new Date();

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) })
      .map((day) => ({ day, events: events.filter((e) => eventOnDay(e, day)) })),
    [events, month]
  );
  const inMonth = useMemo(
    () => events.filter((e) => parseDay(e.date) <= endOfMonth(month) && parseDay(e.endDate || e.date) >= month),
    [events, month]
  );
  const listed = picked ? events.filter((e) => eventOnDay(e, picked)) : inMonth;
  const next = inMonth.length ? null : events.find((e) => parseDay(e.date) > endOfMonth(month));

  const go = (to: Date) => { setMonth(startOfMonth(to)); setPicked(null); };
  const pick = (day: Date) => {
    if (!isSameMonth(day, month)) setMonth(startOfMonth(day));
    setPicked(picked && isSameDay(picked, day) ? null : day);
  };
  const arrow = "w-11 h-11 lg:w-9 lg:h-9 bg-bg-main border border-border-main rounded-lg flex items-center justify-center text-text-body hover:border-text-heading transition-colors";

  return (
    <div className="space-y-4">
      <div className="bg-bg-card border border-border-main rounded-2xl p-3 sm:p-5 lg:p-6">
        <div className="flex items-center gap-2 mb-3 lg:mb-5 pl-1 lg:pl-0">
          <h2 className="font-display text-lg lg:text-2xl text-text-heading mr-auto" aria-live="polite">{format(month, "MMMM yyyy")}</h2>
          {!isSameMonth(month, today) && (
            <button type="button" onClick={() => go(today)} className="h-11 lg:h-9 px-3 rounded-lg text-[14px] font-medium text-primary hover:bg-bg-main">Today</button>
          )}
          <button type="button" onClick={() => go(addMonths(month, -1))} className={arrow} aria-label="Previous month"><ChevronLeft className="w-4 h-4" strokeWidth={1.75} /></button>
          <button type="button" onClick={() => go(addMonths(month, 1))} className={arrow} aria-label="Next month"><ChevronRight className="w-4 h-4" strokeWidth={1.75} /></button>
        </div>

        <div className="grid grid-cols-7" aria-hidden="true">
          {WEEK.map((d) => (
            <div key={d} className="pb-1.5 lg:py-2 text-center eyebrow text-text-body">
              <span className="lg:hidden">{d[0]}</span><span className="hidden lg:inline">{d}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 lg:gap-px lg:bg-border-main lg:border lg:border-border-main lg:rounded-xl lg:overflow-hidden">
          {days.map(({ day, events: evs }) => {
            const here = isSameMonth(day, month);
            const isPicked = !!picked && isSameDay(picked, day);
            const isToday = isSameDay(day, today);
            return (
              <div key={day.toISOString()} className={`relative lg:min-h-[104px] lg:p-1.5 ${isPicked ? "lg:bg-primary/5" : "lg:bg-bg-card"}`}>
                <button
                  type="button"
                  onClick={() => pick(day)}
                  aria-pressed={isPicked}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={`${format(day, "EEEE d MMMM")}, ${evs.length ? count(evs.length) : "no events"}`}
                  className="w-full lg:w-full min-h-12 lg:min-h-0 flex flex-col items-center lg:block"
                >
                  <span className={`w-8 h-8 lg:w-7 lg:h-7 flex items-center justify-center rounded-full text-[14px] lg:text-[13px] tabular ${
                    isPicked ? "bg-primary text-white font-semibold"
                      : isToday ? "ring-1 ring-inset ring-primary text-primary font-semibold"
                      : here ? `text-text-heading ${evs.length ? "font-semibold" : ""}` : "text-steel"
                  }`}>{format(day, "d")}</span>
                  <span className="lg:hidden h-1.5 mt-0.5 flex gap-[3px]">
                    {evs.slice(0, 3).map((e) => <span key={e.id} className={`w-1.5 h-1.5 rounded-full ${here ? "bg-accent" : "bg-steel"}`} />)}
                  </span>
                </button>
                <div className={`hidden lg:block space-y-1 mt-1 ${here ? "" : "opacity-60"}`}>
                  {evs.slice(0, 2).map((e) => (
                    <button key={e.id} type="button" onClick={() => onOpen(e)} title={e.title}
                      className="w-full text-left px-1.5 py-1 bg-bg-main hover:bg-primary/10 hover:text-primary rounded text-[12px] leading-tight text-text-heading">
                      <span className="line-clamp-2">{e.title}</span>
                    </button>
                  ))}
                  {evs.length > 2 && (
                    <button type="button" onClick={() => { if (!isPicked) pick(day); }} className="px-1.5 eyebrow tabular text-accent hover:underline">
                      +{evs.length - 2} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <section aria-label="Events on the chosen dates">
        <div className="flex items-center gap-2 min-h-11 mb-2" aria-live="polite">
          <h3 className="text-[15px] font-semibold text-text-heading">
            {picked ? format(picked, "EEEE d MMMM") : format(month, "MMMM yyyy")}
            <span className="font-normal text-text-body"> · {listed.length ? count(listed.length) : "no events"}</span>
          </h3>
          {picked && (
            <button type="button" onClick={() => setPicked(null)} className="ml-auto h-11 lg:h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-[14px] font-medium text-primary hover:bg-bg-card">
              <X className="w-4 h-4" /> Whole month
            </button>
          )}
        </div>
        <div className="space-y-3">{listed.map(renderEvent)}</div>
        {!picked && next && (
          <button type="button" onClick={() => go(parseDay(next.date))} className="h-11 px-4 inline-flex items-center gap-2 bg-bg-card border border-border-main rounded-xl text-[14px] font-medium text-text-heading hover:border-text-heading">
            Go to {format(parseDay(next.date), "MMMM yyyy")} <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </section>
    </div>
  );
}

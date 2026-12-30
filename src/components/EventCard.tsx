/** One event in the Events list and under the calendar. */
import { IconSwap } from "./Effects";
import { Bell, BellOff, CalendarDays, CheckCircle2, Clock, MapPin, Users } from "lucide-react";
import { format } from "date-fns";
import { cloudinaryUrl } from "../lib/cloudinary";
import { eventTimes, formatEventRange, parseDay } from "../lib/eventDates";

export function EventCard({ event, attending, attendees, reminded, onOpen, onRemind, onPreview, previewed = false }: {
  event: any;
  attending: boolean;
  attendees: number;
  reminded: boolean;
  onOpen: () => void;
  onRemind: () => void;
  /** Wide screens: show this event in the preview beside the list. */
  onPreview?: () => void;
  previewed?: boolean;
}) {
  const day = parseDay(event.date);
  const range = formatEventRange(event);
  const times = eventTimes(event);
  return (
    <article
      onClick={onOpen}
      onMouseEnter={onPreview}
      onFocus={onPreview}
      className={`bg-bg-card border border-border-main rounded-2xl p-4 sm:p-5 cursor-pointer group flex flex-wrap sm:flex-nowrap gap-3 sm:gap-5 items-start ${event.isFeatured ? "glow-pulse" : "glow-hover"} ${previewed ? "is-previewed" : ""}`}
    >
      {/* Phones: date, logo and reminder share the top row and the name
          takes the full card width below. From sm up: one row. */}
      <div className="w-16 bg-bg-main border border-border-main rounded-xl flex flex-col items-center justify-center shrink-0 py-2">
        <span className="eyebrow tabular text-text-body">{format(day, "MMM")}</span>
        <span className="font-display text-3xl text-text-heading leading-none tabular">{format(day, "dd")}</span>
        {range.isMultiDay && <span className="eyebrow tabular text-accent mt-1">+{range.dayCount - 1}d</span>}
      </div>

      {event.logoUrl && (
        <div className="w-16 h-16 bg-white border border-border-main rounded-xl flex items-center justify-center overflow-hidden shrink-0">
          <img src={cloudinaryUrl(event.logoUrl, 160)} className="w-full h-full object-contain p-1.5 grow" alt="" loading="lazy" />
        </div>
      )}

      <div className="order-last sm:order-none basis-full sm:basis-0 sm:flex-1 min-w-0">
        {(range.isMultiDay || attending) && (
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {range.isMultiDay && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded eyebrow tabular bg-accent/10 text-accent border border-accent/20">
                <CalendarDays className="w-2.5 h-2.5" strokeWidth={2} />
                {range.shortLabel}
              </span>
            )}
            {attending && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded eyebrow tabular bg-accent/10 text-accent border border-accent/20">
                <CheckCircle2 className="w-2.5 h-2.5" strokeWidth={2} />
                Attending
              </span>
            )}
          </div>
        )}
        <h3 className="font-display text-[17px] sm:text-xl text-text-heading leading-snug sm:leading-tight group-hover:text-accent transition-colors break-words">
          <button type="button" className="text-left cursor-pointer" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{event.title}</button>
        </h3>
        <div className="flex items-center gap-x-4 gap-y-1 mt-2 flex-wrap text-text-body">
          <span className="eyebrow tabular inline-flex items-center gap-1.5">
            <Clock className="w-3 h-3" strokeWidth={1.75} />
            {format(day, "EEE")}{times && ` · ${times}`}
          </span>
          {event.location && (
            <span className="eyebrow tabular inline-flex items-start gap-1.5 min-w-0">
              <MapPin className="w-3 h-3 mt-[3px] shrink-0" strokeWidth={1.75} />
              {event.location}
            </span>
          )}
          {attendees > 0 && (
            <span className="eyebrow tabular inline-flex items-center gap-1.5">
              <Users className="w-3 h-3" strokeWidth={1.75} />
              {attendees} attending
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onRemind(); }}
        className={`w-11 h-11 sm:w-9 sm:h-9 ml-auto sm:ml-0 flex items-center justify-center rounded-lg transition-all shrink-0 ${
          reminded ? "bg-accent/10 text-accent" : "text-text-body hover:text-text-heading hover:bg-bg-main"
        }`}
        title={reminded ? "Remove reminder" : "Set reminder"}
        aria-label={`${reminded ? "Remove reminder" : "Set reminder"}: ${event.title}`}
        aria-pressed={reminded}
      >
        <IconSwap on={reminded} a={BellOff} b={Bell} />
      </button>
    </article>
  );
}

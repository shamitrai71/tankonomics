/**
 * The linked preview beside the Events list, on wide screens only. It follows
 * the event under the pointer or keyboard focus. Phones and tablets have no
 * hover, so they never load it.
 */
import { ArrowRight, Bell, BellOff, CalendarDays, Clock, MapPin } from "lucide-react";
import { cloudinaryUrl } from "../lib/cloudinary";
import { eventTimes, formatEventRange, startsIn } from "../lib/eventDates";
import { IconSwap } from "./Effects";
import { SafeImage } from "./SafeImage";

export function EventPreview({ event, reminded, onOpen, onRemind }: {
  event: any;
  reminded: boolean;
  onOpen: () => void;
  onRemind: () => void;
}) {
  const times = eventTimes(event);
  const when = startsIn(event);
  return (
    <aside aria-label="Event preview" className="sticky top-20 self-start bg-bg-card border border-border-main rounded-2xl overflow-hidden shadow-card">
      {/* The key replays the fade each time the event changes. */}
      <div key={event.id} className="fade-in">
        <div className="relative aspect-[3/1] bg-primary overflow-hidden">
          {event.imageUrl
            ? <SafeImage src={cloudinaryUrl(event.imageUrl, 800)} className="w-full h-full object-cover" alt="" />
            : <div className="w-full h-full bg-gradient-to-br from-primary to-accent" />}
          {when && <span className="absolute left-3 bottom-3 px-2.5 py-1 rounded-lg bg-white text-text-heading text-[12px] font-medium shadow-card">{when}</span>}
        </div>
        <div className="p-5">
          <h2 className="font-display text-lg text-text-heading leading-snug break-words">{event.title}</h2>
          <ul className="mt-3 space-y-2 text-[14px] text-text-body">
            <li className="flex gap-2.5"><CalendarDays className="w-4 h-4 mt-0.5 shrink-0 text-accent" strokeWidth={1.75} />{formatEventRange(event).longLabel}</li>
            {times && <li className="flex gap-2.5"><Clock className="w-4 h-4 mt-0.5 shrink-0 text-accent" strokeWidth={1.75} />{times}</li>}
            {event.location && <li className="flex gap-2.5"><MapPin className="w-4 h-4 mt-0.5 shrink-0 text-accent" strokeWidth={1.75} />{event.location}</li>}
          </ul>
          {event.description && <p className="mt-4 text-[14px] text-text-body leading-relaxed line-clamp-5 whitespace-pre-line">{event.description}</p>}
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={onOpen} className="group flex-1 min-h-11 inline-flex items-center justify-center gap-2 bg-primary text-white rounded-xl text-[14px] font-medium">
              View event <ArrowRight className="nudge w-4 h-4" strokeWidth={1.75} />
            </button>
            <button type="button" onClick={onRemind} aria-pressed={reminded} aria-label={reminded ? "Remove reminder" : "Set reminder"} title={reminded ? "Remove reminder" : "Set reminder"}
              className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border transition-colors ${reminded ? "bg-accent/10 text-accent border-accent/20" : "border-border-main text-text-body hover:text-text-heading hover:bg-bg-main"}`}>
              <IconSwap on={reminded} a={BellOff} b={Bell} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

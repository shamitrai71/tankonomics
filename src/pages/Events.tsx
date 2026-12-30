/**
 * Events — list and calendar. One row of date chips sits above the list on
 * every screen size; the calendar has its own day picker, so it hides them.
 */

import { EmptyState } from "../components/EmptyState";
import { EventPreview } from "../components/EventPreview";
import { LEAVE } from "../lib/motion";
import { Handoff, RollingNumber, SkeletonCards } from "../components/Effects";
import { premiumCompanies } from "../lib/publishing";
import { PageHeader, PageSearch, Segmented } from "../components/PageHeader";
import { useCollection, createDocument, removeDocument } from "../hooks/useFirestore";
import { useCategories } from "../hooks/useCachedCollection";
import { useAuth } from "../App";
import { usePageCopy } from "../lib/pageCopy";
import { orderBy, where, serverTimestamp } from "firebase/firestore";
import { Bell, Building2, Calendar as CalendarIcon, CalendarDays, ChevronRight, List, X } from "lucide-react";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { CategorySelector } from "../components/CategorySelector";
import { DateField, Field, TextField } from "../components/Field";
import { EventCard } from "../components/EventCard";
import { EventCalendar } from "../components/EventCalendar";
import { eventMatches, type EventFilter } from "../lib/eventDates";
import { toast } from "../lib/dialogs";

type FilterId = EventFilter | "saved";
const FILTERS: { id: FilterId; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "next-month", label: "Next month" },
  { id: "saved", label: "My reminders" },
  { id: "range", label: "Choose dates" },
  { id: "all", label: "All dates" },
];

/** True from 1280 px up, on devices with a real pointer. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1280px) and (hover: hover)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);
  return wide;
}

export default function Events() {
  const copy = usePageCopy("events");
  const { user, profile, isAdmin, ownedCompanies: allOwned } = useAuth();
  const ownedCompanies = premiumCompanies(allOwned);
  const navigate = useNavigate();
  const [view, setView] = useState<"list" | "calendar">("list");
  const [dateFilter, setDateFilter] = useState<FilterId>("upcoming");
  const [searchTerm, setSearchTerm] = useState("");
  const [range, setRange] = useState<{ start: string; end: string }>({ start: "", end: "" });
  const [isCreating, setIsCreating] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: "",
    description: "",
    date: format(new Date(), "yyyy-MM-dd"),
    endDate: "",
    time: "10:00",
    endTime: "",
    location: "",
    imageUrl: "",
    categoryIds: [] as string[],
    companyId: "",
    companyName: "",
    companyLogo: "",
  });

  useEffect(() => {
    if (isCreating && ownedCompanies.length === 1 && !newEvent.companyId) {
      setNewEvent((prev) => ({
        ...prev,
        companyId: ownedCompanies[0].id,
        companyName: ownedCompanies[0].name,
        companyLogo: ownedCompanies[0].logo,
      }));
    }
  }, [isCreating, ownedCompanies]);

  const handleCreateEvent = async () => {
    if (!newEvent.title.trim() || !newEvent.date) return;
    if (!isAdmin && !newEvent.companyId) { toast("Choose the company this event is from."); return; }

    if (newEvent.endDate && newEvent.endDate < newEvent.date) {
      toast("End date cannot be earlier than the start date.");
      return;
    }

    try {
      const payload: any = {
        title: newEvent.title.trim(),
        date: newEvent.date,
        organizerUid: user?.uid,
        createdAt: serverTimestamp(),
      };
      if (newEvent.endDate && newEvent.endDate !== newEvent.date) {
        payload.endDate = newEvent.endDate;
      }
      if (newEvent.time?.trim()) payload.time = newEvent.time;
      if (newEvent.endTime?.trim()) payload.endTime = newEvent.endTime;
      if (newEvent.location?.trim()) payload.location = newEvent.location.trim();
      if (newEvent.description?.trim()) payload.description = newEvent.description.trim();
      if (newEvent.imageUrl?.trim()) payload.imageUrl = newEvent.imageUrl.trim();
      if (Array.isArray(newEvent.categoryIds) && newEvent.categoryIds.length > 0) {
        payload.categoryIds = newEvent.categoryIds;
      }
      if (newEvent.companyId) {
        payload.companyId = newEvent.companyId;
        payload.companyName = newEvent.companyName;
        payload.companyLogo = newEvent.companyLogo;
      }

      await createDocument("events", payload);
      setNewEvent({
        title: "",
        description: "",
        date: format(new Date(), "yyyy-MM-dd"),
        endDate: "",
        time: "10:00",
        endTime: "",
        location: "",
        imageUrl: "",
        categoryIds: [],
        companyId: "",
        companyName: "",
        companyLogo: "",
      });
      setIsCreating(false);
    } catch (err: any) {
      console.error("Event create failed:", err);
      toast(
        `Failed to save event: ${err?.message || "unknown error"}.\n\n` +
        `If this is a permissions error, the Firestore rules likely haven't been deployed. ` +
        `Run \`firebase deploy --only firestore:rules\` from the project root.`
      );
    }
  };

  const { data: events, loading } = useCollection<any>("events", [orderBy("date", "asc")]);
  const { data: userReminders } = useCollection<any>("event_reminders", [where("userUid", "==", user?.uid || "")]);
  const { data: categories } = useCategories();
  const { data: allAttendees } = useCollection<any>("event_attendees");

  const isAttending = (eventId: string) => {
    if (!user || !allAttendees) return false;
    return allAttendees.some((a: any) => a.eventId === eventId && a.userUid === user.uid);
  };

  const attendeeCount = (eventId: string) => {
    if (!allAttendees) return 0;
    return allAttendees.filter((a: any) => a.eventId === eventId).length;
  };

  const isReminded = (eventId: string) => userReminders.some((r) => r.eventId === eventId);

  const toggleReminder = async (event: any) => {
    if (!user) return;
    const reminder = userReminders.find((r) => r.eventId === event.id);
    if (reminder) {
      await removeDocument("event_reminders", reminder.id);
    } else {
      await createDocument("event_reminders", {
        eventId: event.id,
        userUid: user.uid,
        eventName: event.title,
        eventDate: event.date,
        reminderSent: false,
      });
    }
  };

  const found = useMemo(() => {
    const words = searchTerm.trim().toLowerCase();
    if (!words) return events || [];
    return (events || []).filter((e: any) =>
      [e.title, e.description, e.location, e.companyName].some((v) => v?.toLowerCase().includes(words)));
  }, [events, searchTerm]);

  const matches = (event: any, filter: FilterId) =>
    filter === "saved" ? isReminded(event.id) : eventMatches(event, filter, range);
  const shown = found.filter((e: any) => matches(e, dateFilter));
  // Numbers on the chips, so nobody taps through to an empty list.
  const counts: Partial<Record<FilterId, number>> = {};
  if (!loading) for (const f of FILTERS) if (f.id !== "range") counts[f.id] = found.filter((e: any) => matches(e, f.id)).length;

  // Wide screens: the preview follows the pointer after a short pause, so
  // crossing other cards on the way to it doesn't change it.
  const wide = useWide();
  const [previewId, setPreviewId] = useState("");
  const pause = useRef(0);
  useEffect(() => () => clearTimeout(pause.current), []);
  const previewSoon = (id: string) => {
    clearTimeout(pause.current);
    pause.current = window.setTimeout(() => setPreviewId(id), 120);
  };
  const previewed = wide && view === "list" ? shown.find((e: any) => e.id === previewId) || shown[0] : undefined;

  const openEvent = (event: any) => navigate(`/events/${event.id}`);
  const renderEvent = (event: any) => (
    <EventCard
      key={event.id}
      event={event}
      attending={isAttending(event.id)}
      attendees={attendeeCount(event.id)}
      reminded={isReminded(event.id)}
      onOpen={() => openEvent(event)}
      onRemind={() => toggleReminder(event)}
      onPreview={previewed && (() => previewSoon(event.id))}
      previewed={previewed?.id === event.id}
    />
  );

  return (
    <div className="min-h-screen bg-bg-main">
      <div className="page-frame pt-3 md:pt-4 pb-8">
        {/* Heading */}
        <PageHeader
          title={copy.title}
          add={{ label: "Add event", onClick: () => setIsCreating(true), allowed: isAdmin || ownedCompanies.length > 0 }}
        >
          <Segmented
            label="View"
            value={view}
            options={[{ key: "list", label: "List", icon: List }, { key: "calendar", label: "Calendar", icon: CalendarDays }]}
            onChange={(k) => setView(k)}
          />
          <PageSearch value={searchTerm} onChange={setSearchTerm} label="Search events" />
        </PageHeader>

        <div className="space-y-4">
            {/* Create event composer (inline) */}
            <AnimatePresence>
              {isCreating && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0, transition: LEAVE }}
                  className="bg-bg-card border border-border-main rounded-2xl overflow-hidden"
                >
                  <div className="px-6 py-5 border-b border-border-main flex items-baseline justify-between">
                    <div>
                      <h2 className="font-display text-lg text-text-heading">Add an event</h2>
                    </div>
                    <button onClick={() => setIsCreating(false)} aria-label="Close" className="w-11 h-11 -my-2 -mr-3 inline-flex items-center justify-center hover:bg-bg-main rounded-xl transition-colors text-text-soft">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-6 space-y-5">
                    <Field label="Title">
                      <input
                        type="text"
                        value={newEvent.title}
                        onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
                        placeholder="e.g. API 653 inspection workshop"
                      />
                    </Field>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <DateField label="Start date" value={newEvent.date} onChange={(date) => setNewEvent({ ...newEvent, date })} />
                      <DateField label="End date" optional value={newEvent.endDate} min={newEvent.date || undefined} onChange={(endDate) => setNewEvent({ ...newEvent, endDate })} />
                    </div>

                    {newEvent.endDate && newEvent.endDate !== newEvent.date && (
                      <div className="px-4 py-2 bg-accent/10 border border-accent/20 rounded-xl">
                        <p className="eyebrow tabular text-accent">
                          Multi-day session ·{" "}
                          {Math.round(
                            (new Date(newEvent.endDate).getTime() - new Date(newEvent.date).getTime()) / 86400000
                          ) + 1}{" "}
                          days
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="Start time">
                        <input
                          type="time"
                          value={newEvent.time}
                          onChange={(e) => setNewEvent({ ...newEvent, time: e.target.value })}
                        />
                      </Field>
                      <TextField label="End time" optional type="time" value={newEvent.endTime} onChange={(endTime) => setNewEvent({ ...newEvent, endTime })} />
                    </div>

                    <Field label="Location">
                      <input
                        type="text"
                        value={newEvent.location}
                        onChange={(e) => setNewEvent({ ...newEvent, location: e.target.value })}
                        placeholder="Physical venue or virtual link"
                      />
                    </Field>

                    <Field label="Cover image link" optional>
                      <input
                        type="text"
                        value={newEvent.imageUrl}
                        onChange={(e) => setNewEvent({ ...newEvent, imageUrl: e.target.value })}
                        placeholder="https://…"
                      />
                    </Field>

                    {ownedCompanies.length > 0 && (
                      <div>
                        <span className="eyebrow tabular text-text-soft mb-2 block">Hosting on behalf of</span>
                        <div className="flex flex-wrap gap-2">
                          {ownedCompanies.map((company) => (
                            <button
                              key={company.id}
                              onClick={() =>
                                setNewEvent({
                                  ...newEvent,
                                  companyId: company.id,
                                  companyName: company.name,
                                  companyLogo: company.logo,
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium border transition-all ${
                                newEvent.companyId === company.id
                                  ? "bg-text-heading text-bg-card border-text-heading"
                                  : "bg-bg-main border-border-main text-text-body hover:border-text-heading"
                              }`}
                            >
                              {company.logo ? (
                                <img src={company.logo} className="w-3.5 h-3.5 rounded object-contain" alt="" />
                              ) : (
                                <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              )}
                              {company.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <span className="eyebrow tabular text-text-soft mb-2 block">Sectors</span>
                      <CategorySelector
                        categories={categories}
                        selectedIds={newEvent.categoryIds}
                        onChange={(ids) => setNewEvent({ ...newEvent, categoryIds: ids })}
                      />
                    </div>

                    <Field label="Description">
                      <textarea
                        value={newEvent.description}
                        onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                        placeholder="Agenda, speakers, attendance criteria…" className="h-28"
                      />
                    </Field>

                    <div className="flex justify-end gap-3 pt-3 border-t border-border-main">
                      <button onClick={() => setIsCreating(false)} className="min-h-11 px-4 text-[14px] font-medium text-text-body hover:text-text-heading">
                        Cancel
                      </button>
                      <button
                        onClick={handleCreateEvent}
                        disabled={!newEvent.title.trim() || !newEvent.date}
                        className="inline-flex items-center gap-2 bg-text-heading text-bg-card px-5 py-2.5 rounded-xl text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all"
                      >
                        Add event
                        <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {view === "calendar" ? (
              <EventCalendar events={found} onOpen={openEvent} renderEvent={renderEvent} />
            ) : (
              <>
                <div role="group" aria-label="Filter by date" className="chip-row">
                  {FILTERS.map((f) => {
                    const n = counts[f.id];
                    return (
                      <button key={f.id} type="button" aria-pressed={dateFilter === f.id} onClick={() => setDateFilter(f.id)} className="chip">
                        {f.id === "saved" && <Bell className="w-4 h-4" strokeWidth={1.75} />}
                        {f.id === "range" && <CalendarDays className="w-4 h-4" strokeWidth={1.75} />}
                        {f.label}
                        {n !== undefined && <span className="chip-count"><RollingNumber value={n} /></span>}
                      </button>
                    );
                  })}
                </div>

                {dateFilter === "range" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                    <DateField label="From" value={range.start} max={range.end || undefined} onChange={(start) => setRange({ ...range, start })} />
                    <DateField label="To" value={range.end} min={range.start || undefined} onChange={(end) => setRange({ ...range, end })} />
                  </div>
                )}

                <div className={previewed ? "grid grid-cols-[minmax(0,1fr)_360px] gap-5" : ""} onMouseLeave={() => clearTimeout(pause.current)}>
                <Handoff loading={loading} skeleton={<SkeletonCards count={4} />} className="space-y-3">
                  {shown.length === 0 ? (
                  <EmptyState
                    icon={dateFilter === "saved" ? Bell : CalendarDays}
                    title={dateFilter === "saved" ? "No reminders yet" : searchTerm ? "No matching events" : "No events on these dates"}
                    text={dateFilter === "saved" ? "Tap the bell on an event to keep it here." : "Try other dates or search words."}
                  />
                ) : (
                  shown.map(renderEvent)
                )}
                </Handoff>
                {previewed && !loading && <EventPreview event={previewed} reminded={isReminded(previewed.id)} onOpen={() => openEvent(previewed)} onRemind={() => toggleReminder(previewed)} />}
                </div>
              </>
            )}
        </div>
      </div>
    </div>
  );
}

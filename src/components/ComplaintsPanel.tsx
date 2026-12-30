/** Admin → Complaints: what is open and by when, what was settled, and copies of removed content. */
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { orderBy } from "firebase/firestore";
import { removeDocument, useCollection } from "../hooks/useFirestore";
import { COMPLAINT_KINDS, DEFAULT_KIND, dueText, millis, span, type ComplaintKind } from "../lib/complaints";
import { decideComplaint, IMAGE_LEFT, logComplaint, restoreContent } from "../lib/complaintActions";
import { confirmDialog, toast } from "../lib/dialogs";
import { StatusButton } from "./Effects";
import { Field, TextField } from "./Field";
import { Segmented } from "./PageHeader";

const TYPE: Record<string, string> = { post: "Post", comment: "Comment", topic: "Forum topic", profile: "Member", news: "News", job: "Job", event: "Event", survey: "Survey", company: "Company page", group: "Group" };
const REMOVABLE = ["post", "comment", "topic", "job", "event", "survey"];
const DECISION: Record<string, string> = { keep: "Left up", remove: "Removed", suspend: "Member suspended", settle: "Settled another way" };

export const dueAt = (r: any) => millis(r.dueAt) || millis(r.createdAt) + COMPLAINT_KINDS[DEFAULT_KIND].hours * 3_600_000;

export function complaintLink(r: any): string {
  const p = String(r.targetPath || "").split("/");
  if (p[0] === "groups") return p[3] ? `/groups/${p[1]}/posts/${p[3]}` : `/groups/${p[1]}`;
  const root = ({ users: "/profile/", posts: "/post/", news: "/news/", forum_topics: "/forums/", events: "/events/", companies: "/business/" } as Record<string, string>)[p[0]];
  return root ? root + p[1] : p[0] === "jobs" ? "/jobs" : p[0] === "surveys" ? "/surveys" : /^https?:\/\//.test(r.link || "") ? r.link : "";
}

export function ComplaintsPanel() {
  const [view, setView] = useState<"open" | "settled" | "removed">("open");
  const [adding, setAdding] = useState(false);
  const { data: reports, loading } = useCollection<any>("reports", [orderBy("createdAt", "desc")]);
  const { data: removed } = useCollection<any>("removed_content", [], view === "removed");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  const open = reports.filter((r) => r.status === "pending").sort((a, b) => dueAt(a) - dueAt(b));
  const settled = reports.filter((r) => r.status !== "pending");
  const copies = removed.filter((r) => !r.parent).sort((a, b) => millis(b.removedAt) - millis(a.removedAt));
  const empty = "px-5 py-12 text-center text-[15px] text-text-body bg-bg-card border border-border-main rounded-2xl";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Show" value={view} onChange={(v) => setView(v as typeof view)} options={[
          { key: "open", label: `Open (${open.length})` }, { key: "settled", label: "Settled" }, { key: "removed", label: "Removed content" }]} />
        <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className="ml-auto min-h-11 inline-flex items-center gap-2 px-4 rounded-xl border border-border-main bg-bg-card text-[14px] font-medium text-text-heading hover:bg-bg-main">
          <Plus className="w-4 h-4" /> Add a complaint
        </button>
      </div>
      {adding && <AddComplaint onDone={() => setAdding(false)} />}
      {view === "open" && (open.length ? open.map((r) => <OpenComplaint key={r.id} r={r} now={now} />) : <p className={empty}>{loading ? "Loading…" : "No open complaints."}</p>)}
      {view === "settled" && (settled.length ? settled.map((r) => <Settled key={r.id} r={r} />) : <p className={empty}>Nothing settled yet.</p>)}
      {view === "removed" && (
        <>
          <p className="text-[14px] text-text-body">Copies are kept for 180 days, as Indian rules require, and then deleted. Members can’t see them.</p>
          {copies.length ? copies.map((c) => <Copy key={c.id} c={c} />) : <p className={empty}>No removed content.</p>}
        </>
      )}
    </div>
  );
}

const card = "bg-bg-card border border-border-main rounded-2xl p-5";
const small = "text-[13px] text-text-body";

function About({ r }: { r: any }) {
  const link = complaintLink(r);
  return (
    <>
      <p className="mt-3 text-[15px] leading-relaxed text-text-heading whitespace-pre-line break-words">{r.reason}</p>
      <p className={`mt-1 ${small}`}>From {r.reporterName || "a member who has left"}{r.reporterEmail ? `, ${r.reporterEmail}` : ""}</p>
      {(r.targetText || r.targetName || link) && (
        <div className="mt-3 rounded-xl bg-bg-main border border-border-main px-4 py-3">
          <p className={small}>{TYPE[r.targetType] || "Page"}{!r.targetName ? "" : ["profile", "company", "group"].includes(r.targetType) ? `: ${r.targetName}` : ` by ${r.targetName}`}</p>
          {r.targetText && r.targetText !== r.targetName && <p className="mt-1 text-[14px] text-text-heading break-words line-clamp-4">{r.targetText}</p>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1 min-h-9 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary">Open it <ExternalLink className="w-3.5 h-3.5" /></a>}
        </div>
      )}
    </>
  );
}

function OpenComplaint({ r, now }: { r: any; now: number }) {
  const [action, setAction] = useState<"" | "keep" | "remove" | "suspend" | "settle">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const kind = COMPLAINT_KINDS[(r.kind as ComplaintKind) || DEFAULT_KIND] || COMPLAINT_KINDS[DEFAULT_KIND];
  const left = dueAt(r) - now, late = left <= 0, soon = !late && left <= (kind.hours * 3_600_000) / 4;
  const choices = [
    REMOVABLE.includes(r.targetType) && ["remove", "Remove it"], r.targetUid && ["suspend", "Suspend the member"], ["keep", "Leave it up"], ["settle", "Settled another way"],
  ].filter(Boolean) as ["keep" | "remove" | "suspend" | "settle", string][];

  const go = async () => {
    if (!action) return;
    if (action === "suspend" && !await confirmDialog("Suspend this member? They lose access at once. You can approve them again under Members.", { ok: "Suspend", danger: true })) return;
    setBusy(true);
    try {
      const x = await decideComplaint(r.id, action, note);
      toast(x.settled > 1 ? `Settled, with ${x.settled - 1} more about the same thing.` : "Settled. The people involved have been told.", "success");
      if (x.imageLeft) toast(IMAGE_LEFT, "error");
    } catch (e: any) { toast(e?.message || "That did not work.", "error"); setBusy(false); }
  };
  return (
    <article className={`${card} ${late ? "border-rust" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-medium ${late ? "bg-rust text-white" : soon ? "bg-rust/10 text-rust" : "bg-accent/10 text-accent"}`}>
          {late ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}{late ? `Overdue by ${span(left)}` : `${span(left)} left`}
        </span>
        <span className={small}>{r.ref ? `${r.ref} · ` : ""}due {dueText(dueAt(r))}</span>
      </div>
      <p className="mt-3 text-[14px] font-medium text-text-heading">{kind.label}</p>
      <About r={r} />
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="What to do">
        {choices.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={action === v} onClick={() => setAction(action === v ? "" : v)}
            className={`min-h-11 px-4 rounded-xl border text-[14px] font-medium ${action === v ? "border-primary bg-primary/10 text-primary" : "border-border-main text-text-heading hover:bg-bg-main"}`}>{label}</button>
        ))}
      </div>
      {action && (
        <div className="mt-3">
          <Field label={action === "keep" || action === "settle" ? "Reason, sent to the person who complained" : "Reason, sent to both people"}>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="h-20" />
          </Field>
          <StatusButton busy={busy} disabled={!note.trim()} icon={Check} label="Settle complaint" busyLabel="Settling…" doneLabel="Settled" onClick={go}
            className={`mt-3 min-h-11 px-5 rounded-xl text-white text-[14px] font-medium ${action === "remove" || action === "suspend" ? "bg-rust" : "bg-primary"}`} />
        </div>
      )}
    </article>
  );
}

function Settled({ r }: { r: any }) {
  return (
    <article className={card}>
      <div className="flex items-start justify-between gap-3">
        <p className={small}><b className="text-text-heading">{DECISION[r.decision] || (r.status === "dismissed" ? "Left up" : "Settled")}</b>{r.decidedAt ? `, ${dueText(millis(r.decidedAt))}` : ""}{r.ref ? ` · ${r.ref}` : ""}{r.late ? " · after the deadline" : ""}</p>
        <button type="button" aria-label="Delete this record" onClick={async () => { if (await confirmDialog("Delete this record? Keep it if anyone may ask about the complaint later.", { ok: "Delete", danger: true })) removeDocument("reports", r.id).catch(() => toast("It wasn't deleted. Try again in a moment.", "error")); }}
          className="w-11 h-11 -mt-3 -mr-3 flex items-center justify-center text-text-body hover:text-rust"><Trash2 className="w-4 h-4" /></button>
      </div>
      {r.decisionNote && <p className="mt-1 text-[14px] text-text-body">Reason given: {r.decisionNote}</p>}
      <About r={r} />
    </article>
  );
}

function Copy({ c }: { c: any }) {
  const [busy, setBusy] = useState(false);
  const back = async () => {
    if (!await confirmDialog("Put this back? Its author will be told.", { ok: "Put it back" })) return;
    setBusy(true);
    try { await restoreContent(c.id); toast("It is back.", "success"); } catch (e: any) { toast(e?.message || "That did not work.", "error"); setBusy(false); }
  };
  return (
    <article className={card}>
      <p className={small}>{TYPE[c.type] || "Content"}{c.authorName ? ` by ${c.authorName}` : ""}, removed {dueText(millis(c.removedAt))}. Kept until {new Intl.DateTimeFormat("en-IN", { dateStyle: "long" }).format(millis(c.keepUntil))}.</p>
      <p className="mt-2 text-[15px] text-text-heading break-words line-clamp-4">{c.text}</p>
      <p className="mt-2 text-[14px] text-text-body">Reason: {c.reason}{c.comments ? ` · ${c.comments} ${c.comments === 1 ? "comment" : "comments"} kept with it` : ""}</p>
      <StatusButton busy={busy} icon={RotateCcw} label="Put it back" busyLabel="Putting it back…" doneLabel="Back" onClick={back} className="mt-2 min-h-11 text-[14px] font-medium text-primary" />
    </article>
  );
}

const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

/** For complaints that reach the Grievance Officer by email, post or phone. */
function AddComplaint({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", email: "", link: "", reason: "", kind: "unlawful" as ComplaintKind, at: localNow() });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const save = async () => {
    setBusy(true);
    try {
      const x = await logComplaint({ ...f, receivedAt: new Date(f.at).getTime() });
      toast(`Added as ${x.ref}. Settle it by ${dueText(x.due)}.`, "success"); onDone();
    } catch (e: any) { toast(e?.message || "It wasn't added.", "error"); setBusy(false); }
  };
  return (
    <form className={`${card} space-y-4`} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3 className="font-display text-lg text-text-heading">Add a complaint that came by email or phone</h3>
      <div className="grid sm:grid-cols-2 gap-4">
        <TextField label="Name" value={f.name} onChange={set("name")} optional />
        <TextField label="Email" value={f.email} onChange={set("email")} optional />
        <TextField label="Tankonomics link" value={f.link} onChange={set("link")} optional />
        <Field label="When it arrived"><input type="datetime-local" value={f.at} max={localNow()} onChange={(e) => set("at")(e.target.value)} /></Field>
      </div>
      <Field label="Kind"><select value={f.kind} onChange={(e) => set("kind")(e.target.value)}>{(Object.keys(COMPLAINT_KINDS) as ComplaintKind[]).map((k) => <option key={k} value={k}>{COMPLAINT_KINDS[k].label}</option>)}</select></Field>
      <Field label="What it says"><textarea value={f.reason} onChange={(e) => set("reason")(e.target.value)} maxLength={2000} className="h-24" /></Field>
      <div className="flex gap-2">
        <StatusButton type="submit" busy={busy} disabled={!f.reason.trim() || !f.at} label="Add complaint" busyLabel="Adding…" doneLabel="Added" className="min-h-11 px-5 rounded-xl bg-primary text-white text-[14px] font-medium" />
        <button type="button" onClick={onDone} className="min-h-11 px-4 rounded-xl border border-border-main text-[14px] font-medium text-text-heading">Cancel</button>
      </div>
    </form>
  );
}

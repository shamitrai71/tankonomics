/** Report something. The answer decides how fast an administrator must act (lib/complaints.ts). */
import { StatusButton } from "./Effects";
import { LEAVE } from "../lib/motion";
import { COMPLAINT_KINDS, dueText, type ComplaintKind } from "../lib/complaints";
import { sendReport } from "../lib/complaintActions";
import { Field } from "./Field";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flag, X as CloseIcon } from "lucide-react";

interface ReportModalProps {
  item: any;
  type: string;
  path: string;
  onClose: () => void;
}
const NAMES: Record<string, string> = { profile: "member", topic: "forum topic", company: "company page", news: "news item" };

export default function ReportModal({ type, path, onClose }: ReportModalProps) {
  const [kind, setKind] = useState<ComplaintKind | "">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ ref: string; due: number } | null>(null);
  const id = useId(), closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const send = async () => {
    if (!kind || !reason.trim() || busy) return;
    setBusy(true); setError("");
    try { setSent(await sendReport(path, kind, reason)); }
    catch (e: any) { setError(e?.message || "Your report wasn't sent. Try again in a moment."); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => e.stopPropagation()}>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} onClick={onClose} className="absolute inset-0 bg-ink/60" />
      <motion.form
        role="dialog" aria-modal="true" aria-labelledby={id}
        onSubmit={(e) => { e.preventDefault(); send(); }}
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, transition: LEAVE }}
        className="relative dialog-panel bg-bg-card border border-border-main rounded-t-2xl sm:rounded-2xl shadow-raised w-full max-w-lg max-h-[90dvh] overflow-y-auto text-left"
      >
        <div className="px-6 pt-5 flex items-start justify-between gap-4">
          <h2 id={id} className="font-display text-lg text-text-heading leading-snug">{sent ? "We’ve received your complaint" : `Report this ${NAMES[type] || type}`}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -mt-2 -mr-3 flex items-center justify-center text-text-body rounded-xl"><CloseIcon className="w-5 h-5" /></button>
        </div>
        {sent ? (
          <div className="px-6 pb-6">
            <p className="mt-1 text-[15px] leading-relaxed text-text-body">Your reference is <b className="text-text-heading">{sent.ref}</b>. We’ll settle it by {dueText(sent.due)}, and send you an alert with the result.</p>
            <button type="button" onClick={onClose} className="mt-6 w-full min-h-11 rounded-xl bg-primary text-white text-[14px] font-medium inline-flex items-center justify-center gap-2"><Check className="w-4 h-4" /> Done</button>
          </div>
        ) : (
          <div className="px-6 pb-6">
            <fieldset className="mt-2 space-y-2">
              <legend className="text-[15px] text-text-body mb-2">What’s wrong? The person you report won’t see your name.</legend>
              {(Object.keys(COMPLAINT_KINDS) as ComplaintKind[]).map((k) => (
                <label key={k} className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${kind === k ? "border-primary bg-primary/5" : "border-border-main hover:bg-bg-main"}`}>
                  <input type="radio" name={id} value={k} checked={kind === k} onChange={() => setKind(k)} className="mt-0.5 w-5 h-5 shrink-0 accent-primary" />
                  <span><span className="block text-[15px] font-medium leading-snug text-text-heading">{COMPLAINT_KINDS[k].label}</span><span className="block mt-0.5 text-[13px] leading-snug text-text-body">{COMPLAINT_KINDS[k].hint}</span></span>
                </label>
              ))}
            </fieldset>
            <Field label="What should we know?" className="mt-4">
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} className="h-24" />
            </Field>
            {error && <p role="alert" className="mt-3 text-[14px] text-rust">{error}</p>}
            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-xl border border-border-main text-[14px] font-medium text-text-heading hover:bg-bg-main">Cancel</button>
              <StatusButton type="submit" icon={Flag} busy={busy} disabled={!kind || !reason.trim()} label="Send report" busyLabel="Sending…" doneLabel="Sent" className="min-h-11 px-5 rounded-xl bg-rust text-white text-[14px] font-medium" />
            </div>
          </div>
        )}
      </motion.form>
    </div>
  );
}

/** A quiet "Report" link with its own dialog, for pages without a menu. */
export function ReportLink({ type, path, label = "Report", className = "" }: { type: string; path: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className={`inline-flex items-center gap-2 min-h-11 text-[13px] text-text-body hover:text-rust ${className}`}>
        <Flag className="w-3.5 h-3.5" strokeWidth={1.75} /> {label}
      </button>
      {createPortal(<AnimatePresence>{open && <ReportModal item={null} type={type} path={path} onClose={() => setOpen(false)} />}</AnimatePresence>, document.body)}
    </>
  );
}

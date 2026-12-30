/** Download my data, and delete my account. On the member's own profile and on the approval page. */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Lock, Trash2, X } from "lucide-react";
import { accountSummary, closeAccount, downloadMyData, signsInWithPassword, type AccountSummary } from "../lib/account";
import { toast } from "../lib/dialogs";
import { LEAVE } from "../lib/motion";
import { StatusButton } from "./Effects";
import { TextField } from "./Field";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const names = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

export function AccountControls({ onClosed, plain = false }: { onClosed: () => void; plain?: boolean }) {
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  const download = async () => {
    setSaving(true);
    try { await downloadMyData(); } catch (e: any) { toast(e?.message || "The download did not work. Try again in a moment.", "error"); }
    finally { setSaving(false); }
  };
  const row = "min-h-11 inline-flex items-center gap-2 text-[14px] font-medium";
  return (
    <>
      <div className={plain ? "flex flex-wrap gap-x-5" : "flex flex-col items-start"}>
        <StatusButton busy={saving} icon={Download} label="Download my data" busyLabel="Preparing your file…" doneLabel="Downloaded" onClick={download}
          className={`${row} text-primary hover:underline`} />
        <button type="button" onClick={() => setOpen(true)} className={`${row} text-rust hover:underline`}>
          <Trash2 className="w-4 h-4" strokeWidth={1.75} /> Delete my account
        </button>
      </div>
      <AnimatePresence>{open && <DeleteDialog onCancel={() => setOpen(false)} onClosed={onClosed} />}</AnimatePresence>
    </>
  );
}

function DeleteDialog({ onCancel, onClosed }: { onCancel: () => void; onClosed: () => void }) {
  const [info, setInfo] = useState<AccountSummary | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const byPassword = signsInWithPassword();

  useEffect(() => {
    closeRef.current?.focus();
    accountSummary().then(setInfo).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  const go = async () => {
    setBusy(true); setError("");
    try {
      await closeAccount(password);
      setDone(true);
      setTimeout(onClosed, 1200);
    } catch (e: any) { setError(e?.message || "That did not work. Try again in a moment."); setBusy(false); }
  };

  const goes = info && [
    `Your profile${info.blueprint ? ", Blueprint" : ""} and pictures`,
    info.posts + info.comments > 0 && `${count(info.posts, "post")} and ${count(info.comments, "comment")}`,
    info.connections > 0 && count(info.connections, "connection"),
    info.applications > 0 && count(info.applications, "job application"),
    "Your likes, follows, reminders, survey answers and alerts",
  ].filter(Boolean) as string[];
  const stays = info && [
    info.chats > 0 && "Messages you sent stay with the people who received them.",
    info.companies.length > 0 && `The ${info.companies.length > 1 ? "pages" : "page"} for ${names(info.companies)} will stay, with no owner.`,
    info.companyItems > 0 && "What you published for a company or as a forum topic will stay, without your name.",
    info.jobs > 0 && `${count(info.jobs, "open job")} you posted will be closed.`,
    "Your name and email are kept for 180 days, as Indian rules require. Only our administrators can see them.",
  ].filter(Boolean) as string[];
  const list = "mt-2 space-y-1.5 list-disc pl-5 text-[14px] leading-relaxed text-text-body";

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} onClick={() => !busy && onCancel()} className="absolute inset-0 bg-ink/60" />
      <motion.form
        role="dialog" aria-modal="true" aria-labelledby="delete-title"
        onSubmit={(e) => { e.preventDefault(); if (info && !info.admin && !busy) go(); }}
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, transition: LEAVE }}
        className="relative dialog-panel bg-bg-card border border-border-main rounded-t-2xl sm:rounded-2xl shadow-raised w-full max-w-lg max-h-[90dvh] overflow-y-auto"
      >
        <div className="px-6 pt-5 flex items-start justify-between gap-4">
          <h2 id="delete-title" className="font-display text-lg text-text-heading leading-snug">Delete your account?</h2>
          <button ref={closeRef} type="button" onClick={onCancel} disabled={busy} aria-label="Close" className="w-11 h-11 -mt-2 -mr-3 flex items-center justify-center text-text-body rounded-xl disabled:opacity-40">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 pb-6">
          {!info && !error && <p className="text-[14px] text-text-body">Checking what would be deleted…</p>}
          {info?.admin && <p className="mt-1 text-[15px] leading-relaxed text-text-body">Administrators can’t delete their own account. Ask another administrator to remove your admin role first.</p>}
          {info && !info.admin && (
            <>
              <p className="text-[15px] leading-relaxed text-text-body">This happens at once and can’t be undone. Download your data first if you want a copy.</p>
              <h3 className="mt-5 text-[15px] font-semibold text-text-heading">What will be deleted</h3>
              <ul className={list}>{goes!.map((t) => <li key={t}>{t}</li>)}</ul>
              <h3 className="mt-5 text-[15px] font-semibold text-text-heading">What will stay</h3>
              <ul className={list}>{stays!.map((t) => <li key={t}>{t}</li>)}</ul>
              {byPassword
                ? <TextField label="Your password" type="password" icon={Lock} value={password} onChange={setPassword} className="mt-6" />
                : <p className="mt-5 text-[14px] text-text-body">You’ll be asked to sign in once more to confirm it’s you.</p>}
            </>
          )}
          {error && <p role="alert" className="mt-4 text-[14px] text-rust">{error}</p>}
          <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button type="button" onClick={onCancel} disabled={busy} className="min-h-11 px-4 rounded-xl border border-border-main text-[14px] font-medium text-text-heading hover:bg-bg-main disabled:opacity-40">
              {info && !info.admin ? "Keep my account" : "Close"}
            </button>
            {info && !info.admin && (
              <StatusButton type="submit" busy={busy} done={done} disabled={byPassword && !password} label="Delete my account" busyLabel="Deleting…" doneLabel="Deleted"
                className="min-h-11 px-4 rounded-xl bg-rust text-white text-[14px] font-medium" />
            )}
          </div>
        </div>
      </motion.form>
    </div>
  );
}

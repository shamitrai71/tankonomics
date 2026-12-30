/**
 * Agreement to the Terms and Privacy Policy. Nothing shows until the texts are
 * final (LEGAL_READY in lib/legal.ts). Then every member agrees once, and again
 * when effectiveDate changes. The answer is kept in user_private/{uid}.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { LogOut } from "lucide-react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { LEGAL_DETAILS, LEGAL_READY } from "../lib/legal";
import { StatusButton } from "./Effects";

type Private = { email?: string; termsVersion?: string; termsAcceptedAt?: any; termsRemindedAt?: any } | null;
const REMIND_MS = 90 * 86_400_000;
const link = "text-primary font-medium underline underline-offset-2";
const save = (uid: string, email: string, more: any) => setDoc(doc(db, "user_private", uid), { email, ...more, updatedAt: serverTimestamp() }, { merge: true });

/** True once the member's private record is loaded and shows no agreement to this version. */
export const needsTerms = (mine: Private) => LEGAL_READY && !!mine && mine.termsVersion !== LEGAL_DETAILS.effectiveDate;

export function TermsGate({ uid, email, before, onSignOut }: { uid: string; email: string; before: boolean; onSignOut: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { await save(uid, email, { termsVersion: LEGAL_DETAILS.effectiveDate, termsAcceptedAt: serverTimestamp() }); }
    catch (e) { console.error(e); setError("Your answer wasn’t saved. Try again in a moment."); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-main px-4 py-10">
      <div className="max-w-lg w-full bg-bg-card border border-border-main rounded-2xl p-6 sm:p-8 shadow-card">
        <h1 className="text-xl font-semibold text-text-heading">{before ? "Our terms have changed" : "Before you continue"}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-text-body">
          Read the <Link to="/terms" target="_blank" className={link}>Terms</Link> and the <Link to="/privacy" target="_blank" className={link}>Privacy Policy</Link>. They say what you can expect from us, what we expect from you, and who can see your data.
        </p>
        <label className="mt-5 flex items-start gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-accent" />
          <span className="text-[15px] leading-relaxed text-text-heading">I’m 18 or over, and I agree to the Terms and the Privacy Policy.</span>
        </label>
        {error && <p role="alert" className="mt-3 text-[14px] text-rust">{error}</p>}
        <div className="mt-6 flex items-center justify-between gap-3">
          <button type="button" onClick={onSignOut} className="min-h-11 inline-flex items-center gap-2 text-[14px] font-medium text-text-body hover:text-text-heading">
            <LogOut className="w-4 h-4" strokeWidth={1.75} /> Sign out
          </button>
          <StatusButton busy={busy} disabled={!agreed} label="Continue" busyLabel="Saving…" doneLabel="Saved" onClick={go} className="min-h-11 px-6 rounded-xl bg-primary text-white text-[15px] font-medium" />
        </div>
      </div>
    </div>
  );
}

/** Indian rules ask us to remind members of the rules at least every three months. */
export function TermsReminder({ uid, email, mine }: { uid: string; email: string; mine: Private }) {
  const [hidden, setHidden] = useState(false);
  const at = mine?.termsRemindedAt || mine?.termsAcceptedAt;
  if (hidden || !LEGAL_READY || !at?.toMillis || Date.now() - at.toMillis() < REMIND_MS) return null;
  return (
    <div className="page-frame pt-3">
      <div role="note" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border-main bg-bg-card px-4 py-1.5 text-[14px] text-text-body">
        <span className="flex-1 min-w-[220px]">
          A reminder of our <Link to="/terms" className={link}>Terms</Link> and <Link to="/privacy" className={link}>Privacy Policy</Link>. Accounts that break the rules can lose content or be closed.
        </span>
        <button type="button" className="min-h-11 px-2 font-medium text-primary" onClick={() => { setHidden(true); save(uid, email, { termsRemindedAt: serverTimestamp() }).catch(console.error); }}>Got it</button>
      </div>
    </div>
  );
}

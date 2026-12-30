/**
 * Asks a member to confirm their email address, and sends the link again.
 * Needed after signing up with an email and password; Google confirms it itself.
 */
import { useState } from "react";
import { sendEmailVerification } from "firebase/auth";
import { auth } from "../firebase";
import { authMessage } from "../lib/authErrors";

export function ConfirmEmail({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState<"" | "send" | "check">("");
  const [note, setNote] = useState("");
  const me = auth.currentUser;
  if (!me || me.emailVerified) return null;

  const send = async () => {
    setBusy("send"); setNote("");
    try { await sendEmailVerification(me); setNote(`Sent to ${me.email}. If it isn't there in a few minutes, look in your spam folder.`); }
    catch (e: any) { setNote(e?.code === "auth/too-many-requests" ? "We've just sent one. Wait a few minutes before asking again." : authMessage(e)); }
    finally { setBusy(""); }
  };
  const check = async () => {
    setBusy("check"); setNote("");
    try {
      await me.reload();
      if (!auth.currentUser?.emailVerified) { setNote("Not confirmed yet. Open the link in the email, then try again."); return; }
      await auth.currentUser.getIdToken(true); // The database reads this from a fresh token.
      window.location.reload();
    } catch (e) { setNote(authMessage(e)); }
    finally { setBusy(""); }
  };

  return (
    <section className={`rounded-2xl border border-border-main bg-bg-main p-4 ${className}`}>
      <h2 className="text-[15px] font-medium text-text-heading">Confirm your email address</h2>
      <p className="text-[14px] text-text-body mt-0.5 break-words">Open the link we sent to {me.email}. You need this to post, comment and message.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" onClick={check} disabled={!!busy} className="min-h-11 px-4 rounded-xl bg-primary text-white text-[14px] font-medium disabled:opacity-60">{busy === "check" ? "Checking…" : "I've confirmed it"}</button>
        <button type="button" onClick={send} disabled={!!busy} className="min-h-11 px-4 rounded-xl border border-border-main bg-bg-card text-text-heading text-[14px] font-medium hover:border-text-heading disabled:opacity-60">{busy === "send" ? "Sending…" : "Send it again"}</button>
      </div>
      <p role="status" className="text-[13px] text-text-body mt-2 empty:hidden">{note}</p>
    </section>
  );
}

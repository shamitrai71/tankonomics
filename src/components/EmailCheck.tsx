/** Admin: send yourself a test email, to see whether alert emails can go out (docs/EMAIL_SETUP.md). */
import { useState } from "react";
import { sendTestEmail } from "../lib/actions";

export function EmailCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  const run = async () => {
    setBusy(true); setResult("");
    try {
      const r = await sendTestEmail();
      setResult(r.testSender
        ? `Sent to ${r.to}, but from Resend's test address. Members won't get any email until a domain is verified and set as the sender.`
        : `Sent to ${r.to} from ${r.from}. Check that inbox, and its spam folder.`);
    } catch (e: any) {
      setResult(`Not sent. ${e?.message || "Try again in a moment."}`);
    } finally { setBusy(false); }
  };

  return (
    <div className="bg-bg-card p-6 rounded-2xl border border-border-main flex items-start justify-between gap-4 flex-wrap">
      <div className="max-w-2xl">
        <h2 className="text-[18px] font-semibold text-text-heading">Alert emails</h2>
        <p className="text-[13px] text-text-body mt-1">Members get an email for comments, job applications and claim decisions. Send yourself a test to check that email works.</p>
        {result && <p role="status" className="text-[13px] text-text-heading mt-2">{result}</p>}
      </div>
      <button onClick={run} disabled={busy} className="min-h-11 px-4 rounded-xl bg-primary text-white text-[14px] font-medium disabled:opacity-50">
        {busy ? "Sending…" : "Send test email"}
      </button>
    </div>
  );
}

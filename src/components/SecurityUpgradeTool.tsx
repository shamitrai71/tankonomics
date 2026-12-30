/**
 * Admin → Members: moves private details out of public records (26 Dec 2026).
 * Run it once after the new database rules are live. Running it again is safe.
 */
import { useState } from "react";
import { upgradePrivateData } from "../lib/actions";
import { confirmDialog } from "../lib/dialogs";

export function SecurityUpgradeTool() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  const run = async () => {
    if (!await confirmDialog("Move members' emails and saved jobs to their private records, and remove emails from posts and jobs? Older posts also get their audience.")) return;
    setBusy(true); setResult("");
    try {
      const r = await upgradePrivateData();
      setResult(r.profiles + r.posts + r.jobs + r.connections === 0 ? "Nothing left to move. All records are up to date."
        : `Done. Updated ${r.profiles} profiles, ${r.posts} posts, ${r.jobs} jobs and ${r.connections} connections.`);
    } catch (e: any) {
      setResult(`Not finished. ${e?.message || ""} If this keeps happening, check that the Cloud Run service account can use Firestore (docs/SECURITY_FIXES.md).`);
    } finally { setBusy(false); }
  };

  return (
    <div className="bg-bg-card p-6 rounded-2xl border border-border-main flex items-start justify-between gap-4 flex-wrap">
      <div className="max-w-2xl">
        <h2 className="text-[18px] font-semibold text-text-heading">Update older records</h2>
        <p className="text-[13px] text-text-body mt-1">Run after each release that changes the database rules. It moves emails and saved jobs out of public profiles, posts and jobs, and sets who can see older feed posts: everyone for admins and premium companies, connections for the rest. Older posts stay hidden until you run it.</p>
        {result && <p role="status" className="text-[13px] text-text-heading mt-2">{result}</p>}
      </div>
      <button onClick={run} disabled={busy} className="min-h-11 px-4 rounded-xl border border-border-main text-text-heading text-[14px] font-medium hover:border-text-heading disabled:opacity-50">
        {busy ? "Updating…" : "Update records"}
      </button>
    </div>
  );
}

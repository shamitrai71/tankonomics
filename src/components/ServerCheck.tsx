/** Admin overview: warns when the server can't reach the database. Shows nothing when all is well. */
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { auth } from "../firebase";

export function ServerCheck() {
  const [fault, setFault] = useState<"" | "permission" | "other">("");
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const r = await fetch("/api/search/status", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const said = r.ok ? null : await r.json().catch(() => null);
      setFault(r.ok ? "" : said?.reason === "database-permission" ? "permission" : "other");
    } catch { setFault("other"); }
    finally { setBusy(false); }
  };
  useEffect(() => { void check(); }, []);
  if (!fault) return null;
  return (
    <section role="alert" className="p-5 md:p-6 rounded-2xl border border-rust/40 bg-rust/5 flex items-start gap-3">
      <AlertCircle className="w-5 h-5 mt-0.5 shrink-0 text-rust" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        <h2 className="font-display text-lg text-text-heading">The server isn't working properly</h2>
        <p className="text-[14px] text-text-body mt-1 max-w-2xl">
          Until it's fixed, alerts, survey votes, company claims, complaints, account deletion and posts for connections only will fail.{" "}
          {fault === "permission"
            ? "Its Google account can't read the database. In Google Cloud, open IAM and give the Cloud Run service account the role Cloud Datastore User. It can take a few minutes to work."
            : "Open the Cloud Run logs in Google Cloud to see why."}
        </p>
        <button type="button" onClick={check} disabled={busy} className="mt-3 min-h-11 px-4 rounded-xl border border-border-main bg-bg-card text-[14px] font-medium text-text-heading hover:border-text-heading disabled:opacity-60">{busy ? "Checking…" : "Check again"}</button>
      </div>
    </section>
  );
}

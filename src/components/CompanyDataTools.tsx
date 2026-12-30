/**
 * Admin → Companies: company data tools for the Big Merge.
 *
 * 1. Download a backup of every company and its locations (JSON).
 * 2. Empty the company data (decided 26 Oct 2026: Tankonomics company data is
 *    emptied and re-seeded with validated companies only). Deletes every
 *    companies/{id} document with its locations, private (admin-only store)
 *    and products subcollections, all company claims and product
 *    recommendations, and the sign-up company list.
 *    Categories are kept. Needs a backup taken in this session and the
 *    typed phrase.
 * 3. Rebuild the sign-up company list after a seed or company change.
 */
import { useState } from "react";
import { collection, getDocs, writeBatch, doc } from "firebase/firestore";
import { db } from "../firebase";
import { rebuildCompanyPicker } from "../lib/companyPicker";
import { confirmDialog, toast } from "../lib/dialogs";

const PHRASE = "EMPTY ALL COMPANIES";
// Every subcollection kept under a company (T3 §13). Firestore does not delete
// subcollections with their parent, so each is read and deleted by name.
const SUBCOLLECTIONS = ["locations", "private", "products"] as const;

/** Run over a list, ten at a time. */
async function each<T>(list: T[], fn: (x: T, i: number) => Promise<void>) {
  for (let i = 0; i < list.length; i += 10) await Promise.all(list.slice(i, i + 10).map((x, k) => fn(x, i + k)));
}

export function CompanyDataTools({ onBusy }: { onBusy?: (busy: boolean) => void }) {
  const [busy, setBusyState] = useState<string | null>(null);
  const setBusy = (b: string | null) => { setBusyState(b); onBusy?.(!!b); };
  const [log, setLog] = useState<string[]>([]);
  const [backupTaken, setBackupTaken] = useState(false);
  const [phrase, setPhrase] = useState("");
  const say = (t: string) => setLog((l) => [...l, t]);

  const backup = async () => {
    setBusy("backup"); setLog([]);
    try {
      const snap = await getDocs(collection(db, "companies"));
      const out: any[] = [];
      let i = 0;
      await each(snap.docs, async (d, at) => {
        const sub: Record<string, any[]> = {};
        for (const name of SUBCOLLECTIONS) {
          const s = await getDocs(collection(db, "companies", d.id, name));
          sub[name] = s.docs.map((x) => ({ id: x.id, ...x.data() }));
        }
        out[at] = { id: d.id, ...d.data(), ...sub };
        if (++i % 500 === 0) say(`Read ${i} of ${snap.size}…`);
      });
      const claims = await getDocs(collection(db, "company_claims"));
      const blob = new Blob([JSON.stringify({
        exportedAt: new Date().toISOString(), companies: out,
        company_claims: claims.docs.map((c) => ({ id: c.id, ...c.data() })),
      }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `tankonomics_companies_backup_${new Date().toISOString().slice(0, 10)}_${out.length}.json`;
      a.click();
      setBackupTaken(true);
      say(`Backup downloaded: ${out.length} companies, ${claims.size} claims.`);
    } catch (e: any) {
      say("Backup failed: " + e.message); toast("Backup failed: " + e.message, "error");
    } finally { setBusy(null); }
  };

  const emptyAll = async () => {
    if (!backupTaken || phrase !== PHRASE) return;
    if (!(await confirmDialog(`Delete every company with its locations, admin-only data and products, all company claims and product recommendations?\n\nThis cannot be undone. Categories are kept.`, { ok: "Delete everything", danger: true }))) return;
    setBusy("empty"); setLog([]);
    try {
      let batch = writeBatch(db), n = 0, total = 0;
      const flush = async () => { if (n) { await batch.commit(); total += n; batch = writeBatch(db); n = 0; } };
      const del = async (ref: any) => { batch.delete(ref); if (++n >= 400) await flush(); };
      const companies = await getDocs(collection(db, "companies"));
      say(`Deleting ${companies.size} companies with their locations, admin-only data and products…`);
      let i = 0;
      for (let from = 0; from < companies.docs.length; from += 10) {
        const some = companies.docs.slice(from, from + 10);
        const inside = await Promise.all(some.map((d) => Promise.all(SUBCOLLECTIONS.map((name) => getDocs(collection(db, "companies", d.id, name))))));
        // The company goes last, so a stopped run finds what is left of it.
        for (let k = 0; k < some.length; k++) {
          for (const s of inside[k]) for (const x of s.docs) await del(x.ref);
          await del(some[k].ref);
        }
        i += some.length;
        if (i % 500 === 0) say(`${i} of ${companies.size} companies…`);
      }
      for (const col of ["company_claims", "product_recommendations", "companyPicker"]) {
        const s = await getDocs(collection(db, col));
        for (const d of s.docs) await del(d.ref);
        say(`${col}: ${s.size} deleted.`);
      }
      await flush();
      say(`Done. ${total} documents deleted.`);
      toast("Company data emptied.", "success");
      setPhrase("");
    } catch (e: any) {
      say("Stopped with an error: " + e.message + " — run it again to finish; it carries on from what is left.");
      toast("Emptying stopped with an error.", "error");
    } finally { setBusy(null); }
  };

  const rebuild = async () => {
    setBusy("picker"); setLog([]);
    try {
      const r = await rebuildCompanyPicker();
      say(`Sign-up company list rebuilt: ${r.companies} companies in ${r.countries} countries.`);
      toast("Sign-up company list rebuilt.", "success");
    } catch (e: any) { say("Rebuild failed: " + e.message); toast("Rebuild failed.", "error"); }
    finally { setBusy(null); }
  };

  return (
    <div className="bg-bg-card p-6 rounded-2xl border border-border-main space-y-5">
      <div>
        <h2 className="text-[18px] font-semibold text-text-heading">Back up and empty</h2>
        <p className="text-[13px] text-text-body mt-1">Take a backup before any large change. Emptying cannot be undone.</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="border border-border-main rounded-lg p-4">
          <p className="text-[14px] font-semibold text-text-heading">1. Back up</p>
          <p className="text-[13px] text-text-body mt-1 mb-3">Downloads every company with its locations, admin-only data and products, and all claims, as one file.</p>
          <button onClick={backup} disabled={!!busy} className="min-h-11 px-4 rounded-xl bg-primary text-white text-[14px] font-medium disabled:opacity-50">
            {busy === "backup" ? "Reading…" : "Download backup"}
          </button>
          {backupTaken && <p className="text-[12px] text-accent mt-2">Backup taken in this session.</p>}
        </div>

        <div className="border border-rust/40 rounded-lg p-4">
          <p className="text-[14px] font-semibold text-text-heading">2. Empty company data</p>
          <p className="text-[13px] text-text-body mt-1 mb-3">Deletes all companies with their locations, admin-only data and products, company claims, product recommendations and the sign-up list. Categories stay. Take the backup first.</p>
          <label className="block text-[12px] text-text-body mb-1">Type <b>{PHRASE}</b> to enable</label>
          <input aria-label={`Type ${PHRASE} to enable`} value={phrase} onChange={(e) => setPhrase(e.target.value)} disabled={!backupTaken || !!busy}
            className="w-full min-h-11 px-3 bg-bg-main border border-border-main rounded-lg text-[13px] mb-3 disabled:opacity-50" />
          <button onClick={emptyAll} disabled={!backupTaken || phrase !== PHRASE || !!busy}
            className="min-h-11 px-4 rounded-xl bg-rust text-white text-[14px] font-medium disabled:opacity-40">
            {busy === "empty" ? "Deleting…" : "Empty company data"}
          </button>
        </div>

        <div className="border border-border-main rounded-lg p-4">
          <p className="text-[14px] font-semibold text-text-heading">3. Sign-up company list</p>
          <p className="text-[13px] text-text-body mt-1 mb-3">New members pick their company from this list before their sign-up goes to you for approval. Rebuild it after loading or changing companies.</p>
          <button onClick={rebuild} disabled={!!busy} className="min-h-11 px-4 rounded-xl border border-border-main text-text-heading text-[14px] font-medium disabled:opacity-50">
            {busy === "picker" ? "Rebuilding…" : "Rebuild list"}
          </button>
        </div>
      </div>

      {log.length > 0 && (
        <pre className="text-[12px] bg-bg-main border border-border-main rounded-lg p-3 whitespace-pre-wrap max-h-48 overflow-auto">{log.join("\n")}</pre>
      )}
    </div>
  );
}

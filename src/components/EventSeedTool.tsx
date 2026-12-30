/**
 * Admin → Events: import the 2027 oil, gas and energy events list.
 * Fixed document ids make it safe to run twice: an event that already exists
 * is skipped, never overwritten, so edits made afterwards are kept.
 */
import { useState } from "react";
import { doc, getDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { auth, db } from "../firebase";
import { EVENT_SEED_2027 } from "../lib/eventSeed2027";
import { confirmDialog, toast } from "../lib/dialogs";

export function EventSeedTool() {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) { toast("Sign in as an admin first."); return; }
    if (!(await confirmDialog(`Import ${EVENT_SEED_2027.length} events for 2027? Events that already exist are skipped.`))) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      let added = 0, skipped = 0;
      for (const e of EVENT_SEED_2027) {
        const ref = doc(db, "events", e.id);
        if ((await getDoc(ref)).exists()) { skipped++; continue; }
        const data: any = {
          title: e.title, date: e.date, description: e.description,
          type: "Conference", organizerUid: uid, createdAt: serverTimestamp(),
        };
        if (e.endDate) data.endDate = e.endDate;
        if (e.location) data.location = e.location;
        if (e.imageUrl) data.imageUrl = e.imageUrl;
        if (e.logoUrl) data.logoUrl = e.logoUrl;
        batch.set(ref, data);
        added++;
      }
      if (added) await batch.commit();
      toast(`Events imported: ${added} added, ${skipped} already there.`);
    } catch (err: any) {
      toast(`Import failed: ${err?.message || "unknown error"}.`);
    } finally { setBusy(false); }
  };

  return (
    <div className="p-5 border border-border-main rounded-2xl bg-bg-card">
      <div className="font-display text-[18px] text-text-heading mb-1">Import 2027 energy events</div>
      <p className="text-[14px] text-text-body mb-3">
        Adds {EVENT_SEED_2027.length} oil, gas and energy conferences and exhibitions for 2027. Safe to run again.
      </p>
      <button onClick={run} disabled={busy} className="min-h-11 px-4 rounded-xl border border-border-main text-text-heading text-[14px] font-medium hover:border-text-heading disabled:opacity-50">
        {busy ? "Importing…" : "Import events"}
      </button>
    </div>
  );
}

/**
 * Every company, read once and shared.
 *
 * Firestore can't search inside text, so search reads the whole companies
 * collection and filters it in the browser. The read is used by the
 * directory page, and reused for 10 minutes, so one visitor
 * searching several times costs one read per company, not one per keystroke.
 *
 * No orderBy: Firestore leaves out any document missing the ordered field,
 * so ordering by createdAt or updatedAt would silently drop companies.
 *
 * This is a stopgap until the search index (Typesense) is in place.
 */
import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";

const MAX_AGE_MS = 10 * 60 * 1000;
let cache: Promise<any[]> | null = null;
let loadedAt = 0;

export function loadAllCompanies(force = false): Promise<any[]> {
  if (!cache || force || Date.now() - loadedAt > MAX_AGE_MS) {
    loadedAt = Date.now();
    cache = getDocs(collection(db, "companies"))
      .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })))
      .catch((err) => {
        cache = null;
        throw err;
      });
  }
  return cache;
}

/** All companies, loaded only while `enabled` is true (e.g. once a search starts). */
export function useAllCompanies(enabled: boolean) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    loadAllCompanies()
      .then((rows) => { if (!cancelled) setData(rows); })
      .catch((err) => console.error("Company list failed to load:", err))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [enabled]);
  return { data, loading };
}

/**
 * Names, cities and other names of every company, for the header search while
 * Typesense is off. It reads the sign-up list, one document per country, so a
 * search costs about 75 reads and not one per company.
 */
let names: Promise<any[]> | null = null, namesAt = 0;
export function useCompanyNames(enabled: boolean) {
  const [data, setData] = useState<any[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    if (!names || Date.now() - namesAt > MAX_AGE_MS) {
      namesAt = Date.now();
      names = getDocs(collection(db, "companyPicker"))
        .then((s) => s.docs.flatMap((d) => ((d.data() as any).items || []).map((x: any) => ({ ...x, country: (d.data() as any).country }))))
        .catch((e) => { names = null; throw e; });
    }
    names.then((r) => { if (!cancelled) setData(r); }).catch((e) => console.error("Company names failed to load:", e));
    return () => { cancelled = true; };
  }, [enabled]);
  return { data };
}

/** Milliseconds from a Firestore timestamp (or nothing), for sorting. */
export function timeOf(v: any): number {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}

/** Most recently updated first; companies never updated fall back to when they were created. */
export const byRecentlyUpdated = (a: any, b: any) =>
  (timeOf(b.updatedAt) || timeOf(b.createdAt)) - (timeOf(a.updatedAt) || timeOf(a.createdAt));

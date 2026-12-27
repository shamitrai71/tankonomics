/**
 * A small list that rarely changes (categories, skills taxonomy), read once
 * and kept in the browser for six hours instead of re-read on every page.
 * Admin edits clear it on the admin's own browser at once.
 */
import { useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db, FIREBASE_TARGET } from "../firebase";

const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const memory = new Map<string, { at: number; rows: Promise<any[]> }>();
const keyOf = (path: string) => `tk-list:${FIREBASE_TARGET}:${path}`;

function load(path: string): Promise<any[]> {
  const hit = memory.get(path);
  if (hit && Date.now() - hit.at < MAX_AGE_MS) return hit.rows;
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(path)) || "null");
    if (saved?.rows?.length && Date.now() - saved.at < MAX_AGE_MS) {
      const rows = Promise.resolve(saved.rows);
      memory.set(path, { at: saved.at, rows });
      return rows;
    }
  } catch { /* storage blocked or damaged: read from the database */ }
  const at = Date.now();
  const rows = getDocs(collection(db, path)).then((s) => {
    const out = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    try { if (out.length) localStorage.setItem(keyOf(path), JSON.stringify({ at, rows: out })); } catch { /* full or blocked */ }
    if (!out.length) memory.delete(path);
    return out;
  }).catch((e) => { memory.delete(path); throw e; });
  memory.set(path, { at, rows });
  return rows;
}

export function clearCachedCollection(path: string) {
  memory.delete(path);
  try { localStorage.removeItem(keyOf(path)); } catch { /* blocked */ }
}

export function useCachedCollection<T = any>(path: string) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    load(path)
      .then((rows) => { if (live) setData(rows as T[]); })
      .catch((e) => console.error(`Could not load ${path}:`, e))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [path]);
  return { data, loading };
}

/** Categories in tree order: level, then position. */
const byTree = (a: any, b: any) => (a.level ?? 0) - (b.level ?? 0) || (a.order ?? 0) - (b.order ?? 0);
export function useCategories() {
  const { data, loading } = useCachedCollection<any>("company_categories");
  const sorted = useMemo(() => [...data].sort(byTree), [data]);
  return { data: sorted, loading };
}

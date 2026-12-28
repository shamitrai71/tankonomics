/**
 * useFeedPage — the newest `size` documents of a collection, live, and whether
 * older ones remain. One extra document is requested to find that out.
 *
 * While a larger page loads, the previous one stays on screen, so "Load more"
 * never flashes back to the loading placeholder.
 */
import { useEffect, useMemo, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, type QueryConstraint } from "firebase/firestore";
import { db } from "../firebase";

const NONE: QueryConstraint[] = [];

/** `only` must be a constant, or the feed reloads on every render. */
export function useFeedPage(path: string, size: number, enabled = true, only: QueryConstraint[] = NONE) {
  const [page, setPage] = useState<{ size: number; docs: any[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    return onSnapshot(
      query(collection(db, path), ...only, orderBy("createdAt", "desc"), limit(size + 1)),
      (snap) => setPage({ size, docs: snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })) }),
      (err) => {
        console.error(`Feed: could not load ${path}:`, err);
        setFailed(true);
      },
    );
  }, [path, size, enabled, only]);

  const items = useMemo(() => (page ? page.docs.slice(0, page.size) : []), [page]);

  return {
    items,
    hasMore: !!page && page.docs.length > page.size,
    /** Nothing to show yet. */
    loading: enabled && !page && !failed,
    /** A larger page has been asked for and hasn't arrived. */
    loadingMore: enabled && !!page && page.size < size && !failed,
    failed: enabled && failed,
  };
}

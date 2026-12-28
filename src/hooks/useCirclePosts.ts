/**
 * useCirclePosts — the newest posts kept to connections: your own and those of
 * the people you're connected to. They come from the server, which checks the
 * connection list on every call, so they refresh when you come back to the
 * page rather than live. Same shape as useFeedPage.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Timestamp } from "firebase/firestore";
import { circlePosts } from "../lib/actions";

const STALE_MS = 60_000;

export function useCirclePosts(size: number, enabled = true) {
  const [page, setPage] = useState<{ size: number; docs: any[]; hasMore: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef(0);

  const load = useCallback(async () => {
    last.current = Date.now();
    try {
      const r = await circlePosts(size);
      setPage({ size, hasMore: r.hasMore, docs: r.posts.map(({ at, ...p }: any) => ({ ...p, createdAt: at ? Timestamp.fromMillis(at) : null })) });
      setFailed(false);
    } catch (err) {
      console.error("Feed: could not load posts from connections:", err);
      setFailed(true);
    }
  }, [size]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const back = () => { if (document.visibilityState === "visible" && Date.now() - last.current > STALE_MS) load(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [enabled, load]);

  /** Change one post on screen, since these don't update live. */
  const patch = useCallback((id: string, change: (post: any) => any) => {
    setPage((p) => p && { ...p, docs: p.docs.map((d) => (d.id === id ? change(d) : d)) });
  }, []);

  return {
    items: page?.docs || [],
    hasMore: !!page?.hasMore,
    loading: enabled && !page && !failed,
    loadingMore: enabled && !!page && page.size < size && !failed,
    failed: enabled && failed,
    reload: load,
    patch,
  };
}

/**
 * Site search in the browser (26 Dec 2026).
 *
 * Asks the server for a one-hour search key, then queries Typesense directly.
 * While search is not set up (or can't be reached) `mode` is "old", and the
 * header search falls back to reading Firestore.
 */
import { useEffect, useState } from "react";
import { auth } from "../firebase";

export type SearchHit = { type: string; collection: string; id: string; doc: any };
type Key = { enabled: true; host: string; key: string; expiresAt: number; indexes: { collection: string; type: string; queryBy: string; weights: string }[] };

let keyFor: { uid: string; at: number; value: Promise<Key | null> } | null = null;
const RETRY_MS = 10 * 60 * 1000;

async function authHeader(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getKey(): Promise<Key | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  if (keyFor?.uid === uid) {
    const k = await keyFor.value;
    if (k ? k.expiresAt * 1000 - Date.now() > 5 * 60 * 1000 : Date.now() - keyFor.at < RETRY_MS) return k;
  }
  const value = (async () => {
    try {
      const r = await fetch("/api/search/key", { headers: await authHeader(), signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      const d = await r.json();
      return d.enabled ? (d as Key) : null;
    } catch { return null; }
  })();
  keyFor = { uid, at: Date.now(), value };
  return value;
}

/** Search every index at once. Null when search is not available. */
export async function searchSite(q: string, perType = 5, signal?: AbortSignal): Promise<SearchHit[] | null> {
  const k = await getKey();
  if (!k) return null;
  const body = {
    searches: k.indexes.map((i) => ({
      collection: i.collection, q, query_by: i.queryBy, query_by_weights: i.weights,
      per_page: perType, sort_by: "_text_match:desc,sortAt:desc", highlight_fields: "none", highlight_full_fields: "none",
    })),
  };
  const r = await fetch(`${k.host}/multi_search`, {
    method: "POST", headers: { "X-TYPESENSE-API-KEY": k.key, "Content-Type": "text/plain" }, body: JSON.stringify(body), signal,
  });
  if (!r.ok) throw new Error(`Search failed (${r.status})`);
  const results: any[] = (await r.json()).results || [];
  // An index that isn't built yet answers with an error and no hits. If none
  // of them is ready, the old search is still the better answer.
  if (!results.some((x) => Array.isArray(x.hits))) return null;
  return results.flatMap((x, n) => (x.hits || []).map((h: any) => ({
    type: k.indexes[n].type, collection: k.indexes[n].collection, id: h.document.id, doc: h.document,
  })));
}

/** Results for the header search. `mode` is "wait" until we know which search to use. */
export function useSiteSearch(q: string, enabled: boolean) {
  const [state, setState] = useState<{ q: string; mode: "wait" | "new" | "old"; hits: SearchHit[] }>({ q: "", mode: "wait", hits: [] });
  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController();
    searchSite(q, 5, stop.signal)
      .then((hits) => { if (!stop.signal.aborted) setState({ q, mode: hits ? "new" : "old", hits: hits || [] }); })
      .catch((e) => { if (!stop.signal.aborted) { console.error("Search:", e); setState({ q, mode: "old", hits: [] }); } });
    return () => stop.abort();
  }, [q, enabled]);
  return { mode: state.mode, hits: state.hits, loading: enabled && state.mode !== "old" && state.q !== q };
}

const SEARCHED = new Set(["companies", "jobs", "groups", "forum_topics", "events", "surveys", "posts", "news"]);
// Changes to these alone never alter what search shows.
const COUNTERS = new Set(["likesCount", "commentsCount", "reactions", "replyCount", "totalVotes", "options", "memberCount", "attendeeCount", "viewsCount", "isFeatured", "updatedAt", "plan", "planSince", "ownerUid", "claimedAt"]);

/** After a save: ask the server to re-copy the record into the index. Never blocks or fails the save. */
export function syncSearch(collection: string, id: string, changed?: Record<string, any>) {
  if (!SEARCHED.has(collection) || !id) return;
  if (changed && Object.keys(changed).every((k) => COUNTERS.has(k))) return;
  void (async () => {
    try {
      if (!(await getKey())) return;
      await fetch("/api/search/sync", {
        method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ collection, id }), keepalive: true,
      });
    } catch (e) { console.warn("Search index not updated:", e); }
  })();
}

export async function searchStatus() {
  const r = await fetch("/api/search/status", { headers: await authHeader() });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Server answered ${r.status}`);
  return d as { enabled: boolean; indexes: { collection: string; type: string; count: number | null }[] };
}
export async function rebuildIndex(collection: string) {
  const r = await fetch("/api/search/rebuild", {
    method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ collection }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Server answered ${r.status}`);
  return d as { collection: string; read: number; indexed: number; leftOut: number };
}

/**
 * Search API on Cloud Run (26 Dec 2026). See docs/SEARCH_SETUP.md.
 *
 *   GET  /api/search/key       a one-hour, search-only key for an approved member
 *   POST /api/search/sync      re-copy one record into the index after a save
 *   GET  /api/search/status    admin: records in each index
 *   POST /api/search/rebuild   admin: rebuild one index from Firestore
 *
 * Switched off until TYPESENSE_HOST, TYPESENSE_ADMIN_KEY and
 * TYPESENSE_SEARCH_KEY are set: /key then answers { enabled: false } and the
 * app keeps its old search. The admin key never leaves the server.
 *
 * /sync never trusts the browser for content. It takes only a collection and
 * an id, and reads the record from Firestore itself.
 */
import { createHmac } from "crypto";
import { Router, json, type Request, type Response } from "express";
import { approvedCaller } from "./caller";
import { INDEX_BY_COLLECTION, SEARCH_INDEX, type IndexDef } from "./searchIndex";

export type Snap = { id: string; exists: boolean; data: any };
/** The few database calls this file needs, so tests can supply their own. */
export type SearchDeps = {
  verifyToken: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean }>;
  getDoc: (collection: string, id: string) => Promise<Snap>;
  getPage: (collection: string, afterId: string | null, size: number) => Promise<Snap[]>;
};
export type SearchConfig = { host: string; adminKey: string; searchKey: string };

const KEY_SECONDS = 60 * 60;
const PAGE = 1000;
const SYNC_PER_MINUTE = 60;

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): SearchConfig | null {
  const host = (env.TYPESENSE_HOST || "").trim().replace(/\/$/, "");
  const adminKey = (env.TYPESENSE_ADMIN_KEY || "").trim();
  const searchKey = (env.TYPESENSE_SEARCH_KEY || "").trim();
  if (!host || !adminKey || !searchKey) return null;
  return { host: /^https?:\/\//.test(host) ? host : `https://${host}`, adminKey, searchKey };
}

/** Typesense scoped key: HMAC of the limits, the parent key's first 4 characters, then the limits. */
export function scopedKey(parentKey: string, params: Record<string, any>): string {
  const body = JSON.stringify(params);
  const digest = createHmac("sha256", parentKey).update(body).digest("base64");
  return Buffer.from(digest + parentKey.slice(0, 4) + body).toString("base64");
}

const typesense = (config: SearchConfig) => async (path: string, init: RequestInit = {}, okStatus: number[] = []) => {
  const res = await fetch(config.host + path, {
    ...init,
    headers: { "X-TYPESENSE-API-KEY": config.adminKey, "Content-Type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok && !okStatus.includes(res.status)) throw new Error(`Typesense ${res.status} on ${path.split("?")[0]}: ${(await res.text()).slice(0, 300)}`);
  return res;
};

/** Copy one record into the index again, or take it out when it is gone. */
export async function syncRecord(config: SearchConfig, deps: Pick<SearchDeps, "getDoc">, collection: string, id: string): Promise<boolean> {
  const def = INDEX_BY_COLLECTION.get(collection);
  if (!def) return false;
  const ts = typesense(config), snap = await deps.getDoc(collection, id);
  const doc = snap.exists ? def.toDoc(id, snap.data) : null;
  // 404 is fine in both cases: nothing to remove, or the index is not built yet.
  if (doc) await ts(`/collections/${collection}/documents?action=upsert`, { method: "POST", body: JSON.stringify(doc) }, [404]);
  else await ts(`/collections/${collection}/documents/${encodeURIComponent(id)}`, { method: "DELETE" }, [404]);
  return !!doc;
}

export function createSearchRouter(config: SearchConfig | null, deps: SearchDeps): Router {
  const router = Router();
  router.use(json({ limit: "10kb" }));

  const ts: ReturnType<typeof typesense> = (...a) => typesense(config!)(...a);

  const caller = (req: Request, res: Response) => approvedCaller(deps, req, res);

  const recent = new Map<string, { start: number; n: number }>();
  const tooMany = (uid: string) => {
    const now = Date.now();
    if (recent.size > 5000) for (const [k, v] of recent) if (now - v.start > 60_000) recent.delete(k);
    const r = recent.get(uid);
    if (!r || now - r.start > 60_000) { recent.set(uid, { start: now, n: 1 }); return false; }
    return ++r.n > SYNC_PER_MINUTE;
  };

  const run = (fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
    try { await fn(req, res); } catch (e: any) {
      console.error("Search API:", e?.message || e);
      if (!res.headersSent) res.status(502).json({ error: "Search is not available right now." });
    }
  };

  router.get("/key", run(async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!config) return res.json({ enabled: false });
    const me = await caller(req, res);
    if (!me) return;
    const expiresAt = Math.floor(Date.now() / 1000) + KEY_SECONDS;
    res.json({
      enabled: true, host: config.host, expiresAt,
      key: scopedKey(config.searchKey, { expires_at: expiresAt }),
      indexes: SEARCH_INDEX.map((d) => ({ collection: d.collection, type: d.type, queryBy: d.queryBy, weights: d.weights })),
    });
  }));

  router.post("/sync", run(async (req, res) => {
    if (!config) return res.json({ enabled: false });
    const me = await caller(req, res);
    if (!me) return;
    const def = INDEX_BY_COLLECTION.get(String(req.body?.collection || ""));
    const id = String(req.body?.id || "");
    if (!def || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) return res.status(400).json({ error: "Unknown record." });
    if (!me.admin && tooMany(me.uid)) return res.status(429).json({ error: "Too many updates. Try again in a minute." });
    res.json({ enabled: true, indexed: await syncRecord(config, deps, def.collection, id) });
  }));

  router.get("/status", run(async (req, res) => {
    const me = await caller(req, res);
    if (!me) return;
    if (!me.admin) return res.status(403).json({ error: "Admins only." });
    if (!config) return res.json({ enabled: false, indexes: SEARCH_INDEX.map((d) => ({ collection: d.collection, type: d.type, count: null })) });
    const indexes = await Promise.all(SEARCH_INDEX.map(async (d) => {
      const r = await ts(`/collections/${d.collection}`, {}, [404]);
      return { collection: d.collection, type: d.type, count: r.status === 404 ? null : ((await r.json()) as any).num_documents };
    }));
    res.json({ enabled: true, indexes });
  }));

  router.post("/rebuild", run(async (req, res) => {
    const me = await caller(req, res);
    if (!me) return;
    if (!me.admin) return res.status(403).json({ error: "Admins only." });
    if (!config) return res.status(409).json({ error: "Search is not set up yet. See docs/SEARCH_SETUP.md." });
    const def = INDEX_BY_COLLECTION.get(String(req.body?.collection || ""));
    if (!def) return res.status(400).json({ error: "Unknown index." });
    res.json(await rebuild(def));
  }));

  /** Fill a new copy, then switch the alias to it, so search keeps working throughout. */
  const rebuild = async (def: IndexDef) => {
    const name = `${def.collection}_${Date.now()}`;
    await ts("/collections", { method: "POST", body: JSON.stringify({ name, fields: def.fields, default_sorting_field: "sortAt" }) });
    let read = 0, indexed = 0, after: string | null = null;
    try {
      for (;;) {
        const page: Snap[] = await deps.getPage(def.collection, after, PAGE);
        if (!page.length) break;
        read += page.length;
        after = page[page.length - 1].id;
        const docs = page.map((s) => def.toDoc(s.id, s.data)).filter(Boolean);
        if (docs.length) {
          const r = await ts(`/collections/${name}/documents/import?action=upsert`, {
            method: "POST", headers: { "Content-Type": "text/plain" }, body: docs.map((d) => JSON.stringify(d)).join("\n"),
          });
          // The import answers 200 even when single records fail, one line each.
          const failed = (await r.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => !l.success);
          if (failed.length) throw new Error(`${failed.length} records refused: ${failed[0].error}`);
          indexed += docs.length;
        }
        if (page.length < PAGE) break;
      }
    } catch (e) {
      await ts(`/collections/${name}`, { method: "DELETE" }, [404]).catch(() => {});
      throw e;
    }
    const old = await ts(`/aliases/${def.collection}`, {}, [404]);
    const previous = old.status === 404 ? null : ((await old.json()) as any).collection_name;
    await ts(`/aliases/${def.collection}`, { method: "PUT", body: JSON.stringify({ collection_name: name }) });
    if (previous && previous !== name) await ts(`/collections/${previous}`, { method: "DELETE" }, [404]);
    return { collection: def.collection, read, indexed, leftOut: read - indexed };
  };

  return router;
}

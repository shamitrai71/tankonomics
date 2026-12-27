/** The real database calls behind the server APIs, through the Firebase Admin SDK. */
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import type { SearchDeps } from "./searchApi";
import type { Db } from "./actionsApi";

export function firestoreDeps(projectId: string): SearchDeps & { db: Db } {
  // Created on first use, so a missing credential can't stop the site starting.
  const app = () => getApps()[0] || initializeApp({ credential: applicationDefault(), projectId });
  const fs = () => getFirestore(app());
  const plain = (s: FirebaseFirestore.DocumentSnapshot) => ({ exists: s.exists, data: s.data() || {} });
  const getPage: SearchDeps["getPage"] = async (collection, afterId, size) => {
    let q = fs().collection(collection).orderBy(FieldPath.documentId()).limit(size);
    if (afterId) q = q.startAfter(afterId);
    return (await q.get()).docs.map((d) => ({ id: d.id, exists: true, data: d.data() }));
  };
  const db: Db = {
    get: async (path) => plain(await fs().doc(path).get()),
    set: async (path, data, merge = false) => { await fs().doc(path).set(data, { merge }); },
    add: async (collection, data) => (await fs().collection(collection).add(data)).id,
    find: async (collection, equals, max) => {
      let q: FirebaseFirestore.Query = fs().collection(collection);
      for (const [k, v] of Object.entries(equals)) q = q.where(k, "==", v);
      return (await q.limit(max).get()).docs.map((d) => ({ id: d.id, data: d.data() }));
    },
    page: getPage,
    transaction: (fn) => fs().runTransaction((t) => fn({
      get: async (path) => plain(await t.get(fs().doc(path))),
      set: (path, data, merge = false) => { t.set(fs().doc(path), data, { merge }); },
    })),
    batch: async (writes) => {
      const b = fs().batch();
      for (const w of writes) {
        const ref = fs().doc(w.path);
        if (w.remove) b.delete(ref);
        else if (w.drop) b.update(ref, Object.fromEntries(w.drop.map((k) => [k, FieldValue.delete()])));
        else b.set(ref, w.set, { merge: true });
      }
      await b.commit();
    },
    now: () => FieldValue.serverTimestamp(),
  };
  return {
    verifyToken: (token) => getAuth(app()).verifyIdToken(token),
    getDoc: async (collection, id) => {
      const s = await fs().collection(collection).doc(id).get();
      return { id: s.id, exists: s.exists, data: s.data() || {} };
    },
    getPage, db,
  };
}

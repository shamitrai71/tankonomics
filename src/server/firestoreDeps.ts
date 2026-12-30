/** The real database calls behind the server APIs, through the Firebase Admin SDK. */
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { ComplaintDeps } from "./complaintsApi";
import type { SearchDeps } from "./searchApi";
import type { Db } from "./actionsApi";
import type { AccountDb, AccountDeps } from "./accountApi";

export function firestoreDeps(projectId: string): SearchDeps & { db: Db; account: AccountDb; verifyToken: AccountDeps["verifyToken"]; deleteLogin: AccountDeps["deleteLogin"]; images: ComplaintDeps["images"] } {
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
    connectedTo: async (uid) => {
      const s = await fs().collection("connections").where("userIds", "array-contains", uid).where("status", "==", "accepted").get();
      return s.docs.map((d) => (d.data().userIds || []).find((u: string) => u !== uid)).filter(Boolean);
    },
    postsBy: async (uids, max) => {
      // Firestore takes at most 30 values in one "in" query.
      const groups = Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) => uids.slice(i * 30, i * 30 + 30));
      const pages = await Promise.all(groups.map((g) => fs().collection("posts")
        .where("audience", "==", "connections").where("authorUid", "in", g).orderBy("createdAt", "desc").limit(max).get()));
      return pages.flatMap((p) => p.docs).map((d) => {
        const t = d.data().createdAt;
        return { id: d.id, at: t?.toMillis ? t.toMillis() : Date.parse(t) || 0, data: d.data() };
      }).sort((a, b) => b.at - a.at).slice(0, max);
    },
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
  const recs = (s: FirebaseFirestore.QuerySnapshot) => s.docs.map((d) => ({ path: d.ref.path, data: d.data() }));
  const account: AccountDb = {
    get: db.get, batch: db.batch, now: db.now,
    where: async (collection, field, value, inList) => recs(await fs().collection(collection).where(field, inList ? "array-contains" : "==", value).get()),
    everywhere: async (name, field, value, inList) => recs(await fs().collectionGroup(name).where(field, inList ? "array-contains" : "==", value).get()),
    inside: async (collection) => recs(await fs().collection(collection).get()),
  };
  // Pictures taken down move to removed/{day}/, which storage.rules keeps closed.
  const bucket = () => getStorage(app()).bucket(`${projectId}.firebasestorage.app`);
  const TOKEN = "firebaseStorageDownloadTokens";
  const images: ComplaintDeps["images"] = {
    hide: async (url, id) => {
      const from = decodeURIComponent(new URL(url).pathname.split("/o/")[1] || "");
      if (!from.startsWith("users/")) return null;
      const file = bucket().file(from), token = String((await file.getMetadata())[0].metadata?.[TOKEN] || "");
      const to = `removed/${new Date().toISOString().slice(0, 10)}/${id}`;
      await file.move(to);
      await bucket().file(to).setMetadata({ metadata: { [TOKEN]: null } });
      return { from, to, token };
    },
    show: async ({ from, to, token }) => {
      await bucket().file(to).move(from);
      await bucket().file(from).setMetadata({ metadata: { [TOKEN]: token } });
    },
    clean: async () => {
      const oldest = new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10);
      const [files] = await bucket().getFiles({ prefix: "removed/" });
      for (const f of files) if (f.name.split("/")[1] < oldest) await f.delete();
    },
  };
  return {
    account, images,
    deleteLogin: (uid) => getAuth(app()).deleteUser(uid),
    verifyToken: (token) => getAuth(app()).verifyIdToken(token),
    getDoc: async (collection, id) => {
      const s = await fs().collection(collection).doc(id).get();
      return { id: s.id, exists: s.exists, data: s.data() || {} };
    },
    getPage, db,
  };
}

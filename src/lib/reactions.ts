/**
 * Reactions to feed posts and news: one per person.
 *
 * user_reactions/{uid}.items holds what you reacted to ({ posts_ID: "like" }).
 * It is saved together with the counters on the post; firestore.rules refuses
 * either half on its own.
 */
import { deleteField, doc, increment, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import { useDocument } from "../hooks/useFirestore";

export type Reaction = "like" | "celebrate" | "insightful";
export type ReactionKind = "posts" | "news";
type Items = Record<string, Reaction>;

/** What the signed-in member has reacted to. One document, read live. */
export function useMyReactions(uid?: string) {
  const { data } = useDocument<{ items?: Items }>("user_reactions", uid || "", !!uid);
  return (kind: ReactionKind, id: string): Reaction | "" => data?.items?.[`${kind}_${id}`] || "";
}

/** The post's counters after changing a reaction, for showing straight away. */
export function withReaction<T extends { likesCount?: number; reactions?: any }>(post: T, from: Reaction | "", to: Reaction | ""): T {
  const reactions = { ...(post.reactions || {}) };
  if (from) reactions[from] = Math.max(0, (reactions[from] || 0) - 1);
  if (to) reactions[to] = (reactions[to] || 0) + 1;
  return { ...post, reactions, likesCount: Math.max(0, (post.likesCount || 0) + (to ? 1 : 0) - (from ? 1 : 0)) };
}

/** Give, change ("like" to "celebrate") or take back (to = "") a reaction. */
export async function saveReaction(uid: string, kind: ReactionKind, id: string, from: Reaction | "", to: Reaction | "") {
  if (from === to) return;
  const batch = writeBatch(db);
  batch.set(doc(db, "user_reactions", uid), {
    items: { [`${kind}_${id}`]: to || deleteField() }, kind, postId: id, updatedAt: serverTimestamp(),
  }, { merge: true });
  const change: Record<string, any> = {};
  if (from) change[`reactions.${from}`] = increment(-1);
  if (to) change[`reactions.${to}`] = increment(1);
  if (!from !== !to) change.likesCount = increment(to ? 1 : -1);
  batch.update(doc(db, kind, id), change);
  await batch.commit();
}

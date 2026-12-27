/** Connections, chats and blocks between two people. Each pair has one id: their uids in order. */
import { useEffect, useState } from "react";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { useCollection } from "../hooks/useFirestore";

export const pairOf = (a: string, b: string) => [a, b].sort();
export const pairId = (a: string, b: string) => pairOf(a, b).join("_");

/** Opens a new chat. The database refuses it unless the two are connected, or matchId links them. */
export async function startChat(me: string, other: string, matchId?: string): Promise<string> {
  const id = pairId(me, other);
  await setDoc(doc(db, "chats", id), {
    participants: pairOf(me, other), ...(matchId ? { matchId } : {}),
    createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(),
  });
  return id;
}

export const blockPerson = (me: string, other: string) =>
  setDoc(doc(db, "blocks", `${me}_${other}`), { blockerUid: me, blockedUid: other, updatedAt: serverTimestamp() });
export const unblockPerson = (me: string, other: string) => deleteDoc(doc(db, "blocks", `${me}_${other}`));

/** The people this member has blocked. */
export function useBlocked(me?: string): Set<string> {
  const { data } = useCollection<any>("blocks", [where("blockerUid", "==", me || "")], !!me);
  return new Set(data.map((b: any) => b.blockedUid));
}

/** Public profiles for a list of uids, read once each. */
export function usePeople(uids: string[]): { people: any[]; loading: boolean } {
  const key = [...new Set(uids.filter(Boolean))].sort().join(",");
  const [state, setState] = useState<{ key: string; people: any[] }>({ key: "", people: [] });
  useEffect(() => {
    let stop = false;
    const known = new Map(state.people.map((p) => [p.id, p]));
    Promise.all((key ? key.split(",") : []).map(async (id) => {
      if (known.has(id)) return known.get(id);
      const s = await getDoc(doc(db, "users", id)).catch(() => null);
      return s?.exists() ? { ...s.data(), uid: id, id } : null;
    })).then((rows) => { if (!stop) setState({ key, people: rows.filter(Boolean) }); });
    return () => { stop = true; };
  }, [key]);
  return { people: state.people, loading: state.key !== key };
}

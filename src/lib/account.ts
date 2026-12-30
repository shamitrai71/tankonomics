/** Download my data and delete my account (src/server/accountApi.ts). */
import { FacebookAuthProvider, GoogleAuthProvider, OAuthProvider, EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup } from "firebase/auth";
import { deleteObject, listAll, ref } from "firebase/storage";
import { auth, storage } from "../firebase";

export type AccountSummary = {
  admin: boolean; posts: number; comments: number; connections: number; applications: number; blueprint: boolean;
  jobs: number; chats: number; companies: string[]; companyItems: number; keepImages: string[];
};

async function call(path: "summary" | "export" | "close", fresh = false): Promise<any> {
  const token = await auth.currentUser?.getIdToken(fresh);
  const r = await fetch(`/api/account/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: "{}",
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "The server did not answer. Try again in a moment.");
  return data;
}

export const accountSummary = (): Promise<AccountSummary> => call("summary");
export const signsInWithPassword = () => !!auth.currentUser?.providerData.some((p) => p.providerId === "password");

/** One spreadsheet, with a sheet for each kind of record. */
export async function downloadMyData() {
  const { sheets } = (await call("export")) as { sheets: Record<string, any[]> };
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  // A cell holds at most 32,767 characters.
  const cell = (v: any) => (v && typeof v === "object" ? JSON.stringify(v) : v ?? "");
  const cut = (v: any) => (typeof v === "string" && v.length > 32_000 ? `${v.slice(0, 32_000)}…` : v);
  for (const [name, list] of Object.entries(sheets)) {
    if (!list.length) continue;
    const rows = name === "Profile" || name === "Private" || name.startsWith("Blueprint")
      ? Object.entries(list[0]).map(([Field, v]) => ({ Field, Value: cut(cell(v)) }))
      : list.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cut(cell(v))])));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name.slice(0, 31));
  }
  XLSX.writeFile(wb, `Tankonomics_my_data_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Ask the person to prove who they are, with the method they sign in with. */
async function confirmIdentity(password: string) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in first.");
  try {
    if (signsInWithPassword()) {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email || "", password));
    } else {
      const id = user.providerData[0]?.providerId || "google.com";
      await reauthenticateWithPopup(user, id === "google.com" ? new GoogleAuthProvider() : id === "facebook.com" ? new FacebookAuthProvider() : new OAuthProvider(id));
    }
  } catch (e: any) {
    const code = String(e?.code || "");
    if (/wrong-password|invalid-credential/.test(code)) throw new Error("That password isn't right. Try again.");
    if (/popup-closed|cancelled-popup/.test(code)) throw new Error("The sign-in window was closed, so nothing was deleted.");
    if (/popup-blocked/.test(code)) throw new Error("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
    if (/user-mismatch/.test(code)) throw new Error("That is a different account. Use the one you're signed in with.");
    if (/too-many-requests/.test(code)) throw new Error("Too many tries. Wait a few minutes and try again.");
    throw new Error("We couldn't confirm it's you, so nothing was deleted. Try again.");
  }
}

/** Pictures the person uploaded. Company, event and site pictures stay. */
async function deletePictures(uid: string, keep: string[]) {
  const kept = keep.map((u) => { try { return decodeURIComponent(u); } catch { return u; } });
  for (const folder of ["profile", "covers", "posts", "groups", "misc"]) {
    const { items } = await listAll(ref(storage, `users/${uid}/${folder}`));
    for (const item of items) if (!kept.some((u) => u.includes(item.fullPath))) await deleteObject(item);
  }
}

export async function closeAccount(password: string) {
  await confirmIdentity(password);
  const user = auth.currentUser!;
  const { keepImages } = await accountSummary();
  await deletePictures(user.uid, keepImages);
  const { loginDeleted } = await call("close", true);
  // The server deletes the sign-in too. If it may not, the person's own browser can.
  if (!loginDeleted) await user.delete().catch((e) => console.error("Sign-in not deleted:", e));
  Object.keys(localStorage).forEach((k) => { try { localStorage.removeItem(k); } catch { /* blocked */ } });
}

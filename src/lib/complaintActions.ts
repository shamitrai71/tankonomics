/** Calls to src/server/complaintsApi.ts. */
import { auth } from "../firebase";
import type { ComplaintKind } from "./complaints";

async function call(path: string, body: any): Promise<any> {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(`/api/complaints/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "The server did not answer. Try again in a moment.");
  return data;
}
export const sendReport = (path: string, kind: ComplaintKind, reason: string): Promise<{ ref: string; due: number }> => call("report", { path, kind, reason });
export const logComplaint = (c: { kind: ComplaintKind; reason: string; link: string; name: string; email: string; receivedAt: number }): Promise<{ ref: string; due: number }> => call("log", c);
export const decideComplaint = (reportId: string, action: "keep" | "remove" | "suspend" | "settle", note: string): Promise<{ removed: boolean; imageLeft: boolean; settled: number }> => call("decide", { reportId, action, note });
export const removeContent = (path: string, reason: string): Promise<{ removed: boolean; imageLeft: boolean }> => call("remove", { path, reason });
export const restoreContent = (id: string) => call("restore", { id });
/** Lets the server send deadline warnings while somebody is using the site. */
export const checkDeadlines = () => fetch("/api/complaints/tick").catch(() => {});
export const IMAGE_LEFT = "The content is gone, but its picture may still open from a direct link. Delete it in Firebase Storage.";

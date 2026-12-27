/** Who is calling the server. Shared by the search and actions APIs. */
import type { Request, Response } from "express";
import { FOUNDING_ADMIN_EMAILS } from "../lib/roles";

export type TokenInfo = { uid: string; email?: string; email_verified?: boolean; name?: string };
export type CallerDeps = {
  verifyToken: (token: string) => Promise<TokenInfo>;
  getDoc: (collection: string, id: string) => Promise<{ exists: boolean; data: any }>;
};
export type Caller = { uid: string; admin: boolean; email: string; emailVerified: boolean; name: string; company: boolean; pro: boolean };

/** The signed-in, approved caller, or null after answering 401 or 403. Mirrors isApprovedUser() in firestore.rules. */
export async function approvedCaller(deps: CallerDeps, req: Request, res: Response): Promise<Caller | null> {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  let who: TokenInfo;
  try { who = await deps.verifyToken(token); } catch { res.status(401).json({ error: "Sign in first." }); return null; }
  const email = String(who.email || "");
  const emailVerified = who.email_verified === true;
  const [adminDoc, user] = await Promise.all([deps.getDoc("admins", who.uid), deps.getDoc("users", who.uid)]);
  const admin = adminDoc.exists || (emailVerified && FOUNDING_ADMIN_EMAILS.includes(email.toLowerCase()));
  const approved = user.exists && (user.data.status === undefined || user.data.status === "approved");
  if (!admin && !approved) { res.status(403).json({ error: "Your account is not approved yet." }); return null; }
  return {
    uid: who.uid, admin, email, emailVerified,
    name: String(user.data?.displayName || who.name || "A member").slice(0, 120),
    company: !!user.data?.companyId, pro: user.data?.isPro === true,
  };
}

/** A simple per-person limit. Each Cloud Run instance counts its own. */
export function rateLimiter(perMinute: number) {
  const recent = new Map<string, { start: number; n: number }>();
  return (key: string) => {
    const now = Date.now();
    if (recent.size > 5000) for (const [k, v] of recent) if (now - v.start > 60_000) recent.delete(k);
    const r = recent.get(key);
    if (!r || now - r.start > 60_000) { recent.set(key, { start: now, n: 1 }); return false; }
    return ++r.n > perMinute;
  };
}

/** Calls to the server for things the browser may not do itself (src/server/actionsApi.ts). */
import { auth } from "../firebase";

async function call(path: string, body: any): Promise<any> {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(`/api/actions/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "The server did not answer. Try again in a moment.");
  return data;
}

export type NotifyEvent =
  | { event: "comment"; postId: string; commentId: string }
  | { event: "reaction"; postId: string }
  | { event: "connection"; connectionId: string }
  | { event: "application" | "match"; matchId: string }
  | { event: "claim"; claimId: string };

/** Tell the other person. Never fails: the action itself is already saved. */
export const notify = (e: NotifyEvent) => call("notify", e).catch((err) => console.error("Alert not sent:", err));
export const voteInSurvey = (surveyId: string, optionIndex: number): Promise<{ already: boolean; optionIndex: number }> => call("vote", { surveyId, optionIndex });
export const claimCompany = (companyId: string, justification: string) => call("claim", { companyId, justification });
export const technicalTip = async (draft: string): Promise<string> => (await call("tip", { draft })).text;
export const previewLink = (url: string) => call("preview", { url });
export const upgradePrivateData = (): Promise<{ profiles: number; posts: number; jobs: number; connections: number }> => call("upgrade", {});
/** Posts kept to connections: your own and your connections'. */
export const circlePosts = (size: number): Promise<{ posts: any[]; hasMore: boolean; connections: number }> => call("circle", { size });
export const sendTestEmail = (): Promise<{ to: string; from: string; testSender: boolean }> => call("testEmail", {});

/**
 * Who may add what (27 Dec 2026). firestore.rules enforces the same.
 *
 *   Feed posts                                   every confirmed member
 *     by a premium company or an admin           seen by everyone
 *     by anyone else                             seen by the author's connections
 *   Events, surveys, forum topics                premium companies and admins
 *   Jobs                                         approved companies and admins
 *   Groups                                       members linked to a company, and admins
 *
 * The + beside a page title shows only for the people listed.
 */
export type Audience = "everyone" | "connections";

/** Approved company pages on the premium plan. */
export const premiumCompanies = (owned: any[]) => owned.filter((c) => c.status === "approved" && c.plan === "premium");

/** `companyId` is the page being posted as, or empty when posting as yourself. */
export const audienceFor = (owned: any[], isAdmin: boolean, companyId?: string | null): Audience =>
  isAdmin || (!!companyId && premiumCompanies(owned).some((c) => c.id === companyId)) ? "everyone" : "connections";

/** Newest first; a post still being saved has no time yet and goes on top. */
export const newestFirst = (a: any, b: any) => {
  const [x, y] = [a, b].map((p) => p.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER);
  return y - x;
};

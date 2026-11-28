/**
 * The three user roles (27 Nov 2026):
 *   - admin:  in the admins collection, or one of the two founding admin
 *             emails (kept in step with isAdmin() in firestore.rules);
 *   - owner:  owns at least one company page (companies.ownerUid), set when
 *             an admin approves their claim;
 *   - member: every other approved user.
 * Roles are worked out from those records, never stored on the user, so a
 * role can't drift from the permissions the security rules actually grant.
 * An admin who also owns a company is shown as an admin, with the company.
 */
export type Role = "admin" | "owner" | "member";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  owner: "Company owner",
  member: "Member",
};

export const FOUNDING_ADMIN_EMAILS = ["petrodeksystems@gmail.com", "esraigroup@gmail.com"];

export function roleOf(isAdmin: boolean, ownedCount: number): Role {
  return isAdmin ? "admin" : ownedCount > 0 ? "owner" : "member";
}

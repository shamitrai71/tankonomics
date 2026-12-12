/**
 * LinkedIn profile links on member profiles (decided 12 Dec 2026).
 *
 * Members paste their own public profile address on Edit profile; it shows as
 * a LinkedIn button on their profile page. There is no LinkedIn sign-in or
 * import. Only personal profile addresses (linkedin.com/in/…) are accepted, and
 * every link is rebuilt in one canonical form, so nothing else (another site,
 * a javascript: link) can ever be rendered as the button's target.
 */

const PROFILE_PATH = /^\/in\/([A-Za-z0-9\-_%.]{3,100})\/?$/;

/**
 * Returns the canonical address `https://www.linkedin.com/in/<id>/`, or ""
 * when the input is not a LinkedIn personal profile address.
 * Accepts forms such as `linkedin.com/in/name`, `in.linkedin.com/in/name/`,
 * `https://www.linkedin.com/in/name?utm_source=share`.
 */
export function normaliseLinkedinProfileUrl(input: unknown): string {
  let raw = String(input ?? "").trim();
  if (!raw) return "";
  if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "";
  const host = u.hostname.toLowerCase();
  if (host !== "linkedin.com" && !/^[a-z]{2,3}\.linkedin\.com$/.test(host)) return "";
  const m = u.pathname.match(PROFILE_PATH);
  if (!m) return "";
  return `https://www.linkedin.com/in/${m[1]}/`;
}

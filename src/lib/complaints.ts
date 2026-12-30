/**
 * Kinds of complaint and how long we have, shared by the server and the pages.
 * The limits are those of the Indian IT Rules after the February 2026 changes,
 * and match the promise in lib/legal.ts. Change both together.
 */
export const COMPLAINT_KINDS = {
  image: { hours: 2, label: "An intimate or fake image of me, or someone pretending to be me", hint: "We act within 2 hours." },
  unlawful: { hours: 36, label: "It breaks the law or someone’s rights", hint: "Threats, harassment, fraud, private details, copied or confidential material. We act within 36 hours." },
  other: { hours: 168, label: "Something else", hint: "Spam, misleading or in the wrong place. We answer within 7 days." },
} as const;
export type ComplaintKind = keyof typeof COMPLAINT_KINDS;
export const DEFAULT_KIND: ComplaintKind = "other";

export function millis(v: any): number {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis() || 0;
  if (v instanceof Date) return v.getTime();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return Date.parse(v) || 0;
}
/** "30 December, 5:15 pm (India time)" */
export const dueText = (at: number) =>
  `${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(at).replace(" at ", ", ")} (India time)`;
/** "1 h 20 min", "3 days" */
export function span(ms: number): string {
  const min = Math.max(1, Math.round(Math.abs(ms) / 60_000)), h = Math.floor(min / 60);
  if (h >= 48) return `${Math.round(h / 24)} days`;
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`;
}

/**
 * Company and location fields of the T3 schema (T3_DECISIONS.md §13, decided
 * 27 Nov 2026), shared by the company page and the Admin company editor.
 *
 * The readers fall back to the legacy fields (aboutUs, address,
 * socialLinks.linkedin) so a page still shows sensibly before the Big Merge
 * re-seeds every company in the new shape.
 */

/** Company types: the codes TWI and TankBazaar share. */
export const COMPANY_TYPES: [string, string][] = [
  ["mfr", "Manufacturer"],
  ["dist", "Distributor or stockist"],
  ["contr", "Contractor"],
  ["svc", "Service provider"],
  ["cons", "Consultant"],
  ["rent", "Rental"],
  ["oper", "Operator"],
  ["nonsup", "Not a supplier"],
];
export const COMPANY_TYPE_LABEL: Record<string, string> = Object.fromEntries(COMPANY_TYPES);

/** Corporate relationships, stored child to parent. */
export const RELATIONSHIPS: [string, string][] = [
  ["subsidiary", "Subsidiary of"],
  ["division", "Division of"],
  ["joint-venture", "Joint venture of"],
  ["affiliate", "Affiliate of"],
  ["associate", "Associate of"],
  ["owned-by", "Owned by"],
  ["brand-of", "Brand of"],
];
export const RELATIONSHIP_LABEL: Record<string, string> = Object.fromEntries(RELATIONSHIPS);

/** One location-type list for all three apps. */
export const LOCATION_TYPES: [string, string][] = [
  ["head-office", "Head office"],
  ["registered-office", "Registered office"],
  ["regional-office", "Regional office"],
  ["branch-office", "Branch office"],
  ["plant", "Plant"],
  ["service-centre", "Service centre"],
  ["r&d-centre", "R&D centre"],
  ["warehouse", "Warehouse"],
  ["port-terminal", "Port terminal"],
  ["inland-terminal", "Inland terminal"],
  ["process-facility", "Process facility"],
  ["floating-facility", "Floating facility"],
  ["pipeline", "Pipeline"],
];
const LOCATION_TYPE_LABEL: Record<string, string> = Object.fromEntries(LOCATION_TYPES);

/** Old TWI and Tankonomics type values, mapped to the shared list. */
const LEGACY_LOCATION_TYPE: Record<string, string> = {
  headquarters: "head-office",
  office: "branch-office",
  branch: "branch-office",
  facility: "plant",
  factory: "plant",
  refinery: "process-facility",
  "port terminal": "port-terminal",
  "inland terminal": "inland-terminal",
  depot: "inland-terminal",
};

export const LOCATION_ROLES: [string, string][] = [
  ["owner", "Owner"],
  ["operator", "Operator"],
  ["owner-operator", "Owner and operator"],
];
export const LOCATION_ROLE_LABEL: Record<string, string> = Object.fromEntries(LOCATION_ROLES);

export function normaliseLocationType(t?: string): string {
  const v = String(t || "").trim().toLowerCase();
  return LEGACY_LOCATION_TYPE[v] || v;
}

export function locationTypeLabel(t?: string): string {
  const v = normaliseLocationType(t);
  return LOCATION_TYPE_LABEL[v] || (v ? v.replace(/-/g, " ") : "");
}

const lastAddressParts = (address?: string) =>
  String(address || "")
    .split(",")
    .map((p) => p.replace(/\b\d[\d\s-]*\b/g, "").replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 1);

/** Country name: the country field, else the last part of a legacy address. */
export function companyCountry(c: any): string {
  if (c?.country) return String(c.country).trim();
  const parts = lastAddressParts(c?.address);
  return parts.length ? parts[parts.length - 1] : "";
}

/** "City, State, Country" for the company header; falls back to the legacy address. */
export function companyHqLine(c: any): string {
  if (!c) return "";
  if (c.hqCity || c.country) return [c.hqCity, c.hqState, c.country].filter(Boolean).join(", ");
  const parts = lastAddressParts(c.address);
  return parts.slice(-2).join(", ");
}

export function companyDescription(c: any): string {
  return String(c?.description || c?.aboutUs || "").trim();
}

export function companyLinkedin(c: any): string {
  return String(c?.linkedin || c?.socialLinks?.linkedin || "").trim();
}

export function companyTypeLabels(c: any): string[] {
  const codes: string[] = Array.isArray(c?.companyTypes) ? [...c.companyTypes] : [];
  if (c?.stockist && !codes.includes("dist")) codes.push("dist");
  return codes.map((k) => COMPANY_TYPE_LABEL[k]).filter(Boolean);
}

/** Aliases and former names together, without repeats or the company's own name. */
export function companyOtherNames(c: any): string[] {
  const own = String(c?.name || "").trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of [...(c?.aliases || []), ...(c?.formerNames || [])]) {
    const v = String(n || "").trim();
    if (!v || v.toLowerCase() === own || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** "a, b; c" text from a list (for the Admin editor) and back. */
export const listToText = (v: any): string => (Array.isArray(v) ? v.join("; ") : String(v || ""));
export const textToList = (s: string): string[] =>
  String(s || "")
    .split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Slug rule shared by the three apps: lower-case words joined by hyphens.
 * Accents are stripped (ß → ss, ø → o …); dots, brackets, slashes and
 * apostrophes are dropped first, so "R.C. Metal" → "rc-metal" and
 * "Khimji's" → "khimjis" (the rule of the 28 Nov 2026 slug round and of
 * TWI's logo matching).
 */
const SLUG_LETTERS: Record<string, string> = { "ß": "ss", "ø": "o", "Ø": "o", "æ": "ae", "Æ": "ae", "œ": "oe", "Œ": "oe",
  "ł": "l", "Ł": "l", "đ": "d", "Đ": "d", "ð": "d", "þ": "th", "ı": "i", "ħ": "h" };
export function slugify(s: string): string {
  return String(s || "")
    .replace(/[ßøØæÆœŒłŁđĐðþıħ]/g, (ch) => SLUG_LETTERS[ch] || ch)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\+/g, " ")
    .replace(/[().,/'’`´]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Google Maps link for a location: the place id when known, else a search. */
export function mapsUrl(loc: any): string {
  const q = [loc?.name, loc?.address || loc?.city, loc?.country].filter(Boolean).join(", ");
  const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || "location")}`;
  return loc?.googlePlaceId ? `${base}&query_place_id=${encodeURIComponent(loc.googlePlaceId)}` : base;
}

/** Fields that belong to the admin-only store, never to the company page. */
export const PRIVATE_FIELDS = [
  "legalName", "legalNameSource", "registrationId", "registryIds", "lei", "legalForm",
  "jurisdiction", "registryStatus", "email", "phoneDialCode", "phone", "sectors",
  "msmeCategory", "udyamNumber", "notes",
] as const;

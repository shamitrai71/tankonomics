/**
 * TankWorldIndia roster record → Tankonomics company documents (T3 §13).
 * Used by Admin → Companies → Seed from TankWorldIndia, and by the tests.
 */
import { CATEGORY_SEED } from "./categorySeed";
import { COMPANY_TYPES, normaliseLocationType, SLUG_RE } from "./companyFields";

const CATEGORY_BY_ID = new Map(CATEGORY_SEED.map((n) => [n.id, n]));
const TYPE_CODES = new Set(COMPANY_TYPES.map(([k]) => k));

function ancestorAndSelfIds(ids: string[]): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    let cur: string | undefined = id;
    let guard = 0;
    while (cur && guard++ < 10) {
      out.add(cur);
      cur = CATEGORY_BY_ID.get(cur)?.parentId || undefined;
    }
  }
  return Array.from(out);
}

// Country name → ISO code, built from the browser's own region names.
let COUNTRY_CODES: Map<string, string> | null = null;
export function countryCode(name: string): string {
  if (!COUNTRY_CODES) {
    COUNTRY_CODES = new Map();
    try {
      const dn = new Intl.DisplayNames(["en"], { type: "region" });
      const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      for (const a of A) for (const b of A) {
        const code = a + b;
        const n = dn.of(code);
        if (n && n !== code) COUNTRY_CODES.set(n.toLowerCase(), code);
      }
    } catch { /* older browser: codes stay blank and are listed in the preview */ }
    for (const [n, c] of Object.entries({ "usa": "US", "united states of america": "US", "uk": "GB", "uae": "AE", "turkey": "TR", "south korea": "KR", "russia": "RU", "czech republic": "CZ", "vietnam": "VN", "hong kong": "HK", "macau": "MO", "brunei": "BN", "brunei darussalam": "BN", "bosnia and herzegovina": "BA", "trinidad and tobago": "TT", "ivory coast": "CI", "democratic republic of the congo": "CD", "myanmar": "MM", "palestine": "PS" })) COUNTRY_CODES.set(n, c);
  }
  return COUNTRY_CODES.get(String(name || "").trim().toLowerCase()) || "";
}

const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];
function stateFrom(loc: any, country: string): string {
  if (loc?.state) return String(loc.state).trim();
  if (String(country).toLowerCase() !== "india") return "";
  const a = String(loc?.address || "").toLowerCase();
  return INDIAN_STATES.find((s) => a.includes(s.toLowerCase())) || "";
}

function splitPhone(raw: string): { phoneDialCode: string; phone: string } {
  const v = String(raw || "").trim();
  const m = v.match(/^(\+\d{1,4})[\s-]*(.*)$/);
  return m ? { phoneDialCode: m[1], phone: m[2].trim() } : { phoneDialCode: "", phone: v };
}

const num = (v: any) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));

export interface Planned {
  slug: string;
  found: boolean;
  company?: any;
  priv?: any;
  locations?: { id: string; data: any }[];
  warnings: string[];
}

/**
 * Map one TWI roster record to the §13 documents. `known` holds the slugs that
 * will have a page: a parent outside it is kept by name, without a link.
 */
export function plan(rec: any, sources?: Record<string, string>, known?: Set<string>): Planned {
  const warnings: string[] = [];
  const country = String(rec.country || "").trim();
  const cc = countryCode(country);
  if (!cc) warnings.push(`No country code found for "${country}"; set it in the editor.`);
  const cats: string[] = Array.isArray(rec.cats) ? rec.cats : [];
  const unknown = cats.filter((c) => !CATEGORY_BY_ID.has(c));
  if (unknown.length) warnings.push(`Categories not in the Tankonomics tree: ${unknown.join(", ")}`);

  const locs: any[] = Array.isArray(rec.locations) ? rec.locations : [];
  const hq = locs.find((l) => normaliseLocationType(l.type) === "head-office") || locs[0];
  if (!locs.length) warnings.push("No locations.");

  let parentSlug = "", parentRelationship = "", parentName = "";
  if (rec.parent && typeof rec.parent === "object" && rec.parent.slug) {
    parentName = String(rec.parent.name || "").trim();
    parentRelationship = rec.parent.relationship || "subsidiary";
    if (rec.parent.slug === rec.slug) { parentName = parentRelationship = ""; warnings.push("Listed as its own parent; left out."); }
    else if (!known || known.has(rec.parent.slug)) parentSlug = rec.parent.slug;
  } else if (typeof rec.parent === "string" && rec.parent.trim()) {
    parentName = rec.parent.trim();
    parentRelationship = "subsidiary";
  }

  const company = {
    slug: rec.slug,
    name: String(rec.name || "").trim(),
    description: String(rec.desc || "").trim(),
    country, countryCode: cc,
    hqCity: String(hq?.city || "").trim(),
    hqState: hq ? stateFrom(hq, country) : "",
    logo: rec.logo || "",
    heroImage: "",
    website: String(rec.site || "").trim(),
    linkedin: String(rec.linkedin || "").trim(),
    categoryIds: cats,
    allCategoryIds: ancestorAndSelfIds(cats),
    // Stored in the TWI roster from 28 Nov 2026 (reviewed proposals); blank
    // for companies still under review.
    companyTypes: (Array.isArray(rec.companyTypes) ? rec.companyTypes : []).filter((k: string) => TYPE_CODES.has(k)) as string[],
    stockist: !!rec.stockist,
    aliases: Array.isArray(rec.aliases) ? rec.aliases : [],
    formerNames: Array.isArray(rec.formerNames) ? rec.formerNames : [],
    brands: Array.isArray(rec.brands) ? rec.brands : [],
    parentSlug, parentRelationship, parentName,
    twiId: num(rec.id),
    tbCompanyId: "",
    sources: ["TWI"],
    registryVerified: !!rec.registered,
    externalDirectoryUrl: "",
    externalDirectoryName: "",
    isFeatured: false,
  };
  if (!company.companyTypes.length) warnings.push("No company type yet (manufacturer, distributor …); set it in the editor.");

  const locationSources: Record<string, { sourceDate: string; sourceUrl: string }> = {};
  const ids = new Set<string>();
  const locations = locs.map((l, i) => {
    const id = /^twi-\d+$/.test(String(l.id || "")) ? String(l.id) : `twi-${i + 1}`;
    if (ids.has(id)) { warnings.push(`Location id ${id} used twice; the second one is skipped.`); return null; }
    ids.add(id);
    const sourceUrl = String(sources?.[id] || "");
    if (l.sourceDate || sourceUrl) locationSources[id] = { sourceDate: String(l.sourceDate || ""), sourceUrl };
    return {
      id,
      data: {
        name: String(l.name || "").trim(),
        type: normaliseLocationType(l.type),
        address: String(l.address || "").trim(),
        city: String(l.city || "").trim(),
        state: stateFrom(l, l.country || country),
        country: String(l.country || country).trim(),
        countryCode: countryCode(l.country || country),
        lat: num(l.lat), lng: num(l.lng),
        role: "", externalUrl: "", facilityClass: [], processType: [], primaryClass: "",
        googlePlaceId: l.placeId || "",
      },
    };
  }).filter(Boolean) as { id: string; data: any }[];
  if (locs.length && !locs.some((l) => /^twi-\d+$/.test(String(l.id || ""))))
    warnings.push("Roster has no location ids (older than 12-01d); ids taken from roster order.");

  const msme = rec.msme && typeof rec.msme === "object" ? rec.msme : {};
  const priv = {
    email: String(rec.email || "").trim(),
    ...splitPhone(rec.phone),
    sectors: Array.isArray(rec.sectors) ? rec.sectors : [],
    msmeCategory: msme.category || "",
    udyamNumber: msme.udyamNumber || "",
    ...(Object.keys(locationSources).length ? { locationSources } : {}),
  };

  return { slug: rec.slug, found: true, company, priv, locations, warnings };
}

const PRIVATE_TEXT = /\b(CIN|GSTIN|Udyam|KvK|C\.?R\.? No|Incorporation No)\b|\bCR\.? \d{6,}|\b[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b|\b\d{2}[A-Z]{5}\d{4}[A-Z]\w{3}\b|\S+@\S+\.\w{2,}/;

/** Every registry-verified company in the roster, and why any was left out. */
export function planVerified(list: any[], sources?: Record<string, Record<string, string>> | null) {
  const left: { slug: string; name: string; why: string }[] = [];
  const seen = new Set<string>();
  const wanted = list.filter((r) => {
    const out = (why: string) => { left.push({ slug: String(r?.slug || ""), name: String(r?.name || ""), why }); return false; };
    if (!r?.slug || !SLUG_RE.test(r.slug)) return out("No usable slug");
    if (seen.has(r.slug)) return out("The same slug twice");
    seen.add(r.slug);
    if (!r.registered) return out("Not registry-verified");
    if (!String(r.name || "").trim() || r.name.length > 256) return out("No usable name");
    if (PRIVATE_TEXT.test(JSON.stringify([r.desc, r.aliases, r.formerNames, r.brands]))) return out("A registration number or email address in its public text");
    return true;
  });
  const known = new Set(wanted.map((r) => String(r.slug)));
  return { plans: wanted.map((r) => plan(r, sources?.[r.slug], known)), left };
}

export type LoadProgress = { done: number; total: number; created: number; skipped: number; failed: { slug: string; why: string }[] };

/**
 * Write many companies, several at a time. Each company is one all-or-nothing
 * save, so a stopped load leaves no half company and can simply be run again:
 * the ones already there are skipped.
 */
export async function loadCompanies(plans: Planned[], existing: Set<string>, save: (p: Planned) => Promise<void>, opts: { atOnce?: number; stopped?: () => boolean; onProgress?: (p: LoadProgress) => void } = {}): Promise<LoadProgress> {
  const todo = plans.filter((p) => !existing.has(p.slug));
  const at: LoadProgress = { done: 0, total: todo.length, created: 0, skipped: plans.length - todo.length, failed: [] };
  let next = 0, inARow = 0;
  const worker = async () => {
    while (next < todo.length && !opts.stopped?.() && inARow < 20) {
      const p = todo[next++];
      for (let attempt = 1; ; attempt++) {
        try { await save(p); at.created++; inARow = 0; break; }
        catch (e: any) {
          const why = String(e?.code || e?.message || e);
          // A refusal by the rules won't change by trying again.
          if (attempt < 3 && !/permission-denied|invalid-argument/.test(why)) { await new Promise((r) => setTimeout(r, 400 * attempt)); continue; }
          at.failed.push({ slug: p.slug, why }); inARow++; break;
        }
      }
      at.done++;
      opts.onProgress?.({ ...at, failed: [...at.failed] });
    }
  };
  await Promise.all(Array.from({ length: opts.atOnce ?? 8 }, worker));
  return at;
}

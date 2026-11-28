/**
 * Admin → Companies: seed chosen companies from a TankWorldIndia roster file
 * (T3 §13, decided 27 Nov 2026).
 *
 * The admin picks the TWI roster JSON on their own computer and lists the
 * slugs to seed. The file is read in the browser only; nothing is uploaded
 * except the companies listed. Each company is written in the §13 shape:
 *   - companies/{slug}            the company page (document id = slug)
 *   - companies/{slug}/private/admin   email, phone, sectors, MSME (admin-only)
 *   - companies/{slug}/locations/twi-N one document per TWI location, in roster
 *                                      order; these ids are fixed at the seed
 *                                      and never renumbered (products point
 *                                      to them for "ships from").
 * The private registry (legal names, registration ids) is never read here.
 * A company that already exists is skipped, never overwritten.
 */
import { useMemo, useState } from "react";
import { doc, getDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import { CATEGORY_SEED } from "../lib/categorySeed";
import { COMPANY_TYPES, normaliseLocationType, SLUG_RE } from "../lib/companyFields";
import { rebuildCompanyPicker } from "../lib/companyPicker";
import { confirmDialog, toast } from "../lib/dialogs";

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
function countryCode(name: string): string {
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
    for (const [n, c] of Object.entries({ "usa": "US", "united states of america": "US", "uk": "GB", "uae": "AE", "turkey": "TR", "south korea": "KR", "russia": "RU", "czech republic": "CZ", "vietnam": "VN" })) COUNTRY_CODES.set(n, c);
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

interface Planned {
  slug: string;
  found: boolean;
  company?: any;
  priv?: any;
  locations?: { id: string; data: any }[];
  warnings: string[];
}

/** Map one TWI roster record to the §13 documents. */
function plan(rec: any): Planned {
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

  let parentSlug = "", parentRelationship = "";
  if (rec.parent && typeof rec.parent === "object" && rec.parent.slug) {
    parentSlug = rec.parent.slug;
    parentRelationship = rec.parent.relationship || "subsidiary";
  } else if (typeof rec.parent === "string" && rec.parent.trim()) {
    warnings.push(`Parent "${rec.parent}" is text only (no slug); not carried over.`);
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
    parentSlug, parentRelationship,
    twiId: num(rec.id),
    tbCompanyId: "",
    sources: ["TWI"],
    registryVerified: !!rec.registered,
    externalDirectoryUrl: "",
    externalDirectoryName: "",
    isFeatured: false,
  };
  if (!company.companyTypes.length) warnings.push("No company type yet (manufacturer, distributor …); set it in the editor.");

  const locationSources: Record<string, string> = {};
  const locations = locs.map((l, i) => {
    const id = `twi-${i + 1}`;
    if (l.sourceDate) locationSources[id] = String(l.sourceDate);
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
  });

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

export function TwiSeedTool() {
  const [roster, setRoster] = useState<Map<string, any> | null>(null);
  const [fileName, setFileName] = useState("");
  const [slugText, setSlugText] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.companies) ? data.companies : [];
      if (!list.length) throw new Error("No companies found in the file.");
      setRoster(new Map(list.filter((c) => c?.slug).map((c) => [String(c.slug), c])));
      setFileName(`${f.name} · ${list.length} companies`);
      setLog([]);
    } catch (e: any) {
      setRoster(null); setFileName("");
      toast("Could not read the roster: " + e.message, "error");
    }
  };

  const slugs = useMemo(
    () => Array.from(new Set(slugText.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))),
    [slugText],
  );
  const planned: Planned[] = useMemo(() => {
    if (!roster) return [];
    return slugs.map((s) => {
      const rec = roster.get(s);
      if (!rec) return { slug: s, found: false, warnings: ["Not in this roster file."] };
      if (!SLUG_RE.test(s)) return { slug: s, found: false, warnings: ["Slug breaks the slug rule."] };
      return plan(rec);
    });
  }, [roster, slugs]);
  const ready = planned.filter((p) => p.found);

  const seed = async () => {
    if (!ready.length) return;
    if (!(await confirmDialog(`Seed ${ready.length} compan${ready.length === 1 ? "y" : "ies"} from TankWorldIndia?\n\nA company that already exists in Tankonomics is skipped, not overwritten.`, { ok: "Seed" }))) return;
    setBusy(true); setLog([]);
    const out: string[] = [];
    let created = 0;
    for (const p of ready) {
      try {
        const ref = doc(db, "companies", p.slug);
        if ((await getDoc(ref)).exists()) { out.push(`${p.slug}: already exists, skipped.`); continue; }
        const batch = writeBatch(db);
        batch.set(ref, { ...p.company, isClaimed: false, ownerUid: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        batch.set(doc(db, "companies", p.slug, "private", "admin"), { ...p.priv, updatedAt: serverTimestamp() });
        for (const l of p.locations || []) {
          batch.set(doc(db, "companies", p.slug, "locations", l.id), {
            ...l.data, ownerUid: null, ownerSource: null, assignedBy: null, assignedAt: null,
            createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        created++;
        out.push(`${p.slug}: seeded with ${p.locations?.length || 0} location(s).`);
      } catch (e: any) {
        out.push(`${p.slug}: failed — ${e?.code || ""} ${e?.message || e}`);
      }
    }
    if (created) {
      try {
        const r = await rebuildCompanyPicker();
        out.push(`Sign-up company list rebuilt: ${r.companies} companies.`);
      } catch (e: any) { out.push("Sign-up list not rebuilt: " + e.message); }
    }
    setLog(out);
    setBusy(false);
    toast(`${created} of ${ready.length} seeded.`, created ? "success" : "error");
  };

  return (
    <div className="bg-bg-card p-6 rounded-xl border border-border-main space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold text-text-heading">Seed from TankWorldIndia</h2>
        <p className="text-[13px] text-text-body mt-1">
          Choose the TWI roster file on your computer and list the slugs to seed. The file is read in this browser only;
          only the companies you list are written. Existing companies are skipped.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="block text-[12px] text-text-body mb-1">1. TWI roster file (JSON)</span>
          <input type="file" accept="application/json,.json" onChange={(e) => readFile(e.target.files?.[0])}
            disabled={busy} className="block w-full text-[13px]" />
          {fileName && <span className="block text-[12px] text-accent mt-1">{fileName}</span>}
        </label>
        <label className="block">
          <span className="block text-[12px] text-text-body mb-1">2. Slugs to seed (one per line)</span>
          <textarea value={slugText} onChange={(e) => setSlugText(e.target.value)} rows={3} disabled={busy}
            placeholder="petrodek-systems-private-limited"
            className="w-full px-3 py-2 bg-bg-main border border-border-main rounded-lg text-[13px] font-mono" />
        </label>
      </div>

      {planned.length > 0 && (
        <div className="border border-border-main rounded-lg divide-y divide-border-main">
          {planned.map((p) => (
            <div key={p.slug} className="p-3 text-[13px]">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold text-text-heading">{p.found ? p.company.name : p.slug}</span>
                {p.found && (
                  <span className="text-text-body">
                    {[p.company.hqCity, p.company.hqState, p.company.country].filter(Boolean).join(", ")}
                    {p.company.countryCode ? ` (${p.company.countryCode})` : ""} · {p.locations?.length || 0} location(s) ·
                    {" "}{p.company.categoryIds.length} categor{p.company.categoryIds.length === 1 ? "y" : "ies"}
                    {p.company.registryVerified ? " · registry checked" : ""}
                  </span>
                )}
              </div>
              {p.found && <div className="text-[12px] text-text-body/70 font-mono mt-0.5">{p.slug}</div>}
              {p.warnings.length > 0 && (
                <ul className="mt-1 text-[12px] text-rust list-disc pl-5">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              )}
            </div>
          ))}
        </div>
      )}

      <button onClick={seed} disabled={busy || !ready.length}
        className="px-3 py-2 rounded-lg bg-primary text-white text-[13px] font-medium disabled:opacity-40">
        {busy ? "Seeding…" : `Seed ${ready.length || ""} compan${ready.length === 1 ? "y" : "ies"}`}
      </button>

      {log.length > 0 && (
        <pre className="text-[12px] bg-bg-main border border-border-main rounded-lg p-3 whitespace-pre-wrap max-h-48 overflow-auto">{log.join("\n")}</pre>
      )}
    </div>
  );
}

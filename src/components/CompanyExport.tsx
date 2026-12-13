/**
 * Admin: download every company as a spreadsheet (.xlsx).
 *
 * One row per company with its fields, categories (named, with their path)
 * and status marks: R (registry checked), C (claimed), V (details confirmed
 * by the company), plus Featured, Plan and a pending claim. Admin-only
 * details (legal name, registration ids, email, phone) are added only when
 * the box is ticked: they cost one extra read per company and the file then
 * holds private data, so it must not be shared outside the admin team.
 */
import { useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { Download } from "lucide-react";
import { db } from "../firebase";
import { toast } from "../lib/dialogs";
import { byRecentlyUpdated, timeOf } from "../lib/companyIndex";

type Props = { companies: any[]; categories: any[]; claims: any[] };

const yes = (b: any) => (b ? "Yes" : "");
const dateOf = (v: any) => {
  const t = timeOf(v);
  return t ? new Date(t).toISOString().slice(0, 10) : "";
};
const text = (v: any): string => {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join("; ");
  if (typeof v === "object") return timeOf(v) ? dateOf(v) : JSON.stringify(v);
  return String(v);
};

const PRIVATE_COLUMNS: [string, string][] = [
  ["legalName", "Legal name"], ["legalNameSource", "Legal name source"], ["registrationId", "Registration id (CIN/LLPIN)"],
  ["lei", "LEI"], ["legalForm", "Legal form"], ["jurisdiction", "Jurisdiction"], ["registryStatus", "Registry status"],
  ["email", "Email"], ["phoneDialCode", "Dial code"], ["phone", "Phone"], ["sectors", "Sectors"],
  ["msmeCategory", "MSME category"], ["udyamNumber", "Udyam number"], ["notes", "Admin notes"],
];

export function CompanyExport({ companies, categories, claims }: Props) {
  const [withPrivate, setWithPrivate] = useState(false);
  const [busy, setBusy] = useState("");

  const run = async () => {
    if (!companies.length) { toast("No companies loaded yet."); return; }
    setBusy("Preparing…");
    try {
      const catById: Record<string, any> = {};
      categories.forEach((c: any) => { catById[c.id] = c; });
      const pathOf = (id: string) => {
        const names: string[] = [];
        let cur = catById[id];
        let guard = 0;
        while (cur && guard++ < 6) { names.unshift(cur.name); cur = catById[cur.parentId]; }
        return names.length ? names.join(" > ") : id;
      };
      const pendingClaim = new Set(claims.filter((c: any) => c.status === "pending").map((c: any) => c.companyId));

      const priv: Record<string, any> = {};
      if (withPrivate) {
        const ids = companies.map((c: any) => c.id);
        for (let i = 0; i < ids.length; i += 25) {
          setBusy(`Reading admin details ${Math.min(i + 25, ids.length)}/${ids.length}`);
          const snaps = await Promise.all(ids.slice(i, i + 25).map((id) => getDoc(doc(db, "companies", id, "private", "admin"))));
          snaps.forEach((s, j) => { if (s.exists()) priv[ids[i + j]] = s.data(); });
        }
      }

      setBusy("Building file…");
      const rows = [...companies].sort(byRecentlyUpdated).map((c: any) => {
        const cids: string[] = c.categoryIds?.length ? c.categoryIds : [c.categoryId, c.subCategoryId, c.tier3CategoryId].filter(Boolean);
        const row: Record<string, any> = {
          "Slug": c.id,
          "Name": c.name || "",
          "R (registry checked)": yes(c.registryVerified),
          "C (claimed)": yes(c.isClaimed || c.ownerUid),
          "V (confirmed by company)": yes((c.isClaimed || c.ownerUid) && c.companyVerifiedAt),
          "Featured": yes(c.isFeatured),
          "Plan": c.plan || "free",
          "Claim pending": yes(pendingClaim.has(c.id)),
          "Categories": cids.map(pathOf).join("\n"),
          "Category count": cids.length,
          "Category ids": cids.join("; "),
          "Company types": text(c.companyTypes),
          "Stockist": yes(c.stockist),
          "HQ city": c.hqCity || "",
          "HQ state": c.hqState || "",
          "Country": c.country || c.countryCode || "",
          "Website": c.website || "",
          "LinkedIn": c.linkedin || c.socialLinks?.linkedin || "",
          "Description": c.description || c.aboutUs || "",
          "Aliases": text(c.aliases),
          "Former names": text(c.formerNames),
          "Brands": text(c.brands),
          "Parent slug": c.parentSlug || "",
          "Parent relationship": c.parentRelationship || "",
          "Logo": c.logo || "",
          "Products": Array.isArray(c.products) ? c.products.length : 0,
          "TWI id": c.twiId || "",
          "TankBazaar id": c.tbCompanyId || "",
          "Sources": text(c.sources),
          "External directory": c.externalDirectoryUrl || "",
          "Created": dateOf(c.createdAt),
          "Updated": dateOf(c.updatedAt),
        };
        if (withPrivate) {
          const p = priv[c.id] || {};
          PRIVATE_COLUMNS.forEach(([k, label]) => { row[label] = text(p[k]); });
        }
        return row;
      });

      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = Object.keys(rows[0]).map((k) => ({ wch: k === "Description" ? 60 : k === "Categories" ? 50 : Math.max(10, Math.min(30, k.length + 2)) }));
      ws["!autofilter"] = { ref: ws["!ref"] as string };
      XLSX.utils.book_append_sheet(wb, ws, "Companies");
      const key = XLSX.utils.aoa_to_sheet([
        ["Mark", "Meaning"],
        ["R", "Registry checked (registryVerified). Internal: not explained on public pages."],
        ["C", "Claimed: an admin approved a claim and the company manages the page."],
        ["V", "Verified by the company: the owner confirmed the details (not built in Tankonomics yet, so always blank)."],
        ["Featured", "Featured by an admin."],
        ["Plan", "free or premium."],
        ["Claim pending", "A claim is waiting for an admin decision."],
        [],
        ["Exported", new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", `${rows.length} companies`],
        withPrivate ? ["Contains admin-only details. Do not share outside the admin team."] : [],
      ]);
      key["!cols"] = [{ wch: 16 }, { wch: 90 }];
      XLSX.utils.book_append_sheet(wb, key, "Key");
      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Tankonomics_Companies_${stamp}${withPrivate ? "_ADMIN" : ""}.xlsx`);
      toast(`Downloaded ${rows.length} companies.`);
    } catch (err) {
      console.error(err);
      toast("The download failed. Try again.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <label className="inline-flex items-center gap-2 text-[12px] text-text-body">
        <input type="checkbox" className="w-4 h-4 rounded border-border-main" checked={withPrivate} onChange={(e) => setWithPrivate(e.target.checked)} disabled={!!busy} />
        Include admin-only details
      </label>
      <button
        onClick={run}
        disabled={!!busy}
        className="inline-flex items-center gap-2 px-4 py-2 bg-bg-card border border-border-main rounded-xl text-[13px] font-medium text-text-heading hover:border-text-heading transition-all disabled:opacity-50"
      >
        <Download className="w-4 h-4" strokeWidth={1.75} />
        {busy || "Download company list"}
      </button>
    </div>
  );
}

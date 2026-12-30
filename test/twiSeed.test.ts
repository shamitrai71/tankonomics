/** Loading companies from TankWorldIndia (lib/twiSeed.ts). */
import test from "node:test";
import assert from "node:assert/strict";
import { loadCompanies, plan, planVerified, type Planned } from "../src/lib/twiSeed";

const row = (slug: string, more: any = {}) => ({ id: 1, slug, name: slug.toUpperCase(), country: "India", desc: "Makes seals.", cats: ["rim-seals"], registered: true, companyTypes: ["mfr"], email: "sales@x.com", phone: "+91 22 1234", msme: { category: "Micro", udyamNumber: "UDYAM-1" }, sectors: ["Oil"], locations: [{ id: "twi-4", type: "registered-office", address: "1 Road, Mumbai, Maharashtra 400001", city: "Mumbai", placeId: "p" }], ...more });

test("contact and MSME details go only to the admin store", () => {
  const p = plan(row("a")), open = JSON.stringify([p.company, p.locations]);
  assert.doesNotMatch(open, /sales@x|1234|UDYAM|Micro|Oil/); assert.equal(p.priv.email, "sales@x.com"); assert.equal(p.priv.phoneDialCode, "+91"); assert.equal(p.priv.udyamNumber, "UDYAM-1");
  assert.equal(p.locations![0].id, "twi-4"); assert.equal(p.company.hqState, "Maharashtra"); assert.equal(p.company.countryCode, "IN"); assert.ok(p.company.allCategoryIds.length > 1);
});

test("only verified companies with clean public text are loaded, each once", () => {
  const { plans, left } = planVerified([row("a"), row("b", { registered: false }), row("a"), row("c", { desc: "Works (CIN U74999GJ1981PTC004321)." }), row("d", { aliases: ["D | KvK 35013634"] }), row("e", { desc: "Mail info@e.com" }), row("Bad Slug"), row("f", { desc: "Pan-India service near GST Road, plot CL 205378249." })]);
  assert.deepEqual(plans.map((p) => p.slug), ["a", "f"]); assert.equal(left.length, 6); assert.equal(left.filter((l) => /registration number/.test(l.why)).length, 3);
});

test("a parent with a page is linked, others are kept by name, and nobody is their own parent", () => {
  const { plans } = planVerified([row("p"), row("a", { parent: { slug: "p", name: "P", relationship: "division" } }), row("b", { parent: { slug: "gone", name: "TÜV SÜD Group", relationship: "subsidiary" } }), row("c", { parent: "AUMA Riester GmbH & Co. KG" }), row("d", { parent: { slug: "d", name: "D" } })]);
  assert.deepEqual(plans.slice(1).map((p) => [p.company.parentSlug, p.company.parentName, p.company.parentRelationship]), [["p", "P", "division"], ["", "TÜV SÜD Group", "subsidiary"], ["", "AUMA Riester GmbH & Co. KG", "subsidiary"], ["", "", ""]]);
});

test("every country name used in the roster has a code", () => {
  for (const [c, code] of [["Hong Kong", "HK"], ["Brunei Darussalam", "BN"], ["Bosnia and Herzegovina", "BA"], ["United States of America", "US"], ["Türkiye", "TR"], ["Côte d’Ivoire", "CI"]]) assert.equal(plan(row("a", { country: c })).company.countryCode, code, c);
});

const many = (n: number): Planned[] => Array.from({ length: n }, (_, i) => ({ slug: `c${i}`, found: true, warnings: [] }));
const wait = () => new Promise<void>((r) => setTimeout(r, 0));

test("a load saves each company once, a few at a time, and skips those already there", async () => {
  const saved: string[] = []; let now = 0, most = 0;
  const r = await loadCompanies(many(200), new Set(["c0", "c1"]), async (p) => { most = Math.max(most, ++now); await wait(); saved.push(p.slug); now--; });
  assert.deepEqual([r.created, r.skipped, r.total, r.failed.length, new Set(saved).size, saved.length], [198, 2, 198, 0, 198, 198]); assert.ok(most <= 8 && most > 1);
});

test("a stopped load carries on where it left off", async () => {
  const have = new Set<string>(); let stop = false;
  const save = async (p: Planned) => { await wait(); have.add(p.slug); if (have.size === 50) stop = true; };
  const a = await loadCompanies(many(200), new Set(), save, { stopped: () => stop }); assert.ok(a.created >= 50 && a.created < 60);
  stop = false; const b = await loadCompanies(many(200), new Set(have), save, { stopped: () => false }); assert.equal(a.created + b.created, 200);
});

test("a hiccup is retried, a refusal is not, and a run of failures ends the load", async () => {
  let tries = 0; const r = await loadCompanies(many(1), new Set(), async () => { if (++tries < 3) throw { code: "unavailable" }; }); assert.deepEqual([r.created, tries], [1, 3]);
  tries = 0; const no = await loadCompanies(many(500), new Set(), async () => { tries++; throw { code: "permission-denied" }; }); assert.equal(no.created, 0); assert.ok(tries < 40, `${tries}`); assert.equal(no.failed[0].why, "permission-denied");
});

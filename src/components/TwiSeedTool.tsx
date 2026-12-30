/**
 * Admin → Companies: load companies from a TankWorldIndia roster file
 * (T3 §13, decided 27 Nov 2026; full load added 30 Dec 2026).
 *
 * The file is read in the browser only. Load every registry-verified company
 * (the Big Merge), or only the slugs typed in. Each company is written in the
 * §13 shape by lib/twiSeed.ts:
 *   - companies/{slug}                 the company page
 *   - companies/{slug}/private/admin   email, phone, sectors, MSME (admin-only)
 *   - companies/{slug}/locations/twi-N one per location, with its permanent id
 * The private registry is never read here. The optional "location sources"
 * file adds the source link of each verified address to the admin-only store.
 * A company that already exists is skipped, never overwritten, so a stopped
 * load can simply be started again.
 */
import { useMemo, useRef, useState } from "react";
import { collection, doc, getCountFromServer, getDoc, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { Download, Square, Upload } from "lucide-react";
import { db } from "../firebase";
import { SLUG_RE } from "../lib/companyFields";
import { rebuildCompanyPicker } from "../lib/companyPicker";
import { confirmDialog, toast } from "../lib/dialogs";
import { rebuildIndex, searchStatus } from "../lib/search";
import { loadCompanies, plan, planVerified, type LoadProgress, type Planned } from "../lib/twiSeed";
import { Segmented } from "./PageHeader";

const n = (x: number) => x.toLocaleString("en-IN");

/** One company, its private details and its locations, saved together or not at all. */
async function save(p: Planned, version: string) {
  const batch = writeBatch(db), at = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  batch.set(doc(db, "companies", p.slug), { ...p.company, isClaimed: false, ownerUid: "", locationCount: p.locations?.length || 0, seedVersion: version, ...at });
  batch.set(doc(db, "companies", p.slug, "private", "admin"), { ...p.priv, updatedAt: serverTimestamp() });
  for (const l of p.locations || [])
    batch.set(doc(db, "companies", p.slug, "locations", l.id), { ...l.data, ownerUid: null, ownerSource: null, assignedBy: null, assignedAt: null, ...at });
  await batch.commit();
}

/** Read some companies back and compare them with the file. */
async function spotCheck(plans: Planned[]): Promise<string[]> {
  const wrong: string[] = [], step = Math.max(1, Math.floor(plans.length / 25));
  for (const p of plans.filter((_, i) => i % step === 0).slice(0, 25)) {
    const [c, a, l] = await Promise.all([getDoc(doc(db, "companies", p.slug)), getDoc(doc(db, "companies", p.slug, "private", "admin")), getDocs(collection(db, "companies", p.slug, "locations"))]);
    const d: any = c.data();
    if (!d || d.name !== p.company.name || !a.exists() || l.size < (p.locations?.length || 0) || "email" in d || "phone" in d) wrong.push(p.slug);
  }
  return wrong;
}

export function TwiSeedTool({ onBusy }: { onBusy?: (busy: boolean) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [sources, setSources] = useState<Record<string, Record<string, string>> | null>(null);
  const [sourcesName, setSourcesName] = useState("");
  const [fileName, setFileName] = useState("");
  const [version, setVersion] = useState("");
  const [mode, setMode] = useState<"all" | "some">("all");
  const [slugText, setSlugText] = useState("");
  const [busy, setBusyState] = useState(false);
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const stop = useRef(false);
  const setBusy = (b: boolean) => { setBusyState(b); onBusy?.(b); };
  const say = (t: string) => setLog((l) => [...l, t]);

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const rows: any[] = Array.isArray(data) ? data : Array.isArray(data?.companies) ? data.companies : [];
      if (!rows.length) throw new Error("No companies found in the file.");
      setList(rows); setFileName(`${f.name}: ${n(rows.length)} companies`); setVersion(f.name.replace(/\.json$/i, "").slice(0, 80)); setLog([]); setProgress(null);
    } catch (e: any) { setList(null); setFileName(""); toast("Could not read the company file: " + e.message, "error"); }
  };
  const readSources = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const map = data && typeof data === "object" && data.locationSources ? data.locationSources : data;
      if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("Not a location sources file.");
      setSources(map); setSourcesName(`${f.name}: ${n(Object.keys(map).length)} companies`);
    } catch (e: any) { setSources(null); setSourcesName(""); toast("Could not read the location sources: " + e.message, "error"); }
  };

  const slugs = useMemo(() => Array.from(new Set(slugText.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))), [slugText]);
  const verified = useMemo(() => (list ? planVerified(list, sources) : null), [list, sources]);
  const some: Planned[] = useMemo(() => {
    if (!list) return [];
    const by = new Map(list.filter((c) => c?.slug).map((c) => [String(c.slug), c]));
    return slugs.map((s) => !by.has(s) ? { slug: s, found: false, warnings: ["Not in this file."] } : !SLUG_RE.test(s) ? { slug: s, found: false, warnings: ["This slug breaks the slug rule."] } : plan(by.get(s), sources?.[s]));
  }, [list, slugs, sources]);
  const plans = mode === "all" ? verified?.plans || [] : some.filter((p) => p.found);

  const facts = useMemo(() => {
    const c = (f: (p: Planned) => boolean) => plans.filter(f).length, why = new Map<string, number>();
    verified?.left.forEach((l) => why.set(l.why, (why.get(l.why) || 0) + 1));
    const places = plans.reduce((a, p) => a + (p.locations?.length || 0), 0);
    return {
      why: [...why].sort((a, b) => b[1] - a[1]), places, writes: plans.length * 2 + places,
      gaps: [[c((p) => !p.company.logo), "have no logo"], [c((p) => !p.company.companyTypes.length), "have no company type"], [c((p) => !p.company.description), "have no description"],
        [c((p) => !p.company.categoryIds.length), "have no category"], [c((p) => !p.company.countryCode), "have a country without a code"]].filter(([x]) => x) as [number, string][],
    };
  }, [plans, verified]);

  const report = () => {
    const q = (v: any) => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const rows = [["Slug", "Company", "Result", "Notes"], ...plans.map((p) => [p.slug, p.company.name, "Will be loaded", p.warnings.join(" ")]), ...(verified?.left || []).map((l) => [l.slug, l.name, "Left out", l.why])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = `Load_check_${version}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const run = async () => {
    if (!plans.length) return;
    if (!(await confirmDialog(`Load ${n(plans.length)} ${plans.length === 1 ? "company" : "companies"}? Companies already in Tankonomics are skipped, not overwritten. Keep this page open until it finishes.`, { ok: "Load" }))) return;
    stop.current = false; setBusy(true); setLog([]); setProgress(null);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    try {
      const existing = new Set<string>();
      if (plans.length <= 50) { for (const p of plans) if ((await getDoc(doc(db, "companies", p.slug))).exists()) existing.add(p.slug); }
      else (await getDocs(collection(db, "companies"))).docs.forEach((d) => existing.add(d.id));
      const r = await loadCompanies(plans, existing, (p) => save(p, version), { stopped: () => stop.current, onProgress: setProgress });
      say(`${n(r.created)} loaded, ${n(r.skipped)} already there.`);
      if (r.failed.length) say(`${n(r.failed.length)} failed: ${r.failed.slice(0, 10).map((f) => `${f.slug} (${f.why})`).join(", ")}${r.failed.length > 10 ? " …" : ""}`);
      const unfinished = r.total - r.created;
      if (unfinished) say(`${n(unfinished)} still to load. Press Load again to carry on.`);
      if (r.created || r.skipped) {
        say("Rebuilding the sign-up company list…");
        const p = await rebuildCompanyPicker(); say(`Sign-up list: ${n(p.companies)} companies in ${p.countries} countries.`);
        try { if ((await searchStatus()).enabled) { say("Updating search…"); const x = await rebuildIndex("companies"); say(`Search: ${n(x.indexed)} companies.`); } }
        catch (e: any) { say("Search was not updated. Use Search index above. " + (e?.message || "")); }
      }
      if (!unfinished) {
        const total = (await getCountFromServer(collection(db, "companies"))).data().count, wrong = await spotCheck(plans.filter((p) => !existing.has(p.slug)));
        say(`Checked: Tankonomics now has ${n(total)} companies. ${wrong.length ? `These differ from the file: ${wrong.join(", ")}` : "A sample read back correctly."}`);
      }
      toast(unfinished ? "The load is not finished. Press Load again to carry on." : "Load finished.", unfinished ? "error" : "success");
    } catch (e: any) { say("Stopped: " + (e?.message || e)); toast("The load stopped. Press Load again to carry on.", "error"); }
    finally { window.removeEventListener("beforeunload", warn); setBusy(false); }
  };

  const file = "mt-2 block w-full text-[14px] font-normal text-text-body file:min-h-11 file:px-4 file:mr-3 file:rounded-xl file:border file:border-solid file:border-border-main file:bg-bg-card file:text-text-heading file:font-medium", card = "rounded-xl bg-bg-main border border-border-main p-4";
  return (
    <div className="bg-bg-card p-6 rounded-2xl border border-border-main space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold text-text-heading">Load companies from TankWorldIndia</h2>
        <p className="text-[13px] text-text-body mt-1">Choose the company file on your computer. Nothing is written until you press Load.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-[13px] font-medium text-text-heading">Company file
          <input type="file" accept="application/json,.json" onChange={(e) => readFile(e.target.files?.[0])} disabled={busy} className={file} />
          {fileName && <span className="block text-accent font-normal break-words">{fileName}</span>}
        </label>
        <label className="block text-[13px] font-medium text-text-heading">Location sources file, optional
          <input type="file" accept="application/json,.json" onChange={(e) => readSources(e.target.files?.[0])} disabled={busy} className={file} />
          {sourcesName && <span className="block text-accent font-normal break-words">{sourcesName}</span>}
        </label>
      </div>

      {list && (
        <>
          <Segmented label="Which companies" value={mode} onChange={(m) => { if (!busy) setMode(m); }} className="w-fit" options={[{ key: "all", label: "All verified" }, { key: "some", label: "Chosen ones" }]} />
          {mode === "some" && (
            <label className="block text-[13px] font-medium text-text-heading">Page addresses, one per line
              <textarea value={slugText} onChange={(e) => setSlugText(e.target.value)} rows={3} disabled={busy} className="mt-1 w-full px-3 py-2 bg-bg-main border border-border-main rounded-lg text-[13px] font-mono font-normal" />
            </label>
          )}
          {mode === "some" && some.length > 0 && (
            <ul className="border border-border-main rounded-lg divide-y divide-border-main text-[13px]">
              {some.slice(0, 50).map((p) => (
                <li key={p.slug} className="p-3">
                  <span className="font-semibold text-text-heading">{p.found ? p.company.name : p.slug}</span>
                  {p.found && <span className="text-text-body"> {[p.company.hqCity, p.company.country].filter(Boolean).join(", ")}, {p.locations?.length || 0} locations{p.company.registryVerified ? "" : ", not registry-verified"}</span>}
                  {p.warnings.map((w) => <span key={w} className="block text-rust">{w}</span>)}
                </li>
              ))}
            </ul>
          )}
          {plans.length > 0 && (
            <div className="grid gap-3 md:grid-cols-3 text-[14px] text-text-body">
              <div className={card}><p className="text-2xl font-semibold text-text-heading tabular-nums">{n(plans.length)}</p>companies, with {n(facts.places)} locations</div>
              {mode === "all" && <div className={card}><p className="text-2xl font-semibold text-text-heading tabular-nums">{n(verified!.left.length)}</p>left out{facts.why.map(([w, c]) => <span key={w} className="block text-[13px]">{n(c)}: {w.toLowerCase()}</span>)}</div>}
              <div className={card}><p className="font-semibold text-text-heading">Worth fixing later</p>{facts.gaps.length ? facts.gaps.map(([c, t]) => <span key={t} className="block text-[13px]">{n(c)} {t}</span>) : "Nothing missing."}</div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={run} disabled={busy || !plans.length} className="min-h-11 px-5 inline-flex items-center gap-2 rounded-xl bg-primary text-white text-[14px] font-medium disabled:opacity-50">
              <Upload className="w-4 h-4" /> {busy ? "Loading…" : `Load ${n(plans.length)} ${plans.length === 1 ? "company" : "companies"}`}
            </button>
            {busy && <button type="button" onClick={() => { stop.current = true; }} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-xl border border-border-main text-[14px] font-medium text-text-heading"><Square className="w-4 h-4" /> Stop</button>}
            {!busy && plans.length > 0 && <button type="button" onClick={report} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-xl border border-border-main text-[14px] font-medium text-text-heading"><Download className="w-4 h-4" /> Download the check list</button>}
          </div>
        </>
      )}
      {progress && (
        <div>
          <div role="progressbar" aria-label="Loading companies" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} className="h-2.5 rounded-full bg-bg-main border border-border-main overflow-hidden">
            <div className="h-full bg-accent" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} />
          </div>
          <p className="mt-1 text-[13px] text-text-body tabular-nums">{n(progress.done)} of {n(progress.total)}{progress.failed.length ? `, ${n(progress.failed.length)} failed` : ""}</p>
        </div>
      )}
      {log.length > 0 && <div role="status" className="text-[13px] text-text-body space-y-1 max-h-60 overflow-auto">{log.map((l, i) => <p key={i} className="break-words">{l}</p>)}</div>}
    </div>
  );
}

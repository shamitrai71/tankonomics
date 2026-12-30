/**
 * Admin → Companies: the site search index.
 *
 * Shows how many records each part of the index holds and rebuilds it from
 * the database. Single saves update the index by themselves; rebuild after an
 * import, after emptying company data, or if search looks out of date.
 */
import { useEffect, useState } from "react";
import { rebuildIndex, searchStatus } from "../lib/search";
import { toast } from "../lib/dialogs";

type Row = { collection: string; type: string; count: number | null };
const LABEL: Record<string, string> = {
  companies: "Companies", jobs: "Jobs", groups: "Groups", forum_topics: "Forum topics",
  events: "Events", surveys: "Surveys", posts: "Posts", news: "News",
};

export function SearchIndexTool() {
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "off" | "on" | "error">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [log, setLog] = useState<string[]>([]);

  const refresh = async () => {
    try {
      const s = await searchStatus();
      setRows(s.indexes);
      setState(s.enabled ? "on" : "off");
    } catch (e: any) { setError(e.message); setState("error"); }
  };
  useEffect(() => { void refresh(); }, []);

  const rebuild = async (names: string[]) => {
    setLog([]);
    let failed = 0;
    for (const name of names) {
      setBusy(name);
      try {
        const r = await rebuildIndex(name);
        setLog((l) => [...l, `${LABEL[name] || name}: ${r.indexed} added${r.leftOut ? `, ${r.leftOut} left out (closed, private or unapproved)` : ""}.`]);
      } catch (e: any) {
        failed++;
        setLog((l) => [...l, `${LABEL[name] || name}: not rebuilt. ${e.message} The previous index is still in use.`]);
      }
    }
    setBusy("");
    await refresh();
    toast(failed ? `${failed} of ${names.length} not rebuilt. See the list.` : "Search index rebuilt.", failed ? "error" : "success");
  };

  return (
    <div className="bg-bg-card p-6 rounded-2xl border border-border-main space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[18px] font-semibold text-text-heading">Site search</h2>
          <p className="text-[13px] text-text-body mt-1">
            {state === "loading" ? "Checking the search index…"
              : state === "off" ? "Typesense is not set up yet, so search still reads the database. Follow docs/SEARCH_SETUP.md to switch it on."
              : state === "error" ? `Could not check the search index. ${error}`
              : "Saved changes reach search by themselves. Rebuild after an import or after emptying company data."}
          </p>
        </div>
        {state === "on" && (
          <button onClick={() => rebuild(rows.map((r) => r.collection))} disabled={!!busy}
            className="min-h-11 px-4 rounded-xl bg-primary text-white text-[14px] font-medium disabled:opacity-50">
            {busy ? `Rebuilding ${LABEL[busy] || busy}…` : "Rebuild all"}
          </button>
        )}
      </div>
      {state === "on" && (
        <div className="grid gap-2 grid-cols-2 md:grid-cols-4">
          {rows.map((r) => (
            <div key={r.collection} className="border border-border-main rounded-lg px-3 py-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-[13px] font-medium text-text-heading">{LABEL[r.collection] || r.type}</p>
                <p className="text-[12px] text-text-body">{r.count === null ? "Not built" : r.count.toLocaleString("en-IN")}</p>
              </div>
              <button onClick={() => rebuild([r.collection])} disabled={!!busy} className="min-h-11 px-2 text-[13px] font-medium text-primary hover:underline disabled:opacity-50">
                Rebuild
              </button>
            </div>
          ))}
        </div>
      )}
      {log.length > 0 && (
        <pre className="text-[12px] bg-bg-main border border-border-main rounded-lg p-3 whitespace-pre-wrap max-h-48 overflow-auto">{log.join("\n")}</pre>
      )}
    </div>
  );
}

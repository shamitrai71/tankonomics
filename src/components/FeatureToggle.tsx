/**
 * Admin: feature or unfeature an item (event, company, survey, forum topic).
 * Writes only isFeatured. Featured items show a glow border (events, surveys,
 * forum topics) or the rich background (companies) and sort first in their lists.
 */
import { useState } from "react";
import { Star } from "lucide-react";
import { updateDocument } from "../hooks/useFirestore";
import { toast } from "../lib/dialogs";

export function FeatureToggle({ collectionName, id, isFeatured, onDark = false }: {
  collectionName: string; id: string; isFeatured?: boolean; onDark?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const on = !!isFeatured;
  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBusy(true);
    try { await updateDocument(collectionName, id, { isFeatured: !on }); }
    catch (err: any) { toast(`Could not update: ${err?.message || "unknown error"}.`); }
    finally { setBusy(false); }
  };
  const idle = onDark ? "text-white/60 hover:text-white" : "text-text-soft hover:text-accent hover:bg-accent/10";
  return (
    <button onClick={toggle} disabled={busy} title={on ? "Featured. Select to remove" : "Feature"} aria-label="Featured" aria-pressed={on}
      className={`w-11 h-11 lg:w-9 lg:h-9 shrink-0 inline-flex items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${on ? (onDark ? "text-white" : "text-accent") : idle}`}>
      <Star className="w-4 h-4" strokeWidth={1.75} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

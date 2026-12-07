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
  const idle = onDark ? "text-white/60 hover:text-white" : "text-text-body/40 hover:text-accent";
  return (
    <button onClick={toggle} disabled={busy} title={on ? "Remove from featured" : "Feature"} aria-pressed={on}
      className={`p-2 rounded-xl transition-colors disabled:opacity-50 ${on ? (onDark ? "text-white" : "text-accent") : idle}`}>
      <Star className="w-4 h-4" strokeWidth={1.75} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

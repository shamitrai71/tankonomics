/** The one look for "nothing here yet", on every list. */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function EmptyState({ icon: Icon, title, text, action, bare = false }: {
  icon: LucideIcon;
  title: string;
  text?: ReactNode;
  action?: { label: string; onClick: () => void; icon?: LucideIcon };
  /** No card around it, for use inside a panel. */
  bare?: boolean;
}) {
  const ActionIcon = action?.icon;
  return (
    <div className={`text-center px-6 ${bare ? "py-12" : "py-14 bg-bg-card border border-dashed border-border-main rounded-2xl"}`}>
      <span className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-accent/10 text-accent flex items-center justify-center">
        <Icon className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h2 className="font-display text-lg text-text-heading">{title}</h2>
      {text && <p className="text-[14px] text-text-body mt-1 max-w-sm mx-auto text-pretty">{text}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="mt-5 min-h-11 inline-flex items-center gap-2 px-5 bg-primary text-white rounded-xl text-[14px] font-medium">
          {ActionIcon && <ActionIcon className="w-4 h-4" strokeWidth={1.75} />}
          {action.label}
        </button>
      )}
    </div>
  );
}

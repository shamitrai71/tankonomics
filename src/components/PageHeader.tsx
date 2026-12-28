/**
 * PageHeader — the top of every main section, kept to one row: the section
 * name in a teal pill, a + for people who may add here, and the page's own view
 * switch and search at the right. No description line (27 Dec 2026).
 *
 * The + is left out for everyone else. firestore.rules enforces the same.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Search, X, type LucideIcon } from "lucide-react";

export type AddAction = {
  /** What it does, verb first: "Create post". */
  label: string;
  onClick: () => void;
  allowed: boolean;
};

/**
 * The section name in a light teal pill. For people who may add here, the
 * round + is the pill's right end; for everyone else the pill just closes.
 */
export function TitlePill({ title, add }: { title: string; add?: AddAction }) {
  const canAdd = !!add?.allowed;
  return (
    <div className={`title-pill ${canAdd ? "has-add" : ""}`}>
      <h1 className="page-title">{title}</h1>
      {canAdd && (
        <button type="button" onClick={add!.onClick} aria-label={add!.label} className="add-btn btn-flat bg-primary text-white shrink-0">
          <Plus className="w-5 h-5 shrink-0" strokeWidth={2.25} />
          <span className="add-btn-label" aria-hidden="true"><span>{add!.label}</span></span>
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, add, children }: { title: string; add?: AddAction; children?: ReactNode }) {
  return (
    <header className="relative mb-3 md:mb-4 min-h-11 flex items-center gap-2 sm:gap-3">
      <TitlePill title={title} add={add} />
      {children && <div className="ml-auto flex items-center gap-1.5 sm:gap-3 shrink-0">{children}</div>}
    </header>
  );
}

/** A small view switch. Options with an icon show only the icon on phones. */
export function Segmented<T extends string>({ label, value, options, onChange, className = "" }: {
  label: string;
  value: T;
  options: { key: T; label: string; icon?: LucideIcon }[];
  onChange: (key: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex p-0.5 bg-bg-card border border-border-main rounded-xl ${className}`}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          aria-label={o.label}
          onClick={() => onChange(o.key)}
          className={`h-10 lg:h-8 min-w-10 px-2.5 sm:px-3.5 flex items-center justify-center rounded-[10px] text-[14px] font-medium transition-colors ${value === o.key ? "bg-primary/10 text-primary" : "text-text-body hover:text-text-heading"}`}
        >
          {o.icon && <o.icon className="w-[18px] h-[18px] sm:hidden" strokeWidth={1.75} />}
          <span className={o.icon ? "hidden sm:inline" : ""}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Search within a page: a box on computers, an icon that opens over the title row on phones. */
export function PageSearch({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) phoneInput.current?.focus(); }, [open]);
  const close = () => { onChange(""); setOpen(false); };

  return (
    <>
      <div className="hidden lg:flex items-center gap-2 h-[38px] w-60 px-3 bg-bg-card border border-border-main rounded-xl focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10">
        <Search className="w-4 h-4 text-text-body shrink-0" strokeWidth={1.75} />
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label}
          className="w-full min-w-0 bg-transparent text-[14px] text-text-heading placeholder:text-text-body outline-none focus-visible:outline-none" />
        {value && (
          <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="w-6 h-6 -mr-1 flex items-center justify-center rounded-md hover:bg-bg-main shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <IconToggle icon={Search} label={label} active={!!value} onClick={() => setOpen(true)} />
      {open && (
        <div className="lg:hidden menu-from-right absolute inset-0 z-20 flex items-center gap-2 pl-3.5 bg-bg-card border border-primary rounded-xl">
          <Search className="w-4 h-4 text-text-body shrink-0" strokeWidth={1.75} />
          <input ref={phoneInput} type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label}
            onKeyDown={(e) => { if (e.key === "Escape") close(); }}
            className="w-full min-w-0 bg-transparent text-[16px] text-text-heading placeholder:text-text-body outline-none focus-visible:outline-none" />
          <button type="button" onClick={close} aria-label="Close search" className="w-11 h-11 flex items-center justify-center shrink-0 text-text-body">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </>
  );
}

/** Phones and tablets: a square icon button in the title row, for search and filters. */
export function IconToggle({ icon: Icon, label, active, expanded, onClick }: { icon: LucideIcon; label: string; active: boolean; expanded?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-expanded={expanded}
      className={`lg:hidden w-11 h-11 flex items-center justify-center rounded-xl border shrink-0 ${active ? "bg-primary/10 border-primary/30 text-primary" : "bg-bg-card border-border-main text-text-body"}`}>
      <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
    </button>
  );
}

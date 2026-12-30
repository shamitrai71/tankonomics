/** The Admin panel's shared look: cards, headings, buttons, labels and picture pickers. */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2, Upload, X, type LucideIcon } from "lucide-react";

export const adminCard = "bg-bg-card border border-border-main rounded-2xl";
export const btnMain = "min-h-11 px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-white text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all";
export const btnQuiet = "min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-border-main bg-bg-card text-text-heading text-[14px] font-medium hover:border-text-heading disabled:opacity-50 transition-colors";
/** On phones a table's rows stack into cards; put on table, tbody, tr and td. */
export const stack = "max-md:block";

export function AdminHead({ title, text, children, small = false }: { title: ReactNode; text?: ReactNode; children?: ReactNode; small?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="min-w-0">
        <h2 className={`font-display text-text-heading ${small ? "text-[18px]" : "text-xl"}`}>{title}</h2>
        {text && <p className="text-[14px] text-text-body mt-1 max-w-2xl text-pretty">{text}</p>}
      </div>
      {children}
    </div>
  );
}

export type Tone = "good" | "wait" | "bad" | "plain";
const TONE: Record<Tone, string> = {
  good: "bg-accent/10 text-accent",
  wait: "bg-rust/10 text-rust",
  bad: "bg-rust/10 text-rust",
  plain: "bg-bg-main text-text-body border border-border-main",
};
export function Pill({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-medium whitespace-nowrap ${TONE[tone]}`}>{children}</span>;
}

/** An icon on its own. The label is read out and shown on hover. */
export function IconButton({ icon: Icon, label, danger = false, className = "", ...rest }: { icon: LucideIcon; label: string; danger?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}
      className={`w-11 h-11 lg:w-9 lg:h-9 shrink-0 inline-flex items-center justify-center rounded-lg text-text-soft transition-colors disabled:opacity-50 ${danger ? "hover:text-rust hover:bg-rust/10" : "hover:text-accent hover:bg-accent/10"} ${className}`}>
      <Icon className="w-4 h-4" strokeWidth={1.75} />
    </button>
  );
}

/** A picture with an Upload button beside it. */
export function PicturePick({ title, help, src, busy = false, onPick, onClear, dark = false, cover = false }: {
  title: string; help?: ReactNode; src?: string; busy?: boolean;
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClear?: () => void; dark?: boolean; cover?: boolean;
}) {
  return (
    <div className="flex items-start gap-4 p-4 bg-bg-main border border-border-main rounded-2xl">
      <div className={`${cover ? "w-24" : "w-16"} h-16 shrink-0 rounded-xl border border-border-main overflow-hidden flex items-center justify-center ${dark ? "bg-[#174a73]" : "bg-white"}`}>
        {busy ? <Loader2 className={`w-5 h-5 animate-spin ${dark ? "text-white" : "text-primary"}`} />
          : src ? <img src={src} alt="" className={`w-full h-full ${cover ? "object-cover" : "object-contain p-1.5"}`} />
          : <span className={`text-[12px] ${dark ? "text-white/80" : "text-slate-500"}`}>None</span>}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium text-text-heading">{title}</p>
        {help && <p className="text-[13px] text-text-body mt-0.5 text-pretty">{help}</p>}
        <div className="flex flex-wrap gap-2 mt-2">
          <label className={`${btnQuiet} cursor-pointer focus-within:ring-2 focus-within:ring-accent`}>
            <Upload className="w-4 h-4" strokeWidth={1.75} /> {src ? "Replace" : "Upload"}
            <input type="file" accept="image/*" className="sr-only" aria-label={`Upload ${title.toLowerCase()}`} onChange={onPick} />
          </label>
          {src && onClear && <button type="button" onClick={onClear} className={btnQuiet}><X className="w-4 h-4" strokeWidth={1.75} /> Remove</button>}
        </div>
      </div>
    </div>
  );
}

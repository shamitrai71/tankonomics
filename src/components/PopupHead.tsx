/**
 * The top row of every pop-up: one heading size and one close button. It also
 * makes the panel around it (.dialog-panel) a proper dialog: screen readers
 * hear its title, Escape closes it, Tab stays inside, and focus goes back to
 * where it was afterwards.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function PopupHead({ title, text, onClose, line = true }: { title: ReactNode; text?: ReactNode; onClose: () => void; line?: boolean }) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const shut = useRef(onClose);
  shut.current = onClose;

  useEffect(() => {
    const panel = row.current?.closest<HTMLElement>(".dialog-panel");
    if (!panel) return;
    const before = document.activeElement as HTMLElement | null;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", id);
    panel.tabIndex = -1;
    panel.style.outline = "none";
    if (!panel.contains(before)) panel.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // Only the pop-up on top answers.
      const open = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (open[open.length - 1] !== panel || e.defaultPrevented) return;
      if (e.key === "Escape") { shut.current(); return; }
      if (e.key !== "Tab") return;
      const all = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent);
      if (!all.length) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === all[0] || at === panel)) { e.preventDefault(); all[all.length - 1].focus(); }
      else if (!e.shiftKey && at === all[all.length - 1]) { e.preventDefault(); all[0].focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [id]);

  return (
    <div ref={row} className={`pl-6 pr-3 py-2 min-h-14 flex items-start justify-between gap-3 shrink-0 bg-bg-card ${line ? "border-b border-border-main" : ""}`}>
      <div className="min-w-0 py-2">
        <h2 id={id} className="font-display text-lg text-text-heading leading-snug">{title}</h2>
        {text && <div className="text-[14px] text-text-body">{text}</div>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-xl text-text-soft hover:text-text-heading hover:bg-bg-main transition-colors">
        <X className="w-5 h-5" strokeWidth={1.75} />
      </button>
    </div>
  );
}

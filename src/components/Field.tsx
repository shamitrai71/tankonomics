/**
 * Field — a form control whose label never disappears (UI list: "Never lose
 * the question"). An empty box shows its label at reading size; on focus, or
 * once it holds a value, the label shrinks to the top and stays there. The
 * example text (placeholder) appears only while the box is focused and empty.
 *
 *   <Field label="Job title">
 *     <input type="text" value={…} onChange={…} placeholder="e.g. Terminal manager" />
 *   </Field>
 *
 * Pass one input, select or textarea, with no styling of its own except a
 * height for a textarea. Selects, dates and times always show the small label.
 * Styles: .field in index.css.
 */
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { dateHint } from "../lib/eventDates";

export function Field({ label, optional, hint, icon: Icon, className = "", children }: {
  label: string;
  optional?: boolean;
  /** Stays under the box while typing. */
  hint?: ReactNode;
  icon?: LucideIcon;
  className?: string;
  children: ReactElement<any>;
}) {
  const hintId = useId();
  const extra: Record<string, unknown> = {};
  // The empty placeholder lets the stylesheet tell an empty box from a filled one.
  if (children.type !== "select") extra.placeholder = children.props.placeholder || " ";
  if (hint) extra["aria-describedby"] = hintId;
  return (
    <div className={`field ${Icon ? "field-with-icon" : ""} ${className}`}>
      <label className="field-box">
        {cloneElement(children, extra)}
        {Icon && <Icon className="field-icon" strokeWidth={1.75} aria-hidden="true" />}
        <span className="field-label">{label}{optional && " (optional)"}</span>
      </label>
      {hint && <p id={hintId} className="field-hint">{hint}</p>}
    </div>
  );
}

/** Plain text box. */
export function TextField({ label, value, onChange, placeholder, type = "text", icon, optional, hint, className }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  icon?: LucideIcon;
  optional?: boolean;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <Field label={label} icon={icon} optional={optional} hint={hint} className={className}>
      <input type={type} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </Field>
  );
}

/**
 * Date box. Browsers show dates in different orders, so the line underneath
 * spells out the chosen day: "Wednesday 6 January 2027".
 */
export function DateField({ label, value, onChange, optional, min, max, className }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
  min?: string;
  max?: string;
  className?: string;
}) {
  return (
    <Field label={label} optional={optional} hint={dateHint(value)} className={className}>
      <input type="date" value={value ?? ""} min={min} max={max} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

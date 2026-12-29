/**
 * The movement effects from the UI list (release 4). Each one also works with
 * the keyboard and stands still for people who ask for reduced motion.
 *
 *   Handoff         loading cards wipe away to show the real ones
 *   SkeletonCards   the loading cards
 *   ProgressButton  a button that becomes its own progress bar
 *   ProgressRing    the same idea for a round photo button
 *   HoldButton      hold to delete; a tap opens the usual confirm box
 *   LikeHeart       fills like a glass when you like something
 *   TiltSlider      value bubble that leans as you drag
 *   Switch          on/off switch whose knob stretches as it slides
 *   MorphText       a label whose shared letters slide when it changes
 *   StatusButton    Save, Saving…, Saved, with a ring that becomes a tick
 *   IconSwap        two icons that blur into each other
 *   RollingNumber   only the digits that change roll
 *
 * Styles: "Movement" in index.css.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, type LucideIcon } from "lucide-react";
import { confirmDialog } from "../lib/dialogs";
import { LEAVE } from "../lib/motion";

/* ── Loading into content ─────────────────────────────────────── */

export function Handoff({ loading, skeleton, className = "", children }: {
  loading: boolean; skeleton: ReactNode; className?: string; children: ReactNode;
}) {
  const waited = useRef(loading);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (loading) { waited.current = true; return; }
    if (!waited.current) return;
    waited.current = false;
    setLeaving(true);
    const t = setTimeout(() => setLeaving(false), 700);
    return () => { clearTimeout(t); setLeaving(false); };
  }, [loading]);

  if (loading) return <div className={className} aria-busy="true"><span className="sr-only">Loading</span>{skeleton}</div>;
  return (
    <div className="relative">
      <div className={className}>{children}</div>
      {leaving && <div className={`handoff ${className}`} aria-hidden="true">{skeleton}</div>}
    </div>
  );
}

/** `media` adds a picture block, `tile` drops the round photo. */
export function SkeletonCards({ count = 3, className = "", media, tile }: { count?: number; className?: string; media?: boolean; tile?: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`bg-bg-card border border-border-main rounded-2xl p-5 overflow-hidden ${className}`}>
          <div className="flex gap-4">
            {!tile && <div className="skel w-14 h-14 rounded-xl shrink-0" />}
            <div className="flex-1 space-y-2.5 pt-1">
              <div className="skel h-4 w-3/4" />
              <div className="skel h-3 w-1/2" />
              <div className="skel h-3 w-1/3" />
            </div>
          </div>
          {media && <div className="skel h-32 rounded-xl mt-4" />}
        </div>
      ))}
    </>
  );
}

/* ── Button to progress ───────────────────────────────────────── */

/**
 * While busy the button turns into a bar. Pass `progress` (0 to 1) when it is
 * known, such as an upload; without it the bar just shows that work is going on.
 */
export function ProgressButton({ busy, done, progress, label, busyLabel, doneLabel = "Done", icon: Icon, disabled, type = "button", onClick, className = "" }: {
  busy: boolean; done?: boolean; progress?: number | null; label: string; busyLabel: string; doneLabel?: string;
  icon?: LucideIcon; disabled?: boolean; type?: "button" | "submit"; onClick?: () => void; className?: string;
}) {
  const known = typeof progress === "number";
  const state = done ? "done" : busy ? "busy" : "idle";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || state !== "idle"}
      data-state={state}
      className={`progress-btn ${state === "busy" ? "" : state === "done" ? "bg-accent" : "bg-primary"} ${className}`}
    >
      {state === "busy" && (
        <span className="progress-track" aria-hidden="true">
          <span className={known ? "progress-fill" : "progress-fill progress-unknown"} style={known ? { transform: `scaleX(${Math.max(0.04, Math.min(1, progress!))})` } : undefined} />
        </span>
      )}
      <span className="progress-text" aria-live="polite">
        {state === "done" ? <><Check className="w-4 h-4" strokeWidth={2.25} />{doneLabel}</>
          : state === "busy" ? <span className="sr-only">{busyLabel}</span>
          : <>{Icon && <Icon className="w-4 h-4" strokeWidth={1.75} />}{label}</>}
      </span>
    </button>
  );
}

export function ProgressRing({ progress }: { progress: number }) {
  const around = 2 * Math.PI * 15;
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7 -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="4" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"
        strokeDasharray={around} strokeDashoffset={around * (1 - Math.max(0.04, Math.min(1, progress)))} style={{ transition: "stroke-dashoffset .2s linear" }} />
    </svg>
  );
}

/* ── Hold to delete ───────────────────────────────────────────── */

const HOLD_MS = 1000;

/**
 * Holding for a second confirms. Letting go early does nothing. A quick tap,
 * Enter, or a screen reader's press asks with the usual confirm box instead.
 */
export function HoldButton({ onConfirm, question, icon: Icon, label, className = "" }: {
  onConfirm: () => void; question: string; icon?: LucideIcon; label: string; className?: string;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const downAt = useRef(0);
  const skipClick = useRef(false);

  const stop = () => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    skipClick.current = Date.now() - downAt.current > 300;
    setHolding(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      className={`hold-btn ${holding ? "is-holding" : ""} ${className}`}
      style={{ "--hold": `${HOLD_MS}ms` } as CSSProperties}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        downAt.current = Date.now();
        skipClick.current = false;
        setHolding(true);
        timer.current = window.setTimeout(() => {
          timer.current = undefined;
          skipClick.current = true;
          setHolding(false);
          onConfirm();
        }, HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={async () => {
        if (skipClick.current) { skipClick.current = false; return; }
        if (await confirmDialog(question)) onConfirm();
      }}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="relative flex items-center gap-2">
        {Icon && <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />}
        {holding ? "Keep holding…" : label}
      </span>
    </button>
  );
}

/* ── Like ─────────────────────────────────────────────────────── */

const HEART = "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";

/** The liquid moves only when `on` changes while on screen, never on load. */
export function LikeHeart({ on, className = "w-5 h-5" }: { on: boolean; className?: string }) {
  const clip = useId();
  const first = useRef(on);
  const [moved, setMoved] = useState(false);
  useEffect(() => { if (on !== first.current) { first.current = on; setMoved(true); } }, [on]);
  return (
    <svg viewBox="0 0 24 24" className={`like-heart shrink-0 ${on ? "is-on" : ""} ${moved ? "has-moved" : ""} ${className}`} aria-hidden="true">
      <clipPath id={clip}><path d={HEART} /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <g className="like-level"><path className="like-wave" d="M0 2q6-4 12 0t12 0 12 0 12 0V32H0z" fill="currentColor" /></g>
      </g>
      <path d={HEART} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ── Slider with a leaning bubble ─────────────────────────────── */

export function TiltSlider({ label, value, min, max, onChange, ends }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; ends?: [string, string];
}) {
  const id = useId();
  const [tilt, setTilt] = useState(0);
  const last = useRef({ v: value, t: 0 });
  const rest = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);
  const at = (value - min) / (max - min);

  const move = (v: number) => {
    const now = performance.now();
    const speed = ((v - last.current.v) / (max - min)) / Math.max(16, Math.min(200, now - last.current.t));
    last.current = { v, t: now };
    setTilt(Math.max(-26, Math.min(26, -speed * 16000)));
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => setTilt(0), 110);
    onChange(v);
  };

  return (
    <div>
      <label htmlFor={id} className="block text-[13px] text-text-body">{label}</label>
      <div className="relative pt-11">
        <output htmlFor={id} className="tilt-bubble" style={{ left: `calc(11px + (100% - 22px) * ${at})`, transform: `translateX(-50%) rotate(${tilt}deg)` }}>{value}</output>
        <input id={id} type="range" min={min} max={max} step={1} value={value} onChange={(e) => move(Number(e.target.value))}
          className="tilt-range" style={{ "--at": `calc(11px + (100% - 22px) * ${at})` } as CSSProperties} />
      </div>
      {ends && <div className="flex justify-between text-[13px] text-text-body"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
    </div>
  );
}

/* ── Switch ───────────────────────────────────────────────────── */

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const [moved, setMoved] = useState(false);
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      onClick={() => { setMoved(true); onChange(!checked); }} className={`switch ${moved ? "has-moved" : ""}`}>
      <span className="switch-track"><span className="switch-knob" /></span>
    </button>
  );
}

/* ── Text morph ───────────────────────────────────────────────── */

/**
 * A short label that changes: letters both words share slide to their new
 * place, the rest fade. "Follow" becomes "Following".
 */
export function MorphText({ text }: { text: string }) {
  const seen: Record<string, number> = {};
  const letters = [...text].map((c) => {
    const k = c.toLowerCase();
    seen[k] = (seen[k] || 0) + 1;
    return { c, key: `${k}${seen[k]}` };
  });
  return (
    <span className="relative inline-flex">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex whitespace-pre">
        <AnimatePresence mode="popLayout" initial={false}>
          {letters.map((l) => (
            <motion.span key={l.key} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }}>{l.c}</motion.span>
          ))}
        </AnimatePresence>
      </span>
    </span>
  );
}

/* ── Ring to tick ─────────────────────────────────────────────── */

/** Turns while busy, then closes, fills and draws its own tick. */
export function RingCheck({ done, className = "w-4 h-4" }: { done: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={`ring-check shrink-0 ${done ? "is-done" : ""} ${className}`} aria-hidden="true">
      <circle className="ring-fill" cx="10" cy="10" r="9" fill="currentColor" />
      <circle className="ring-line" cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" pathLength="100" />
      <path className="ring-tick" d="M6 10.4l2.7 2.7L14.2 7.4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="100" />
    </svg>
  );
}

/** A button that says what it is doing: "Save", "Saving…", "Saved". */
export function StatusButton({ busy, done, label, busyLabel, doneLabel, icon: Icon, disabled, type = "button", onClick, className = "" }: {
  busy: boolean; done?: boolean; label: string; busyLabel: string; doneLabel: string;
  icon?: LucideIcon; disabled?: boolean; type?: "button" | "submit"; onClick?: () => void; className?: string;
}) {
  const active = busy || !!done;
  return (
    <button type={type} onClick={onClick} disabled={disabled || active} aria-busy={busy && !done}
      className={`inline-flex items-center justify-center gap-2 ${active ? "" : "disabled:opacity-50"} ${className}`}>
      {active ? <RingCheck done={!!done} /> : Icon && <Icon className="w-4 h-4" strokeWidth={2} />}
      <span aria-live="polite"><MorphText text={done ? doneLabel : busy ? busyLabel : label} /></span>
    </button>
  );
}

/* ── Icon swap ────────────────────────────────────────────────── */

/** Two icons in one place that blur into each other. */
export function IconSwap({ on, a: A, b: B, className = "w-4 h-4" }: { on: boolean; a: LucideIcon; b: LucideIcon; className?: string }) {
  return (
    <span className={`icon-swap ${on ? "is-on" : ""} ${className}`} aria-hidden="true">
      <A className="w-full h-full" strokeWidth={1.75} />
      <B className="w-full h-full" strokeWidth={1.75} />
    </span>
  );
}

/* ── Rolling number ───────────────────────────────────────────── */

/** Only the digits that change roll. */
export function RollingNumber({ value }: { value: number }) {
  const text = String(value);
  return (
    <span className="tabular">
      <span className="sr-only">{text}</span>
      <span className="roll" aria-hidden="true">
        {[...text].map((d, i) => (/\d/.test(d) ? (
          // Counted from the right, so the units stay the units at 9 to 10.
          <span key={text.length - i} className="roll-digit">
            <span style={{ transform: `translateY(-${Number(d) * 10}%)` }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{n}</span>)}
            </span>
          </span>
        ) : <span key={`s${i}`}>{d}</span>))}
      </span>
    </span>
  );
}

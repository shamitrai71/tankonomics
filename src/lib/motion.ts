/**
 * How fast things move (UI list, 29 Dec 2026): in 220 ms, out 140 ms, with a
 * quick start and a clean stop. Never the browser's default ease.
 *
 * MotionConfig in main.tsx makes ENTER the default for every motion element and
 * turns movement off for people who ask for reduced motion. Leaving is faster,
 * so each exit names it: exit={{ opacity: 0, transition: LEAVE }}.
 * Pop-up contents follow their panel by 40 ms: .dialog-panel in index.css.
 */
export const EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
export const ENTER = { duration: 0.22, ease: EASE };
export const LEAVE = { duration: 0.14, ease: EASE };

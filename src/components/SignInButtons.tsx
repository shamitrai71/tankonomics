/**
 * The "Continue with …" buttons on the sign-in page: one look, one size, the
 * logo in the same place on each.
 *
 * Only services that are set up are shown. Google always is. An admin turns
 * the others on in Admin → Branding, after switching them on in Firebase
 * (docs/SIGN_IN_SETUP.md); a button for a service that isn't set up only fails.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type SignInService = "google" | "microsoft" | "apple" | "facebook";
export const OPTIONAL_SERVICES: { id: Exclude<SignInService, "google">; name: string }[] = [
  { id: "microsoft", name: "Microsoft" },
  { id: "apple", name: "Apple" },
  { id: "facebook", name: "Facebook" },
];

const LOGO: Record<SignInService, ReactNode> = {
  google: (
    <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4" />
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.583-5.036-3.71H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853" />
      <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05" />
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
    </svg>
  ),
  microsoft: (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
      <rect width="7.5" height="7.5" fill="#F25022" /><rect x="8.5" width="7.5" height="7.5" fill="#7FBA00" />
      <rect y="8.5" width="7.5" height="7.5" fill="#00A4EF" /><rect x="8.5" y="8.5" width="7.5" height="7.5" fill="#FFB900" />
    </svg>
  ),
  apple: (
    <svg width="18" height="20" viewBox="0 0 384 512" aria-hidden="true" fill="currentColor">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  ),
  facebook: (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path d="M13.4 24v-8.2h2.9l.5-3.4h-3.4v-2.2c0-.95.46-1.86 1.94-1.86h1.5V5.44S15.5 5.2 14.2 5.2c-2.7 0-4.5 1.64-4.5 4.6v2.6H6.7v3.4h3V24z" fill="#fff" />
    </svg>
  ),
};

export function SignInButtons({ on, onPick, disabled }: { on?: Partial<Record<SignInService, boolean>>; onPick: (id: SignInService) => Promise<unknown>; disabled?: boolean }) {
  const [opening, setOpening] = useState<SignInService | null>(null);
  // Coming back with the Back button shows the page as it was left.
  useEffect(() => {
    const reset = () => setOpening(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const shown = [{ id: "google" as SignInService, name: "Google" }, ...OPTIONAL_SERVICES.filter((s) => on?.[s.id])];
  return (
    <div className="space-y-2.5">
      {shown.map(({ id, name }) => (
        <button key={id} type="button" disabled={!!opening || disabled} aria-busy={opening === id}
          onClick={async () => { setOpening(id); try { await onPick(id); } finally { setOpening(null); } }}
          className="relative w-full min-h-12 px-12 flex items-center justify-center rounded-xl border border-steel/60 bg-bg-card text-text-heading text-[15px] font-medium hover:border-text-heading hover:bg-bg-main disabled:opacity-60 transition-colors">
          <span className="absolute left-4 w-5 flex items-center justify-center">
            {opening === id ? <Loader2 className="w-5 h-5 animate-spin text-text-soft" aria-hidden="true" /> : LOGO[id]}
          </span>
          {opening === id ? `Opening ${name}…` : `Continue with ${name}`}
        </button>
      ))}
    </div>
  );
}

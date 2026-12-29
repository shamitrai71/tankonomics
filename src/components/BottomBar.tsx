/**
 * BottomBar — navigation for phones and tablets (below 1024 px). Four places
 * and a Menu sheet with the rest. It hides while a chat, the résumé builder or
 * the on-screen keyboard needs the space. --bottom-h in index.css holds its
 * height, so fixed bars and full-height pages can stay clear of it.
 */
import { LEAVE } from "../lib/motion";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, LogOut, Menu, MessageSquare, Settings, X, type LucideIcon } from "lucide-react";
import { useAuth } from "../App";
import { MAIN_SECTIONS, isSectionActive, type Section } from "../lib/sections";

const section = (path: string) => MAIN_SECTIONS.find((s) => s.path === path)!;
const TABS: Section[] = [section("/"), section("/jobs"), section("/events"), { name: "Messages", icon: MessageSquare, path: "/messages" }];

function TabFace({ active, icon: Icon, name }: { active: boolean; icon: LucideIcon; name: string }) {
  return (
    <>
      <span className="relative w-14 h-8 flex items-center justify-center">
        {active && (
          <motion.span
            layoutId="bottom-tab-pill"
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className="absolute inset-0 rounded-full bg-primary/12"
          />
        )}
        <Icon className={`relative w-[22px] h-[22px] ${active ? "text-primary" : "text-text-body"}`} strokeWidth={active ? 2.25 : 1.75} />
      </span>
      <span className={`text-[12px] leading-4 ${active ? "text-primary font-semibold" : "text-text-body font-medium"}`}>{name}</span>
    </>
  );
}

/** True while a phone keyboard is open. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const check = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName));
      setOpen(typing && vv.height * vv.scale < window.innerHeight * 0.8);
    };
    vv.addEventListener("resize", check);
    return () => vv.removeEventListener("resize", check);
  }, []);
  return open;
}

export function BottomBar() {
  const { pathname } = useLocation();
  const { user, profile, isAdmin, logout } = useAuth();
  const [sheet, setSheet] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const keyboard = useKeyboardOpen();
  const hidden = keyboard || pathname.startsWith("/messages/") || pathname === "/create-resume";

  useEffect(() => { setSheet(false); }, [pathname]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-no-bar", hidden);
    return () => document.documentElement.removeAttribute("data-no-bar");
  }, [hidden]);
  useEffect(() => {
    if (!sheet) return;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(false); };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey); menuRef.current?.focus(); };
  }, [sheet]);

  if (hidden) return null;

  const active = (path: string) => isSectionActive(path, pathname);
  const more: Section[] = [
    ...MAIN_SECTIONS.filter((s) => !TABS.includes(s) && (!s.adminOnly || isAdmin)),
    ...(isAdmin ? [{ name: "Admin panel", icon: Settings, path: "/admin" }] : []),
  ];
  const name = profile?.displayName || user?.displayName || "Your profile";
  const row = "w-full min-h-[52px] flex items-center gap-3.5 text-[16px] text-text-heading text-left";

  return (
    <div className="lg:hidden">
      <AnimatePresence>
        {sheet && (
          <>
            <motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} className="fixed inset-0 z-[75] bg-black/45" onClick={() => setSheet(false)} />
            <motion.div
              key="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%", transition: LEAVE }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="fixed inset-x-0 bottom-0 z-[76] bg-bg-card rounded-t-2xl shadow-raised max-h-[85dvh] overflow-y-auto"
            >
              <div className="max-w-lg mx-auto px-4 pt-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}>
                <div className="flex items-center gap-2 pb-2 border-b border-border-main">
                  <Link to="/profile" className="flex items-center gap-3 flex-1 min-w-0 py-1.5">
                    <img src={user?.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`} alt="" className="w-11 h-11 rounded-full border border-border-main object-cover shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-text-heading truncate">{name}</span>
                      <span className="block text-[13px]">View your profile</span>
                    </span>
                  </Link>
                  <button ref={closeRef} type="button" onClick={() => setSheet(false)} aria-label="Close menu" className="w-11 h-11 -mr-2 flex items-center justify-center text-text-body rounded-xl">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {more.map((s) => (
                  <Link key={s.path} to={s.path} aria-current={active(s.path) ? "page" : undefined} className={`${row} ${active(s.path) ? "font-semibold" : ""}`}>
                    <s.icon className="w-5 h-5 text-text-body" strokeWidth={1.75} />
                    {s.name}
                    <ChevronRight className="w-4 h-4 ml-auto text-text-body/50" />
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={async () => { setSheet(false); try { await logout(); } catch (err) { console.error("Sign out failed:", err); } }}
                  className={`${row} border-t border-border-main mt-1`}
                >
                  <LogOut className="w-5 h-5 text-text-body" strokeWidth={1.75} />
                  Sign out
                </button>
                <p className="flex gap-6 px-3 border-t border-border-main text-[14px]">
                  <Link to="/terms" className="inline-flex items-center min-h-11 text-text-body">Terms</Link>
                  <Link to="/privacy" className="inline-flex items-center min-h-11 text-text-body">Privacy Policy</Link>
                </p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav aria-label="Main" className="bottom-bar fixed inset-x-0 bottom-0 z-[60] bg-bg-card border-t border-border-main">
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {TABS.map((t) => (
            <Link
              key={t.path}
              to={t.path}
              aria-current={active(t.path) ? "page" : undefined}
              onClick={() => { if (pathname === t.path) window.scrollTo({ top: 0, behavior: "smooth" }); }}
              className="flex flex-col items-center justify-center gap-0.5"
            >
              <TabFace active={active(t.path)} icon={t.icon} name={t.name} />
            </Link>
          ))}
          <button ref={menuRef} type="button" onClick={() => setSheet(true)} aria-haspopup="dialog" aria-expanded={sheet} className="flex flex-col items-center justify-center gap-0.5">
            <TabFace active={more.some((s) => active(s.path)) || pathname.startsWith("/profile")} icon={Menu} name="Menu" />
          </button>
        </div>
      </nav>
    </div>
  );
}

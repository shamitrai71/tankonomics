/**
 * What visitors see around the sign-in form: the feature panels and the footer.
 * Panels open on hover with a mouse, and on tap, click or keyboard everywhere.
 */
import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { BarChart3, Briefcase, Building2, Calendar, ChevronDown, Heart, LayoutDashboard, MapPin, MessageSquare, Users, type LucideIcon } from "lucide-react";
import { LEGAL_DETAILS } from "../lib/legal";

/* ---------- Small drawings of each part of the app. Shapes only, no made-up names or numbers. ---------- */

const Line = ({ w, strong = false }: { w: string; strong?: boolean }) => (
  <span className={`block h-2 rounded-full ${strong ? "bg-text-heading/35" : "bg-text-body/20"}`} style={{ width: w }} />
);
const Sheet = ({ children }: { children: ReactNode }) => (
  <div aria-hidden="true" className="bg-bg-card rounded-xl shadow-raised p-4 space-y-3">{children}</div>
);
const Dot = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span className="w-9 h-9 rounded-full bg-primary/12 text-primary flex items-center justify-center shrink-0"><Icon className="w-4 h-4" strokeWidth={2} /></span>
);
const Row = ({ icon, a, b, end }: { icon: LucideIcon; a: string; b: string; end?: ReactNode }) => (
  <div className="flex items-center gap-3">
    <Dot icon={icon} />
    <span className="flex-1 min-w-0 space-y-2"><Line w={a} strong /><Line w={b} /></span>
    {end}
  </div>
);
const Chip = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 px-2.5 py-1 rounded-full bg-accent/10 text-accent text-[12px] font-medium">{children}</span>
);

const FEATURES: { name: string; icon: LucideIcon; title: string; text: string; tone: string; sample: ReactNode }[] = [
  {
    name: "Feed", icon: LayoutDashboard, tone: "bg-primary",
    title: "Industry news and updates in one place",
    text: "Read news linked to its publishers, see what members and companies are working on, and post your own updates.",
    sample: (
      <Sheet>
        <Row icon={Users} a="46%" b="28%" />
        <Line w="100%" /><Line w="82%" />
        <div className="flex gap-4 pt-1 text-text-body/60"><Heart className="w-4 h-4 text-rust fill-current" /><MessageSquare className="w-4 h-4" /></div>
      </Sheet>
    ),
  },
  {
    name: "Jobs", icon: Briefcase, tone: "bg-accent",
    title: "Jobs for tank and terminal people",
    text: "Browse openings across the sector, save the ones you like, and apply with your career record and a short note.",
    sample: (
      <Sheet>
        <Row icon={Briefcase} a="62%" b="40%" end={<Chip>Full time</Chip>} />
        <Row icon={Briefcase} a="48%" b="54%" end={<Chip>Contract</Chip>} />
        <Row icon={Briefcase} a="70%" b="34%" end={<Chip>Full time</Chip>} />
      </Sheet>
    ),
  },
  {
    name: "Events", icon: Calendar, tone: "bg-primary",
    title: "Know which events are coming up",
    text: "See trade shows and conferences on a calendar, filter them by country, and set a reminder for the ones you’ll attend.",
    sample: (
      <Sheet>
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 21 }, (_, i) => (
            <span key={i} className={`h-6 rounded-md ${[9, 10, 11].includes(i) ? "bg-accent" : i === 17 ? "bg-primary" : "bg-text-body/10"}`} />
          ))}
        </div>
        <div className="flex items-center gap-2 text-accent"><MapPin className="w-4 h-4" /><Line w="44%" strong /></div>
      </Sheet>
    ),
  },
  {
    name: "Groups", icon: Users, tone: "bg-accent",
    title: "Talk to people who do the same work",
    text: "Join groups on specialist topics, ask a question in the forums, and take part in short industry surveys.",
    sample: (
      <Sheet>
        <Row icon={MessageSquare} a="54%" b="80%" />
        <div className="flex items-center gap-2 text-text-heading/50"><BarChart3 className="w-4 h-4" /><Line w="38%" strong /></div>
        {["78%", "52%", "24%"].map((w) => (
          <span key={w} className="block h-3 rounded-full bg-text-body/10 overflow-hidden"><span className="block h-full rounded-full bg-accent/70" style={{ width: w }} /></span>
        ))}
      </Sheet>
    ),
  },
  {
    name: "Companies", icon: Building2, tone: "bg-primary",
    title: "Find companies, or claim your own page",
    text: "Search for operators, suppliers and contractors, follow them, and claim your company’s page if you represent it.",
    sample: (
      <Sheet>
        <Row icon={Building2} a="58%" b="36%" end={<Chip>Follow</Chip>} />
        <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <span key={i} className="h-12 rounded-lg bg-primary/10" />)}</div>
        <Line w="66%" />
      </Sheet>
    ),
  },
];

export function FeaturePanels({ siteName }: { siteName: string }) {
  const [open, setOpen] = useState(0);
  const id = useId();
  return (
    <section id="inside" aria-labelledby={`${id}-h`} className="bg-bg-main border-t border-border-main scroll-mt-4">
      <div className="page-frame py-14 lg:py-20">
        <h2 id={`${id}-h`} className="text-2xl lg:text-3xl font-semibold text-text-heading">What’s inside {siteName}</h2>
        <p className="mt-2 text-base text-text-body">Five parts, all open to approved members.</p>

        {/* Computers: side by side; the open one is wide. */}
        <div className="hidden lg:flex gap-3 mt-8 h-[400px]">
          {FEATURES.map((f, i) => {
            const on = open === i;
            return (
              <button
                key={f.name}
                type="button"
                aria-expanded={on}
                aria-label={on ? undefined : `${f.name}: ${f.title}`}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(i); }}
                onFocus={() => setOpen(i)}
                onClick={() => setOpen(i)}
                style={{ flexGrow: on ? 5 : 1 }}
                className={`front-panel relative basis-0 min-w-0 overflow-hidden rounded-2xl text-left text-white ${f.tone}`}
              >
                <span className={`front-panel-label absolute inset-x-0 bottom-0 px-2.5 py-5 xl:px-5 flex flex-col gap-3 ${on ? "opacity-0" : "opacity-100"}`}>
                  <f.icon className="w-6 h-6" strokeWidth={1.75} />
                  <span className="text-[14px] xl:text-[16px] font-medium">{f.name}</span>
                </span>
                <span
                  aria-hidden={!on}
                  className={`front-panel-body absolute inset-y-0 left-0 w-[506px] xl:w-[630px] p-6 xl:p-8 grid grid-cols-[1fr_210px] xl:grid-cols-[1fr_260px] gap-6 xl:gap-8 items-center ${on ? "opacity-100" : "opacity-0"}`}
                >
                  <span>
                    <f.icon className="w-7 h-7 mb-4" strokeWidth={1.75} />
                    <span className="block text-2xl font-semibold leading-tight">{f.title}</span>
                    <span className="block mt-3 text-[15px] leading-relaxed text-white/85">{f.text}</span>
                  </span>
                  <span className="block">{f.sample}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Phones and tablets: a list that opens one at a time. */}
        <div className="lg:hidden mt-6 space-y-2.5">
          {FEATURES.map((f, i) => {
            const on = open === i;
            return (
              <div key={f.name} className={`rounded-2xl text-white overflow-hidden ${f.tone}`}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={on}
                    aria-controls={`${id}-${i}`}
                    onClick={() => setOpen(on ? -1 : i)}
                    className="w-full min-h-14 px-4 flex items-center gap-3 text-left text-[16px] font-medium text-white"
                  >
                    <f.icon className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                    {f.name}
                    <ChevronDown className={`w-5 h-5 ml-auto transition-transform duration-200 ${on ? "rotate-180" : ""}`} strokeWidth={1.75} />
                  </button>
                </h3>
                <div id={`${id}-${i}`} className="front-fold" data-open={on} inert={!on}>
                  <div className="overflow-hidden min-h-0">
                    <div className="px-4 pb-5 pt-1 sm:grid sm:grid-cols-2 sm:gap-6 sm:items-center">
                      <div>
                        <p className="text-[18px] font-semibold leading-snug">{f.title}</p>
                        <p className="mt-2 mb-4 text-[15px] leading-relaxed text-white/85">{f.text}</p>
                      </div>
                      {f.sample}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** The footer for pages that are open to everyone. */
export function SiteFooter({ siteName, siteTagline }: { siteName: string; siteTagline?: string }) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const y = useTransform(scrollYProgress, [0, 1], still ? ["0%", "0%"] : ["-14%", "0%"]);
  const link = "inline-flex items-center min-h-11 lg:min-h-9 text-[15px] text-white/90 hover:text-white hover:underline underline-offset-4";
  return (
    <footer ref={ref} className="relative overflow-hidden bg-primary text-white">
      <motion.img src="/tank-farm-front.webp" alt="" loading="lazy" style={{ y }} className="absolute inset-0 w-full h-full object-cover scale-110" />
      <div className="absolute inset-0 bg-primary/65" />
      <div className="page-frame relative py-10 lg:pt-28 lg:pb-10">
        <div className="rounded-2xl bg-primary/70 backdrop-blur-md border border-white/20 p-6 lg:p-8">
          <div className="grid gap-6 sm:grid-cols-[1.6fr_1fr_1fr] lg:gap-10">
            <div>
              <p className="text-xl font-semibold">{siteName}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-white/85 max-w-sm">{siteTagline || "The network for tank and terminal professionals"}</p>
            </div>
            <nav aria-label="Legal" className="flex flex-col items-start">
              <Link to="/terms" className={link}>Terms</Link>
              <Link to="/privacy" className={link}>Privacy Policy</Link>
              <Link to="/privacy#grievance" className={link}>Complaints</Link>
            </nav>
            <nav aria-label="Related sites" className="flex flex-col items-start">
              <a href="https://tankworldindia.com" className={link}>TankWorldIndia</a>
              <a href="https://tankbazaar.com" className={link}>TankBazaar</a>
            </nav>
          </div>
          <p className="mt-6 pt-5 border-t border-white/20 text-[13px] text-white/80">
            © {new Date().getFullYear()} {LEGAL_DETAILS.operator || siteName}
          </p>
        </div>
      </div>
    </footer>
  );
}

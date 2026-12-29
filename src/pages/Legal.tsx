/** /terms and /privacy: open to everyone, signed in or not. The text is in lib/legal.ts. */
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { SiteFooter } from "../components/FrontPage";
import { LEGAL_DETAILS, LEGAL_READY, PRIVACY, TERMS } from "../lib/legal";

export function isLegalPath(pathname: string) {
  return /^\/(terms|privacy)\/?$/.test(pathname);
}

export default function Legal({ siteName, siteTagline }: { siteName: string; siteTagline?: string }) {
  const { pathname, hash } = useLocation();
  const page = pathname.startsWith("/terms") ? TERMS : PRIVACY;
  const other = page === TERMS ? PRIVACY : TERMS;

  useEffect(() => {
    const before = document.title;
    document.title = `${page.title} · ${siteName}`;
    return () => { document.title = before; };
  }, [page, siteName]);

  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [page, hash]);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-bg-card border-b border-border-main">
        <div className="page-frame h-16 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2 min-h-11 font-semibold text-text-heading">
            <ArrowLeft className="w-5 h-5 text-text-body" strokeWidth={1.75} /> {siteName}
          </Link>
          <Link to={other.path} className="inline-flex items-center min-h-11 text-[15px] text-primary font-medium">{other.title}</Link>
        </div>
      </header>

      <main className="page-frame flex-1 py-10 lg:py-14">
        <div className="lg:grid lg:grid-cols-[240px_minmax(0,720px)] lg:gap-14">
          <nav aria-label="On this page" className="hidden lg:block">
            <ul className="sticky top-8 space-y-0.5 border-l border-border-main">
              {page.sections.map((s) => (
                <li key={s.id}><a href={`#${s.id}`} className="block pl-4 py-1.5 text-[14px] text-text-body hover:text-text-heading">{s.title}</a></li>
              ))}
            </ul>
          </nav>

          <article>
            <h1 className="text-3xl font-semibold text-text-heading">{page.title}</h1>
            <p className="mt-2 text-[17px] text-text-body leading-relaxed">{page.summary}</p>
            {LEGAL_READY ? (
              <p className="mt-3 text-[14px] text-text-body">In force from {LEGAL_DETAILS.effectiveDate}</p>
            ) : (
              <p role="note" className="mt-5 px-4 py-3 rounded-xl border border-border-main bg-bg-card text-[15px] text-text-heading">
                This is a draft and isn’t in force yet. We’ll publish the final version before {siteName} opens.
              </p>
            )}
            {page.sections.map((s) => (
              <section key={s.id} id={s.id} className="mt-10 scroll-mt-6">
                <h2 className="text-xl font-semibold text-text-heading">{s.title}</h2>
                {s.body.map((part, i) =>
                  typeof part === "string" ? (
                    <p key={i} className="mt-3 text-[16px] leading-[1.65] text-text-body">{part}</p>
                  ) : (
                    <ul key={i} className="mt-3 space-y-2 list-disc pl-5 marker:text-accent">
                      {part.map((line) => <li key={line} className="text-[16px] leading-[1.6] text-text-body">{line}</li>)}
                    </ul>
                  ))}
              </section>
            ))}
          </article>
        </div>
      </main>
      <SiteFooter siteName={siteName} siteTagline={siteTagline} />
    </div>
  );
}

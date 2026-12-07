/**
 * CompanyProfile — a company page.
 *
 * Status wording is limited to what the system supports: "Unclaimed page",
 * "Claim under review" (shown only to the claimant) and "Managed by the
 * company". There is no "Verified" label until a separate verification step
 * exists.
 *
 * What's preserved verbatim:
 *   - Every data hook (companies, categories, employees, posts, products,
 *     follows, likes)
 *   - The claim flow (ClaimModal) including email-domain validation
 *   - Follow / Like / Recommend product / Verify employee handlers
 *   - The tabs (about / products / feed / team) and the owner-only
 *     company-news composer + employee verification controls
 */

import { useState } from "react";
import { SafeImage } from "../components/SafeImage";
import { companyInitials, companyStatus, STATUS_LABEL } from "../lib/companyDisplay";
import { companyHqLine, companyDescription, companyLinkedin, companyTypeLabels, companyOtherNames, locationTypeLabel, normaliseLocationType, mapsUrl, RELATIONSHIP_LABEL, LOCATION_ROLE_LABEL } from "../lib/companyFields";
import { useParams, Link } from "react-router-dom";
import { useCollection, createDocument, updateDocument } from "../hooks/useFirestore";
import { useAuth } from "../App";
import {
  Building2,
  Globe,
  ShieldCheck,
  AlertCircle,
  ArrowLeft,
  Share2,
  ExternalLink,
  MapPin,
  MessageSquare,
  Check,
  X,
  Clock,
  Linkedin,
  ThumbsUp,
  Users,
  Heart,
  Plus,
  Loader2,
  Send,
  ChevronRight,
  Search,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { serverTimestamp, where, orderBy } from "firebase/firestore";
import { db } from "../firebase";
import { formatDistanceToNow } from "date-fns";
import { toast, confirmDialog } from "../lib/dialogs";

// Company-level "all sites on TankBazaar" CTA. TankBazaar currently only
// supports #terminal-<id> deep links, not ?operator= filtering — so this
// derived roll-up link is gated OFF until TankBazaar reads the operator param.
// Per-location "View on TankBazaar" links (real #terminal URLs) are unaffected.
const TANKBAZAAR_OPERATOR_FILTER = false;

/* ============================================================
   ClaimModal — claim ownership of an unclaimed business
   ============================================================ */
function ClaimModal({ company, onClose }: { company: any; onClose: () => void }) {
  const { user } = useAuth();
  const [justification, setJustification] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!justification.trim() || isSubmitting) return;

    // Email domain check (27 Nov 2026): many companies, smaller Indian firms
    // above all, use Gmail or similar, so a mismatch no longer blocks the
    // claim. It is recorded on the claim and shown to the admin, who checks
    // the claimant some other way before approving.
    let emailDomainMatches: boolean | null = null;
    if (company.website) {
      try {
        const url = new URL(company.website.startsWith("http") ? company.website : `https://${company.website}`);
        const companyDomain = url.hostname.replace("www.", "");
        const userDomain = user?.email?.split("@")[1];

        emailDomainMatches = !!userDomain && (
          userDomain.toLowerCase().includes(companyDomain.toLowerCase()) ||
          companyDomain.toLowerCase().includes(userDomain.toLowerCase())
        );
      } catch (err) {
        console.warn("Could not parse company website for domain validation", err);
      }
    }

    setError("");
    setIsSubmitting(true);
    try {
      await createDocument("company_claims", {
        companyId: company.id,
        userUid: user?.uid,
        userName: user?.displayName,
        userEmail: user?.email,
        justification,
        emailDomainMatches,
        status: "pending",
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      setTimeout(onClose, 2000);
    } catch (err) {
      console.error(err);
      setError("The claim could not be submitted. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-ink/70 backdrop-blur-sm" />
      <motion.div initial={{ scale: 0.96, opacity: 0, y: 12 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0, y: 12 }} className="bg-bg-card border border-border-main rounded-2xl p-7 w-full max-w-lg relative z-10 shadow-2xl">
        <div className="flex justify-between items-start mb-6">
          <div className="w-12 h-12 bg-bg-main border border-border-main rounded-xl flex items-center justify-center text-text-heading">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <button onClick={onClose} className="p-2 hover:bg-bg-main rounded-lg transition-colors text-text-body/60">
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="text-center py-6">
            <div className="w-14 h-14 bg-accent/10 text-accent rounded-full flex items-center justify-center mx-auto mb-4 border border-accent/20">
              <Check className="w-6 h-6" strokeWidth={2} />
            </div>
            <p className="eyebrow text-accent mb-2">Claim under review</p>
            <h3 className="font-display text-2xl text-text-heading mb-2">Claim submitted</h3>
            <p className="text-text-body text-[14px]">An administrator will review it. You will get management access only after it is approved.</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-2xl text-text-heading mb-2 leading-tight">Claim {company.name}</h2>
              <p className="text-text-body text-[14px]">
                Claim this page if you represent the company and want to manage it.
              </p>
            </div>

            <ol className="p-4 bg-bg-main rounded-xl border border-border-main text-[13px] text-text-body leading-relaxed space-y-1.5 list-decimal list-inside">
              <li>You submit proof that you represent the company, such as your work email or a profile link.</li>
              <li>An administrator reviews the claim.</li>
              <li>Management access is given only after it is approved.</li>
            </ol>
            <p className="text-[12px] text-text-body/70 -mt-2">Your account email must match the company's website domain.</p>

            <label className="block">
              <span className="eyebrow text-text-body mb-2 block">Your role and proof of affiliation</span>
              <textarea
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Briefly explain your role and why you're authorised to manage this page…"
                className="w-full bg-bg-main border border-border-main rounded-xl p-4 text-[14px] focus:bg-bg-card focus:border-text-heading outline-none h-36 resize-none transition-all text-text-heading placeholder:text-text-body/40"
              />
            </label>
            {error && <p role="alert" className="text-[13px] text-rust">{error}</p>}

            <button
              onClick={handleSubmit}
              disabled={!justification.trim() || isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 bg-text-heading text-bg-card py-3.5 rounded-xl text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all"
            >
              {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Submitting…</> : <>Submit claim <Send className="w-4 h-4" strokeWidth={1.75} /></>}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

/* ============================================================
   CompanyProfile — page
   ============================================================ */
export default function CompanyProfile() {
  const { id } = useParams();
  const { user, isAdmin } = useAuth();
  // The directory is admin-only; members reach company pages through search.
  const backTo = isAdmin ? "/directory" : "/";
  const backLabel = isAdmin ? "Directory" : "Feed";
  const [isClaiming, setIsClaiming] = useState(false);
  const [activeTab, setActiveTab] = useState<"about" | "products" | "locations" | "feed" | "team">("about");
  const [locationSearch, setLocationSearch] = useState("");
  const [newsContent, setNewsContent] = useState("");
  const [isPosting, setIsPosting] = useState(false);

  const { data: companies, loading } = useCollection<any>("companies", [where("__name__", "==", id)]);
  // Locations now live in their own subcollection (companies/{id}/locations),
  // not an array field on the company doc — see docs/LOCATION_CLAIMING_DRAFT.md.
  const { data: locations } = useCollection<any>(id ? `companies/${id}/locations` : "companies", [], !!id);
  const { data: categories } = useCollection<any>("company_categories");
  const { data: employees } = useCollection<any>("users", [where("companyId", "==", id)]);
  const { data: companyPosts } = useCollection<any>("posts", [where("companyId", "==", id), orderBy("createdAt", "desc")]);
  const { data: productRecommendations } = useCollection<any>("product_recommendations", [where("companyId", "==", id)]);
  const { data: follows } = useCollection<any>("follows", [where("targetId", "==", id), where("targetType", "==", "company")]);
  const { data: companyJobs } = useCollection<any>("jobs", [where("companyId", "==", id)]);
  const { data: companyJobMatches } = useCollection<any>("job_matches", [where("companyOwnerUid", "==", user?.uid || "__none__")]);
  const { data: likes } = useCollection<any>("likes", [where("targetId", "==", id), where("targetType", "==", "company")]);

  // The claimant's own claim for this company (the rules let a member read only their own).
  const { data: myClaims } = useCollection<any>(
    "company_claims",
    [where("companyId", "==", id), where("userUid", "==", user?.uid || "__none__")],
    !!user && !!id
  );
  const hasPendingClaim = myClaims.some((c: any) => c.status === "pending");

  const isFollowing = follows.some((f: any) => f.followerId === user?.uid);
  const isLiked = likes.some((l: any) => l.likerId === user?.uid);

  const [selectedProductForEndorsers, setSelectedProductForEndorsers] = useState<string | null>(null);
  const [engagementLoading, setEngagementLoading] = useState(false);

  const company = companies[0];
  // Parent company (T3 §13): shown as "Subsidiary of …" when it has a page here.
  const parentSlug: string = company?.parentSlug || "";
  const { data: parentCompanies } = useCollection<any>("companies", [where("__name__", "==", parentSlug || "__none__")], !!parentSlug);
  const parentCompany = parentCompanies[0];
  const isOwner = !!user && !!company?.ownerUid && user.uid === company.ownerUid;
  const status = companyStatus(company, hasPendingClaim);

  const handleFollow = async () => {
    if (!user || !id || engagementLoading) return;
    setEngagementLoading(true);
    try {
      if (isFollowing) {
        const follow = follows.find((f: any) => f.followerId === user.uid);
        if (follow) {
          const { deleteDoc: firestoreDelete, doc: firestoreDoc } = await import("firebase/firestore");
          await firestoreDelete(firestoreDoc(db, "follows", follow.id));
        }
      } else {
        await createDocument("follows", {
          followerId: user.uid,
          targetId: id,
          targetType: "company",
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setEngagementLoading(false);
    }
  };

  const handleLike = async () => {
    if (!user || !id || engagementLoading) return;
    setEngagementLoading(true);
    try {
      if (isLiked) {
        const like = likes.find((l: any) => l.likerId === user.uid);
        if (like) {
          const { deleteDoc: firestoreDelete, doc: firestoreDoc } = await import("firebase/firestore");
          await firestoreDelete(firestoreDoc(db, "likes", like.id));
        }
      } else {
        await createDocument("likes", {
          likerId: user.uid,
          targetId: id,
          targetType: "company",
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setEngagementLoading(false);
    }
  };

  const handleRecommendProduct = async (productName: string) => {
    if (!user || !id) return;
    const alreadyRecommended = productRecommendations.some((r: any) => r.productName === productName && r.userUid === user.uid);
    if (alreadyRecommended) return;
    try {
      await createDocument("product_recommendations", {
        companyId: id,
        productName,
        userUid: user.uid,
        userName: user.displayName || "Anonymous Member",
        userPhoto: user.photoURL,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error("Error recommending product:", err);
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: company.name,
          text: company.description,
          url: window.location.href,
        })
        .catch(console.error);
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast("Link copied to clipboard!");
    }
  };

  /* ---------------- Early-exit states ---------------- */
  if (loading)
    return (
      <div className="min-h-screen bg-bg-main flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-text-heading border-t-transparent rounded-full animate-spin" />
      </div>
    );

  if (!company)
    return (
      <div className="min-h-screen bg-bg-main flex items-center justify-center p-6 text-center">
        <div>
          <Building2 className="w-12 h-12 text-text-body/30 mx-auto mb-4" strokeWidth={1.5} />
          <p className="eyebrow tabular text-text-body/55 mb-2">Not found</p>
          <h2 className="font-display text-3xl text-text-heading mb-2">Business not found</h2>
          <p className="text-text-body mb-6 text-[14px]">This profile doesn't exist or has been removed.</p>
          <Link to={backTo} className="inline-flex items-center gap-2 bg-text-heading text-bg-card px-5 py-3 rounded-xl text-[14px] font-medium">
            <ArrowLeft className="w-4 h-4" />
            Back to {backLabel.toLowerCase()}
          </Link>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-bg-main pb-20">
      {/* ============================================================
         HERO — full-bleed image with deep-petrol gradient overlay,
                 blueprint grid texture, identity card overlapping.
         ============================================================ */}
      <div className={`relative w-full overflow-hidden ${company.heroImage ? "h-[360px] md:h-[440px]" : "h-[200px] md:h-[240px]"}`}>
        {company.heroImage ? (
          <img src={company.heroImage} className="w-full h-full object-cover" alt="" />
        ) : (
          <div className="w-full h-full bg-primary" />
        )}
        {/* Fixed near-black scrim, not the theme's `primary` color — `primary`
            flips to a warm orange (#f0a868) in dark mode, which washed this
            gradient into a hazy orange fog instead of a clean vignette. A
            photo-legibility scrim should read the same in both themes. */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent" />

        {/* Back to directory pill */}
        <div className="absolute top-6 left-4 md:left-8 z-10">
          <Link
            to={backTo}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-bg-card/10 backdrop-blur-md border border-white/20 rounded-xl eyebrow tabular text-white hover:bg-bg-card/20 transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            {backLabel}
          </Link>
        </div>

        {/* Sector chip in the hero header strip */}
        <div className="absolute top-6 right-4 md:right-8 flex flex-wrap gap-2 justify-end z-10">
          {categories.find((c: any) => c.id === company.categoryId) && (
            <span className="px-3 py-1.5 bg-bg-card/10 backdrop-blur-md border border-white/20 rounded-xl eyebrow tabular text-white">
              {categories.find((c: any) => c.id === company.categoryId)?.name}
            </span>
          )}
        </div>
      </div>

      {/* Identity card — overlaps the hero */}
      <div className="page-frame -mt-20 md:-mt-24 relative z-10">
        <div className={`bg-bg-card border border-border-main rounded-2xl p-5 md:p-7 shadow-xl ${status === "managed" ? "glow-ring" : ""}`}>
          <div className="flex flex-col md:flex-row md:items-end gap-5 md:gap-7">
            {/* Logo */}
            <div className="relative shrink-0 -mt-14 md:-mt-12">
              <div className="w-24 h-24 md:w-28 md:h-28 bg-bg-main rounded-2xl border border-border-main p-3 flex items-center justify-center overflow-hidden shadow-lg">
                <SafeImage
                  src={company.logo}
                  alt=""
                  className="max-w-full max-h-full object-contain"
                  fallback={<span className="text-2xl font-semibold text-text-body">{companyInitials(company.name)}</span>}
                />
              </div>
            </div>

            {/* Name + address */}
            <div className="flex-1 min-w-0">
              <span className={`inline-flex items-center px-2.5 py-0.5 mb-2 rounded-full text-[12px] font-medium ${
                status === "managed" ? "bg-accent/10 text-accent" : status === "under-review" ? "bg-primary/10 text-primary" : "bg-rust/10 text-rust"
              }`}>
                {STATUS_LABEL[status]}
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="font-display text-[clamp(1.5rem,3.5vw,2.25rem)] text-text-heading leading-tight">{company.name}</h1>
                {company.plan === "premium" && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-blueprint/10 border border-blueprint/30 text-blueprint text-[12px] font-medium">
                    Premium
                  </span>
                )}
              </div>
              {companyHqLine(company) && (
                <p className="text-[13px] text-text-body mt-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  {companyHqLine(company)}
                </p>
              )}
              {status === "unclaimed" && (
                <p className="text-[13px] text-text-body mt-2 max-w-xl">
                  This page was compiled from public sources. The company has not reviewed it.
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {status === "unclaimed" && (
                <button
                  onClick={() => setIsClaiming(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-accent text-white rounded-xl text-[13px] font-medium hover:brightness-110 transition-all"
                >
                  Claim this company
                </button>
              )}
              <button
                onClick={handleFollow}
                disabled={engagementLoading || !user}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                  isFollowing
                    ? "bg-bg-main border border-border-main text-text-heading"
                    : "bg-text-heading text-bg-card hover:brightness-110"
                }`}
              >
                {isFollowing ? <Check className="w-4 h-4" strokeWidth={1.75} /> : <Plus className="w-4 h-4" strokeWidth={1.75} />}
                {isFollowing ? "Following" : "Follow"}
              </button>
              <button
                onClick={handleLike}
                disabled={engagementLoading || !user}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                  isLiked ? "bg-rust/10 border border-rust/30 text-rust" : "bg-bg-card border border-border-main text-text-body hover:border-text-heading"
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? "fill-current" : ""}`} strokeWidth={1.75} />
                {likes.length > 0 && <span>{likes.length}</span>}
              </button>
              {company.website && (
                <a
                  href={company.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-bg-card border border-border-main text-text-heading rounded-xl text-[13px] font-medium hover:border-text-heading transition-all"
                  title="Website"
                >
                  <Globe className="w-4 h-4" strokeWidth={1.75} />
                  Website
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              )}
              {company.externalDirectoryUrl && (
                <a
                  href={company.externalDirectoryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-accent/10 border border-accent/30 text-accent rounded-xl text-[13px] font-medium hover:border-accent transition-all"
                  title={`Profile on ${company.externalDirectoryName || "partner directory"}`}
                >
                  <Building2 className="w-4 h-4" strokeWidth={1.75} />
                  {company.externalDirectoryName || "Partner directory"}
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              )}
              {companyLinkedin(company) && (
                <a
                  href={companyLinkedin(company)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-bg-card border border-border-main text-[#0a66c2] rounded-xl text-[13px] font-medium hover:border-[#0a66c2] transition-all"
                  title="LinkedIn page"
                >
                  <Linkedin className="w-4 h-4" strokeWidth={1.75} />
                  LinkedIn
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              )}
              <button
                onClick={handleShare}
                className="p-2.5 bg-bg-card border border-border-main text-text-body rounded-xl hover:border-text-heading transition-all"
                title="Share"
              >
                <Share2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================
         CONTENT BODY
         ============================================================ */}
      <div className="page-frame mt-10">
        {isOwner && (
          <div className="mb-8">
            {company.plan === "premium" ? (
              <div className="bg-bg-card border border-blueprint/30 rounded-2xl p-6">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <p className="eyebrow tabular text-blueprint mb-1">Premium · talent dashboard</p>
                    <h3 className="font-display text-2xl text-text-heading leading-tight">Applications & matches</h3>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-3xl text-text-heading leading-none">{companyJobMatches.filter((m: any) => companyJobs.some((j: any) => j.id === m.jobId)).length}</p>
                    <p className="eyebrow tabular text-text-body/55 mt-1">total candidates</p>
                  </div>
                </div>

                {companyJobs.length === 0 ? (
                  <p className="text-[13px] text-text-body/60 py-4 text-center">No jobs posted yet. Post a job to start receiving applications and matches.</p>
                ) : (
                  <div className="space-y-4">
                    {companyJobs.map((job: any) => {
                      const jm = companyJobMatches.filter((m: any) => m.jobId === job.id);
                      const applied = jm.filter((m: any) => m.status === "applied");
                      return (
                        <div key={job.id} className="border border-border-main rounded-xl p-4">
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <p className="text-[14px] font-bold text-text-heading">{job.title}</p>
                            <div className="flex items-center gap-2 shrink-0">
                              {applied.length > 0 && (
                                <span className="eyebrow tabular text-[9px] px-2 py-0.5 rounded-full bg-blueprint/10 text-blueprint">{applied.length} applied</span>
                              )}
                              <span className="eyebrow tabular text-[9px] px-2 py-0.5 rounded-full bg-bg-main text-text-body/60">{jm.length} total</span>
                            </div>
                          </div>
                          {jm.length === 0 ? (
                            <p className="text-[11px] text-text-body/45 italic">No candidates yet.</p>
                          ) : (
                            <div className="space-y-1.5 mt-2">
                              {jm
                                .sort((a: any, b: any) => (b.score || 0) - (a.score || 0))
                                .slice(0, 5)
                                .map((m: any) => (
                                <div key={m.id} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg bg-bg-main">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <p className="text-[12px] text-text-heading truncate">{m.userName}</p>
                                    {m.status === "applied" && <span className="eyebrow tabular text-[8px] text-blueprint shrink-0">Applied</span>}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {m.score != null && (
                                      <span className={`eyebrow tabular text-[9px] px-1.5 py-0.5 rounded-full ${
                                        m.score >= 70 ? "bg-emerald-100 text-emerald-700" : m.score >= 40 ? "bg-accent/10 text-accent" : "bg-bg-card text-text-body/55"
                                      }`}>{m.score}/100</span>
                                    )}
                                    <span className="eyebrow tabular text-[9px] text-text-body/50">{m.status}</span>
                                  </div>
                                </div>
                              ))}
                              {jm.length > 5 && <p className="text-[10px] text-text-body/40 text-center pt-1">+{jm.length - 5} more</p>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-bg-card border border-border-main rounded-2xl p-6 text-center">
                <p className="eyebrow tabular text-accent mb-2">Talent dashboard</p>
                <h3 className="font-display text-xl text-text-heading mb-1">Unlock the talent dashboard</h3>
                <p className="text-[13px] text-text-body/70 max-w-md mx-auto leading-relaxed">
                  Premium companies see every application and ranked match for their jobs in one place, with candidate match scores. Contact the platform team to enable premium.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-10">
          {/* Main column */}
          <div>
            {/* Tab bar */}
            <div className="flex gap-7 border-b border-border-main mb-8 overflow-x-auto">
              {([
                { key: "about", label: "About" },
                ...(company.products?.length > 0 ? [{ key: "products", label: `Products · ${company.products.length}` }] : []),
                ...(locations.length > 0 ? [{ key: "locations", label: `Locations · ${locations.length}` }] : []),
                { key: "feed", label: "Feed" },
                { key: "team", label: `Team · ${employees.length}` },
              ] as { key: typeof activeTab; label: string }[]).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`pb-4 eyebrow tabular relative whitespace-nowrap transition-colors ${
                    activeTab === tab.key ? "text-text-heading" : "text-text-body/55 hover:text-text-body"
                  }`}
                >
                  {tab.label}
                  {activeTab === tab.key && <motion.div layoutId="ctab" className="absolute bottom-0 left-0 w-full h-0.5 bg-accent" />}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
              {/* About */}
              {activeTab === "about" && (
                <motion.div key="about" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-8">
                  <section>
                    <p className="eyebrow tabular text-text-body/55 mb-3">Organisational summary</p>
                    <h2 className="font-display text-3xl text-text-heading mb-5 leading-tight">About {company.name}</h2>
                    <p className="text-text-body leading-relaxed whitespace-pre-wrap text-[15px]">
                      {companyDescription(company) || "No description has been added for this company yet."}
                    </p>
                  </section>

                  {(() => {
                    // Names, brands and company types (T3 §13). Each line shows only when there is data.
                    const otherNames = companyOtherNames(company);
                    const brands: string[] = Array.isArray(company.brands) ? company.brands.filter(Boolean) : [];
                    const types = companyTypeLabels(company);
                    if (!otherNames.length && !brands.length && !types.length) return null;
                    const Row = ({ label, items, chips }: { label: string; items: string[]; chips?: boolean }) =>
                      items.length ? (
                        <div className="py-3 first:pt-0 last:pb-0">
                          <p className="eyebrow tabular text-text-body/55 mb-2">{label}</p>
                          {chips ? (
                            <div className="flex flex-wrap gap-1.5">
                              {items.map((t) => (
                                <span key={t} className="px-2.5 py-1 bg-primary/10 text-primary rounded-lg text-[13px] font-medium">{t}</span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[14px] text-text-heading">{items.join(" · ")}</p>
                          )}
                        </div>
                      ) : null;
                    return (
                      <section className="p-5 bg-bg-card border border-border-main rounded-xl divide-y divide-border-main">
                        <Row label="Company type" items={types} chips />
                        <Row label="Also known as" items={otherNames} />
                        <Row label="Brands" items={brands} />
                      </section>
                    );
                  })()}

                  {(() => {
                    // Every applicable top-level SECTOR (e.g. "Tank Systems &
                    // Equipment", "Fire, Safety & Environment") as wrapping
                    // chips — not one truncated line. This used to live as a
                    // single-line stat box in the grid below, sized for short
                    // values like "0 linked" or "Unclaimed"; a company tagged
                    // across two sectors (e.g. Agasti Tank Works: Tank Systems
                    // + Fire, Safety & Environment) simply doesn't fit a
                    // one-line truncated box — the second name, and even the
                    // "+1" count, got clipped off entirely, silently. Most
                    // companies here are tagged only at leaf level (TWI never
                    // assigns a section-level tag directly), so this walks
                    // each tag up its parentId chain to find its level-1
                    // ancestor, then dedupes by name.
                    const ids: string[] = company.categoryIds?.length ? company.categoryIds : [company.categoryId].filter(Boolean);
                    const sectorNames = new Set<string>();
                    for (const id of ids) {
                      let node = categories.find((c: any) => c.id === id);
                      let guard = 0;
                      while (node && node.level !== 1 && node.parentId && guard < 5) {
                        node = categories.find((c: any) => c.id === node.parentId);
                        guard++;
                      }
                      if (node?.level === 1) sectorNames.add(node.name);
                    }
                    const names = Array.from(sectorNames);
                    if (names.length === 0) return null;
                    return (
                      <div className="mb-6">
                        <p className="eyebrow tabular text-text-body/55 mb-2">
                          Classification{names.length > 1 ? ` (${names.length})` : ""}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {names.map((name) => (
                            <span key={name} className="px-2.5 py-1 bg-accent/10 text-accent rounded-lg text-[13px] font-medium">
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="p-4 bg-bg-card border border-border-main rounded-xl">
                      <p className="eyebrow tabular text-text-body/55 mb-1">Members</p>
                      <p className="text-[14px] font-medium text-text-heading">
                        <span className="font-display tabular text-2xl text-text-heading">{employees.length}</span> linked
                      </p>
                    </div>
                    <div className="p-4 bg-bg-card border border-border-main rounded-xl">
                      <p className="eyebrow tabular text-text-body/55 mb-1">Status</p>
                      <p className={`text-[14px] font-medium ${status === "managed" ? "text-accent" : status === "under-review" ? "text-primary" : "text-rust"}`}>
                        {STATUS_LABEL[status]}
                      </p>
                    </div>
                    <div className="p-4 bg-bg-card border border-border-main rounded-xl">
                      <p className="eyebrow tabular text-text-body/55 mb-1">Location</p>
                      <p className="text-[14px] font-medium text-text-heading truncate">
                        {companyHqLine(company) || "Not listed"}
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Products */}
              {activeTab === "products" && (
                <motion.div key="products" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(company.products || []).map((product: any, i: number) => {
                    const productRecs = productRecommendations.filter((r: any) => r.productName === product.name);
                    const hasRecommended = productRecs.some((r: any) => r.userUid === user?.uid);

                    return (
                      <div key={i} className="bg-bg-card border border-border-main rounded-2xl overflow-hidden hover:border-text-heading transition-all flex flex-col">
                        <div className="h-44 bg-bg-main overflow-hidden relative">
                          <SafeImage src={product.image} alt={product.name} className="w-full h-full object-cover" />
                          <button
                            onClick={() => handleRecommendProduct(product.name)}
                            disabled={hasRecommended || !user}
                            className={`absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg eyebrow tabular shadow-lg transition-all ${
                              hasRecommended ? "bg-accent text-white" : "bg-bg-card/95 backdrop-blur-md text-text-heading hover:bg-bg-card"
                            }`}
                          >
                            <ThumbsUp className={`w-3 h-3 ${hasRecommended ? "fill-current" : ""}`} strokeWidth={1.75} />
                            {hasRecommended ? "Recommended" : "Recommend"}
                          </button>
                        </div>
                        <div className="p-5 flex-1 flex flex-col">
                          <h4 className="font-display text-xl text-text-heading mb-2 leading-tight">{product.name}</h4>
                          <p className="text-[13px] text-text-body leading-relaxed line-clamp-3 mb-5">{product.description}</p>

                          <div className="mt-auto pt-4 border-t border-border-main flex items-center justify-between gap-3">
                            <button
                              onClick={() => setSelectedProductForEndorsers(product.name)}
                              className="flex items-center gap-2 group/link min-w-0"
                            >
                              <div className="flex -space-x-1.5 shrink-0">
                                {productRecs.slice(0, 3).map((rec: any, idx: number) => (
                                  <div key={idx} className="w-6 h-6 rounded-md border border-bg-card bg-bg-main overflow-hidden">
                                    <img src={rec.userPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${rec.userName}`} alt={rec.userName} className="w-full h-full object-cover" />
                                  </div>
                                ))}
                                {productRecs.length > 3 && (
                                  <div className="w-6 h-6 rounded-md border border-bg-card bg-text-heading text-bg-card flex items-center justify-center text-[9px] font-mono">
                                    +{productRecs.length - 3}
                                  </div>
                                )}
                              </div>
                              <span className="eyebrow tabular text-text-body group-hover/link:text-text-heading transition-colors">
                                {productRecs.length} {productRecs.length === 1 ? "endorsement" : "endorsements"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              )}

              {/* Locations */}
              {activeTab === "locations" && (
                <motion.div key="locations" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-4">
                  {TANKBAZAAR_OPERATOR_FILTER && (
                    <a
                      href={`https://tankbazaar.web.app/?operator=${encodeURIComponent(company.name || "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 p-5 bg-accent/10 border border-accent/30 rounded-2xl hover:bg-accent/15 transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MapPin className="w-5 h-5 text-accent shrink-0" strokeWidth={1.75} />
                        <span className="text-[14px] font-medium text-text-heading truncate">
                          Explore all {locations.length} {locations.length === 1 ? "site" : "sites"} on TankBazaar
                        </span>
                      </div>
                      <ExternalLink className="w-4 h-4 text-accent shrink-0 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.75} />
                    </a>
                  )}

                  {locations.length > 6 && (
                    <div className="relative w-full md:w-80">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-body/40" strokeWidth={1.75} />
                      <input
                        type="text"
                        placeholder="Search locations…"
                        value={locationSearch}
                        onChange={(e) => setLocationSearch(e.target.value)}
                        className="w-full pl-11 pr-10 py-3 bg-bg-card border border-border-main rounded-xl text-[14px] text-text-heading placeholder:text-text-body/40 outline-none focus:border-text-heading transition-all"
                      />
                      {locationSearch && (
                        <button
                          onClick={() => setLocationSearch("")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md hover:bg-bg-main flex items-center justify-center text-text-body/50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {(() => {
                    // Only 43+ locations is exactly the case that needed this
                    // (IOCL, and any similarly large refiner/PSU) — matches
                    // name, city, country and type, so "Bengaluru" or
                    // "storage" both work as well as a depot's own name.
                    const q = locationSearch.trim().toLowerCase();
                    const filteredLocations = q
                      ? locations.filter((loc: any) =>
                          [loc.name, loc.city, loc.state, loc.address, loc.country, loc.type, locationTypeLabel(loc.type)].some(
                            (f: any) => typeof f === "string" && f.toLowerCase().includes(q)
                          )
                        )
                      : locations;
                    if (q && filteredLocations.length === 0) {
                      return (
                        <p className="text-[14px] text-text-body/50 py-8 text-center">
                          No locations match "{locationSearch}".
                        </p>
                      );
                    }
                    return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredLocations.map((loc: any) => {
                      // Effective owner: an explicit per-location ownerUid
                      // (set by delegation or an approved location claim —
                      // neither built yet) overrides the parent company's
                      // owner; otherwise a claimed company's owner is the
                      // default owner of every one of its locations, with
                      // no extra data needed to express that. Not yet
                      // surfaced in this UI — see docs/LOCATION_CLAIMING_DRAFT.md.
                      const effectiveOwnerUid = loc.ownerUid || company.ownerUid || null;
                      return (
                      <div key={loc.id} className="bg-bg-card border border-border-main rounded-2xl p-5 flex flex-col hover:border-text-heading transition-all">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="min-w-0">
                            <h4 className="font-display text-lg text-text-heading leading-tight truncate">{loc.name}</h4>
                            {(loc.city || loc.state || loc.country) && (
                              <p className="eyebrow tabular text-text-body/55 mt-1 flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                {[loc.city, loc.state, loc.country].filter(Boolean).join(", ")}
                              </p>
                            )}
                            {loc.address && (
                              <p className="text-[12px] text-text-body/70 mt-1.5 leading-snug">{loc.address}</p>
                            )}
                            {normaliseLocationType(loc.type) === "pipeline" && (loc.origin || loc.destination || loc.lengthKm) && (
                              <p className="text-[12px] text-text-body/70 mt-1.5 leading-snug">
                                {[loc.origin && loc.destination ? `${loc.origin} → ${loc.destination}` : (loc.origin || loc.destination),
                                  loc.lengthKm ? `${Number(loc.lengthKm).toLocaleString()} km` : ""].filter(Boolean).join(" · ")}
                              </p>
                            )}
                            {loc.role && LOCATION_ROLE_LABEL[loc.role] && (
                              <p className="eyebrow tabular text-text-body/45 mt-1">{LOCATION_ROLE_LABEL[loc.role]}</p>
                            )}
                            {Array.isArray(loc.processType) && loc.processType.length > 0 && (
                              <p className="eyebrow tabular text-text-body/45 mt-1 capitalize">{loc.processType.join(" · ")}</p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {(Array.isArray(loc.facilityClass) ? loc.facilityClass : []).map((fc: string) => (
                              <span
                                key={fc}
                                className="eyebrow tabular text-[9px] px-2 py-1 rounded-full whitespace-nowrap"
                                style={fc === "process" ? { background: "#FAEEDA", color: "#854F0B" } : { background: "#E6F1FB", color: "#0C447C" }}
                              >
                                {fc === "process" ? "Process" : "Storage"}
                              </span>
                            ))}
                            {loc.type && (
                              <span className="eyebrow tabular text-[9px] px-2 py-1 rounded-full bg-bg-main text-text-body/55 whitespace-nowrap">{locationTypeLabel(loc.type)}</span>
                            )}
                          </div>
                        </div>
                        <div className="mt-auto pt-3 border-t border-border-main flex flex-wrap items-center gap-x-4 gap-y-2">
                          {loc.externalUrl && (
                            <a
                              href={loc.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 eyebrow tabular text-accent hover:gap-2.5 transition-all"
                            >
                              {normaliseLocationType(loc.type) === "pipeline" ? "Pipeline on TankBazaar" : "View on TankBazaar"}
                              <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                            </a>
                          )}
                          {(loc.name || loc.city) && normaliseLocationType(loc.type) !== "pipeline" && (
                            <a
                              href={mapsUrl(loc)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 eyebrow tabular text-accent hover:gap-2.5 transition-all"
                            >
                              Google Maps
                              <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                            </a>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                    );
                  })()}
                </motion.div>
              )}

              {/* Feed */}
              {activeTab === "feed" && (
                <motion.div key="feed" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-6">
                  {isOwner && (
                    <div className="bg-bg-card border border-border-main rounded-2xl p-5">
                      <p className="eyebrow tabular text-text-body/55 mb-2 flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-accent" strokeWidth={1.75} />
                        Company announcement
                      </p>
                      <h3 className="font-display text-xl text-text-heading mb-4">Post to the global feed</h3>
                      <textarea
                        value={newsContent}
                        onChange={(e) => setNewsContent(e.target.value)}
                        placeholder="Share a major announcement, project update, or industry breakthrough…"
                        className="w-full bg-bg-main border border-border-main rounded-xl p-4 text-[14px] focus:bg-bg-card focus:border-text-heading outline-none h-28 resize-none transition-all"
                      />
                      <button
                        onClick={async () => {
                          if (!newsContent.trim() || isPosting) return;
                          setIsPosting(true);
                          try {
                            await createDocument("posts", {
                              content: newsContent,
                              companyId: company.id,
                              companyName: company.name,
                              companyLogo: company.logo,
                              authorUid: user?.uid,
                              authorName: user?.displayName,
                              authorPhoto: company.logo,
                              authorJobTitle: `${company.name} Official`,
                              likesCount: 0,
                              commentsCount: 0,
                              createdAt: serverTimestamp(),
                            });
                            setNewsContent("");
                          } catch (err) {
                            console.error(err);
                          } finally {
                            setIsPosting(false);
                          }
                        }}
                        disabled={!newsContent.trim() || isPosting}
                        className="mt-4 inline-flex items-center gap-2 bg-text-heading text-bg-card px-5 py-2.5 rounded-xl text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all"
                      >
                        {isPosting ? <><Loader2 className="w-4 h-4 animate-spin" /> Posting…</> : <>Publish to main feed <Send className="w-4 h-4" strokeWidth={1.75} /></>}
                      </button>
                    </div>
                  )}

                  {companyPosts.length === 0 ? (
                    <div className="text-center py-16 border border-dashed border-border-main rounded-2xl bg-bg-card">
                      <Building2 className="w-10 h-10 text-text-body/25 mx-auto mb-4" strokeWidth={1.5} />
                      <p className="text-text-body/50 text-[14px]">No recent announcements from {company.name}.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {companyPosts.map((post: any) => (
                        <div key={post.id} className="bg-bg-card border border-border-main rounded-2xl p-5 hover:border-text-heading transition-all">
                          <div className="flex gap-3 mb-3">
                            <img src={post.companyLogo} className="w-10 h-10 rounded-lg border border-border-main object-contain bg-bg-main" alt={post.companyName} />
                            <div>
                              <p className="text-[14px] font-medium text-text-heading leading-tight">{post.companyName}</p>
                              <p className="eyebrow tabular text-text-body/55 mt-0.5">
                                {post.createdAt?.seconds ? formatDistanceToNow(post.createdAt.seconds * 1000) + " ago" : "Just now"}
                              </p>
                            </div>
                          </div>
                          <p className="text-text-body leading-relaxed text-[14px]">{post.content}</p>
                          <Link to="/" className="inline-flex items-center gap-1.5 mt-3 eyebrow tabular text-text-heading hover:text-accent transition-colors group">
                            View on global feed
                            <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.75} />
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {/* Team */}
              {activeTab === "team" && (
                <motion.div key="team" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {employees.length === 0 ? (
                    <div className="col-span-full text-center py-16 bg-bg-card border border-dashed border-border-main rounded-2xl">
                      <Users className="w-10 h-10 text-text-body/25 mx-auto mb-4" strokeWidth={1.5} />
                      <p className="text-text-body/50 text-[14px]">No members have linked themselves to this company yet.</p>
                    </div>
                  ) : (
                    employees.map((emp: any) => (
                      <div key={emp.id} className="bg-bg-card border border-border-main rounded-2xl p-4 hover:border-text-heading transition-all flex items-center justify-between group">
                        <Link to={`/profile/${emp.id}`} className="flex items-center gap-3 min-w-0 flex-1">
                          <img
                            src={emp.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${emp.displayName}`}
                            className="w-12 h-12 rounded-xl border border-border-main object-cover shrink-0"
                            alt={emp.displayName}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-[14px] font-medium text-text-heading truncate">{emp.displayName}</p>
                              {emp.isVerifiedByCompany && (
                                <span className="shrink-0 w-4 h-4 rounded-full bg-accent text-white flex items-center justify-center" title="Confirmed by the company">
                                  <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                                </span>
                              )}
                            </div>
                            <p className="eyebrow tabular text-text-body/55 truncate">{emp.jobTitle || "Technical specialist"}</p>
                            {emp.isVerifiedByCompany ? (
                              <p className="eyebrow tabular text-accent mt-0.5 inline-flex items-center gap-1">
                                <ShieldCheck className="w-2.5 h-2.5" strokeWidth={2} /> Confirmed by the company
                              </p>
                            ) : (
                              <p className="eyebrow tabular text-text-body/45 mt-0.5 inline-flex items-center gap-1">
                                <Clock className="w-2.5 h-2.5" strokeWidth={1.75} /> Pending
                              </p>
                            )}
                          </div>
                        </Link>

                        {isOwner && !emp.isVerifiedByCompany && (
                          <button
                            onClick={async () => {
                              if (await confirmDialog(`Confirm that ${emp.displayName} currently works at ${company.name}?`)) {
                                try {
                                  await updateDocument("users", emp.id, {
                                    isVerifiedByCompany: true,
                                    verifiedByCompanyId: company.id,
                                    verifiedByCompanyName: company.name,
                                    verifiedAt: serverTimestamp(),
                                    verifiedByUid: user?.uid,
                                  });

                                  // Auto-follow / auto-like for newly verified employee
                                  const { getDocs: firestoreGetDocs, collection: firestoreCollection, query: firestoreQuery, where: firestoreWhere } = await import("firebase/firestore");

                                  const fq = firestoreQuery(
                                    firestoreCollection(db, "follows"),
                                    firestoreWhere("followerId", "==", emp.id),
                                    firestoreWhere("targetId", "==", company.id),
                                    firestoreWhere("targetType", "==", "company"),
                                  );
                                  const fSnap = await firestoreGetDocs(fq);
                                  if (fSnap.empty) {
                                    await createDocument("follows", {
                                      followerId: emp.id,
                                      targetId: company.id,
                                      targetType: "company",
                                      createdAt: serverTimestamp(),
                                    });
                                  }

                                  const lq = firestoreQuery(
                                    firestoreCollection(db, "likes"),
                                    firestoreWhere("likerId", "==", emp.id),
                                    firestoreWhere("targetId", "==", company.id),
                                    firestoreWhere("targetType", "==", "company"),
                                  );
                                  const lSnap = await firestoreGetDocs(lq);
                                  if (lSnap.empty) {
                                    await createDocument("likes", {
                                      likerId: emp.id,
                                      targetId: company.id,
                                      targetType: "company",
                                      createdAt: serverTimestamp(),
                                    });
                                  }
                                } catch (err) {
                                  console.error("Verification failed:", err);
                                }
                              }
                            }}
                            className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-text-heading text-bg-card rounded-lg eyebrow tabular hover:brightness-110 transition-all shrink-0"
                          >
                            <ShieldCheck className="w-3 h-3" strokeWidth={1.75} />
                            Confirm
                          </button>
                        )}

                        {isOwner && emp.isVerifiedByCompany && emp.id !== user?.uid && (
                          <button
                            onClick={async () => {
                              if (await confirmDialog(`Remove the confirmation for ${emp.displayName}?`)) {
                                try {
                                  await updateDocument("users", emp.id, {
                                    isVerifiedByCompany: false,
                                    verifiedAt: null,
                                    verifiedByUid: null,
                                  });
                                } catch (err) {
                                  console.error("Revocation failed:", err);
                                }
                              }
                            }}
                            className="ml-2 w-8 h-8 rounded-lg hover:bg-rust/10 hover:text-rust flex items-center justify-center text-text-body/40 opacity-0 group-hover:opacity-100 transition-all"
                            title="Remove confirmation"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Sidebar */}
          <aside className="space-y-6">
            {/* Claim or Manage card */}
            {!company.isClaimed ? (
              <div className="bg-bg-card border border-border-main rounded-2xl p-6">
                <h3 className="font-display text-xl text-text-heading mb-2 leading-tight">
                  {hasPendingClaim ? "Claim under review" : "Is this your company?"}
                </h3>
                <p className="text-text-body text-[13px] mb-5 leading-relaxed">
                  {hasPendingClaim
                    ? "An administrator is reviewing your claim. You will get management access only after it is approved."
                    : "Submit proof that you represent the company. An administrator reviews it, and management access is given only after approval."}
                </p>
                {!hasPendingClaim && (
                  <button
                    onClick={() => setIsClaiming(true)}
                    className="w-full inline-flex items-center justify-center gap-2 bg-accent text-white py-3 rounded-xl text-[14px] font-medium hover:brightness-110 transition-all"
                  >
                    Claim this company
                    <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-bg-card border border-border-main rounded-2xl p-6">
                <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-center text-accent mb-4">
                  <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <h3 className="font-display text-xl text-text-heading mb-2 leading-tight">Managed by the company</h3>
                <p className="text-text-body text-[13px] mb-5 leading-relaxed">
                  The company has claimed this page and manages its details.
                </p>
                {isOwner && (
                  <Link to="/admin" className="inline-flex items-center justify-center gap-2 w-full bg-text-heading text-bg-card py-2.5 rounded-xl text-[13px] font-medium hover:brightness-110 transition-all">
                    Admin dashboard
                    <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                  </Link>
                )}
              </div>
            )}

            {/* Parent company (T3 §13) */}
            {parentSlug && (
              <div className="bg-bg-card border border-border-main rounded-2xl p-6">
                <p className="eyebrow tabular text-text-body/55 mb-2">
                  {RELATIONSHIP_LABEL[company.parentRelationship] || "Part of"}
                </p>
                {parentCompany ? (
                  <Link to={`/business/${parentSlug}`} className="text-[15px] font-medium text-primary hover:underline">
                    {parentCompany.name}
                  </Link>
                ) : (
                  <p className="text-[15px] font-medium text-text-heading capitalize">{parentSlug.replace(/-/g, " ")}</p>
                )}
              </div>
            )}

            {/* Taxonomy */}
            <div className="bg-bg-card border border-border-main rounded-2xl p-6">
              <p className="eyebrow tabular text-text-body/55 mb-4">Directory taxonomy</p>
              {(() => {
                // Full multi-tag breakdown. Earlier this panel read only the
                // legacy single categoryId/subCategoryId fields, so a company
                // with several tags (e.g. Refineries + Petrochemicals + Captive
                // Terminals) only ever showed its first one. categoryIds is the
                // real data — every seed and edit path writes the full array —
                // this just needed to actually be rendered.
                const ids: string[] = company.categoryIds?.length ? company.categoryIds : [company.categoryId].filter(Boolean);
                const resolved = ids
                  .map((id: string) => categories.find((c: any) => c.id === id))
                  .filter(Boolean);
                const sectors = resolved.filter((c: any) => c.level === 1);
                const specializations = resolved.filter((c: any) => c.level !== 1);
                if (resolved.length === 0) {
                  return <p className="text-[14px] text-text-body/50">Not yet classified.</p>;
                }
                return (
                  <div className="divide-y divide-border-main">
                    {sectors.length > 0 && (
                      <div className="pb-3">
                        <p className="eyebrow tabular text-text-body/45 mb-2">
                          Sector{sectors.length > 1 ? "s" : ""}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {sectors.map((c: any) => (
                            <span key={c.id} className="px-2.5 py-1 bg-accent/10 text-accent rounded-lg text-[13px] font-medium">
                              {c.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {specializations.length > 0 && (
                      <div className="pt-3">
                        <p className="eyebrow tabular text-text-body/45 mb-2">
                          Specialization{specializations.length > 1 ? "s" : ""} ({specializations.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {specializations.map((c: any) => (
                            <span key={c.id} className="px-2.5 py-1 bg-surface-3 text-text-body rounded-lg text-[13px]">
                              {c.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Contact */}
            <button className="w-full text-left bg-bg-card border border-border-main rounded-2xl p-5 flex items-center gap-3 hover:border-text-heading transition-all group">
              <div className="w-10 h-10 bg-bg-main rounded-xl flex items-center justify-center border border-border-main text-text-heading shrink-0">
                <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="eyebrow tabular text-text-body/55">Direct enquiry</p>
                <p className="text-[14px] font-medium text-text-heading">Contact office</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-body/40 ml-auto group-hover:translate-x-0.5 transition-transform" strokeWidth={1.75} />
            </button>
          </aside>
        </div>
      </div>

      <AnimatePresence>
        {isClaiming && <ClaimModal company={company} onClose={() => setIsClaiming(false)} />}

        {selectedProductForEndorsers && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedProductForEndorsers(null)} className="absolute inset-0 bg-ink/60 backdrop-blur-sm" />
            <motion.div initial={{ scale: 0.96, opacity: 0, y: 12 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0, y: 12 }} className="bg-bg-card border border-border-main rounded-2xl p-6 w-full max-w-md relative z-10 shadow-2xl max-h-[80vh] overflow-hidden flex flex-col">
              <div className="flex justify-between items-start mb-5">
                <div>
                  <p className="eyebrow tabular text-text-body/55">Endorsements</p>
                  <h3 className="font-display text-xl text-text-heading mt-1">Recommended by</h3>
                </div>
                <button onClick={() => setSelectedProductForEndorsers(null)} className="p-2 hover:bg-bg-main rounded-lg transition-colors text-text-body/60">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {productRecommendations
                  .filter((r: any) => r.productName === selectedProductForEndorsers)
                  .map((rec: any, idx: number) => (
                    <Link
                      key={idx}
                      to={`/profile/${rec.userUid}`}
                      className="flex items-center gap-3 p-3 hover:bg-bg-main rounded-xl border border-transparent hover:border-border-main transition-all group"
                    >
                      <img
                        src={rec.userPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${rec.userName}`}
                        className="w-10 h-10 rounded-lg object-cover border border-border-main"
                        alt={rec.userName}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-medium text-text-heading truncate">{rec.userName}</p>
                        <p className="eyebrow tabular text-text-body/55">Technical member</p>
                      </div>
                      <ExternalLink className="w-4 h-4 text-text-body/30 group-hover:text-text-heading transition-colors" strokeWidth={1.75} />
                    </Link>
                  ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

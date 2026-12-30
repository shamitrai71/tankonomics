import { ServerCheck } from "../components/ServerCheck";
import { OPTIONAL_SERVICES } from "../components/SignInButtons";
import { PopupHead } from "../components/PopupHead";
import { Field } from "../components/Field";
import { dateHint } from "../lib/eventDates";
import { LEAVE } from "../lib/motion";
import { useState, useEffect, useMemo } from "react";
import { SafeImage } from "../components/SafeImage";
import { CompanyDataTools } from "../components/CompanyDataTools";
import { TwiSeedTool } from "../components/TwiSeedTool";
import { EventSeedTool } from "../components/EventSeedTool";
import { EVENT_IMAGE_GUIDE, EVENT_LOGO_GUIDE, cloudinaryUrl } from "../lib/cloudinary";
import { FOUNDING_ADMIN_EMAILS, ROLE_LABEL, type Role } from "../lib/roles";
import { Link, useSearchParams } from "react-router-dom";
import { AdminHead, IconButton, PicturePick, Pill, adminCard, btnMain, btnQuiet, stack } from "../components/AdminUi";
import { EmptyState } from "../components/EmptyState";
import { Segmented } from "../components/PageHeader";
import {
  Plus, Link as LinkIcon, Loader2, Globe, Check, Trash2, Edit, Users, Calendar, MessageSquare, BarChart3, Search, Shield, Briefcase, Building2, MapPin, X, Palette, Save, Filter, Lock, Unlock, LayoutDashboard, ImagePlus, MessagesSquare, FileText, type LucideIcon,
} from "lucide-react";
import { notify, previewLink } from "../lib/actions";
import { ComplaintsPanel } from "../components/ComplaintsPanel";
import { IMAGE_LEFT, removeContent } from "../lib/complaintActions";
import { EmailCheck } from "../components/EmailCheck";
import { SecurityUpgradeTool } from "../components/SecurityUpgradeTool";
import { createDocument, useCollection, removeDocument, updateDocument, setDocument } from "../hooks/useFirestore";
import { useAuth } from "../App";
import { orderBy, where, serverTimestamp, doc, getDoc, getDocs, collection, setDoc, deleteDoc, deleteField } from "firebase/firestore";
import { db, auth } from "../firebase";
import { format, subDays, isWithinInterval, startOfDay, endOfDay } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import {
  ResponsiveContainer, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, AreaChart, Area,
} from "recharts";

type Tab ="analytics" |"news" |"forums" |"events" |"surveys" |"members" |"theme" |"moderation" |"companies" |"resumes" |"groups" |"jobs" |"taxonomy" |"batchLogos";

import { CategorySelector } from "../components/CategorySelector";
import BatchLogoUploader from "../components/BatchLogoUploader";
import { uploadImage } from "../lib/uploadImage";
import { scoreMatch, DEFAULT_WEIGHTS, MatchWeights } from "../lib/matchScore";
import { TAXONOMY_SEED } from "../lib/taxonomySeed";
import { CATEGORY_SEED } from "../lib/categorySeed";
import { stableLocationDocId } from "../lib/tbLocationId";
import { COMPANY_TYPES, RELATIONSHIPS, LOCATION_TYPES, LOCATION_ROLES, locationTypeLabel, normaliseLocationType, companyCountry, companyDescription, companyLinkedin, listToText, textToList, slugify as slugifyName, SLUG_RE } from "../lib/companyFields";
import { Layers } from "lucide-react";
import { FeatureToggle } from "../components/FeatureToggle";
import { toast, confirmDialog, noticeDialog, promptDialog } from "../lib/dialogs";
import { byRecentlyUpdated, timeOf } from "../lib/companyIndex";
import { CompanyExport } from "../components/CompanyExport";
import { SearchIndexTool } from "../components/SearchIndexTool";
import { syncSearch } from "../lib/search";

// The Active Directory shows this many companies until the filter is used.
const DIRECTORY_PREVIEW = 50;

// Case-insensitive match on name or id/slug — id === slug for every company
// in this app, so one check covers searching by either.
function matchesCompanySearch(company: any, term: string): boolean {
  const q = term.trim().toLowerCase();
  if (!q) return true;
  return (
    (company.name || "").toLowerCase().includes(q) ||
    (company.id || "").toLowerCase().includes(q)
  );
}

// Denormalized-ancestor helper for the Companies pagination fix. Firestore
// can't natively query "this category OR any of its descendants" -- it can
// only match exact array values. So instead of asking "does this company's
// tag list contain a descendant of the selected category," every company
// stores, at write time, the UNION of its own tags plus every ancestor of
// each tag. A query for category X then becomes a plain, indexed
// `where("allCategoryIds", "array-contains-any", [X])` -- correct, and
// doesn't require reading the whole collection to filter client-side.
// Companies.tsx still does its existing depth-aware client-side narrowing
// on TOP of this (this only bounds which page-worth of candidates gets
// fetched in the first place; it doesn't replace the existing "narrow to
// deepest selection" logic, which still needs the real category tree).
function getAncestorAndSelfIds(categoryIds: string[]): string[] {
  const byId = new Map(CATEGORY_SEED.map((n) => [n.id, n]));
  const result = new Set<string>();
  for (const id of categoryIds || []) {
    let current: string | undefined = id;
    let guard = 0; // parentId chains are shallow (max 3 levels) but guard against bad data looping
    while (current && guard < 10) {
      result.add(current);
      current = byId.get(current)?.parentId || undefined;
      guard++;
    }
  }
  return Array.from(result);
}

const EMPTY_COMPANY = {
  slug: "",
  name: "",
  description: "",
  country: "",
  countryCode: "",
  hqCity: "",
  hqState: "",
  logo: "",
  heroImage: "",
  website: "",
  linkedin: "",
  categoryIds: [] as string[],
  companyTypes: [] as string[],
  stockist: false,
  aliases: "",
  formerNames: "",
  brands: "",
  parentSlug: "",
  parentName: "",
  parentRelationship: "",
  twiId: "",
  tbCompanyId: "",
  sources: [] as string[],
  registryVerified: false,
  externalDirectoryUrl: "",
  externalDirectoryName: "",
  isFeatured: false,
  products: [] as any[],
  locations: [] as any[],
};
// Admin-only store: companies/{id}/private/admin (T3 §13). Never on the company page.
const EMPTY_PRIVATE = {
  legalName: "", legalNameSource: "", registrationId: "", lei: "", legalForm: "",
  jurisdiction: "", registryStatus: "", email: "", phoneDialCode: "", phone: "",
  sectors: "", msmeCategory: "", udyamNumber: "", notes: "",
};
type CompanySection = "list" | "form" | "claims" | "categories" | "data";
const TAB_GROUPS: { name: string; tabs: { id: Tab; label: string; icon: LucideIcon }[] }[] = [
  { name: "Start", tabs: [{ id: "analytics", label: "Overview", icon: LayoutDashboard }] },
  { name: "People", tabs: [
    { id: "members", label: "Members", icon: Users },
    { id: "groups", label: "Groups", icon: MessageSquare },
    { id: "moderation", label: "Complaints", icon: Shield },
  ] },
  { name: "Companies", tabs: [
    { id: "companies", label: "Companies", icon: Building2 },
    { id: "batchLogos", label: "Logos", icon: ImagePlus },
  ] },
  { name: "Content", tabs: [
    { id: "news", label: "News", icon: Globe },
    { id: "events", label: "Events", icon: Calendar },
    { id: "forums", label: "Forums", icon: MessagesSquare },
    { id: "surveys", label: "Surveys", icon: BarChart3 },
  ] },
  { name: "Hiring", tabs: [
    { id: "jobs", label: "Jobs", icon: Briefcase },
    { id: "resumes", label: "Résumés", icon: FileText },
    { id: "taxonomy", label: "Job matching", icon: Layers },
  ] },
  { name: "Settings", tabs: [{ id: "theme", label: "Branding", icon: Palette }] },
];
const ALL_TABS = TAB_GROUPS.flatMap((g) => g.tabs);
const chip = (on: boolean) => `min-h-11 lg:min-h-9 px-3.5 rounded-full border text-[14px] font-medium transition-colors ${on ? "btn-flat bg-primary text-white border-primary" : "bg-bg-card border-border-main text-text-body hover:text-text-heading hover:border-text-heading"}`;
const btnSmall = (kind?: "main" | "on") => `min-h-11 lg:min-h-8 px-3 inline-flex items-center gap-1 rounded-lg border text-[13px] font-medium transition-colors ${kind === "main" ? "btn-flat bg-primary text-white border-primary" : kind === "on" ? "border-accent/40 bg-accent/10 text-accent" : "border-border-main bg-bg-card text-text-heading hover:border-text-heading"}`;

/** A tick box with a title and one line about it. */
function Tick({ checked, onChange, title, text }: { checked: boolean; onChange: (v: boolean) => void; title: string; text: string }) {
  return (
    <label className="flex items-start gap-3 min-h-11 py-1 cursor-pointer">
      <input type="checkbox" className="w-5 h-5 mt-0.5 shrink-0 accent-accent" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="block text-[14px] font-medium text-text-heading">{title}</span><span className="block text-[13px] text-text-body">{text}</span></span>
    </label>
  );
}
const eventDates = (from?: string, to?: string) => {
  const d = (s: string) => { const t = new Date(`${s}T00:00:00`); return isNaN(+t) ? s : format(t, "d MMM yyyy"); };
  return !from ? "" : to && to !== from ? `${d(from)} to ${d(to)}` : d(from);
};
const EMPTY_LOCATION = { name: "", type: "", address: "", city: "", state: "", country: "", lat: "", lng: "", role: "", externalUrl: "", facilityClass: [] as string[], processType: [] as string[], primaryClass: "", googlePlaceId: "" };

export default function Admin() {
  // The open section is in the address, so refresh, Back and links keep it.
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const activeTab: Tab = ALL_TABS.find((t) => t.id === asked)?.id ?? "analytics";
  const openTab = (t: Tab) => { setParams(t === "analytics" ? {} : { tab: t }); window.scrollTo({ top: 0 }); };
  const [companySection, setCompanySection] = useState<CompanySection>("list");
  const [accessFilter, setAccessFilter] = useState(false);
  // What is waiting for an admin, counted in the menu whichever section is open.
  const pending = [where("status", "==", "pending")];
  const { data: pendingMembers } = useCollection<any>("users", pending);
  const { data: pendingClaims } = useCollection<any>("company_claims", pending);
  const { data: pendingGroups } = useCollection<any>("groups", pending);
  const { data: pendingReports } = useCollection<any>("reports", pending);
  // Filters the Active Directory list below — with 500+ companies and no
  // way to jump to one directly, admins were resorting to the browser's own
  // Ctrl+F, which doesn't scope to just this list or work across the
  // masonry column layout reliably.
  const [companySearch, setCompanySearch] = useState("");
  const { user } = useAuth();

  // Theme State
  const [matchWeights, setMatchWeights] = useState<MatchWeights>(DEFAULT_WEIGHTS);
  const [savingWeights, setSavingWeights] = useState(false);
  const [weightsSaved, setWeightsSaved] = useState(false);
  useEffect(() => {
    getDoc(doc(db, "settings", "matching"))
      .then((snap) => { if (snap.exists()) setMatchWeights({ ...DEFAULT_WEIGHTS, ...snap.data() }); })
      .catch(() => {});
  }, []);
  const handleSaveWeights = async () => {
    setSavingWeights(true);
    try {
      await setDoc(doc(db, "settings", "matching"), { ...matchWeights, updatedAt: serverTimestamp() });
      setWeightsSaved(true);
      setTimeout(() => setWeightsSaved(false), 2500);
    } catch (err: any) {
      toast(`Could not save weights: ${err?.code ? err.code + ": " : ""}${err?.message || err}`);
    } finally {
      setSavingWeights(false);
    }
  };

  const [themeData, setThemeData] = useState({
    primaryColor:"#0f172a",
    secondaryColor:"#4f46e5",
    accentColor:"#f59e0b",
    backgroundColor:"#f8fafc",
    headingColor:"#0f172a",
    bodyTextColor:"#475569",
    cardBackgroundColor:"#ffffff",
    borderColor:"#e2e8f0",
    sidebarFocusColor:"#0f172a",
    sidebarFocusTextColor:"#ffffff",
    logoUrl:"",
    logoUrlDark:"",
    siteName:"Tankonomics",
    siteTagline:"Process, Tanks & Terminals Industry Network",
    displayMode:"both" as"image_only" |"text_only" |"both",
    signInWith: {} as Record<string, boolean>,
  });
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeSavedSuccessfully, setThemeSavedSuccessfully] = useState(false);
  const [isLogoUploading, setIsLogoUploading] = useState(false);
  const [isEventUploading, setIsEventUploading] = useState(false);
  const [isEventLogoUploading, setIsEventLogoUploading] = useState(false);

  // Pages State
  // Each collection below only subscribes while a tab that actually needs it
  // is open. Previously these were always-on, meaning every admin session
  // ran 11 simultaneous live listeners across the whole dataset regardless
  // of which tab was visible.


  // News State
  const [url, setUrl] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState("");
  const { data: recentNews, loading: loadingNews } = useCollection<any>("news", [orderBy("createdAt", "desc")], activeTab === "analytics" || activeTab === "news");

  // Forum State
  const [forumTitle, setForumTitle] = useState("");
  const [forumFeatured, setForumFeatured] = useState(false);
  const [forumCategoryIds, setForumCategoryIds] = useState<string[]>([]);
  const { data: forumTopics, loading: loadingForums } = useCollection<any>("forum_topics", [orderBy("createdAt", "desc")], activeTab === "analytics" || activeTab === "forums");

  // Event State
  // Jobs tab state
  const [matchingJob, setMatchingJob] = useState<any>(null);
  const [confirmMatchResume, setConfirmMatchResume] = useState<any>(null);
  const [matchNote, setMatchNote] = useState("");
  const [jobStatusFilter, setJobStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [isCreatingMatch, setIsCreatingMatch] = useState(false);
  // Taxonomy tab state
  const [taxType, setTaxType] = useState("industry");
  const [newTaxNode, setNewTaxNode] = useState({ name: "", parentId: "", aliases: "" });
  const [editingTaxNode, setEditingTaxNode] = useState<any>(null);
  const [isSeedingTax, setIsSeedingTax] = useState(false);
  const [isSeedingCats, setIsSeedingCats] = useState(false);
  const [seedCatsProgress, setSeedCatsProgress] = useState("");
  const [eventData, setEventData] = useState({ 
    title:"", 
    date:"", 
    endDate:"",
    time:"",
    endTime:"",
    location:"", 
    description:"",
    imageUrl:"",
    logoUrl:"",
    isFeatured: false,
    categoryIds: [] as string[],
    ctaText:"",
    ctaUrl:""
  });
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const { data: events, loading: loadingEvents } = useCollection<any>("events", [orderBy("date", "asc")], activeTab === "analytics" || activeTab === "events");

  // Survey State
  const [surveyQuestion, setSurveyQuestion] = useState("");
  const [surveyOptions, setSurveyOptions] = useState(["", ""]);
  const [surveyFeatured, setSurveyFeatured] = useState(false);
  const { data: surveys, loading: loadingSurveys } = useCollection<any>("surveys", [orderBy("createdAt", "desc")], activeTab === "analytics" || activeTab === "surveys");

  // Members State
  const { data: memberProfiles, loading: loadingMembers } = useCollection<any>("users", [orderBy("createdAt", "desc")], activeTab === "analytics" || activeTab === "members" || activeTab === "jobs");
  // Emails are in the admin-only part of each account.
  const { data: memberPrivate } = useCollection<any>("user_private", [], activeTab === "members");
  const members = useMemo(() => {
    const email = new Map(memberPrivate.map((p: any) => [p.id, p.email]));
    return memberProfiles.map((m: any) => ({ ...m, email: email.get(m.id) || m.email || "" }));
  }, [memberProfiles, memberPrivate]);
  const [searchMember, setSearchMember] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");


  // Resumes State
  const { data: resumes, loading: loadingResumes } = useCollection<any>("resumes", [orderBy("createdAt", "desc")], activeTab === "resumes" || activeTab === "jobs");
  const [resumeFilter, setResumeFilter] = useState({ taxDomainId:"", taxRole:"" });

  // Companies & Categories State
  // categories feeds: the analytics distribution chart, the companies tab's
  // own category manager, resume filtering, and the CategorySelector used on
  // both the forums and events forms. claims is companies-tab-only (the claim
  // queue lives inside that tab). groups has no analytics-tab usage at all.
  const categoryTabs: Tab[] = ["analytics", "companies", "resumes", "forums", "events"];
  const { data: categories, loading: loadingCategories } = useCollection<any>("company_categories", [orderBy("level", "asc"), orderBy("order", "asc")], categoryTabs.includes(activeTab));
  // No orderBy: Firestore leaves out documents missing the ordered field, so
  // ordering by createdAt dropped any company without one. Sorted here instead,
  // most recently updated first.
  // Not followed while companies are being loaded: thousands of saves would redraw this page each time.
  const [loadingRoster, setLoadingRoster] = useState(false);
  const { data: companiesRaw, loading: loadingCompanies } = useCollection<any>("companies", [], !loadingRoster && (activeTab === "analytics" || activeTab === "companies" || activeTab === "batchLogos" || activeTab === "members"));
  const companies = [...companiesRaw].sort(byRecentlyUpdated);
  const newestCompany = companiesRaw.reduce((best: any, c: any) => (!best || timeOf(c.createdAt) > timeOf(best.createdAt) ? c : best), null);
  const { data: adminDocs } = useCollection<any>("admins", [], activeTab === "members");
  const { data: claims, loading: loadingClaims } = useCollection<any>("company_claims", [orderBy("createdAt", "desc")], activeTab === "companies");
  const { data: groups, loading: loadingGroups } = useCollection<any>("groups", [orderBy("createdAt", "desc")], activeTab === "groups");
  // Jobs tab: load all jobs + all matches. Resumes also needed for the matching panel.
  const { data: adminJobs, loading: loadingAdminJobs } = useCollection<any>("jobs", [orderBy("createdAt", "desc")], activeTab === "jobs");
  const { data: jobMatches, loading: loadingJobMatches } = useCollection<any>("job_matches", [orderBy("createdAt", "desc")], activeTab === "jobs");
  // Taxonomy tab: all nodes in one subscription (~455 docs), sorted client-side.
  const { data: taxonomyNodes, loading: loadingTaxonomy } = useCollection<any>("taxonomy", [], activeTab === "taxonomy" || activeTab === "resumes");

  const [newCategory, setNewCategory] = useState({ name:"", parentId:"", level: 1 });
  const [newLocation, setNewLocation] = useState({ ...EMPTY_LOCATION });
  const [editingLocation, setEditingLocation] = useState<number | null>(null);
  const [companyPrivate, setCompanyPrivate] = useState({ ...EMPTY_PRIVATE });
  const [newCompany, setNewCompany] = useState({ ...EMPTY_COMPANY });
  const [newProduct, setNewProduct] = useState({ name:"", description:"", image:"" });
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);

  useEffect(() => {
    const fetchTheme = async () => {
      const docRef = doc(db, "settings", "theme");
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data() as any;
        setThemeData(data);
        // Initial sync of variables if needed, though App.tsx does this
      }
    };
    fetchTheme();
  }, []);


  const handleSaveTheme = async () => {
    setSavingTheme(true);
    setThemeSavedSuccessfully(false);
    try {
      await setDoc(doc(db, "settings", "theme"), {
        ...themeData,
        updatedAt: serverTimestamp()
      });
      setThemeSavedSuccessfully(true);
      setTimeout(() => {
        setThemeSavedSuccessfully(false);
      }, 3000);
    } catch (err: any) {
      console.error(err);
      toast(`Could not save the branding: ${err?.message || "unknown error"}`, "error");
    } finally {
      setSavingTheme(false);
    }
  };

  const handleExtract = async () => {
    if (!url.trim()) return;
    setExtracting(true);
    setError("");
    setPreview(null);
    try {
      setPreview(await previewLink(url));
    } catch (err: any) {
      setError(err?.message || "Could not read that page. Enter the details yourself.");
      setPreview({ url, title:"", description:"", image:"", source: URL.canParse(url) ? new URL(url).hostname : "" });
    } finally {
      setExtracting(false);
    }
  };

  const handleCreateNews = async () => {
    if (!preview) return;
    try {
      await createDocument("news", { ...preview, isOfficial: !!preview.isOfficial, isFeatured: !!preview.isFeatured, authorUid: user?.uid });
      setPreview(null);
      setUrl("");
    } catch (error: any) {
      console.error("News creation failed:", error);
      toast("Could not publish the story. Check that you are signed in as an admin, then try again.");
    }
  };

  const handleCreateForum = async () => {
    if (!forumTitle.trim()) return;
    try {
      await createDocument("forum_topics", {
        title: forumTitle,
        categoryIds: forumCategoryIds,
        authorUid: user?.uid,
        authorName: user?.displayName ||"Admin",
        replyCount: 0,
        isFeatured: forumFeatured,
      });
      setForumFeatured(false);
      setForumTitle("");
      setForumCategoryIds([]);
    } catch (err: any) {
      console.error("Forum topic creation failed:", err);
      toast(`Could not create topic: ${err?.message || "Unknown error"}`);
    }
  };

  const startEditEvent = (event: any) => {
    setEditingEventId(event.id);
    setEventData({
      title: event.title || "",
      date: event.date || "",
      endDate: event.endDate || "",
      time: event.time || "",
      endTime: event.endTime || "",
      location: event.location || "",
      description: event.description || "",
      imageUrl: event.imageUrl || event.image || "",
      logoUrl: event.logoUrl || "",
      isFeatured: !!event.isFeatured,
      categoryIds: Array.isArray(event.categoryIds) ? event.categoryIds : [],
      ctaText: event.ctaText || "",
      ctaUrl: event.ctaUrl || "",
    });
    // Scroll the form into view for convenience
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEditEvent = () => {
    setEditingEventId(null);
    setEventData({
      title:"", date:"", endDate:"", time:"", endTime:"",
      location:"", description:"", imageUrl:"", logoUrl:"", isFeatured: false, categoryIds: [], ctaText:"", ctaUrl:""
    });
  };

  const handleCreateEvent = async () => {
    if (!eventData.title || !eventData.date) return;

    // organizerUid MUST equal request.auth.uid in the rules. Use the live
    // auth user as the source of truth (not the React context, which can be
    // stale). Abort clearly if there's no signed-in user.
    const uid = auth.currentUser?.uid;
    if (!uid) {
      toast("Your session has expired. Reload the page and sign in again.");
      return;
    }

    // Reject inverted ranges before sending.
    if (eventData.endDate && eventData.endDate < eventData.date) {
      toast("End date cannot be earlier than the start date.");
      return;
    }

    try {
      // Build the field set common to create and update. We do NOT include
      // organizerUid/createdAt here — on create we add them; on update we
      // must not touch them (the original creator + timestamp stay intact).
      const fields: any = {
        title: String(eventData.title).trim(),
        date: String(eventData.date),
      };
      // endDate: set when multi-day, otherwise explicitly clear it on update.
      if (eventData.endDate && eventData.endDate !== eventData.date) {
        fields.endDate = String(eventData.endDate);
      } else if (editingEventId) {
        fields.endDate = null; // clear any previous multi-day span
      }
      fields.time = eventData.time?.trim() || null;
      fields.endTime = eventData.endTime?.trim() || null;
      fields.location = eventData.location?.trim() || null;
      fields.description = eventData.description?.trim() || null;
      fields.imageUrl = eventData.imageUrl?.trim() || null;
      fields.logoUrl = eventData.logoUrl?.trim() || null;
      fields.isFeatured = !!eventData.isFeatured;
      fields.ctaText = eventData.ctaText?.trim() || null;
      fields.ctaUrl = eventData.ctaUrl?.trim() || null;
      // Coerce categoryIds to a clean array of non-empty strings.
      const cleanCats = Array.isArray(eventData.categoryIds)
        ? eventData.categoryIds.filter((c: any) => typeof c === "string" && c.trim().length > 0).map((c: string) => c.trim())
        : [];
      fields.categoryIds = cleanCats;

      if (editingEventId) {
        // UPDATE existing event. updateDocument injects updatedAt.
        await updateDocument("events", editingEventId, fields);
        toast("Event saved.");
      } else {
        // CREATE new event.
        const payload: any = {
          ...fields,
          organizerUid: uid,
          createdAt: serverTimestamp(),
        };
        // On create, drop null fields so the document stays tidy.
        Object.keys(payload).forEach((k) => {
          if (payload[k] === null) delete payload[k];
          if (k === "categoryIds" && payload[k]?.length === 0) delete payload[k];
        });
        await createDocument("events", payload);
        toast("Event published.");
      }

      cancelEditEvent();
    } catch (err: any) {
      console.error("Event save failed:", err);
      toast(
        `Could not save the event: ${err?.message || "unknown error"}.\n\n` +
        `If this is a permissions error, confirm the Firestore rules are deployed ` +
        `(Firebase Console → Firestore → Rules → Publish).`
      );
    }
  };

  const handleCreateSurvey = async () => {
    if (!surveyQuestion.trim() || surveyOptions.some(o => !o.trim())) return;
    try {
      await createDocument("surveys", {
        question: surveyQuestion,
        options: surveyOptions.map(text => ({ text, votes: 0 })),
        creatorUid: user?.uid,
        totalVotes: 0,
        isFeatured: surveyFeatured,
      });
      setSurveyFeatured(false);
      setSurveyQuestion("");
      setSurveyOptions(["", ""]);
    } catch (err: any) {
      console.error("Survey creation failed:", err);
      toast(`Could not create survey: ${err?.message || "Unknown error"}`);
    }
  };

  // Roles (src/lib/roles.ts): admin from the admins collection or the founding
  // emails, owner from the companies they own, member otherwise.
  const ownedByUid = new Map<string, string[]>();
  for (const c of companies as any[]) {
    if (c.ownerUid) ownedByUid.set(c.ownerUid, [...(ownedByUid.get(c.ownerUid) || []), c.name || c.id]);
  }
  const adminUids = new Set((adminDocs as any[]).map((a) => a.id));
  const memberRole = (m: any): Role =>
    adminUids.has(m.id) || FOUNDING_ADMIN_EMAILS.includes(String(m.email || "").toLowerCase()) ? "admin"
    : ownedByUid.has(m.id) ? "owner" : "member";
  const roleCounts = { admin: 0, owner: 0, member: 0 } as Record<Role, number>;
  for (const m of members) roleCounts[memberRole(m)]++;
  const filteredMembers = members.filter(m => 
    (!accessFilter || m.status === "pending") && (roleFilter === "all" || memberRole(m) === roleFilter) && (!searchMember.trim() ||
    m.displayName?.toLowerCase().includes(searchMember.toLowerCase()) ||
    m.email?.toLowerCase().includes(searchMember.toLowerCase()) ||
    m.jobTitle?.toLowerCase().includes(searchMember.toLowerCase()))
  );

  const handleSeedCategories = async () => {
    if (!await confirmDialog(
      `Replace every category with the standard list of ${CATEGORY_SEED.length}?\n\n` +
      `This deletes all categories on the site, including any you added, and loads the standard ones. ` +
      `Companies keep theirs, but a category that is not in the standard list will stop showing.`
    )) return;
    setIsSeedingCats(true);
    try {
      // 1. Clear existing — fetch fresh (tab-independent), delete serially.
      //    Serial deletes avoid the rules-evaluation budget interaction that
      //    batched writes hit (isAdmin()'s exists() lookup per op).
      const existing = await getDocs(collection(db, "company_categories"));
      let cleared = 0;
      for (const d of existing.docs) {
        await deleteDoc(doc(db, "company_categories", d.id)); cleared++;
        if (cleared % 25 === 0) setSeedCatsProgress(`Removing ${cleared} of ${existing.size}`);
      }

      // 2. Seed with stable slug IDs (doc id === slug). Idempotent — safe to re-run.
      //    L1 nodes first so parents exist before children (cosmetic; Firestore
      //    does not enforce referential order, but keeps reads consistent mid-seed).
      const ordered = [...CATEGORY_SEED].sort((a, b) => a.level - b.level);
      let done = 0;
      const failures: { id: string; reason: string }[] = [];
      for (const node of ordered) {
        try {
          await setDoc(doc(db, "company_categories", node.id), {
            name: node.name, slug: node.slug, level: node.level,
            parentId: node.parentId, order: node.order, source: node.source,
            updatedAt: serverTimestamp(),
          });
          done++;
          if (done % 25 === 0) setSeedCatsProgress(`Adding ${done} of ${ordered.length}`);
        } catch (err: any) {
          failures.push({ id: node.id, reason: err?.code ? `${err.code}: ${err.message}` : (err?.message || String(err)) });
        }
      }
      if (failures.length > 0) {
        console.error("Category seed failures:", failures);
      }
      // Shown as a dialog that stays until OK: the seed runs for minutes, so a
      // 5-second toast was easy to miss.
      await noticeDialog(
        `Standard list loaded.\n\nRemoved ${cleared} old categor${cleared === 1 ? "y" : "ies"}, added ${done} of ${ordered.length}.` +
        (failures.length > 0
          ? `\n\n${failures.length} failed:\n` + failures.slice(0, 10).map(f => `${f.id}: ${f.reason}`).join("\n") +
            (failures.length > 10 ? `\n…and ${failures.length - 10} more (see console)` : "")
          : "")
      );
    } catch (err: any) {
      console.error("Category seed failed:", err);
      await noticeDialog(`Category seeding failed: ${err?.message || "Unknown error"}`);
    } finally {
      setIsSeedingCats(false);
      setSeedCatsProgress("");
    }
  };

  const handleCreateCategory = async () => {
    if (!newCategory.name) return;
    try {
      await createDocument("company_categories", {
        ...newCategory,
        order: categories.filter((c: any) => c.level === newCategory.level && c.parentId === newCategory.parentId).length,
        createdAt: serverTimestamp()
      });
      setNewCategory({ ...newCategory, name:"" });
    } catch (err: any) {
      console.error("Category creation failed:", err);
      toast(`Could not create category: ${err?.message || "Unknown error"}`);
    }
  };

  const handleDeleteCategory = async (cat: any) => {
    if (!await confirmDialog(`Delete "${cat.name}" and every category inside it? This can't be undone.`, { ok: "Delete", danger: true })) return;
    try {
      const descendantsToDelete: string[] = [];
      
      if (cat.level === 1) {
        // Find L2 children
        const l2Children = categories.filter((c: any) => c.parentId === cat.id);
        l2Children.forEach((l2: any) => {
          descendantsToDelete.push(l2.id);
          // Find L3 children of this L2
          const l3Children = categories.filter((c: any) => c.parentId === l2.id);
          l3Children.forEach((l3: any) => descendantsToDelete.push(l3.id));
        });
      } else if (cat.level === 2) {
        // Find L3 children
        const l3Children = categories.filter((c: any) => c.parentId === cat.id);
        l3Children.forEach((l3: any) => descendantsToDelete.push(l3.id));
      }

      // Delete descendants first
      for (const id of descendantsToDelete) {
        await removeDocument("company_categories", id);
      }
      // Finally delete the category itself
      await removeDocument("company_categories", cat.id);
    } catch (err: any) {
      console.error("Delete category error:", err);
      toast(`Could not delete the category: ${err?.message || "unknown error"}`, "error");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, field:"logo" |"heroImage" |"themeLogo" |"themeLogoDark" |"eventImage" |"eventLogo") => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("Choose an image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast(`Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 10 MB.`);
      return;
    }
    // Upload to Firebase Storage and store only the download URL in Firestore.
    // (Previously this base64-encoded the file straight into the document,
    //  which broke on anything bigger than a tiny thumbnail.)
    try {
      if (field === "themeLogo" || field === "themeLogoDark") setIsLogoUploading(true);
      if (field === "eventImage") setIsEventUploading(true);
      if (field === "eventLogo") setIsEventLogoUploading(true);

      const folder = (field === "themeLogo" || field === "themeLogoDark") ? "logos"
                   : (field === "eventImage" || field === "eventLogo") ? "events"
                   : "companies";
      const url = await uploadImage(file, { folder });

      if (field === "themeLogo") {
        setThemeData(prev => ({ ...prev, logoUrl: url }));
      } else if (field === "themeLogoDark") {
        setThemeData(prev => ({ ...prev, logoUrlDark: url }));
      } else if (field === "eventImage") {
        setEventData(prev => ({ ...prev, imageUrl: url }));
      } else if (field === "eventLogo") {
        setEventData(prev => ({ ...prev, logoUrl: url }));
      } else {
        setNewCompany(prev => ({ ...prev, [field]: url }));
      }
    } catch (err: any) {
      console.error("Image upload error:", err);
      toast(`Could not upload image: ${err?.message || err}`);
    } finally {
      if (field === "themeLogo" || field === "themeLogoDark") setIsLogoUploading(false);
      if (field === "eventImage") setIsEventUploading(false);
      if (field === "eventLogo") setIsEventLogoUploading(false);
    }
  };

  const handleCreateCompany = async () => {
    const slug = (editingCompanyId || newCompany.slug || slugifyName(newCompany.name)).trim();
    if (!newCompany.name.trim() || !newCompany.country.trim()) {
      toast("Company name and country are required.");
      return;
    }
    if (!editingCompanyId && !SLUG_RE.test(slug)) {
      toast("The slug may use only lower-case letters, digits and single hyphens.");
      return;
    }

    // Company page fields (T3 §13, decided 27 Nov 2026). Registration details,
    // email and phone go to the admin-only store below, never here.
    const toNum = (v: any) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
    const payload: any = {
      slug,
      name: newCompany.name.trim(),
      description: (newCompany.description || "").trim(),
      country: newCompany.country.trim(),
      countryCode: (newCompany.countryCode || "").trim().toUpperCase(),
      hqCity: (newCompany.hqCity || "").trim(),
      hqState: (newCompany.hqState || "").trim(),
      logo: newCompany.logo || "",
      heroImage: newCompany.heroImage || "",
      website: (newCompany.website || "").trim(),
      linkedin: (newCompany.linkedin || "").trim(),
      categoryIds: newCompany.categoryIds,
      allCategoryIds: getAncestorAndSelfIds(newCompany.categoryIds),
      companyTypes: newCompany.companyTypes,
      stockist: !!newCompany.stockist,
      aliases: textToList(newCompany.aliases),
      formerNames: textToList(newCompany.formerNames),
      brands: textToList(newCompany.brands),
      parentSlug: (newCompany.parentSlug || "").trim(),
      parentName: (newCompany.parentName || "").trim(),
      parentRelationship: newCompany.parentSlug || newCompany.parentName ? (newCompany.parentRelationship || "subsidiary") : "",
      twiId: toNum(newCompany.twiId),
      tbCompanyId: (newCompany.tbCompanyId || "").trim(),
      sources: newCompany.sources,
      registryVerified: !!newCompany.registryVerified,
      externalDirectoryUrl: (newCompany.externalDirectoryUrl || "").trim(),
      externalDirectoryName: (newCompany.externalDirectoryName || "").trim(),
      isFeatured: !!newCompany.isFeatured,
      products: Array.isArray(newCompany.products) ? newCompany.products : [],
      // NOTE: locations intentionally excluded — they live in the
      // companies/{id}/locations subcollection now, written separately below.
      updatedAt: serverTimestamp(),
    };

    if (newLocation.name.trim() && !await confirmDialog(`The location "${newLocation.name}" is not in the list yet, so it won't be saved. Save the company without it?`, { ok: "Save without it" })) return;

    try {
      let companyDocId: string;
      if (editingCompanyId) {
        // Drop the fields the T3 schema retired.
        await updateDocument("companies", editingCompanyId, {
          ...payload,
          aboutUs: deleteField(), address: deleteField(), socialLinks: deleteField(),
          categoryId: deleteField(), subCategoryId: deleteField(), tier3CategoryId: deleteField(),
        });
        companyDocId = editingCompanyId;
      } else {
        // Document id = slug, the shared key across the three apps.
        const ref = doc(db, "companies", slug);
        if ((await getDoc(ref)).exists()) {
          toast(`A company with the slug "${slug}" already exists.`);
          return;
        }
        await setDoc(ref, { ...payload, isClaimed: false, ownerUid: "", createdAt: serverTimestamp() });
        companyDocId = slug;
        // If a later step fails, pressing Save again carries on with this company.
        setEditingCompanyId(slug);
        syncSearch("companies", slug);
      }

      // Admin-only store.
      const priv: any = {};
      for (const [k, v] of Object.entries(companyPrivate)) priv[k] = k === "sectors" ? textToList(String(v)) : String(v || "").trim();
      await setDoc(doc(db, "companies", companyDocId, "private", "admin"), { ...priv, updatedAt: serverTimestamp() }, { merge: true });

      // Write each location in the form's local list to its own subcollection
      // doc. Entries carried forward from handleEditCompany already have a
      // real `id` (update in place, descriptive fields only — never touch
      // ownership fields here); entries added fresh in this session don't,
      // and get a deterministic id from the TankBazaar link or the location type.
      // Deleting a saved location is removeLocation, above.
      const slugify = (s: string) => s.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
      const usedIds = new Set<string>(newCompany.locations.filter((l: any) => l.id).map((l: any) => l.id));
      for (const loc of newCompany.locations) {
        const descriptiveFields = {
          name: loc.name, type: normaliseLocationType(loc.type), address: loc.address || "",
          city: loc.city || "", state: loc.state || "",
          country: loc.country || payload.country, // The company's code only fits a location in the same country.
          countryCode: loc.countryCode || (!loc.country || loc.country === payload.country ? payload.countryCode : ""),
          lat: toNum(loc.lat), lng: toNum(loc.lng), role: loc.role || "",
          externalUrl: loc.externalUrl || "", facilityClass: loc.facilityClass || [],
          processType: loc.processType || [], primaryClass: loc.primaryClass || "",
          googlePlaceId: loc.googlePlaceId || "",
        };
        if (loc.id) {
          await setDoc(doc(db, "companies", companyDocId, "locations", loc.id), { ...descriptiveFields, updatedAt: serverTimestamp() }, { merge: true });
        } else {
          let locId = stableLocationDocId(loc.externalUrl) || slugify(loc.type || loc.name || "location");
          while (usedIds.has(locId)) locId = `${locId}-${Date.now().toString(36)}`;
          usedIds.add(locId);
          await setDoc(doc(db, "companies", companyDocId, "locations", locId), {
            ...descriptiveFields,
            ownerUid: null, ownerSource: null, assignedBy: null, assignedAt: null,
            createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          });
        }
      }

      setNewCompany({ ...EMPTY_COMPANY });
      setCompanyPrivate({ ...EMPTY_PRIVATE });
      setEditingCompanyId(null);
      setNewLocation({ ...EMPTY_LOCATION }); setEditingLocation(null);
      setCompanySection("list");
      toast(`${payload.name} saved.`, "success");
    } catch (err: any) {
      console.error("Company save failed:", err);
      toast(`Company save failed: ${err?.message ||"Unknown error"}`);
    }
  };

  // Puts a location back into the boxes above the list. It keeps its id, so
  // saving changes the same record.
  const editLocation = async (i: number) => {
    if (newLocation.name.trim() && !await confirmDialog(`Replace what you typed for "${newLocation.name}"?`)) return;
    const loc = (newCompany.locations as any[])[i];
    setNewLocation({ ...EMPTY_LOCATION, ...loc });
    setEditingLocation(i);
  };

  // A saved location is deleted straight away; one not saved yet only leaves the list.
  const removeLocation = async (i: number) => {
    const loc = (newCompany.locations as any[])[i];
    if (loc.id && editingCompanyId) {
      const owned = loc.ownerUid ? " A member manages this location and will lose it." : "";
      if (!await confirmDialog(`Delete "${loc.name}" from ${newCompany.name}?${owned} This can't be undone.`, { ok: "Delete", danger: true })) return;
      try {
        await deleteDoc(doc(db, "companies", editingCompanyId, "locations", loc.id));
        syncSearch("companies", editingCompanyId);
        toast(`${loc.name} deleted.`, "success");
      } catch (err: any) {
        toast(`Could not delete the location: ${err?.message || "unknown error"}`, "error");
        return;
      }
    }
    setNewCompany((c) => ({ ...c, locations: (c.locations as any[]).filter((l) => l !== loc) }));
    if (editingLocation !== null) { setEditingLocation(null); setNewLocation({ ...EMPTY_LOCATION }); }
  };

const handleEditCompany = async (company: any) => {
  // Locations no longer live on the company doc — fetch them from their own
  // subcollection. Each fetched location carries its real doc `id` forward
  // so a later save updates it in place instead of creating a duplicate.
  // If either read fails the form stays closed: saving blank fields would erase
  // the stored details (26 Dec 2026).
  let existingLocations: any[] = [];
  let priv: any = {};
  try {
    const [locsSnap, ps] = await Promise.all([
      getDocs(collection(db, "companies", company.id, "locations")),
      getDoc(doc(db, "companies", company.id, "private", "admin")),
    ]);
    existingLocations = locsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (ps.exists()) priv = ps.data();
  } catch (err) {
    console.error("Failed to load the company's private details or locations:", err);
    toast(`${company.name || "This company"} could not be opened: its private details did not load. Nothing was changed. Try again.`, "error");
    return;
  }
  setCompanyPrivate({
    ...EMPTY_PRIVATE,
    ...Object.fromEntries(Object.keys(EMPTY_PRIVATE).map((k) => [k, k === "sectors" ? listToText(priv[k]) : (priv[k] ?? "")])),
  } as any);
  setNewCompany({
    ...EMPTY_COMPANY,
    slug: company.id,
    name: company.name || "",
    description: companyDescription(company),
    country: companyCountry(company),
    countryCode: company.countryCode || "",
    hqCity: company.hqCity || "",
    hqState: company.hqState || "",
    logo: company.logo || "",
    heroImage: company.heroImage || "",
    website: company.website || "",
    linkedin: companyLinkedin(company),
    categoryIds: company.categoryIds?.length ? company.categoryIds : [company.categoryId].filter(Boolean),
    companyTypes: company.companyTypes || [],
    stockist: !!company.stockist,
    aliases: listToText(company.aliases),
    formerNames: listToText(company.formerNames),
    brands: listToText(company.brands),
    parentSlug: company.parentSlug || "",
    parentName: company.parentName || "",
    parentRelationship: company.parentRelationship || "",
    twiId: company.twiId != null ? String(company.twiId) : "",
    tbCompanyId: company.tbCompanyId || "",
    sources: company.sources || [],
    registryVerified: !!company.registryVerified,
    externalDirectoryUrl: company.externalDirectoryUrl || "",
    externalDirectoryName: company.externalDirectoryName || "",
    isFeatured: !!company.isFeatured,
    products: company.products || [],
    locations: existingLocations.map((l: any) => ({ ...EMPTY_LOCATION, ...l, lat: l.lat ?? "", lng: l.lng ?? "" })),
  } as any);
  setEditingCompanyId(company.id);
  setNewLocation({ ...EMPTY_LOCATION }); setEditingLocation(null);
  setCompanySection("form");
  window.scrollTo({ top: 0, behavior: 'smooth' });
};


  const handleResolveClaim = async (claim: any, approve: boolean) => {
    const company = (companies as any[]).find((c) => c.id === claim.companyId);
    const companyName = company?.name || claim.companyId;
    if (approve) {
      try {
        // Read again, so the owner shown is the current one.
        const now: any = (await getDoc(doc(db, "companies", claim.companyId))).data();
        if (!now) { toast("That company no longer exists."); return; }
        let warning = "";
        if (now.ownerUid && now.ownerUid !== claim.userUid) {
          const owner: any = (await getDoc(doc(db, "users", now.ownerUid))).data();
          warning = `\n\n${companyName} already has an owner: ${owner?.displayName || now.ownerUid}. Approving removes their access.`;
        }
        const check = claim.checkedByServer !== true ? "\n\nThis claim is from before the server checked emails. Confirm the person another way."
          : claim.emailDomainMatches === true ? "" : "\n\nTheir email does not match the company's website. Confirm the person another way.";
        if (!await confirmDialog(`Make ${claim.userName} (${claim.userEmail}) the owner of ${companyName}?${warning}${check}`)) return;
      } catch (err: any) {
        toast(`The company could not be checked, so nothing was changed: ${err?.message || "Unknown error"}`, "error");
        return;
      }
    } else if (!await confirmDialog(`Reject the claim by ${claim.userName} for ${companyName}?`)) return;
    try {
      if (approve) {
        // The claimant becomes the company owner (role "owner"). One owner per
        // company, so any other pending claim for it is declined.
        await updateDocument("companies", claim.companyId, {
          ownerUid: claim.userUid,
          isClaimed: true,
          status: "approved",
          ownerSource: "claim",
          assignedBy: user?.uid || null,
          assignedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        await updateDocument("company_claims", claim.id, { status:"approved", resolvedBy: user?.uid || null, resolvedAt: serverTimestamp() });
        for (const other of claims.filter((c: any) => c.id !== claim.id && c.companyId === claim.companyId && c.status === "pending")) {
          await updateDocument("company_claims", other.id, { status: "rejected", resolvedBy: user?.uid || null, resolvedAt: serverTimestamp(), note: "Another claim for this company was approved." });
          notify({ event: "claim", claimId: other.id });
        }
        notify({ event: "claim", claimId: claim.id });
        toast("Claim approved. The claimant is now the company owner.", "success");
      } else {
        await updateDocument("company_claims", claim.id, { status:"rejected", resolvedBy: user?.uid || null, resolvedAt: serverTimestamp() });
        notify({ event: "claim", claimId: claim.id });
      }
    } catch (err: any) {
      console.error("Claim resolution failed:", err);
      toast(`Could not ${approve ? "approve" : "reject"} the claim: ${err?.message || "Unknown error"}`);
    }
  };

  // Jobs tab handlers
  const handleToggleJobStatus = async (job: any) => {
    const newStatus = job.status === "open" ? "closed" : "open";
    try {
      await updateDocument("jobs", job.id, { status: newStatus, updatedAt: serverTimestamp() });
    } catch (err: any) {
      console.error("Job status update failed:", err);
      toast(`Could not update job status: ${err?.message || "Unknown error"}`);
    }
  };

  const handleDeleteJob = async (job: any) => {
    if (!await confirmDialog(`Delete "${job.title}" from ${job.companyName}? This cannot be undone.`)) return;
    try {
      await removeDocument("jobs", job.id);
      if (matchingJob?.id === job.id) setMatchingJob(null);
    } catch (err: any) {
      console.error("Job delete failed:", err);
      toast(`Could not delete job: ${err?.message || "Unknown error"}`);
    }
  };

  const handleCreateMatch = async () => {
    if (!matchingJob || !confirmMatchResume || isCreatingMatch) return;
    setIsCreatingMatch(true);
    try {
      const match = await createDocument("job_matches", {
        jobId: matchingJob.id,
        jobTitle: matchingJob.title,
        companyId: matchingJob.companyId || "",
        companyName: matchingJob.companyName,
        companyOwnerUid: matchingJob.creatorUid,
        resumeId: confirmMatchResume.id,
        userUid: confirmMatchResume.userUid,
        userName: confirmMatchResume.fullName,
        status: "suggested",
        adminUid: user?.uid,
        adminNote: matchNote.trim() || null,
        score: scoreMatch(matchingJob, confirmMatchResume, matchWeights).total,
        createdAt: serverTimestamp(),
      });
      // Every matched candidate is told (decided 12 Dec 2026).
      if (match) notify({ event: "match", matchId: match.id });
      setConfirmMatchResume(null);
      setMatchNote("");
    } catch (err: any) {
      console.error("Match creation failed:", err);
      toast(`Could not create match: ${err?.message || "Unknown error"}`);
    } finally {
      setIsCreatingMatch(false);
    }
  };

  const handleRemoveMatch = async (matchId: string) => {
    if (!await confirmDialog("Remove this match suggestion?")) return;
    try {
      await removeDocument("job_matches", matchId);
    } catch (err: any) {
      console.error("Match removal failed:", err);
      toast(`Could not remove match: ${err?.message || "Unknown error"}`);
    }
  };

  // Taxonomy tab handlers
  const TAX_PREFIX: Record<string, string> = { industry: "ind", vertical: "vert", domain: "dom", family: "fam", role: "role", standard: "std", competency: "comp", certification: "cert", equipment: "equip" };

  const handleSeedTaxonomy = async () => {
    if (!await confirmDialog(`Load ${TAXONOMY_SEED.length} words from the standard list?\n\nYour changes to standard words are overwritten. Words you added yourself stay.`)) return;
    setIsSeedingTax(true);
    try {
      // Individual setDoc calls (not writeBatch): batched writes share a hard
      // ~20-document-access budget for rules evaluation, and isAdmin()'s
      // exists() lookup per operation can blow that limit on large batches.
      // Per-doc writes each get their own budget. Stable slug IDs keep this
      // idempotent — safe to re-run.
      let done = 0;
      const failures: { id: string; reason: string }[] = [];
      // Fully serial writes: one setDoc at a time. Removes any concurrency /
      // rules-evaluation-budget interaction as a variable, and lets us report
      // exactly which node fails and why without parallel noise.
      for (const node of TAXONOMY_SEED) {
        try {
          await setDoc(doc(db, "taxonomy", (node as any).id), { ...node, updatedAt: serverTimestamp() });
          done++;
        } catch (err: any) {
          failures.push({ id: (node as any).id, reason: err?.code ? `${err.code}: ${err.message}` : (err?.message || String(err)) });
        }
      }
      if (failures.length > 0) {
        console.error("Taxonomy seed failures:", failures);
      }
      toast(
        `Loaded ${done} words.` +
        (failures.length > 0
          ? `\n\n${failures.length} failed:\n` + failures.slice(0, 10).map(f => `${f.id}: ${f.reason}`).join("\n") +
            (failures.length > 10 ? `\n…and ${failures.length - 10} more (see console)` : "")
          : "")
      );
    } catch (err: any) {
      console.error("Taxonomy seed failed:", err);
      toast(`Loading stopped: ${err?.message || "Unknown error"}`);
    } finally {
      setIsSeedingTax(false);
    }
  };

  const handleAddTaxNode = async () => {
    if (!newTaxNode.name.trim()) return;
    const slugify = (s: string) => s.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
    let id = `${TAX_PREFIX[taxType]}-${slugify(newTaxNode.name)}`;
    if (taxonomyNodes.some((n: any) => n.id === id)) id = `${id}-${Date.now().toString(36)}`;
    const level = newTaxNode.parentId ? 2 : 1;
    const siblings = taxonomyNodes.filter((n: any) => n.type === taxType && (n.parentId || "") === (newTaxNode.parentId || ""));
    try {
      await setDoc(doc(db, "taxonomy", id), {
        id,
        type: taxType,
        name: newTaxNode.name.trim(),
        parentId: newTaxNode.parentId || null,
        level,
        aliases: newTaxNode.aliases.split(",").map(a => a.trim()).filter(Boolean),
        order: siblings.length,
        updatedAt: serverTimestamp(),
      });
      setNewTaxNode({ name: "", parentId: "", aliases: "" });
    } catch (err: any) {
      console.error("Taxonomy node create failed:", err);
      toast(`Could not add node: ${err?.message || "Unknown error"}`);
    }
  };

  const handleSaveTaxNode = async () => {
    if (!editingTaxNode?.name?.trim()) return;
    try {
      await updateDocument("taxonomy", editingTaxNode.id, {
        name: editingTaxNode.name.trim(),
        aliases: (typeof editingTaxNode.aliases === "string"
          ? editingTaxNode.aliases.split(",").map((a: string) => a.trim()).filter(Boolean)
          : editingTaxNode.aliases) || [],
        updatedAt: serverTimestamp(),
      });
      setEditingTaxNode(null);
    } catch (err: any) {
      console.error("Taxonomy node update failed:", err);
      toast(`Could not save node: ${err?.message || "Unknown error"}`);
    }
  };

  const handleDeleteTaxNode = async (node: any) => {
    const children = taxonomyNodes.filter((n: any) => n.parentId === node.id);
    if (children.length > 0) {
      toast(`"${node.name}" has ${children.length} ${children.length > 1 ? "entries" : "entry"} inside it. Delete or move ${children.length > 1 ? "them" : "it"} first.`);
      return;
    }
    if (!await confirmDialog(`Delete "${node.name}" (${node.id})?\n\nRésumés and jobs that use it will lose the label. Renaming is usually safer.`)) return;
    try {
      await deleteDoc(doc(db, "taxonomy", node.id));
    } catch (err: any) {
      console.error("Taxonomy node delete failed:", err);
      toast(`Could not delete node: ${err?.message || "Unknown error"}`);
    }
  };

  // Analytics Helpers
  const getGrowthData = (data: any[], days: number = 7) => {
    const result = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = subDays(new Date(), i);
      const dayStart = startOfDay(date);
      const dayEnd = endOfDay(date);
      
      const count = data.filter(item => {
        if (!item.createdAt?.seconds) return false;
        const itemDate = new Date(item.createdAt.seconds * 1000);
        return isWithinInterval(itemDate, { start: dayStart, end: dayEnd });
      }).length;

      result.push({
        name: format(date, "MMM dd"),
        count
      });
    }
    return result;
  };

  const getDistribution = (data: any[], key: string) => {
    const counts: { [key: string]: number } = {};
    data.forEach(item => {
      const val = item[key] ||"Unspecified";
      counts[val] = (counts[val] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  };

  const userGrowth = getGrowthData(members, 14);
  // Companies hold their categories in categoryIds; the first is the main one.
  const companyDistribution = getDistribution(companies.map((c: any) => ({ main: c.categoryIds?.[0] || c.categoryId })).filter((c) => c.main), "main")
    .map((x) => ({ id: x.name, value: x.value, name: categories.find((c: any) => c.id === x.name)?.name || x.name }));

  const waiting: Partial<Record<Tab, number>> = {
    members: pendingMembers.length, companies: pendingClaims.length, groups: pendingGroups.length, moderation: pendingReports.length,
  };
  const latest = [
    { type: "New member", name: members[0]?.displayName, time: members[0]?.createdAt, icon: Users, tab: "members" as Tab },
    { type: "New company page", name: newestCompany?.name, time: newestCompany?.createdAt, icon: Building2, tab: "companies" as Tab },
    { type: "News story", name: recentNews[0]?.title, time: recentNews[0]?.createdAt, icon: Globe, tab: "news" as Tab },
  ].filter((x) => x.name);
  const chartTip = { borderRadius: 12, border: "1px solid var(--border-main)", background: "var(--bg-card)", color: "var(--text-heading)", fontSize: 13 };
  const chartTick = { fill: "var(--text-soft)", fontSize: 12 };

  return (
    <div className="min-h-screen bg-bg-main">
      <div className="page-frame py-6 md:py-8 lg:grid lg:grid-cols-[196px_minmax(0,1fr)] lg:gap-8 lg:items-start">
        <aside className="lg:sticky lg:top-24">
          <h1 className="font-display text-2xl text-text-heading mb-4">Admin panel</h1>
          {/* Phones and tablets: one list to pick from. */}
          <div className="lg:hidden mb-6">
            <Field label="Section">
              <select value={activeTab} onChange={(e) => openTab(e.target.value as Tab)}>
                {TAB_GROUPS.map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.tabs.map((t) => <option key={t.id} value={t.id}>{t.label}{waiting[t.id] ? ` (${waiting[t.id]} waiting)` : ""}</option>)}
                  </optgroup>
                ))}
              </select>
            </Field>
          </div>
          <nav aria-label="Admin sections" className="hidden lg:block space-y-4">
            {TAB_GROUPS.map((g) => (
              <div key={g.name}>
                <p className="px-3 mb-1 text-[12px] font-medium text-text-soft">{g.name}</p>
                {g.tabs.map((t) => (
                  <button key={t.id} type="button" data-admin-tab={t.id} onClick={() => openTab(t.id)} aria-current={activeTab === t.id ? "page" : undefined}
                    className={`w-full min-h-9 px-3 flex items-center gap-2.5 rounded-lg text-[14px] font-medium text-left transition-colors ${activeTab === t.id ? "bg-primary/10 text-primary" : "text-text-body hover:bg-bg-card hover:text-text-heading"}`}>
                    <t.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span className="flex-1">{t.label}</span>
                    {!!waiting[t.id] && <span aria-label={`${waiting[t.id]} waiting`} className="min-w-5 h-5 px-1.5 rounded-full bg-rust/10 text-rust text-[12px] tabular-nums flex items-center justify-center">{waiting[t.id]}</span>}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0">
      <AnimatePresence mode="wait">
        {activeTab === "analytics" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="analytics" className="space-y-6">
            <ServerCheck />
            <section className={`${adminCard} p-5 md:p-6`}>
              <AdminHead title="Waiting for you" />
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
                {([
                  ["moderation", "Open complaints", Shield, () => openTab("moderation")],
                  ["members", "Members to approve", Users, () => { setAccessFilter(true); setRoleFilter("all"); openTab("members"); }],
                  ["companies", "Company claims", Building2, () => { setCompanySection("claims"); openTab("companies"); }],
                  ["groups", "Groups to approve", Users, () => openTab("groups")],
                ] as [Tab, string, any, () => void][]).map(([id, label, Icon, go]) => (
                  <button key={id} type="button" onClick={go} className={`text-left p-4 rounded-xl border transition-colors ${waiting[id] ? "border-rust/40 bg-rust/5 hover:border-rust" : "border-border-main hover:border-text-heading"}`}>
                    <span className="flex items-center justify-between">
                      <span className={`font-display text-2xl tabular-nums ${waiting[id] ? "text-rust" : "text-text-heading"}`}>{waiting[id]}</span>
                      <Icon className="w-4 h-4 text-text-soft" strokeWidth={1.75} />
                    </span>
                    <span className="block text-[14px] text-text-body mt-1">{label}</span>
                  </button>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {([["members", "Members", members.length], ["companies", "Companies", companies.length], ["news", "News stories", recentNews.length], ["events", "Events", events.length]] as [Tab, string, number][]).map(([id, label, value]) => (
                <button key={id} type="button" onClick={() => openTab(id)} className={`${adminCard} p-4 text-left hover:border-text-heading transition-colors`}>
                  <span className="block text-[14px] text-text-body">{label}</span>
                  <span className="block font-display text-2xl text-text-heading tabular-nums mt-1">{value.toLocaleString("en-IN")}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <section className={`${adminCard} p-5 md:p-6 min-w-0`}>
                <AdminHead title="New members" text="Sign-ups in the last 14 days" />
                <div className="h-[240px] mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={userGrowth} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border-main)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={chartTick} minTickGap={24} />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={chartTick} />
                      <Tooltip contentStyle={chartTip} />
                      <Area type="monotone" name="Sign-ups" dataKey="count" stroke="var(--accent-brand)" strokeWidth={2} fill="var(--accent-brand)" fillOpacity={0.1} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section className={`${adminCard} p-5 md:p-6 min-w-0`}>
                <AdminHead title="Top categories" text="Companies in the five largest categories" />
                {companyDistribution.length === 0 ? <p className="text-[14px] text-text-body mt-6">No companies have a category yet.</p> : (
                  <ul className="mt-5 space-y-4">
                    {companyDistribution.map((c) => (
                      <li key={c.id}>
                        <div className="flex justify-between gap-3 text-[14px]"><span className="text-text-heading truncate">{c.name}</span><span className="text-text-body tabular-nums">{c.value.toLocaleString("en-IN")}</span></div>
                        <div className="h-2 mt-1.5 rounded-full bg-bg-main overflow-hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${(c.value / companyDistribution[0].value) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {latest.length > 0 && (
              <section className={`${adminCard} p-5 md:p-6`}>
                <AdminHead title="Latest" />
                <ul className="mt-3 divide-y divide-border-main">
                  {latest.map((item) => (
                    <li key={item.tab}>
                      <button type="button" onClick={() => openTab(item.tab)} className="w-full min-h-11 py-3 flex items-center gap-3 text-left group">
                        <item.icon className="w-4 h-4 shrink-0 text-text-soft" strokeWidth={1.75} />
                        <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium text-text-heading truncate group-hover:underline">{item.name}</span><span className="block text-[13px] text-text-body">{item.type}</span></span>
                        <span className="text-[13px] text-text-body tabular-nums">{item.time?.seconds ? format(item.time.seconds * 1000, "d MMM") : ""}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </motion.div>
        )}
        {activeTab === "resumes" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="resumes" className="space-y-5">
            <AdminHead title="Résumés" text="Every résumé on the site, by field of work and role.">
              <div className="grid grid-cols-2 gap-3 max-sm:w-full">
                <Field label="Field of work">
                  <select value={resumeFilter.taxDomainId} onChange={(e) => setResumeFilter({ ...resumeFilter, taxDomainId: e.target.value })}>
                    <option value="">All</option>
                    {taxonomyNodes.filter((c: any) => c.type === "domain" && !c.parentId).sort((a: any, b: any) => a.name.localeCompare(b.name)).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Role">
                  <select value={resumeFilter.taxRole} onChange={(e) => setResumeFilter({ ...resumeFilter, taxRole: e.target.value })}>
                    <option value="">All</option>
                    {taxonomyNodes.filter((c: any) => c.type === "role").sort((a: any, b: any) => a.name.localeCompare(b.name)).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              </div>
            </AdminHead>
            {(() => {
              const shown = resumes.filter((r) => (!resumeFilter.taxDomainId || r.taxDomainId === resumeFilter.taxDomainId) && (!resumeFilter.taxRole || r.taxRole === resumeFilter.taxRole));
              if (loadingResumes) return <p className="text-[14px] text-text-body">Loading résumés…</p>;
              if (!shown.length) return <EmptyState icon={FileText} title={resumes.length ? "No résumés match" : "No résumés yet"} text={resumes.length ? "Choose another field of work or role." : "Résumés appear here once members add them."} />;
              const node = (id: string) => taxonomyNodes.find((n: any) => n.id === id)?.name;
              return (
                <ul className={`${adminCard} divide-y divide-border-main`}>
                  {shown.map((r: any) => (
                    <li key={r.id} className="px-4 py-3 flex items-center gap-3">
                      <span className="w-10 h-10 shrink-0 rounded-full bg-primary/10 text-primary text-[14px] font-medium overflow-hidden flex items-center justify-center">
                        {r.photoUrl ? <img src={r.photoUrl} alt="" className="w-full h-full object-cover" /> : (r.fullName || "?").charAt(0)}
                      </span>
                      <div className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:gap-4 sm:items-center">
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-text-heading truncate">{r.fullName}</p>
                          <p className="text-[13px] text-text-body truncate">{r.jobTitle || r.currentJob?.title || "No job title"}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13px] text-text-body truncate">{[node(r.taxRole), node(r.taxDomainId)].filter(Boolean).join(", ") || r.categoryName || "No role chosen"}</p>
                          <p className={`text-[13px] flex items-center gap-1.5 ${r.isLocked ? "text-text-body" : "text-accent"}`}>
                            {r.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />} {r.isLocked ? "Not open to matches" : "Open to matches"}
                          </p>
                        </div>
                      </div>
                      <IconButton icon={Trash2} danger label={`Delete ${r.fullName || "this"} résumé`} onClick={async () => {
                        if (!await confirmDialog(`Delete ${r.fullName || "this member"}'s résumé? This can't be undone.`, { ok: "Delete", danger: true })) return;
                        try {
                          // The private details document is not deleted with its parent.
                          await deleteDoc(doc(db, "resumes", r.id, "private", "details")).catch(() => {});
                          await removeDocument("resumes", r.id);
                        } catch (err: any) {
                          toast(`Could not delete the résumé: ${err?.message || "unknown error"}`, "error");
                        }
                      }} />
                    </li>
                  ))}
                </ul>
              );
            })()}
          </motion.div>
        )}

        {activeTab === "companies" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="companies" className="space-y-6">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Company sections">
              {([["list", "All companies"], ["form", editingCompanyId ? "Edit company" : "Add a company"], ["claims", `Claims${pendingClaims.length ? ` (${pendingClaims.length})` : ""}`], ["categories", "Categories"], ["data", "Load and back up"]] as [CompanySection, string][]).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={companySection === id} onClick={() => setCompanySection(id)}
                  className={`min-h-11 lg:min-h-9 px-4 rounded-full border text-[14px] font-medium transition-colors ${companySection === id ? "btn-flat bg-primary text-white border-primary" : "bg-bg-card border-border-main text-text-body hover:text-text-heading hover:border-text-heading"}`}>
                  {label}
                </button>
              ))}
            </div>

            {/* Every section stays on the page, only hidden, so a load or a half-filled form is never lost by looking elsewhere. */}
            <div hidden={companySection !== "data"} className="space-y-6">
              <TwiSeedTool onBusy={setLoadingRoster} />
              <CompanyDataTools onBusy={setLoadingRoster} />
              <SearchIndexTool />
            </div>
            <div hidden={companySection !== "categories"}>
            <div className={`${adminCard} p-5 md:p-6`}>
              <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
                <h2 className="font-display text-xl text-text-heading">Categories</h2>
                <button
                  onClick={handleSeedCategories}
                  disabled={isSeedingCats}
                  className={btnQuiet}
                >
                  {isSeedingCats ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                  {isSeedingCats ? (seedCatsProgress || "Starting…") : `Replace with the standard list (${CATEGORY_SEED.length})`}
                </button>
              </div>
              <p className="text-[14px] text-text-body mb-1 max-w-2xl">Used by companies, jobs, events and forums. They must match TankWorldIndia, so change both together.</p>
              {/* Live source breakdown — reads the actual company_categories collection in
                  Firestore (the `categories` hook above), not just the local CATEGORY_SEED file.
                  This is the actual check for whether a seed run carried the `source` field:
                  if this shows "0 TWI · 0 TankBazaar" after seeding, the write payload dropped
                  the field (see handleSeedCategories) even though every node in categorySeed.ts
                  has it. */}
              <p className="text-[13px] text-text-body mb-6">
                {categories.length} on the site: {categories.filter((x: any) => x.source === "TWI").length} from TankWorldIndia, {categories.filter((x: any) => x.source === "TankBazaar").length} from TankBazaar{categories.some((x: any) => !x.source) && <span className="text-rust">, {categories.filter((x: any) => !x.source).length} with no source</span>}.
              </p>
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                {[1, 2, 3].map((level) => (
                  <div key={level} className="space-y-4">
                    <p className="text-[14px] font-medium text-text-heading">{level === 1 ? "Main categories" : level === 2 ? "Sub-categories" : "Third level"}</p>
                    {level > 1 && (
                      <Field label={level === 2 ? "Main category" : "Sub-category"}>
                        <select 
                        value={newCategory.parentId} 
                        onChange={(e) => setNewCategory({ ...newCategory, parentId: e.target.value, level })}
                      >
                        <option value="">Choose one</option>
                        {categories.filter((c: any) => c.level === level - 1).map((c: any) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      </Field>
                    )}
                    <div className="flex gap-2">
                      <Field label="Add a category" className="flex-1">
                        <input 
                       
                        value={newCategory.level === level ? newCategory.name : ""}
                        onChange={(e) => setNewCategory({ name: e.target.value, level, parentId: level === 1 ? "" : newCategory.parentId })}
                      />
                      </Field>
                      <button 
                        onClick={handleCreateCategory}
                        disabled={newCategory.level !== level || !newCategory.name || (level > 1 && !newCategory.parentId)}
                        aria-label="Add" className="w-12 shrink-0 inline-flex items-center justify-center bg-primary text-white rounded-xl hover:brightness-110 disabled:opacity-50"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto space-y-1 pr-1">
                      {categories.filter((c: any) => c.level === level && (level === 1 || c.parentId === newCategory.parentId)).map((cat: any) => (
                        <div key={cat.id} className="flex items-center justify-between pl-3 pr-1 bg-bg-main rounded-lg text-[14px] text-text-heading">
                          <span className="truncate pr-2">{cat.name}</span>
                          <IconButton icon={Trash2} danger label={`Delete ${cat.name}`} onClick={() => handleDeleteCategory(cat)} />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>
            <div hidden={companySection !== "form"}>
            <div className={`${adminCard} p-5 md:p-6`}>
              <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
                <h2 className="font-display text-xl text-text-heading">{editingCompanyId ? `Edit ${newCompany.name || "company"}` : "Add a company"}</h2>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div>
                    <Field label="Company name">
                      <input 
                      value={newCompany.name}
                      onChange={(e) => setNewCompany({...newCompany, name: e.target.value, ...(editingCompanyId ? {} : { slug: slugifyName(e.target.value) })})}
                    />
                    </Field>
                  </div>
                  <div>
                    <Field label="Page address" hint="Can't be changed once saved.">
                      <input
                      value={newCompany.slug}
                      disabled={!!editingCompanyId}
                      onChange={(e) => setNewCompany({...newCompany, slug: e.target.value.trim().toLowerCase()})}
                      placeholder="larsen-and-toubro-limited"
                    />
                    </Field>
                  </div>
                  <div>
                    <Field label="Description">
                      <textarea
                      value={newCompany.description}
                      onChange={(e) => setNewCompany({...newCompany, description: e.target.value})} className="h-32"
                    />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Field label="Country">
                        <input
                        value={newCompany.country as any}
                        onChange={(e) => setNewCompany({...newCompany, country: e.target.value})}
                        placeholder="India"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Country code">
                        <input
                        value={newCompany.countryCode as any}
                        onChange={(e) => setNewCompany({...newCompany, countryCode: e.target.value})}
                        placeholder="IN"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Head office city">
                        <input
                        value={newCompany.hqCity as any}
                        onChange={(e) => setNewCompany({...newCompany, hqCity: e.target.value})}
                        placeholder="Mumbai"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Head office state">
                        <input
                        value={newCompany.hqState as any}
                        onChange={(e) => setNewCompany({...newCompany, hqState: e.target.value})}
                        placeholder="Maharashtra"
                      />
                      </Field>
                    </div>
                  </div>
                  <PicturePick title="Logo" help="Square, about 400 × 400 px." src={newCompany.logo} onPick={(e) => handleFileUpload(e, "logo")} onClear={() => setNewCompany({ ...newCompany, logo: "" })} />
                  <Field label="Or paste a logo link" icon={LinkIcon}>
                    <input value={newCompany.logo} onChange={(e) => setNewCompany({ ...newCompany, logo: e.target.value })} />
                  </Field>
                  <PicturePick cover title="Cover picture" help="Wide, about 1920 × 640 px. Without one, the page shows a slim colour band." src={newCompany.heroImage} onPick={(e) => handleFileUpload(e, "heroImage")} onClear={() => setNewCompany({ ...newCompany, heroImage: "" })} />
                  <Field label="Or paste a cover picture link" icon={LinkIcon}>
                    <input value={newCompany.heroImage} onChange={(e) => setNewCompany({ ...newCompany, heroImage: e.target.value })} />
                  </Field>
                  <div>
                    <Field label="Website">
                      <input 
                      value={newCompany.website}
                      onChange={(e) => setNewCompany({...newCompany, website: e.target.value})}
                    />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <Field label="LinkedIn">
                        <input 
                        value={newCompany.linkedin}
                        onChange={(e) => setNewCompany({...newCompany, linkedin: e.target.value})}
                        placeholder="https://www.linkedin.com/company/…"
                      />
                      </Field>
                    </div>
                  </div>

                  {/* Product Manager */}
                  <div className="pt-6 border-t border-border-main">
                    <p className="text-[14px] font-medium text-text-heading mb-2">Products</p>
                    <div className="space-y-4">
                      <div className="p-4 bg-bg-main rounded-2xl border border-border-main space-y-3">
                         <Field label="Product name">
                           <input value={newProduct.name} onChange={(e) => setNewProduct({...newProduct, name: e.target.value})} />
                         </Field>
                         <Field label="Image link">
                           <input value={newProduct.image} onChange={(e) => setNewProduct({...newProduct, image: e.target.value})} />
                         </Field>
                         <Field label="Product description">
                           <textarea value={newProduct.description} onChange={(e) => setNewProduct({...newProduct, description: e.target.value})} className="h-20" />
                         </Field>
                         <button 
                           onClick={() => {
                             if (!newProduct.name) return;
                             setNewCompany({ ...newCompany, products: [...newCompany.products, newProduct] });
                             setNewProduct({ name:"", description:"", image:"" });
                           }}
                           type="button" className={btnQuiet}
                         >
                           Add product 
                         </button>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        {newCompany.products.map((p, i) => (
                          <div key={i} className="p-3 bg-bg-card border border-border-main rounded-xl flex items-center justify-between group">
                            <span className="text-[13px] font-medium truncate">{p.name}</span>
                            <IconButton icon={Trash2} danger label={`Remove ${p.name}`} onClick={() => setNewCompany({ ...newCompany, products: newCompany.products.filter((_, idx) => idx !== i) })} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Locations / multi-site editor */}
                <div className="space-y-4">
                  <div>
                    <p className="text-[14px] font-medium text-text-heading mb-2">Locations</p>
                    <p className="text-[13px] text-text-body mb-3">Offices, plants, terminals and refineries. Add a link if the site has a page on TankBazaar.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                      <Field label="Site name">
                        <input
                        value={newLocation.name}
                        onChange={(e) => setNewLocation({ ...newLocation, name: e.target.value })}
                      />
                      </Field>
                      <Field label="Type">
                        <select
                        value={newLocation.type}
                        onChange={(e) => setNewLocation({ ...newLocation, type: e.target.value })}
                      >
                        <option value="">Choose one</option>
                        {LOCATION_TYPES.map(([v, l]) => (
                          <option key={v} value={v}>{l}</option>
                        ))}
                      </select>
                      </Field>
                      <Field label="City">
                        <input
                        value={newLocation.city}
                        onChange={(e) => setNewLocation({ ...newLocation, city: e.target.value })}
                      />
                      </Field>
                      <Field label="Country">
                        <input
                        value={newLocation.country}
                        onChange={(e) => setNewLocation({ ...newLocation, country: e.target.value, countryCode: "" } as any)}
                      />
                      </Field>
                      <Field label="TankBazaar link">
                        <input
                        value={newLocation.externalUrl}
                        onChange={(e) => setNewLocation({ ...newLocation, externalUrl: e.target.value })}
                      />
                      </Field>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                      <Field label="Street address" className="sm:col-span-2">
                        <input
                        value={newLocation.address}
                        onChange={(e) => setNewLocation({ ...newLocation, address: e.target.value })}
                      />
                      </Field>
                      <Field label="State">
                        <input
                        value={newLocation.state}
                        onChange={(e) => setNewLocation({ ...newLocation, state: e.target.value })}
                      />
                      </Field>
                      <Field label="Latitude">
                        <input
                        value={newLocation.lat}
                        onChange={(e) => setNewLocation({ ...newLocation, lat: e.target.value })}
                      />
                      </Field>
                      <Field label="Longitude">
                        <input
                        value={newLocation.lng}
                        onChange={(e) => setNewLocation({ ...newLocation, lng: e.target.value })}
                      />
                      </Field>
                      <Field label="Role at site">
                        <select
                        value={newLocation.role}
                        onChange={(e) => setNewLocation({ ...newLocation, role: e.target.value })}
                      >
                        <option value="">Not set</option>
                        {LOCATION_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      </Field>
                    </div>
                    {/* Richer facility attributes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                      <div className="p-2.5 bg-bg-card border border-border-main rounded-lg">
                        <p className="text-[13px] font-medium text-text-body mb-1.5">Facility class</p>
                        <div className="flex gap-3">
                          {["storage", "process"].map(fc => (
                            <label key={fc} className="flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] capitalize cursor-pointer">
                              <input
                                type="checkbox"
                                checked={newLocation.facilityClass.includes(fc)}
                                onChange={() => {
                                  const next = newLocation.facilityClass.includes(fc)
                                    ? newLocation.facilityClass.filter(x => x !== fc)
                                    : [...newLocation.facilityClass, fc];
                                  setNewLocation({
                                    ...newLocation,
                                    facilityClass: next,
                                    primaryClass: next.includes(newLocation.primaryClass) ? newLocation.primaryClass : (next[0] || ""),
                                    processType: next.includes("process") ? newLocation.processType : [],
                                  });
                                }}
                              />
                              {fc}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="p-2.5 bg-bg-card border border-border-main rounded-lg">
                        <p className="text-[13px] font-medium text-text-body mb-1.5">Process type</p>
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {["refineries", "petrochemicals", "chemicals", "gas-processing-lng-lpg"].map(pt => (
                            <label key={pt} className={`flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] cursor-pointer ${newLocation.facilityClass.includes("process") ? "" : "opacity-40"}`}>
                              <input
                                type="checkbox"
                                disabled={!newLocation.facilityClass.includes("process")}
                                checked={newLocation.processType.includes(pt)}
                                onChange={() => {
                                  const next = newLocation.processType.includes(pt)
                                    ? newLocation.processType.filter(x => x !== pt)
                                    : [...newLocation.processType, pt];
                                  setNewLocation({ ...newLocation, processType: next });
                                }}
                              />
                              {pt === "gas-processing-lng-lpg" ? "Gas processing" : pt.replace(/^./, (x) => x.toUpperCase())}
                            </label>
                          ))}
                        </div>
                      </div>
                      <Field label="Primary class">
                        <select
                        value={newLocation.primaryClass}
                        onChange={(e) => setNewLocation({ ...newLocation, primaryClass: e.target.value })}
                      >
                        <option value="">Not set</option>
                        {newLocation.facilityClass.map(fc => (
                          <option key={fc} value={fc}>{fc === "process" ? "Process" : "Storage"}</option>
                        ))}
                      </select>
                      </Field>
                      <Field label="Google Place ID" optional>
                        <input
                        value={newLocation.googlePlaceId}
                        onChange={(e) => setNewLocation({ ...newLocation, googlePlaceId: e.target.value })}
                      />
                      </Field>
                    </div>
                    <button
                      onClick={() => {
                        if (!newLocation.name.trim() || !newLocation.type) return;
                        const loc = { ...newLocation, country: newLocation.country || newCompany.country, primaryClass: newLocation.primaryClass || newLocation.facilityClass[0] || "" };
                        setNewCompany({ ...newCompany, locations: editingLocation === null ? [...newCompany.locations, loc] : newCompany.locations.map((l: any, idx: number) => (idx === editingLocation ? loc : l)) });
                        setEditingLocation(null);
                        setNewLocation({ ...EMPTY_LOCATION });
                      }}
                      type="button" disabled={!newLocation.name.trim() || !newLocation.type} className={btnQuiet}
                    >
                      {editingLocation === null ? "Add location" : "Update location"}
                    </button>
                    {editingLocation !== null && <button type="button" onClick={() => { setEditingLocation(null); setNewLocation({ ...EMPTY_LOCATION }); }} className={`${btnQuiet} ml-2`}>Cancel</button>}
                    {editingCompanyId && <p className="text-[13px] text-text-body mt-2">Added and changed locations are kept when you save the company. Deleting one takes effect at once.</p>}

                    {newCompany.locations.length > 0 && (
                      <div className="mt-4 space-y-2">
                        {newCompany.locations.map((loc: any, i: number) => (
                          <div key={i} className="pl-3 pr-1 py-1.5 bg-bg-card border border-border-main rounded-lg flex items-center justify-between gap-2">
                            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-[14px] font-medium text-text-heading">{loc.name}</span>
                              {loc.type && <span className="eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full bg-bg-main text-text-soft shrink-0">{locationTypeLabel(loc.type)}</span>}
                              {(Array.isArray(loc.facilityClass) ? loc.facilityClass : []).map((fc: string) => (
                                <span key={fc} className="eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full shrink-0 capitalize" style={{ background: "var(--bg-main)", color: "var(--text-body)" }}>{fc}</span>
                              ))}
                              <span className="text-[12px] text-text-soft truncate">{[loc.city, loc.country].filter(Boolean).join(", ")}</span>
                              {loc.externalUrl && <span className="eyebrow tabular text-[12px] text-accent shrink-0">Linked</span>}
                            </div>
                            <div className="flex shrink-0">
                              <IconButton icon={Edit} label={`Edit ${loc.name}`} onClick={() => editLocation(i)} />
                              <IconButton icon={Trash2} danger label={`Delete ${loc.name}`} onClick={() => removeLocation(i)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-[14px] font-medium text-text-heading mb-2">Categories</p>
                    <CategorySelector 
                      categories={categories} 
                      selectedIds={newCompany.categoryIds} 
                      onChange={(ids) => setNewCompany({...newCompany, categoryIds: ids})} 
                    />
                    
                    <div className="mt-4 flex items-center gap-3 p-4 bg-bg-main border border-border-main rounded-2xl">
                        <input 
                          type="checkbox"
                          id="isFeatured"
                          checked={newCompany.isFeatured}
                          onChange={(e) => setNewCompany({...newCompany, isFeatured: e.target.checked})}
                          className="w-5 h-5 rounded border-border-main text-accent focus:border-text-heading"
                        />
                        <label htmlFor="isFeatured" className="text-[13px] font-medium text-text-heading cursor-pointer">
                          Featured company
                        </label>
                      </div>

                    {/* Company types (shared TWI / TankBazaar codes) */}
                    <div className="mt-4 p-4 bg-bg-main border border-border-main rounded-2xl">
                      <p className="text-[14px] font-medium text-text-heading mb-2">Company type</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-2 mt-1">
                        {COMPANY_TYPES.map(([code, label]) => (
                          <label key={code} className="flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-4 h-4 rounded border-border-main"
                              checked={newCompany.companyTypes.includes(code)}
                              onChange={() => setNewCompany({ ...newCompany, companyTypes: newCompany.companyTypes.includes(code) ? newCompany.companyTypes.filter((x: string) => x !== code) : [...newCompany.companyTypes, code] })}
                            />
                            {label}
                          </label>
                        ))}
                        <label className="flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] cursor-pointer">
                          <input type="checkbox" className="w-4 h-4 rounded border-border-main" checked={newCompany.stockist} onChange={(e) => setNewCompany({ ...newCompany, stockist: e.target.checked })} />
                          Stockist
                        </label>
                      </div>
                    </div>

                    {/* Names */}
                    <div className="mt-4 space-y-3">
                    <div>
                      <Field label="Also known as" hint="Separate with ;">
                        <input
                        value={newCompany.aliases as any}
                        onChange={(e) => setNewCompany({...newCompany, aliases: e.target.value})}
                        placeholder="L&T; Larsen & Toubro"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Former names" hint="Separate with ;">
                        <input
                        value={newCompany.formerNames as any}
                        onChange={(e) => setNewCompany({...newCompany, formerNames: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Brands" hint="Separate with ;">
                        <input
                        value={newCompany.brands as any}
                        onChange={(e) => setNewCompany({...newCompany, brands: e.target.value})}
                      />
                      </Field>
                    </div>
                    </div>

                    {/* Group */}
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Field label="Parent company's page address">
                        <input
                        value={newCompany.parentSlug as any}
                        onChange={(e) => setNewCompany({...newCompany, parentSlug: e.target.value})}
                        placeholder="tata-group"
                      />
                      </Field>
                    </div>
                      <div>
                        <Field label="Relationship">
                          <select
                          value={newCompany.parentRelationship}
                          onChange={(e) => setNewCompany({ ...newCompany, parentRelationship: e.target.value })}
                        >
                          <option value="">—</option>
                          {RELATIONSHIPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        </Field>
                      </div>
                    </div>

                    {/* Links to the other apps */}
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Field label="TankWorldIndia number">
                        <input
                        value={newCompany.twiId as any}
                        onChange={(e) => setNewCompany({...newCompany, twiId: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="TankBazaar number">
                        <input
                        value={newCompany.tbCompanyId as any}
                        onChange={(e) => setNewCompany({...newCompany, tbCompanyId: e.target.value})}
                        placeholder="CO00013"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Link to its other listing">
                        <input
                        value={newCompany.externalDirectoryUrl as any}
                        onChange={(e) => setNewCompany({...newCompany, externalDirectoryUrl: e.target.value})}
                        placeholder="https://…"
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Name of that site">
                        <input
                        value={newCompany.externalDirectoryName as any}
                        onChange={(e) => setNewCompany({...newCompany, externalDirectoryName: e.target.value})}
                        placeholder="TankWorld India"
                      />
                      </Field>
                    </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 p-4 bg-bg-main border border-border-main rounded-2xl">
                      <span className="eyebrow tabular text-text-soft mb-1 block !mb-0">Source</span>
                      {["TWI", "TankBazaar"].map((src) => (
                        <label key={src} className="flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] cursor-pointer">
                          <input
                            type="checkbox"
                            className="w-4 h-4 rounded border-border-main"
                            checked={newCompany.sources.includes(src)}
                            onChange={() => setNewCompany({ ...newCompany, sources: newCompany.sources.includes(src) ? newCompany.sources.filter((x: string) => x !== src) : [...newCompany.sources, src] })}
                          />
                          {src}
                        </label>
                      ))}
                      <label className="flex items-center gap-2 min-h-11 lg:min-h-7 text-[14px] cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded border-border-main" checked={newCompany.registryVerified} onChange={(e) => setNewCompany({ ...newCompany, registryVerified: e.target.checked })} />
                        Registry verified
                      </label>
                    </div>

                    {/* Admin-only store */}
                    <div className="mt-4 p-4 border-2 border-dashed border-rust/40 rounded-2xl space-y-3">
                      <p className="eyebrow tabular text-rust flex items-center gap-1.5"><Lock className="w-3 h-3" /> For admins only, never shown on the company page</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Field label="Legal name">
                        <input
                        value={companyPrivate.legalName as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, legalName: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Legal name source">
                        <input
                        value={companyPrivate.legalNameSource as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, legalNameSource: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Registration ID">
                        <input
                        value={companyPrivate.registrationId as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, registrationId: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="LEI">
                        <input
                        value={companyPrivate.lei as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, lei: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Legal form">
                        <input
                        value={companyPrivate.legalForm as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, legalForm: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Jurisdiction">
                        <input
                        value={companyPrivate.jurisdiction as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, jurisdiction: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Registry status">
                        <input
                        value={companyPrivate.registryStatus as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, registryStatus: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="MSME category">
                        <input
                        value={companyPrivate.msmeCategory as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, msmeCategory: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Udyam number">
                        <input
                        value={companyPrivate.udyamNumber as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, udyamNumber: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Email">
                        <input
                        value={companyPrivate.email as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, email: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Phone dial code">
                        <input
                        value={companyPrivate.phoneDialCode as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, phoneDialCode: e.target.value})}
                      />
                      </Field>
                    </div>
                    <div>
                      <Field label="Phone">
                        <input
                        value={companyPrivate.phone as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, phone: e.target.value})}
                      />
                      </Field>
                    </div>
                      </div>
                    <div>
                      <Field label="Sectors served" hint="Separate with ;">
                        <input
                        value={companyPrivate.sectors as any}
                        onChange={(e) => setCompanyPrivate({...companyPrivate, sectors: e.target.value})}
                      />
                      </Field>
                    </div>
                      <div>
                        <Field label="Notes">
                          <textarea
                          value={companyPrivate.notes}
                          onChange={(e) => setCompanyPrivate({ ...companyPrivate, notes: e.target.value })} className="h-20"
                        />
                        </Field>
                      </div>
                    </div>
                    </div>
                  </div>
                  <div className="xl:col-span-2 flex flex-wrap gap-3 pt-5 border-t border-border-main">
                  <button type="button" onClick={handleCreateCompany} disabled={!newCompany.name.trim() || !newCompany.country.trim()} className={`${btnMain} max-sm:flex-1`}>
                    {editingCompanyId ? "Save changes" : "Add company"}
                  </button>
                  {editingCompanyId && (
                    <button type="button" onClick={() => { setEditingCompanyId(null); setNewCompany({ ...EMPTY_COMPANY }); setCompanyPrivate({ ...EMPTY_PRIVATE }); setNewLocation({ ...EMPTY_LOCATION }); setEditingLocation(null); setCompanySection("list"); }} className={`${btnQuiet} max-sm:flex-1`}>Cancel</button>
                  )}
                  </div>
                </div>
              </div>
            </div>
            <div hidden={companySection !== "claims"} className="space-y-4">
              <AdminHead title="Company claims" text="Members asking to manage their company's page. Approve only when you are sure they represent it." />
              {claims.length === 0 ? <EmptyState icon={Shield} title="No claims yet" text="When a member claims a company page, the request appears here." /> : (
                <ul className={`${adminCard} divide-y divide-border-main`}>
                  {[...claims].sort((a: any, b: any) => Number(b.status === "pending") - Number(a.status === "pending")).map((claim: any) => {
                    const confirmed = claim.checkedByServer && claim.emailDomainMatches === true;
                    return (
                      <li key={claim.id} className="p-4 md:p-5 flex flex-col sm:flex-row sm:items-start gap-4">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-medium text-text-heading">{companies.find((c: any) => c.id === claim.companyId)?.name || claim.companyId}</p>
                          <p className="text-[14px] text-text-body break-words">{claim.userName}, {claim.userEmail}</p>
                          {claim.justification && <p className="text-[14px] text-text-body mt-2 max-w-xl">“{claim.justification}”</p>}
                          <p className={`text-[13px] mt-2 max-w-xl ${confirmed ? "text-accent" : "text-rust"}`}>
                            {confirmed ? "Their confirmed email matches the company's website." : "Their email isn't confirmed on the company's website address. Check them another way, such as by phone or documents, before you approve."}
                          </p>
                        </div>
                        {claim.status === "pending" ? (
                          <div className="flex gap-2 shrink-0">
                            <button type="button" onClick={() => handleResolveClaim(claim, false)} className={btnQuiet}>Reject</button>
                            <button type="button" onClick={() => handleResolveClaim(claim, true)} className={btnMain}>Approve</button>
                          </div>
                        ) : <Pill tone={claim.status === "approved" ? "good" : "bad"}>{claim.status === "approved" ? "Approved" : "Rejected"}</Pill>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div hidden={companySection !== "list"} className="space-y-4">
              <AdminHead title="All companies" text={companySearch.trim()
                  ? `${companies.filter((c: any) => matchesCompanySearch(c, companySearch)).length} of ${companies.length} companies match.`
                  : companies.length > DIRECTORY_PREVIEW
                    ? `The ${DIRECTORY_PREVIEW} most recently updated of ${companies.length.toLocaleString("en-IN")}. Search to find any other.`
                    : `${companies.length} ${companies.length === 1 ? "company" : "companies"}.`} />
              <Field label="Search by name or page address" icon={Search}>
                <input type="search" value={companySearch} onChange={(e) => setCompanySearch(e.target.value)} />
              </Field>
              {loadingRoster ? <p className="text-[14px] text-text-body">The list is paused while companies are being loaded.</p>
                : loadingCompanies && !companies.length ? <p className="text-[14px] text-text-body">Loading companies…</p>
                : companies.length === 0 ? <EmptyState icon={Building2} title="No companies yet" text="Load them from TankWorldIndia, or add one yourself." action={{ label: "Load companies", onClick: () => setCompanySection("data") }} />
                : (() => {
                  const hits = companySearch.trim() ? companies.filter((c: any) => matchesCompanySearch(c, companySearch)) : companies;
                  // A short search can match thousands: draw a limited number.
                  const shown = hits.slice(0, companySearch.trim() ? 200 : DIRECTORY_PREVIEW);
                  if (!shown.length) return <EmptyState icon={Search} title="No companies match" text="Check the spelling, or try part of the name." />;
                  return (
                    <>
                      <ul className={`${adminCard} divide-y divide-border-main`}>
                        {shown.map((company: any) => {
                          const ids: string[] = company.categoryIds?.length ? company.categoryIds : [company.categoryId].filter(Boolean);
                          const facts = [categories.find((c: any) => c.id === ids[0])?.name, company.hqCity, companyCountry(company)].filter(Boolean).join(", ");
                          const premium = company.plan === "premium";
                          return (
                            <li key={company.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3">
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <span className="w-11 h-11 shrink-0 rounded-xl border border-border-main bg-white overflow-hidden p-1 flex items-center justify-center">
                                  <SafeImage src={company.logo} alt="" className="w-full h-full object-contain" />
                                </span>
                                <div className="min-w-0">
                                  <Link to={`/business/${company.id}`} className="text-[14px] font-medium text-text-heading hover:underline">{company.name}</Link>
                                  <p className="text-[13px] text-text-body">{facts || "No category or country"}</p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {company.isClaimed && <Pill tone="good">Claimed</Pill>}
                                {company.registryVerified === false && <Pill>Not verified</Pill>}
                                <button type="button" title={premium ? "Remove premium" : "Give premium"}
                                  onClick={async () => {
                                    if (!await confirmDialog(premium ? `Remove premium from ${company.name}?` : `Give premium to ${company.name}?`)) return;
                                    // PAYMENT INTEGRATION SEAM: today this is an admin
                                    // grant. When billing is added, gate this on a
                                    // successful charge / active subscription instead.
                                    try {
                                      await updateDocument("companies", company.id, { plan: premium ? "free" : "premium", planSince: premium ? null : serverTimestamp() });
                                    } catch (err: any) {
                                      toast(`Could not change the plan: ${err?.message || err}`, "error");
                                    }
                                  }}
                                  className={`min-h-11 lg:min-h-8 px-3 rounded-full border text-[13px] font-medium transition-colors ${premium ? "border-blueprint/40 bg-blueprint/10 text-blueprint" : "border-border-main text-text-body hover:border-text-heading hover:text-text-heading"}`}>
                                  {premium ? "Premium" : "Free"}
                                </button>
                                <FeatureToggle collectionName="companies" id={company.id} isFeatured={company.isFeatured} />
                                <IconButton icon={Edit} label={`Edit ${company.name}`} onClick={() => handleEditCompany(company)} />
                                <IconButton icon={Trash2} danger label={`Delete ${company.name}`} onClick={async () => {
                                  if (!await confirmDialog(`Delete "${company.name}"? This can't be undone.`, { ok: "Delete", danger: true })) return;
                                  try { await removeDocument("companies", company.id); }
                                  catch (err: any) { toast(`Could not delete the company: ${err?.message || "unknown error"}`, "error"); }
                                }} />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      {companySearch.trim() && hits.length > shown.length && <p className="text-[13px] text-text-body">Showing the first {shown.length}. Type more of the name to narrow it down.</p>}
                      <div className={`${adminCard} p-4`}><CompanyExport companies={companies} categories={categories} claims={claims} /></div>
                    </>
                  );
                })()}
            </div>
          </motion.div>
        )}

        {activeTab === "moderation" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="moderation">
            <div className="mb-5"><AdminHead title="Complaints" text="Reports from members and visitors, with the time left to answer each one." /></div>
            <ComplaintsPanel />
          </motion.div>
        )}

        {activeTab === "theme" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="theme" className="space-y-6">
            <AdminHead title="Branding" text="The logo, name and tagline shown across the site." />
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
              <section className={`${adminCard} p-5 md:p-6 space-y-4`}>
                <PicturePick title="Logo" help="Square, about 200 × 200 px, PNG with a transparent background. Shown beside the site name." src={themeData.logoUrl} busy={isLogoUploading} onPick={(e) => handleFileUpload(e, "themeLogo")} onClear={() => setThemeData({ ...themeData, logoUrl: "" })} />
                <Field label="Or paste a logo link" icon={LinkIcon}>
                  <input type="url" value={themeData.logoUrl || ""} onChange={(e) => setThemeData({ ...themeData, logoUrl: e.target.value })} />
                </Field>
                <PicturePick dark title="Logo for dark backgrounds" help="The white version, shown on the opening screen and the sign-in panel." src={themeData.logoUrlDark} busy={isLogoUploading} onPick={(e) => handleFileUpload(e, "themeLogoDark")} onClear={() => setThemeData({ ...themeData, logoUrlDark: "" })} />
                <Field label="Or paste a link to the white logo" icon={LinkIcon}>
                  <input type="url" value={themeData.logoUrlDark || ""} onChange={(e) => setThemeData({ ...themeData, logoUrlDark: e.target.value })} />
                </Field>
                <Field label="Site name"><input type="text" value={themeData.siteName || ""} onChange={(e) => setThemeData({ ...themeData, siteName: e.target.value })} /></Field>
                <Field label="Tagline"><input type="text" value={themeData.siteTagline || ""} onChange={(e) => setThemeData({ ...themeData, siteTagline: e.target.value })} /></Field>
              </section>
              <div className="space-y-6 xl:sticky xl:top-24">
              <section className={`${adminCard} p-5 md:p-6 space-y-4`}>
                <AdminHead small title="Site header" />
                <Segmented label="What the header shows" value={themeData.displayMode || "both"} onChange={(m) => setThemeData({ ...themeData, displayMode: m })} className="w-fit"
                  options={[{ key: "both", label: "Both" }, { key: "image_only", label: "Logo" }, { key: "text_only", label: "Name" }]} />
                <div className="min-h-20 p-4 rounded-xl border border-border-main flex items-center gap-3">
                  {themeData.displayMode !== "text_only" && (themeData.logoUrl ? <img src={themeData.logoUrl} alt="" className="h-10 w-auto max-w-24 object-contain" /> : <span className="w-10 h-10 rounded-full bg-bg-main border border-border-main" />)}
                  {themeData.displayMode !== "image_only" && <span className="font-display text-xl text-text-heading truncate">{themeData.siteName || "Tankonomics"}</span>}
                </div>
              </section>
              <section className={`${adminCard} p-5 md:p-6 space-y-2`}>
                <AdminHead small title="Sign-in buttons" text="Google always shows. Tick another only after you switch it on in Firebase, or the button will fail. Steps: docs/SIGN_IN_SETUP.md." />
                {OPTIONAL_SERVICES.map(({ id, name }) => (
                  <label key={id} className="flex items-center gap-3 min-h-11 text-[14px] text-text-heading cursor-pointer">
                    <input type="checkbox" className="w-5 h-5 accent-accent" checked={!!themeData.signInWith?.[id]} onChange={(e) => setThemeData({ ...themeData, signInWith: { ...themeData.signInWith, [id]: e.target.checked } })} />
                    {name}
                  </label>
                ))}
              </section>
                <button type="button" onClick={handleSaveTheme} disabled={savingTheme || isLogoUploading} id="save-branding-button" className={`${btnMain} w-full`}>
                  {savingTheme ? <Loader2 className="w-4 h-4 animate-spin" /> : themeSavedSuccessfully && <Check className="w-4 h-4" />} {savingTheme ? "Saving…" : themeSavedSuccessfully ? "Saved" : "Save branding"}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === "news" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="news" className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
            <section className={`${adminCard} p-5 space-y-4`}>
              <AdminHead small title="Add a news story" text="Paste a link and the title, summary and picture are filled in for you." />
              <Field label="Article link" icon={LinkIcon}>
                <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
              </Field>
              <button type="button" onClick={handleExtract} disabled={extracting || !url.trim()} className={`${preview ? btnQuiet : btnMain} w-full`}>
                {extracting && <Loader2 className="w-4 h-4 animate-spin" />} {extracting ? "Reading the page…" : "Get details"}
              </button>
              {error && <p role="alert" className="text-[13px] text-rust">{error}</p>}
              {preview && (
                <div className="pt-4 border-t border-border-main space-y-4">
                  <Field label="Title"><input type="text" value={preview.title} onChange={(e) => setPreview({ ...preview, title: e.target.value })} /></Field>
                  <Field label="Summary"><textarea value={preview.description} onChange={(e) => setPreview({ ...preview, description: e.target.value })} className="h-24" /></Field>
                  <Tick checked={!!preview.isOfficial} onChange={(v) => setPreview({ ...preview, isOfficial: v })} title="Official update" text="Published by the company or body the story is about." />
                  <Tick checked={!!preview.isFeatured} onChange={(v) => setPreview({ ...preview, isFeatured: v })} title="Featured" text="Shows with a soft glow in the feed." />
                  <button type="button" onClick={handleCreateNews} disabled={!preview.title?.trim()} className={`${btnMain} w-full`}>Publish story</button>
                </div>
              )}
            </section>
            {recentNews.length === 0 ? <EmptyState icon={Globe} title="No news stories yet" text="Stories you publish appear here." /> : (
              <ul className={`${adminCard} divide-y divide-border-main`}>
                {recentNews.map((item) => (
                  <li key={item.id} className="px-4 py-3 flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-text-heading line-clamp-2">{item.title}</p>
                      <p className="text-[13px] text-text-body">{[item.source, item.isOfficial && "Official update"].filter(Boolean).join(", ")}</p>
                    </div>
                    <FeatureToggle collectionName="news" id={item.id} isFeatured={item.isFeatured} />
                    <IconButton icon={Trash2} danger label={`Delete ${item.title}`} onClick={async () => {
                        if (!await confirmDialog(`Delete "${item.title}"? This can't be undone.`, { ok: "Delete", danger: true })) return;
                        try { await removeDocument("news", item.id); }
                        catch (err: any) { toast(`Could not delete it: ${err?.message || "unknown error"}`, "error"); }
                      }} />
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}

        {activeTab === "forums" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="forums" className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
            <section className={`${adminCard} p-5 space-y-4`}>
              <AdminHead small title="Start a topic" />
              <Field label="Topic title">
                <input value={forumTitle} onChange={(e) => setForumTitle(e.target.value)} />
              </Field>
              <div>
                <p className="text-[13px] font-medium text-text-body mb-1.5">Categories</p>
                <CategorySelector categories={categories} selectedIds={forumCategoryIds} onChange={setForumCategoryIds} />
              </div>
              <Tick checked={forumFeatured} onChange={setForumFeatured} title="Featured" text="Shows first in the list, with a soft glow." />
              <button type="button" onClick={handleCreateForum} disabled={!forumTitle.trim()} className={`${btnMain} w-full`}>Post topic</button>
            </section>
            {forumTopics.length === 0 ? <EmptyState icon={MessageSquare} title="No topics yet" text="Topics started by you and by members appear here." /> : (
              <ul className={`${adminCard} divide-y divide-border-main`}>
                {forumTopics.map((topic) => (
                  <li key={topic.id} className="px-4 py-3 flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-text-heading line-clamp-2">{topic.title}</p>
                      <p className="text-[13px] text-text-body">{[topic.authorName, topic.category, `${topic.replyCount || 0} ${topic.replyCount === 1 ? "reply" : "replies"}`].filter(Boolean).join(", ")}</p>
                    </div>
                    <FeatureToggle collectionName="forum_topics" id={topic.id} isFeatured={topic.isFeatured} />
                    <IconButton icon={Trash2} danger label={`Remove ${topic.title}`} onClick={async () => {
                      const why = await promptDialog(`Remove "${topic.title}" and its replies? The author will see your reason. A copy is kept for 180 days.`);
                      if (!why?.trim()) return;
                      try {
                        if ((await removeContent(`forum_topics/${topic.id}`, why)).imageLeft) toast(IMAGE_LEFT, "error");
                      } catch (err: any) {
                        toast(`Could not remove the topic: ${err?.message || "unknown error"}`, "error");
                      }
                    }} />
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}

        {activeTab === "events" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="events" className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
            <div className="space-y-6">
              <section className={`${adminCard} p-5 space-y-4`}>
                <AdminHead small title={editingEventId ? "Edit event" : "Add an event"}>
                  {editingEventId && <button type="button" onClick={cancelEditEvent} className="min-h-11 lg:min-h-9 px-2 text-[14px] font-medium text-text-body hover:text-rust">Cancel</button>}
                </AdminHead>
                <div>
                  <Field label="Title">
                    <input value={eventData.title} onChange={(e) => setEventData({...eventData, title: e.target.value})} />
                  </Field>
                </div>

                <div>
                  <p className="text-[13px] font-medium text-text-body mb-1.5">Dates</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Field label="Start date" hint={dateHint(eventData.date)}>
                        <input type="date" value={eventData.date} onChange={(e) => setEventData({...eventData, date: e.target.value})} />
                      </Field>
                    </div>
                    <div>
                      <Field label="End date" optional hint={dateHint(eventData.endDate)}>
                        <input type="date" value={eventData.endDate} min={eventData.date || undefined} onChange={(e) => setEventData({...eventData, endDate: e.target.value})} />
                      </Field>
                    </div>
                  </div>
                  {eventData.endDate && eventData.endDate !== eventData.date && (
                    <p className="eyebrow tabular text-accent mt-2">
                      Runs for {Math.round((new Date(eventData.endDate).getTime() - new Date(eventData.date).getTime()) / 86400000) + 1} days
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-[13px] font-medium text-text-body mb-1.5">Times <span className="text-text-soft">(optional)</span></p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Field label="Start time">
                        <input type="time" value={eventData.time} onChange={(e) => setEventData({...eventData, time: e.target.value})} />
                      </Field>
                    </div>
                    <div>
                      <Field label="End time">
                        <input type="time" value={eventData.endTime} onChange={(e) => setEventData({...eventData, endTime: e.target.value})} />
                      </Field>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-[13px] font-medium text-text-body mb-1.5">Place and pictures</p>
                  <div className="space-y-4">
                    <Field label="Location">
                      <input value={eventData.location} onChange={(e) => setEventData({...eventData, location: e.target.value})} />
                    </Field>
                    
                    <PicturePick cover title="Cover image" help={EVENT_IMAGE_GUIDE} src={eventData.imageUrl} busy={isEventUploading} onPick={(e) => handleFileUpload(e, "eventImage")} onClear={() => setEventData({ ...eventData, imageUrl: "" })} />
                    <Field label="Or paste a cover image link" icon={LinkIcon}>
                      <input value={eventData.imageUrl} onChange={(e) => setEventData({...eventData, imageUrl: e.target.value})} />
                    </Field>

                    <PicturePick title="Logo" help={EVENT_LOGO_GUIDE} src={eventData.logoUrl && cloudinaryUrl(eventData.logoUrl, 160)} busy={isEventLogoUploading} onPick={(e) => handleFileUpload(e, "eventLogo")} onClear={() => setEventData({ ...eventData, logoUrl: "" })} />
                    <Field label="Or paste a logo link" icon={LinkIcon}>
                      <input value={eventData.logoUrl} onChange={(e) => setEventData({...eventData, logoUrl: e.target.value})} />
                    </Field>
                  </div>
                </div>

                  <Tick checked={!!eventData.isFeatured} onChange={(v) => setEventData({ ...eventData, isFeatured: v })} title="Featured" text="Shows with a soft glow in the Events list." />
                <div>
                  <p className="text-[13px] font-medium text-text-body mb-1.5">Categories</p>
                  <CategorySelector 
                    categories={categories} 
                    selectedIds={eventData.categoryIds} 
                    onChange={(ids) => setEventData({...eventData, categoryIds: ids})} 
                  />
                </div>

                <div>
                  <p className="text-[13px] font-medium text-text-body mb-1.5">Button on the event page</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Field label="Button text">
                      <input value={eventData.ctaText} onChange={(e) => setEventData({...eventData, ctaText: e.target.value})} />
                    </Field>
                    <Field label="Button link">
                      <input value={eventData.ctaUrl} onChange={(e) => setEventData({...eventData, ctaUrl: e.target.value})} />
                    </Field>
                  </div>
                </div>

                <Field label="Full description">
                  <textarea value={eventData.description} onChange={(e) => setEventData({...eventData, description: e.target.value})} className="h-24" />
                </Field>
                <button type="button" onClick={handleCreateEvent} disabled={!eventData.title.trim() || !eventData.date} className={`${btnMain} w-full`}>{editingEventId ? "Save changes" : "Publish event"}</button>
              </section>
              <EventSeedTool />
            </div>
            {events.length === 0 ? <EmptyState icon={Calendar} title="No events yet" text="Add one, or import the 2027 energy events." /> : (
              <ul className={`${adminCard} divide-y divide-border-main`}>
                {events.map((event) => {
                  const cats: string[] = event.categoryIds?.length ? event.categoryIds : [event.categoryId].filter(Boolean);
                  return (
                    <li key={event.id} className={`px-4 py-3 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 ${editingEventId === event.id ? "bg-accent/5" : ""}`}>
                      <div className="min-w-0 flex-1 basis-full sm:basis-0">
                        <p className="text-[14px] font-medium text-text-heading">{event.title}</p>
                        <p className="text-[13px] text-text-body">{[eventDates(event.date, event.endDate), event.location, categories.find((c: any) => c.id === cats[0])?.name].filter(Boolean).join(", ")}</p>
                      </div>
                      <div className="flex items-center -ml-3 sm:ml-0">
                        <FeatureToggle collectionName="events" id={event.id} isFeatured={event.isFeatured} />
                        <IconButton icon={Edit} label={`Edit ${event.title}`} onClick={() => startEditEvent(event)} />
                        <IconButton icon={Trash2} danger label={`Delete ${event.title}`} onClick={async () => {
                        if (!await confirmDialog(`Delete "${event.title}"? This can't be undone.`, { ok: "Delete", danger: true })) return;
                        try { await removeDocument("events", event.id); }
                        catch (err: any) { toast(`Could not delete it: ${err?.message || "unknown error"}`, "error"); }
                      }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </motion.div>
        )}

        {activeTab === "surveys" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="surveys" className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
            <section className={`${adminCard} p-5 space-y-4`}>
              <AdminHead small title="Create a survey" />
              <Field label="Question">
                <input value={surveyQuestion} onChange={(e) => setSurveyQuestion(e.target.value)} />
              </Field>
              <div className="space-y-3">
                {surveyOptions.map((opt, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <Field label={`Answer ${i + 1}`} className="flex-1">
                      <input value={opt} onChange={(e) => setSurveyOptions(surveyOptions.map((o, idx) => (idx === i ? e.target.value : o)))} />
                    </Field>
                    {surveyOptions.length > 2 && <IconButton icon={X} danger label={`Remove answer ${i + 1}`} onClick={() => setSurveyOptions(surveyOptions.filter((_, idx) => idx !== i))} />}
                  </div>
                ))}
                <button type="button" onClick={() => setSurveyOptions([...surveyOptions, ""])} className={btnQuiet}><Plus className="w-4 h-4" /> Add an answer</button>
              </div>
              <Tick checked={surveyFeatured} onChange={setSurveyFeatured} title="Featured" text="Shows first in the list, with a soft glow." />
              <button type="button" onClick={handleCreateSurvey} disabled={!surveyQuestion.trim() || surveyOptions.some((o) => !o.trim())} className={`${btnMain} w-full`}>Publish survey</button>
            </section>
            {surveys.length === 0 ? <EmptyState icon={BarChart3} title="No surveys yet" text="Surveys and their results appear here." /> : (
              <ul className={`${adminCard} divide-y divide-border-main`}>
                {surveys.map((survey) => (
                  <li key={survey.id} className="p-4 md:p-5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium text-text-heading">{survey.question}</p>
                        <p className="text-[13px] text-text-body">{[survey.createdAt?.seconds && format(survey.createdAt.seconds * 1000, "d MMM yyyy"), `${survey.totalVotes || 0} ${survey.totalVotes === 1 ? "vote" : "votes"}`].filter(Boolean).join(", ")}</p>
                      </div>
                      <FeatureToggle collectionName="surveys" id={survey.id} isFeatured={survey.isFeatured} />
                      <IconButton icon={Trash2} danger label={`Delete ${survey.question}`} onClick={async () => {
                        if (!await confirmDialog(`Delete "${survey.question}"? The votes stay in the database. This can't be undone.`, { ok: "Delete", danger: true })) return;
                        try { await removeDocument("surveys", survey.id); }
                        catch (err: any) { toast(`Could not delete it: ${err?.message || "unknown error"}`, "error"); }
                      }} />
                    </div>
                    <div className="mt-3 space-y-3">
                      {survey.options?.map((option: any, idx: number) => {
                        const percentage = survey.totalVotes > 0 ? Math.round((option.votes / survey.totalVotes) * 100) : 0;
                        return (
                          <div key={idx}>
                            <div className="flex justify-between gap-3 text-[13px]"><span className="text-text-heading">{option.text}</span><span className="text-text-body tabular-nums whitespace-nowrap">{percentage}% ({option.votes})</span></div>
                            <div className="h-2 mt-1 rounded-full bg-bg-main overflow-hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${percentage}%` }} /></div>
                          </div>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}

        {activeTab === "members" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="members" className="space-y-5">
            <AdminHead title="Members" text={`${members.length.toLocaleString("en-IN")} ${members.length === 1 ? "person" : "people"} on the site.`} />
            <div className="flex flex-col xl:flex-row xl:items-center gap-3">
              <Field label="Search by name, email or job title" icon={Search} className="flex-1">
                <input type="search" value={searchMember} onChange={(e) => setSearchMember(e.target.value)} />
              </Field>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter members">
                <button type="button" aria-pressed={accessFilter} onClick={() => { setAccessFilter(!accessFilter); setRoleFilter("all"); }} className={chip(accessFilter)}>Waiting {pendingMembers.length}</button>
                {(["all", "admin", "owner", "member"] as const).map((r) => (
                  <button key={r} type="button" aria-pressed={!accessFilter && roleFilter === r} onClick={() => { setRoleFilter(r); setAccessFilter(false); }} className={chip(!accessFilter && roleFilter === r)}>
                    {r === "all" ? `All ${members.length}` : `${ROLE_LABEL[r]}s ${roleCounts[r]}`}
                  </button>
                ))}
              </div>
            </div>
            {loadingMembers && !members.length ? <p className="text-[14px] text-text-body">Loading members…</p>
              : filteredMembers.length === 0 ? <EmptyState icon={Users} title={accessFilter ? "Nobody is waiting" : "No members match"} text={accessFilter ? "New sign-ups that need your approval appear here." : "Try another name or filter."} />
              : (
              <div className={`${adminCard} overflow-hidden`}>
                <table className={`w-full text-left text-[14px] ${stack}`}>
                  <thead className="bg-bg-main text-[13px] text-text-body max-md:hidden">
                    <tr><th className="px-4 py-3 font-medium">Member</th><th className="px-4 py-3 font-medium">Work</th><th className="px-4 py-3 font-medium">Access</th><th className="px-4 py-3 font-medium">Plan</th></tr>
                  </thead>
                  <tbody className={`divide-y divide-border-main ${stack}`}>
                    {filteredMembers.map((member) => {
                      const who = member.displayName || member.email || "this member";
                      const status = member.status ?? "approved"; // No status: the account is older than approvals, and counts as approved.
                      const role = memberRole(member);
                      const change = async (what: string, fields: any) => {
                        try { await updateDocument("users", member.id, { ...fields, updatedAt: serverTimestamp() }); }
                        catch (err: any) { toast(`Could not ${what}: ${err?.message || "unknown error"}`, "error"); }
                      };
                      return (
                        <tr key={member.id} className={`align-top ${stack} max-md:p-4 max-md:space-y-2`}>
                          <td className={`md:px-4 md:py-3 ${stack}`}>
                            <div className="flex items-start gap-3">
                              <span className="w-10 h-10 shrink-0 rounded-full bg-primary/10 text-primary font-medium overflow-hidden flex items-center justify-center">
                                {member.photoURL ? <img src={member.photoURL} alt="" className="w-full h-full object-cover" /> : who.charAt(0).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="font-medium text-text-heading flex flex-wrap items-center gap-x-2 gap-y-1">{who} {role !== "member" && <Pill tone={role === "admin" ? "plain" : "good"}>{ROLE_LABEL[role]}</Pill>}</p>
                                <p className="text-[13px] text-text-body break-all">{member.email}</p>
                                <p className="text-[13px] text-text-body" title={`Account id ${member.uid || member.id}`}>Joined {member.createdAt?.seconds ? format(member.createdAt.seconds * 1000, "d MMM yyyy") : "date unknown"}</p>
                              </div>
                            </div>
                          </td>
                          <td className={`md:px-4 md:py-3 text-text-body ${stack}`}>
                            <p className="text-text-heading">{member.jobTitle || "No job title"}</p>
                            {member.company && <p className="text-[13px]">{member.company}{member.companyId ? "" : " (not listed)"}</p>}
                            {ownedByUid.has(member.id) && <p className="text-[13px]">Manages {ownedByUid.get(member.id)!.join(", ")}</p>}
                            {member.industrySegment && <p className="text-[13px]">{member.industrySegment}</p>}
                          </td>
                          <td className={`md:px-4 md:py-3 ${stack}`}>
                            {status === "pending" ? (
                              <div className="flex flex-wrap gap-2">
                                <button type="button" className={btnSmall("main")} onClick={() => change("approve them", { status: "approved" })}>Approve</button>
                                <button type="button" className={btnSmall()} onClick={async () => { if (await confirmDialog(`Turn down ${who}? They won't be able to use the site.`, { ok: "Turn down", danger: true })) await change("turn them down", { status: "rejected" }); }}>Reject</button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <Pill tone={status === "rejected" ? "bad" : "good"}>{status === "rejected" ? "No access" : "Approved"}</Pill>
                                {status === "rejected"
                                  ? <button type="button" className={btnSmall()} onClick={async () => { if (await confirmDialog(`Give ${who} access again?`)) await change("change access", { status: "approved", suspendedAt: deleteField() }); }}>Give access</button>
                                  : <button type="button" className={btnSmall()} onClick={async () => { if (await confirmDialog(`Remove access for ${who}? They won't be able to use the site.`, { ok: "Remove access", danger: true })) await change("change access", { status: "rejected" }); }}>Remove</button>}
                              </div>
                            )}
                          </td>
                          <td className={`md:px-4 md:py-3 ${stack}`}>
                            {/* Founder: invite-only, renewed by hand each year. */}
                            <div className="flex flex-wrap gap-2">
                              <button type="button" aria-pressed={!!member.isPro} className={btnSmall(member.isPro ? "on" : undefined)} title={member.isPro ? "Remove Pro" : "Give Pro"}
                                onClick={async () => { const give = !member.isPro; if (await confirmDialog(give ? `Give Pro to ${who}?` : `Remove Pro from ${who}?`)) await change("change Pro", { isPro: give }); }}>
                                {member.isPro && <Check className="w-3.5 h-3.5" />} Pro
                              </button>
                              <button type="button" aria-pressed={!!member.isFounder} className={btnSmall(member.isFounder ? "on" : undefined)} title={member.isFounder ? "Remove Founder" : "Give Founder"}
                                onClick={async () => { const give = !member.isFounder; if (await confirmDialog(give ? `Make ${who} a Founder? Founders get everything a premium company gets.` : `Remove Founder from ${who}?`)) await change("change Founder", { isFounder: give, founderSince: give ? serverTimestamp() : null }); }}>
                                {member.isFounder && <Check className="w-3.5 h-3.5" />} Founder
                              </button>
                            </div>
                            {member.isFounder && member.founderSince?.toDate && <p className="text-[13px] text-text-body mt-1">Founder since {format(member.founderSince.toDate(), "d MMM yyyy")}</p>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <SecurityUpgradeTool />
            <EmailCheck />
          </motion.div>
        )}

        {activeTab === "groups" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} key="groups" className="space-y-5">
            <AdminHead title="Groups" text="New groups stay hidden from members until you approve them." />
            {groups.length === 0 ? <EmptyState icon={Users} title="No groups yet" text="Groups that members create appear here for approval." /> : (
              <ul className={`${adminCard} divide-y divide-border-main`}>
                {[...groups].sort((a: any, b: any) => Number(a.status === "approved") - Number(b.status === "approved")).map((group: any) => (
                  <li key={group.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-11 h-11 shrink-0 rounded-xl bg-bg-main border border-border-main overflow-hidden flex items-center justify-center">
                        {group.iconUrl ? <img src={group.iconUrl} alt="" className="w-full h-full object-contain" /> : <Users className="w-5 h-5 text-text-soft" strokeWidth={1.75} />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-text-heading">{group.name}</p>
                        <p className="text-[13px] text-text-body line-clamp-2">{group.description}</p>
                        <p className="text-[13px] text-text-body">{[group.isPrivate ? "Private" : "Public", group.creatorName && `started by ${group.creatorName}`].filter(Boolean).join(", ")}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {group.status === "approved" ? <Pill tone="good">Approved</Pill> : (
                        <>
                          {group.status === "rejected" && <Pill tone="bad">Rejected</Pill>}
                          <button type="button" className={btnMain} onClick={async () => {
                            try { await updateDocument("groups", group.id, { status: "approved" }); }
                            catch (err: any) { toast(`Could not approve the group: ${err?.message || "unknown error"}`, "error"); }
                          }}>Approve</button>
                        </>
                      )}
                      <IconButton icon={Trash2} danger label={`Delete ${group.name}`} onClick={async () => {
                        if (!await confirmDialog(`Delete "${group.name}"? Its posts and comments stay in the database. This can't be undone.`, { ok: "Delete", danger: true })) return;
                        try { await removeDocument("groups", group.id); }
                        catch (err: any) { toast(`Could not delete it: ${err?.message || "unknown error"}`, "error"); }
                      }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}

      </AnimatePresence>


      <AnimatePresence>
        {activeTab === "jobs" && (
          <motion.div key="jobs" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-display text-xl text-text-heading">Jobs</h2>
                <p className="text-[14px] text-text-body mt-1">{adminJobs.length} listing{adminJobs.length !== 1 ? "s" : ""}</p>
              </div>
              <div className="flex gap-2">
                {(["all", "open", "closed"] as const).map(f => (
                  <button key={f} onClick={() => setJobStatusFilter(f)}
                    aria-pressed={jobStatusFilter === f} className={chip(jobStatusFilter === f)}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">

              {/* Job list — left 3 cols */}
              <div className="xl:col-span-3 space-y-3">
                {loadingAdminJobs ? (
                  <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-28 bg-bg-card border border-border-main rounded-2xl animate-pulse" />)}</div>
                ) : adminJobs.filter(j => jobStatusFilter === "all" || j.status === jobStatusFilter).length === 0 ? (
                  <EmptyState icon={Briefcase} title={jobStatusFilter === "all" ? "No jobs yet" : `No ${jobStatusFilter} jobs`} text="Jobs posted by companies appear here." />
                ) : (
                  adminJobs.filter(j => jobStatusFilter === "all" || j.status === jobStatusFilter).map((job: any) => {
                    const matchCount = jobMatches.filter((m: any) => m.jobId === job.id).length;
                    const isMatching = matchingJob?.id === job.id;
                    return (
                      <div key={job.id} className={`bg-bg-card border rounded-2xl p-5 transition-all ${isMatching ? "border-accent shadow-md shadow-accent/10" : "border-border-main"}`}>
                        <div className="flex items-start gap-4">
                          <div className="w-10 h-10 bg-bg-main rounded-xl border border-border-main flex items-center justify-center shrink-0 overflow-hidden">
                            {job.companyLogo ? <img src={job.companyLogo} className="w-full h-full object-contain" alt="" /> : <Building2 className="w-4 h-4 text-text-soft" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-text-heading leading-tight">{job.title}</p>
                                <p className="text-xs text-text-soft mt-0.5">{job.companyName}</p>
                              </div>
                              <span className={`eyebrow tabular px-2 py-0.5 rounded-full shrink-0 ${
                                job.status === "open" ? "bg-accent/10 text-accent" : "bg-bg-main text-text-soft"
                              }`}>
                                {job.status === "closed" ? "Closed" : (job.status || "open") === "open" ? "Open" : job.status}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 mt-2">
                              {job.type && <span className="eyebrow tabular text-text-soft">{job.type}</span>}
                              {job.location && <span className="eyebrow tabular text-text-soft flex items-center gap-1"><MapPin className="w-3 h-3" />{job.location}</span>}
                              {job.salary && <span className="eyebrow tabular text-text-soft">{job.salary}</span>}
                              {matchCount > 0 && (
                                <span className="eyebrow tabular text-accent flex items-center gap-1">
                                  <Users className="w-3 h-3" />{matchCount} matched
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 mt-4 pt-4 border-t border-border-main">
                          <button
                            onClick={() => setMatchingJob(isMatching ? null : job)}
                            className={`flex-1 inline-flex items-center justify-center gap-2 min-h-11 rounded-xl text-[14px] font-medium transition-all ${
                              isMatching ? "bg-accent text-white" : "bg-accent/10 text-accent hover:bg-accent hover:text-white"
                            }`}
                          >
                            <Users className="w-3.5 h-3.5" />
                            {isMatching ? "Close matches" : "Find candidates"}
                          </button>
                          <button
                            onClick={() => handleToggleJobStatus(job)}
                            className={btnQuiet}
                            title={job.status === "open" ? "Close listing" : "Reopen listing"}
                          >
                            {job.status === "open" ? "Close" : "Reopen"}
                          </button>
                          <IconButton icon={Trash2} danger label={`Delete ${job.title}`} onClick={() => handleDeleteJob(job)} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Matching panel — right 2 cols */}
              <div className="xl:col-span-2 min-w-0">
                {matchingJob ? (
                  <div className="bg-bg-card border border-border-main rounded-2xl overflow-hidden xl:sticky xl:top-24">
                    <div className="p-4 bg-bg-main border-b border-border-main">
                      <p className="text-[13px] text-text-body mb-0.5">Candidates for</p>
                      <p className="font-bold text-text-heading leading-tight line-clamp-1">{matchingJob.title}</p>
                      <p className="text-xs text-text-soft">{matchingJob.companyName}</p>
                    </div>

                    {/* Candidate resumes filtered by job category */}
                    <div className="p-4 space-y-3 max-h-[50vh] overflow-y-auto custom-scrollbar">
                      <p className="text-[13px] text-text-body mb-2">Best match first</p>
                      {(() => {
                        const alreadyMatchedUids = jobMatches.filter((m: any) => m.jobId === matchingJob.id).map((m: any) => m.userUid);
                        // Score every unmatched resume against this job, best
                        // first. Premium-Individual BOOST: among candidates
                        // within a small score band, the premium one surfaces
                        // higher — a visibility nudge, never a score override.
                        const proByUid: Record<string, boolean> = {};
                        members.forEach((m: any) => { proByUid[m.id] = m.isPro === true; });
                        const BOOST_BAND = 5;
                        const candidateResumes = resumes
                          .filter((r: any) => !alreadyMatchedUids.includes(r.userUid))
                          // Members who switched "Open to job matches" off are not suggested.
                          .filter((r: any) => r.isLocked !== true)
                          .map((r: any) => ({ ...r, _match: scoreMatch(matchingJob, r, matchWeights), _isPro: proByUid[r.userUid] === true }))
                          .sort((a: any, b: any) => {
                            const diff = b._match.total - a._match.total;
                            // Within the band, let premium break the tie upward.
                            if (Math.abs(diff) <= BOOST_BAND && a._isPro !== b._isPro) {
                              return a._isPro ? -1 : 1;
                            }
                            return diff;
                          });
                        if (loadingResumes) return (
                          <p className="text-[14px] text-text-body text-center py-4">Loading résumés…</p>
                        );
                        if (candidateResumes.length === 0) return (
                          <div className="text-center py-6">
                            <p className="text-[14px] font-medium text-text-heading mb-1">No candidates</p>
                            <p className="text-xs text-text-soft">Every résumé is already matched to this job, or no one is open to matches yet.</p>
                          </div>
                        );
                        return candidateResumes.map((resume: any) => (
                          <div key={resume.id} className="p-3 bg-bg-main rounded-xl border border-border-main">
                            <div className="flex items-start gap-3">
                              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-border-main flex items-center justify-center shrink-0 overflow-hidden">
                                {resume.photoUrl ? <img src={resume.photoUrl} className="w-full h-full object-cover" alt="" /> : <span className="text-[12px] font-bold text-text-heading">{resume.fullName?.charAt(0)}</span>}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-text-heading leading-tight">{resume.fullName}</p>
                                {resume.currentJob?.title && (
                                  <p className="text-xs text-text-soft truncate">{resume.currentJob.title}{resume.currentJob.company ? ` · ${resume.currentJob.company}` : ""}</p>
                                )}
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="eyebrow tabular text-accent text-[12px]">
                                    {taxonomyNodes.find((n: any) => n.id === resume.taxRole)?.name || resume.categoryName}
                                  </span>
                                  <span
                                    className={`eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full ${
                                      resume._match.total >= 70 ? "bg-accent/10 text-accent" :
                                      resume._match.total >= 40 ? "bg-accent/10 text-accent" :
                                      "bg-bg-main text-text-soft"
                                    }`}
                                    title={`Role ${Math.round(resume._match.role)} · Domain ${Math.round(resume._match.domain)} · Certs ${Math.round(resume._match.certifications)} · Competencies ${Math.round(resume._match.competencies)} · Standards ${Math.round(resume._match.standards)} · Industry ${Math.round(resume._match.industry)} · Equipment ${Math.round(resume._match.equipment)}`}
                                  >
                                    {resume._match.total}/100 match
                                  </span>
                                  {resume._match.mustHaveMissing && (
                                    <span className="eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full bg-rust/10 text-rust">Missing a must-have</span>
                                  )}
                                  {resume._isPro && (
                                    <span className="eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full bg-blueprint/10 text-blueprint" title="A Pro member is listed above others whose score is within 5 points.">Pro</span>
                                  )}
                                </div>
                                {resume._match.flags?.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {resume._match.flags.map((f: string, fi: number) => (
                                      <span key={fi} className="text-[12px] px-1.5 py-0.5 rounded bg-bg-main text-text-soft border border-border-main">{f}</span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <button
                                onClick={() => setConfirmMatchResume(resume)}
                                className={btnSmall("main")}
                              >
                                Suggest
                              </button>
                            </div>
                            {resume.aboutMe && (
                              <p className="text-[12px] text-text-soft mt-2 leading-relaxed line-clamp-2">{resume.aboutMe}</p>
                            )}
                          </div>
                        ));
                      })()}
                    </div>

                    {/* Existing matches for this job */}
                    {jobMatches.filter((m: any) => m.jobId === matchingJob.id).length > 0 && (
                      <div className="border-t border-border-main p-4">
                        <p className="text-[13px] font-medium text-text-body mb-3">Applied or suggested</p>
                        <div className="space-y-2">
                          {jobMatches
                            .filter((m: any) => m.jobId === matchingJob.id)
                            .sort((a: any, b: any) => (a.status === "applied" ? -1 : 0) - (b.status === "applied" ? -1 : 0))
                            .map((match: any) => (
                            <div key={match.id} className={`p-2.5 rounded-lg ${match.status === "applied" ? "bg-blueprint/5 border border-blueprint/20" : "bg-bg-main"}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <p className="text-xs font-bold text-text-heading truncate">{match.userName}</p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className={`eyebrow tabular text-[12px] px-1.5 py-0.5 rounded-full ${
                                    match.status === "applied" ? "bg-blueprint/10 text-blueprint" :
                                    match.status === "suggested" ? "bg-rust/10 text-rust" :
                                    match.status === "accepted" ? "bg-accent/10 text-accent" :
                                    match.status === "hired" ? "bg-accent/10 text-accent" :
                                    "bg-bg-card text-text-soft"
                                  }`}>{String(match.status || "").replace(/^./, (c) => c.toUpperCase())}</span>
                                  <IconButton icon={X} danger label={`Remove ${match.userName}`} onClick={() => handleRemoveMatch(match.id)} />
                                </div>
                              </div>
                              {match.coverNote && (
                                <p className="text-[12px] text-text-soft mt-1.5 leading-relaxed border-l-2 border-blueprint/30 pl-2">"{match.coverNote}"</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <EmptyState icon={Users} title="Choose a job" text="Select Find candidates on a job to see the best matching résumés." />
                )}
              </div>
            </div>

            {/* Confirm match modal */}
            <AnimatePresence>
              {confirmMatchResume && matchingJob && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} onClick={() => setConfirmMatchResume(null)} className="absolute inset-0 bg-ink/60 backdrop-blur-sm" />
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 12, transition: LEAVE }}
                    className="bg-bg-card border border-border-main rounded-2xl dialog-panel shadow-raised w-full max-w-md relative z-10 overflow-hidden"
                  >
                    <PopupHead title={`Suggest ${confirmMatchResume.fullName}?`} text={`For ${matchingJob.title} at ${matchingJob.companyName}`} onClose={() => setConfirmMatchResume(null)} />
                    <div className="p-6 space-y-4">
                      <div>
                        <Field label="Note to both" optional>
                          <textarea
                          value={matchNote}
                          onChange={(e) => setMatchNote(e.target.value)}
                          placeholder="e.g. Strong LNG background, 12 years terminal ops experience…" className="h-20"
                        />
                        </Field>
                      </div>
                      <p className="text-xs text-text-soft leading-relaxed">
                        Both <span className="text-text-heading">{confirmMatchResume.fullName}</span> and <span className="text-text-heading">{matchingJob.companyName}</span> will see this suggestion. The candidate can accept or decline.
                      </p>
                    </div>
                    <div className="p-4 bg-bg-main border-t border-border-main flex gap-3">
                      <button onClick={() => setConfirmMatchResume(null)} className={`${btnQuiet} flex-1`}>
                        Cancel
                      </button>
                      <button
                        onClick={handleCreateMatch}
                        disabled={isCreatingMatch}
                        className={`${btnMain} flex-1`}
                      >
                        {isCreatingMatch ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        Suggest
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>


      <AnimatePresence>
        {activeTab === "taxonomy" && (
          <motion.div key="taxonomy" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} className="space-y-6">
            {/* Match Scoring Weights */}
            <div className="bg-bg-card border border-border-main rounded-2xl p-6 md:p-7">
              <div className="flex items-start justify-between gap-4 mb-5 flex-wrap">
                <div>
                                    <h3 className="font-display text-xl text-text-heading leading-tight">Match score</h3>
                  <p className="text-[14px] text-text-body max-w-xl mt-1">
                    How much each part counts towards a candidate's match score out of 100. Changes apply to every job from the next time a score is worked out.
                  </p>
                </div>
                <button
                  onClick={handleSaveWeights}
                  disabled={savingWeights}
                  className={btnMain}
                >
                  {savingWeights ? <Loader2 className="w-4 h-4 animate-spin" /> : weightsSaved ? "Saved" : "Save weights"}
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {([
                  ["role","Role match"],["domain","Domain match"],["certifications","Certifications"],
                  ["competencies","Competencies"],["standards","Standards"],["industry","Industry"],
                  ["equipment","Equipment"],["seniority","Seniority"],
                ] as [keyof MatchWeights, string][]).map(([key, label]) => (
                  <Field label={label} key={key}>
                    <input
                      type="number" min="0" max="50"
                      value={matchWeights[key]}
                      onChange={(e) => setMatchWeights({ ...matchWeights, [key]: Number(e.target.value) })}
                    />
                  </Field>
                ))}
              </div>

              <div className="h-px bg-border-main my-5" />
              <p className="eyebrow tabular text-text-soft mb-3">Penalties</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Education too low">
                  <input type="number" min="0" max="50" value={matchWeights.educationPenalty}
                    onChange={(e) => setMatchWeights({ ...matchWeights, educationPenalty: Number(e.target.value) })} />
                </Field>
                <Field label="Experience too low">
                  <input type="number" min="0" max="50" value={matchWeights.experiencePenalty}
                    onChange={(e) => setMatchWeights({ ...matchWeights, experiencePenalty: Number(e.target.value) })} />
                </Field>
                <Field label="Missing must-have, 0 to 1">
                  <input type="number" min="0" max="1" step="0.05" value={matchWeights.mustHaveMissingFactor}
                    onChange={(e) => setMatchWeights({ ...matchWeights, mustHaveMissingFactor: Number(e.target.value) })} />
                </Field>
              </div>
              <p className="text-[13px] text-text-body mt-3">
                Education and experience penalties are taken off the score. If a candidate lacks a starred requirement, the score is multiplied by the last number, so 0.4 keeps 40%. They are ranked lower and flagged, never hidden.
              </p>
            </div>

            <div className="flex items-start justify-between flex-wrap gap-3 pt-2">
              <div>
                <h2 className="font-display text-xl text-text-heading">Skills and roles list</h2>
                <p className="text-[14px] text-text-body mt-1 max-w-2xl">
                  The {taxonomyNodes.length.toLocaleString("en-IN")} words that jobs and résumés choose from, so they can be matched. The standard list has {TAXONOMY_SEED.length}.
                </p>
                {(() => {
                  // Nodes added here with "Add node" are not in the seed, so
                  // Re-sync leaves them alone. List them so they can be kept
                  // (and added to scripts/generate_taxonomy.py) or deleted.
                  const seedIds = new Set(TAXONOMY_SEED.map((n: any) => n.id));
                  const extra = taxonomyNodes.filter((n: any) => !seedIds.has(n.id));
                  if (!extra.length) return null;
                  return (
                    <p className="text-[13px] text-text-body mt-2">
                      Added by you ({extra.length}): {extra.map((n: any) => `${n.name} (${n.type}, ${n.id})`).join("; ")}
                    </p>
                  );
                })()}
              </div>
              <button
                onClick={handleSeedTaxonomy}
                disabled={isSeedingTax}
                className={btnQuiet}
              >
                {isSeedingTax ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                {isSeedingTax ? "Loading…" : taxonomyNodes.length === 0 ? "Load the standard list" : "Reload the standard list"}
              </button>
            </div>

            {/* Type filter chips */}
            <div className="flex flex-wrap gap-2">
              {Object.keys(TAX_PREFIX).map((t) => {
                const count = taxonomyNodes.filter((n: any) => n.type === t).length;
                return (
                  <button key={t} onClick={() => { setTaxType(t); setEditingTaxNode(null); }}
                    aria-pressed={taxType === t} className={chip(taxType === t)}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}{count > 0 ? ` ${count}` : ""}
                  </button>
                );
              })}
            </div>

            {/* Add node */}
            <div className="bg-bg-card border border-border-main rounded-2xl p-5">
              <p className="text-[14px] font-medium text-text-heading mb-3">Add {/^[aeiou]/.test(taxType) ? "an" : "a"} {taxType}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <Field label="Name">
                  <input value={newTaxNode.name} onChange={(e) => setNewTaxNode({ ...newTaxNode, name: e.target.value })} />
                </Field>
                <Field label="Parent"><select value={newTaxNode.parentId} onChange={(e) => setNewTaxNode({ ...newTaxNode, parentId: e.target.value })}>
                  <option value="">No parent (top level)</option>
                  {(() => {
                    // A role's parent is a FAMILY (different type); every other
                    // type groups within its own type. The old filter always
                    // used taxType, so the role parent list came up empty.
                    const parentType = taxType === "role" ? "family" : taxType;
                    return taxonomyNodes
                      .filter((n: any) => n.type === parentType && (parentType === "family" || n.level === 1))
                      .sort((a: any, b: any) => (a.name || "").localeCompare(b.name || ""))
                      .map((n: any) => (
                        <option key={n.id} value={n.id}>{n.name}</option>
                      ));
                  })()}
                </select></Field>
                <Field label="Aliases, separated by commas">
                  <input value={newTaxNode.aliases} onChange={(e) => setNewTaxNode({ ...newTaxNode, aliases: e.target.value })} />
                </Field>
                <button onClick={handleAddTaxNode} disabled={!newTaxNode.name.trim()}
                  className={btnMain}>
                  Add
                </button>
              </div>
            </div>

            {/* Node list, grouped by parent */}
            <div className="bg-bg-card border border-border-main rounded-2xl p-5">
              {loadingTaxonomy ? (
                <div className="space-y-2">{[1,2,3,4].map(i => <div key={i} className="h-10 bg-bg-main rounded-xl animate-pulse" />)}</div>
              ) : taxonomyNodes.filter((n: any) => n.type === taxType).length === 0 ? (
                <EmptyState bare icon={Layers} title="Nothing in this list yet" text="Load the standard list, or add your own." />
              ) : (
                <div className="space-y-1">
                  {(() => {
                    const ofType = taxonomyNodes.filter((n: any) => n.type === taxType);
                    // A node is a "root" for display if its parent is not itself
                    // of this type (covers: true top-level nodes, AND child-only
                    // types like Role whose parents are Families of another type).
                    const idsOfType = new Set(ofType.map((n: any) => n.id));
                    const roots = ofType
                      .filter((n: any) => !n.parentId || !idsOfType.has(n.parentId))
                      .sort((a: any, b: any) => a.order - b.order);

                    const renderRow = (node: any, indent: boolean) => (
                        <div key={node.id} className={`flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-bg-main group ${indent ? "ml-6" : ""}`}>
                          {editingTaxNode?.id === node.id ? (
                            <>
                              <Field label="Name" className="flex-1"><input value={editingTaxNode.name} onChange={(e) => setEditingTaxNode({ ...editingTaxNode, name: e.target.value })} autoFocus /></Field>
                              <Field label="Aliases" className="flex-1">
                                <input value={typeof editingTaxNode.aliases === "string" ? editingTaxNode.aliases : (editingTaxNode.aliases || []).join(", ")}
                                onChange={(e) => setEditingTaxNode({ ...editingTaxNode, aliases: e.target.value })} />
                              </Field>
                              <button onClick={handleSaveTaxNode} className={btnSmall("main")}>Save</button>
                              <button onClick={() => setEditingTaxNode(null)} className={btnSmall()}>Cancel</button>
                            </>
                          ) : (
                            <>
                              <span className={`flex-1 text-sm ${indent ? "text-text-body" : "font-bold text-text-heading"}`}>{node.name}</span>
                              {(node.aliases || []).length > 0 && (
                                <span className="text-text-soft text-[12px] truncate max-w-[200px] max-sm:hidden">{node.aliases.join(" · ")}</span>
                              )}
                              <span className="text-text-soft text-[12px] hidden xl:inline">{node.id}</span>
                              <IconButton icon={Edit} label={`Edit ${node.name}`} onClick={() => setEditingTaxNode({ ...node })} />
                              <IconButton icon={Trash2} danger label={`Delete ${node.name}`} onClick={() => handleDeleteTaxNode(node)} />
                            </>
                          )}
                        </div>
                      );

                    // For child-only types (Role), group under the parent's name
                    // as a non-editable header so the hierarchy stays legible.
                    const parentHeader = (node: any) => {
                      const p = taxonomyNodes.find((n: any) => n.id === node.parentId);
                      return p ? p.name : null;
                    };
                    const rootsHaveForeignParents = roots.some((r: any) => r.parentId);

                    if (rootsHaveForeignParents) {
                      // Group roots by their (foreign-type) parent, e.g. roles by family.
                      const groups: Record<string, any[]> = {};
                      roots.forEach((r: any) => {
                        const key = parentHeader(r) || "Ungrouped";
                        (groups[key] = groups[key] || []).push(r);
                      });
                      return Object.keys(groups).sort().map((groupName) => (
                        <div key={groupName} className="mb-3">
                          <p className="eyebrow tabular text-text-soft px-2 mb-1">{groupName}</p>
                          {groups[groupName].map((n: any) => renderRow(n, true))}
                        </div>
                      ));
                    }

                    // Standard case: roots of this type with their same-type children.
                    return roots.map((parent: any) => {
                      const children = taxonomyNodes.filter((n: any) => n.parentId === parent.id).sort((a: any, b: any) => a.order - b.order);
                      return (
                        <div key={parent.id} className="mb-2">
                          {renderRow(parent, false)}
                          {children.map((c: any) => renderRow(c, true))}
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "batchLogos" && (
          <motion.div key="batchLogos" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: LEAVE }} className="space-y-6">
            <div>
              <h2 className="font-display text-xl text-text-heading">Logos</h2>
              <p className="text-[14px] text-text-body mt-1 max-w-2xl">
                Add many company logos at once. Each file is matched to a company by its name, and you check the matches before anything is uploaded.
              </p>
            </div>
            <BatchLogoUploader companies={companies} />
          </motion.div>
        )}
      </AnimatePresence>

        </div>
      </div>
    </div>
  );
}

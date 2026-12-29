/**
 * Home — the Industry Feed.
 *
 * Restyled to the established design language:
 *   - Instrument Serif display headings, mono eyebrows
 *   - Paper-warm canvas, paper-weight borders, no font-black / uppercase tracking-widest
 *   - Safety-orange accent on the verified-business chip, the "TECHNICAL INSIGHT" CTA,
 *     and the "Share insight" submit button (replacing the heavy purple pill)
 *
 * What's preserved verbatim from the previous version:
 *   - The image upload pipeline (uploadImage helper, blob preview, base64 migration)
 *   - handlePost, handleImageUpload, clearPostImage, handleTechnicalTip
 *   - CommentsModal, RepostModal, ReactionPicker subcomponents (restyled)
 *   - Video detection, repost flow,
 *     reaction picker, comment threading, report flow
 *
 * News lives here since December 2026 (there is no separate News page):
 * /?show=news and /?show=posts filter the feed, and /news redirects here.
 * Items carry type "post" or "news"; both take reactions, comments and shares.
 */

import { LEAVE } from "../lib/motion";
import { Handoff, HoldButton, LikeHeart, ProgressButton, RollingNumber, SkeletonCards } from "../components/Effects";
import { saveReaction, useMyReactions, withReaction, type Reaction } from "../lib/reactions";
import { PageHeader, Segmented } from "../components/PageHeader";
import { SafeImage } from "../components/SafeImage";
import { FeedSidebar } from "../components/FeedSidebar";
import { SharedNewsCard } from "../components/SharedNewsCard";
import { mergeFeed, publisherName, webLink } from "../lib/news";
import { useFeedPage } from "../hooks/useFeedPage";
import { useCirclePosts } from "../hooks/useCirclePosts";
import { audienceFor, newestFirst } from "../lib/publishing";
import { useState, ChangeEvent, useMemo, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../App";
import { TierGate } from "../components/TierGate";
import { useCollection, createDocument, updateDocument, removeDocument } from "../hooks/useFirestore";
import { increment, orderBy, serverTimestamp, where } from "firebase/firestore";
import { uploadImage, isInlineImage, migrateDataUrlToStorage } from "../lib/uploadImage";
import ReportModal from "../components/ReportModal";
import {
  Globe,
  Heart,
  Users,
  MessageCircle,
  Share2,
  MoreHorizontal,
  Image as ImageIcon,
  Send,
  Repeat2,
  Link as LinkIcon,
  X as CloseIcon,
  Check,
  Flag,
  Play,
  User,
  Building2,
  Trash2,
  Sparkles,
  Loader2,
  Quote,
  Newspaper,
  Clock,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { notify, technicalTip } from "../lib/actions";
import { toast, confirmDialog } from "../lib/dialogs";

const getVideoInfo = (content: string) => {
  const youtubeRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const vimeoRegex = /(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/(?:[^\/\n\s]+\/)?|album\/\d+\/video\/|video\/|)(\d+)(?:$|\/|\?)/;
  const ytMatch = content.match(youtubeRegex);
  if (ytMatch) return { type: "youtube", id: ytMatch[1] };
  const vimeoMatch = content.match(vimeoRegex);
  if (vimeoMatch) return { type: "vimeo", id: vimeoMatch[1] };
  return null;
};

/* ============================================================
   CommentsModal — restyled discussion drawer
   ============================================================ */
function CommentsModal({ post, onClose, setReportingItem }: { post: any; onClose: () => void; setReportingItem: (item: any) => void }) {
  const { user, profile } = useAuth();
  const [commentText, setCommentText] = useState("");
  const [quotingComment, setQuotingComment] = useState<any>(null);
  const isNews = post.type === "news";
  const basePath = isNews ? "news" : "posts";
  const { data: comments, loading } = useCollection<any>(`${basePath}/${post.id}/comments`, [orderBy("createdAt", "asc")]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sendNotification = (commentId: string) => {
    // A story has no author to notify: its authorUid is the admin who added it.
    if (isNews || user?.uid === post.authorUid) return;
    notify({ event: "comment", postId: post.id, commentId });
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const commentData: any = {
        content: commentText,
        authorUid: user?.uid,
        authorName: user?.displayName,
        authorPhoto: user?.photoURL,
        authorJobTitle: profile?.jobTitle || "",
      };
      if (quotingComment) {
        commentData.quote = { authorName: quotingComment.authorName, content: quotingComment.content };
      }
      const saved = await createDocument(`${basePath}/${post.id}/comments`, commentData);
      // The comment is already saved, so a failed count must not look like a failed comment.
      updateDocument(basePath, post.id, { commentsCount: increment(1) }).catch((err) => console.error("Comment count failed:", err));
      if (saved) sendNotification(saved.id);
      setCommentText("");
      setQuotingComment(null);
    } catch (err) {
      console.error("Comment error:", err);
      toast("Your comment wasn't saved. Check that your email is verified, then try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} onClick={onClose} className="absolute inset-0 bg-ink/60 backdrop-blur-sm" />
      <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20, transition: LEAVE }} className="bg-bg-card border border-border-main rounded-2xl dialog-panel shadow-raised w-full max-w-lg relative z-10 overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-border-main flex items-center justify-between sticky top-0 bg-bg-card z-20">
          <div>
            <p className="eyebrow tabular text-text-body/55">Thread</p>
            <h2 className="font-display text-xl text-text-heading">Discussion</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-bg-main rounded-lg transition-colors text-text-body/60">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
          {/* Original post */}
          {isNews ? (
          <div className="pb-5 border-b border-border-main">
            <p className="text-[13px] text-text-body">{publisherName(post.source) || "Industry news"}</p>
            <p className="text-[15px] font-medium text-text-heading leading-snug mt-1">{post.title}</p>
            {post.description && <p className="text-[14px] text-text-body leading-relaxed line-clamp-3 mt-1.5">{post.description}</p>}
          </div>
          ) : (
          <div className="flex gap-3 pb-5 border-b border-border-main">
            <img src={post.authorPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${post.authorName}`} className="w-9 h-9 rounded-lg border border-border-main shrink-0" alt="" />
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text-heading leading-tight">{post.authorName}</p>
              {post.authorJobTitle && <p className="eyebrow tabular text-text-body/55 mt-0.5">{post.authorJobTitle}</p>}
              <p className="text-[14px] text-text-body leading-relaxed mt-2">{post.content}</p>
            </div>
          </div>
          )}

          {/* Comments */}
          {loading ? (
            <p className="text-center py-10 eyebrow tabular text-text-body/40 animate-pulse">Loading contributions…</p>
          ) : comments.length === 0 ? (
            <div className="text-center py-10">
              <MessageCircle className="w-8 h-8 text-text-body/25 mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-text-body/50 text-[14px]">No comments yet. Start the conversation.</p>
            </div>
          ) : (
            comments.map((comment: any) => (
              <div key={comment.id} className="flex gap-3">
                <img src={comment.authorPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${comment.authorName}`} className="w-8 h-8 rounded-lg border border-border-main shrink-0" alt="" />
                <div className="flex-1 bg-bg-main rounded-xl p-3 border border-border-main">
                  <div className="flex items-start justify-between mb-1.5 gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-text-heading leading-tight truncate">{comment.authorName}</p>
                      {comment.authorJobTitle && <p className="eyebrow tabular text-text-body/55 mt-0.5">{comment.authorJobTitle}</p>}
                    </div>
                    <p className="eyebrow tabular text-text-body/40 shrink-0">
                      {comment.createdAt?.seconds ? formatDistanceToNow(comment.createdAt.seconds * 1000) + " ago" : "Just now"}
                    </p>
                  </div>

                  {comment.quote && (
                    <div className="mt-1 mb-2 px-3 py-2 bg-bg-card border-l-2 border-accent rounded-r-lg">
                      <p className="eyebrow tabular text-accent mb-1 flex items-center gap-1">
                        <Quote className="w-3 h-3" strokeWidth={1.75} />
                        {comment.quote.authorName} wrote
                      </p>
                      <p className="text-[12px] italic text-text-body/75 line-clamp-2 leading-relaxed">"{comment.quote.content}"</p>
                    </div>
                  )}
                  <p className="text-[14px] text-text-body leading-relaxed">{comment.content}</p>

                  <div className="mt-2 flex justify-end gap-2">
                    <button onClick={() => setQuotingComment(comment)} className="eyebrow tabular text-text-body/40 hover:text-text-heading transition-colors flex items-center gap-1">
                      <Quote className="w-2.5 h-2.5" /> Quote
                    </button>
                    <button onClick={() => setReportingItem({ item: comment, type: "comment", path: `${basePath}/${post.id}/comments/${comment.id}` })} className="eyebrow tabular text-text-body/30 hover:text-rust transition-colors flex items-center gap-1">
                      <Flag className="w-2.5 h-2.5" /> Report
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Reply composer */}
        <div className="p-4 border-t border-border-main bg-bg-main">
          <AnimatePresence>
            {quotingComment && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6, transition: LEAVE }} className="mb-3 p-3 bg-bg-card border border-border-main rounded-xl flex items-start gap-3 relative">
                <div className="absolute top-0 left-0 w-1 h-full bg-accent rounded-l-xl" />
                <Quote className="w-4 h-4 text-accent shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 overflow-hidden">
                  <div className="flex items-center justify-between mb-1">
                    <p className="eyebrow tabular text-accent">REPLYING TO {quotingComment.authorName}</p>
                    <button onClick={() => setQuotingComment(null)} className="p-1 hover:bg-bg-main rounded text-text-body/50">
                      <CloseIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[12px] text-text-body/70 italic line-clamp-2">"{quotingComment.content}"</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="flex gap-2">
            <img src={user?.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${user?.displayName || "U"}`} className="w-9 h-9 rounded-lg border border-border-main shrink-0" alt="" />
            <div className="flex-1 flex gap-2">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment…"
                className="flex-1 bg-bg-card border border-border-main rounded-xl px-4 py-2.5 text-[14px] focus:border-text-heading outline-none transition-colors"
                onKeyDown={(e) => { if (e.key === "Enter") handleAddComment(); }}
              />
              <button onClick={handleAddComment} disabled={!commentText.trim() || isSubmitting} className="bg-text-heading text-bg-card p-2.5 rounded-xl disabled:opacity-40 hover:brightness-110 transition-all" aria-label="Send comment">
                <Send className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/* ============================================================
   RepostModal — restyled share & repost surface
   ============================================================ */
function RepostModal({ post, onClose }: { post: any; onClose: () => void }) {
  const { user, profile, isAdmin } = useAuth();
  const [repostText, setRepostText] = useState("");
  const [copied, setCopied] = useState(false);
  const [isReposting, setIsReposting] = useState(false);
  const isNews = post.type === "news";
  const summary: string = isNews ? post.title || "" : post.content || "";

  const handleRepost = async () => {
    if (isReposting) return;
    setIsReposting(true);
    try {
      const repostData: any = {
        content: isNews
          ? repostText.trim() || summary
          : repostText.trim() ? `${repostText}\n\n--- Reposted ---\n${post.content}` : post.content,
        authorUid: user?.uid,
        authorName: user?.displayName || "Anonymous",
        authorJobTitle: profile?.jobTitle || "",
        likesCount: 0,
        commentsCount: 0,
        isRepost: true,
        audience: isAdmin ? "everyone" : "connections",
        originalAuthor: isNews ? publisherName(post.source) || "industry news" : post.authorName || "a member",
      };
      if (user?.photoURL) repostData.authorPhoto = user.photoURL;
      if (isNews && webLink(post.url)) {
        repostData.sharedNews = { id: post.id, title: post.title, url: post.url, source: post.source || "", image: post.image || "" };
      } else if (post.sharedNews) {
        repostData.sharedNews = post.sharedNews;
      }
      await createDocument("posts", repostData);
      onClose();
    } catch (err: any) {
      console.error("Repost error:", err);
      toast("Failed to repost. Please check your permissions and try again.");
    } finally {
      setIsReposting(false);
    }
  };

  const pageLink = `${window.location.origin}/${isNews ? "news" : "post"}/${post.id || "id"}`;

  const copyLink = () => {
    const link = pageLink;
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const shareOnSocial = (platform: string) => {
    // People outside Tankonomics can't open a members-only page, so a story is shared as the article itself.
    const link = encodeURIComponent((isNews && webLink(post.url)) || pageLink);
    const text = encodeURIComponent(summary.length > 100 ? summary.substring(0, 100) + "..." : summary);
    let url = "";
    switch (platform) {
      case "twitter": url = `https://twitter.com/intent/tweet?url=${link}&text=${text}`; break;
      case "linkedin": url = `https://www.linkedin.com/sharing/share-offsite/?url=${link}`; break;
      case "facebook": url = `https://www.facebook.com/sharer/sharer.php?u=${link}`; break;
    }
    window.open(url, "_blank");
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: LEAVE }} onClick={onClose} className="absolute inset-0 bg-ink/60 backdrop-blur-sm" />
      <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20, transition: LEAVE }} className="bg-bg-card border border-border-main rounded-2xl dialog-panel shadow-raised w-full max-w-md relative z-10 overflow-hidden">
        <div className="px-5 py-4 border-b border-border-main flex items-center justify-between">
          <div>
            <p className="eyebrow tabular text-text-body/55">Distribute</p>
            <h2 className="font-display text-xl text-text-heading">{isNews ? "Share this story" : "Share this post"}</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-bg-main rounded-lg transition-colors text-text-body/60">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Repost */}
          <div>
            <p className="eyebrow tabular text-text-body/55 mb-2 flex items-center gap-2">
              <Repeat2 className="w-3.5 h-3.5" strokeWidth={1.75} /> Repost to your feed
            </p>
            <textarea
              value={repostText}
              onChange={(e) => setRepostText(e.target.value)}
              placeholder="Add a comment (optional)…"
              className="w-full bg-bg-main border border-border-main rounded-xl p-3 text-[14px] focus:border-text-heading outline-none h-20 resize-none transition-colors text-text-body placeholder:text-text-body/40"
            />
            <div className="mt-2 p-3 bg-bg-main border border-border-main rounded-lg italic text-[12px] text-text-body/65 line-clamp-2">
              "{summary}"
            </div>
            <button onClick={handleRepost} disabled={isReposting} className="mt-3 w-full inline-flex items-center justify-center gap-2 bg-text-heading text-bg-card py-3 rounded-xl text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all">
              {isReposting ? <><Loader2 className="w-4 h-4 animate-spin" /> Sharing…</> : <>Repost <Send className="w-4 h-4" strokeWidth={1.75} /></>}
            </button>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border-main" /></div>
            <p className="relative flex justify-center bg-bg-card eyebrow tabular text-text-body/40 px-3">OR</p>
          </div>

          {/* External share */}
          <div>
            <p className="eyebrow tabular text-text-body/55 mb-2 flex items-center gap-2">
              <LinkIcon className="w-3.5 h-3.5" strokeWidth={1.75} /> Share externally
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={copyLink} className="col-span-2 border border-border-main py-3 rounded-xl flex items-center justify-center gap-2 hover:border-text-heading hover:bg-bg-main transition-all text-text-heading">
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-accent" />
                    <span className="text-[13px] font-medium">Link copied</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="w-4 h-4 text-text-body/50" strokeWidth={1.75} />
                    <span className="text-[13px] font-medium">Copy link</span>
                  </>
                )}
              </button>
              <button onClick={() => shareOnSocial("linkedin")} className="bg-bg-main border border-border-main p-3 rounded-xl flex items-center justify-center gap-2 hover:border-text-heading transition-all">
                <div className="w-6 h-6 bg-[#0077b5] rounded-md flex items-center justify-center">
                  <svg className="w-3.5 h-3.5 text-white fill-current" viewBox="0 0 24 24"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" /></svg>
                </div>
                <span className="eyebrow tabular text-text-heading">LinkedIn</span>
              </button>
              <button onClick={() => shareOnSocial("twitter")} className="bg-bg-main border border-border-main p-3 rounded-xl flex items-center justify-center gap-2 hover:border-text-heading transition-all">
                <div className="w-6 h-6 bg-ink rounded-md flex items-center justify-center">
                  <svg className="w-3.5 h-3.5 text-white fill-current" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
                </div>
                <span className="eyebrow tabular text-text-heading">Twitter</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/* ============================================================
   ReactionPicker — restyled reactions cluster
   ============================================================ */
const REACTIONS: { type: Reaction; label: string; done: string; emoji: string }[] = [
  { type: "like", label: "Like", done: "Liked", emoji: "❤️" },
  { type: "celebrate", label: "Celebrate", done: "Celebrated", emoji: "🎉" },
  { type: "insightful", label: "Insight", done: "Insightful", emoji: "💡" },
];

function ReactionPicker({ post, mine, onReacted }: { post: any; mine: Reaction | ""; onReacted: (from: Reaction | "", to: Reaction | "") => void }) {
  const { user } = useAuth();
  const [showPicker, setShowPicker] = useState(false);
  // What was just chosen, shown until the saved record arrives.
  const [pending, setPending] = useState<Reaction | "" | null>(null);
  const saving = useRef(false);
  useEffect(() => { if (!saving.current) setPending(null); }, [mine]);
  const current = pending ?? mine;
  const chosen = REACTIONS.find((r) => r.type === current);
  const total = post.likesCount || 0;

  // After a tap on Like the other reactions stay open, so phones can reach them.
  const react = async (to: Reaction | "", keepOpen = false) => {
    setShowPicker(keepOpen);
    if (!user || saving.current || to === mine) return;
    saving.current = true;
    setPending(to);
    try {
      await saveReaction(user.uid, post.type === "news" ? "news" : "posts", post.id, mine, to);
      onReacted(mine, to);
      if (to && !mine && post.type !== "news" && user.uid !== post.authorUid) notify({ event: "reaction", postId: post.id });
    } catch (err) {
      console.error("Reaction error:", err);
      setPending(null);
      toast("Your reaction wasn't saved. Try again in a moment.", "error");
    } finally {
      saving.current = false;
    }
  };

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowPicker(true)}
      onMouseLeave={() => setShowPicker(false)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setShowPicker(false); }}
    >
      <button
        type="button"
        onClick={() => react(current ? "" : "like", !current)}
        aria-pressed={!!current}
        className={`flex items-center gap-2 min-h-11 text-[14px] ${current ? "text-rust font-medium" : "text-text-body hover:text-text-heading"}`}
      >
        {chosen && chosen.type !== "like" ? <span className="w-5 text-center" aria-hidden="true">{chosen.emoji}</span> : <LikeHeart on={current === "like"} />}
        <span>{chosen?.done || "Like"}</span>
        {total > 0 && <RollingNumber value={total} />}
      </button>
      <AnimatePresence>
        {showPicker && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96, transition: LEAVE }}
            className="absolute left-0 bottom-full bg-bg-card border border-border-main rounded-full px-1.5 shadow-raised flex items-center z-20"
          >
            {REACTIONS.map((r) => (
              <button
                key={r.type}
                type="button"
                onClick={() => react(current === r.type ? "" : r.type)}
                className={`w-11 h-11 rounded-full text-lg hover:scale-125 transition-transform ${current === r.type ? "bg-bg-main" : ""}`}
                title={r.label}
                aria-label={r.label}
                aria-pressed={current === r.type}
              >
                {r.emoji}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================
   Home — the feed page
   ============================================================ */
const OPEN_POSTS = [where("audience", "==", "everyone")];

function AudienceIcon({ audience, own }: { audience?: string; own: boolean }) {
  const open = audience === "everyone";
  const label = open ? "Seen by everyone on Tankonomics" : own ? "Seen by your connections" : "Seen by the author's connections";
  const Icon = open ? Globe : Users;
  return <span role="img" aria-label={label} title={label} className="shrink-0"><Icon className="w-3.5 h-3.5" strokeWidth={1.75} /></span>;
}

type FeedFilter = "all" | "posts" | "news";
const FEED_FILTERS: { key: FeedFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "posts", label: "Posts" },
  { key: "news", label: "News" },
];

export default function Home() {
  const MAX_POST_CHARS = 2500;
  const { user, profile, isAdmin, ownedCompanies, tier } = useAuth();
  const [newPost, setNewPost] = useState("");
  const [postImage, setPostImage] = useState<string | null>(null);
  const [postImageFile, setPostImageFile] = useState<File | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [uploaded, setUploaded] = useState<number | null>(null);
  const myReaction = useMyReactions(user?.uid);
  const [composerOpen, setComposerOpen] = useState(false);
  const [postError, setPostError] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const openComposer = () => {
    setComposerOpen(true);
    setTimeout(() => composerRef.current?.focus(), 0);
  };
  const [postAsCompanyId, setPostAsCompanyId] = useState<string | null>(null);
  const [sharingPost, setSharingPost] = useState<any>(null);
  const [viewingCommentsPost, setViewingCommentsPost] = useState<any>(null);
  const [reportingItem, setReportingItem] = useState<{ item: any; type: string; path: string } | null>(null);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isGeneratingTip, setIsGeneratingTip] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const showParam = searchParams.get("show");
  const show: FeedFilter = showParam === "news" || showParam === "posts" ? showParam : "all";
  const [postLimit, setPostLimit] = useState(20);
  const [newsLimit, setNewsLimit] = useState(20);

  useEffect(() => {
    if (ownedCompanies.length === 1 && !postAsCompanyId) {
      setPostAsCompanyId(ownedCompanies[0].id);
    }
  }, [ownedCompanies]);

  // Posts open to everyone are live; posts kept to connections come from the server.
  const openPosts = useFeedPage("posts", postLimit, show !== "news", OPEN_POSTS);
  const circle = useCirclePosts(postLimit, show !== "news");
  const newsPage = useFeedPage("news", newsLimit, show !== "posts");

  const postsPage = useMemo(() => {
    const all = [...openPosts.items, ...circle.items].sort(newestFirst);
    return {
      items: all.slice(0, postLimit),
      hasMore: openPosts.hasMore || circle.hasMore || all.length > postLimit,
      // Open posts show at once; the rest join when the server answers.
      loading: openPosts.loading || (circle.loading && openPosts.items.length === 0),
      loadingMore: openPosts.loadingMore || circle.loadingMore,
      failed: openPosts.failed || circle.failed,
    };
  }, [openPosts, circle.items, circle.hasMore, circle.loading, circle.loadingMore, circle.failed, postLimit]);

  const loading = postsPage.loading || newsPage.loading;
  const loadingMore = postsPage.loadingMore || newsPage.loadingMore;
  const loadFailed = postsPage.failed || newsPage.failed;
  const hasMore = (show !== "news" && postsPage.hasMore) || (show !== "posts" && newsPage.hasMore);

  const loadMore = () => {
    // In "All", older posts come first; older news follows once every post is loaded.
    if (show !== "news" && postsPage.hasMore) {
      const next = postLimit + 20;
      setPostLimit(next);
      // Always hold enough stories to fill the gaps between the posts.
      if (show === "all") setNewsLimit((n) => Math.max(n, Math.ceil(next / 3) + 1));
    } else {
      setNewsLimit((n) => n + 20);
    }
  };

  const combinedFeed = useMemo(
    () => mergeFeed(show === "news" ? [] : postsPage.items, show === "posts" ? [] : newsPage.items, show === "news" || !postsPage.hasMore),
    [show, postsPage.items, newsPage.items, postsPage.hasMore],
  );

  const audience = audienceFor(ownedCompanies, isAdmin, postAsCompanyId);

  const videoPreview = useMemo(() => getVideoInfo(newPost), [newPost]);

  // -------- handlers (preserved from previous version) --------
  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPostError("");
    if (!file.type.startsWith("image/")) {
      setPostError("Please pick an image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPostError(`Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 10 MB.`);
      return;
    }
    if (postImage && postImage.startsWith("blob:")) URL.revokeObjectURL(postImage);
    setPostImageFile(file);
    setPostImage(URL.createObjectURL(file));
  };

  const clearPostImage = () => {
    if (postImage && postImage.startsWith("blob:")) URL.revokeObjectURL(postImage);
    setPostImage(null);
    setPostImageFile(null);
  };

  const handlePost = async () => {
    if ((!newPost.trim() && !postImageFile) || isPosting) return;
    setIsPosting(true);
    setPostError("");
    const videoInfo = getVideoInfo(newPost);
    const selectedCompany = ownedCompanies.find((c) => c.id === postAsCompanyId);

    try {
      if (!user) throw new Error("Must be logged in to share post");

      let uploadedImageUrl: string | null = null;
      if (postImageFile) {
        try {
          uploadedImageUrl = await uploadImage(postImageFile, { folder: "posts", onProgress: (p) => setUploaded(p * 0.92) });
        } catch (uploadErr: any) {
          throw new Error(`Image upload failed: ${uploadErr?.message || uploadErr}`);
        }
      }

      let authorPhotoSafe: string | null = selectedCompany ? selectedCompany.logo : (profile?.photoURL || user.photoURL || null);
      if (isInlineImage(authorPhotoSafe)) {
        try {
          authorPhotoSafe = await migrateDataUrlToStorage(authorPhotoSafe, "profile");
        } catch {
          authorPhotoSafe = null;
        }
      }

      let companyLogoSafe: string | null = selectedCompany?.logo ?? null;
      if (isInlineImage(companyLogoSafe)) {
        try {
          companyLogoSafe = await migrateDataUrlToStorage(companyLogoSafe, "companies");
        } catch {
          companyLogoSafe = null;
        }
      }

      const postData: any = {
        content: newPost,
        authorUid: user.uid,
        authorName: selectedCompany ? selectedCompany.name : (profile?.displayName || user.displayName || "Anonymous"),
        authorPhoto: authorPhotoSafe,
        authorJobTitle: selectedCompany ? `${selectedCompany.name} Admin` : (profile?.jobTitle || "Professional"),
        likesCount: 0,
        commentsCount: 0,
        reactions: {},
        audience,
      };
      if (selectedCompany) {
        postData.companyId = selectedCompany.id;
        postData.companyName = selectedCompany.name;
        postData.companyLogo = companyLogoSafe;
      }
      if (uploadedImageUrl) postData.image = uploadedImageUrl;
      if (videoInfo) postData.video = videoInfo;

      // Sanitised diagnostic
      const debugPayload = Object.fromEntries(
        Object.entries(postData).map(([k, v]) => [
          k,
          typeof v === "string" && v.length > 120 ? `${v.slice(0, 120)}…(${v.length} chars)` : v,
        ]),
      );
      console.log("[post] creating with payload:", debugPayload);

      const result = await createDocument("posts", postData);
      if (!result) throw new Error("The server rejected the post. Please check your profile is complete and try again.");
      setNewPost("");
      clearPostImage();
      setComposerOpen(false);
      if (audience === "connections") circle.reload();
    } catch (error: any) {
      console.error("Post creation failed:", error);
      const msg = error?.message || "Unknown error";
      const isPermissionError = msg.includes("PERMISSION_DENIED") || msg.includes("insufficient permissions");
      setPostError(isPermissionError ? "Permission denied. Please ensure your profile is fully set up." : `Failed to share post: ${msg}`);
    } finally {
      setIsPosting(false);
      setUploaded(null);
    }
  };

  const handleTechnicalTip = async () => {
    if (!newPost.trim() || isGeneratingTip) return;
    setPostError("");
    const isCompanyUser = !!profile?.companyId;
    const canUseAI = profile?.isPro || isCompanyUser || isAdmin;
    if (!canUseAI) {
      setPostError("Technical Insight is a premium feature for Pro members and companies managed on Tankonomics.");
      return;
    }
    setIsGeneratingTip(true);
    try {
      const generated = await technicalTip(newPost);
      if (generated) setNewPost(generated);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : "The insight could not be written.");
    } finally {
      setIsGeneratingTip(false);
    }
  };

  /* ---------------- Render ---------------- */
  const currentIdentityLogo = postAsCompanyId
    ? ownedCompanies.find((c) => c.id === postAsCompanyId)?.logo
    : user?.photoURL;
  const currentIdentityName = postAsCompanyId
    ? ownedCompanies.find((c) => c.id === postAsCompanyId)?.name
    : profile?.displayName || user?.displayName;

  const identityAvatar = currentIdentityLogo || `https://api.dicebear.com/7.x/initials/svg?seed=${currentIdentityName}`;

  // Like, comment and share: the same row for posts and news.
  const actions = (item: any) => (
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4 sm:gap-6">
          <ReactionPicker
            post={item}
            mine={myReaction(item.type === "news" ? "news" : "posts", item.id)}
            onReacted={(from, to) => circle.patch(item.id, (p) => withReaction(p, from, to))}
          />
          <button
            type="button"
            onClick={() => setViewingCommentsPost(item)}
            className="flex items-center gap-2 text-[14px] text-text-body hover:text-text-heading min-h-11"
          >
            <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>Comment</span>
            {(item.commentsCount || 0) > 0 && <span className="tabular">{item.commentsCount}</span>}
          </button>
        </div>
        {/* A post kept to someone's connections isn't passed on by others. */}
        {(item.type === "news" || item.audience === "everyone" || item.authorUid === user?.uid) && (
          <button
            onClick={() => setSharingPost(item)}
            type="button"
            className="flex items-center gap-2 text-[14px] text-text-body hover:text-text-heading min-h-11"
          >
            <Share2 className="w-4 h-4" strokeWidth={1.75} />
            <span className="max-[430px]:sr-only">Share</span>
          </button>
        )}
      </div>
  );

  return (
    <div className="page-frame pt-3 md:pt-4 pb-8">
    <div>
      <PageHeader
        title="Feed"
        add={{ label: "Create post", onClick: openComposer, allowed: tier !== "A" }}
      >
        {/* Kept in the address, so a filtered feed can be linked to */}
        <Segmented label="Show in the feed" value={show} options={FEED_FILTERS} onChange={(k) => setSearchParams(k === "all" ? {} : { show: k })} />
      </PageHeader>

      <div className="grid grid-cols-1 min-[1100px]:grid-cols-[minmax(0,1fr)_300px] gap-8 items-start">
      <div className="min-w-0">

      {/* Composer — posting needs tier B or above, as before */}
      {tier === "A" ? (
        <div className="mb-4"><TierGate requiredTier="B" compact /></div>
      ) : composerOpen && (
      <div className="bg-bg-card border border-border-main rounded-lg p-4 md:p-5 mb-4">
        {/* Posting identity */}
        <div className="flex items-center gap-3 mb-3">
          <img src={identityAvatar} className="w-10 h-10 rounded-full border border-border-main object-cover shrink-0" alt="" />
          <div className="min-w-0">
            <label htmlFor="posting-as" className="block text-[12px] text-text-body">Posting as</label>
            {ownedCompanies.length > 0 ? (
              <select
                id="posting-as"
                value={postAsCompanyId || ""}
                onChange={(e) => setPostAsCompanyId(e.target.value || null)}
                className="mt-0.5 bg-bg-card border border-border-main rounded-md px-2 py-1 text-[14px] font-medium text-text-heading max-w-full"
              >
                <option value="">{profile?.displayName || user?.displayName || "Yourself"} (you)</option>
                {ownedCompanies.map((co) => (
                  <option key={co.id} value={co.id}>{co.name} (company)</option>
                ))}
              </select>
            ) : (
              <p id="posting-as" className="text-[14px] font-medium text-text-heading truncate">{currentIdentityName}</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
            <div className="relative">
              <textarea
                ref={composerRef}
                value={newPost}
                onChange={(e) => setNewPost(e.target.value.slice(0, MAX_POST_CHARS))}
                placeholder="Share an update…"
                aria-label="Post text"
                className="w-full bg-bg-card border border-border-main rounded-lg p-3 pb-8 text-[15px] text-text-heading focus:border-primary outline-none resize-none h-28 md:h-32 placeholder:text-text-body/60"
              />
              <div
                className={`absolute bottom-3 right-3 text-[12px] tabular px-1.5 rounded ${
                  newPost.length > MAX_POST_CHARS * 0.9 ? "bg-rust/10 text-rust" : "text-text-body"
                }`}
                aria-label="Characters left"
              >
                {MAX_POST_CHARS - newPost.length}
              </div>
            </div>

            {/* Video preview */}
            {videoPreview && (
              <div className="relative mt-2 rounded-xl overflow-hidden aspect-video bg-bg-main border border-border-main">
                <div className="absolute inset-0 flex items-center justify-center bg-ink/30 opacity-0 hover:opacity-100 transition-opacity z-10">
                  <div className="bg-bg-card/30 backdrop-blur-md p-3 rounded-full">
                    <Play className="w-7 h-7 text-white fill-current" />
                  </div>
                </div>
                {videoPreview.type === "youtube" ? (
                  <iframe width="100%" height="100%" src={`https://www.youtube.com/embed/${videoPreview.id}?controls=0`} title="Video Preview" frameBorder="0" className="pointer-events-none" />
                ) : (
                  <iframe src={`https://player.vimeo.com/video/${videoPreview.id}?background=1`} width="100%" height="100%" frameBorder="0" className="pointer-events-none" />
                )}
                <div className="absolute top-2 left-2 px-2 py-1 bg-ink/85 rounded text-[12px] text-white z-20">
                  {videoPreview.type === "youtube" ? "YouTube" : "Vimeo"} video
                </div>
              </div>
            )}

            {/* Image preview */}
            {postImage && (
              <div className="relative inline-block mt-2">
                <img src={postImage} className="max-h-48 rounded-xl border border-border-main" alt="Preview" />
                <button
                  onClick={clearPostImage}
                  className="absolute -top-2 -right-2 bg-ink text-white p-1.5 rounded-full shadow-lg hover:bg-rust transition-colors"
                  aria-label="Remove image"
                >
                  <CloseIcon className="w-3 h-3" />
                </button>
              </div>
            )}
        </div>

        {postError && (
          <p role="alert" className="mt-3 text-[14px] text-rust bg-rust/5 border border-rust/20 rounded-md px-3 py-2">
            {postError}
          </p>
        )}

        {/* Composer footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-border-main">
          <div className="flex items-center gap-1">
            <label className="flex items-center gap-2 text-[14px] text-text-body hover:text-text-heading px-2.5 py-2 hover:bg-bg-main rounded-md cursor-pointer">
              <ImageIcon className="w-4 h-4" strokeWidth={1.75} />
              <span>Photo</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload} />
            </label>
            <button
              type="button"
              onClick={handleTechnicalTip}
              disabled={!newPost.trim() || isGeneratingTip}
              title="Rewrites your draft with an added technical note, using AI"
              className="flex items-center gap-2 text-[14px] text-text-body hover:text-text-heading px-2.5 py-2 hover:bg-bg-main rounded-md disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isGeneratingTip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" strokeWidth={1.75} />}
              <span>Technical insight (AI)</span>
            </button>
          </div>
          <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
            <p className="flex items-center gap-1.5 text-[13px] text-text-body mr-2">
              {audience === "everyone" ? <Globe className="w-4 h-4" strokeWidth={1.75} /> : <Users className="w-4 h-4" strokeWidth={1.75} />}
              Seen by {audience === "everyone" ? "everyone on Tankonomics" : "your connections"}
            </p>
            <button
              type="button"
              onClick={() => { setComposerOpen(false); setPostError(""); }}
              className="px-3 py-2 rounded-lg text-[14px] font-medium text-text-body hover:bg-bg-main"
            >
              Cancel
            </button>
            <ProgressButton
              label="Post"
              busyLabel={postImageFile ? "Uploading your photo" : "Posting"}
              busy={isPosting}
              progress={uploaded}
              disabled={!newPost.trim() && !postImage}
              onClick={handlePost}
              className="min-w-28"
            />
          </div>
        </div>
      </div>
      )}

      {/* Feed */}
      <div className="space-y-6">
        {loadFailed && (
          <p role="alert" className="text-[14px] text-rust bg-rust/5 border border-rust/20 rounded-md px-3 py-2">
            Part of the feed couldn't be loaded. Reload the page to try again.
          </p>
        )}
        <Handoff loading={loading} skeleton={<SkeletonCards count={3} media />} className="space-y-6">
          {combinedFeed.map((item: any) => {
              if (item.type === "news") {
                const publisher = publisherName(item.source);
                return (
                  <article key={item.id} className={`bg-bg-card border border-border-main rounded-lg overflow-hidden ${item.isFeatured ? "glow-pulse" : "glow-hover"}`}>
                    <p className="px-5 pt-4 flex flex-wrap items-center gap-x-2 text-[13px] text-text-body">
                      <Newspaper className="w-4 h-4" strokeWidth={1.75} />
                      <span className="font-medium text-text-heading">Industry news</span>
                      {publisher && <><span aria-hidden="true">·</span><span>{publisher}</span></>}
                      <span aria-hidden="true">·</span>
                      <span>Added {item.createdAt?.seconds ? formatDistanceToNow(item.createdAt.seconds * 1000) + " ago" : "just now"}</span>
                      {item.isOfficial && <span className="inline-flex px-1.5 py-0.5 rounded bg-accent/10 text-accent text-[12px] font-medium">Official update</span>}
                    </p>
                    <div className="p-5 pt-3 flex flex-col sm:flex-row gap-4">
                      <SafeImage
                        src={item.image}
                        className="w-full sm:w-52 aspect-video rounded-md border border-border-main object-cover shrink-0 self-start"
                        fallback={<Newspaper className="w-7 h-7" strokeWidth={1.5} />}
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[17px] font-semibold leading-snug">
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-text-heading hover:underline">
                            {item.title}
                          </a>
                        </h3>
                        {item.description && <p className="text-[14px] text-text-body line-clamp-2 mt-1.5">{item.description}</p>}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 mt-3 text-[14px] font-medium text-primary hover:underline"
                        >
                          Read article{publisher ? ` at ${publisher}` : ""}
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span className="sr-only">(opens the publisher's site in a new tab)</span>
                        </a>
                      </div>
                    </div>
                    <div className="px-5 py-2.5 border-t border-border-main">
                      {actions(item)}
                    </div>
                  </article>
                );
              }

              return (
                <motion.div
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={item.id}
                  className="bg-bg-card border border-border-main rounded-lg overflow-hidden glow-hover"
                >
                  {/* Card header */}
                  <div className="px-5 py-4 flex items-center justify-between">
                    <Link to={`/profile/${item.authorUid}`} className="flex items-center gap-3 min-w-0 group/author">
                      <img
                        src={item.authorPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${item.authorName}`}
                        className="w-11 h-11 rounded-full border border-border-main object-cover shrink-0"
                        alt=""
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-medium text-[15px] text-text-heading leading-tight group-hover/author:text-accent transition-colors truncate">
                            {item.authorName}
                          </h3>
                          {item.companyId && (
                            <span className="inline-flex items-center gap-1 text-[12px] bg-bg-main border border-border-main text-text-body px-1.5 py-0.5 rounded">
                              <Building2 className="w-3 h-3" strokeWidth={1.75} />
                              Company
                            </span>
                          )}
                          {item.isRepost && (
                            <span className="inline-flex items-center gap-1 text-[12px] bg-bg-main border border-border-main text-text-body px-1.5 py-0.5 rounded">
                              <Repeat2 className="w-3 h-3" strokeWidth={1.75} />
                              Shared from {item.originalAuthor}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[13px] text-text-body min-w-0">
                          {item.authorJobTitle && (
                            <p className="truncate">{item.authorJobTitle}</p>
                          )}
                          {item.authorJobTitle && <span aria-hidden="true">·</span>}
                          <p className="shrink-0">
                            {item.createdAt?.seconds ? formatDistanceToNow(item.createdAt.seconds * 1000) + " ago" : "Just now"}
                          </p>
                          <span aria-hidden="true">·</span>
                          <AudienceIcon audience={item.audience} own={item.authorUid === user?.uid} />
                        </div>
                      </div>
                    </Link>

                    <div className="relative">
                      <button
                        onClick={() => setActiveMenu(activeMenu === item.id ? null : item.id)}
                        className="p-2 text-text-body/45 hover:text-text-heading hover:bg-bg-main rounded-lg transition-all"
                        aria-label="More"
                      >
                        <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                      <AnimatePresence>
                        {activeMenu === item.id && (
                          <>
                            <div className="fixed inset-0 z-20" onClick={() => setActiveMenu(null)} />
                            <motion.div
                              initial={{ opacity: 0, scale: 0.96, y: 6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.96, y: 6, transition: LEAVE }}
                              className="absolute right-0 mt-2 w-44 bg-bg-card border border-border-main rounded-xl shadow-raised z-30 overflow-hidden"
                            >
                              <button
                                onClick={() => {
                                  setReportingItem({ item, type: "post", path: `posts/${item.id}` });
                                  setActiveMenu(null);
                                }}
                                className="w-full flex items-center gap-2 px-4 py-2.5 text-[13px] text-text-body hover:bg-bg-main hover:text-rust transition-all"
                              >
                                <Flag className="w-3.5 h-3.5" strokeWidth={1.75} /> Report post
                              </button>
                              {(user?.uid === item.authorUid || isAdmin) && (
                                <HoldButton
                                  label="Hold to delete"
                                  icon={Trash2}
                                  question="Delete this post?"
                                  onConfirm={async () => {
                                    setActiveMenu(null);
                                    try {
                                      await removeDocument("posts", item.id);
                                      if (item.audience !== "everyone") circle.reload();
                                    } catch (err) {
                                      console.error("Delete error:", err);
                                      toast("The post wasn't deleted. Try again in a moment.", "error");
                                    }
                                  }}
                                  className="w-full flex items-center min-h-11 px-4 text-[13px] text-rust hover:bg-rust/5 border-t border-border-main"
                                />
                              )}
                            </motion.div>
                          </>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="px-5 pb-4">
                    <p className="text-[15px] text-text-heading whitespace-pre-wrap leading-relaxed">{item.content}</p>
                    {item.sharedNews && <SharedNewsCard news={item.sharedNews} />}

                    {item.video && (
                      <div className="mt-4 rounded-xl overflow-hidden aspect-video bg-bg-main border border-border-main">
                        {item.video.type === "youtube" ? (
                          <iframe width="100%" height="100%" src={`https://www.youtube.com/embed/${item.video.id}`} title="YouTube video player" frameBorder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
                        ) : (
                          <iframe src={`https://player.vimeo.com/video/${item.video.id}`} width="100%" height="100%" frameBorder="0" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
                        )}
                      </div>
                    )}

                    {item.image && (
                      <SafeImage
                        src={item.image}
                        alt="Image attached to this post"
                        className="mt-4 w-full aspect-video rounded-md border border-border-main bg-bg-main object-contain"
                      />
                    )}
                  </div>

                  {/* Footer */}
                  <div className="px-5 py-2.5 border-t border-border-main flex flex-col gap-2">
                    {item.reactions && Object.values(item.reactions).some((v) => (v as number) > 0) && (
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-1.5">
                          {item.reactions.like > 0 && <span className="bg-bg-card border border-border-main rounded-full px-1 py-0.5 text-[10px] z-10">❤️</span>}
                          {item.reactions.celebrate > 0 && <span className="bg-bg-card border border-border-main rounded-full px-1 py-0.5 text-[10px] z-[5]">🎉</span>}
                          {item.reactions.insightful > 0 && <span className="bg-bg-card border border-border-main rounded-full px-1 py-0.5 text-[10px]">💡</span>}
                        </div>
                        <p className="text-[13px] text-text-body">
                          {Object.entries(item.reactions)
                            .filter(([, count]) => (count as number) > 0)
                            .map(([type, count]) => `${count} ${type}${(count as number) > 1 ? "s" : ""}`)
                            .join(" · ")}
                        </p>
                      </div>
                    )}

                    {actions(item)}
                  </div>
                </motion.div>
              );
            })}
        </Handoff>

        {!loading && !loadFailed && combinedFeed.length === 0 && (
          <div className="bg-bg-card border border-border-main rounded-lg px-5 py-6">
            <p className="text-[15px] font-medium text-text-heading">{show === "news" ? "No news yet" : "No posts yet"}</p>
            <p className="text-[14px] text-text-body mt-0.5">
              {show === "news" ? "Industry stories will appear here." : "Posts from members and companies will appear here."}
            </p>
          </div>
        )}

        {!loading && hasMore && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="w-full inline-flex items-center justify-center gap-2 bg-bg-card border border-border-main rounded-lg px-4 py-3 text-[14px] font-medium text-primary hover:bg-bg-main disabled:opacity-60"
          >
            {loadingMore ? <><Loader2 className="w-4 h-4 animate-spin" /> Loading…</> : "Load more"}
          </button>
        )}
      </div>

      </div>
      <FeedSidebar />
      </div>

      <AnimatePresence>
        {sharingPost && <RepostModal post={sharingPost} onClose={() => setSharingPost(null)} />}
        {viewingCommentsPost && <CommentsModal post={viewingCommentsPost} onClose={() => setViewingCommentsPost(null)} setReportingItem={setReportingItem} />}
        {reportingItem && <ReportModal item={reportingItem.item} type={reportingItem.type} path={reportingItem.path} onClose={() => setReportingItem(null)} />}
      </AnimatePresence>
    </div>
    </div>
  );
}

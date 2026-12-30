/**
 * PostDetail — single post / forum topic / group post view.
 *
 * Restyled. Routing-based content type detection and Firestore paths preserved
 * verbatim (forum_topics use /posts subcollection; everything else uses
 * /comments). Comment count increment logic preserved.
 */

import { LikeHeart, RollingNumber } from "../components/Effects";
import { toast } from "../lib/dialogs";
import { saveReaction, useMyReactions, withReaction } from "../lib/reactions";
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  doc,
  getDoc,
  collection,
  orderBy,
  serverTimestamp,
  addDoc,
  arrayRemove,
  arrayUnion,
  updateDoc,
  increment,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../App";
import { useCollection } from "../hooks/useFirestore";
import {
  ExternalLink,
  Newspaper,
  MessageCircle,
  Share2,
  ChevronLeft,
  Clock,
  Flag,
  Send,
  Loader2,
  FileQuestion,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { SafeImage } from "../components/SafeImage";
import { SharedNewsCard } from "../components/SharedNewsCard";
import { publisherName, webLink } from "../lib/news";
import ShareModal from "../components/ShareModal";
import ReportModal, { ReportLink } from "../components/ReportModal";

export default function PostDetail() {
  const { postId, topicId, groupId, newsId } = useParams<{ postId?: string; topicId?: string; groupId?: string; newsId?: string }>();
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [content, setContent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const isNews = !!newsId;
  const contentType = isNews ? "news" : topicId ? "forum" : groupId ? "group" : "post";
  const isForumTopic = !!topicId;
  const isGroupPost = !!groupId && !!postId;

  const basePath = isNews ? "news" : isForumTopic ? "forum_topics" : isGroupPost ? `groups/${groupId}/posts` : "posts";
  const actualId = topicId || postId || newsId;
  const threadSubcollection = isForumTopic ? "posts" : "comments";

  useEffect(() => {
    if (!actualId) return;
    const fetchContent = async () => {
      setLoading(true);
      try {
        const docRef = doc(db, basePath, actualId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setContent({ id: docSnap.id, ...docSnap.data() });
        }
      } catch (err) {
        console.error("Error fetching content:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchContent();
  }, [actualId, basePath]);

  const { data: comments, loading: loadingComments } = useCollection<any>(
    content ? `${basePath}/${content.id}/${threadSubcollection}` : "",
    content ? [orderBy("createdAt", "asc")] : [],
    !!content,
  );

  const myReaction = useMyReactions(user?.uid);
  const reaction = content && !isForumTopic && !isGroupPost ? myReaction(isNews ? "news" : "posts", content.id) : "";
  const [liking, setLiking] = useState(false);
  const liked = isGroupPost ? !!user && content?.likes?.includes(user.uid) : reaction;

  const handleLike = async () => {
    if (!user || !content || liking) return;
    setLiking(true);
    try {
      if (isGroupPost) {
        await updateDoc(doc(db, basePath, content.id), {
          likes: liked ? arrayRemove(user.uid) : arrayUnion(user.uid),
          likesCount: increment(liked ? -1 : 1),
        });
        setContent((c: any) => ({
          ...c,
          likes: liked ? c.likes.filter((u: string) => u !== user.uid) : [...(c.likes || []), user.uid],
          likesCount: Math.max(0, (c.likesCount || 0) + (liked ? -1 : 1)),
        }));
      } else {
        const to = reaction ? "" : "like";
        await saveReaction(user.uid, isNews ? "news" : "posts", content.id, reaction, to);
        setContent((c: any) => withReaction(c, reaction, to));
      }
    } catch (err) {
      console.error("Like error:", err);
      toast("Your like wasn't saved. Try again in a moment.", "error");
    } finally {
      setLiking(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newComment.trim() || postingComment || !content) return;

    setPostingComment(true);
    try {
      await addDoc(collection(db, `${basePath}/${content.id}/${threadSubcollection}`), {
        ...(isForumTopic ? { topicId: content.id } : {}),
        content: newComment.trim(),
        authorUid: user.uid,
        authorName: profile?.displayName || user.displayName,
        authorPhoto: profile?.photoURL || user.photoURL,
        authorJobTitle: profile?.jobTitle || "Network Peer",
        createdAt: serverTimestamp(),
      });

      // The comment is already saved, so a failed count must not look like a failed comment.
      const contentRef = doc(db, basePath, content.id);
      updateDoc(
        contentRef,
        isForumTopic
          ? { replyCount: increment(1), updatedAt: serverTimestamp() }
          : { commentsCount: increment(1) },
      ).catch((err) => console.error("Comment count failed:", err));

      setNewComment("");
    } catch (err) {
      console.error("Comment error:", err);
    } finally {
      setPostingComment(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-main">
        <div className="w-10 h-10 border-2 border-text-heading border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!content) {
    return (
      <div className="min-h-screen bg-bg-main flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 bg-bg-card border border-border-main rounded-2xl flex items-center justify-center mb-6 text-text-heading">
          <FileQuestion className="w-7 h-7" strokeWidth={1.75} />
        </div>
        <p className="eyebrow tabular text-accent mb-2">Not found</p>
        <h2 className="font-display text-2xl text-text-heading mb-2">Content not found</h2>
        <p className="text-text-body mb-6 text-[14px]">This post may have been archived or removed.</p>
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 bg-text-heading text-bg-card px-5 py-3 rounded-xl text-[14px] font-medium hover:brightness-110 transition-all"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
          Go back
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-main">
      <div className="max-w-3xl mx-auto py-10 px-4">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-text-soft hover:text-text-heading transition-colors mb-8 group"
        >
          <span className="w-8 h-8 rounded-lg bg-bg-card border border-border-main flex items-center justify-center group-hover:bg-text-heading group-hover:text-bg-card group-hover:border-text-heading transition-all">
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <span className="eyebrow tabular">Back</span>
        </button>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-bg-card border border-border-main rounded-2xl overflow-hidden"
        >
          <div className="p-7">
            {/* Author header */}
            {isNews ? (
            <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-text-body mb-4">
              <Newspaper className="w-4 h-4" strokeWidth={1.75} />
              <span className="font-medium text-text-heading">Industry news</span>
              {publisherName(content.source) && <span>· {publisherName(content.source)}</span>}
              {content.createdAt?.seconds && <span>· Added {formatDistanceToNow(content.createdAt.seconds * 1000)} ago</span>}
              {content.isOfficial && <span className="inline-flex px-1.5 py-0.5 rounded bg-accent/10 text-accent text-[12px] font-medium">Official update</span>}
            </p>
            ) : (
            <div className="flex items-start justify-between mb-6">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={content.authorPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${content.authorName}`}
                  className="w-12 h-12 rounded-xl border border-border-main object-cover shrink-0"
                  alt=""
                />
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-text-heading leading-tight truncate">{content.authorName}</p>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    {content.authorJobTitle && (
                      <p className="eyebrow tabular text-text-soft">{content.authorJobTitle}</p>
                    )}
                    <span className="eyebrow tabular text-text-soft">·</span>
                    <p className="eyebrow tabular text-text-soft flex items-center gap-1">
                      <Clock className="w-3 h-3" strokeWidth={1.75} />
                      {content.createdAt?.seconds ? formatDistanceToNow(content.createdAt.seconds * 1000) + " ago" : "Just now"}
                    </p>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setReportModalOpen(true)}
                className="p-2 text-text-soft hover:text-rust hover:bg-rust/5 rounded-lg transition-all"
                title="Report"
              >
                <Flag className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            )}

            {/* Title (if present — forum topics have title) */}
            {content.title && (
              <h1 className="font-display text-2xl text-text-heading mb-4 leading-tight">{content.title}</h1>
            )}

            {/* Body */}
            <div className="mb-8">
              <p className="text-[15px] text-text-body leading-relaxed whitespace-pre-wrap">{isNews ? content.description : content.content}</p>
              {content.sharedNews && <SharedNewsCard news={content.sharedNews} />}
              {isNews && webLink(content.url) && (
                <a
                  href={webLink(content.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 mt-3 text-[14px] font-medium text-primary hover:underline"
                >
                  Read article{publisherName(content.source) ? ` at ${publisherName(content.source)}` : ""}
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span className="sr-only">(opens the publisher's site in a new tab)</span>
                </a>
              )}
            </div>

            {content.image && (
              <div className="rounded-xl overflow-hidden border border-border-main bg-bg-main mb-8">
                <SafeImage src={content.image} className="w-full min-h-40 object-cover max-h-[600px]" />
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-between pt-5 border-t border-border-main">
              <div className="flex items-center gap-5">
                {!isForumTopic && (
                  <button
                    type="button"
                    onClick={handleLike}
                    aria-pressed={!!liked}
                    className={`inline-flex items-center gap-2 min-h-11 text-[14px] ${liked ? "text-rust font-medium" : "text-text-body hover:text-text-heading"}`}
                  >
                    <LikeHeart on={!!liked} />
                    {liked ? "Liked" : "Like"}
                    {content.likesCount > 0 && <RollingNumber value={content.likesCount} />}
                  </button>
                )}
                <div className="inline-flex items-center gap-2 text-text-soft">
                  <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                  <span className="eyebrow tabular">{comments.length} {comments.length === 1 ? "reply" : "replies"}</span>
                </div>
              </div>
              <button
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-2 bg-text-heading text-bg-card px-4 py-2 rounded-xl text-[13px] font-medium hover:brightness-110 transition-all"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                Share
              </button>
            </div>
          </div>

          {/* Thread */}
          <div className="bg-bg-main p-7 border-t border-border-main">
            <p className="eyebrow tabular text-text-soft mb-5">Technical thread</p>

            <div className="space-y-3 mb-6">
              {loadingComments ? (
                <div className="py-12 text-center eyebrow tabular text-text-soft animate-pulse">Loading thread…</div>
              ) : comments.length === 0 ? (
                <div className="py-10 text-center bg-bg-card rounded-2xl border border-dashed border-border-main">
                  <MessageCircle className="w-8 h-8 text-text-body/25 mx-auto mb-3" strokeWidth={1.5} />
                  <p className="text-text-soft text-[14px]">No contributions yet. Be the first.</p>
                </div>
              ) : (
                comments.map((comment: any) => (
                  <div key={comment.id} className="flex gap-3">
                    <img
                      src={comment.authorPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${comment.authorName}`}
                      className="w-9 h-9 rounded-lg border border-border-main object-cover shrink-0"
                      alt=""
                    />
                    <div className="flex-1 bg-bg-card border border-border-main rounded-xl p-4">
                      <div className="flex items-start justify-between mb-2 gap-2">
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-text-heading leading-tight truncate">{comment.authorName}</p>
                          {comment.authorJobTitle && (
                            <p className="eyebrow tabular text-text-soft mt-0.5">{comment.authorJobTitle}</p>
                          )}
                        </div>
                        <span className="eyebrow tabular text-text-soft shrink-0">
                          {comment.createdAt?.seconds ? formatDistanceToNow(comment.createdAt.seconds * 1000) + " ago" : "Just now"}
                        </span>
                      </div>
                      <p className="text-[14px] text-text-body leading-relaxed">{comment.content}</p>
                      {comment.authorUid !== user?.uid && <ReportLink type="comment" path={`${basePath}/${content.id}/comments/${comment.id}`} className="-mb-2" />}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Add comment */}
            <form onSubmit={handleAddComment} className="flex gap-3 items-start">
              <img
                src={profile?.photoURL || `https://api.dicebear.com/7.x/initials/svg?seed=${profile?.displayName || "U"}`}
                className="w-9 h-9 rounded-lg border border-border-main object-cover shrink-0"
                alt=""
              />
              <div className="flex-1 space-y-3">
                <textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Add your insight to this discussion…"
                  className="w-full bg-bg-card border border-border-main rounded-xl p-4 text-[14px] text-text-heading placeholder:text-text-soft h-28 focus:border-text-heading outline-none transition-all resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!newComment.trim() || postingComment}
                    className="inline-flex items-center gap-2 bg-text-heading text-bg-card px-5 py-2.5 rounded-xl text-[14px] font-medium hover:brightness-110 disabled:opacity-50 transition-all"
                  >
                    {postingComment ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" strokeWidth={1.75} />}
                    Post contribution
                  </button>
                </div>
              </div>
            </form>
          </div>
        </motion.div>
      </div>

      <AnimatePresence>
        {shareModalOpen && (
          <ShareModal post={content} onClose={() => setShareModalOpen(false)} type={contentType} groupId={groupId} />
        )}
        {reportModalOpen && (
          <ReportModal
            item={content}
            type={contentType}
            path={`${basePath}/${content.id}`}
            onClose={() => setReportModalOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

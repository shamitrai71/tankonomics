/**
 * News — helpers for stories shown in the feed.
 *
 * Stories are added by an admin (Admin > News) and appear only in the feed.
 */

/** "www.example.com" -> "example.com"; anything else is shown as stored. */
export function publisherName(source?: string) {
  return (source || "").replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

/** A link that is safe to open, or "" when the stored value isn't a web address. */
export function webLink(url?: string | null) {
  return /^https?:\/\//i.test(url || "") ? (url as string) : "";
}

/** Posts shown between two news stories in the "All" view. */
export const POSTS_BETWEEN_NEWS = 3;

const seconds = (item: any): number => {
  const c = item?.createdAt;
  if (c?.seconds) return c.seconds;
  if (c instanceof Date) return c.getTime() / 1000;
  if (typeof c === "string") {
    const t = new Date(c).getTime() / 1000;
    if (!Number.isNaN(t)) return t;
  }
  return Date.now() / 1000;
};

/**
 * Merges posts and news, newest first, with at least POSTS_BETWEEN_NEWS posts
 * between two stories. Stories that don't fit yet wait their turn: they are
 * added at the end once every post has been loaded, so none is ever dropped
 * and items already on screen don't move when more are loaded.
 */
export function mergeFeed(posts: any[], news: any[], allPostsLoaded: boolean) {
  const byNewest = (a: any, b: any) => seconds(b) - seconds(a);
  const p = posts.map((x) => ({ ...x, type: "post" })).sort(byNewest);
  const n = news.map((x) => ({ ...x, type: "news" })).sort(byNewest);
  const out: any[] = [];
  let next = 0;
  let sinceNews = POSTS_BETWEEN_NEWS;
  for (const post of p) {
    if (next < n.length && sinceNews >= POSTS_BETWEEN_NEWS && seconds(n[next]) > seconds(post)) {
      out.push(n[next++]);
      sinceNews = 0;
    }
    out.push(post);
    sinceNews++;
  }
  if (allPostsLoaded) out.push(...n.slice(next));
  return out;
}

/** A news story attached to a member's post: thumbnail, publisher and headline. */
import { Link } from "react-router-dom";
import { Newspaper } from "lucide-react";
import { SafeImage } from "./SafeImage";
import { publisherName, webLink } from "../lib/news";

export function SharedNewsCard({ news }: { news: any }) {
  const link = webLink(news?.url);
  if (!news?.title || !link) return null;
  return (
    <div className="mt-3 flex gap-3 p-3 bg-bg-main border border-border-main rounded-lg">
      <SafeImage
        src={news.image}
        className="w-24 aspect-video rounded-md border border-border-main object-cover shrink-0 self-start"
        fallback={<Newspaper className="w-5 h-5" strokeWidth={1.5} />}
      />
      <div className="min-w-0">
        <p className="text-[13px] text-text-body truncate">{publisherName(news.source) || "Industry news"}</p>
        <a href={link} target="_blank" rel="noopener noreferrer" className="block text-[14px] font-medium text-text-heading leading-snug hover:underline">
          {news.title}
          <span className="sr-only"> (opens the publisher's site in a new tab)</span>
        </a>
        {news.id && (
          <Link to={`/news/${news.id}`} className="inline-block mt-1 text-[13px] font-medium text-primary hover:underline">
            See the discussion
          </Link>
        )}
      </div>
    </div>
  );
}

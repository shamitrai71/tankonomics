// Page titles, fixed in code. They show in capitals (.page-title in index.css)
// but are stored in normal case, so screen readers read them as words. The
// description under each title was removed on 27 Dec 2026.
export interface PageCopy {
  title: string;
}

export const PAGE_COPY_DEFAULTS: Record<string, PageCopy> = {
  feed: { title: "Feed" },
  jobs: { title: "Jobs" },
  events: { title: "Events" },
  groups: { title: "Groups" },
  forums: { title: "Forums" },
  surveys: { title: "Surveys" },
  companies: { title: "Companies" },
};

export function usePageCopy(pageKey: string): PageCopy {
  return PAGE_COPY_DEFAULTS[pageKey] || { title: "" };
}

/**
 * What goes into the Typesense search index (26 Dec 2026).
 *
 * One entry per kind of thing a member can search. `toDoc` picks the fields by
 * name, so a new Firestore field never reaches the index by accident, and
 * returns null for anything members must not find (private or unapproved
 * groups, closed jobs, archived companies).
 *
 * Never add email, phone, legal name, registration ids or anything from
 * companies/{id}/private here. The index is readable by every approved member.
 */
export type IndexField = { name: string; type: string; facet?: boolean; optional?: boolean; index?: boolean; sort?: boolean };
export type IndexDef = {
  collection: string;           // Firestore collection and Typesense alias
  type: string;                 // label shown in the results
  fields: IndexField[];
  queryBy: string;
  weights: string;
  toDoc: (id: string, d: any) => Record<string, any> | null;
};

const str = (v: any, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: any) => (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []).map((x) => str(x, 200)).filter(Boolean);
/** Milliseconds from a Firestore timestamp, a date text or a number. */
export function ms(v: any): number {
  if (!v) return 0;
  if (typeof v === "number") return Math.trunc(v);
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? 0 : t;
}
const sortAt = (d: any) => ms(d.updatedAt) || ms(d.createdAt);

const text = (name: string): IndexField => ({ name, type: "string", optional: true });
const texts = (name: string): IndexField => ({ name, type: "string[]", optional: true });
const facet = (name: string): IndexField => ({ name, type: "string", facet: true, optional: true });
const facets = (name: string): IndexField => ({ name, type: "string[]", facet: true, optional: true });
const shown = (name: string): IndexField => ({ name, type: "string", index: false, optional: true });
const when: IndexField = { name: "sortAt", type: "int64" };

export const SEARCH_INDEX: IndexDef[] = [
  {
    collection: "companies", type: "Company",
    fields: [
      { name: "title", type: "string" }, texts("aliases"), texts("formerNames"), texts("brands"),
      text("city"), text("state"), facet("country"), text("description"),
      facets("categoryIds"), facets("companyTypes"),
      { name: "isClaimed", type: "bool", facet: true }, shown("logo"), when,
    ],
    queryBy: "title,aliases,formerNames,brands,city,state,country,description",
    weights: "10,8,6,6,3,2,2,1",
    toDoc: (id, d) => {
      if (!str(d.name) || d.status === "archived" || d.status === "held") return null;
      return {
        id, title: str(d.name, 256), aliases: list(d.aliases), formerNames: list(d.formerNames), brands: list(d.brands),
        city: str(d.hqCity, 120), state: str(d.hqState, 120), country: str(d.country, 120),
        description: str(d.description || d.aboutUs), categoryIds: list(d.allCategoryIds?.length ? d.allCategoryIds : d.categoryIds),
        companyTypes: list(d.companyTypes), isClaimed: d.isClaimed === true, logo: str(d.logo, 1000), sortAt: sortAt(d),
      };
    },
  },
  {
    collection: "jobs", type: "Job",
    fields: [{ name: "title", type: "string" }, text("companyName"), text("location"), facet("jobType"), text("description"), when],
    queryBy: "title,companyName,location,description", weights: "10,5,3,1",
    toDoc: (id, d) => !str(d.title) || d.status === "closed" ? null : {
      id, title: str(d.title, 256), companyName: str(d.companyName, 256), location: str(d.location, 256),
      jobType: str(d.type, 40), description: str(d.description), sortAt: sortAt(d),
    },
  },
  {
    collection: "groups", type: "Group",
    fields: [{ name: "title", type: "string" }, text("description"), when],
    queryBy: "title,description", weights: "10,1",
    toDoc: (id, d) => !str(d.name) || d.status !== "approved" || d.isPrivate === true ? null : {
      id, title: str(d.name, 256), description: str(d.description), sortAt: sortAt(d),
    },
  },
  {
    collection: "forum_topics", type: "Forum",
    fields: [{ name: "title", type: "string" }, text("authorName"), text("description"), when],
    queryBy: "title,description,authorName", weights: "10,2,1",
    toDoc: (id, d) => !str(d.title) ? null : {
      id, title: str(d.title, 256), authorName: str(d.authorName, 200), description: str(d.content), sortAt: sortAt(d),
    },
  },
  {
    collection: "events", type: "Event",
    fields: [{ name: "title", type: "string" }, text("location"), text("companyName"), text("description"), shown("date"), when],
    queryBy: "title,location,companyName,description", weights: "10,4,3,1",
    toDoc: (id, d) => !str(d.title) ? null : {
      id, title: str(d.title, 256), location: str(d.location, 256), companyName: str(d.companyName, 256),
      description: str(d.description), date: str(d.date, 20), sortAt: sortAt(d),
    },
  },
  {
    collection: "surveys", type: "Survey",
    fields: [{ name: "title", type: "string" }, text("companyName"), when],
    queryBy: "title,companyName", weights: "10,2",
    toDoc: (id, d) => !str(d.question) ? null : {
      id, title: str(d.question, 500), companyName: str(d.companyName, 256), sortAt: sortAt(d),
    },
  },
  {
    collection: "posts", type: "Post",
    fields: [{ name: "title", type: "string" }, text("authorName"), when],
    queryBy: "title,authorName", weights: "5,1",
    // Only posts open to everyone; the rest are for the author's connections.
    toDoc: (id, d) => !str(d.content) || d.audience !== "everyone" ? null : {
      id, title: str(d.content), authorName: str(d.authorName, 200), sortAt: sortAt(d),
    },
  },
  {
    collection: "news", type: "News",
    fields: [{ name: "title", type: "string" }, text("source"), text("description"), shown("url"), when],
    queryBy: "title,description,source", weights: "10,2,1",
    toDoc: (id, d) => !str(d.title) ? null : {
      id, title: str(d.title, 500), source: str(d.source, 200), description: str(d.description), url: str(d.url, 2000), sortAt: sortAt(d),
    },
  },
];

export const INDEX_BY_COLLECTION = new Map(SEARCH_INDEX.map((d) => [d.collection, d]));

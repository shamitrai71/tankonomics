/** The main sections, shared by the desktop header and the phone bottom bar. */
import { BarChart3, Briefcase, Building2, Calendar, LayoutDashboard, MessagesSquare, Users, type LucideIcon } from "lucide-react";

export type Section = { name: string; icon: LucideIcon; path: string; adminOnly?: boolean };

export const MAIN_SECTIONS: Section[] = [
  { name: "Feed", icon: LayoutDashboard, path: "/" },
  { name: "Jobs", icon: Briefcase, path: "/jobs" },
  { name: "Events", icon: Calendar, path: "/events" },
  { name: "Groups", icon: Users, path: "/groups" },
  { name: "Forums", icon: MessagesSquare, path: "/forums" },
  { name: "Surveys", icon: BarChart3, path: "/surveys" },
  { name: "Companies", icon: Building2, path: "/directory", adminOnly: true },
];

export function isSectionActive(path: string, pathname: string) {
  if (path === "/") return pathname === "/" || pathname.startsWith("/post/") || pathname.startsWith("/news");
  if (path === "/directory") return pathname.startsWith("/directory") || pathname.startsWith("/business/");
  return pathname === path || pathname.startsWith(path + "/");
}

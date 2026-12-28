/** Where everything is. The sidebar, page titles, trail and quick search all read this. */

export type NavIcon =
  | "overview" | "reports" | "video" | "content" | "megaphone" | "members" | "staff"
  | "calendar" | "activity" | "settings" | "bell" | "account" | "feedback" | "heart" | "journal" | "info";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  /** Shown under the page title, and in quick search. */
  description: string;
};
export type NavGroup = { label: string; items: NavItem[] };

export const MEMBER_NAV: NavGroup[] = [
  {
    label: "Practice",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "overview", description: "Today’s session and your progress" },
      { href: "/library", label: "Video Library", icon: "video", description: "Find a session to follow" },
      { href: "/notifications", label: "Notifications", icon: "bell", description: "New videos and announcements" },
    ],
  },
  {
    label: "You",
    items: [
      { href: "/account", label: "Account", icon: "account", description: "Your picture, sign-in details and plan" },
      { href: "/onboarding", label: "Health check-in", icon: "heart", description: "Four questions that set your track" },
    ],
  },
  {
    label: "Explore",
    items: [
      { href: "/blog", label: "Blog", icon: "journal", description: "Stories, tips and news" },
      { href: "/about", label: "About Us", icon: "info", description: "The people behind EverGrace" },
    ],
  },
];

export const ADMIN_NAV: NavGroup[] = [
  {
    label: "Insights",
    items: [
      { href: "/admin", label: "Overview", icon: "overview", description: "What’s happening today, and what needs you." },
      { href: "/admin/reports", label: "Reports & Impact", icon: "reports", description: "Growth, retention and member progress." },
    ],
  },
  {
    label: "Publish",
    items: [
      { href: "/admin/calendar", label: "Calendar", icon: "calendar", description: "The schedule of classes and events." },
      { href: "/admin/videos", label: "Videos", icon: "video", description: "The catalog, uploads and skill levels." },
      { href: "/admin/content", label: "Content", icon: "content", description: "Blog posts, team, focus areas and instructors." },
      { href: "/admin/announcements", label: "Announcements", icon: "megaphone", description: "Messages to members." },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/admin/users", label: "Members", icon: "members", description: "Find, support and manage members." },
      { href: "/admin/staff", label: "Staff", icon: "staff", description: "Who can use this console." },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/activity", label: "Activity", icon: "activity", description: "Who changed what, and what failed to send." },
      { href: "/admin/settings", label: "Settings", icon: "settings", description: "Connected services and totals." },
      { href: "/admin/feedback", label: "Feedback", icon: "feedback", description: "Report a problem or suggest something new." },
      { href: "/admin/account", label: "Your account", icon: "account", description: "Your picture, name, email address and password." },
    ],
  },
];

/** Pages one level down: in the trail, and offered by quick search. */
const ADMIN_SUBPAGES: { href: string; label: string }[] = [
  { href: "/admin/videos/upload", label: "Upload a video" },
  { href: "/admin/videos/levels", label: "Skill levels" },
  { href: "/admin/content/blog/new", label: "Write a post" },
  { href: "/admin/content/blog", label: "Blog posts" },
  { href: "/admin/content/team", label: "Team" },
  { href: "/admin/content/categories", label: "Focus areas" },
  { href: "/admin/content/masters", label: "Instructors" },
];

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function isCurrent(pathname: string, href: string): boolean {
  // Every console page is under /admin, so the overview matches only itself.
  return href === "/admin" ? pathname === href : within(pathname, href);
}

export type Area = "site" | "member" | "admin";

/** Entered before signing in, so they never have the workspace around them. */
const OUTSIDE = ["/login", "/unsubscribe", "/keep-email", "/admin/login", "/admin/forgot-password", "/admin/set-password"];

/** Which frame a page gets. Signed-in people keep the sidebar everywhere but the front page. */
export function areaOf(pathname: string, role: "MEMBER" | "ADMIN" | null): Area {
  if (!role || pathname === "/" || OUTSIDE.includes(pathname)) return "site";
  return role === "ADMIN" && within(pathname, "/admin") ? "admin" : "member";
}

export function currentItem(groups: NavGroup[], pathname: string): NavItem | undefined {
  return groups.flatMap((group) => group.items).find((item) => isCurrent(pathname, item.href));
}

/** The trail at the top of the page. The last entry is the page itself. */
export function trailOf(pathname: string, area: Area): { href: string; label: string }[] {
  if (area === "site") return [];
  const home = area === "admin"
    ? { href: "/admin", label: "Admin" }
    : { href: "/dashboard", label: "Dashboard" };
  const item = currentItem(area === "admin" ? ADMIN_NAV : MEMBER_NAV, pathname);
  if (!item) return [home];
  const trail = [home, ...(item.href === home.href ? [] : [{ href: item.href, label: item.label }])];
  if (item.href === pathname) {
    return item.href === "/admin" ? [home, { href: item.href, label: item.label }] : trail;
  }
  const subpage = ADMIN_SUBPAGES.find(({ href }) => within(pathname, href));
  if (subpage) trail.push(subpage);
  if (subpage?.href !== pathname) trail.push({ href: pathname, label: "Details" });
  return trail;
}

/** Pages quick search can jump to, for this person. */
export function destinations(role: "MEMBER" | "ADMIN"): { href: string; label: string; hint: string }[] {
  const from = (groups: NavGroup[]) =>
    groups.flatMap(({ items }) => items.map(({ href, label, description }) => ({ href, label, hint: description })));
  const member = [
    ...from(MEMBER_NAV),
    { href: "/dashboard#my-library", label: "My Library", hint: "Videos you saved or follow" },
    { href: "/dashboard#following", label: "Following", hint: "Skills, instructors and levels you follow" },
  ];
  if (role === "MEMBER") {
    return [
      ...member,
      { href: "/account#profile", label: "Name, username and picture", hint: "Your account" },
      { href: "/account#security", label: "Email and password", hint: "Your account" },
      { href: "/account#notifications", label: "Notification settings", hint: "What we send you" },
    ];
  }
  return [...from(ADMIN_NAV), ...ADMIN_SUBPAGES.map((page) => ({ ...page, hint: "Admin console" })), ...member.filter(({ href }) => href !== "/account")];
}

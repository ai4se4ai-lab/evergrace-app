/** Drawings anyone can use instead of a photo. The files are in public/avatars. */
export const AVATARS = [
  { path: "/avatars/crane.svg", label: "Crane" },
  { path: "/avatars/lotus.svg", label: "Lotus" },
  { path: "/avatars/bamboo.svg", label: "Bamboo" },
  { path: "/avatars/mountain.svg", label: "Mountain" },
  { path: "/avatars/tortoise.svg", label: "Tortoise" },
  { path: "/avatars/moon.svg", label: "Moon" },
  { path: "/avatars/wave.svg", label: "Wave" },
  { path: "/avatars/tea.svg", label: "Tea" },
] as const;

/** Photos are personal, so they are served only to their owner and to staff. */
export const AVATAR_ROUTE = "/api/account/avatar/";

/** The stored file behind a picture, or null for a drawing. */
export function avatarKey(avatar: string | null): string | null {
  return avatar?.startsWith(AVATAR_ROUTE) ? avatar.slice(AVATAR_ROUTE.length) : null;
}

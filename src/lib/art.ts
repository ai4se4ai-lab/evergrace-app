/**
 * Drawings for videos, posts and focus areas that have no picture of their own.
 * They are in public/art, drawn by scripts/draw-art.mjs. A picture that staff
 * add always comes first.
 */

const art = (name: string) => `/art/${name}.svg`;

const VIDEOS = new Set([
  "seated-balance-and-breathing", "soft-hands-gentle-joint-mobility", "standing-tall-wall-supported-stances",
  "qigong-morning-flow", "tai-chi-weight-shifts", "how-to-fall-safely", "evening-wind-down",
  "three-calm-breaths", "the-eight-silken-breaths", "getting-up-from-the-floor", "steady-on-the-stairs",
  "loosen-hips-and-knees", "spiral-mobility-masterclass", "walking-like-water",
]);

const POSTS = new Map(Object.entries({
  "three-chair-exercises-to-steady-your-morning": "post-chair-exercises",
  "how-to-fall-safely-and-get-back-up-with-confidence": "post-fall-safely",
  "the-qigong-breath-that-calms-a-racing-mind": "post-calming-breath",
  "meet-margaret-90-days-on-the-mat-at-74": "post-ninety-days",
  "why-consistency-beats-intensity-as-we-age": "post-consistency",
  "soft-hands-keeping-wrists-and-fingers-mobile": "post-soft-hands",
}));

const TOPICS = new Map(Object.entries({
  balance: "focus-balance",
  breathing: "focus-breathing",
  "joint health": "focus-joint-health",
  safety: "focus-safety",
  community: "feature-community",
  wellbeing: "post-consistency",
}));

const topic = (name: string, otherwise: string) => art(TOPICS.get(name.trim().toLowerCase()) ?? otherwise);

export const categoryArt = (name: string) => topic(name, "about");

export const videoArt = (slug: string, category: string) =>
  VIDEOS.has(slug) ? art(`video-${slug}`) : categoryArt(category);

export const postArt = (slug: string, category: string) => {
  const own = POSTS.get(slug);
  return own ? art(own) : topic(category, "journal");
};

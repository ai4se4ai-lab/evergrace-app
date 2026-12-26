import {
  canView,
  requiredPlanFor,
  type AccessLevel,
  type Intensity,
  type Plan,
  type Role,
  type Track,
} from "./domain";

/**
 * Who may watch what (docs/specs ACC-1…4).
 *
 * Each policy is a strategy that either has no objection (null) or says why the
 * video is closed. They run in order and the first objection is reported, so a
 * member is never asked to clear a safety hold on a video their plan does not
 * include. Adding a rule means adding a policy, not editing the callers.
 */

export type AccessVideo = {
  access: AccessLevel;
  intensity: Intensity;
  earlyAccessUntil: Date | null;
};

export type AccessViewer = {
  plan: Plan;
  role?: Role;
  track?: Track | null;
  intensityClearedAt?: Date | null;
};

export type Denial = {
  allowed: false;
  reason: "PLAN" | "EARLY_ACCESS" | "SAFETY";
  requiredPlan?: Plan;
  opensAt?: Date;
};
export type AccessDecision = { allowed: true } | Denial;

type AccessPolicy = (video: AccessVideo, viewer: AccessViewer | null, now: Date) => Denial | null;

export function inEarlyAccess(video: Pick<AccessVideo, "earlyAccessUntil">, now: Date): boolean {
  return video.earlyAccessUntil !== null && video.earlyAccessUntil > now;
}

export const planPolicy: AccessPolicy = (video, viewer, now) => {
  if (canView(video, viewer)) return null;
  // During early access the tier's own plan would not open it yet, so name the
  // one that does.
  const requiredPlan = inEarlyAccess(video, now) ? "PREMIUM" : requiredPlanFor(video.access);
  return { allowed: false, reason: "PLAN", requiredPlan };
};

export const earlyAccessPolicy: AccessPolicy = (video, viewer, now) => {
  if (!inEarlyAccess(video, now) || viewer?.plan === "PREMIUM") return null;
  return {
    allowed: false,
    reason: "EARLY_ACCESS",
    requiredPlan: "PREMIUM",
    opensAt: video.earlyAccessUntil!,
  };
};

export const safetyPolicy: AccessPolicy = (video, viewer) => {
  if (video.intensity !== "MODERATE" || viewer?.track !== "SEATED") return null;
  return viewer.intensityClearedAt ? null : { allowed: false, reason: "SAFETY" };
};

const POLICIES: AccessPolicy[] = [planPolicy, earlyAccessPolicy, safetyPolicy];

export function evaluateAccess(
  video: AccessVideo,
  viewer: AccessViewer | null,
  now: Date = new Date(),
): AccessDecision {
  if (viewer?.role === "ADMIN") return { allowed: true };
  for (const policy of POLICIES) {
    const denial = policy(video, viewer, now);
    if (denial) return denial;
  }
  return { allowed: true };
}

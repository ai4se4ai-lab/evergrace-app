import { ACCESS_LABEL, PLAN_LABEL, type AccessLevel } from "./domain";
import type { Lock } from "./queries";

/** One short line on cards and notifications. */
export function lockLabel(lock: Lock): string {
  if (lock.reason === "SAFETY") return "Check with your doctor first";
  if (lock.reason === "EARLY_ACCESS") return `Opens for you ${lockDate(lock.opensAt!)}`;
  return "Upgrade to watch";
}

/** The explanation on the video page and in the plan window. */
export function lockMessage(title: string, access: AccessLevel, lock: Lock): string {
  if (lock.reason === "SAFETY") {
    return `${title} is a moderate-intensity session. Your health check-in placed you on the gentle seated track.`;
  }
  if (lock.reason === "EARLY_ACCESS") {
    return `${title} is in early access for Premium members. It opens for your plan on ${lockDate(lock.opensAt!)}.`;
  }
  return lock.requiredPlan === "PREMIUM" && access !== "PREMIUM"
    ? `${title} is in early access for Premium members.`
    : `${title} is a ${ACCESS_LABEL[access]} video.`;
}

export function upgradeMessage(lock: Lock): string {
  const plan = PLAN_LABEL[lock.requiredPlan ?? "MEMBER"];
  return `Upgrade to ${plan}${lock.requiredPlan === "PREMIUM" ? "" : " or higher"} to watch it.`;
}

function lockDate(iso: string): string {
  // UTC, matching the end-of-day staff chose and avoiding a server/browser mismatch.
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
}

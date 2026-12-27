import { MEMBER_STATUS_LABEL, PLAN_LABEL, TRACK_LABEL } from "./domain";
import type { RosterFilter } from "./validation";

/** Turns a filter back into a query string for export links. */
export function filterQuery(filter: RosterFilter): string {
  const params = new URLSearchParams();
  if (filter.name) params.set("name", filter.name);
  if (filter.track) params.set("track", filter.track);
  if (filter.plan) params.set("plan", filter.plan);
  if (filter.ageMin !== undefined) params.set("ageMin", String(filter.ageMin));
  if (filter.ageMax !== undefined) params.set("ageMax", String(filter.ageMax));
  if (filter.status) params.set("status", filter.status);
  return params.toString();
}

/** Human-readable summary of the active filters, shown in the PDF header. */
export function filterNote(filter: RosterFilter): string {
  const parts: string[] = [];
  if (filter.name) parts.push(`name “${filter.name}”`);
  if (filter.track) parts.push(`class ${TRACK_LABEL[filter.track as keyof typeof TRACK_LABEL] ?? filter.track}`);
  if (filter.plan) parts.push(`plan ${PLAN_LABEL[filter.plan as keyof typeof PLAN_LABEL] ?? filter.plan}`);
  if (filter.ageMin !== undefined || filter.ageMax !== undefined) {
    parts.push(`age ${filter.ageMin ?? 0}–${filter.ageMax ?? "∞"}`);
  }
  if (filter.status) parts.push(`status ${MEMBER_STATUS_LABEL[filter.status]}`);
  return parts.length > 0 ? ` · Filtered by ${parts.join(", ")}` : " · All members";
}

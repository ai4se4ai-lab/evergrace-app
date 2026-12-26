import type { DomainEvent } from "../events/types";

export type NotifyingEvent = Extract<
  DomainEvent,
  { type: "VIDEO_PUBLISHED" | "VIDEO_UPDATED" | "ANNOUNCEMENT" }
>;

export type NewNotification = {
  type: NotifyingEvent["type"];
  videoId: string | null;
  title: string | null;
  reason: string;
  /** Unique per member: what makes delivery safe to repeat. */
  dedupeKey: string;
};

type Builders = {
  [T in NotifyingEvent["type"]]: (
    event: Extract<NotifyingEvent, { type: T }>,
    eventId: string,
    reason: string,
  ) => NewNotification;
};

const builders: Builders = {
  VIDEO_PUBLISHED: (event, _eventId, reason) => ({
    type: event.type,
    videoId: event.videoId,
    title: null,
    reason,
    dedupeKey: `video-published:${event.videoId}`,
  }),
  VIDEO_UPDATED: (event, eventId) => ({
    type: event.type,
    videoId: event.videoId,
    title: null,
    reason: event.note,
    dedupeKey: `video-updated:${eventId}`,
  }),
  ANNOUNCEMENT: (event) => ({
    type: event.type,
    videoId: null,
    title: event.title,
    reason: event.body,
    dedupeKey: `announcement:${event.announcementId}`,
  }),
};

export function createNotification(
  event: NotifyingEvent,
  eventId: string,
  reason: string,
): NewNotification {
  const build = builders[event.type] as (
    event: NotifyingEvent,
    eventId: string,
    reason: string,
  ) => NewNotification;
  return build(event, eventId, reason);
}

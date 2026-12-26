export type AnnouncementAudience = "ALL" | "PLAN" | "CATEGORY";

/** Everything the platform publishes. Payloads hold ids, not snapshots. */
export type DomainEvent =
  | { type: "VIDEO_PUBLISHED"; videoId: string }
  | { type: "VIDEO_UPDATED"; videoId: string; note: string }
  | { type: "VIDEO_UPLOADED"; videoId: string }
  | {
      type: "ANNOUNCEMENT";
      announcementId: string;
      title: string;
      body: string;
      audience: AnnouncementAudience;
      audienceValue?: string;
    }
  | { type: "EMAIL_REQUESTED"; to: string; subject: string; text: string; html?: string };

export type EventType = DomainEvent["type"];

/** What reaches a subscriber: the event plus the id of its outbox row. */
export type Delivered<E extends DomainEvent = DomainEvent> = { id: string; event: E };

export interface Subscriber {
  readonly name: string;
  readonly handles: readonly EventType[];
  /** Must be safe to run twice. Returns how many people or items it reached. */
  handle(delivered: Delivered): Promise<number>;
}

import { renderEmail, type EmailContent } from "../email-template";
import { env } from "../env";
import { prisma } from "../db";
import { sendEmail } from "../mail";
import { processUploadedVideo } from "../media/process";
import { audienceWhere, followWhere, matchReason, reachableMembers } from "../notifications/audience";
import { createNotification, type NewNotification, type NotifyingEvent } from "../notifications/factory";
import { unsubscribeUrl } from "../notifications/unsubscribe";
import { announceToMembers } from "../realtime";
import type { Prisma } from "@prisma/client";
import type { Delivered, Subscriber } from "./types";

const BATCH = 500;

type Recipient = { id: string; email: string; name: string | null; notification: NewNotification };

/**
 * Walks everyone an event concerns, a batch at a time, so a large membership
 * never has to fit in memory. `channel` narrows it to members who want that
 * channel.
 */
async function* recipients(
  { id: eventId, event }: { id: string; event: NotifyingEvent },
  channel: Prisma.UserWhereInput,
): AsyncGenerator<Recipient[]> {
  const video =
    event.type === "ANNOUNCEMENT"
      ? null
      : await prisma.video.findUnique({
          where: { id: event.videoId },
          include: { category: true, master: true, level: true },
        });
  // Unpublished or deleted since: there is nothing to announce.
  if (event.type !== "ANNOUNCEMENT" && video?.status !== "PUBLISHED") return;

  const follows = video ? followWhere(video) : undefined;
  const audience: Prisma.UserWhereInput =
    event.type === "ANNOUNCEMENT"
      ? audienceWhere(event.audience, event.audienceValue)
      : { ...reachableMembers, follows: { some: follows } };

  let cursor: string | undefined;
  for (;;) {
    const users = await prisma.user.findMany({
      where: { AND: [audience, channel] },
      select: { id: true, email: true, name: true, follows: { where: follows ?? { id: "" } } },
      orderBy: { id: "asc" },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (users.length === 0) return;
    yield users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      notification: createNotification(
        event,
        eventId,
        video ? (matchReason(video, user.follows) ?? "") : "",
      ),
    }));
    cursor = users[users.length - 1].id;
  }
}

const NOTIFYING = ["VIDEO_PUBLISHED", "VIDEO_UPDATED", "ANNOUNCEMENT"] as const;

const inApp: Subscriber = {
  name: "in-app",
  handles: NOTIFYING,
  async handle(delivered) {
    let reached = 0;
    for await (const batch of recipients(delivered as Delivered<NotifyingEvent>, { notifyInApp: true })) {
      const { count } = await prisma.notification.createMany({
        data: batch.map((r) => ({ userId: r.id, ...r.notification })),
        skipDuplicates: true,
      });
      reached += count;
      await announceToMembers(batch.map((r) => r.id));
    }
    return reached;
  },
};

/**
 * Turns one event into one queued message per person, so each is sent and
 * retried on its own and nobody is emailed twice because someone else failed.
 */
const emailFanOut: Subscriber = {
  name: "email-fan-out",
  handles: NOTIFYING,
  async handle(delivered) {
    const { id, event } = delivered as Delivered<NotifyingEvent>;
    const video =
      event.type === "ANNOUNCEMENT"
        ? null
        : await prisma.video.findUnique({ where: { id: event.videoId } });

    let queued = 0;
    for await (const batch of recipients({ id, event }, { notifyEmail: true })) {
      const { count } = await prisma.outboxEvent.createMany({
        data: batch.map((person) => {
          const title = person.notification.title ?? video?.title ?? "";
          const link = video ? `${env.appUrl}/library/${video.slug}` : `${env.appUrl}/notifications`;
          const firstName = person.name?.split(" ")[0];
          const content: EmailContent = {
            preview: person.notification.reason.slice(0, 140),
            label: !video ? "Announcement" : event.type === "VIDEO_UPDATED" ? "Updated video" : "New video",
            heading: title,
            greeting: firstName ? `Hello ${firstName},` : "Hello,",
            paragraphs: [person.notification.reason],
            button: { label: video ? "Watch the video" : "Open EverGrace", url: link },
            unsubscribeUrl: unsubscribeUrl(person.id),
          };
          return {
            type: "EMAIL_REQUESTED",
            dedupeKey: `email:${person.notification.dedupeKey}:${person.id}`,
            payload: {
              to: person.email,
              subject: video ? `${title}: ${person.notification.reason}` : title,
              content,
            },
          };
        }),
        skipDuplicates: true,
      });
      queued += count;
    }
    return queued;
  },
};

const emailSender: Subscriber = {
  name: "email-sender",
  handles: ["EMAIL_REQUESTED"],
  async handle({ event }) {
    if (event.type !== "EMAIL_REQUESTED") return 0;
    const { to, subject, text = "", content } = event;
    await sendEmail({ to, subject, ...(content ? renderEmail(content) : { text }) });
    return 1;
  },
};

const mediaProcessor: Subscriber = {
  name: "media-processor",
  handles: ["VIDEO_UPLOADED"],
  async handle({ event }) {
    if (event.type !== "VIDEO_UPLOADED") return 0;
    await processUploadedVideo(event.videoId);
    return 1;
  },
};

export const subscribers: readonly Subscriber[] = [inApp, emailFanOut, emailSender, mediaProcessor];

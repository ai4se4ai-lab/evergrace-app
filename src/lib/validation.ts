import { z } from "zod";

import { AVATARS } from "./avatars";
import { FEEDBACK_KINDS } from "./feedback";
import { SETTING_GROUP_IDS, type SettingGroupId } from "./settings-fields";
import { safePath } from "./urls";
import {
  ACCESS_LEVELS,
  EDITABLE_STATUSES,
  EVENT_KINDS,
  FOLLOW_KINDS,
  INTENSITIES,
  MEMBER_STATUSES,
  PLANS,
  SAVED_KINDS,
  STANCES,
  VIDEO_STATUSES,
} from "./domain";

/** Shared by every server entry point. */

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Please enter your email address.")
  .email("That doesn’t look like an email address.");

export const feedbackSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS, "Choose whether this is a problem or an idea."),
  title: z.string("Say what it is in a few words.").trim().min(3, "Say what it is in a few words.").max(120, "Keep the first line under 120 characters."),
  details: z.string("Tell us a little more.").trim().min(3, "Tell us a little more.").max(5000, "Keep the description under 5,000 characters."),
  where: z.string().trim().max(200, "Keep the page name under 200 characters.").optional(),
});

export const healthCheckInSchema = z.object({
  mobility: z.enum(["seated", "supported", "free"]),
  surgery: z.enum(["yes", "no"]),
  dizzy: z.enum(["often", "sometimes", "rarely"]),
  joints: z.enum(["significant", "little", "none"]),
});

export const signUpSchema = z.object({
  email: emailSchema,
  name: z.string().trim().max(80).optional(),
  age: z.coerce.number().int().min(18).max(120).optional(),
});

/** An email address or a username. */
export const signInSchema = z.object({
  email: z.string().trim().min(1, "Please enter your email address or username.").max(254),
  password: z.string().min(8, "Passwords are at least 8 characters."),
});

export const moodSchema = z.object({
  score: z.coerce.number().int().min(1).max(5),
});

export const followSchema = z.object({
  kind: z.enum(FOLLOW_KINDS),
  targetId: z.string().min(1),
  following: z.boolean(),
});

export const progressSchema = z.object({
  videoId: z.string().min(1),
  /** Seconds actually played since the last report. */
  played: z.number().min(0).max(86_400),
  /** Where the playhead is, to resume from. */
  position: z.number().min(0).max(86_400),
  timezone: z.string().max(64).optional(),
});

/** Never the start of an address, so it cannot be mistaken for one. */
const RESERVED = /^(admin|administrator|evergrace|help|moderator|official|root|security|staff|support|system)$/;
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Usernames have at least 3 characters.")
  .max(30, "Usernames have at most 30 characters.")
  .regex(/^[a-z]/, "Start the username with a letter.")
  .regex(/^[a-z0-9._-]+$/, "Use only letters, numbers, dots, dashes and underscores in a username.")
  .refine((value) => !RESERVED.test(value), "That username is kept for EverGrace. Please choose another.");

export const avatarSchema = z.string().refine((path) => AVATARS.some((avatar) => avatar.path === path), "Choose one of the pictures.");

export const profileSchema = z.object({
  name: z.string().trim().max(80, "Names have at most 80 characters."),
  /** Left out: unchanged. Empty: removed. */
  username: usernameSchema.or(z.literal("")).optional(),
  age: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().int().min(18, "Age must be 18 or over.").max(120).optional(),
  ),
});

export const notificationSettingsSchema = z.object({
  notifyInApp: z.boolean(),
  notifyEmail: z.boolean(),
});

const audienceShape = {
  audience: z.enum(["ALL", "PLAN", "CATEGORY", "CLASS"]),
  audienceValue: z.string().optional(),
};
// Without this, an empty value would match everyone rather than nobody.
const hasAudience = (value: { audience: string; audienceValue?: string }) =>
  value.audience === "ALL" || Boolean(value.audienceValue);

export const audienceSchema = z.object(audienceShape).refine(hasAudience, "Choose who should get it.");
export const announcementSchema = z
  .object({
    title: z.string().trim().min(3, "Give the announcement a title.").max(120),
    body: z.string().trim().min(3, "Write the message.").max(1000),
    ...audienceShape,
  })
  .refine(hasAudience, "Choose who should get it.");

export const staffInviteSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(2, "Enter their name.").max(80),
});

export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  // bcrypt ignores everything after 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, "Use 72 characters or fewer.");

export const savedVideoSchema = z.object({
  videoId: z.string().min(1),
  kind: z.enum(SAVED_KINDS),
  saved: z.boolean(),
});

export const lessonCompletionSchema = z.object({
  lessonId: z.string().min(1),
  complete: z.boolean(),
});

export const planChangeSchema = z.object({
  plan: z.enum(PLANS),
  returnTo: z
    .string()
    .optional()
    .transform((path) => safePath(path) ?? undefined),
});

export const preferencesSchema = z.object({
  textSize: z.enum(["16", "20", "24"]).default("16"),
  highContrast: z.boolean().default(false),
  readAloud: z.boolean().default(false),
  theme: z.enum(["light", "dark", "auto"]).default("light"),
});

export type Preferences = z.infer<typeof preferencesSchema>;

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

/** http(s) only: `javascript:` is also a valid URL. */
const webUrl = z
  .string()
  .trim()
  .url("Enter a full https:// URL.")
  .refine((value) => /^https?:\/\//i.test(value), "Enter a full https:// URL.");
const optionalWebUrl = webUrl.optional().or(z.literal(""));
/** A web address, a picture uploaded here, or one of the drawings in public/art. */
const optionalImage = webUrl
  .or(z.string().regex(/^\/api\/images\/[a-f0-9-]{36}\.(png|jpg|webp)$/))
  .or(z.string().regex(/^\/art\/[a-z0-9-]+\.svg$/))
  .optional()
  .or(z.literal(""));
/** A calendar day; early access runs to the end of it. */
const optionalDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")
  .optional()
  .or(z.literal(""));

export const videoAccessSchema = z.object({
  videoId: z.string().min(1),
  access: z.enum(ACCESS_LEVELS),
});

export const videoStatusSchema = z.object({
  videoId: z.string().min(1),
  status: z.enum(EDITABLE_STATUSES),
});

export const videoUploadSchema = z.object({
  title: z.string().trim().min(3, "Give the video a title.").max(120),
  categoryId: z.string().min(1, "Pick a category."),
  masterId: z.string().optional(),
  levelId: z.string().optional(),
  access: z.enum(ACCESS_LEVELS),
  intensity: z.enum(INTENSITIES),
  stance: z.enum(STANCES),
  durationMinutes: z.coerce.number().int().min(1).max(180),
  summary: z.string().trim().max(400).optional(),
  sourceUrl: optionalWebUrl,
  thumbnailUrl: optionalImage,
  earlyAccessUntil: optionalDay,
  uploadId: z.string().optional(),
  mediaKey: z.string().optional(),
  publishImmediately: z.boolean().default(true),
});

export const levelSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(3, "Name the level.").max(80),
  description: z.string().trim().min(3, "Describe what this level builds toward.").max(400),
  videoIds: z.array(z.string()).default([]),
});

export const levelReorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

/** Editing an existing video. Same shape as upload, minus the upload fields. */
export const videoUpdateSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(3, "Give the video a title.").max(120),
  summary: z.string().trim().max(400).optional(),
  categoryId: z.string().min(1, "Pick a category."),
  masterId: z.string().optional(),
  levelId: z.string().optional(),
  access: z.enum(ACCESS_LEVELS),
  status: z.enum(EDITABLE_STATUSES).optional(),
  /** Message for followers about this edit. Empty means tell nobody. */
  changeNote: z.string().trim().max(160).optional(),
  intensity: z.enum(INTENSITIES),
  stance: z.enum(STANCES),
  durationMinutes: z.coerce.number().int().min(1).max(180),
  sourceUrl: optionalWebUrl,
  thumbnailUrl: optionalImage,
  earlyAccessUntil: optionalDay,
});

export const chapterSchema = z.object({
  id: z.string().optional(),
  videoId: z.string().min(1),
  title: z.string().trim().min(3, "Name the chapter.").max(120),
});

export const lessonSchema = z.object({
  id: z.string().optional(),
  chapterId: z.string().min(1),
  title: z.string().trim().min(3, "Name the lesson.").max(120),
  durationMinutes: z.coerce.number().int().min(1).max(180),
});

/**
 * The transcript is edited as one block of `m:ss  text` lines — far quicker for
 * staff than a row-per-line form, and it round-trips losslessly.
 */
export const transcriptSchema = z.object({
  videoId: z.string().min(1),
  text: z.string().max(20_000),
});

export const categorySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the focus area.").max(60),
  blurb: z.string().trim().max(200).optional(),
});

export const masterSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the instructor.").max(80),
  style: z.string().trim().max(120).optional(),
});

const LONGEST_POST = 200_000;

/** A draft needs only a title. Everything else is asked for when it is published. */
export const blogPostSchema = z
  .object({
    id: z.string().optional(),
    title: z.string().trim().min(3, "Give the post a title.").max(160),
    slug: z.string().trim().max(80).optional(),
    category: z.string().trim().max(60).default(""),
    tags: z
      .array(z.string().trim().min(1).max(40, "Keep each tag under 40 characters."))
      .max(10, "Use up to 10 tags.")
      .default([]),
    excerpt: z.string().trim().max(300, "Keep the excerpt under 300 characters.").default(""),
    body: z.string().trim().max(LONGEST_POST, "The post is too long.").default(""),
    thumbnailUrl: optionalImage,
    coverCaption: z.string().trim().max(300).default(""),
    authorId: z.string().optional(),
    publish: z.boolean().default(true),
    /** The day it goes live. Empty: now. */
    publishOn: optionalDay,
    /** When the editor loaded the post, to notice someone else's changes. */
    loadedAt: z.string().optional(),
  })
  .superRefine((post, context) => {
    if (!post.publish) return;
    const need = (path: string, ok: boolean, message: string) => {
      if (!ok) context.addIssue({ code: "custom", path: [path], message });
    };
    need("category", post.category.length >= 2, "Pick a category.");
    need("excerpt", post.excerpt.length >= 10, "Write a one-line excerpt.");
    need("body", post.body.length >= 50, "The post needs a body.");
  });

export const teamMemberSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the team member.").max(80),
  role: z.string().trim().min(2, "Give their role.").max(120),
  position: z.string().trim().max(160).default(""),
  bio: z.string().trim().min(10, "Write a short bio.").max(600),
  background: z.string().trim().max(300).default(""),
  focus: z.string().trim().max(200).default(""),
  initials: z.string().trim().max(3).optional(),
  photoUrl: optionalImage,
});

export const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

export const rosterFilterSchema = z.object({
  name: z.string().trim().max(80).optional(),
  track: z.string().optional(),
  plan: z.string().optional(),
  ageMin: z.coerce.number().int().min(0).max(130).optional(),
  ageMax: z.coerce.number().int().min(0).max(130).optional(),
  status: z.enum(MEMBER_STATUSES).optional(),
});

const LAST_MINUTE = 24 * 60 - 1;
const calendarDay = z.iso.date("Choose a day.");
const minute = z.number().int().min(0).max(LAST_MINUTE).nullable();

export const calendarDaySchema = calendarDay;
export const scheduleEventSchema = z
  .object({
    id: z.string().optional(),
    kind: z.enum(EVENT_KINDS),
    title: z.string().trim().min(2, "Give it a title.").max(120),
    notes: z.string().trim().max(1000).default(""),
    location: z.string().trim().max(120).default(""),
    masterId: z.string().nullable().default(null),
    startsOn: calendarDay,
    endsOn: calendarDay,
    startMinute: minute,
    endMinute: minute,
    everyWeeks: z.number().int().min(0).max(4),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    repeatUntil: calendarDay.nullable().default(null),
  })
  .superRefine((event, context) => {
    const fail = (message: string) => context.addIssue({ code: "custom", message });
    if ((event.startMinute === null) !== (event.endMinute === null)) fail("Give both a start and an end time.");
    if (event.startMinute !== null && event.endMinute !== null && event.endMinute <= event.startMinute) {
      fail("The end time must be after the start time.");
    }
    if (event.endsOn < event.startsOn) fail("The last day can’t be before the first.");
    if (event.everyWeeks > 0) {
      if (event.weekdays.length === 0) fail("Choose at least one day of the week.");
      if (event.repeatUntil && event.repeatUntil < event.startsOn) fail("It can’t stop repeating before it starts.");
    }
  });

export const videoFilterSchema = z.object({ status: z.enum(VIDEO_STATUSES).optional() });
export type VideoFilter = z.infer<typeof videoFilterSchema>;

export type RosterFilter = z.infer<typeof rosterFilterSchema>;

/** A change to the settings; see src/lib/settings-check.ts. */
export const settingsRequestSchema = z.object({
  groups: z.array(z.enum(SETTING_GROUP_IDS as [SettingGroupId, ...SettingGroupId[]])).min(1).max(SETTING_GROUP_IDS.length),
  action: z.enum(["change", "off", "original"]),
  values: z
    .record(z.string().max(60), z.string().max(10_000, "That value is too long."))
    .refine((values) => Object.values(values).every((value) => !/[\u0000-\u001f\u007f]/.test(value.trim())), "Each value has to be on one line.")
    .default({}),
});

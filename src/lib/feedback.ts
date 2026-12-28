/** What a report may hold, and how it reads on GitHub. Shared by the form and the server. */

export const FEEDBACK_KINDS = ["bug", "feature"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const KIND_LABEL: Record<FeedbackKind, string> = { bug: "Problem", feature: "New idea" };

/** What Activity calls each kind. */
export const AUDIT_ACTION: Record<FeedbackKind, string> = { bug: "Reported a problem", feature: "Suggested a feature" };

/** GitHub's own label for each kind. */
export const GITHUB_LABEL: Record<FeedbackKind, string> = { bug: "bug", feature: "enhancement" };
/** On every report sent from here, so the page can list them. */
export const FEEDBACK_LABEL = "feedback";

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 ** 2;

const PICTURES = ["png", "jpg", "jpeg", "webp", "gif"];
const OTHERS = ["pdf", "txt", "csv", "docx", "xlsx", "mp4", "mov", "webm"];
export const ACCEPT = [...PICTURES, ...OTHERS].map((extension) => `.${extension}`).join(",");

const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

/** What is wrong with a chosen file, in words, or null. */
export function fileProblem(file: { name: string; size: number }): string | null {
  if (![...PICTURES, ...OTHERS].includes(extensionOf(file.name))) {
    return `“${file.name}” can’t be attached. Use a picture, PDF, Word, Excel, text or video file.`;
  }
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_FILE_BYTES) return `“${file.name}” is too big. Files can be up to 10 MB each.`;
  return null;
}

/** A name that is safe in an address and in Markdown. The number keeps two alike apart. */
export function attachmentName(name: string, index: number): string {
  const extension = extensionOf(name);
  const stem = name
    .slice(0, name.length - extension.length - 1)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${index + 1}-${stem || "file"}.${extension}`;
}

/** Staff write plain words: tags must show as typed, and "@name" must not alert a stranger. */
const plain = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/@(?=\w)/g, "@\u200b");

export type Attachment = { name: string; url: string };

export function issueBody(report: { details: string; where?: string; device: string; attachments: Attachment[] }): string {
  const { details, where, device, attachments } = report;
  return [
    plain(details),
    where ? `**Where:** ${plain(where)}` : "",
    attachments.length > 0 ? "### Attachments" : "",
    ...attachments.map(({ name, url }) => `${PICTURES.includes(extensionOf(name)) ? "!" : ""}[${name}](${url})`),
    `---\n_Sent from the admin console, using ${device}._`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

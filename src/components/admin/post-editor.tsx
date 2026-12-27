"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { saveBlogPost, type SavedPost } from "@/actions/admin-content";
import { ImageField } from "@/components/admin/image-field";
import { MarkdownGuide } from "@/components/admin/markdown-guide";
import { sendPicture } from "@/components/admin/upload";
import { ArticleBody } from "@/components/article-body";
import { PostStateBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { slugify } from "@/lib/domain";
import { dayOf, postState } from "@/lib/journal";
import {
  fileName,
  inspect,
  isLocalFile,
  PICTURE_PLACEHOLDER,
  readingMinutes,
  replacePicture,
} from "@/lib/markdown";
import { PostFileError, readPostFile, writePostFile } from "@/lib/post-file";
import { cn } from "@/lib/utils";

export type PostDraft = {
  title: string;
  slug: string;
  category: string;
  tags: string;
  excerpt: string;
  body: string;
  thumbnailUrl: string;
  coverCaption: string;
  authorId: string;
  publishOn: string;
};

const EMPTY: PostDraft = {
  title: "", slug: "", category: "", tags: "", excerpt: "", body: "",
  thumbnailUrl: "", coverCaption: "", authorId: "", publishOn: "",
};

type View = "write" | "both" | "preview";
const VIEWS: [View, string][] = [["write", "Write"], ["both", "Side by side"], ["preview", "Preview"]];

const isMarkdown = (file: File) => /\.(md|markdown|mdown|txt)$/i.test(file.name);
const splitTags = (tags: string) => tags.split(",").map((tag) => tag.trim()).filter(Boolean);

/** Writes a journal post: Markdown on one side, the finished page on the other. */
export function PostEditor({
  post,
  saved,
  categoryNames,
  tagNames,
  authors,
  notice,
}: {
  post: PostDraft | null;
  saved: SavedPost | null;
  categoryNames: string[];
  tagNames: string[];
  authors: { id: string; name: string }[];
  notice?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<PostDraft>(post ?? EMPTY);
  const [stored, setStored] = useState(() => JSON.stringify(post ?? EMPTY));
  const [version, setVersion] = useState(saved);
  const [view, setView] = useState<View>("both");
  const [message, setMessage] = useState<string | null>(notice ?? null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [undo, setUndo] = useState<PostDraft | null>(null);
  const [recovered, setRecovered] = useState<PostDraft | null>(null);
  /** Draws the picture field again after its value changes from outside. */
  const [coverKey, setCoverKey] = useState(0);
  const [pending, startTransition] = useTransition();

  const textarea = useRef<HTMLTextAreaElement>(null);
  /** The newest draft, for uploads that finish after other changes. */
  const latest = useRef(draft);

  const now = new Date();
  const publishedAt = version?.publishedAt ? new Date(version.publishedAt) : null;
  const state = postState({ publishedAt }, now);
  const live = state === "PUBLISHED";
  const dirty = JSON.stringify(draft) !== stored;
  const scheduling = draft.publishOn > dayOf(now);

  const previewed = useDeferredValue(draft.body);
  const found = useMemo(() => inspect(previewed), [previewed]);
  const missing = [
    ...(isLocalFile(draft.thumbnailUrl) ? [fileName(draft.thumbnailUrl)] : []),
    ...found.localPictures,
  ];

  function change(changes: Partial<PostDraft>) {
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
  }
  const text = (name: keyof PostDraft) => ({
    id: name,
    name,
    value: draft[name],
    onChange: (event: { target: { value: string } }) => change({ [name]: event.target.value }),
  });

  // Unsaved writing is kept in this browser, in case the page is closed.
  const backupKey = `journal-draft:${version?.id ?? "new"}`;
  useEffect(() => {
    const kept = readBackup(backupKey);
    if (kept && JSON.stringify(kept) !== JSON.stringify(latest.current)) setRecovered(kept);
  }, [backupKey]);
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => writeBackup(backupKey, draft), 600);
    return () => clearTimeout(timer);
  }, [backupKey, dirty, draft]);

  /** Replaces the selection, keeping the browser's own undo working. */
  function insert(replacement: string, select?: [number, number]) {
    const area = textarea.current;
    if (!area) return;
    const { selectionStart: start, selectionEnd: end } = area;
    area.focus();
    // Deprecated, but still the only way to add text that Ctrl+Z can remove.
    if (!document.execCommand?.("insertText", false, replacement)) {
      const { body } = latest.current;
      change({ body: body.slice(0, start) + replacement + body.slice(end) });
    }
    const [from, to] = select ?? [replacement.length, replacement.length];
    const place = () => area.setSelectionRange(start + from, start + to);
    // At once when the text is already there, or fast typing would land elsewhere.
    if (area.value === latest.current.body) place();
    else requestAnimationFrame(place);
  }

  const selection = () => {
    const area = textarea.current!;
    return latest.current.body.slice(area.selectionStart, area.selectionEnd);
  };

  function wrap(before: string, after: string, sample: string) {
    const inside = selection() || sample;
    insert(before + inside + after, [before.length, before.length + inside.length]);
  }

  function link() {
    const label = selection() || "link text";
    const address = "https://";
    insert(`[${label}](${address})`, [label.length + 3, label.length + 3 + address.length]);
  }

  /** Puts a mark before each selected line. */
  function lines(mark: (index: number) => string, sample: string) {
    const area = textarea.current!;
    const { body } = latest.current;
    const start = body.lastIndexOf("\n", area.selectionStart - 1) + 1;
    area.setSelectionRange(start, area.selectionEnd);
    const chosen = selection() || sample;
    const marked = chosen.split("\n").map((line, index) => mark(index) + line).join("\n");
    insert(marked, [mark(0).length, marked.length]);
  }

  /** Adds something that has to stand on its own, with blank lines around it. */
  function block(content: string, select?: [number, number]) {
    const area = textarea.current!;
    const { body } = latest.current;
    const before = body.slice(0, area.selectionStart);
    const lead = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const after = body.slice(area.selectionEnd).startsWith("\n") ? "\n" : "\n\n";
    insert(
      lead + content + after,
      select && [lead.length + select[0], lead.length + select[1]],
    );
  }

  /** Uploads pictures: into the places waiting for them, or else at the cursor. */
  async function addPictures(files: File[]) {
    setError(null);
    for (const file of files) {
      setUploading((count) => count + 1);
      try {
        const url = await sendPicture(file);
        const { body, thumbnailUrl } = latest.current;
        const filled = replacePicture(body, file.name, url);
        const isCover =
          isLocalFile(thumbnailUrl) &&
          fileName(thumbnailUrl).toLowerCase() === file.name.toLowerCase();
        if (isCover) {
          change({ thumbnailUrl: url });
          setCoverKey((key) => key + 1);
        }
        if (filled !== body) change({ body: filled });
        else if (!isCover) {
          block(`![${PICTURE_PLACEHOLDER}](${url})`, [2, 2 + PICTURE_PLACEHOLDER.length]);
        }
      } catch (cause) {
        setError(`${file.name}: ${(cause as Error).message}`);
      } finally {
        setUploading((count) => count - 1);
      }
    }
  }

  async function openFiles(files: File[]) {
    const document = files.find(isMarkdown);
    if (document) {
      try {
        const { details, body } = readPostFile(await document.text());
        const { author, tags, date, cover, slug, ...rest } = details;
        const writer = authors.find(({ name }) => name.toLowerCase() === author?.toLowerCase());
        setUndo(latest.current);
        change({
          ...rest,
          body,
          ...(tags ? { tags: tags.join(", ") } : {}),
          ...(date !== undefined ? { publishOn: date } : {}),
          ...(cover !== undefined ? { thumbnailUrl: cover } : {}),
          ...(slug !== undefined && !live ? { slug } : {}),
          ...(writer ? { authorId: writer.id } : {}),
        });
        setCoverKey((key) => key + 1);
        setError(null);
        setMessage(
          `Opened ${document.name}. Nothing is saved yet.` +
            (author && !writer ? ` “${author}” is not on the team page, so no author was set.` : ""),
        );
      } catch (cause) {
        setError(cause instanceof PostFileError ? cause.message : "That file could not be read.");
        return;
      }
    }
    await addPictures(files.filter((file) => !isMarkdown(file)));
  }

  function download() {
    const { tags, body, thumbnailUrl, publishOn, authorId, ...rest } = latest.current;
    const file = writePostFile(
      {
        ...rest,
        tags: splitTags(tags),
        date: publishOn,
        author: authors.find(({ id }) => id === authorId)?.name ?? "",
        cover: thumbnailUrl,
      },
      body,
    );
    const url = URL.createObjectURL(new Blob([file], { type: "text/markdown" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${rest.slug || slugify(rest.title) || "post"}.md`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function save(publish: boolean) {
    setError(null);
    setMessage(null);
    const sent = latest.current;
    startTransition(async () => {
      try {
        const { tags, ...rest } = sent;
        const result = await saveBlogPost({
          ...rest,
          id: version?.id,
          loadedAt: version?.updatedAt,
          tags: splitTags(tags),
          publish,
        });
        if (!result.ok || !result.post) {
          setError(result.message ?? "Please check the post.");
          return;
        }
        clearBackup(backupKey);
        setStored(JSON.stringify(sent));
        setUndo(null);
        setRecovered(null);
        if (!version) {
          const kind = { DRAFT: "draft", SCHEDULED: "scheduled", PUBLISHED: "published" }[
            postState({ publishedAt: result.post.publishedAt ? new Date(result.post.publishedAt) : null })
          ];
          router.replace(`/admin/content/blog/${result.post.id}?saved=${kind}`);
          return;
        }
        // What the server decided: the address, and the day it was published.
        const decided = {
          slug: result.post.slug,
          publishOn: result.post.publishedAt?.slice(0, 10) ?? "",
        };
        setStored(JSON.stringify({ ...sent, ...decided }));
        change(decided);
        setVersion(result.post);
        setMessage(result.message ?? null);
      } catch {
        setError("The post could not be saved. Your writing is still here; please try again.");
      }
    });
  }

  const tools: [string, string, () => void, string?][] = [
    ["Heading", "Heading", () => lines(() => "## ", "Heading")],
    ["Subheading", "Subheading", () => lines(() => "### ", "Subheading")],
    ["Bold", "B", () => wrap("**", "**", "bold text"), "font-extrabold"],
    ["Italic", "I", () => wrap("*", "*", "italic text"), "italic"],
    ["Link", "Link", link],
    ["Bulleted list", "Bulleted list", () => lines(() => "- ", "List item")],
    ["Numbered list", "Numbered list", () => lines((index) => `${index + 1}. `, "List item")],
    ["Quote", "Quote", () => lines(() => "> ", "Quotation")],
    ["Tip box", "Tip box", () => block("> [!TIP]\n> Something worth remembering.", [11, 40])],
    ["Table", "Table", () => block("| Exercise | How long |\n| --- | --- |\n| Ankle circles | 1 minute |", [2, 10])],
    ["Divider", "Divider", () => block("---")],
  ];

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        void openFiles([...event.dataTransfer.files]);
      }}
    >
      <Link
        href="/admin/content/blog"
        className="mb-3 inline-flex min-h-touch items-center font-semibold text-accent-dark"
      >
        ‹ All posts
      </Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-[1.4em]">{version ? "Edit post" : "New post"}</h2>
          <PostStateBadge state={state} />
          {dirty ? <span className="font-semibold text-muted">Unsaved changes</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <FileButton
            label="Open a Markdown file"
            accept=".md,.markdown,.txt,image/png,image/jpeg,image/webp"
            onFiles={openFiles}
          />
          <Button variant="outline" size="sm" onClick={download}>
            Download as Markdown
          </Button>
        </div>
      </div>

      {recovered ? (
        <Notice>
          <span>This browser kept writing that was not saved.</span>
          <Button
            size="sm"
            onClick={() => {
              change(recovered);
              setCoverKey((key) => key + 1);
              setRecovered(null);
            }}
          >
            Bring it back
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              clearBackup(backupKey);
              setRecovered(null);
            }}
          >
            Discard it
          </Button>
        </Notice>
      ) : null}

      <Field label="Title" htmlFor="title">
        <Input {...text("title")} required placeholder="Three chair exercises to steady your morning" />
      </Field>

      <Field
        label="Excerpt"
        htmlFor="excerpt"
        className="mt-4"
        hint="One or two lines, shown on the journal page and under the title."
      >
        <Textarea {...text("excerpt")} rows={2} />
      </Field>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="category">
          <Input {...text("category")} list="blog-categories" placeholder="Balance" />
          <datalist id="blog-categories">
            {categoryNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field
          label="Tags"
          htmlFor="tags"
          hint={
            tagNames.length > 0
              ? `Separate with commas. Already used: ${tagNames.slice(0, 8).join(", ")}.`
              : "Separate with commas."
          }
        >
          <Input {...text("tags")} placeholder="chair, morning" />
        </Field>
        <Field label="Author" htmlFor="authorId" hint="Shown with their photo and bio from the team page.">
          <Select {...text("authorId")}>
            <option value="">No author shown</option>
            {authors.map((author) => (
              <option key={author.id} value={author.id}>
                {author.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Publish on"
          htmlFor="publishOn"
          hint="Leave empty to publish straight away. A later day schedules it for midnight UTC."
        >
          <Input {...text("publishOn")} type="date" />
        </Field>
        <Field
          label="Web address"
          htmlFor="slug"
          hint={
            live
              ? "Fixed, so that existing links keep working."
              : "After /blog/. Leave empty to make it from the title."
          }
        >
          <Input {...text("slug")} readOnly={live} placeholder={slugify(draft.title)} />
        </Field>
        <Field label="Caption" htmlFor="coverCaption" hint="Under the main picture. Optional.">
          <Input {...text("coverCaption")} />
        </Field>
      </div>

      <div className="mt-4">
        <ImageField
          key={coverKey}
          name="thumbnailUrl"
          label="Picture (optional)"
          initial={draft.thumbnailUrl || null}
          onChange={(thumbnailUrl) => change({ thumbnailUrl })}
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="body" className="font-semibold">
          Body
        </label>
        <div role="group" aria-label="View" className="flex flex-wrap gap-1.5">
          {VIEWS.map(([name, label]) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => setView(name)}
              className={cn(tool, view === name && "border-accent bg-accent text-onaccent hover:bg-accent-dark")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={cn("mt-3 grid gap-4", view === "both" && "lg:grid-cols-2")}>
        <div className={cn("flex min-w-0 flex-col", view === "preview" && "hidden")}>
          <div role="group" aria-label="Formatting" className="mb-2 flex flex-wrap gap-1.5">
            {tools.map(([name, label, run, style]) => (
              <button key={name} type="button" aria-label={name} title={name} onClick={run} className={cn(tool, style)}>
                {label}
              </button>
            ))}
            <FileButton
              label="Add pictures"
              accept="image/png,image/jpeg,image/webp"
              onFiles={addPictures}
              className={tool}
            />
          </div>
          <Textarea
            {...text("body")}
            ref={textarea}
            rows={22}
            spellCheck
            aria-describedby="body-help"
            className="min-h-[420px] flex-1 font-mono text-[0.95em] leading-relaxed"
            onKeyDown={(event) => {
              if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
              const run = { b: tools[2][2], i: tools[3][2], k: link }[event.key.toLowerCase()];
              if (!run) return;
              event.preventDefault();
              run();
            }}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];
              const pasted = event.clipboardData.getData("text/plain").trim();
              if (files.length > 0 && !pasted) {
                event.preventDefault();
                void addPictures(files);
              } else if (/^https?:\/\/\S+$/.test(pasted) && selection()) {
                event.preventDefault();
                insert(`[${selection()}](${pasted})`);
              }
            }}
          />
          <p id="body-help" className="m-0 mt-1.5 text-[0.92em] text-muted">
            Drop or paste pictures here. {found.words} words, about {readingMinutes(found.words)} min
            to read.
          </p>
        </div>

        {view === "write" ? null : (
          <section
            aria-label="Preview"
            tabIndex={0}
            className={cn(
              // `relative` keeps hidden text inside from stretching the page.
              "relative min-w-0 rounded-control border-2 border-line bg-bg px-6 py-5",
              view === "both" && "max-h-[760px] overflow-y-auto",
            )}
          >
            <p className="m-0 mb-4 font-display text-[1.9em] font-bold leading-tight">
              {draft.title || "Your title"}
            </p>
            {previewed.trim() ? (
              <ArticleBody markdown={previewed} preview />
            ) : (
              <p className="text-muted">What you write appears here as readers will see it.</p>
            )}
          </section>
        )}
      </div>

      <MarkdownGuide />

      {missing.length > 0 ? (
        <Notice>
          <span>
            {missing.length === 1 ? "A picture is" : `${missing.length} pictures are`} still on your
            computer: <strong>{missing.join(", ")}</strong>.
          </span>
          <FileButton
            label="Choose the missing pictures"
            accept="image/png,image/jpeg,image/webp"
            onFiles={addPictures}
          />
        </Notice>
      ) : null}
      {found.undescribed > 0 ? (
        <Notice>
          {found.undescribed === 1 ? "A picture has" : `${found.undescribed} pictures have`} no
          description. Readers who cannot see it rely on the words between [ and ].
        </Notice>
      ) : null}
      {uploading > 0 ? (
        <p className="mt-4 font-semibold" role="status">
          Uploading pictures…
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 font-semibold text-warn" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-control border-2 border-line bg-bg px-4 py-3">
          <p className="m-0 font-semibold" role="status">
            {message}
          </p>
          {undo ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                change(undo);
                setCoverKey((key) => key + 1);
                setUndo(null);
                setMessage(null);
              }}
            >
              Undo
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        {version ? (
          <Link
            href={`/blog/${version.slug}`}
            target="_blank"
            rel="noopener"
            className="mr-auto inline-flex min-h-touch items-center font-bold text-accent-dark underline"
          >
            {live ? "View the post" : "View the saved draft"}
          </Link>
        ) : null}
        <Button variant="outline" disabled={pending || uploading > 0} onClick={() => save(false)}>
          {state === "DRAFT" ? "Save draft" : "Move back to drafts"}
        </Button>
        <Button type="submit" disabled={pending || uploading > 0}>
          {pending ? "Saving…" : live ? "Save changes" : scheduling ? "Schedule post" : "Publish post"}
        </Button>
      </div>
    </form>
  );
}

const tool =
  "inline-flex min-h-touch min-w-[44px] items-center justify-center rounded-control border-2 border-line bg-surface px-3 text-[0.92em] font-semibold hover:bg-accent-soft";

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-4 flex flex-wrap items-center gap-3 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 font-semibold text-[var(--notice-fg)]">
      {children}
    </div>
  );
}

/** A button that asks for files. The real input is hidden from view and from the keyboard. */
function FileButton({
  label,
  accept,
  onFiles,
  className,
}: {
  label: string;
  accept: string;
  onFiles: (files: File[]) => Promise<void>;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      {className ? (
        <button type="button" className={className} onClick={() => input.current?.click()}>
          {label}
        </button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
          {label}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={accept}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // So that choosing the same file again is noticed.
          event.target.value = "";
          if (files.length > 0) void onFiles(files);
        }}
      />
    </>
  );
}

// Storage can be full or switched off; writing must go on regardless.
function readBackup(key: string): PostDraft | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<PostDraft> | null;
    return kept && { ...EMPTY, ...kept };
  } catch {
    return null;
  }
}
function writeBackup(key: string, draft: PostDraft) {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {}
}
function clearBackup(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

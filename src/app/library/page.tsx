import type { Metadata } from "next";
import Link from "next/link";

import { ReadAloudHeading } from "@/components/preferences-provider";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { VideoCard } from "@/components/video-card";
import { getViewer } from "@/lib/auth";
import {
  catalogHref,
  LENGTH_LABEL,
  LENGTHS,
  parseCatalogFilters,
  SORT_LABEL,
  SORTS,
  type CatalogFilters,
} from "@/lib/catalog";
import {
  ACCESS_LABEL,
  ACCESS_LEVELS,
  INTENSITIES,
  INTENSITY_LABEL,
  STANCE_LABEL,
  STANCES,
} from "@/lib/domain";
import { getCatalog, getCatalogFacets } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Video library" };

/**
 * Filters are query-string driven so every view is shareable, bookmarkable, and
 * server-rendered (spec §6.7). The form is a plain GET, so it needs no script.
 */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [raw, viewer, facets] = await Promise.all([searchParams, getViewer(), getCatalogFacets()]);
  const filters = parseCatalogFilters(raw);
  const { videos, total, page, pages } = await getCatalog(filters, viewer);
  const { sort: _sort, page: _page, ...narrowing } = filters;
  const filtered = Object.keys(narrowing).length > 0;

  const focusOptions = [
    { label: "All videos", focus: undefined },
    ...facets.categories.map(({ name }) => ({ label: name, focus: name as string | undefined })),
    { label: "Seated only", focus: "Seated" },
  ];

  return (
    <main className="shell pb-20 pt-11">
      <ReadAloudHeading text="Video library" />

      <h1 className="m-0 mb-1.5 text-[2.4em]">Video Library</h1>
      <p className="mb-7 text-[1.25em] text-muted">
        Every video tells you exactly what to expect before you begin.
      </p>

      <nav aria-label="Focus area" className="mb-5 flex flex-wrap items-center gap-3">
        {focusOptions.map(({ label, focus }) => {
          const active = filters.focus === focus;
          return (
            <Link
              key={label}
              href={catalogHref(filters, { focus })}
              aria-current={active}
              className={cn(
                "inline-flex min-h-touch items-center rounded-full border-2 px-[18px] py-2 font-semibold",
                active
                  ? "border-accent bg-accent text-onaccent"
                  : "border-line text-fg hover:bg-accent-soft",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      <form
        // Remount when the address changes, so "Clear filters" empties the fields.
        key={JSON.stringify(filters)}
        method="get"
        action="/library"
        role="search"
        aria-label="Search and filter videos"
        className="rounded-card border-2 border-line bg-surface p-5"
      >
        {filters.focus ? <input type="hidden" name="focus" value={filters.focus} /> : null}
        <Field label="Search" htmlFor="q">
          <Input
            id="q"
            name="q"
            type="search"
            maxLength={100}
            defaultValue={filters.q ?? ""}
            placeholder="Title, topic or instructor"
          />
        </Field>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <FilterSelect
            name="access"
            label="Access"
            value={filters.access}
            options={ACCESS_LEVELS.map((key) => [key, ACCESS_LABEL[key]])}
          />
          <FilterSelect
            name="intensity"
            label="Intensity"
            value={filters.intensity}
            options={INTENSITIES.map((key) => [key, INTENSITY_LABEL[key]])}
          />
          <FilterSelect
            name="stance"
            label="Stance"
            value={filters.stance}
            options={STANCES.map((key) => [key, STANCE_LABEL[key]])}
          />
          <FilterSelect
            name="length"
            label="Length"
            value={filters.length}
            options={LENGTHS.map((key) => [key, LENGTH_LABEL[key]])}
          />
          <FilterSelect
            name="master"
            label="Master"
            value={filters.master}
            options={facets.masters.map(({ name }) => [name, name])}
          />
          <FilterSelect
            name="level"
            label="Level"
            value={filters.level}
            options={facets.levels.map(({ id, name }) => [id, name])}
          />
          <Field label="Sort by" htmlFor="sort">
            <Select id="sort" name="sort" defaultValue={filters.sort}>
              {SORTS.map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" className="self-end">
            Show videos
          </Button>
        </div>
      </form>

      <div className="my-7 flex flex-wrap items-center gap-4">
        <p className="m-0 text-[1.05em] text-muted" role="status">
          {filtered ? "Found" : "Showing all"} {total} {total === 1 ? "video" : "videos"}
          {pages > 1 ? `, page ${page} of ${pages}` : ""}
        </p>
        {filtered ? (
          <Link href="/library" className="font-bold text-accent-dark underline">
            Clear filters
          </Link>
        ) : null}
      </div>

      {videos.length === 0 ? (
        <p className="rounded-card border-2 border-line bg-surface p-8 text-[1.1em] text-muted">
          Nothing matches those filters yet. Try widening them, or{" "}
          <Link href="/library" className="font-bold text-accent-dark underline">
            browse everything
          </Link>
          .
        </p>
      ) : (
        <>
          <h2 className="sr-only">Videos</h2>
          {/* The sidebar takes some of the width from signed-in people. */}
          <div className={cn("grid gap-6 sm:grid-cols-2", viewer ? "xl:grid-cols-3" : "lg:grid-cols-3")}>
            {videos.map((video) => (
              <VideoCard key={video.id} video={video} saved={viewer ? video.saved : undefined} />
            ))}
          </div>
        </>
      )}

      {pages > 1 ? <Pager filters={filters} page={page} pages={pages} /> : null}
    </main>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: (readonly [string, string])[];
}) {
  return (
    <Field label={label} htmlFor={name}>
      <Select id={name} name={name} defaultValue={value ?? ""}>
        <option value="">Any</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Pager({ filters, page, pages }: { filters: CatalogFilters; page: number; pages: number }) {
  return (
    <nav aria-label="Pages" className="mt-10 flex flex-wrap items-center justify-center gap-4">
      {page > 1 ? (
        <Link className={buttonClass("outline")} href={catalogHref(filters, { page: page - 1 })}>
          ‹ Previous
        </Link>
      ) : null}
      <span className="font-semibold">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link className={buttonClass("outline")} href={catalogHref(filters, { page: page + 1 })}>
          Next ›
        </Link>
      ) : null}
    </nav>
  );
}

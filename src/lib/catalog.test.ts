import { describe, expect, it } from "vitest";

import { catalogHref, parseCatalogFilters, SORTS, toOrderBy, toWhere } from "./catalog";

describe("CAT-1 catalog filters", () => {
  it("drops values that are not real options instead of failing", () => {
    expect(
      parseCatalogFilters({ intensity: "EXTREME", stance: "SEATED", sort: "nope", page: "-3", length: "x" }),
    ).toEqual({ stance: "SEATED", sort: "recommended", page: 1 });
  });

  it("keeps every supported filter", () => {
    const filters = parseCatalogFilters({
      q: "  tai chi ", focus: "Balance", intensity: "MODERATE", stance: "FREE_STANDING",
      master: "Ken Ryu", level: "abc", access: "PREMIUM", length: "medium", sort: "shortest", page: "2",
    });
    expect(filters).toEqual({
      q: "tai chi", focus: "Balance", intensity: "MODERATE", stance: "FREE_STANDING",
      master: "Ken Ryu", level: "abc", access: "PREMIUM", length: "medium", sort: "shortest", page: 2,
    });
  });

  it("only ever returns published videos", () => {
    expect(toWhere(parseCatalogFilters({}))).toMatchObject({ status: "PUBLISHED" });
  });

  it("treats “Seated” as a stance, and combines it with an explicit stance", () => {
    expect(JSON.stringify(toWhere(parseCatalogFilters({ focus: "Seated" })))).toContain('"stance":"SEATED"');
    const both = JSON.stringify(toWhere(parseCatalogFilters({ focus: "Seated", stance: "SUPPORTED" })));
    expect(both).toContain('"stance":"SEATED"');
    expect(both).toContain('"stance":"SUPPORTED"');
  });

  it("length bands meet without a gap or overlap", () => {
    const band = (length: string) =>
      (toWhere(parseCatalogFilters({ length })).AND as { duration?: object }[]).find((c) => c.duration)!.duration;
    expect(band("short")).toEqual({ lt: 600 });
    expect(band("medium")).toEqual({ gte: 600, lt: 900 });
    expect(band("long")).toEqual({ gte: 900 });
  });

  it("every sort ends on a unique column so paging is stable", () => {
    for (const sort of SORTS) {
      expect(toOrderBy(sort).at(-1)).toEqual({ id: "asc" });
    }
  });

  it("changing a filter returns to page one", () => {
    const current = parseCatalogFilters({ focus: "Balance", page: "3" });
    expect(catalogHref(current, { stance: "SEATED" })).toBe("/library?focus=Balance&stance=SEATED");
    expect(catalogHref(current, { page: 2 })).toBe("/library?focus=Balance&page=2");
    expect(catalogHref(current, { focus: undefined })).toBe("/library");
  });
});

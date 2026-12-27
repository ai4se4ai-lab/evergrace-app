import { describe, expect, it } from "vitest";

import { ADMIN_NAV, areaOf, currentItem, destinations, isCurrent, trailOf } from "./navigation";

const labels = (pathname: string, area: "member" | "admin") => trailOf(pathname, area).map(({ label }) => label);

describe("which frame a page gets", () => {
  it("shows visitors the public site everywhere", () => {
    for (const path of ["/", "/library", "/dashboard", "/admin"]) expect(areaOf(path, null)).toBe("site");
  });
  it("keeps signed-in people in the workspace, except on the front and sign-in pages", () => {
    expect(areaOf("/", "MEMBER")).toBe("site");
    expect(areaOf("/admin/login", "ADMIN")).toBe("site");
    expect(areaOf("/library/some-video", "MEMBER")).toBe("member");
    expect(areaOf("/blog", "ADMIN")).toBe("member");
  });
  it("gives the console only to staff", () => {
    expect(areaOf("/admin/users", "ADMIN")).toBe("admin");
    expect(areaOf("/admin/users", "MEMBER")).toBe("member");
  });
});

it("marks a section current on its own pages, and the overview only on itself", () => {
  expect(isCurrent("/admin/videos/abc", "/admin/videos")).toBe(true);
  expect(isCurrent("/admin/videos", "/admin")).toBe(false);
  expect(isCurrent("/libraryish", "/library")).toBe(false);
  expect(currentItem(ADMIN_NAV, "/admin/content/team")?.label).toBe("Content");
});

it("builds the trail", () => {
  expect(labels("/admin", "admin")).toEqual(["Admin", "Overview"]);
  expect(labels("/admin/videos", "admin")).toEqual(["Admin", "Videos"]);
  expect(labels("/admin/videos/upload", "admin")).toEqual(["Admin", "Videos", "Upload a video"]);
  expect(labels("/admin/content/blog/new", "admin")).toEqual(["Admin", "Content", "Write a post"]);
  expect(labels("/admin/content/blog/xyz", "admin")).toEqual(["Admin", "Content", "Blog posts", "Details"]);
  expect(labels("/admin/users/xyz", "admin")).toEqual(["Admin", "Members", "Details"]);
  expect(labels("/dashboard", "member")).toEqual(["Dashboard"]);
  expect(labels("/library/a-video", "member")).toEqual(["Dashboard", "Video Library", "Details"]);
});

it("never offers members a console page", () => {
  expect(destinations("MEMBER").filter(({ href }) => href.startsWith("/admin"))).toEqual([]);
  expect(destinations("ADMIN").some(({ href }) => href === "/admin/videos/upload")).toBe(true);
});

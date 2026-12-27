import { expect, it } from "vitest";

import { PostFileError, readPostFile, writePostFile } from "./post-file";

const details = {
  title: 'Steady: a "how to"', slug: "steady", category: "Balance", tags: ["chair", "two words"],
  excerpt: "Line: one", author: "Ken Ryu", date: "2027-01-15", cover: "/api/images/x.png", coverCaption: "",
};

it("reads back what it writes", () => {
  const { coverCaption: _none, ...filled } = details;
  expect(readPostFile(writePostFile(details, "## Hi\n\n---\n\nEnd"))).toEqual({ details: filled, body: "## Hi\n\n---\n\nEnd" });
});

it("understands files from other blogs", () => {
  const file = "\uFEFF---\r\ntitle: Hello\r\ndescription: Short\r\ntags: a, b\r\ncategories: [Safety, x]\r\ndate: 2026-03-04T10:00:00Z\r\nimage: ./c.jpg\r\nlayout: post\r\n---\r\n\r\n# Hello\r\n\r\nText";
  expect(readPostFile(file)).toEqual({
    details: { title: "Hello", excerpt: "Short", tags: ["a", "b"], category: "Safety", date: "2026-03-04", cover: "./c.jpg" },
    body: "Text",
  });
});

it("takes the title from the first heading when there are no details", () => {
  expect(readPostFile("# My day\n\nText")).toEqual({ details: { title: "My day" }, body: "Text" });
  expect(readPostFile("Text\n\n---\n\nMore")).toEqual({ details: {}, body: "Text\n\n---\n\nMore" });
});

it("says so when the details cannot be read", () => {
  expect(() => readPostFile("---\ntitle: a: b\n---\nText")).toThrow(PostFileError);
});

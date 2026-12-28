import { describe, expect, it } from "vitest";

import { attachmentName, fileProblem, issueBody, MAX_FILE_BYTES } from "./feedback";

describe("files", () => {
  it("accepts everyday ones and explains the rest", () => {
    expect(fileProblem({ name: "Screen Shot.PNG", size: 10 })).toBeNull();
    expect(fileProblem({ name: "page.html", size: 10 })).toContain("can’t be attached");
    expect(fileProblem({ name: "png", size: 10 })).toContain("can’t be attached");
    expect(fileProblem({ name: "a.pdf", size: 0 })).toContain("empty");
    expect(fileProblem({ name: "a.pdf", size: MAX_FILE_BYTES + 1 })).toContain("too big");
  });
  it("gives them names that can't leave their folder or break a link", () => {
    expect(attachmentName("../../a (1)](x).PNG", 0)).toBe("1-a-1-x.png");
    expect(attachmentName("été.jpg", 1)).toBe("2-e-te.jpg");
    expect(attachmentName("写真.png", 2)).toBe("3-file.png");
  });
});

it("writes the issue: pictures shown, files linked, nobody mentioned", () => {
  const body = issueBody({
    details: "Ask @octocat about <b>this</b>",
    where: "Calendar",
    device: "Chrome on Windows",
    attachments: [{ name: "1-a.png", url: "https://x/1" }, { name: "2-b.pdf", url: "https://x/2" }],
  });
  expect(body).not.toContain("@octocat");
  expect(body).toContain("&lt;b>this");
  expect(body).toContain("**Where:** Calendar");
  expect(body).toContain("![1-a.png](https://x/1)");
  expect(body).toMatch(/^\[2-b\.pdf\]\(https:\/\/x\/2\)$/m);
});

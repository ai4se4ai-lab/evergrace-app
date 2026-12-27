import { describe, expect, it } from "vitest";

import { renderEmail } from "./email-template";
import { magicLinkEmail, staffTokenEmail } from "./mail";

const URL_ = "https://site.example/go?a=1&b=2";
const base = { preview: "p", heading: "Hi", paragraphs: ["Body"], button: { label: "Go", url: URL_ } };

describe("email template", () => {
  it("shows what people typed as text, never as markup", () => {
    const { html, text } = renderEmail({
      ...base, heading: "<b>Big</b>", greeting: 'Hello "Al" <script>,', paragraphs: ["one\ntwo <img src=x>"],
    });
    expect(html).not.toMatch(/<script|<img src=x|<b>/);
    expect(html).toContain("one<br>two &lt;img src=x&gt;");
    expect(text).toContain("two <img src=x>");
  });

  it("keeps the link whole in both versions, and offers to stop only when asked", () => {
    const { html, text } = renderEmail(base);
    expect(html).toContain('href="https://site.example/go?a=1&amp;b=2"');
    expect(text).toContain(URL_);
    expect(html + text).not.toContain("You asked for these emails");
    const optedIn = renderEmail({ ...base, unsubscribeUrl: "https://site.example/stop" });
    expect(optedIn.html).toContain('href="https://site.example/stop"');
    expect(optedIn.text).toContain("https://site.example/stop");
  });

  it("states the right terms in each message", () => {
    expect(magicLinkEmail("a@b.c", URL_).text).toMatch(/20 minutes[\s\S]*once/);
    expect(magicLinkEmail("a@b.c", URL_, true).html).toContain("Welcome to EverGrace");
    expect(staffTokenEmail("a@b.c", URL_, "INVITE", 72, "Ann").text).toMatch(/Hello Ann,[\s\S]*72 hours/);
    expect(staffTokenEmail("a@b.c", URL_, "RESET", 1).html).toContain("1 hour after");
  });
});

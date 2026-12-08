import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

const { consumeMagicLink } = vi.hoisted(() => ({ consumeMagicLink: vi.fn() }));
vi.mock("@/lib/auth", () => ({ consumeMagicLink }));

const video = "/library/standing-balance";

async function followLink(params: Record<string, string>) {
  const request = new NextRequest(`https://evergrace.example/api/auth/callback?${new URLSearchParams(params)}`);
  const response = await GET(request);
  return new URL(response.headers.get("location")!, request.url);
}

describe("magic-link return to video", () => {
  beforeEach(() => {
    consumeMagicLink.mockReset().mockResolvedValue({ track: "SEATED" });
  });

  it("returns members with a saved track to the selected video", async () => {
    const location = await followLink({ token: "test-token", next: video });
    expect(location.pathname).toBe(video);
    expect(consumeMagicLink).toHaveBeenCalledWith("test-token");
  });

  it("carries the video into onboarding when a track is needed", async () => {
    consumeMagicLink.mockResolvedValueOnce({ track: null });
    const location = await followLink({ token: "test-token", next: video });
    expect(location.pathname).toBe("/onboarding");
    expect(location.searchParams.get("next")).toBe(video);
  });

  it("keeps the video selected when the viewer needs a fresh link", async () => {
    consumeMagicLink.mockResolvedValueOnce(null);
    const location = await followLink({ token: "expired-token", next: video });
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("expired");
    expect(location.searchParams.get("next")).toBe(video);
  });

  it("preserves the default destination when there is no video", async () => {
    expect((await followLink({ token: "test-token" })).pathname).toBe("/dashboard");
  });

  it.each(["https://example.com/", "/account", "/library/one/two"])(
    "falls back to the dashboard for a destination outside video details: %s",
    async (next) => {
      const location = await followLink({ token: "test-token", next });
      expect(location.origin).toBe("https://evergrace.example");
      expect(location.pathname).toBe("/dashboard");
    },
  );
});

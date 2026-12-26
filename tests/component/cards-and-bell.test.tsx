import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/actions/member", () => ({ setSavedVideo: mocks.save }));
vi.mock("@/components/plan-modal", () => ({ usePlanModal: () => ({ open: mocks.open }) }));

import { NotificationBell } from "@/components/notification-bell";
import { VideoCard } from "@/components/video-card";
import type { VideoCard as VideoCardData } from "@/lib/queries";

const card = {
  id: "v1", slug: "morning-flow", title: "Morning Flow", summary: "", categoryName: "Balance",
  masterName: "Ken Ryu", levelName: null, intensity: "GENTLE", stance: "SEATED", durationLabel: "10 min",
  durationSeconds: 600, access: "PREMIUM", percent: 0, thumbnailUrl: null, earlyAccessUntil: null, lock: null,
} as unknown as VideoCardData;

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("video card", () => {
  it("links to the video when it is open", () => {
    render(<VideoCard video={card} />);
    expect(screen.getByRole("link", { name: "Morning Flow" }).getAttribute("href")).toBe("/library/morning-flow");
  });

  it("offers the plan window when the plan does not cover it, still showing the details", async () => {
    render(<VideoCard video={{ ...card, lock: { reason: "PLAN", requiredPlan: "PREMIUM" } }} />);
    await userEvent.click(screen.getByRole("button", { name: "Morning Flow" }));
    expect(mocks.open).toHaveBeenCalledWith(expect.objectContaining({ returnTo: "/library/morning-flow" }));
    expect(screen.getByText("Seated")).toBeTruthy();
  });

  it("takes a like back when saving it failed", async () => {
    mocks.save.mockResolvedValue({ ok: false });
    render(<VideoCard video={card} saved={{}} />);
    const like = screen.getByRole("button", { name: "Like" });
    await userEvent.click(like);
    await waitFor(() => expect(like.getAttribute("aria-pressed")).toBe("false"));
    expect(mocks.save).toHaveBeenCalledWith({ videoId: "v1", kind: "liked", saved: true });
  });
});

describe("notification bell", () => {
  it("NOT-4 fetches again when the server says something is new", async () => {
    let update = () => {};
    vi.stubGlobal("EventSource", class {
      onopen = null;
      addEventListener(_type: string, listener: () => void) { update = listener; }
      close() {}
    });
    let unread = 0;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [], unread })));
    render(<QueryClientProvider client={new QueryClient()}><NotificationBell /></QueryClientProvider>);
    await screen.findByRole("button", { name: "Notifications" });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    unread = 2;
    act(() => update());
    await screen.findByRole("button", { name: "Notifications (2 unread)" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

// The action's dependencies are replaced, so this test runs without a
// database or a request. Only the Observer module is the real one.
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: {
    video: { findUnique: vi.fn() },
    safetyFlag: { upsert: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ fanOutNewVideo: vi.fn() }));
vi.mock("@/lib/safety-flag-observers", () => ({}));

import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { subscribeToFlagChanges, type FlagChange } from "@/lib/safety-flag-events";

import { clearSafetyFlag, setSafetyFlag } from "./admin-video";

const input = { videoId: "v1", riskLevel: "HIGH", note: "Fall risk. Use a mat and a chair." };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("setSafetyFlag and clearSafetyFlag: countermeasure (BR-4)", () => {
  it("rejects a non-admin before any database read or write", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Administrator access required."));

    await expect(setSafetyFlag(input)).rejects.toThrow("Administrator access required.");
    await expect(clearSafetyFlag({ videoId: "v1" })).rejects.toThrow("Administrator access required.");

    expect(prisma.video.findUnique).not.toHaveBeenCalled();
    expect(prisma.safetyFlag.upsert).not.toHaveBeenCalled();
    expect(prisma.safetyFlag.delete).not.toHaveBeenCalled();
  });

  it("rejects bad input from an admin without writing", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ id: "admin-1" } as never);

    const result = await setSafetyFlag({ videoId: "v1", riskLevel: "HIGH", note: "" });

    expect(result.ok).toBe(false);
    expect(prisma.safetyFlag.upsert).not.toHaveBeenCalled();
  });

  it("saves the admin's change and publishes it with the previous level", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ id: "admin-1" } as never);
    vi.mocked(prisma.video.findUnique).mockResolvedValue({
      slug: "how-to-fall-safely",
      safetyFlag: { riskLevel: "MODERATE" },
    } as never);

    const seen: FlagChange[] = [];
    const stop = subscribeToFlagChanges((change) => void seen.push(change));
    const result = await setSafetyFlag(input);
    stop();

    expect(result.ok).toBe(true);
    expect(prisma.safetyFlag.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { riskLevel: "HIGH", note: input.note, updatedById: "admin-1" },
      }),
    );
    expect(seen).toEqual([
      {
        videoId: "v1",
        previousLevel: "MODERATE",
        newLevel: "HIGH",
        note: input.note,
        changedById: "admin-1",
      },
    ]);
  });
});

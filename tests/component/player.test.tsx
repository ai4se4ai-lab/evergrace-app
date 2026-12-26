import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { PlayerStage } from "@/components/player/player-stage";
import type { VideoDetail } from "@/lib/queries";

const video = {
  id: "v1", title: "Morning Flow", durationSeconds: 600, positionSeconds: 0, thumbnailUrl: null,
  playback: { kind: "file", url: "/api/videos/v1/stream" },
  transcript: [
    { id: "a", startSeconds: 5, timecode: "0:05", text: "Sit tall." },
    { id: "b", startSeconds: 60, timecode: "1:00", text: "Breathe out." },
  ],
} as unknown as VideoDetail;

let sent: { played: number; position: number }[];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  }));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

/** Moves the playhead the way a browser does, one event at a time. */
function playTo(element: HTMLVideoElement, from: number, to: number) {
  Object.defineProperty(element, "paused", { value: false, configurable: true });
  Object.defineProperty(element, "seeking", { value: false, configurable: true });
  for (let time = from; time <= to; time += 0.25) {
    element.currentTime = time;
    fireEvent.timeUpdate(element);
  }
}
const setup = (extra: Partial<VideoDetail> = {}, signedIn = true) => {
  render(<PlayerStage video={{ ...video, ...extra } as VideoDetail} signedIn={signedIn} />);
  return document.querySelector("video")!;
};

it("PRA-1 reports time played, without the part that was skipped", () => {
  const element = setup();
  playTo(element, 0, 10);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "500" } });
  playTo(element, 500, 505);
  fireEvent.pause(element);
  expect(sent).toHaveLength(1);
  expect(sent[0].played).toBeCloseTo(15, 0);
  expect(sent[0].position).toBe(505);
});

it("reports nothing for a visitor who is not signed in", () => {
  const element = setup({}, false);
  playTo(element, 0, 10);
  fireEvent.pause(element);
  expect(sent).toHaveLength(0);
});

it("jumps to a transcript line and shows it as a subtitle", () => {
  const element = setup();
  fireEvent.click(screen.getByRole("button", { name: /Breathe out/ }));
  expect(element.currentTime).toBe(60);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  expect(screen.getAllByText("Breathe out.")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Subtitles: On" }));
  expect(screen.getAllByText("Breathe out.")).toHaveLength(1);
});

it("offers to resume, or to start again when it was already finished", () => {
  setup({ positionSeconds: 125 });
  expect(screen.getByText(/kept your place at 2:05/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start from the beginning" }));
  expect(screen.getByTestId("current-time").textContent).toBe("0:00");
});

it("explains a playback failure and lets the member try again", () => {
  const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockReturnValue(undefined);
  fireEvent.error(setup());
  expect(screen.getByRole("alert").textContent).toContain("couldn’t be played");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(load).toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("gives a video without a file no controls that do nothing", () => {
  setup({ playback: null });
  expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
  expect(screen.getByText(/isn’t ready to watch yet/)).toBeTruthy();
});

it.each([
  ["is missing, as on an iPhone", undefined],
  ["is refused", () => Promise.reject(new TypeError("Not allowed"))],
])("fills the screen with the video itself where the usual way %s", async (_why, request) => {
  const element = setup();
  const enter = vi.fn();
  Object.assign(element, { webkitEnterFullscreen: enter });
  Object.defineProperty(HTMLElement.prototype, "requestFullscreen", { value: request, configurable: true });
  fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
  await vi.waitFor(() => expect(enter).toHaveBeenCalledOnce());
  Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
});

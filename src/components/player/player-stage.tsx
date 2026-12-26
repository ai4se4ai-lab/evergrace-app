"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  ForwardIcon,
  FullscreenIcon,
  PauseIcon,
  PlayIcon,
  RewindIcon,
  VolumeIcon,
} from "@/components/icons";
import { useProgressReports, useSource } from "@/components/player/use-media";
import { Button } from "@/components/ui/button";
import { formatTimecode } from "@/lib/domain";
import type { Playback } from "@/lib/media";
import type { VideoDetail } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Safari on iPhone has this in place of the standard call. */
type IosVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

const SPEEDS = [0.75, 1, 1.25, 1.5];
const control = "bg-[#3a342d] text-white hover:bg-[#4a443c]";

/** Player and interactive transcript (spec §6.7). */
export function PlayerStage({ video, signedIn }: { video: VideoDetail; signedIn: boolean }) {
  // A video with no file has nothing to play, so it gets no controls either.
  return video.playback ? (
    <Player key={video.id} video={video} playback={video.playback} signedIn={signedIn} />
  ) : (
    <div>
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-line bg-surface px-8 text-center md:aspect-video">
        <p className="m-0 text-[1.3em] font-bold">This session isn’t ready to watch yet</p>
        <p className="m-0 max-w-[44ch] text-muted">
          The footage hasn’t been added. You can still read the transcript and the roadmap.
        </p>
      </div>
      <Transcript lines={video.transcript} />
    </div>
  );
}

function Player({
  video,
  playback,
  signedIn,
}: {
  video: VideoDetail;
  playback: Playback;
  signedIn: boolean;
}) {
  const router = useRouter();
  const media = useRef<HTMLVideoElement | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const [duration, setDuration] = useState(video.durationSeconds);
  const [currentTime, setCurrentTime] = useState(() =>
    // Someone who finished it starts again from the beginning.
    video.positionSeconds < video.durationSeconds - 10 ? video.positionSeconds : 0,
  );
  const [resumedAt] = useState(currentTime);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);

  useSource(media, playback, () => setFailed(true));
  const progress = useProgressReports(video.id, signedIn);

  function seek(seconds: number) {
    const time = Math.max(0, Math.min(seconds, duration));
    setCurrentTime(time);
    progress.moveTo(time);
    if (media.current) media.current.currentTime = time;
  }

  async function play() {
    try {
      await media.current?.play();
    } catch (error) {
      // AbortError only means pause was pressed before playback began.
      if ((error as Error).name !== "AbortError") setFailed(true);
    }
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen();
    try {
      await stage.current!.requestFullscreen();
    } catch {
      // An iPhone only lets the video itself fill the screen, with its own controls,
      // and refuses until it has loaded. Then the button can simply be pressed again.
      try {
        (media.current as IosVideo | null)?.webkitEnterFullscreen?.();
      } catch {}
    }
  }

  const activeLine = video.transcript.filter((line) => line.startSeconds <= currentTime).at(-1);

  return (
    <div>
      <div ref={stage} className="overflow-hidden rounded-[18px] border-2 border-line bg-[#1c1916]">
        <div className="relative flex aspect-video items-center justify-center bg-black">
          {/* Captions are our own transcript, drawn over the picture below. */}
          <video
            ref={media}
            poster={video.thumbnailUrl ?? undefined}
            className="h-full w-full"
            playsInline
            preload="metadata"
            aria-label={video.title}
            onClick={() => (playing ? media.current?.pause() : void play())}
            onLoadedMetadata={(event) => {
              const element = event.currentTarget;
              if (Number.isFinite(element.duration)) setDuration(element.duration);
              if (currentTime > 0) element.currentTime = currentTime;
              progress.moveTo(currentTime);
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => {
              setPlaying(false);
              progress.report();
            }}
            onTimeUpdate={(event) => {
              const { currentTime: time, seeking, paused } = event.currentTarget;
              setCurrentTime(time);
              if (seeking || paused) progress.moveTo(time);
              else progress.tick(time);
            }}
            onEnded={(event) => {
              setPlaying(false);
              progress.tick(event.currentTarget.currentTime);
              progress.report();
              router.refresh();
            }}
            onError={() => setFailed(true)}
          />

          {failed ? (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1c1916] px-8 text-center text-white"
            >
              <p className="m-0 max-w-[40ch] text-[1.15em] font-semibold">
                This video couldn’t be played. Please check your connection and try again.
              </p>
              <Button
                onClick={() => {
                  setFailed(false);
                  media.current?.load();
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}

          {captions && activeLine && !failed ? (
            <div className="pointer-events-none absolute bottom-5 left-1/2 w-max max-w-[86%] -translate-x-1/2 rounded-lg bg-black/80 px-[18px] py-2.5 text-center text-[1.15em] font-medium text-white">
              {activeLine.text}
            </div>
          ) : null}
        </div>

        <div className="px-5">
          <label className="sr-only" htmlFor="seek">
            Seek within the video
          </label>
          <input
            id="seek"
            type="range"
            min={0}
            max={Math.round(duration)}
            step={1}
            value={Math.round(currentTime)}
            onChange={(event) => seek(Number(event.target.value))}
            className="my-4"
            aria-valuetext={`${formatTimecode(currentTime)} of ${formatTimecode(duration)}`}
          />
          <div className="mb-1.5 flex justify-between text-[0.95em] text-[#d8cebd]">
            <span data-testid="current-time">{formatTimecode(currentTime)}</span>
            <span>{formatTimecode(duration)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 px-6 pb-[22px] pt-3.5">
          <Button
            variant="ghost"
            className={control}
            onClick={() => seek(currentTime - 10)}
          >
            <RewindIcon /> <span className="sr-only">Back</span> 10s
          </Button>
          <button
            type="button"
            onClick={() => (playing ? media.current?.pause() : void play())}
            aria-label={playing ? "Pause" : "Play"}
            className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#2a6fb0] text-white"
          >
            {playing ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
          </button>
          <Button
            variant="ghost"
            className={control}
            onClick={() => seek(currentTime + 10)}
          >
            <span className="sr-only">Forward</span> 10s <ForwardIcon />
          </Button>
          <Button
            variant="ghost"
            aria-pressed={captions}
            onClick={() => setCaptions((on) => !on)}
            className={captions ? "bg-[#2a6fb0] text-white hover:bg-[#1f5a92]" : control}
          >
            Subtitles: {captions ? "On" : "Off"}
          </Button>
          <Button
            variant="ghost"
            aria-pressed={muted}
            className={control}
            onClick={() => {
              if (media.current) media.current.muted = !muted;
              setMuted(!muted);
            }}
          >
            <VolumeIcon off={muted} /> {muted ? "Sound off" : "Sound on"}
          </Button>
          <label className="flex items-center gap-2 font-bold text-white">
            Speed
            <select
              value={speed}
              onChange={(event) => {
                const rate = Number(event.target.value);
                setSpeed(rate);
                if (media.current) media.current.playbackRate = rate;
              }}
              className="min-h-touch rounded-control border-2 border-[#8a7f6f] bg-[#3a342d] px-3 text-white"
            >
              {SPEEDS.map((rate) => (
                <option key={rate} value={rate}>
                  {rate === 1 ? "Normal" : `${rate}×`}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" className={control} onClick={toggleFullscreen}>
            <FullscreenIcon /> Full screen
          </Button>
        </div>
      </div>

      {resumedAt > 0 && !playing && currentTime === resumedAt ? (
        <p className="m-0 mt-4 flex flex-wrap items-center gap-3 rounded-control border-2 border-line bg-surface px-4 py-3">
          We’ve kept your place at {formatTimecode(resumedAt)}.
          <button
            type="button"
            onClick={() => seek(0)}
            className="min-h-touch font-bold text-accent-dark underline underline-offset-2"
          >
            Start from the beginning
          </button>
        </p>
      ) : null}

      <Transcript
        lines={video.transcript}
        activeId={activeLine?.id}
        onPick={(seconds) => {
          seek(seconds);
          void play();
        }}
      />
    </div>
  );
}

function Transcript({
  lines,
  activeId,
  onPick,
}: {
  lines: VideoDetail["transcript"];
  activeId?: string;
  onPick?: (seconds: number) => void;
}) {
  if (lines.length === 0) return null;
  return (
    <section className="mt-6 rounded-[18px] border-2 border-line bg-surface px-[26px] py-6">
      <h2 className="m-0 mb-1 text-[1.3em]">Transcript</h2>
      {onPick ? (
        <p className="m-0 mb-4 text-[1.02em] text-muted">
          Tap any line to jump the video to that moment.
        </p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-1 p-0">
        {lines.map((line) => (
          <li key={line.id}>
            <button
              type="button"
              disabled={!onPick}
              onClick={() => onPick?.(line.startSeconds)}
              aria-current={activeId === line.id}
              className={cn(
                "flex w-full items-start rounded-[10px] p-3.5 text-left text-[1.08em] leading-normal",
                activeId === line.id ? "bg-accent-soft" : onPick && "hover:bg-accent-soft/60",
              )}
            >
              <span className="mr-3.5 font-semibold tabular-nums text-accent-dark">
                {line.timecode}
              </span>
              {line.text}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

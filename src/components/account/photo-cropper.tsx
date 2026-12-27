"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const PREVIEW = 560;
const SAVED = 512;
const STEP = 0.03;

type View = { zoom: number; x: number; y: number; turns: number };
const START: View = { zoom: 1, x: 0, y: 0, turns: 0 };

/** How far the picture sticks out of the square, each way, as a share of its side. */
function room(picture: ImageBitmap, { zoom, turns }: View) {
  const [w, h] = turns % 2 ? [picture.height, picture.width] : [picture.width, picture.height];
  const scale = zoom / Math.min(w, h);
  return { x: (w * scale - 1) / 2, y: (h * scale - 1) / 2, scale };
}

/** Never past an edge, so the circle is always full. */
function keepInside(picture: ImageBitmap, view: View): View {
  const { x, y } = room(picture, view);
  return { ...view, x: Math.min(x, Math.max(-x, view.x)), y: Math.min(y, Math.max(-y, view.y)) };
}

function draw(canvas: HTMLCanvasElement, picture: ImageBitmap, view: View) {
  const context = canvas.getContext("2d")!;
  const side = canvas.width;
  context.setTransform(1, 0, 0, 1, 0, 0);
  // JPEG has no transparency, and would turn it black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, side, side);
  context.translate(side * (0.5 + view.x), side * (0.5 + view.y));
  context.rotate((view.turns * Math.PI) / 2);
  const scale = room(picture, view).scale * side;
  context.imageSmoothingQuality = "high";
  context.scale(scale, scale);
  context.drawImage(picture, -picture.width / 2, -picture.height / 2);
}

/**
 * Chooses the part of a photo to keep: by dragging, with the arrow keys, or
 * with the slider. Drawing it again also leaves out where the photo was taken.
 */
export function PhotoCropper({
  picture,
  saving,
  onSave,
  onBack,
}: {
  picture: ImageBitmap;
  saving: boolean;
  onSave: (photo: Blob) => void;
  onBack: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [view, setView] = useState(START);

  const change = useCallback(
    (next: (view: View) => Partial<View>) => setView((view) => keepInside(picture, { ...view, ...next(view) })),
    [picture],
  );
  useEffect(() => {
    if (canvas.current) draw(canvas.current, picture, view);
  }, [picture, view]);

  function save() {
    const output = document.createElement("canvas");
    output.width = output.height = SAVED;
    draw(output, picture, view);
    output.toBlob((blob) => blob && onSave(blob), "image/jpeg", 0.88);
  }

  return (
    <div>
      <div
        role="group"
        tabIndex={0}
        aria-label="Your photo. Drag it, or use the arrow keys, to choose the part to show."
        className="mx-auto w-[min(280px,100%)] cursor-grab touch-none rounded-full active:cursor-grabbing"
        onKeyDown={(event) => {
          const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
          if (!move) return;
          event.preventDefault();
          change((view) => ({ x: view.x + move[0] * STEP, y: view.y + move[1] * STEP }));
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          from.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          if (!from.current) return;
          const side = event.currentTarget.clientWidth;
          const [dx, dy] = [(event.clientX - from.current.x) / side, (event.clientY - from.current.y) / side];
          from.current = { x: event.clientX, y: event.clientY };
          change((view) => ({ x: view.x + dx, y: view.y + dy }));
        }}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
      >
        <canvas ref={canvas} width={PREVIEW} height={PREVIEW} className="block aspect-square w-full rounded-full border-4 border-accent" />
      </div>
      <p className="m-0 mt-3 text-center text-muted">Drag the photo to move it.</p>

      <div className="mx-auto mt-4 flex max-w-[380px] flex-wrap items-center gap-x-4 gap-y-2">
        <label htmlFor="photo-zoom" className="font-semibold">Zoom</label>
        <input
          id="photo-zoom"
          type="range"
          min={1}
          max={4}
          step={0.05}
          value={view.zoom}
          onChange={(event) => {
            const zoom = Number(event.target.value);
            // About the middle of the circle, not of the photo.
            change((view) => ({ zoom, x: (view.x * zoom) / view.zoom, y: (view.y * zoom) / view.zoom }));
          }}
          className="min-h-touch min-w-[120px] flex-1 accent-[var(--accent)]"
        />
        <Button variant="outline" size="sm" onClick={() => change((view) => ({ turns: (view.turns + 1) % 4, x: -view.y, y: view.x }))}>
          Turn
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onBack} disabled={saving}>Back</Button>
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save this picture"}</Button>
      </div>
    </div>
  );
}

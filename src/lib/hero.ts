// The picture at the top of a landing page: a moment from the game, a short
// animated GIF of real play, a slideshow of moments, or the designer's own
// picture. Pictures are taken by playing the game in the background emulator
// with a set pattern of joystick moves, so the same game gives the same pictures.
import { GIFEncoder } from 'gifenc';
import type { Frame, HeadlessGame } from './headless';

import { UPLOAD_LIMIT } from './project';

export interface Capture {
  /** Stills, one a second of play (the title screen first, if there is one). */
  moments: Frame[];
  /** Three seconds of play, every second frame, for the GIF. */
  clip: Frame[];
}

/** The joystick pattern: round in a square, so the player moves about. */
const PATH: ('right' | 'down' | 'left' | 'up')[] = ['right', 'down', 'left', 'up'];
const LEG = 40;

export async function captureGame(rom: Uint8Array, titled: boolean): Promise<Capture> {
  const { startHeadless } = await import('./headless');
  const game: HeadlessGame = await startHeadless(rom, { recordSound: false });
  const moments: Frame[] = [];
  const clip: Frame[] = [];
  if (titled) {
    moments.push(game.runFrames(40));
    game.hold('fire');
    game.runFrames(5);
    game.releaseAll();
  }
  game.runFrames(20);
  for (let frame = 0; frame < 300; frame++) {
    if (frame % LEG === 0) {
      game.releaseAll();
      game.hold(PATH[(frame / LEG) % PATH.length]);
    }
    const f = game.runFrames(1);
    const inMoment = frame % 60 === 30;
    const inClip = frame >= 60 && frame < 240 && frame % 2 === 0;
    if (inMoment) moments.push(f);
    if (inClip) clip.push(inMoment ? { width: f.width, height: f.height, pixels: f.pixels.slice() } : f);
  }
  return { moments, clip };
}

/** A still as a PNG data URL. Writes doubled pixels directly into the canvas buffer. */
export function stillPicture(frame: Frame): string {
  const canvas = document.createElement('canvas');
  canvas.width = frame.width * 2;
  canvas.height = frame.height;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(canvas.width, canvas.height);
  // 0xAABBGGRR is RGBA in memory on little-endian machines, which is all of them now.
  const out = new Uint32Array(image.data.buffer);
  const src = frame.pixels;
  for (let i = 0; i < src.length; i++) {
    const v = src[i] | 0xff000000;
    out[i * 2] = v;
    out[i * 2 + 1] = v;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Frames as an animated GIF that loops for ever. The console shows at most
 * 128 colours, so every colour fits in the GIF's 256 and nothing is lost.
 */
export function gifBytes(frames: Frame[], delayMs = 33): Uint8Array {
  if (frames.length === 0) throw new Error('Cannot make a GIF with no frames.');
  const gif = GIFEncoder();
  const colours = new Map<number, number>();
  const palette: number[][] = [];
  const nearestColor = (r: number, g: number, b: number) => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const d = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };
  const indexed = frames.map((frame) => {
    const index = new Uint8Array(frame.width * 2 * frame.height);
    for (let i = 0; i < frame.pixels.length; i++) {
      const v = frame.pixels[i] | 0xff000000;
      let n = colours.get(v);
      if (n === undefined) {
        const r = v & 0xff;
        const g = (v >>> 8) & 0xff;
        const b = (v >>> 16) & 0xff;
        if (palette.length < 256) {
          n = palette.length;
          palette.push([r, g, b]);
        } else {
          n = nearestColor(r, g, b);
        }
        colours.set(v, n);
      }
      index[i * 2] = n;
      index[i * 2 + 1] = n;
    }
    return index;
  });
  // One palette for the whole clip, padded to a power of two (max 256) as GIF needs.
  let size = 2;
  while (size < palette.length && size < 256) size *= 2;
  while (palette.length < size) palette.push([0, 0, 0]);
  indexed.forEach((index, i) => {
    gif.writeFrame(index, frames[i].width * 2, frames[i].height, { palette: i === 0 ? palette : undefined, delay: delayMs, repeat: 0 });
  });
  gif.finish();
  return gif.bytes();
}

export function gifDataUrl(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/gif;base64,${btoa(text)}`;
}

export function gifPicture(frames: Frame[]): string {
  return gifDataUrl(gifBytes(frames));
}

// ---- Off-main-thread worker helpers for the browser ----
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (err: Error) => void }>();

function failAll(reason: string) {
  for (const job of pending.values()) job.reject(new Error(reason));
  pending.clear();
}

function getHeroWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./hero.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (event: MessageEvent<{ id: number; ok: boolean; capture?: Capture; bytes?: Uint8Array; error?: string }>) => {
    if (worker !== w) return;
    const job = pending.get(event.data.id);
    if (!job) return;
    pending.delete(event.data.id);
    if (event.data.ok) job.resolve(event.data.capture ?? event.data.bytes);
    else job.reject(new Error(event.data.error ?? 'Picture capture failed.'));
  };
  w.onerror = () => {
    if (worker !== w) return;
    worker = null;
    w.terminate();
    failAll('The picture worker stopped unexpectedly.');
  };
  w.onmessageerror = () => {
    if (worker !== w) return;
    worker = null;
    w.terminate();
    failAll('The picture worker sent an unreadable reply.');
  };
  return w;
}

export function terminateHeroWorker() {
  if (!worker) return;
  worker.terminate();
  worker = null;
  failAll('Picture capture cancelled.');
}

/** Plays the game in a Web Worker and returns its captured frames without blocking the UI. */
export async function captureGameInWorker(rom: Uint8Array, titled: boolean): Promise<Capture> {
  if (typeof Worker === 'undefined') return captureGame(rom, titled);
  const w = getHeroWorker();
  const id = nextId++;
  const copy = rom.slice();
  return new Promise<Capture>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ id, action: 'capture', rom: copy, titled }, [copy.buffer]);
  });
}

/** Encodes a captured clip as an animated GIF data URL in a Web Worker. */
export async function gifPictureInWorker(frames: Frame[], delayMs = 33): Promise<string> {
  if (typeof Worker === 'undefined') return gifPicture(frames);
  const w = getHeroWorker();
  const id = nextId++;
  // Send a copy of pixel buffers so callers may still keep or reuse the frames if needed.
  const cloned = frames.map((f) => ({ width: f.width, height: f.height, pixels: f.pixels.slice() }));
  const transfer = cloned.map((f) => f.pixels.buffer);
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ id, action: 'gif', frames: cloned, delayMs }, transfer);
  });
  return gifDataUrl(bytes);
}

/** An uploaded picture, made no wider or taller than 1280 dots and saved as a data URL. */
export async function readUpload(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL('image/png');
    if (png.length <= UPLOAD_LIMIT) return png;
    for (const quality of [0.9, 0.8, 0.65]) {
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.length <= UPLOAD_LIMIT) return jpeg;
    }
    throw new Error('That picture is too big even when shrunk. Try a smaller one.');
  } finally {
    bitmap.close();
  }
}

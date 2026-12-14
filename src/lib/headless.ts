// Runs a ROM in the 6502.ts emulator without a window and returns screen
// frames, so tests (and later an AI assistant) can check what a game draws.
import type RGBASurfaceInterface from '6502.ts/lib/video/surface/RGBASurfaceInterface';
import { createConsole, videoChip } from './learn/machine';

export interface Frame {
  width: number;
  height: number;
  /** One 0xAABBGGRR value per pixel, row by row. */
  pixels: Uint32Array;
}

export type Direction = 'left' | 'right' | 'up' | 'down';
export type Button = Direction | 'fire';

/** An NTSC frame is exactly 262 scanlines; more means the game logic ran out of time. */
export const NTSC_SCANLINES = 262;
/** The emulator's clock unit: 228 colour clocks per scanline. */
const CLOCKS_PER_SCANLINE = 228;

export interface HeadlessGame {
  /** Run until `count` more frames have been drawn; returns the last one. */
  runFrames(count: number): Frame;
  /** Hold (or release) a joystick direction or the fire button on joystick 0. */
  hold(button: Button, pressed?: boolean): void;
  releaseAll(): void;
  /** Longest frame seen so far, in scanlines (262 when the game keeps time). */
  longestFrame(): number;
  /** Shortest frame seen so far, in scanlines. */
  shortestFrame(): number;
  /** Forgets the frame lengths seen so far, to measure from here on. */
  forgetFrames(): void;
  /** Everything the program has sent to the sound chip so far, in order. */
  sound: SoundWrite[];
}

/** One setting sent to the sound chip. */
export interface SoundWrite {
  /** The frame it happened on, counted from switch-on. */
  frame: number;
  /** AUDC0, AUDC1, AUDF0, AUDF1, AUDV0 or AUDV1. */
  register: string;
  value: number;
}
const SOUND_REGISTERS: Record<number, string> = { 0x15: 'AUDC0', 0x16: 'AUDC1', 0x17: 'AUDF0', 0x18: 'AUDF1', 0x19: 'AUDV0', 0x1a: 'AUDV1' };

export interface HeadlessOptions {
  /** Record writes to TIA sound registers in `game.sound`. Defaults to true. */
  recordSound?: boolean;
  /** The emulator's name for the kind of cartridge. Left out, it works the kind out from the file. */
  cartridgeType?: string;
}

export async function startHeadless(rom: Uint8Array, options: HeadlessOptions = {}): Promise<HeadlessGame> {
  const { recordSound = true } = options;
  const board = await createConsole(rom, options.cartridgeType);
  const video = board.getVideoOutput();
  const width = video.getWidth();
  const height = video.getHeight();

  let frames = 0;
  let lastBuffer: Uint32Array | null = null;
  video.setSurfaceFactory((): RGBASurfaceInterface => {
    const pixels = new Uint32Array(width * height);
    const surface = {
      getWidth: () => width,
      getHeight: () => height,
      getBuffer: () => pixels,
      getByteOrder: () => 0 as RGBASurfaceInterface.ByteOrder,
      fill(value: number) {
        pixels.fill(value);
        return surface;
      },
    };
    return surface;
  });
  // Scanlines are counted by stepping the emulator one scanline at a time.
  let lineNow = 0;
  let lineAtLastFrame = 0;
  let longest = 0;
  let shortest = Infinity;
  video.newFrame.addHandler((surface) => {
    frames++;
    // Skip the first few frames while the console starts up.
    if (frames > 3) {
      const lines = lineNow - lineAtLastFrame;
      if (lines > longest) longest = lines;
      if (lines < shortest) shortest = lines;
    }
    lineAtLastFrame = lineNow;
    lastBuffer = surface.getBuffer() as Uint32Array;
  });
  // Listen in on what the program sends to the sound chip when requested.
  const sound: SoundWrite[] = [];
  if (recordSound) {
    const chip = videoChip(board);
    const write = chip.write.bind(chip);
    chip.write = (address: number, value: number) => {
      const register = SOUND_REGISTERS[address & 0x3f];
      if (register) sound.push({ frame: frames, register, value: value & (register.startsWith('AUDF') ? 0x1f : 0x0f) });
      write(address, value);
    };
  }
  board.boot();

  const joystick = board.getJoystick0();
  const switches = {
    left: joystick.getLeft(),
    right: joystick.getRight(),
    up: joystick.getUp(),
    down: joystick.getDown(),
    fire: joystick.getFire(),
  };

  return {
    runFrames(count) {
      const target = frames + count;
      // Give up if a frame takes more than four times as long as it should.
      const limit = lineNow + (count + 2) * NTSC_SCANLINES * 4;
      while (frames < target && lineNow < limit) {
        board.tick(CLOCKS_PER_SCANLINE);
        lineNow++;
      }
      if (!lastBuffer || frames < target) throw new Error('The game stopped producing frames.');
      // Clone only the frame returned to the caller, not skipped intermediate frames.
      return { width, height, pixels: new Uint32Array(lastBuffer) };
    },
    hold(button, pressed = true) {
      switches[button].toggle(pressed);
    },
    releaseAll() {
      for (const s of Object.values(switches)) s.toggle(false);
    },
    longestFrame: () => longest,
    shortestFrame: () => shortest,
    forgetFrames() {
      longest = 0;
      shortest = Infinity;
    },
    sound,
  };
}

/** Bounding box of all pixels of one colour, or null if none are on screen. */
export function findColor(frame: Frame, pixel: number) {
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      if (frame.pixels[y * frame.width + x] === pixel) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return count === 0 ? null : { minX, minY, maxX, maxY, count };
}

/** ASCII picture of one colour in a frame, for readable test failures. */
export function picture(frame: Frame, pixel: number, region?: { x: number; y: number; w: number; h: number }) {
  const r = region ?? { x: 0, y: 0, w: frame.width, h: frame.height };
  const out: string[] = [];
  for (let y = r.y; y < r.y + r.h; y++) {
    let line = '';
    for (let x = r.x; x < r.x + r.w; x++) line += frame.pixels[y * frame.width + x] === pixel ? '#' : '.';
    out.push(line);
  }
  return out.join('\n');
}

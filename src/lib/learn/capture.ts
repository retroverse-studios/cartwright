// Watches a game run and collects what it draws: its sprites and its
// background, in a form Cartwright's editors can take.
//
// A 2600 program has no picture stored anywhere. It sends a few values to the
// video chip for every TV line: 8 pixels for each player sprite, 20 blocks of
// playfield, and colours. This plays the game for a few seconds and writes
// those values down, line by line. It sees only what was on screen while it
// watched, and it brings back pictures, not behaviour.
import { PLAYFIELD_HEIGHT, PLAYFIELD_WIDTH, SPRITE_MAX_HEIGHT, SPRITE_WIDTH } from '../project';
import { createConsole, videoChip } from './machine';

export interface CapturedSprite {
  /** Up to 16 rows of 8 pixels, ready for the sprite editor. */
  rows: boolean[][];
  /** 2600 colour value. */
  color: number;
  /** Which of the machine's two sprite channels drew it. */
  channel: 0 | 1;
  /** How many of the watched frames it appeared in. */
  seen: number;
  /** What was lost fitting it into Cartwright, if anything. */
  note?: string;
}

export interface CapturedScreen {
  /** The background exactly as drawn: 40 blocks across, one entry per TV line. */
  lines: { blocks: boolean[]; color: number; background: number }[];
  /** The same picture fitted to Cartwright's 32 by 11 blocks. */
  playfield: boolean[][];
  wallColor: number;
  backgroundColor: number;
  /** What was lost in the fitting, if anything. */
  note?: string;
}

export interface Look {
  sprites: CapturedSprite[];
  screen: CapturedScreen | null;
  framesWatched: number;
}

// Video chip registers (write addresses).
const VSYNC = 0x00, VBLANK = 0x01, COLUP0 = 0x06, COLUP1 = 0x07, COLUPF = 0x08, COLUBK = 0x09;
const CTRLPF = 0x0a, REFP0 = 0x0b, REFP1 = 0x0c, PF0 = 0x0d, PF1 = 0x0e, PF2 = 0x0f, GRP0 = 0x1b, GRP1 = 0x1c;

const LINES_PER_FRAME = 262;
const CLOCKS_PER_LINE = 228;

interface RawLineRecord {
  left0: number;
  left1: number;
  left2: number;
  right0: number;
  right1: number;
  right2: number;
  mirrored: boolean;
  pfColor: number;
  bgColor: number;
  grp0: number;
  grp1: number;
  color0: number;
  color1: number;
}

interface LineRecord {
  blocks: boolean[];
  pfColor: number;
  bgColor: number;
}

const POPCOUNT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let n = 0;
  for (let v = i; v; v &= v - 1) n++;
  POPCOUNT[i] = n;
}

const reverse8 = (b: number) => {
  let r = 0;
  for (let i = 0; i < 8; i++) if (b & (1 << i)) r |= 0x80 >> i;
  return r;
};

/** The 20 playfield blocks of half a line, left to right, from the three registers. */
function halfLine(pf0: number, pf1: number, pf2: number): boolean[] {
  const blocks: boolean[] = [];
  for (let bit = 4; bit <= 7; bit++) blocks.push((pf0 & (1 << bit)) !== 0); // PF0: high 4 bits, low bit first
  for (let bit = 7; bit >= 0; bit--) blocks.push((pf1 & (1 << bit)) !== 0); // PF1: high bit first
  for (let bit = 0; bit <= 7; bit++) blocks.push((pf2 & (1 << bit)) !== 0); // PF2: low bit first
  return blocks;
}

function decodeScreenFrame(raw: RawLineRecord[]): LineRecord[] {
  return raw.map((line) => {
    const right = halfLine(line.right0, line.right1, line.right2);
    if (line.mirrored) right.reverse();
    return {
      blocks: [...halfLine(line.left0, line.left1, line.left2), ...right],
      pfColor: line.pfColor,
      bgColor: line.bgColor,
    };
  });
}

const mostCommonColor = (counts: Uint32Array, fallback: number) => {
  let best = fallback;
  let bestCount = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > bestCount) {
      bestCount = counts[i];
      best = i << 1;
    }
  }
  return best;
};

const mostCommon = (values: number[], fallback: number) => {
  const counts = new Map<number, number>();
  let best = fallback;
  let bestCount = 0;
  for (const v of values) {
    const n = (counts.get(v) ?? 0) + 1;
    counts.set(v, n);
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  }
  return best;
};

/** Fits a captured shape (one byte per TV line) into a Cartwright sprite. */
function toSprite(bytes: number[]): { rows: boolean[][]; note?: string } {
  let lines = bytes;
  let note: string | undefined;
  // Many games draw each sprite row on two TV lines; Cartwright does too.
  const doubled = lines.length % 2 === 0 && lines.every((b, i) => (i % 2 === 0 ? b === lines[i + 1] : true));
  if (doubled) {
    lines = lines.filter((_, i) => i % 2 === 0);
  } else if (lines.length > 1) {
    note = 'drawn with finer rows than Cartwright uses, so it will look taller here';
  }
  if (lines.length > SPRITE_MAX_HEIGHT * 2) {
    lines = lines.slice(0, SPRITE_MAX_HEIGHT);
    note = `only the top ${SPRITE_MAX_HEIGHT} rows fit`;
  } else if (lines.length > SPRITE_MAX_HEIGHT) {
    lines = lines.filter((_, i) => i % 2 === 0);
    note = 'every second row was dropped to fit';
  }
  const rows = Array.from({ length: SPRITE_MAX_HEIGHT }, (_, r) =>
    Array.from({ length: SPRITE_WIDTH }, (_, c) => r < lines.length && (lines[r] & (0x80 >> c)) !== 0),
  );
  return { rows, note };
}

/** Fits the captured background into Cartwright's 32 by 11 blocks. */
function toScreen(frame: LineRecord[]): CapturedScreen | null {
  const used = frame.map((line) => line.blocks.some(Boolean));
  if (!used.some(Boolean)) return null;

  // Find the main picture: drop small strips at the top or bottom (status
  // bars, life counters) that are separated from it by blank lines.
  type Region = { top: number; bottom: number };
  const regions: Region[] = [];
  let blank = 3;
  for (let y = 0; y < frame.length; y++) {
    if (used[y]) {
      if (blank >= 3 || regions.length === 0) regions.push({ top: y, bottom: y });
      else regions[regions.length - 1].bottom = y;
      blank = 0;
    } else {
      blank++;
    }
  }
  const height = (r: Region) => r.bottom - r.top + 1;
  while (regions.length > 1 && height(regions[regions.length - 1]) < 16) regions.pop();
  while (regions.length > 1 && height(regions[0]) < 16) regions.shift();
  const top = regions[0].top;
  const bottom = regions[regions.length - 1].bottom;
  const picture = frame.slice(top, bottom + 1);

  // Cartwright's playfield is the middle 32 of the machine's 40 blocks.
  const edgeUsed = picture.some((line) => line.blocks.some((on, i) => on && (i < 4 || i >= 36)));
  const colRange = (c: number): [number, number] => {
    if (!edgeUsed) return [c + 4, c + 5];
    const from = Math.floor((c * 40) / PLAYFIELD_WIDTH);
    const to = Math.max(from + 1, Math.floor(((c + 1) * 40) / PLAYFIELD_WIDTH));
    return [from, to];
  };
  const cellOn = (blocks: boolean[], c: number) => {
    const [from, to] = colRange(c);
    for (let i = from; i < to && i < blocks.length; i++) if (blocks[i]) return true;
    return false;
  };

  const playfield = Array.from({ length: PLAYFIELD_HEIGHT }, (_, row) => {
    const from = Math.floor((row * picture.length) / PLAYFIELD_HEIGHT);
    const to = Math.max(from + 1, Math.floor(((row + 1) * picture.length) / PLAYFIELD_HEIGHT));
    return Array.from({ length: PLAYFIELD_WIDTH }, (_, c) => {
      let on = 0;
      for (let y = from; y < to && y < picture.length; y++) if (cellOn(picture[y].blocks, c)) on++;
      return on * 2 >= Math.min(to, picture.length) - from;
    });
  });

  const notes: string[] = [];
  if (edgeUsed) notes.push('the picture is wider than Cartwright draws, so it was squeezed');
  // How much of the original does the 11-row version get wrong?
  let wrong = 0;
  picture.forEach((line, y) => {
    const row = Math.min(PLAYFIELD_HEIGHT - 1, Math.floor((y * PLAYFIELD_HEIGHT) / picture.length));
    for (let c = 0; c < PLAYFIELD_WIDTH; c++) if (cellOn(line.blocks, c) !== playfield[row][c]) wrong++;
  });
  const detailed = wrong > picture.length * PLAYFIELD_WIDTH * 0.03;
  if (detailed) notes.push('it has finer detail than 11 rows can show');
  const colors = new Set(picture.filter((line) => line.blocks.some(Boolean)).map((line) => line.pfColor));
  if (colors.size > 1) notes.push('it uses several colours; Cartwright uses one');

  return {
    lines: frame.map((line) => ({ blocks: line.blocks, color: line.pfColor, background: line.bgColor })),
    playfield,
    wallColor: mostCommon(picture.filter((line) => line.blocks.some(Boolean)).map((line) => line.pfColor), 0x0e),
    backgroundColor: mostCommon(picture.map((line) => line.bgColor), 0x00),
    note: notes.length ? notes.join('; ') : undefined,
  };
}

export async function captureLook(rom: Uint8Array, options: { frames?: number; cartridgeType?: string } = {}): Promise<Look> {
  const frames = options.frames ?? 600;
  const machine = await createConsole(rom, options.cartridgeType);
  const chip = videoChip(machine);

  // Remember the last value the program sent to each video register.
  const latest = new Uint8Array(64);
  const write = chip.write.bind(chip);
  chip.write = (address: number, value: number) => {
    latest[address & 0x3f] = value;
    write(address, value);
  };

  machine.boot();
  const stick = machine.getJoystick0();
  const buttons = [stick.getLeft(), stick.getRight(), stick.getUp(), stick.getDown()];
  const reset = machine.getControlPanel().getResetButton();

  const shapes = new Map<string, { bytes: number[]; colorCounts: Uint32Array; channel: 0 | 1; seen: number }>();
  const screens: RawLineRecord[][] = [];
  let frame: RawLineRecord[] = [];
  let frameCount = 0;
  let linesThisFrame = 0;
  let inVsync = false;

  const endFrame = () => {
    frameCount++;
    linesThisFrame = 0;

    // Sprites: each unbroken run of non-empty lines on a channel is one shape.
    const seenThisFrame = new Set<string>();
    for (const channel of [0, 1] as const) {
      const runBytes: number[] = [];
      const runColors: number[] = [];
      const finish = () => {
        if (runBytes.length >= 2 && runBytes.length <= 64) {
          let pixels = 0;
          for (let i = 0; i < runBytes.length; i++) pixels += POPCOUNT[runBytes[i]];
          if (pixels >= 4) {
            const key = `${channel}:${runBytes.join(',')}`;
            let shape = shapes.get(key);
            if (!shape) shapes.set(key, (shape = { bytes: runBytes.slice(), colorCounts: new Uint32Array(128), channel, seen: 0 }));
            for (let i = 0; i < runColors.length; i++) shape.colorCounts[(runColors[i] & 0xfe) >>> 1]++;
            if (!seenThisFrame.has(key)) shape.seen++;
            seenThisFrame.add(key);
          }
        }
        runBytes.length = 0;
        runColors.length = 0;
      };
      for (let i = 0; i < frame.length; i++) {
        const line = frame[i];
        const grp = channel === 0 ? line.grp0 : line.grp1;
        if (grp !== 0) {
          runBytes.push(grp);
          runColors.push(channel === 0 ? line.color0 : line.color1);
        } else if (runBytes.length > 0) {
          finish();
        }
      }
      if (runBytes.length > 0) finish();
    }

    // Background: keep a snapshot now and then, once the game has got going.
    if (frameCount > 90 && frameCount % 30 === 0 && frame.length > 0) screens.push(frame);
    frame = [];

    // Wake the game up and move about, so more of it shows.
    if (frameCount === 60) reset.toggle(true);
    if (frameCount === 66) reset.toggle(false);
    if (frameCount > 90 && frameCount % 45 === 0) {
      for (const b of buttons) b.toggle(false);
      const pick = (frameCount / 45) % 5;
      if (pick < 4) buttons[pick].toggle(true);
      stick.getFire().toggle(Math.floor(frameCount / 45) % 2 === 0);
    }
  };

  // Each register is read while the beam is in the middle of the part of the
  // line it controls, so playfields that change half way across come out
  // right. The beam position is re-read every time, because a program can
  // reset the chip's line counter (most do, once, while starting up).
  if (typeof chip._hctr !== 'number') {
    throw new Error('Emulator horizontal counter (_hctr) is unavailable.');
  }
  const runTo = (position: number) => {
    const clocks = (position - chip._hctr + CLOCKS_PER_LINE) % CLOCKS_PER_LINE;
    if (clocks > 0) machine.tick(clocks);
  };
  const totalLines = frames * LINES_PER_FRAME;
  for (let n = 0; n < totalLines && frameCount < frames; n++) {
    runTo(76);
    const left0 = latest[PF0];
    runTo(100);
    const left1 = latest[PF1];
    runTo(132);
    const left2 = latest[PF2];
    runTo(148); // the middle of the line
    const mirrored = (latest[CTRLPF] & 0x01) !== 0;
    const visible = (latest[VBLANK] & 0x02) === 0;
    const vsync = (latest[VSYNC] & 0x02) !== 0;
    const grp0 = latest[REFP0] & 0x08 ? reverse8(latest[GRP0]) : latest[GRP0];
    const grp1 = latest[REFP1] & 0x08 ? reverse8(latest[GRP1]) : latest[GRP1];
    const color0 = latest[COLUP0] & 0xfe;
    const color1 = latest[COLUP1] & 0xfe;
    const pfColor = latest[COLUPF] & 0xfe;
    const bgColor = latest[COLUBK] & 0xfe;
    runTo(156);
    const right0 = latest[PF0];
    runTo(180);
    const right1 = latest[PF1];
    runTo(212);
    const right2 = latest[PF2];
    // On to the start of the next line (always at least one clock, so a
    // program that keeps resetting the counter cannot stall this loop).
    machine.tick(1);
    runTo(0);

    if (visible && !vsync) {
      frame.push({ left0, left1, left2, right0, right1, right2, mirrored, pfColor, bgColor, grp0, grp1, color0, color1 });
    }

    // A new picture starts when the sync signal ends. A program that never
    // sends one still gets its lines grouped into frames.
    linesThisFrame++;
    if ((inVsync && !vsync) || linesThisFrame >= LINES_PER_FRAME * 2) endFrame();
    inVsync = vsync;
  }

  // ---- Sprites, most often seen first ----
  const sprites: CapturedSprite[] = [];
  const unique = new Set<string>();
  for (const shape of [...shapes.values()].sort((a, b) => b.seen - a.seen)) {
    const { rows, note } = toSprite(shape.bytes);
    const key = rows.map((row) => row.map((on) => (on ? '1' : '0')).join('')).join('/');
    if (unique.has(key)) continue;
    unique.add(key);
    sprites.push({ rows, color: mostCommonColor(shape.colorCounts, 0x0e), channel: shape.channel, seen: shape.seen, note });
    if (sprites.length >= 24) break;
  }

  // ---- Background: the middle snapshot, a moment that is neither start-up nor end ----
  const screen = screens.length ? toScreen(decodeScreenFrame(screens[Math.floor(screens.length / 2)])) : null;

  return { sprites, screen, framesWatched: frameCount };
}

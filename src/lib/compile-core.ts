// Builds cartridges and checks that they keep time. Used directly by tests in
// Node and from a web worker in the browser. The real work is in toolchain.ts.
import { startHeadless, NTSC_SCANLINES } from './headless';
import { setCartridge } from './cartridge';
import { build, type BuildFailure, type BuildResult, type BuildSuccess, type Language, type TooBig } from './toolchain';

export { build, languageOf, type BankSpace, type Language, type Problem, type TooBig } from './toolchain';
export type CompileSuccess = BuildSuccess & {
  timing?: FrameTiming;
  /** Set when the program was too big for 4K and was built as an 8K cartridge instead. */
  outgrew?: TooBig;
};
export type CompileFailure = BuildFailure;
export type CompileResult = CompileSuccess | CompileFailure;

/** Builds a batari Basic program. */
export function compile(source: string): BuildResult {
  return build(source, 'bas');
}

/** How long the program's TV frames are. A steady 262 lines is the pass mark. */
export interface FrameTiming {
  /** Shortest and longest frame seen, in TV lines. 0 when the program never drew a frame. */
  shortest: number;
  longest: number;
  /** True when every frame measured was exactly 262 lines. */
  steady: boolean;
  /** Set when the program stopped or crashed while being measured. */
  stopped?: string;
}

/** How long `measureFrames` plays for when it is pressing the buttons: about three seconds. */
const PLAYED_FRAMES = 180;
const DIRECTIONS = ['right', 'down', 'left', 'up'] as const;

/**
 * Runs a cartridge without a window and measures its frames: for about a
 * second with the joystick left alone, or with `play` for about three seconds
 * while pressing fire and steering in a square. Playing is what makes a
 * game's rules run, and rules that all fire in one frame are what make a
 * frame long.
 */
export async function measureFrames(rom: Uint8Array, frames = 60, play = false): Promise<FrameTiming> {
  try {
    const game = await startHeadless(rom, { recordSound: false });
    // The first frames are the console and the program starting up.
    game.runFrames(20);
    game.forgetFrames();
    if (play) {
      for (let frame = 0; frame < PLAYED_FRAMES; frame += 10) {
        game.releaseAll();
        game.hold(DIRECTIONS[Math.floor(frame / 40) % DIRECTIONS.length]);
        // Fire is pressed afresh every 20 frames, for rules that wait for a press.
        if (frame % 20 === 0) game.hold('fire');
        game.runFrames(10);
      }
    } else {
      game.runFrames(frames);
    }
    const shortest = game.shortestFrame();
    const longest = game.longestFrame();
    return { shortest, longest, steady: shortest === NTSC_SCANLINES && longest === NTSC_SCANLINES };
  } catch (e) {
    return { shortest: 0, longest: 0, steady: false, stopped: String((e as Error)?.message ?? e).split('\n')[0] };
  }
}

/**
 * Builds a batari Basic program as a 4K cartridge if it fits, and as an 8K one
 * if it does not. For the Sprites, Screen and Rules game, where Cartwright
 * writes the program and so chooses the cartridge.
 */
export function buildToFit(source: string): CompileResult {
  const first = build(source, 'bas');
  if (first.ok || !first.tooBig || first.tooBig.cartridge > 4096) return first;
  const second: CompileResult = build(setCartridge(source, '8k'), 'bas');
  if (second.ok) second.outgrew = first.tooBig;
  return second;
}

export interface BuildOptions {
  /** Run the result for about a second and report how long its TV frames are. */
  measure?: boolean;
  /** Move to an 8K cartridge when a batari Basic program is too big for 4K. */
  grow?: boolean;
}

/** Builds, and measures the frames if asked to. */
export async function buildAndMeasure(source: string, language: Language, options: BuildOptions = {}): Promise<CompileResult> {
  const result: CompileResult = options.grow && language === 'bas' ? buildToFit(source) : build(source, language);
  if (result.ok && options.measure) result.timing = await measureFrames(result.rom);
  return result;
}

// Builds cartridges and checks that they keep time. Used directly by tests in
// Node and from a web worker in the browser. The real work is in toolchain.ts.
import { startHeadless, NTSC_SCANLINES } from './headless';
import { setCartridge } from './cartridge';
import { kindInfo, type CartridgeKind } from './cartridge';
import { build, type BuildFailure, type BuildResult, type BuildSuccess, type ExtraFiles, type Language, type TooBig } from './toolchain';

export { build, languageOf, type BankSpace, type ExtraFiles, type Language, type Problem, type TooBig } from './toolchain';
export type CompileSuccess = BuildSuccess & {
  timing?: FrameTiming;
  /** Set when the program was too big for the smallest cartridge and was built as a bigger one. */
  outgrew?: TooBig;
  /** Which of the programs offered to buildToFit was built, counting from 0. */
  choice?: number;
};
export type CompileFailure = BuildFailure & {
  /** Which of the programs offered to buildToFit this failure is about. */
  choice?: number;
};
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
export async function measureFrames(rom: Uint8Array, frames = 60, play = false, cartridge: CartridgeKind = 'auto'): Promise<FrameTiming> {
  try {
    const game = await startHeadless(rom, { recordSound: false, cartridgeType: kindInfo(cartridge).emulator });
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
 * Builds the first of several programs that fits its cartridge. For the
 * Sprites, Screen and Rules game, where Cartwright writes the program and so
 * chooses the cartridge: the same game is written for each size it could be,
 * smallest first (see codegen/layout.ts).
 *
 * Given one program, it tries that as written and then as an 8K cartridge.
 * A mistake that is not about size stops the search, because a bigger
 * cartridge would not mend it.
 */
export function buildToFit(source: string, larger?: string[]): CompileResult {
  const programs = [source, ...(larger ?? [setCartridge(source, '8k')])];
  let outgrew: TooBig | undefined;
  let last: CompileResult | undefined;
  for (let i = 0; i < programs.length; i++) {
    const result: CompileResult = build(programs[i], 'bas');
    if (result.ok) {
      result.choice = i;
      if (outgrew) result.outgrew = outgrew;
      return result;
    }
    if (!result.tooBig) return result;
    // Only a program that was too big for 4K had anything to grow out of.
    if (i === 0 && !larger && result.tooBig.cartridge > 4096) return result;
    outgrew ??= result.tooBig;
    result.choice = i;
    last = result;
  }
  return last!;
}

export interface BuildOptions {
  /** Run the result for about a second and report how long its TV frames are. */
  measure?: boolean;
  /** Move to an 8K cartridge when a batari Basic program is too big for 4K. */
  grow?: boolean;
  /**
   * The same game written for bigger cartridges, smallest first, to try in
   * turn when the program given does not fit. Used with `grow`.
   */
  larger?: string[];
  /** The other files of an assembly program, by name, for its "include" lines. */
  files?: ExtraFiles;
}

/** Builds, and measures the frames if asked to. */
export async function buildAndMeasure(source: string, language: Language, options: BuildOptions = {}): Promise<CompileResult> {
  const result: CompileResult = options.grow && language === 'bas' ? buildToFit(source, options.larger) : build(source, language, options.files);
  if (result.ok && options.measure) result.timing = await measureFrames(result.rom, 60, false, result.cartridge);
  return result;
}

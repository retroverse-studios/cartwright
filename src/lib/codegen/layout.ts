// Where the parts of a game go on its cartridge.
//
// A 2600 sees 4K of cartridge at a time, so a bigger cartridge is cut into 4K
// banks. A game only gains room when its parts are put in different banks.
// The title screen, the tune, the extra screens and the rules can each move
// out of bank 1, because the main loop reaches each of them through one or
// two calls. What stays in bank 1 is the main loop: the colours, the joystick,
// the second sprite's movement and the wall check.
//
// A list of numbers has to sit in the bank of the lines that read it, so each
// part takes its own lists with it.
import type { CartridgeSize } from '../cartridge';
import type { CodegenPlan } from './plan';

/** A part of a game that can live in a bank of its own. */
export type Part = 'title' | 'tune' | 'screens' | 'rules';

export const PARTS: readonly Part[] = ['title', 'tune', 'screens', 'rules'];

export interface Layout {
  size: Exclude<CartridgeSize, '2k'>;
  /** The bank each part is in. A part not named is in bank 1 with the main loop. */
  banks: Partial<Record<Part, number>>;
}

/** The parts this game has. */
export function partsOf(plan: Pick<CodegenPlan, 'title' | 'music' | 'manyScreens' | 'rules'>): Part[] {
  const has: Record<Part, boolean> = {
    title: plan.title !== null,
    tune: plan.music !== null,
    screens: plan.manyScreens,
    rules: plan.rules.length > 0,
  };
  return PARTS.filter((part) => has[part]);
}

/** Gives each group of parts the next bank, starting at bank 2. */
function spread(groups: Part[][], has: Part[]): Layout['banks'] {
  const banks: Layout['banks'] = {};
  let bank = 2;
  for (const group of groups) {
    const here = group.filter((part) => has.includes(part));
    if (here.length === 0) continue;
    for (const part of here) banks[part] = bank;
    bank++;
  }
  return banks;
}

/**
 * The cartridges a game can be built as, smallest first. Cartwright builds the
 * first one the game fits.
 *
 * - 4K: everything together. Not for the fine background, which needs the
 *   memory chip that only bigger cartridges carry.
 * - 8K: everything in bank 1. batari Basic's drawing code moves to bank 2.
 * - 8K: the title screen, tune and extra screens share bank 2 with that code,
 *   which leaves about 2,700 bytes there.
 * - 16K: the title screen in bank 2, the tune and the rules in bank 3, and
 *   the extra screens in bank 4 beside the drawing code.
 * - 32K: a bank each.
 *
 * A call into another bank and back takes about a TV line and a half of the
 * time between two frames. The tune and the rules both run every frame, so
 * they share a bank where they can: the rules play the tune themselves, and
 * the main loop makes one call a frame, not two.
 */
export function layoutsFor(plan: Pick<CodegenPlan, 'fine' | 'title' | 'music' | 'manyScreens' | 'rules'>): Layout[] {
  const has = partsOf(plan);
  const layouts: Layout[] = [];
  if (!plan.fine) layouts.push({ size: '4k', banks: {} });
  layouts.push({ size: '8k', banks: {} });
  const add = (size: Layout['size'], groups: Part[][]) => {
    const banks = spread(groups, has);
    const key = JSON.stringify(banks);
    // The same parts in the same banks on a bigger cartridge gains nothing.
    if (Object.keys(banks).length === 0 || layouts.some((l) => JSON.stringify(l.banks) === key)) return;
    layouts.push({ size, banks });
  };
  add('8k', [['title', 'tune', 'screens']]);
  add('16k', [['title'], ['tune', 'rules'], ['screens']]);
  add('32k', [['title'], ['tune'], ['screens'], ['rules']]);
  return layouts;
}

/** The parts in a bank. Bank 1 also holds the main loop. */
export function partsIn(layout: Layout, bank: number, has: Part[]): Part[] {
  return has.filter((part) => (layout.banks[part] ?? 1) === bank);
}

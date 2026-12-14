// Everything the Learn tab shows about a cartridge file: what kind it is, the
// program as readable assembly, a plain-words summary, and what it draws.
import { captureLook, type Look } from './capture';
import { canDisassemble, disassemble, type Disassembly } from './disasm';
import type { ListingLine } from './listing';
import { describeCartridgeType, detectCartridge } from './machine';

export interface Analysis {
  name: string;
  size: number;
  /** For example "plain 4k". */
  cartridge: string;
  /** The emulator's name for the kind of cartridge it was read and run as. */
  cartridgeType: string;
  /** True when the person said what kind it is, and false when Cartwright worked it out. */
  chosen: boolean;
  listing: ListingLine[];
  /** Plain sentences about what the program does, worked out without AI. */
  facts: string[];
  look: Look | null;
  /** Why something is missing, in plain words. */
  problems: string[];
}

const any = (set: Set<string>, ...names: string[]) => names.some((n) => set.has(n));
const list = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** What can be said for certain from which hardware registers the program touches. */
export function describe(d: Disassembly, size: number): string[] {
  const facts: string[] = [];
  const { writes, reads } = d;

  const draws: string[] = [];
  if (any(writes, 'GRP0') && any(writes, 'GRP1')) draws.push('both player sprites');
  else if (any(writes, 'GRP0', 'GRP1')) draws.push('one player sprite');
  if (any(writes, 'ENAM0', 'ENAM1')) draws.push(writes.has('ENAM0') && writes.has('ENAM1') ? 'both missiles' : 'a missile');
  if (any(writes, 'ENABL')) draws.push('the ball');
  if (any(writes, 'PF0', 'PF1', 'PF2')) draws.push('the playfield (background blocks)');
  if (draws.length) facts.push(`It draws with ${list(draws)}.`);

  const controls: string[] = [];
  if (reads.has('SWCHA')) controls.push('the joystick');
  if (any(reads, 'INPT4', 'INPT5')) controls.push('the fire button');
  if (any(reads, 'INPT0', 'INPT1', 'INPT2', 'INPT3')) controls.push('paddle controllers');
  if (reads.has('SWCHB')) controls.push('the console switches (reset, select, difficulty)');
  if (controls.length) facts.push(`It reads ${list(controls)}.`);

  const channels = ['AUDV0', 'AUDV1'].filter((r) => writes.has(r)).length;
  if (channels) facts.push(channels === 2 ? 'It uses both sound channels.' : 'It uses one of the two sound channels.');

  if ([...reads].some((r) => r.startsWith('CX'))) {
    facts.push('It uses the console\'s built-in collision detection to tell when things touch.');
  }
  if (any(writes, 'HMOVE')) facts.push('It moves things sideways with the console\'s fine-positioning feature.');
  if (any(writes, 'VDELP0', 'VDELP1')) facts.push('It uses the one-line delay trick, often a sign of a tightly timed display routine.');
  if (any(writes, 'TIM64T', 'TIM8T', 'T1024T', 'TIM1T')) {
    facts.push('It uses the console\'s timer to keep each frame the right length.');
  }
  if (any(writes, 'NUSIZ0', 'NUSIZ1')) facts.push('It changes the size or number of copies of a sprite.');

  facts.push(
    `Following the program from its start found ${d.instructions.toLocaleString()} instructions` +
      (d.subroutines ? ` and ${d.subroutines} ${d.subroutines === 1 ? 'subroutine' : 'subroutines'}` : '') +
      `, with ${d.dataBytes.toLocaleString()} bytes of data (pictures and tables)` +
      (d.unusedBytes ? ` and about ${d.unusedBytes.toLocaleString()} of ${size.toLocaleString()} bytes unused.` : '.'),
  );
  if (d.sliced) {
    facts.push(
      `The cartridge has ${d.banks} slices of ${d.pieceBytes / 1024}K. The last one is always in view and holds the start of the program. The others are swapped in below it, so each is listed as it looks there, and a call from the last slice is followed into every other slice, because the file does not say which one is in view at the time.`,
    );
  } else if (d.banks > 1) {
    facts.push(`The cartridge has ${d.banks} banks of 4K that it switches between. Each bank is listed separately, and jumps from one bank to another are not followed.`);
  }
  return facts;
}

/**
 * Studies a cartridge file. `chosenType` is the emulator's name for the kind
 * of cartridge when the person has said what it is; left out, the kind is
 * worked out from the file.
 */
export async function analyzeRom(rom: Uint8Array, name: string, chosenType = ''): Promise<Analysis> {
  const problems: string[] = [];
  let listing: ListingLine[] = [];
  let facts: string[] = [];
  const cartridgeType = chosenType || detectCartridge(rom);

  if (cartridgeType === 'unknown') {
    problems.push(
      `Cartwright could not tell what kind of cartridge this is from a file of ${rom.length.toLocaleString()} bytes. If you know, choose it under "Kind of cartridge". A 3E cartridge, for one, can be many sizes and looks like nothing else.`,
    );
  }
  if (canDisassemble(rom, cartridgeType)) {
    const d = disassemble(rom, cartridgeType);
    listing = d.lines;
    facts = describe(d, rom.length);
  } else {
    problems.push(`A file of ${rom.length.toLocaleString()} bytes is not a cartridge size Cartwright can list as assembly (2K, 4K, or a multiple of 4K up to 64K; a 3E cartridge can be any multiple of 2K).`);
  }

  let look: Look | null = null;
  try {
    look = await captureLook(rom, { cartridgeType: cartridgeType === 'unknown' ? undefined : chosenType || undefined });
  } catch (error) {
    problems.push(`The emulator could not run this file, so there is nothing to show of what it draws. (${(error as Error).message ?? error})`);
  }

  return { name, size: rom.length, cartridge: describeCartridgeType(cartridgeType), cartridgeType, chosen: chosenType !== '', listing, facts, look, problems };
}

// One place that reaches into the 6502.ts emulator (MIT) for things beyond
// its public embedding API: building a console from a ROM, identifying a
// cartridge, and the CPU's instruction table.
//
// 6502.ts ships CommonJS files with only a default export, and bundlers wrap
// those in different ways, so each import is unwrapped until the real value.
import * as BoardModule from '6502.ts/lib/machine/stella/Board';
import * as ConfigModule from '6502.ts/lib/machine/stella/Config';
import * as FactoryModule from '6502.ts/lib/machine/stella/cartridge/CartridgeFactory';
import * as DetectorModule from '6502.ts/lib/machine/stella/cartridge/CartridgeDetector';
import * as InfoModule from '6502.ts/lib/machine/stella/cartridge/CartridgeInfo';
import * as InstructionModule from '6502.ts/lib/machine/cpu/Instruction';

function unwrap<T>(module: unknown): T {
  let value = module as { default?: unknown };
  while (value && typeof value === 'object' && 'default' in value) value = value.default as { default?: unknown };
  return value as unknown as T;
}

const Board = unwrap<typeof BoardModule.default>(BoardModule);
const Config = unwrap<typeof ConfigModule.default>(ConfigModule);
const CartridgeFactory = unwrap<typeof FactoryModule.default>(FactoryModule);
const CartridgeDetector = unwrap<typeof DetectorModule.default>(DetectorModule);
const CartridgeInfo = unwrap<typeof InfoModule.default>(InfoModule);

/** The CPU's 256 opcodes: what each does and how it finds its operand. */
export const Instruction = unwrap<typeof InstructionModule.default>(InstructionModule);

export type Console = InstanceType<typeof Board>;

/** The video chip, with the two internals the capture code reads. */
export interface VideoChip {
  write(address: number, value: number): void;
  /** Horizontal position on the current TV line, 0-227. */
  _hctr: number;
}

/**
 * A powered-on NTSC console with this cartridge in it. `cartridgeType` is the
 * emulator's name for the kind of cartridge; left out, it is worked out from
 * the file, which cannot be done for every kind.
 */
export async function createConsole(rom: Uint8Array, cartridgeType?: string): Promise<Console> {
  const cartridge = await new CartridgeFactory().createCartridge(rom, (cartridgeType || undefined) as InfoModule.default.CartridgeType | undefined);
  // TvMode is a TypeScript const enum (erased at runtime); 0 is NTSC.
  const board = new Board(Config.create({ tvMode: 0 as ConfigModule.default.TvMode }), cartridge);
  return board;
}

export function videoChip(console: Console): VideoChip {
  return (console as unknown as { _tia: VideoChip })._tia;
}

/**
 * The emulator's name for the kind of cartridge a file looks like, such as
 * "bankswitch_8k_F8". It is a guess from the size and from patterns in the
 * bytes: "unknown" when nothing matches, and wrong now and then.
 */
export function detectCartridge(rom: Uint8Array): string {
  try {
    return String(new CartridgeDetector().detectCartridgeType(rom));
  } catch {
    return 'unknown';
  }
}

/** A kind of cartridge in a few words, from the emulator's name for it. */
export function describeCartridgeType(cartridgeType: string): string {
  try {
    return CartridgeInfo.describeCartridgeType(cartridgeType as InfoModule.default.CartridgeType) || 'unknown';
  } catch {
    return 'unknown';
  }
}

/** A short description of the cartridge type, such as "plain 4k". */
export function describeCartridge(rom: Uint8Array): string {
  return describeCartridgeType(detectCartridge(rom));
}

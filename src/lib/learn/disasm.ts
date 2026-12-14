// Turns a cartridge file back into readable assembly.
//
// A ROM is a mix of instructions and data (pictures, tables) with nothing
// marking which is which. This follows the program from where the console
// starts it, through every jump, branch and subroutine call, and treats only
// what it reaches as instructions. Code reached only through a jump table is
// therefore shown as data, which is why the result is called a best effort.
import { hex, lookUp } from './hardware';
import type { ListingLine } from './listing';

export { listingText, type ListingLine } from './listing';
import { Instruction } from './machine';

// The emulator's operation and addressing-mode numbers, in its order.
const OPERATIONS = [
  'ADC', 'AND', 'ASL', 'BCC', 'BCS', 'BEQ', 'BIT', 'BMI', 'BNE', 'BPL', 'BRK', 'BVC', 'BVS', 'CLC', 'CLD', 'CLI',
  'CLV', 'CMP', 'CPX', 'CPY', 'DEC', 'DEX', 'DEY', 'EOR', 'INC', 'INX', 'INY', 'JMP', 'JSR', 'LDA', 'LDX', 'LDY',
  'LSR', 'NOP', 'ORA', 'PHA', 'PHP', 'PLA', 'PLP', 'ROL', 'ROR', 'RTI', 'RTS', 'SBC', 'SEC', 'SED', 'SEI', 'STA',
  'STX', 'STY', 'TAX', 'TAY', 'TSX', 'TXA', 'TXS', 'TYA',
  // Undocumented instructions that 2600 programmers do use.
  'NOP', 'NOP', 'ALR', 'AXS', 'DCP', 'LAX', 'ARR', 'SLO', 'SAX', 'LAR', 'ISC', 'ANC', 'ATX', 'RRA', 'RLA',
];
const INVALID = 71;
const enum Mode { implied, immediate, zeroPage, absolute, indirect, relative, zeroPageX, absoluteX, indexedIndirectX, zeroPageY, absoluteY, indirectIndexedY }

// Sanity-check that 6502.ts's opcode numbering still matches OPERATIONS above.
if (OPERATIONS[Instruction.opcodes[0x78]?.operation] !== 'SEI' || OPERATIONS[Instruction.opcodes[0xea]?.operation] !== 'NOP') {
  throw new Error('6502.ts instruction table does not match Cartwright disassembler.');
}

const BRANCHES = new Set(['BCC', 'BCS', 'BEQ', 'BMI', 'BNE', 'BPL', 'BVC', 'BVS']);
/** Instructions that change what is stored at their operand. */
const WRITERS = new Set(['STA', 'STX', 'STY', 'SAX', 'ASL', 'LSR', 'ROL', 'ROR', 'INC', 'DEC', 'DCP', 'ISC', 'SLO', 'RLA', 'RRA']);

export interface Disassembly {
  lines: ListingLine[];
  /** Hardware registers the program writes and reads, by name. */
  writes: Set<string>;
  reads: Set<string>;
  instructions: number;
  dataBytes: number;
  /** Bytes in long runs of one value: unused cartridge space. */
  unusedBytes: number;
  subroutines: number;
  /** How many pieces the cartridge is listed in: banks, or slices. */
  banks: number;
  /** The size of each piece in bytes. */
  pieceBytes: number;
  /** True when the pieces are slices smaller than 4K, with the last always in view. */
  sliced: boolean;
}

/** A row of 8 pixels as a picture, so graphics tables can be spotted by eye. */
const picture = (byte: number) =>
  Array.from({ length: 8 }, (_, i) => (byte & (0x80 >> i) ? '#' : '.')).join('');

/**
 * One piece of a cartridge as the console sees it: a whole 2K or 4K
 * cartridge, one 4K bank, or one slice of a cartridge that swaps smaller
 * pieces (2K on 3F and 3E, 1K on E0).
 */
interface Piece {
  bytes: Uint8Array;
  /** The address its first byte appears at. */
  base: number;
  /**
   * True when its last six bytes are the addresses the console starts from.
   * A bank has them. A slice only has them when it is the one always in view.
   */
  vectors: boolean;
  /** A line to print above it. */
  title?: string;
  isCode: Uint8Array; // 1 = first byte of an instruction, 2 = a later byte
  labels: Map<number, string>;
  requested: { offset: number; kind: Kind }[];
  /** Places it jumps to or calls that are in the cartridge but not in this piece. */
  outward: { address: number; kind: Kind }[];
}
type Kind = 'Start' | 'Break' | 'Sub' | 'L';

function newPiece(bytes: Uint8Array, base: number, vectors: boolean, title?: string): Piece {
  return { bytes, base, vectors, title, isCode: new Uint8Array(bytes.length), labels: new Map(), requested: [], outward: [] };
}

/** A cartridge address as the console's top 4K: the 2600 sees the same bytes at $1000, $3000 ... $F000. */
const inTop4K = (address: number) => 0xf000 | (address & 0x0fff);

/**
 * Where an address is within a piece, or -1 when it is somewhere else in the
 * cartridge. A piece of 4K or less that fills the whole view (a 2K or 4K
 * cartridge, or a bank) repeats, so every cartridge address lands in it.
 */
function offsetIn(piece: Piece, address: number, whole: boolean): number {
  if (whole) return address & (piece.bytes.length - 1);
  const at = inTop4K(address) - piece.base;
  return at >= 0 && at < piece.bytes.length ? at : -1;
}

/**
 * Follows the program through a piece from the given places, marking what it
 * reaches as instructions. It can be called again with more places.
 */
function trace(piece: Piece, entries: { address: number; kind: Kind }[], whole: boolean): void {
  const { bytes: bank, isCode } = piece;
  const size = bank.length;
  const end = piece.vectors ? size - 6 : size;
  const word = (offset: number) => bank[offset] | (bank[(offset + 1) % size] << 8);

  const todo: number[] = [];
  const enter = (address: number, kind: Kind) => {
    if (!(address & 0x1000)) return; // not in the cartridge
    const offset = offsetIn(piece, address, whole);
    if (offset < 0) {
      piece.outward.push({ address: inTop4K(address), kind });
      return;
    }
    if (offset >= end) return; // never enter the hardware vector table
    piece.requested.push({ offset, kind });
    todo.push(offset);
  };
  if (piece.vectors && piece.requested.length === 0) {
    enter(word(size - 4), 'Start');
    // The BRK vector is only meaningful when it differs from the start.
    if (word(size - 2) !== word(size - 4)) enter(word(size - 2), 'Break');
  }
  for (const entry of entries) enter(entry.address, entry.kind);

  while (todo.length) {
    let offset = todo.pop()!;
    while (offset < size && isCode[offset] === 0) {
      const instruction = Instruction.opcodes[bank[offset]];
      const length = instruction.getSize();
      if (instruction.operation === INVALID) break;
      // Never run into the vectors at the very end of the cartridge, or off the end of a slice.
      if (offset + length > end) break;
      let overlaps = false;
      for (let i = 1; i < length; i++) if (isCode[offset + i]) overlaps = true;
      if (overlaps) break;
      isCode[offset] = 1;
      for (let i = 1; i < length; i++) isCode[offset + i] = 2;

      const name = OPERATIONS[instruction.operation];
      const mode = instruction.effectiveAddressingMode as number;
      if (BRANCHES.has(name)) {
        const displacement = bank[offset + 1] > 127 ? bank[offset + 1] - 256 : bank[offset + 1];
        enter(piece.base + offset + 2 + displacement, 'L');
      } else if (name === 'JSR') {
        enter(word(offset + 1), 'Sub');
      } else if (name === 'JMP') {
        if (mode === Mode.absolute) enter(word(offset + 1), 'L');
        break;
      }
      if (name === 'RTS' || name === 'RTI' || name === 'BRK') break;
      offset += length;
    }
  }
}

/** Writes a traced piece out as listing lines. */
function emit(piece: Piece, whole: boolean, out: Disassembly): void {
  const { bytes: bank, base, isCode, labels } = piece;
  const size = bank.length;
  const end = piece.vectors ? size - 6 : size;
  const word = (offset: number) => bank[offset] | (bank[(offset + 1) % size] << 8);
  const offsetOf = (address: number) => offsetIn(piece, address, whole);

  const label = (offset: number, kind: Kind) => {
    const existing = labels.get(offset);
    // A subroutine or the start is worth more as a name than a plain branch target.
    if (existing && (kind === 'L' || !existing.startsWith('L_'))) return;
    labels.set(offset, kind === 'Start' ? 'Start' : kind === 'Break' ? 'Break' : `${kind}_${hex(base + offset, 4)}`);
  };

  // Only emit labels on instruction starts or data bytes (never mid-instruction BIT-skip targets,
  // which would otherwise produce dangling references with no matching label in the listing).
  for (const r of piece.requested) {
    if (isCode[r.offset] !== 2) label(r.offset, r.kind);
  }

  // ---- Write it out ----
  const lines = out.lines;
  if (piece.title) lines.push({ kind: 'note', text: `; ======== ${piece.title} ========`, size: 0 });
  // A place in another slice keeps its plain address: which slice is there depends on what the program swapped in.
  const romName = (address: number) => {
    const at = offsetOf(address);
    return at < 0 ? `$${hex(inTop4K(address), 4)}` : (labels.get(at) ?? `$${hex(base + at, 4)}`);
  };

  let offset = 0;
  while (offset < size) {
    const address = base + offset;

    if (isCode[offset] === 1) {
      const instruction = Instruction.opcodes[bank[offset]];
      const length = instruction.getSize();
      const name = OPERATIONS[instruction.operation];
      const mode = instruction.effectiveAddressingMode as number;
      const operand = length === 2 ? bank[offset + 1] : length === 3 ? word(offset + 1) : 0;
      let text = name;
      let comment: string | undefined;

      const target = (suffix = '') => {
        const symbol = lookUp(operand, WRITERS.has(name));
        if (symbol.where === 'rom') return romName(operand) + suffix;
        if (symbol.about) {
          comment = symbol.about;
          (WRITERS.has(name) ? out.writes : out.reads).add(symbol.name);
        }
        return symbol.name + suffix;
      };

      switch (mode) {
        case Mode.immediate:
          text += ` #$${hex(operand, 2)}`;
          break;
        case Mode.zeroPage:
        case Mode.absolute:
          text += ` ${target()}`;
          break;
        case Mode.zeroPageX:
        case Mode.absoluteX:
          text += ` ${target(',X')}`;
          break;
        case Mode.zeroPageY:
        case Mode.absoluteY:
          text += ` ${target(',Y')}`;
          break;
        case Mode.indirect:
          text += ` (${target()})`;
          comment = 'jump to an address stored in memory (where it goes cannot be followed)';
          break;
        case Mode.indexedIndirectX:
          text += ` (${target()},X)`;
          break;
        case Mode.indirectIndexedY:
          text += ` (${target()}),Y`;
          break;
        case Mode.relative: {
          const displacement = operand > 127 ? operand - 256 : operand;
          text += ` ${romName(base + offset + 2 + displacement)}`;
          break;
        }
      }
      const lineLabel = labels.get(offset);
      lines.push({ kind: 'code', address, label: lineLabel, text, comment, size: length });
      out.instructions++;
      offset += length;
      continue;
    }

    // The three two-byte addresses at the very end tell the console where to begin.
    if (piece.vectors && offset >= size - 6 && (size - offset) % 2 === 0) {
      const which = { 6: 'unused on the 2600', 4: 'where the program starts', 2: 'where a BRK instruction goes' }[size - offset];
      const value = word(offset);
      lines.push({
        kind: 'data',
        address,
        text: `.word ${value & 0x1000 ? romName(value) : `$${hex(value, 4)}`}`,
        comment: which,
        size: 2,
      });
      out.dataBytes += 2;
      offset += 2;
      continue;
    }

    // A long run of one value is empty space, not data.
    let run = 1;
    while (offset + run < end && isCode[offset + run] === 0 && bank[offset + run] === bank[offset] && !labels.has(offset + run)) run++;
    if (run >= 16) {
      lines.push({
        kind: 'note',
        address,
        label: labels.get(offset),
        text: `; ${run} bytes of $${hex(bank[offset], 2)}`,
        comment: 'unused space',
        size: run,
      });
      out.unusedBytes += run;
      offset += run;
      continue;
    }

    lines.push({
      kind: 'data',
      address,
      label: labels.get(offset),
      text: `.byte %${bank[offset].toString(2).padStart(8, '0')}`,
      comment: `$${hex(bank[offset], 2)}  ${picture(bank[offset])}`,
      size: 1,
    });
    out.dataBytes++;
    offset++;
  }

  for (const name of labels.values()) if (name.startsWith('Sub_')) out.subroutines++;
}

/** Cartridge sizes this can read: 2K, 4K, bank-switched multiples of 4K, and 3E's multiples of 2K. */
export function canDisassemble(rom: Uint8Array, cartridgeType = ''): boolean {
  if (slicesOf(cartridgeType)) return rom.length >= 4096 && rom.length <= 512 * 1024 && rom.length % 2048 === 0;
  return rom.length === 2048 || (rom.length >= 4096 && rom.length <= 65536 && rom.length % 4096 === 0);
}

/**
 * Kinds of cartridge that swap pieces smaller than 4K, by the emulator's
 * name for them: how big a piece is, and where the piece that is always in
 * view sits. The rest swap whole 4K banks.
 */
function slicesOf(cartridgeType: string): { size: number; word: string } | null {
  if (/_3F$|_3E$/.test(cartridgeType)) return { size: 2048, word: 'slice of 2K' };
  if (/_E0$/.test(cartridgeType)) return { size: 1024, word: 'slice of 1K' };
  return null;
}

/**
 * Turns a cartridge back into assembly. `cartridgeType` is the emulator's
 * name for the kind of cartridge (see learn/machine.ts). It decides how the
 * file is cut up: into 4K banks unless the kind swaps smaller slices.
 */
export function disassemble(rom: Uint8Array, cartridgeType = ''): Disassembly {
  const out: Disassembly = {
    lines: [],
    writes: new Set(),
    reads: new Set(),
    instructions: 0,
    dataBytes: 0,
    unusedBytes: 0,
    subroutines: 0,
    banks: 1,
    pieceBytes: Math.min(rom.length, 4096),
    sliced: false,
  };
  if (!canDisassemble(rom, cartridgeType)) return out;

  const slices = slicesOf(cartridgeType);
  if (slices) {
    // The last slice is always in view at the top of the cartridge's addresses, and holds the
    // start addresses. Every other slice is listed as it appears in the first window, at $F000.
    const count = rom.length / slices.size;
    out.banks = count;
    out.pieceBytes = slices.size;
    out.sliced = true;
    const pieces = Array.from({ length: count }, (_, i) => {
      const last = i === count - 1;
      return newPiece(
        rom.subarray(i * slices.size, (i + 1) * slices.size),
        last ? 0x10000 - slices.size : 0xf000,
        last,
        last ? `Slice ${i} of ${count}, a ${slices.word}: always in view` : `Slice ${i} of ${count}, a ${slices.word}`,
      );
    });
    const fixed = pieces[count - 1];
    // Follow the slice that is always there, then send each place it reaches below itself
    // into every other slice: which slice is in view at that moment cannot be known from the
    // file. A slice may call back, so go round until nothing new turns up.
    trace(fixed, [], false);
    const sent = new Set<string>();
    for (let round = 0; round < 8; round++) {
      const fresh = pieces.flatMap((p) => p.outward.splice(0)).filter((o) => !sent.has(`${o.address}:${o.kind}`));
      if (fresh.length === 0) break;
      for (const o of fresh) sent.add(`${o.address}:${o.kind}`);
      for (const piece of pieces) trace(piece, fresh, false);
    }
    for (const piece of pieces) {
      emit(piece, false, out);
    }
    return out;
  }

  const bankSize = Math.min(rom.length, 4096);
  out.banks = rom.length / bankSize;
  for (let b = 0; b < out.banks; b++) {
    const piece = newPiece(rom.subarray(b * bankSize, (b + 1) * bankSize), 0x10000 - bankSize, true, out.banks > 1 ? `Bank ${b + 1} of ${out.banks}` : undefined);
    trace(piece, [], true);
    emit(piece, true, out);
  }
  return out;
}

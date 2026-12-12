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
  banks: number;
}

/** A row of 8 pixels as a picture, so graphics tables can be spotted by eye. */
const picture = (byte: number) =>
  Array.from({ length: 8 }, (_, i) => (byte & (0x80 >> i) ? '#' : '.')).join('');

function disassembleBank(bank: Uint8Array, bankIndex: number, bankCount: number, out: Disassembly): void {
  const size = bank.length;
  const base = 0x10000 - size;
  const mask = size - 1;
  const isCode = new Uint8Array(size); // 1 = first byte of an instruction, 2 = a later byte
  const labels = new Map<number, string>();
  const offsetOf = (address: number) => address & mask;
  const word = (offset: number) => bank[offset] | (bank[(offset + 1) & mask] << 8);

  const label = (offset: number, kind: 'Start' | 'Break' | 'Sub' | 'L') => {
    const existing = labels.get(offset);
    // A subroutine or the start is worth more as a name than a plain branch target.
    if (existing && (kind === 'L' || !existing.startsWith('L_'))) return;
    labels.set(offset, kind === 'Start' ? 'Start' : kind === 'Break' ? 'Break' : `${kind}_${hex(base + offset, 4)}`);
  };

  // ---- Follow the program ----
  const todo: number[] = [];
  const requested: { offset: number; kind: 'Start' | 'Break' | 'Sub' | 'L' }[] = [];
  const enter = (address: number, kind: 'Start' | 'Break' | 'Sub' | 'L') => {
    if (!(address & 0x1000)) return; // not in the cartridge
    const offset = offsetOf(address);
    if (offset >= size - 6) return; // never enter the hardware vector table
    requested.push({ offset, kind });
    todo.push(offset);
  };
  enter(word(size - 4), 'Start');
  // The BRK vector is only meaningful when it differs from the start.
  if (word(size - 2) !== word(size - 4)) enter(word(size - 2), 'Break');

  while (todo.length) {
    let offset = todo.pop()!;
    while (offset < size && isCode[offset] === 0) {
      const instruction = Instruction.opcodes[bank[offset]];
      const length = instruction.getSize();
      if (instruction.operation === INVALID) break;
      // Never run into the vectors at the very end of the cartridge.
      if (offset + length > size - 6) break;
      let overlaps = false;
      for (let i = 1; i < length; i++) if (isCode[offset + i]) overlaps = true;
      if (overlaps) break;
      isCode[offset] = 1;
      for (let i = 1; i < length; i++) isCode[offset + i] = 2;

      const name = OPERATIONS[instruction.operation];
      const mode = instruction.effectiveAddressingMode as number;
      if (BRANCHES.has(name)) {
        const displacement = bank[offset + 1] > 127 ? bank[offset + 1] - 256 : bank[offset + 1];
        enter(base + ((offset + 2 + displacement) & mask), 'L');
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

  // Only emit labels on instruction starts or data bytes (never mid-instruction BIT-skip targets,
  // which would otherwise produce dangling references with no matching label in the listing).
  for (const r of requested) {
    if (isCode[r.offset] !== 2) label(r.offset, r.kind);
  }

  // ---- Write it out ----
  const lines = out.lines;
  if (bankCount > 1) {
    lines.push({ kind: 'note', text: `; ======== Bank ${bankIndex + 1} of ${bankCount} ========`, size: 0 });
  }
  const romName = (address: number) => labels.get(offsetOf(address)) ?? `$${hex(base + offsetOf(address), 4)}`;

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
          text += ` ${romName(base + ((offset + 2 + displacement) & mask))}`;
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
    if (offset >= size - 6 && (size - offset) % 2 === 0) {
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
    while (offset + run < size - 6 && isCode[offset + run] === 0 && bank[offset + run] === bank[offset] && !labels.has(offset + run)) run++;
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

/** Cartridge sizes this can read: 2K, 4K, and bank-switched multiples of 4K. */
export function canDisassemble(rom: Uint8Array): boolean {
  return rom.length === 2048 || (rom.length >= 4096 && rom.length <= 65536 && rom.length % 4096 === 0);
}

export function disassemble(rom: Uint8Array): Disassembly {
  const out: Disassembly = {
    lines: [],
    writes: new Set(),
    reads: new Set(),
    instructions: 0,
    dataBytes: 0,
    unusedBytes: 0,
    subroutines: 0,
    banks: 1,
  };
  if (!canDisassemble(rom)) return out;
  const bankSize = Math.min(rom.length, 4096);
  out.banks = rom.length / bankSize;
  for (let b = 0; b < out.banks; b++) {
    disassembleBank(rom.subarray(b * bankSize, (b + 1) * bankSize), b, out.banks, out);
  }
  return out;
}

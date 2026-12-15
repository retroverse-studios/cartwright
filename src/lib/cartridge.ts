// Cartridge sizes for batari Basic programs.
//
// A 2600 can see 4K of cartridge at a time. A bigger cartridge is several 4K
// pieces called banks, with a chip that swaps one in for another. batari Basic
// does the swapping when a program starts with "set romsize 8k" (or 16k, 32k).
//
// Nothing here needs the compilers, so pages can use it without loading them.

export type CartridgeSize = '2k' | '4k' | '8k' | '16k' | '32k';

export interface Cartridge {
  size: CartridgeSize;
  bytes: number;
  /** How many 4K banks. 1 for a 2K or 4K cartridge, which has no bank switching. */
  banks: number;
  /** True when the cartridge carries 128 bytes of extra memory ("8kSC"). */
  extraMemory: boolean;
  /** The line the size is set on, counting from 1. 0 when the program does not say. */
  line: number;
}

const BYTES: Record<CartridgeSize, number> = { '2k': 2048, '4k': 4096, '8k': 8192, '16k': 16384, '32k': 32768 };
const SIZE_LINE = /^(\s*)set\s+romsize\s+(2|4|8|16|32)k(SC)?\b/i;

/** "4K", "8K" and so on, from a size in bytes. */
export function sizeName(bytes: number): string {
  return `${Math.round(bytes / 1024)}K`;
}

/** The size with its article: "a 4K", "an 8K", "an 18K". */
export function aSize(bytes: number): string {
  const name = sizeName(bytes);
  return `${/^(8|11K|18K)/.test(name) ? 'an' : 'a'} ${name}`;
}

/** The cartridge a batari Basic program asks for. 4K unless it says otherwise. */
export function cartridgeOf(source: string): Cartridge {
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const found = SIZE_LINE.exec(lines[i]);
    if (!found) continue;
    const size = `${found[2]}k` as CartridgeSize;
    return { size, bytes: BYTES[size], banks: Math.max(1, BYTES[size] / 4096), extraMemory: Boolean(found[3]), line: i + 1 };
  }
  return { size: '4k', bytes: 4096, banks: 1, extraMemory: false, line: 0 };
}

/** The next size up, or null when the cartridge is already the biggest batari Basic makes. */
export function nextSizeUp(bytes: number): CartridgeSize | null {
  if (bytes < 8192) return '8k';
  if (bytes < 16384) return '16k';
  if (bytes < 32768) return '32k';
  return null;
}

const isComment = (line: string) => {
  const text = line.trim();
  return text === '' || text.startsWith(';') || /^rem\b/i.test(text);
};

/**
 * Returns the program asking for a cartridge of the given size. An existing
 * "set romsize" line is changed where it stands. Otherwise a new line goes in
 * above the first line of the program that is not a comment. `extraMemory`
 * adds or removes the Superchip; left out, the program keeps what it had.
 */
export function setCartridge(source: string, size: CartridgeSize, extraMemory?: boolean): string {
  const lines = source.split('\n');
  const at = lines.findIndex((line) => SIZE_LINE.test(line));
  // Extra memory only exists on cartridges of 8K and up.
  const chip = (had: boolean) => ((extraMemory ?? had) && BYTES[size] >= 8192 ? 'SC' : '');
  if (at >= 0) {
    lines[at] = lines[at].replace(SIZE_LINE, (_all, indent: string, _old: string, sc?: string) => `${indent || ' '}set romsize ${size}${chip(Boolean(sc))}`);
    return lines.join('\n');
  }
  const first = lines.findIndex((line) => !isComment(line));
  lines.splice(first < 0 ? lines.length : first, 0, ` set romsize ${size}${chip(false)}`);
  return lines.join('\n');
}

// ------------------------------------------------- kinds of cartridge, for assembly
//
// batari Basic knows three ways to switch banks and picks one from the size.
// An assembly program can use any scheme, and several cannot be told apart
// from the finished cartridge file. So the program says which it is, on a
// comment line of Cartwright's own:
//
//   ; cartridge: 3E
//
// The line changes nothing in the cartridge. It tells Cartwright's emulator
// which chip to pretend is on the board, and which sizes to accept. The facts
// about each scheme are from Kevin Horton's "Cart Information" guide, checked
// against the 6502.ts emulator Cartwright carries.

export type CartridgeKind = 'auto' | '2k' | '4k' | 'f8' | 'f6' | 'f4' | 'e0' | '3f' | '3e';

export interface KindInfo {
  kind: CartridgeKind;
  /** What the dial shows. */
  label: string;
  /** One sentence on what it is and how the banks are switched. */
  about: string;
  /** How to say the sizes it comes in. */
  sizes: string;
  /** Whether a cartridge of this many bytes can be this kind. */
  fits: (bytes: number) => boolean;
  /** The size of one switched piece, in bytes. */
  slice: number;
  /** The name the 6502.ts emulator gives it. Empty for "work it out from the file". */
  emulator: string;
}

const exactly = (bytes: number) => (n: number) => n === bytes;

export const KINDS: KindInfo[] = [
  {
    kind: 'auto',
    label: 'Work it out',
    about: 'Cartwright looks at the size of the cartridge and guesses, as emulators do. Right for 2K, 4K and the Atari schemes.',
    sizes: '2K, 4K, 8K, 16K or 32K',
    fits: (n) => [2048, 4096, 8192, 16384, 32768].includes(n),
    slice: 4096,
    emulator: '',
  },
  { kind: '2k', label: '2K', about: 'One piece of 2K with no bank switching.', sizes: '2K', fits: exactly(2048), slice: 2048, emulator: 'vanilla_2k' },
  { kind: '4k', label: '4K', about: 'One piece of 4K with no bank switching. All the console can see at once.', sizes: '4K', fits: exactly(4096), slice: 4096, emulator: 'vanilla_4k' },
  {
    kind: 'f8',
    label: 'F8 (8K)',
    about: "Atari's 8K scheme: two banks of 4K. Touching $1FF8 brings in the first and $1FF9 the second.",
    sizes: '8K',
    fits: exactly(8192),
    slice: 4096,
    emulator: 'bankswitch_8k_F8',
  },
  {
    kind: 'f6',
    label: 'F6 (16K)',
    about: "Atari's 16K scheme: four banks of 4K, brought in by touching $1FF6 to $1FF9.",
    sizes: '16K',
    fits: exactly(16384),
    slice: 4096,
    emulator: 'bankswitch_16k_F6',
  },
  {
    kind: 'f4',
    label: 'F4 (32K)',
    about: "Atari's 32K scheme: eight banks of 4K, brought in by touching $1FF4 to $1FFB.",
    sizes: '32K',
    fits: exactly(32768),
    slice: 4096,
    emulator: 'bankswitch_32k_F4',
  },
  {
    kind: 'e0',
    label: 'E0 (8K)',
    about: "Parker Brothers' scheme: eight slices of 1K. Three of the four 1K windows can each show any slice, and the last window always shows the last slice.",
    sizes: '8K',
    fits: exactly(8192),
    slice: 1024,
    emulator: 'bankswitch_8k_E0',
  },
  {
    kind: '3f',
    label: '3F (8K)',
    about: "Tigervision's scheme: slices of 2K. Storing a number at $3F puts that slice in the lower half, and the upper half always shows the last slice.",
    sizes: '8K',
    fits: exactly(8192),
    slice: 2048,
    emulator: 'bankswitch_8k_3F',
  },
  {
    kind: '3e',
    label: '3E (up to 512K)',
    about: '3F with memory added: storing a number at $3F picks a 2K slice of the cartridge, and storing one at $3E puts 1K of extra memory there in its place. The upper half always shows the last slice.',
    sizes: 'any number of 2K slices from 8K to 512K',
    fits: (n) => n >= 8192 && n <= 512 * 1024 && n % 2048 === 0,
    slice: 2048,
    emulator: 'bankswitch_3E',
  },
];

export const kindInfo = (kind: CartridgeKind): KindInfo => KINDS.find((k) => k.kind === kind) ?? KINDS[0];

/** "; cartridge: 3E", with or without the colon, on a line of its own. */
const KIND_LINE = /^(\s*);+\s*cartridge\s*[:=]?\s*([A-Za-z0-9]+)\s*$/i;

function kindNamed(word: string): CartridgeKind | null {
  const name = word.toLowerCase();
  const found = KINDS.find((k) => k.kind === name);
  if (found) return found.kind;
  // Sizes are understood too: "8k" means the Atari scheme of that size.
  return ({ '8k': 'f8', '16k': 'f6', '32k': 'f4' } as Record<string, CartridgeKind>)[name] ?? null;
}

/** The kind of cartridge an assembly program says it is, and the line it says so on (0 for none). */
export function kindOf(source: string): { kind: CartridgeKind; line: number } {
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const found = KIND_LINE.exec(lines[i]);
    const kind = found ? kindNamed(found[2]) : null;
    if (kind) return { kind, line: i + 1 };
  }
  return { kind: 'auto', line: 0 };
}

/**
 * Returns the assembly program saying it is the given kind of cartridge. An
 * existing line is changed where it stands; a new one goes at the very top.
 * "Work it out" takes the line away.
 */
export function setKind(source: string, kind: CartridgeKind): string {
  const lines = source.split('\n');
  const at = lines.findIndex((line) => {
    const found = KIND_LINE.exec(line);
    return found !== null && kindNamed(found[2]) !== null;
  });
  const text = `; cartridge: ${kind.toUpperCase()}`;
  if (kind === 'auto') {
    if (at >= 0) lines.splice(at, 1);
    return lines.join('\n');
  }
  if (at >= 0) lines[at] = text;
  else lines.unshift(text);
  return lines.join('\n');
}

/** "8K", "16K", "24K", "512K": a cartridge's size in words. */
export function kilobytes(bytes: number): string {
  return `${Math.round(bytes / 1024)}K`;
}

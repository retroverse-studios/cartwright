// The bank-switched starters: each builds, runs as the kind of cartridge it
// names, keeps time, and paints the colour of every bank or slice.
import { describe, expect, it } from 'vitest';
import { kindInfo, kindOf, setKind } from './cartridge';
import { measureFrames } from './compile-core';
import { startHeadless } from './headless';
import { analyzeRom } from './learn/analyze';
import { disassemble, listingText, type Disassembly } from './learn/disasm';
import { describeCartridge, detectCartridge } from './learn/machine';
import { pixelValue } from './palette';
import { STARTERS, starterColour } from './starters';
import { build } from './toolchain';

const SIZES: Record<string, number> = { f8: 8192, f6: 16384, f4: 32768, '3f': 8192, '3e': 16384, e0: 8192 };
const BANDS: Record<string, number> = { f8: 2, f6: 4, f4: 8, '3f': 4, '3e': 8, e0: 8 };

describe('the bank-switched starters', () => {
  it('has one for each kind of cartridge with banks', () => {
    expect(STARTERS.map((s) => s.kind).sort()).toEqual(['3e', '3f', 'e0', 'f4', 'f6', 'f8']);
    expect(new Set(STARTERS.map((s) => s.file)).size).toBe(STARTERS.length);
  });

  for (const starter of STARTERS) {
    describe(starter.title, () => {
      const result = build(starter.source, 'asm');

      it('says what kind of cartridge it is, and builds to that size', () => {
        expect(kindOf(starter.source)).toEqual({ kind: starter.kind, line: 1 });
        expect(result.ok, result.ok ? '' : result.errors.join(' ')).toBe(true);
        if (!result.ok) return;
        expect(result.rom.length).toBe(SIZES[starter.kind]);
        expect(result.cartridge).toBe(starter.kind);
      });

      it('keeps time', async () => {
        if (!result.ok) throw new Error('did not build');
        const timing = await measureFrames(result.rom, 60, false, result.cartridge);
        expect(timing).toMatchObject({ shortest: 262, longest: 262, steady: true });
      });

      it('paints a band from every bank', async () => {
        if (!result.ok) throw new Error('did not build');
        const game = await startHeadless(result.rom, { cartridgeType: kindInfo(result.cartridge).emulator });
        const frame = game.runFrames(30);
        const bands = BANDS[starter.kind];
        // The colour in the middle of each band, top to bottom. Bands are evenly spaced down the picture.
        const top = (() => {
          const first = frame.pixels[10];
          for (let y = 0; y < frame.height; y++) if (frame.pixels[y * frame.width + 10] !== first || y === 0) return y;
          return 0;
        })();
        const seen = Array.from({ length: bands }, (_, n) => {
          const y = top + Math.floor(((n + 0.5) * 192) / bands);
          return frame.pixels[Math.min(frame.height - 1, y) * frame.width + 80];
        });
        const wanted = Array.from({ length: bands }, (_, n) => pixelValue(starterColour(n)));
        if (starter.kind === '3e') {
          // The top band counts up in the cartridge's memory; the rest are slices 0 to 6.
          expect(seen.slice(1)).toEqual(wanted.slice(0, 7));
          const later = game.runFrames(40);
          const y = top + Math.floor((0.5 * 192) / bands);
          expect(later.pixels[y * later.width + 80]).not.toBe(seen[0]);
        } else {
          expect(seen).toEqual(wanted);
        }
      });
    });
  }

  it('needs the 3E starter to say what it is: the file alone does not tell', () => {
    const threeE = STARTERS.find((s) => s.kind === '3e')!;
    const result = build(threeE.source, 'asm');
    if (!result.ok) throw new Error('did not build');
    expect(describeCartridge(result.rom)).not.toMatch(/3E/i);
  });
});

describe('the cartridge line of an assembly program', () => {
  const PLAIN = '\tprocessor 6502\n\torg $f000\nstart\n\tjmp start\n\torg $fffc\n\t.word start\n\t.word start\n';

  it('is "work it out" when there is none', () => {
    expect(kindOf(PLAIN)).toEqual({ kind: 'auto', line: 0 });
  });

  it('is read wherever it is, in any case, with or without a colon', () => {
    expect(kindOf(`; my game\n;cartridge 3e\n${PLAIN}`)).toEqual({ kind: '3e', line: 2 });
    expect(kindOf(`; Cartridge: F6\n${PLAIN}`).kind).toBe('f6');
    expect(kindOf(`; cartridge: 16k\n${PLAIN}`).kind).toBe('f6');
    // A comment that only mentions the word is not the line.
    expect(kindOf(`; this cartridge: a test\n; cartridge: banana\n${PLAIN}`).kind).toBe('auto');
  });

  it('is added at the top, changed in place, and taken away', () => {
    const added = setKind(PLAIN, '3f');
    expect(added.split('\n')[0]).toBe('; cartridge: 3F');
    const changed = setKind(added, 'e0');
    expect(changed.split('\n')[0]).toBe('; cartridge: E0');
    expect(changed.split('\n').length).toBe(added.split('\n').length);
    expect(setKind(changed, 'auto')).toBe(PLAIN);
  });

  it('says what sizes a kind comes in when the program is another size', () => {
    const fourK = `; cartridge: 3E\n\tprocessor 6502\n\torg $f000\nstart\n\tjmp start\n\torg $fffc\n\t.word start\n\t.word start\n`;
    const result = build(fourK, 'asm');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe('The program built, but it is not the size of a cartridge.');
    expect(result.problems[0]).toMatchObject({ line: 1 });
    expect(result.problems[0].message).toContain('3E cartridges are any number of 2K slices from 8K to 512K, and this is 4K');
  });
});

describe('an assembly program in several files', () => {
  const MAIN = `\tprocessor 6502\n\tinclude "vcs.h"\n\tinclude "colours.inc"\n\torg $f000\nstart\n\tlda #SKY\n\tsta COLUBK\n\tjmp start\n\torg $fffc\n\t.word start\n\t.word start\n`;

  it('builds with the files its include lines name', () => {
    const result = build(MAIN, 'asm', { 'colours.inc': 'SKY = $9a\n' });
    expect(result.ok, result.ok ? '' : result.errors.join(' ')).toBe(true);
    if (!result.ok) return;
    expect([...result.rom.slice(0, 2)]).toEqual([0xa9, 0x9a]);
  });

  it('says which file is missing, on the line that asks for it', () => {
    const result = build(MAIN, 'asm');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const missing = result.problems.find((p) => p.message.includes('colours.inc'));
    expect(missing).toMatchObject({ line: 3 });
    expect(missing!.message).toContain('There is no file called "colours.inc"');
  });

  it('names the file a mistake is in', () => {
    const result = build(MAIN, 'asm', { 'colours.inc': 'SKY = $9a\n\tbanana\n' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toMatch(/colours\.inc line 2/);
  });

  it('finds a file kept in a folder', () => {
    const main = MAIN.replace('"colours.inc"', '"parts/colours.inc"');
    const result = build(main, 'asm', { 'parts/colours.inc': 'SKY = $9a\n' });
    expect(result.ok, result.ok ? '' : result.errors.join(' ')).toBe(true);
  });

  it('leaves out a file with a name that reaches outside the program', () => {
    const result = build(MAIN, 'asm', { '../colours.inc': 'SKY = $9a\n', 'main.asm': 'nonsense' });
    expect(result.ok).toBe(false);
  });
});

describe('reading a bank-switched cartridge back as assembly', () => {
  const romOf = (kind: string) => {
    const result = build(STARTERS.find((s) => s.kind === kind)!.source, 'asm');
    if (!result.ok) throw new Error('did not build');
    return result.rom;
  };
  const text = (d: Disassembly) => listingText(d.lines);

  it('lists a 3F cartridge in 2K slices, with the last one at $F800', () => {
    const rom = romOf('3f');
    // The emulator's guess for this file is 3F, from the "store at $3F" in it.
    expect(detectCartridge(rom)).toBe('bankswitch_8k_3F');
    const d = disassemble(rom, detectCartridge(rom));
    expect(d).toMatchObject({ banks: 4, pieceBytes: 2048, sliced: true });
    const listing = text(d);
    expect(listing).toContain('Slice 3 of 4, a slice of 2K: always in view');
    // The program starts in the last slice, at the bottom of the upper half.
    expect(listing).toMatch(/Start[\s\S]{0,40}\$?F800|F800[^\n]*Start/i);
    // The call to $F000 was followed into each of the other slices: "LDA #colour, RTS".
    for (const n of [0, 1, 2]) {
      const slice = listing.split(/; =+ Slice \d of 4[^\n]*\n/)[n + 1];
      expect(slice, `slice ${n}`).toMatch(/Sub_F000[^\n]*\n?[^\n]*LDA #\$/);
      expect(slice, `slice ${n}`).toContain('RTS');
    }
  });

  it('reads the same file as 4K banks when it is not told the kind, which is wrong for it', () => {
    const d = disassemble(romOf('3f'));
    expect(d).toMatchObject({ banks: 2, pieceBytes: 4096, sliced: false });
  });

  it('lists a 16K 3E cartridge once it is told the kind', () => {
    const rom = romOf('3e');
    expect(detectCartridge(rom)).not.toBe('bankswitch_3E');
    const d = disassemble(rom, 'bankswitch_3E');
    expect(d).toMatchObject({ banks: 8, pieceBytes: 2048, sliced: true });
    expect(text(d)).toContain('Slice 7 of 8, a slice of 2K: always in view');
    expect(d.subroutines).toBeGreaterThanOrEqual(7);
  });

  it('lists an E0 cartridge in 1K slices', () => {
    expect(detectCartridge(romOf('e0'))).toBe('bankswitch_8k_E0');
    const d = disassemble(romOf('e0'), 'bankswitch_8k_E0');
    expect(d).toMatchObject({ banks: 8, pieceBytes: 1024, sliced: true });
    expect(text(d)).toContain('Slice 7 of 8, a slice of 1K: always in view');
    expect(d.subroutines).toBeGreaterThanOrEqual(7);
  });

  it('studies a 3E cartridge fully once the kind is chosen', async () => {
    const rom = romOf('3e');
    const guessed = await analyzeRom(rom, 'slices-3e.bin');
    expect(guessed.chosen).toBe(false);
    const told = await analyzeRom(rom, 'slices-3e.bin', 'bankswitch_3E');
    expect(told.chosen).toBe(true);
    expect(told.cartridgeType).toBe('bankswitch_3E');
    expect(told.look).not.toBeNull();
    expect(told.facts.join(' ')).toContain('8 slices of 2K');
  }, 30000);
});

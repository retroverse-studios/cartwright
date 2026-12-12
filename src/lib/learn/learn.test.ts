// The Learn tab's engines, tested on cartridges Cartwright builds itself and
// on a tiny hand-made one. No third-party game is needed or used.
import { describe as suite, expect, it } from 'vitest';
import { generate, spriteHeight } from '../codegen';
import { compile } from '../compile-core';
import { findColor, picture, startHeadless } from '../headless';
import { pixelValue } from '../palette';
import { defaultProject, type Project } from '../project';
import { analyzeRom } from './analyze';
import { captureLook } from './capture';
import { canDisassemble, disassemble, listingText } from './disasm';

function build(project: Project): Uint8Array {
  const result = compile(generate(project).source);
  if (!result.ok) throw new Error(result.message);
  return result.rom;
}

/** A 4K cartridge that only sets up and then waits on the TV forever. */
function tinyRom(): Uint8Array {
  const rom = new Uint8Array(4096).fill(0xff);
  rom.set([
    0x78, //       F000 Start: SEI
    0xd8, //       F001        CLD
    0xa2, 0xff, // F002        LDX #$FF
    0x9a, //       F004        TXS
    0x20, 0x10, 0xf0, // F005  JSR $F010
    0x85, 0x02, // F008 loop:  STA WSYNC
    0xad, 0x80, 0x02, // F00A  LDA SWCHA
    0x4c, 0x08, 0xf0, // F00D  JMP $F008
    0xa9, 0x3c, // F010 sub:   LDA #$3C
    0x85, 0x1b, // F012        STA GRP0
    0x60, //       F014        RTS
    0x3c, 0x7e, // F015 two bytes of picture data
  ]);
  rom.set([0x00, 0xf0, 0x00, 0xf0, 0x00, 0xf0], 4090); // vectors: all point at $F000
  return rom;
}

const rowsOf = (rows: boolean[][]) => rows.map((row) => row.map((on) => (on ? 'X' : '.')).join(''));

suite('reading a cartridge as assembly', () => {
  it('follows a small program and names the hardware it touches', () => {
    const d = disassemble(tinyRom());
    const text = listingText(d.lines);
    expect(text).toContain('F000  Start:     SEI');
    expect(text).toContain('JSR Sub_F010');
    expect(text).toMatch(/F008 {2}L_F008: {4}STA WSYNC +; wait for the start of the next TV line/);
    expect(text).toMatch(/LDA SWCHA +; joystick directions/);
    expect(text).toContain('JMP L_F008');
    expect(text).toMatch(/F010 {2}Sub_F010: {2}LDA #\$3C/);
    expect(text).toMatch(/STA GRP0 +; the 8 pixels of player 0/);
    // Bytes the program never runs are data, shown with a picture of their bits.
    expect(text).toMatch(/F015 +\.byte %00111100 +; \$3C {2}\.\.####\.\./);
    expect(text).toMatch(/\.word Start +; where the program starts/);
    expect(text).toContain('bytes of $FF (unused space)');
    expect(d.instructions).toBe(11);
    expect(d.subroutines).toBe(1);
    expect([...d.writes].sort()).toEqual(['GRP0', 'WSYNC']);
    expect([...d.reads]).toEqual(['SWCHA']);
  });

  it('accounts for every byte of a real game exactly once', () => {
    const rom = build(defaultProject());
    const d = disassemble(rom);
    expect(d.lines.reduce((n, line) => n + line.size, 0)).toBe(4096);
    // Addresses run in order with no gaps or overlaps.
    let next = 0xf000;
    for (const line of d.lines) {
      if (line.address === undefined) continue;
      expect(line.address).toBe(next);
      next += line.size;
    }
    expect(d.instructions).toBeGreaterThan(400);
    const text = listingText(d.lines);
    expect(text).toContain('STA WSYNC');
    expect(text).toContain('Start:');
  });

  it('can hide data tables, and shortens them for an AI model', () => {
    const d = disassemble(build(defaultProject()));
    const full = listingText(d.lines);
    const codeOnly = listingText(d.lines, { showData: false, compact: true });
    expect(codeOnly.length).toBeLessThan(full.length);
    expect(codeOnly).toContain('bytes of data (pictures or tables)');
    expect(codeOnly).not.toContain('.byte');
  });

  it('knows which file sizes it can read', () => {
    expect(canDisassemble(new Uint8Array(2048))).toBe(true);
    expect(canDisassemble(new Uint8Array(4096))).toBe(true);
    expect(canDisassemble(new Uint8Array(8192))).toBe(true);
    expect(canDisassemble(new Uint8Array(5000))).toBe(false);
    expect(disassemble(new Uint8Array(5000)).lines).toEqual([]);
  });

  it('lists each bank of a bank-switched cartridge', () => {
    const rom = new Uint8Array(8192);
    rom.set(tinyRom(), 0);
    rom.set(tinyRom(), 4096);
    const d = disassemble(rom);
    expect(d.banks).toBe(2);
    expect(listingText(d.lines)).toContain('Bank 2 of 2');
    expect(d.lines.reduce((n, line) => n + line.size, 0)).toBe(8192);
  });
});

suite('describing a cartridge in plain words', () => {
  it('says what the starter game uses', async () => {
    const analysis = await analyzeRom(build(defaultProject()), 'starter.bin');
    const facts = analysis.facts.join(' ');
    expect(analysis.cartridge.toLowerCase()).toContain('4k');
    expect(facts).toContain('both player sprites');
    expect(facts).toContain('the playfield');
    expect(facts).toContain('the joystick');
    expect(facts).toContain('sound');
    expect(facts).toContain('collision');
    expect(analysis.problems).toEqual([]);
  });

  it('explains what it cannot do with an odd file instead of failing', async () => {
    const analysis = await analyzeRom(new Uint8Array(5000).fill(0xea), 'odd.bin');
    expect(analysis.listing).toEqual([]);
    expect(analysis.problems.join(' ')).toContain('not a cartridge size');
  });
});

suite('seeing what a game draws', () => {
  it('finds the starter game\'s two sprites, with their colours', async () => {
    const p = defaultProject();
    const look = await captureLook(build(p), { frames: 200 });
    const want = (who: Project['player'] | Project['enemy']) =>
      rowsOf(who.sprite.rows.slice(0, spriteHeight(who.sprite.rows)));
    const found = look.sprites.map((s) => ({ rows: rowsOf(s.rows.slice(0, spriteHeight(s.rows))).join('/'), color: s.color, note: s.note }));
    expect(found).toContainEqual({ rows: want(p.player).join('/'), color: p.player.sprite.color, note: undefined });
    expect(found).toContainEqual({ rows: want(p.enemy).join('/'), color: p.enemy.sprite.color, note: undefined });
  });

  it('finds the starter game\'s background exactly', async () => {
    const p = defaultProject();
    const look = await captureLook(build(p), { frames: 200 });
    expect(look.screen).not.toBeNull();
    expect(rowsOf(look.screen!.playfield)).toEqual(rowsOf(p.playfield));
    expect(look.screen!.wallColor).toBe(p.playfieldColor);
    expect(look.screen!.backgroundColor).toBe(p.backgroundColor);
    expect(look.screen!.note).toBeUndefined();
  });

  it('finds an uneven background, not just a symmetrical one', async () => {
    const p = defaultProject();
    p.rules = [];
    p.lives = 0;
    p.playfield = p.playfield.map((row, r) => row.map((on, c) => on || (r === 2 && c > 3 && c < 9) || (r > 6 && c === 27)));
    const look = await captureLook(build(p), { frames: 200 });
    expect(rowsOf(look.screen!.playfield)).toEqual(rowsOf(p.playfield));
  });

  it('a borrowed sprite looks the same in a new game', async () => {
    // Capture from one game, put the sprite in another, and compare pixels.
    const source = defaultProject();
    const look = await captureLook(build(source), { frames: 200 });
    const ghost = look.sprites.find((s) => s.color === source.enemy.sprite.color)!;

    const mine = defaultProject();
    mine.enemy.enabled = false;
    mine.rules = [];
    mine.lives = 0;
    mine.player.sprite = { rows: ghost.rows, color: ghost.color };
    const game = await startHeadless(build(mine));
    const frame = game.runFrames(5);
    const color = pixelValue(ghost.color);
    const box = findColor(frame, color)!;
    const drawn = picture(frame, color, { x: box.minX, y: box.minY, w: 8, h: 16 }).split('\n').filter((_, i) => i % 2 === 0);
    expect(drawn).toEqual(rowsOf(source.enemy.sprite.rows.slice(0, 8)).map((row) => row.replace(/X/g, '#')));
  });

  it('copes with a program that draws nothing and never signals a frame', async () => {
    const look = await captureLook(tinyRom(), { frames: 30 });
    expect(look.screen).toBeNull();
    // The tiny program sets one row of pixels and leaves it on: not a sprite.
    expect(look.sprites).toEqual([]);
  });

  it('decodes RIOT timer registers using read/write direction and avoids dangling BIT-skip labels', async () => {
    const { lookUp } = await import('./hardware');
    expect(lookUp(0x294, true).name).toBe('TIM1T');
    expect(lookUp(0x294, false).name).toBe('INTIM');
    expect(lookUp(0x284, false).name).toBe('INTIM');
    expect(lookUp(0x284, true).name).toBe('$0284');
    expect(lookUp(0x285, false).name).toBe('TIMINT');

    // Construct a 2K ROM with a BIT $xxxx skip trick (BNE jumping into operand byte of BIT).
    const { disassemble } = await import('./disasm');
    const rom = new Uint8Array(2048);
    // $F800: BNE $F803 (+1 -> lands on byte 1 of BIT $01A9 at $F802)
    // $F802: 2C A9 01  (BIT $01A9) -> skipping to $F803 would be LDA #$01
    // $F805: 4C 00 F8  (JMP $F800)
    rom[0] = 0xd0; rom[1] = 0x01;
    rom[2] = 0x2c; rom[3] = 0xa9; rom[4] = 0x01;
    rom[5] = 0x4c; rom[6] = 0x00; rom[7] = 0xf8;
    rom[2044] = 0x00; rom[2045] = 0xf8;
    rom[2046] = 0x00; rom[2047] = 0xf8;
    const d = disassemble(rom);
    // No branch should reference an undefined L_F803 label.
    const defined = new Set(d.lines.map((l) => l.label).filter(Boolean));
    for (const line of d.lines) {
      const m = /\b(L_[0-9A-F]{4})\b/.exec(line.text);
      if (m) expect(defined.has(m[1])).toBe(true);
    }
  });
});

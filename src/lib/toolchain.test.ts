// The build step: good programs become cartridges, and broken ones come back
// with a line number and a reason instead of stopping the compiler.
import { describe, expect, it } from 'vitest';
import { measureFrames } from './compile-core';
import { BLANK, EXAMPLES } from './examples';
import { startHeadless, findColor } from './headless';
import { build, languageOf, oldDialect } from './toolchain';

const ASM = `	processor 6502
	include "vcs.h"
	include "macro.h"
	seg code
	org $f000
start
	CLEAN_START
loop
	lda #$1e
	sta COLUBK
	sta WSYNC
	jmp loop
	org $fffc
	.word start
	.word start
`;
const BAS = ' rem test\nmain\n COLUBK = $1e\n drawscreen\n goto main\n';

const problemsOf = (source: string, language: 'bas' | 'asm') => {
  const result = build(source, language);
  if (result.ok) throw new Error('Expected this program to fail, but it built.');
  return result.problems;
};

describe('assembly language', () => {
  it('builds a 4K cartridge', () => {
    const result = build(ASM, 'asm');
    expect(result.ok && result.rom.length).toBe(4096);
  });

  it('points at an instruction that does not exist', () => {
    expect(problemsOf(ASM.replace('lda #$1e', 'foo bar'), 'asm')[0]).toMatchObject({ line: 9 });
  });

  it('points at a name that is not defined', () => {
    const [problem] = problemsOf(ASM.replace('sta COLUBK', 'sta COLUBQ'), 'asm');
    expect(problem.line).toBe(10);
    expect(problem.message).toContain('COLUBQ');
  });

  it('explains a branch that is too far', () => {
    const [problem] = problemsOf(ASM.replace('jmp loop', 'ds 200\n\tbne loop'), 'asm');
    expect(problem.line).toBe(13);
    expect(problem.message).toContain('jmp');
  });

  it('says so when the result is not the size of a cartridge', () => {
    const result = build(ASM.replace('\torg $fffc\n\t.word start\n\t.word start\n', ''), 'asm');
    expect(!result.ok && result.message).toContain('size of a cartridge');
  });

  it('survives a program too big for the cartridge', () => {
    const result = build(ASM.replace('org $f000', 'org $f000\n\tds 5000'), 'asm');
    expect(!result.ok && result.message).toContain('too big');
  });

  it('still works after a failure', () => {
    build(ASM.replace('org $f000', 'org $f000\n\tds 5000'), 'asm');
    expect(build(ASM, 'asm').ok).toBe(true);
  });
});

describe('batari Basic', () => {
  it('builds, and reports the space left', () => {
    const result = build(BAS, 'bas');
    expect(result.ok && result.rom.length).toBe(4096);
    expect(result.ok && result.romBytesFree).toBeGreaterThan(2000);
  });

  it('points at a line it cannot read', () => {
    expect(problemsOf(BAS.replace(' COLUBK = $1e', ' x = = 3'), 'bas')[0].line).toBe(3);
  });

  it('explains a command that is not indented', () => {
    const [problem] = problemsOf(BAS.replace(' COLUBK = $1e', 'COLUBK = $1e'), 'bas');
    expect(problem.line).toBe(3);
    expect(problem.message).toContain('start with a space');
  });

  it('points at a goto to a label that does not exist', () => {
    const [problem] = problemsOf(BAS.replace(' COLUBK = $1e', '\n goto nowhere'), 'bas');
    expect(problem.line).toBe(4);
    expect(problem.message).toContain('nowhere');
  });

  it('points at an "if" with no "then"', () => {
    expect(problemsOf(BAS.replace(' COLUBK = $1e', ' if joy0up player0y = 3'), 'bas')[0].line).toBe(3);
  });

  it('points at a name used for two things', () => {
    const [problem] = problemsOf(' dim hits = a\n dim hits = b\n' + BAS, 'bas');
    expect(problem.message).toContain('hits');
    expect(problem.line).toBeGreaterThan(0);
  });

  it('accepts ";" comments, which the manual uses and this compiler does not know', () => {
    const source = '; a note\n ; another: with a colon\nmain\n COLUBK = $1e ; yellow\n drawscreen\n goto main\n';
    expect(oldDialect(source).split('\n')).toHaveLength(source.split('\n').length);
    expect(build(source, 'bas').ok).toBe(true);
  });

  it('leaves ";" alone inside an asm block', () => {
    expect(oldDialect(' asm\n lda #1 ; keep\nend\n')).toContain('; keep');
  });
});

describe('telling the languages apart', () => {
  it('goes by the file name', () => {
    expect(languageOf('game.bas')).toBe('bas');
    expect(languageOf('KERNEL.ASM')).toBe('asm');
    expect(languageOf('untitled')).toBe('bas');
  });
});

describe('the example programs', () => {
  it('have distinct names and something to say', () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
    for (const example of EXAMPLES) expect(example.about.length).toBeGreaterThan(20);
  });

  for (const example of EXAMPLES) {
    it(`${example.file} builds and keeps time`, async () => {
      const result = build(example.source, example.language);
      if (!result.ok) throw new Error(result.errors.join('\n'));
      const timing = await measureFrames(result.rom, 90);
      expect(timing).toMatchObject({ steady: true, shortest: 262, longest: 262 });
    });
  }

  for (const language of ['bas', 'asm'] as const) {
    it(`the empty ${language} program builds and keeps time`, async () => {
      const result = build(BLANK[language], language);
      if (!result.ok) throw new Error(result.errors.join('\n'));
      expect(await measureFrames(result.rom)).toMatchObject({ steady: true });
    });
  }

  // 0xAABBGGRR for the yellow ($1E) the sprite examples use.
  const YELLOW = 0xff54fcfc;
  for (const file of ['steer.bas', 'sprite.asm']) {
    it(`${file} moves its sprite with the joystick`, async () => {
      const example = EXAMPLES.find((e) => e.file === file)!;
      const result = build(example.source, example.language);
      if (!result.ok) throw new Error(result.errors.join('\n'));
      const game = await startHeadless(result.rom);
      const before = findColor(game.runFrames(30), YELLOW);
      game.hold('right');
      const after = findColor(game.runFrames(20), YELLOW);
      // One pixel a frame. The first frame may pass before the press is read.
      const moved = before && after ? after.minX - before.minX : -1;
      expect(moved).toBeGreaterThanOrEqual(19);
      expect(moved).toBeLessThanOrEqual(20);
    });
  }
});

describe('measuring frames', () => {
  it('notices a program that draws too many lines', async () => {
    const example = EXAMPLES.find((e) => e.file === 'rainbow.asm')!;
    const result = build(example.source.replace('ldx #192', 'ldx #200'), 'asm');
    if (!result.ok) throw new Error(result.errors.join('\n'));
    expect(await measureFrames(result.rom)).toMatchObject({ steady: false, longest: 270 });
  });

  it('reports a program that never draws a frame', async () => {
    const result = build(ASM.replace('\tsta WSYNC\n', '').replace('jmp loop', 'brk'), 'asm');
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const timing = await measureFrames(result.rom);
    expect(timing.steady).toBe(false);
  });
});

describe('the last line of a program', () => {
  it('is kept when the file does not end with a line break', async () => {
    const program = ' set romsize 8k\nmain\n gosub tick bank2\n drawscreen\n goto main\n bank 2\ntick\n a = a + 1\n return';
    const ended = build(`${program}\n`, 'bas');
    const cut = build(program, 'bas');
    if (!ended.ok || !cut.ok) throw new Error('expected both to build');
    expect(cut.rom).toEqual(ended.rom);
    // Before this was fixed the final "return" was lost and the frames came up short.
    expect(await measureFrames(cut.rom)).toMatchObject({ steady: true });
  });

  it('handles non-ASCII UTF-8 comments cleanly and maps bank 2 errors back to source lines', () => {
    const unicode = ' rem café — dash\nmain\n drawscreen\n goto main\n';
    expect(build(unicode, 'bas').ok).toBe(true);

    const bank2 = ' set romsize 8k\nmain\n gosub tick bank2\n drawscreen\n goto main\n bank 2\ntick\n goto missinglabel\n return\n';
    const res = build(bank2, 'bas');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.problems.some((p) => p.line === 8 && p.message.includes('missinglabel'))).toBe(true);
    }
  });
});

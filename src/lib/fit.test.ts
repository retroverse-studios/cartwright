import { describe, expect, it } from 'vitest';
import { aSize, cartridgeOf, nextSizeUp, setCartridge, sizeName } from './cartridge';
import { generate } from './codegen';
import { buildAndMeasure, buildToFit, measureFrames } from './compile-core';
import { BANK_EXAMPLE, measureParts, programSpace, spaceAdvice, timeAdvice } from './fit';
import { startHeadless } from './headless';
import { defaultSong, resize } from './music';
import { ACTION_TYPES, defaultProject, newAction, newRule, type ActionType, type Project, type TriggerType } from './project';
import { build } from './toolchain';

/** A table of `bytes` numbers, which takes that much cartridge space. */
function table(name: string, bytes: number): string {
  let text = ` data ${name}\n`;
  for (let i = 0; i < bytes; i += 16) text += ` ${Array.from({ length: Math.min(16, bytes - i) }, (_, k) => (i + k) & 255).join(',')}\n`;
  return `${text}end\n`;
}
const tables = (count: number, tag = 't') => Array.from({ length: count }, (_, i) => table(`${tag}${i}`, 250)).join('');

const LOOP = `
main
 COLUBK = $00 : COLUP0 = $1e
 player0x = 80 : player0y = 50
 drawscreen
 goto main
`;

/** Fills a project's tune to its full length on both channels. */
function addLongTune(project: Project) {
  project.playSong = true;
  const song = defaultSong();
  resize(song, 8);
  for (const channel of song.channels) for (let i = 0; i < channel.notes.length; i++) channel.notes[i] = { audc: 4, audf: 10 + (i % 20) };
  project.song = song;
}

function addRules(project: Project, kind: TriggerType, count: number, steps: readonly ActionType[]) {
  for (let i = 0; i < count; i++) {
    const rule = newRule(kind);
    rule.when.seconds = 2 + project.rules.length;
    rule.then = steps.filter((type) => !(kind === 'no-lives' && type === 'lose-life')).map((type) => newAction(type));
    project.rules.push(rule);
  }
}

/**
 * A game too big for 4K whose rules are spread over different moments:
 * fourteen timers set to different times, four touch rules and four fire
 * rules. The walls are not solid, which frees the memory the timers need.
 */
function bigGame(): Project {
  const project = defaultProject();
  project.lives = 4;
  project.solidWalls = false;
  project.rules = [];
  const steps = ['score', 'sound', 'enemy-random', 'player-home', 'enemy-home'] as const;
  addRules(project, 'timer', 14, steps);
  addRules(project, 'touch', 4, steps);
  addRules(project, 'fire', 4, steps);
  addLongTune(project);
  return project;
}

/** A game where every rule does everything and most of them fire in the same frame. */
function crowdedGame(rules: number): Project {
  const project = defaultProject();
  project.lives = 4;
  project.rules = [];
  const kinds = ['touch', 'fire', 'no-lives', 'touch', 'fire'] as const;
  // Steps that mostly add code once (the paces, the goal's places, the shot) are left out.
  const steps = ACTION_TYPES.filter((t) => !['enemy-faster', 'enemy-slower', 'goal-random', 'shoot'].includes(t));
  for (let i = 0; i < rules; i++) addRules(project, kinds[i % kinds.length], 1, steps);
  addLongTune(project);
  return project;
}

describe('cartridge sizes', () => {
  it('reads the size a program asks for, and assumes 4K', () => {
    expect(cartridgeOf(LOOP)).toMatchObject({ size: '4k', bytes: 4096, banks: 1, line: 0 });
    expect(cartridgeOf(` rem hello\n set romsize 16kSC\n${LOOP}`)).toMatchObject({ size: '16k', bytes: 16384, banks: 4, extraMemory: true, line: 2 });
    expect(sizeName(8192)).toBe('8K');
    expect([2048, 4096, 8192, 16384, 18432, 32768, 81920].map(aSize)).toEqual(['a 2K', 'a 4K', 'an 8K', 'a 16K', 'an 18K', 'a 32K', 'an 80K']);
    expect(nextSizeUp(4096)).toBe('8k');
    expect(nextSizeUp(16384)).toBe('32k');
    expect(nextSizeUp(32768)).toBeNull();
  });

  it('adds the size line below the opening comments', () => {
    const lines = setCartridge(` rem my game\n ; by me\n\n dim x = a\n${LOOP}`, '8k').split('\n');
    expect(lines.slice(0, 5)).toEqual([' rem my game', ' ; by me', '', ' set romsize 8k', ' dim x = a']);
  });

  it('changes a size line that is already there, keeping extra memory', () => {
    expect(setCartridge(` set romsize 8k\n${LOOP}`, '16k')).toContain(' set romsize 16k\n');
    expect(setCartridge(` set romsize 8kSC\n${LOOP}`, '16k')).toContain(' set romsize 16kSC\n');
    expect(setCartridge(` set romsize 8k\n${LOOP}`, '16k')).not.toContain('8k');
  });
});

describe('a program that is too big', () => {
  const tooBig = LOOP + tables(14);

  it('is told by how many bytes, in plain words', () => {
    const result = build(tooBig, 'bas');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe('The program is too big.');
    expect(result.tooBig).toMatchObject({ bank: 0, cartridge: 4096 });
    expect(result.tooBig!.over).toBeGreaterThan(500);
    expect(result.errors[0]).toBe(`It is ${result.tooBig!.over} bytes too big for a 4K cartridge.`);
    expect(result.errors.join(' ')).not.toMatch(/segment|org/);
  });

  it('fits once it asks for an 8K cartridge, with nothing else changed', async () => {
    const failed = build(tooBig, 'bas');
    if (failed.ok || !failed.tooBig) throw new Error('expected it not to fit');
    const advice = spaceAdvice(failed.tooBig, 'bas');
    expect(advice.grow?.to).toBe('8k');
    const result = build(setCartridge(tooBig, advice.grow!.to), 'bas');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rom.length).toBe(8192);
    expect(result.space.map((s) => s.bank)).toEqual([1, 2]);
    expect(result.romBytesFree).toBe(result.space[0].free + result.space[1].free);
    expect((await measureFrames(result.rom)).steady).toBe(true);
  });

  it('says which bank is full on a bigger cartridge', () => {
    const first = build(` set romsize 8k\n${LOOP}${tables(17)}`, 'bas');
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.tooBig).toMatchObject({ bank: 1, cartridge: 8192 });
    expect(first.errors[0]).toMatch(/^Bank 1 of the 8K cartridge is \d+ bytes too full\.$/);
    const advice = spaceAdvice(first.tooBig!, 'bas');
    expect(advice.tries[0]).toContain('bank 2');
    expect(advice.grow?.to).toBe('16k');

    const last = build(` set romsize 8k\n${LOOP} bank 2\n${tables(14)}`, 'bas');
    expect(last.ok).toBe(false);
    if (last.ok) return;
    expect(last.tooBig).toMatchObject({ bank: 2, cartridge: 8192 });
    expect(spaceAdvice(last.tooBig!, 'bas').tries[0]).toContain('earlier bank');
  });

  it('reports a full middle bank of a 16K cartridge as too big, not as a mistake on a line', () => {
    const result = build(` set romsize 16k\n${LOOP}${tables(10)} bank 2\n${tables(17, 'u')} bank 3\n bank 4\n`, 'bas');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.tooBig).toMatchObject({ bank: 2, cartridge: 16384 });
  });

  it('offers no bigger cartridge than 32K, and none for assembly', () => {
    expect(spaceAdvice({ over: 10, bank: 3, cartridge: 32768, space: [] }, 'bas').grow).toBeUndefined();
    const asm = build('\tprocessor 6502\n\torg $f000\nStart\n\tjmp Start\n\tds 5000\n\torg $fffc\n\t.word Start\n\t.word Start\n', 'asm');
    expect(asm.ok).toBe(false);
    if (asm.ok) return;
    expect(asm.tooBig).toBeDefined();
    expect(spaceAdvice(asm.tooBig!, 'asm').grow).toBeUndefined();
  });
});

describe('the advice', () => {
  it('says a bigger cartridge will not fix slow frames', () => {
    for (const language of ['bas', 'asm'] as const) expect(timeAdvice(language)[0]).toMatch(/bigger cartridge will not fix/);
  });

  it('does not suggest vblank, which the compiler Cartwright carries does not have', () => {
    expect(timeAdvice('bas').join(' ')).not.toMatch(/vblank/);
    expect(build(`${LOOP} vblank\n a = a + 1\n return\n`, 'bas').ok).toBe(false);
  });

  it('shows a two-bank example that builds, keeps time, and reaches bank 2', async () => {
    const plain = build(BANK_EXAMPLE, 'bas');
    expect(plain.ok).toBe(true);
    if (!plain.ok) return;
    expect(plain.rom.length).toBe(8192);
    expect((await measureFrames(plain.rom)).steady).toBe(true);

    // Give the bank 2 routine something to do that shows on the screen.
    const busy = build(BANK_EXAMPLE.replace(' rem the lines you moved go here', ' a = a + 1 : COLUBK = a'), 'bas');
    if (!busy.ok) throw new Error(busy.errors.join('\n'));
    const game = await startHeadless(busy.rom);
    const early = game.runFrames(30).pixels.slice();
    const later = game.runFrames(8).pixels;
    expect(later).not.toEqual(early);
    expect(game.longestFrame()).toBe(262);
  });

  it('is right that an 8kSC cartridge frees var0 to var47', async () => {
    const program = (size: string, write: boolean) => ` set romsize ${size}
 playfield:
 XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
 X..............................X
 X.....XXXX..........XXXX.......X
 X..............................X
 X..............................X
 X.....XXXX..........XXXX.......X
 X..............................X
 X..............................X
 X..............................X
 X..............................X
 XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
end
main
 COLUBK = $00 : COLUPF = $1e
${write ? ' for a = 0 to 47 : var0[a] = 170 : next' : ''}
 drawscreen
 goto main
`;
    const picture = async (size: string, write: boolean) => {
      const result = build(program(size, write), 'bas');
      if (!result.ok) throw new Error(result.errors.join('\n'));
      const game = await startHeadless(result.rom);
      const frame = game.runFrames(40);
      expect(game.longestFrame()).toBe(262);
      return frame.pixels;
    };
    const walls = await picture('4k', false);
    // On a plain cartridge those names are the walls' own memory.
    expect(await picture('4k', true)).not.toEqual(walls);
    expect(await picture('8kSC', false)).toEqual(walls);
    expect(await picture('8kSC', true)).toEqual(walls);
  });
});

describe('a Sprites, Screen and Rules game that outgrows 4K', () => {
  it('stays a 4K cartridge while it fits', () => {
    const result = buildToFit(generate(defaultProject()).source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rom.length).toBe(4096);
    expect(result.outgrew).toBeUndefined();
    expect(programSpace(result.space)?.bank).toBe(0);
  });

  it('becomes an 8K cartridge that still keeps time while it is played', async () => {
    const source = generate(bigGame()).source;
    expect(build(source, 'bas').ok).toBe(false);
    const result = buildToFit(source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rom.length).toBe(8192);
    expect(result.outgrew?.over).toBeGreaterThan(0);
    expect(programSpace(result.space)).toMatchObject({ bank: 1 });

    const game = await startHeadless(result.rom);
    game.runFrames(20);
    game.forgetFrames();
    game.hold('fire');
    game.hold('right');
    game.runFrames(120);
    game.releaseAll();
    game.hold('down');
    game.runFrames(120);
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([262, 262]);
    expect(game.sound.length).toBeGreaterThan(0);
    expect(await measureFrames(result.rom, 0, true)).toMatchObject({ steady: true });
  });

  it('is caught running long when too many rules fire at once', async () => {
    const calm = buildToFit(generate(defaultProject()).source);
    if (!calm.ok) throw new Error(calm.errors.join('\n'));
    expect(await measureFrames(calm.rom, 0, true)).toMatchObject({ steady: true });

    const crowded = buildToFit(generate(crowdedGame(16)).source);
    if (!crowded.ok) throw new Error(crowded.errors.join('\n'));
    const timing = await measureFrames(crowded.rom, 0, true);
    expect(timing.longest).toBeGreaterThan(262);
  });

  it('through the worker entry point, only grows when asked to', async () => {
    const source = generate(bigGame()).source;
    expect((await buildAndMeasure(source, 'bas')).ok).toBe(false);
    const grown = await buildAndMeasure(source, 'bas', { grow: true, measure: true });
    expect(grown.ok && grown.timing?.steady).toBe(true);
  });

  it('says what takes the room when even 8K is too small', async () => {
    const project = crowdedGame(60);
    const result = buildToFit(generate(project).source);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.tooBig).toMatchObject({ bank: 1, cartridge: 8192 });

    const parts = await measureParts(project, async (source) => build(source, 'bas'));
    expect(parts.map((p) => p.part).sort()).toEqual(['rules', 'tune']);
    expect(parts[0].bytes).toBeGreaterThanOrEqual(parts[1].bytes);
    for (const part of parts) expect(part.advice).toContain(part.bytes.toLocaleString('en'));
    // Taking both away would bring the game back under the limit.
    expect(parts[0].bytes + parts[1].bytes).toBeGreaterThan(result.tooBig!.over);
  });

  it('also measures the room taken by a title screen and extra screens', async () => {
    const project = defaultProject();
    project.title.enabled = true;
    project.moreScreens = [project.playfield.map((row) => [...row])];
    project.rules.push({
      id: 'next',
      when: { type: 'edge', seconds: 1, score: 100, edge: 'right' },
      then: [newAction('next-screen')],
    });
    const parts = await measureParts(project, async (source) => build(source, 'bas'));
    expect(parts.map((p) => p.part)).toEqual(expect.arrayContaining(['title', 'screens']));
  });
});

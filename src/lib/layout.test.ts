// A game's parts can sit in different banks of a bigger cartridge. These
// tests build one game every way Cartwright can lay it out, play each build
// with the same joystick moves, and check that they draw and sound the same.
import { describe, expect, it } from 'vitest';
import { cartridgeOf, setCartridge } from './cartridge';
import { candidates, generate } from './codegen';
import { layoutsFor, partsIn, partsOf } from './codegen/layout';
import { planProject } from './codegen/plan';
import { buildToFit, type CompileResult } from './compile-core';
import { describeLayout, partsInBank } from './fit';
import { startHeadless, NTSC_SCANLINES, type Button, type Frame } from './headless';
import { defaultSong } from './music';
import { changeDetail, defaultProject, newAction, newRule, type ActionType, type Detail, type Project, type TriggerType } from './project';
import { build } from './toolchain';

function rule(type: TriggerType, steps: ActionType[], seconds = 1) {
  const made = newRule(type);
  made.when.seconds = seconds;
  made.then = steps.map((step) => newAction(step));
  return made;
}

/** A game with every part that can move to a bank of its own. */
function fullGame(detail: Detail): Project {
  const p = defaultProject();
  p.lives = 3;
  // Solid walls take seven of the 26 variables, more than a standard game with every part has spare.
  if (detail === 'standard') p.solidWalls = false;
  p.title.enabled = true;
  p.title.picture = p.title.picture.map((row, r) => row.map((_, c) => (r + c) % 5 === 0));
  p.moreScreens = [0, 1].map((n) => p.playfield.map((row, r) => row.map((on, c) => on || (r === 4 + n * 2 && c > 8 && c < 20))));
  p.rules = [
    rule('fire', ['score', 'sound', 'next-screen']),
    rule('timer', ['score'], 1),
    rule('touch', ['lose-life', 'player-home', 'sound']),
    rule('no-lives', ['game-over']),
  ];
  p.playSong = true;
  const song = defaultSong();
  song.channels.forEach((channel, n) => channel.notes.forEach((_, i) => (channel.notes[i] = i % (2 + n) === 0 ? { audc: 4, audf: 8 + (i % 16) } : null)));
  p.song = song;
  return detail === 'fine' ? changeDetail(p, 'fine') : p;
}

/** Through the title screen's menu, into the game, then steering and pressing fire. */
const SCRIPT: [number, Button[]][] = [
  [30, []],
  [8, ['down']],
  [8, []],
  [8, ['right']],
  [8, []],
  [6, ['fire']],
  [30, []],
  [40, ['right']],
  [6, ['fire']],
  [40, ['down']],
  [6, ['fire']],
  [60, ['left']],
  [6, ['fire']],
  [60, ['up']],
  [80, []],
];

/**
 * A frame as one number per TV line, without the plain lines above and below
 * the picture. batari Basic starts the picture two lines lower on a 16K or 32K
 * cartridge than on an 8K one, so the lines are compared from where it starts.
 */
function pictureOf(frame: Frame): string {
  const rows: number[] = [];
  for (let y = 0; y < frame.height; y++) {
    let sum = 0;
    for (let x = 0; x < frame.width; x++) sum = (Math.imul(sum, 31) + frame.pixels[y * frame.width + x]) | 0;
    rows.push(sum);
  }
  let top = 0;
  while (top < rows.length - 1 && rows[top + 1] === rows[0]) top++;
  let bottom = rows.length - 1;
  while (bottom > top && rows[bottom - 1] === rows[rows.length - 1]) bottom--;
  return rows.slice(top, bottom + 1).join(',');
}

/** Plays the script and returns what was seen and heard. */
async function playThrough(rom: Uint8Array) {
  const game = await startHeadless(rom);
  game.runFrames(20);
  game.forgetFrames();
  const seen: string[] = [];
  for (const [frames, buttons] of SCRIPT) {
    game.releaseAll();
    for (const button of buttons) game.hold(button);
    seen.push(pictureOf(game.runFrames(frames)));
  }
  // What was sent to the sound chip, in order. The frame each arrived on is left out: a call into
  // another bank takes about a TV line longer, which can carry a write past the emulator's count.
  const heard = game.sound.filter((s) => s.frame > 20).map((s) => `${s.register}=${s.value}`);
  return { seen, heard, shortest: game.shortestFrame(), longest: game.longestFrame() };
}

describe('where the parts of a game go', () => {
  it('offers 4K first, then bigger cartridges with the parts spread out', () => {
    const layouts = layoutsFor(planProject(fullGame('standard')));
    expect(layouts.map((l) => l.size)).toEqual(['4k', '8k', '8k', '16k', '32k']);
    expect(layouts[1].banks).toEqual({});
    expect(layouts[2].banks).toEqual({ title: 2, tune: 2, screens: 2 });
    expect(layouts[3].banks).toEqual({ title: 2, tune: 3, rules: 3, screens: 4 });
    expect(layouts[4].banks).toEqual({ title: 2, tune: 3, screens: 4, rules: 5 });
  });

  it('never offers 4K for the fine background, which needs the memory chip', () => {
    const layouts = layoutsFor(planProject(fullGame('fine')));
    expect(layouts.map((l) => l.size)).toEqual(['8k', '8k', '16k', '32k']);
  });

  it('offers nothing past 8K to a game with no parts to move', () => {
    const p = defaultProject();
    p.rules = [];
    expect(layoutsFor(planProject(p)).map((l) => l.size)).toEqual(['4k', '8k']);
    const withRules = defaultProject();
    const layouts = layoutsFor(planProject(withRules));
    expect(layouts.map((l) => l.size)).toEqual(['4k', '8k', '16k']);
    expect(layouts[2].banks).toEqual({ rules: 2 });
  });

  it('uses the banks in order, with none left out', () => {
    for (const detail of ['standard', 'fine'] as const) {
      const p = fullGame(detail);
      p.title.enabled = false;
      for (const layout of layoutsFor(planProject(p))) {
        const used = [...new Set(Object.values(layout.banks))].sort();
        expect(used).toEqual(used.map((_, i) => i + 2));
      }
    }
  });

  it('says which parts share a bank', () => {
    const plan = planProject(fullGame('standard'));
    const [, , , sixteen] = layoutsFor(plan);
    expect(partsIn(sixteen, 3, partsOf(plan))).toEqual(['tune', 'rules']);
    expect(partsIn(sixteen, 1, partsOf(plan))).toEqual([]);
  });

  it('writes the same program as before when nothing moves', () => {
    const p = fullGame('standard');
    expect(candidates(p)[0].source).toBe(generate(p).source);
    expect(generate(p).source).not.toMatch(/\bbank ?\d/);
    expect(generate(p).source).not.toContain('set romsize');
  });
});

for (const detail of ['standard', 'fine'] as const) {
  describe(`a ${detail} game laid out every way`, () => {
    const built = candidates(fullGame(detail)).map((c) => ({ ...c, result: build(c.source, 'bas') }));

    it('builds as a 16K and a 32K cartridge, and as 8K when it is small enough', () => {
      // The fine game with every part is too big for 8K however it is laid out.
      for (const b of built.filter((x) => (detail === 'fine' ? x.layout.size !== '8k' : x.layout.size !== '4k'))) {
        expect(b.result.ok, `${b.layout.size} ${JSON.stringify(b.layout.banks)}: ${b.result.ok ? '' : b.result.errors.join(' ')}`).toBe(true);
        if (b.result.ok) expect(b.result.rom.length).toBe({ '4k': 4096, '8k': 8192, '16k': 16384, '32k': 32768 }[b.layout.size]);
      }
    });

    it('leaves more room in bank 1 each time a part moves out', () => {
      const free = built
        .filter((b) => b.layout.size !== '4k')
        .map((b) => (b.result.ok ? b.result.space : (b.result.tooBig?.space ?? [])).find((s) => s.bank === 1)?.free ?? 0);
      // All in bank 1, then the title, tune and screens out.
      expect(free[1]).toBeGreaterThan(free[0] + 1000);
      // With everything moved out, most of bank 1's 4,000 bytes are empty.
      expect(free[free.length - 1]).toBeGreaterThan(2000);
    });

    it('plays the same in every layout, and keeps time', async () => {
      const runs = [];
      for (const b of built) {
        if (!b.result.ok) continue;
        runs.push({ layout: b.layout, ...(await playThrough(b.result.rom)) });
      }
      expect(runs.length).toBeGreaterThanOrEqual(detail === 'fine' ? 2 : 4);
      for (const run of runs) {
        const name = `${run.layout.size} ${JSON.stringify(run.layout.banks)}`;
        expect(run.shortest, name).toBe(NTSC_SCANLINES);
        expect(run.longest, name).toBe(NTSC_SCANLINES);
        expect(run.seen, name).toEqual(runs[0].seen);
        // A bigger cartridge takes a few frames more or fewer to start, so the tune on the title
        // screen is at a different step when the script begins. Once fire starts a game the
        // tune starts again, and from there every build must send the same things in order.
        const middle = runs[0].heard.slice(900, 1900).join(' ');
        expect(run.heard.join(' ').includes(middle), `${name} sounds the same`).toBe(true);
      }
      expect(runs[0].heard.length).toBeGreaterThan(2000);
      // The script really did leave the title screen and change what is drawn.
      expect(new Set(runs[0].seen).size).toBeGreaterThan(5);
      expect(runs[0].heard.length).toBeGreaterThan(20);
    });
  });
}

describe('building the first cartridge a game fits', () => {
  it('reports which program was built and what it outgrew', () => {
    const p = fullGame('standard');
    for (let i = 0; i < 30; i++) p.rules.push(rule(i % 2 ? 'fire' : 'touch', ['score', 'sound', 'player-home', 'enemy-home', 'flash']));
    const all = candidates(p);
    const result: CompileResult = buildToFit(
      all[0].source,
      all.slice(1).map((c) => c.source),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Too big for 8K with everything in bank 1, so parts had to move.
    expect(result.choice).toBeGreaterThanOrEqual(2);
    expect(result.outgrew?.cartridge).toBe(4096);
    expect(result.rom.length).toBeGreaterThanOrEqual(8192);
  });

  it('stops at a mistake that a bigger cartridge would not mend', () => {
    const result = buildToFit(' goto nowhere\n', [' set romsize 8k\n goto nowhere\n']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.tooBig).toBeUndefined();
  });

  it('gives the last failure when nothing fits', () => {
    const table = (name: string) => ` data ${name}\n${Array.from({ length: 16 }, () => ` ${Array.from({ length: 16 }, (_, k) => k).join(',')}`).join('\n')}\nend\n`;
    const huge = `main\n drawscreen\n goto main\n${Array.from({ length: 18 }, (_, i) => table(`t${i}`)).join('')}`;
    const result = buildToFit(huge, [` set romsize 8k\n${huge}`, ` set romsize 16k\n${huge}`]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.choice).toBe(2);
    expect(result.tooBig).toMatchObject({ bank: 1, cartridge: 16384 });
  });
});

describe('saying where the parts went', () => {
  it('names each bank and what is in it', () => {
    expect(describeLayout({ size: '4k', banks: {} })).toBe('');
    expect(describeLayout({ size: '8k', banks: { title: 2, tune: 2, screens: 2 } })).toBe('The title screen, the tune and the extra screens are in bank 2.');
    expect(describeLayout({ size: '16k', banks: { title: 2, tune: 3, rules: 3, screens: 4 } })).toBe(
      'The title screen is in bank 2. The tune and the rules are in bank 3. The extra screens are in bank 4.',
    );
    expect(describeLayout({ size: '16k', banks: { rules: 2 } })).toBe('The rules are in bank 2.');
  });

  it('lists what a full bank holds', () => {
    const layout = { size: '16k' as const, banks: { title: 2, tune: 3, rules: 3, screens: 4 } };
    const has = ['title', 'tune', 'screens', 'rules'] as const;
    expect(partsInBank(layout, 3, [...has])).toEqual(['tune', 'rules']);
    expect(partsInBank(layout, 1, [...has])).toEqual([]);
    // Bank 0 is how a cartridge with no banks reports itself: everything is together.
    expect(partsInBank({ size: '4k', banks: {} }, 0, [...has])).toEqual(['title', 'tune', 'screens', 'rules']);
  });
});

describe('the cartridge setting for batari Basic', () => {
  const LOOP = 'main\n drawscreen\n goto main\n';

  it('adds and removes the Superchip', () => {
    expect(setCartridge(LOOP, '8k', true)).toContain(' set romsize 8kSC\n');
    expect(setCartridge(' set romsize 8kSC\n' + LOOP, '8k', false)).toContain(' set romsize 8k\n');
    expect(cartridgeOf(setCartridge(LOOP, '16k', true))).toMatchObject({ size: '16k', extraMemory: true });
  });

  it('never puts a Superchip on a 4K cartridge, which cannot carry one', () => {
    expect(setCartridge(' set romsize 8kSC\n' + LOOP, '4k', true)).toContain(' set romsize 4k\n');
  });
});

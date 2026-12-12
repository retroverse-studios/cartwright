// The fine background: 31 rows on an 8K Superchip cartridge.
import { describe, expect, it } from 'vitest';
import { generate, spriteHitsWall, yMaxFor } from './codegen';
import { compile } from './compile-core';
import { findColor, startHeadless, NTSC_SCANLINES, type HeadlessGame } from './headless';
import { pixelValue } from './palette';
import { changeDetail, defaultProject, emptyRows, geometry, newAction, PLAYFIELD_WIDTH, regrid, type Project } from './project';
import { normalize } from './storage';
import { namePicture } from './title';

async function play(project: Project): Promise<{ game: HeadlessGame; rom: Uint8Array }> {
  const result = compile(generate(project).source);
  if (!result.ok) throw new Error(`${result.message}\n${result.errors.join('\n')}`);
  return { game: await startHeadless(result.rom), rom: result.rom };
}

const WALL = 0x84;

describe('changing the detail', () => {
  it('copies each fine row from the standard row under it, and comes back unchanged', () => {
    const p = defaultProject();
    const fine = changeDetail(p, 'fine');
    const { rows, unit } = geometry('fine');
    expect(fine.playfield).toHaveLength(rows);
    for (let r = 0; r < rows; r++) {
      const under = p.playfield[Math.floor(((r + 0.5) * unit) / 8)] ?? p.playfield[0].map(() => false);
      expect(fine.playfield[r], `row ${r}`).toEqual(under);
    }
    expect(fine.title.picture).toHaveLength(geometry('fine').rows - 6);
    expect(changeDetail(fine, 'standard').playfield).toEqual(p.playfield);
  });

  it('keeps a block that was in either of two merged rows', () => {
    const fine = emptyRows(PLAYFIELD_WIDTH, geometry('fine').rows);
    fine[3][5] = true;
    expect(regrid(fine, 'fine', 'standard', 11)[1][5]).toBe(true);
  });

  it('survives saving and loading', () => {
    const fine = changeDetail(defaultProject(), 'fine');
    const loaded = normalize(JSON.parse(JSON.stringify(fine)));
    expect(loaded.detail).toBe('fine');
    expect(loaded.playfield).toEqual(fine.playfield);
    // Old files have no detail, and stay standard.
    const old = JSON.parse(JSON.stringify(defaultProject()));
    delete old.detail;
    expect(normalize(old).detail).toBe('standard');
  });

  it('puts sprites in the same place at either detail', () => {
    const p = defaultProject();
    const fine = changeDetail(p, 'fine');
    for (const [x, y] of [[33, 48], [60, 20], [121, 80]]) {
      expect(spriteHitsWall(fine.playfield, x, y, 8, geometry('fine').unit), `${x},${y}`).toBe(spriteHitsWall(p.playfield, x, y, 8));
    }
    expect(yMaxFor('fine')).toBeGreaterThanOrEqual(yMaxFor('standard'));
  });
});

describe('a fine cartridge', () => {
  it('builds as 8K with a Superchip and keeps perfect time', async () => {
    const p = changeDetail(defaultProject(), 'fine');
    const source = generate(p).source;
    expect(source).toMatch(/set romsize 8kSC/);
    const { game, rom } = await play(p);
    expect(rom.length).toBe(8192);
    game.hold('right');
    game.runFrames(120);
    game.releaseAll();
    game.hold('fire');
    game.runFrames(60);
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);
  });

  it('draws rows 3/8 as tall as the standard background', async () => {
    const bar = (detail: 'standard' | 'fine') => {
      const p = defaultProject();
      p.detail = detail;
      p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry(detail).rows);
      p.playfield[2] = p.playfield[2].map(() => true);
      p.enemy.enabled = false;
      p.rules = [];
      p.lives = 0;
      return p;
    };
    const height = async (detail: 'standard' | 'fine') => {
      const { game } = await play(bar(detail));
      const box = findColor(game.runFrames(10), pixelValue(WALL))!;
      return box.maxY - box.minY + 1;
    };
    const standard = await height('standard');
    const fine = await height('fine');
    expect(fine / standard).toBeCloseTo(3 / 8, 1);
  });

  it('stops the player at a thin wall', async () => {
    const p = changeDetail(defaultProject(), 'fine');
    p.enemy.enabled = false;
    p.rules = [];
    p.lives = 0;
    p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry('fine').rows);
    // One fine row across the screen, below the player.
    p.playfield[18] = p.playfield[18].map(() => true);
    p.player.startX = 60;
    p.player.startY = 30;
    const { game } = await play(p);
    const player = pixelValue(p.player.sprite.color);
    game.hold('down');
    const frame = game.runFrames(120);
    const wall = findColor(frame, pixelValue(WALL))!;
    const me = findColor(frame, player)!;
    // The sprite's last TV line can meet the wall's first, as on the standard background.
    expect(me.maxY).toBeLessThanOrEqual(wall.minY);
    expect(me.maxY).toBeGreaterThan(wall.minY - 4);
  });

  it('has room for more than 26 variables', async () => {
    const p = changeDetail(defaultProject(), 'fine');
    // Each timer rule needs its own byte.
    for (let i = 0; i < 20; i++) p.rules.push({ id: `t${i}`, when: { type: 'timer', seconds: 2 + i, score: 100, edge: 'top' }, then: [newAction('score')] });
    expect(() => generate({ ...p, detail: 'standard', playfield: defaultProject().playfield, title: defaultProject().title })).toThrow(/fine background/);
    const code = generate(p);
    expect(code.variablesTotal).toBe(74);
    expect(code.variablesUsed).toBeGreaterThan(26);
    expect(code.source).toMatch(/dim \w+ = var\d+/);
    const { game } = await play(p);
    game.runFrames(200);
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);
  });

  it('shows a title screen with smaller words', async () => {
    const p = changeDetail(defaultProject(), 'fine');
    p.title.enabled = true;
    p.title.backgroundColor = 0x80;
    p.title.picture = namePicture('GHOST', 'fine').rows;
    const { game } = await play(p);
    const first = game.runFrames(30);
    expect(findColor(first, pixelValue(0x80))).not.toBeNull();
    game.hold('fire');
    game.runFrames(5);
    game.releaseAll();
    expect(findColor(game.runFrames(20), pixelValue(WALL))).not.toBeNull();
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);
  });
});

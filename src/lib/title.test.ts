// The title screen: what its words look like, and that the menu works in a real cartridge.
import { describe, expect, it } from 'vitest';
import { generate } from './codegen';
import { compile } from './compile-core';
import { findColor, picture, startHeadless, NTSC_SCANLINES, type HeadlessGame } from './headless';
import { pixelValue } from './palette';
import { defaultProject, newAction, PLAYFIELD_WIDTH, type Project } from './project';
import { menuLines, namePicture, textRows, textWidth } from './title';

const TITLE_COLOR = 0x1e;
const TITLE_BACKGROUND = 0x80;

/** The starter game with a title screen in front of it. */
function titled(change: (p: Project) => void = () => {}): Project {
  const p = defaultProject();
  p.title.enabled = true;
  p.title.color = TITLE_COLOR;
  p.title.backgroundColor = TITLE_BACKGROUND;
  p.title.picture = namePicture('GHOST').rows;
  change(p);
  return p;
}

async function play(project: Project): Promise<HeadlessGame> {
  const result = compile(generate(project).source);
  if (!result.ok) throw new Error(`${result.message}\n${result.errors.join('\n')}`);
  return startHeadless(result.rom);
}

/** Press a button for a few frames, let go, and let the game settle. */
function tap(game: HeadlessGame, button: Parameters<HeadlessGame['hold']>[0]) {
  game.hold(button);
  game.runFrames(4);
  game.hold(button, false);
  return game.runFrames(6);
}

const titleColour = pixelValue(TITLE_COLOR);
const words = (game: HeadlessGame) => picture(game.runFrames(1), titleColour);

describe('title screen words', () => {
  it('fits every word the menu can show', () => {
    const all = menuLines({ difficulty: true, sound: true, music: true }).flatMap((line) => line.values);
    for (const word of all) {
      expect(textWidth(word), word).toBeLessThanOrEqual(PLAYFIELD_WIDTH);
      expect(textRows(word), word).not.toBeNull();
    }
  });

  it('writes a name that fits, and shortens one that does not', () => {
    expect(namePicture('Ghost').cut).toBe(false);
    expect(namePicture('Ghost').rows.flat().some(Boolean)).toBe(true);
    const long = namePicture('An extremely long name for a game');
    expect(long.cut).toBe(true);
    expect(long.rows.every((row) => row.length === PLAYFIELD_WIDTH)).toBe(true);
  });

  it('offers only the settings that would change something', () => {
    // The starter ghost chases, and the starter game makes sounds but plays no tune.
    const source = generate(titled()).source;
    expect(source).toContain('EASY');
    expect(source).toContain('SOUND OFF');
    expect(source).not.toContain('MUSIC OFF');
    const still = generate(titled((p) => (p.enemy.behavior = 'still')));
    expect(still.source).not.toContain('EASY');
    expect(still.warnings.join(' ')).toMatch(/Easy, Medium and Hard/);
  });
});

describe('a cartridge with a title screen', () => {
  it('opens on the title, and fire starts the game', async () => {
    const game = await play(titled((p) => (p.name = 'Title then game')));
    const first = game.runFrames(60);
    expect(findColor(first, pixelValue(TITLE_BACKGROUND))).not.toBeNull();
    expect(findColor(first, titleColour)).not.toBeNull();
    // The game's walls are not up yet.
    expect(findColor(first, pixelValue(0x84))).toBeNull();

    tap(game, 'fire');
    const playing = game.runFrames(30);
    expect(findColor(playing, pixelValue(0x84)), 'the game background').not.toBeNull();
    expect(findColor(playing, pixelValue(TITLE_BACKGROUND))).toBeNull();
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);
  });

  it('moves through the menu one push at a time', async () => {
    const game = await play(titled((p) => (p.name = 'Menu')));
    game.runFrames(30);
    const start = words(game);
    // Holding the stick down moves one line, however long it is held.
    game.hold('down');
    game.runFrames(30);
    game.hold('down', false);
    const difficulty = words(game);
    expect(difficulty).not.toBe(start);
    const sound = (tap(game, 'down'), words(game));
    expect(sound).not.toBe(difficulty);
    // Down again wraps round to Start; up goes back.
    expect((tap(game, 'down'), words(game))).toBe(start);
    expect((tap(game, 'up'), words(game))).toBe(sound);
    expect((tap(game, 'up'), words(game))).toBe(difficulty);
    // Right and left change the setting and come back to it.
    const hard = (tap(game, 'right'), words(game));
    expect(hard).not.toBe(difficulty);
    expect((tap(game, 'left'), words(game))).toBe(difficulty);
    expect((tap(game, 'left'), words(game))).not.toBe(difficulty);
    expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);
  });

  it('makes the second sprite faster on Hard than on Easy', async () => {
    const moved = async (pushes: 'left' | 'right') => {
      const p = titled((q) => {
        q.name = `Pace ${pushes}`;
        q.enemy.behavior = 'patrol-h';
        q.enemy.pace = 'medium';
        q.solidWalls = false;
        q.rules = [];
        q.lives = 0;
      });
      const game = await play(p);
      game.runFrames(20);
      tap(game, 'down');
      tap(game, pushes);
      tap(game, 'fire');
      const ghost = pixelValue(p.enemy.sprite.color);
      const before = findColor(game.runFrames(1), ghost)!;
      const after = findColor(game.runFrames(16), ghost)!;
      return Math.abs(after.minX - before.minX);
    };
    const easy = await moved('left');
    const hard = await moved('right');
    expect(easy).toBeGreaterThan(0);
    expect(hard).toBeGreaterThan(easy * 2);
  });

  it('keeps quiet when the sound is switched off', async () => {
    const p = titled((q) => {
      q.name = 'Quiet';
      q.rules = [{ id: 'zap', when: { type: 'fire', seconds: 1, score: 100, edge: 'top' as const }, then: [{ ...newAction('sound'), sound: 'zap' }] }];
      q.lives = 0;
    });
    const loud = async (soundOff: boolean) => {
      const game = await play(p);
      game.runFrames(20);
      if (soundOff) {
        tap(game, 'down');
        tap(game, 'down');
        tap(game, 'right');
      }
      tap(game, 'fire');
      game.runFrames(20);
      const from = game.sound.length;
      tap(game, 'fire');
      game.runFrames(10);
      return game.sound.slice(from).some((w) => w.register === 'AUDV0' && w.value > 0);
    };
    expect(await loud(false)).toBe(true);
    expect(await loud(true)).toBe(false);
  });

  it('goes back to the title when the game ends', async () => {
    const p = titled((q) => {
      q.name = 'Ends';
      q.lives = 0;
      q.enemy.behavior = 'still';
      q.rules = [{ id: 'end', when: { type: 'timer', seconds: 1, score: 100, edge: 'top' as const }, then: [newAction('game-over')] }];
    });
    const game = await play(p);
    game.runFrames(20);
    tap(game, 'fire');
    // One second of play, the pause after the game ends, then fire.
    game.runFrames(60 + 50);
    tap(game, 'fire');
    const back = game.runFrames(10);
    expect(findColor(back, pixelValue(TITLE_BACKGROUND))).not.toBeNull();
  });

  it('does not trigger a fire rule on frame 1 from the fire press that started the game', async () => {
    const p = titled((q) => {
      q.name = 'No phantom fire';
      q.lives = 0;
      q.rules = [{ id: 'zap', when: { type: 'fire', seconds: 1, score: 100, edge: 'top' as const }, then: [{ ...newAction('sound'), sound: 'zap' }] }];
    });
    const game = await play(p);
    game.runFrames(20);
    const before = game.sound.length;
    game.hold('fire');
    game.runFrames(10);
    game.hold('fire', false);
    game.runFrames(10);
    expect(game.sound.slice(before).some((w) => w.register === 'AUDV0' && w.value > 0)).toBe(false);
    // A fresh press after release does trigger the fire rule.
    const beforeReal = game.sound.length;
    tap(game, 'fire');
    expect(game.sound.slice(beforeReal).some((w) => w.register === 'AUDV0' && w.value > 0)).toBe(true);
  });
});

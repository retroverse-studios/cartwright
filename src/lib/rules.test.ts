// The newer rule cards, played in a real cartridge: the score reaching a
// number, bumping into a wall, reaching an edge or the goal, gaining a life,
// a flash, moving the goal and changing the second sprite's pace.
import { describe, expect, it } from 'vitest';
import { generate } from './codegen';
import { compile } from './compile-core';
import { findColor, startHeadless, NTSC_SCANLINES, type HeadlessGame } from './headless';
import { designToProject, projectToDesign } from './design';
import { pixelValue } from './palette';
import { normalize } from './storage';
import {
  changeDetail,
  defaultProject,
  emptyRows,
  geometry,
  newAction,
  PLAYFIELD_WIDTH,
  type Action,
  type ActionType,
  type Edge,
  type Project,
  type Rule,
  type TriggerType,
} from './project';

async function play(project: Project): Promise<HeadlessGame> {
  const result = compile(generate(project).source);
  if (!result.ok) throw new Error(`${result.message}\n${result.errors.join('\n')}`);
  return startHeadless(result.rom);
}

const act = (type: ActionType, extra: Partial<Action> = {}): Action => ({ ...newAction(type), ...extra });
const rule = (type: TriggerType, then: Action[], when: Partial<Rule['when']> = {}): Rule => ({
  id: `${type}-${Math.random()}`,
  when: { type, seconds: 1, score: 100, edge: 'top', ...when },
  then,
});

/** An open room with just the player, and the score drawn in a colour of its own. */
function room(): Project {
  const p = defaultProject();
  p.enemy.enabled = false;
  p.rules = [];
  p.lives = 0;
  p.scoreColor = 0x46;
  p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry('standard').rows);
  p.solidWalls = false;
  p.player.startX = 60;
  p.player.startY = 50;
  return p;
}

/** How many sounds the rules have started: each one sets the tone register. */
const soundsStarted = (game: HeadlessGame) => game.sound.filter((w) => w.register === 'AUDC0').length;

const keptTime = (game: HeadlessGame) => expect([game.shortestFrame(), game.longestFrame()]).toEqual([NTSC_SCANLINES, NTSC_SCANLINES]);

describe('when the score reaches a number', () => {
  it('runs once, when it gets there', async () => {
    const p = room();
    p.rules = [rule('timer', [act('score', { points: 10 })]), rule('score', [act('sound', { sound: 'zap' })], { score: 30 })];
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    // 10 a second: 30 after three seconds.
    game.runFrames(150);
    expect(soundsStarted(game) - start).toBe(0);
    game.runFrames(60);
    expect(soundsStarted(game) - start).toBe(1);
    game.runFrames(300);
    expect(soundsStarted(game) - start).toBe(1);
    keptTime(game);
  });

  it('compares all six digits', () => {
    const p = room();
    p.rules = [rule('timer', [act('score', { points: 100 })]), rule('score', [act('flash')], { score: 2500 })];
    const source = generate(p).source;
    expect(source).toContain('if scorehigh > $00');
    expect(source).toContain('if scoremiddle > $25');
    expect(source).toContain('if scorelow < $00');
  });

  it('is left out, with a warning, when nothing scores', () => {
    const p = room();
    p.rules = [rule('score', [act('flash')], { score: 30 })];
    expect(generate(p).warnings.join(' ')).toMatch(/no rule adds to the score/);
  });
});

describe('when the player bumps into a wall', () => {
  it('runs once for each bump, not while pushing', async () => {
    const p = room();
    p.solidWalls = true;
    // A wall a few blocks to the right of the player.
    p.playfield.forEach((row) => (row[20] = true));
    p.rules = [rule('wall', [act('sound', { sound: 'boom' })])];
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    game.hold('right');
    game.runFrames(120);
    expect(soundsStarted(game) - start).toBe(1);
    game.releaseAll();
    game.hold('left');
    game.runFrames(10);
    game.releaseAll();
    game.hold('right');
    game.runFrames(40);
    expect(soundsStarted(game) - start).toBe(2);
    keptTime(game);
  });

  it('needs solid walls', () => {
    const p = room();
    p.rules = [rule('wall', [act('flash')])];
    expect(generate(p).warnings.join(' ')).toMatch(/walls are not solid/);
  });
});

describe('when the player reaches an edge', () => {
  for (const [edge, stick] of [['top', 'up'], ['left', 'left']] as [Edge, 'up' | 'left'][]) {
    it(`runs each time the player gets to the ${edge}`, async () => {
      const p = room();
      p.rules = [rule('edge', [act('sound', { sound: 'coin' }), act('player-home')], { edge })];
      const game = await play(p);
      game.hold(stick);
      // Sent home each time, so holding the stick crosses again and again.
      game.runFrames(400);
      expect(soundsStarted(game)).toBeGreaterThanOrEqual(2);
      keptTime(game);
    });
  }
});

describe('new steps', () => {
  it('gain a life adds a bar beside the score', async () => {
    const p = room();
    p.lives = 1;
    p.rules = [rule('fire', [act('gain-life')]), rule('no-lives', [act('game-over')]), rule('timer', [act('lose-life')], { seconds: 60 })];
    const game = await play(p);
    const bars = (g: HeadlessGame) => findColor(g.runFrames(1), pixelValue(p.scoreColor));
    const before = bars(game)!;
    game.hold('fire');
    game.runFrames(4);
    game.releaseAll();
    const after = bars(game)!;
    expect(after.count).toBeGreaterThan(before.count);
    keptTime(game);
  });

  it('flash turns the background white for a moment', async () => {
    const p = room();
    p.backgroundColor = 0x00;
    p.rules = [rule('fire', [act('flash')])];
    const game = await play(p);
    const white = pixelValue(0x0e);
    const wide = (g: HeadlessGame) => (findColor(g.runFrames(1), white)?.count ?? 0) > 10_000;
    expect(wide(game)).toBe(false);
    game.hold('fire');
    // Measured: the press is read, the step runs, and the third picture is white.
    game.runFrames(2);
    expect(wide(game)).toBe(true);
    game.releaseAll();
    game.runFrames(10);
    expect(wide(game)).toBe(false);
  });
});

describe('when the player reaches the goal', () => {
  for (const detail of ['standard', 'fine'] as const) {
    it(`runs once per touch, and the goal can move (${detail} background)`, async () => {
      const p = room();
      p.detail = detail;
      p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry(detail).rows);
      p.goal = { x: 100, y: 50 };
      p.rules = [rule('place', [act('sound', { sound: 'coin' }), act('goal-random')])];
      const source = generate(p).source;
      expect(source).toContain('collision(player0,ball)');
      const game = await play(p);
      const start = soundsStarted(game.runFrames(1) && game);
      // The goal is 40 pixels to the right of the player, on the same rows.
      game.hold('right');
      game.runFrames(60);
      game.releaseAll();
      game.runFrames(30);
      expect(soundsStarted(game) - start).toBe(1);
      keptTime(game);
    });
  }

  it('is drawn only when a rule uses it', () => {
    const p = room();
    expect(generate(p).source).not.toContain('ballheight');
    p.rules = [rule('fire', [act('goal-random')])];
    expect(generate(p).source).toContain('ballheight');
  });

  it('keeps its place when saved and loaded', () => {
    const p = room();
    p.goal = { x: 77, y: 33 };
    expect(normalize(JSON.parse(JSON.stringify(p))).goal).toEqual({ x: 77, y: 33 });
  });
});

describe('faster and slower', () => {
  it('change the pace a step at a time, within the five paces', async () => {
    const p = room();
    p.enemy.enabled = true;
    p.enemy.behavior = 'patrol-h';
    p.enemy.pace = 'medium';
    p.rules = [rule('fire', [act('enemy-faster')])];
    const game = await play(p);
    const colour = pixelValue(p.enemy.sprite.color);
    // How far the second sprite travels in 12 frames, adding up each frame's
    // step so a bounce off the edge does not cancel out.
    const travel = () => {
      let total = 0;
      let x = findColor(game.runFrames(1), colour)!.minX;
      for (let i = 0; i < 12; i++) {
        const next = findColor(game.runFrames(1), colour)!.minX;
        total += Math.abs(next - x);
        x = next;
      }
      return total;
    };
    game.runFrames(5);
    const medium = travel();
    for (let i = 0; i < 3; i++) {
      game.hold('fire');
      game.runFrames(3);
      game.releaseAll();
      game.runFrames(3);
    }
    const dash = travel();
    expect(dash).toBeGreaterThan(medium * 2);
    keptTime(game);
  });

  it('are skipped, with a warning, when the second sprite stands still', () => {
    const p = room();
    p.enemy.enabled = true;
    p.enemy.behavior = 'still';
    p.rules = [rule('fire', [act('enemy-slower')])];
    const out = generate(p);
    expect(out.warnings.join(' ')).toMatch(/does not move by itself/);
    expect(out.source).not.toContain('pacenow');
  });
});

describe('shooting', () => {
  /** The player on the left, the second sprite standing still on the right. */
  const range = (detail: 'standard' | 'fine' = 'standard') => {
    const p = room();
    p.detail = detail;
    p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry(detail).rows);
    p.player.startX = 40;
    p.enemy.enabled = true;
    p.enemy.behavior = 'still';
    p.enemy.startX = 110;
    p.enemy.startY = 50;
    p.rules = [rule('fire', [act('shoot')]), rule('shot', [act('sound', { sound: 'zap' }), act('enemy-home')])];
    return p;
  };
  const shoot = (game: HeadlessGame) => {
    game.hold('fire');
    game.runFrames(3);
    game.releaseAll();
    game.runFrames(60);
  };

  for (const detail of ['standard', 'fine'] as const) {
    it(`a shot that hits runs the rule once (${detail} background)`, async () => {
      const game = await play(range(detail));
      const start = soundsStarted(game.runFrames(1) && game);
      shoot(game);
      expect(soundsStarted(game) - start).toBe(1);
      shoot(game);
      expect(soundsStarted(game) - start).toBe(2);
      keptTime(game);
    });
  }

  it('a solid wall stops the shot', async () => {
    const p = range();
    p.solidWalls = true;
    p.playfield.forEach((row) => (row[18] = true));
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    shoot(game);
    expect(soundsStarted(game) - start).toBe(0);
  });

  it('flies the way the player last moved', async () => {
    const p = range();
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    game.hold('left');
    game.runFrames(2);
    game.releaseAll();
    shoot(game);
    expect(soundsStarted(game) - start).toBe(0);
  });

  it('needs a rule that fires', () => {
    const p = range();
    p.rules = [rule('shot', [act('score')])];
    expect(generate(p).warnings.join(' ')).toMatch(/no rule fires a shot/);
  });
});

describe('the second sprite shoots back', () => {
  /** The player on the left, the second sprite on the right, gaps between the rows. */
  const duel = (detail: 'standard' | 'fine' = 'standard') => {
    const p = room();
    p.detail = detail;
    p.playfield = emptyRows(PLAYFIELD_WIDTH, geometry(detail).rows);
    p.rowGaps = true;
    p.player.startX = 40;
    p.enemy.enabled = true;
    p.enemy.behavior = 'still';
    p.enemy.startX = 110;
    p.enemy.startY = 50;
    p.rules = [rule('timer', [act('enemy-shoot')]), rule('hit', [act('sound', { sound: 'boom' })])];
    return p;
  };

  for (const detail of ['standard', 'fine'] as const) {
    it(`its shot flies at the player and the hit rule runs (${detail} background)`, async () => {
      const game = await play(duel(detail));
      const start = soundsStarted(game.runFrames(1) && game);
      game.runFrames(150);
      // A shot a second, each taking under a second to cross: at least two hits.
      expect(soundsStarted(game) - start).toBeGreaterThanOrEqual(2);
      keptTime(game);
    });

    it(`the player's shot still works with gaps between rows (${detail} background)`, async () => {
      const p = duel(detail);
      p.rules = [rule('fire', [act('shoot')]), rule('shot', [act('sound', { sound: 'zap' }), act('enemy-home')])];
      const game = await play(p);
      const start = soundsStarted(game.runFrames(1) && game);
      game.hold('fire');
      game.runFrames(3);
      game.releaseAll();
      game.runFrames(60);
      expect(soundsStarted(game) - start).toBe(1);
      keptTime(game);
    });
  }

  it('aims up or down when the player is further that way', async () => {
    const p = duel();
    p.player.startX = 110;
    p.player.startY = 85;
    p.enemy.startY = 20;
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    game.runFrames(150);
    expect(soundsStarted(game) - start).toBeGreaterThanOrEqual(2);
  });

  it('misses a player who is not in line', async () => {
    const p = duel();
    p.player.startY = 85;
    p.enemy.startY = 20;
    const game = await play(p);
    const start = soundsStarted(game.runFrames(1) && game);
    game.runFrames(150);
    expect(soundsStarted(game) - start).toBe(0);
  });

  it('both shots can fly at once, with everything keeping time', async () => {
    const p = duel();
    p.rules.push(rule('fire', [act('shoot')]), rule('shot', [act('score')]));
    p.scoreColor = 0x46;
    const game = await play(p);
    for (let i = 0; i < 6; i++) {
      game.hold('fire');
      game.runFrames(3);
      game.releaseAll();
      game.runFrames(30);
    }
    keptTime(game);
  });

  it('is skipped, with a warning, while the rows are joined', () => {
    const p = duel();
    p.rowGaps = false;
    const { source, warnings } = generate(p);
    expect(warnings.join(' ')).toMatch(/Gaps between rows/);
    expect(source).toContain('no_blank_lines');
    expect(source).not.toContain('eshotdir');
  });

  it('joined rows are the default, and gaps leave out no_blank_lines', () => {
    expect(defaultProject().rowGaps).toBe(false);
    expect(generate(duel()).source).not.toContain('no_blank_lines');
  });

  it('keeps the choice through saving and loading, and an AI design that shoots back gets the gaps', () => {
    const p = duel();
    expect(normalize(JSON.parse(JSON.stringify(p))).rowGaps).toBe(true);
    const design = projectToDesign(p);
    expect(designToProject(design).project.rowGaps).toBe(true);
  });
});

describe('the next screen', () => {
  /** Two screens: a wall along the top of the first, along the bottom of the second. */
  const rooms = (detail: 'standard' | 'fine' = 'standard') => {
    const p = room();
    p.detail = detail;
    const rows = geometry(detail).rows;
    p.playfield = emptyRows(PLAYFIELD_WIDTH, rows);
    p.playfield[0] = Array(PLAYFIELD_WIDTH).fill(true);
    const second = emptyRows(PLAYFIELD_WIDTH, rows);
    second[rows - 1] = Array(PLAYFIELD_WIDTH).fill(true);
    p.moreScreens = [second];
    p.player.startX = 120;
    p.rules = [rule('edge', [act('next-screen')], { edge: 'right' })];
    return p;
  };
  /** Where the walls are on screen: the top or the bottom half. */
  const wallAt = (game: HeadlessGame, p: Project) => {
    const box = findColor(game.runFrames(1), pixelValue(p.playfieldColor))!;
    return box.minY < 100 ? 'top' : 'bottom';
  };

  for (const detail of ['standard', 'fine'] as const) {
    it(`walking off the right edge puts up the next screen, then the first again (${detail})`, async () => {
      const p = rooms(detail);
      const game = await play(p);
      game.runFrames(10);
      expect(wallAt(game, p)).toBe('top');
      game.hold('right');
      // 32 pixels to the edge at one a frame, then the copy takes a few frames.
      game.runFrames(45);
      expect(wallAt(game, p)).toBe('bottom');
      // Comes in on the left and walks the whole way across.
      game.runFrames(150);
      expect(wallAt(game, p)).toBe('top');
      keptTime(game);
    });
  }

  it('every new game starts on the first screen', () => {
    // The headless console has no Reset switch to press, so check the program:
    // the first screen goes up between "restart" and the main loop.
    const source = generate(rooms()).source;
    const restart = source.indexOf('\nrestart');
    expect(source.indexOf('screennow = 0 : gosub screen0', restart)).toBeGreaterThan(restart);
    expect(source.indexOf('screennow = 0 : gosub screen0', restart)).toBeLessThan(source.indexOf('\nmain', restart));
  });

  it('is skipped, with a warning, when there is only one screen', () => {
    const p = rooms();
    p.moreScreens = [];
    const out = generate(p);
    expect(out.warnings.join(' ')).toMatch(/only one screen/);
    expect(out.source).not.toContain('screennow');
  });

  it('keeps the screens through saving, loading and a change of detail', () => {
    const p = rooms();
    const loaded = normalize(JSON.parse(JSON.stringify(p)));
    expect(loaded.moreScreens).toEqual(p.moreScreens);
    const fine = changeDetail(loaded, 'fine');
    expect(fine.moreScreens[0]).toHaveLength(geometry('fine').rows);
  });

  it('does not emit duplicate gamepicture tables when title and multiple screens are both enabled', () => {
    const p = rooms('fine');
    p.title.enabled = true;
    const { source } = generate(p);
    expect(source).not.toContain('drawgame');
    expect(source).not.toContain('gamepicture');
    expect(compile(source).ok).toBe(true);
  });
});

describe('rule dependency filtering', () => {
  it('prunes shot rules cleanly when the only shoot action was in a skipped wall rule', () => {
    const p = room();
    p.solidWalls = false;
    p.enemy.enabled = true;
    p.rules = [
      rule('wall', [act('shoot')]),
      rule('shot', [act('score')]),
    ];
    const out = generate(p);
    expect(out.source).not.toContain('shotdir');
    expect(compile(out.source).ok).toBe(true);
  });
});

describe('the AI helper', () => {
  it('can use the new rules, and odd numbers are moved to the nearest choice', () => {
    const p = room();
    const d = projectToDesign(p);
    d.rules = [
      { when: 'score', everySeconds: 1, scoreReaches: 120, edge: 'top', then: [{ do: 'flash', points: 10, sound: 'beep' }] },
      { when: 'edge', everySeconds: 1, scoreReaches: 100, edge: 'left', then: [{ do: 'player-home', points: 10, sound: 'beep' }] },
    ];
    const { project } = designToProject(d);
    expect(project.rules[0].when).toMatchObject({ type: 'score', score: 100 });
    expect(project.rules[1].when).toMatchObject({ type: 'edge', edge: 'left' });
  });
});

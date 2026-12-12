// Keeps the Help tab honest: what it says must match what the app does.
import { describe, expect, it } from 'vitest';
import { generate } from './codegen';
import { compile } from './compile-core';
import { GUIDE_STEPS, HELP_SECTIONS, MEMORY_BYTES, READING, SCRATCH_STEPS, WORDS } from './help';
import { normalize } from './storage';
import { namePicture } from './title';
import { blankProject, defaultProject, newId, newRule, type Project, type Rule } from './project';

const rule = (when: Rule['when']['type'], ...then: Rule['then'][number]['type'][]): Rule => ({
  id: newId(),
  when: { type: when, seconds: 2, score: 100, edge: 'top' as const },
  then: then.map((type) => ({ type, points: 10, sound: 'beep' })),
});

/** The starter game with the given changes. */
function game(change: (p: Project) => void): number {
  const project = defaultProject();
  project.rules = [];
  project.solidWalls = false;
  project.lives = 0;
  project.enemy.behavior = 'still';
  change(project);
  return generate(project).variablesUsed;
}

describe('the memory table in Help', () => {
  const M = MEMORY_BYTES;

  it('starts from nothing', () => {
    expect(game(() => {})).toBe(0);
  });

  it('matches what each feature really uses', () => {
    expect(game((p) => (p.solidWalls = true))).toBe(M.solidWalls);
    expect(game((p) => (p.enemy.behavior = 'chase'))).toBe(M.movingSprite);
    expect(game((p) => (p.enemy.behavior = 'patrol-h'))).toBe(M.movingSprite + M.patrolExtra);
    expect(game((p) => p.rules.push(rule('touch', 'score'), rule('touch', 'score')))).toBe(M.touchRules);
    expect(game((p) => p.rules.push(rule('fire', 'score'), rule('fire', 'score')))).toBe(M.fireRules);
    expect(game((p) => p.rules.push(rule('timer', 'score')))).toBe(M.timerRules + M.eachTimerRule);
    expect(game((p) => p.rules.push(rule('timer', 'score'), rule('timer', 'score')))).toBe(
      M.timerRules + 2 * M.eachTimerRule,
    );
    expect(game((p) => (p.lives = 3))).toBe(M.lives);
    expect(game((p) => p.rules.push(rule('fire', 'sound')))).toBe(M.fireRules + M.sound);
    expect(game((p) => p.rules.push(rule('fire', 'game-over')))).toBe(M.fireRules + M.gameOver);
    expect(game((p) => p.rules.push(rule('fire', 'flash')))).toBe(M.fireRules + M.flash);
    expect(game((p) => p.rules.push(rule('place', 'score')))).toBe(M.placeRules);
    expect(game((p) => p.rules.push(rule('edge', 'score')))).toBe(M.eachEdgeRule);
    expect(game((p) => p.rules.push(rule('fire', 'shoot')))).toBe(M.fireRules + M.shoot);
    expect(game((p) => { p.rowGaps = true; p.rules.push(rule('fire', 'enemy-shoot')); })).toBe(M.fireRules + M.enemyShoot);
    expect(game((p) => { p.moreScreens = [p.playfield]; p.rules.push(rule('fire', 'next-screen')); })).toBe(M.fireRules + M.manyScreens);
    expect(game((p) => { p.enemy.behavior = 'chase'; p.rules.push(rule('fire', 'enemy-faster')); })).toBe(M.movingSprite + M.fireRules + M.changesPace);
    expect(game((p) => (p.title.enabled = true))).toBe(M.title);
    expect(
      game((p) => {
        p.title.enabled = true;
        p.enemy.behavior = 'chase';
        p.rules.push(rule('fire', 'sound'));
      }),
    ).toBe(M.title + M.menuLines + 2 * M.eachSetting + M.movingSprite + M.fireRules + M.sound - M.borrowed);
  });

  it('matches what a tune uses', () => {
    // The starter tune has notes in both channels.
    expect(game((p) => (p.playSong = true))).toBe(M.tune + 2 * M.eachTuneChannel);
    expect(
      game((p) => {
        p.playSong = true;
        p.song.channels[1].notes = p.song.channels[1].notes.map(() => null);
      }),
    ).toBe(M.tune + M.eachTuneChannel);
  });
});

describe('the help text', () => {
  it('lists words in alphabetical order, once each', () => {
    const terms = WORDS.map((w) => w.term);
    expect(terms).toEqual([...terms].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    expect(new Set(terms).size).toBe(terms.length);
  });

  it('has walkthroughs whose steps all say something', () => {
    for (const steps of [GUIDE_STEPS, SCRATCH_STEPS]) {
      expect(steps.length).toBeGreaterThan(3);
      for (const step of steps) {
        expect(step.title.trim()).not.toBe('');
        expect(step.text.length).toBeGreaterThan(0);
      }
    }
  });

  it('builds the from-scratch game the walkthrough describes', () => {
    // An empty project builds, and says nothing is wrong.
    const blank = blankProject();
    expect(generate(blank).warnings).toEqual([]);
    expect(normalize(JSON.parse(JSON.stringify(blank))).rules).toEqual([]);

    // The game at the end of the walkthrough: a coin, walls, and two rules.
    const done = blankProject();
    done.player.sprite.rows[0][3] = true;
    done.enemy.enabled = true;
    done.enemy.name = 'Coin';
    done.enemy.sprite.rows[0][3] = true;
    done.enemy.behavior = 'patrol-v';
    done.solidWalls = true;
    done.playfield[0] = done.playfield[0].map(() => true);
    const touch = newRule('touch');
    touch.then.push({ type: 'sound', points: 10, sound: 'coin' }, { type: 'enemy-random', points: 10, sound: 'beep' });
    const clock = newRule('timer');
    clock.when.seconds = 30;
    clock.then = [{ type: 'game-over', points: 10, sound: 'beep' }];
    done.rules = [touch, clock];
    done.playSong = true;
    done.name = 'Coin Rush';
    done.title.enabled = true;
    done.title.picture = namePicture(done.name).rows;
    expect(generate(done).warnings).toEqual([]);
    // All three settings make it onto the menu.
    expect(generate(done).source).toMatch(/MEDIUM[\s\S]*SOUND OFF[\s\S]*MUSIC OFF/);
    expect(compile(generate(blank).source).ok).toBe(true);
    expect(compile(generate(done).source).ok).toBe(true);
  });

  it('links to secure, distinct pages and names an author for each', () => {
    const items = READING.flatMap((group) => group.items);
    for (const item of items) {
      expect(item.url).toMatch(/^https:\/\//);
      expect(item.by.trim()).not.toBe('');
    }
    expect(new Set(items.map((i) => i.url)).size).toBe(items.length);
  });

  it('has section names a link can use', () => {
    for (const section of HELP_SECTIONS) expect(section.id).toMatch(/^[a-z]+$/);
  });
});

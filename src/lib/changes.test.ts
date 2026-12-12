import { describe, expect, it } from 'vitest';
import { describeChanges } from './changes';
import { defaultProject, newRule, type Project } from './project';

const copy = (p: Project): Project => structuredClone(p);

describe('describeChanges', () => {
  it('says nothing for the same game', () => {
    expect(describeChanges(defaultProject(), defaultProject())).toEqual([]);
  });

  it('lists sprite, screen, lives and rule changes in plain words', () => {
    const before = defaultProject();
    const after = copy(before);
    after.player.speed = before.player.speed + 1;
    after.enemy.behavior = 'patrol-h';
    after.lives = 2;
    after.playfield[5][10] = !after.playfield[5][10];
    after.rules.push({ ...newRule('fire'), then: [{ type: 'shoot', points: 10, sound: 'beep' }] });
    const lines = describeChanges(before, after);
    expect(lines).toContain(`Your sprite speeds up (speed ${before.player.speed} to ${after.player.speed}).`);
    expect(lines.some((l) => l.includes('goes back and forth'))).toBe(true);
    expect(lines).toContain(`You start with 2 lives instead of ${before.lives}.`);
    expect(lines.some((l) => l.startsWith('The first screen is redrawn'))).toBe(true);
    expect(lines).toContain('Rule added: When you press fire, you fire a shot.');
    expect(lines.some((l) => l.startsWith('Rule removed'))).toBe(false);
  });

  it('does not list every rule when only the second sprite is renamed', () => {
    const before = defaultProject();
    const after = copy(before);
    after.enemy.name = 'Bat';
    expect(describeChanges(before, after)).toEqual(['The second sprite is now called Bat.']);
  });

  it('notices a removed rule and the second sprite leaving', () => {
    const before = defaultProject();
    const after = copy(before);
    after.rules.pop();
    after.enemy.enabled = false;
    const lines = describeChanges(before, after);
    expect(lines.some((l) => l.startsWith('Rule removed: When your lives run out'))).toBe(true);
    expect(lines.some((l) => l.endsWith('is taken out of the game.'))).toBe(true);
  });

  it('notices detail, rowGaps, title and music changes', () => {
    const before = defaultProject();
    const after = copy(before);
    after.rowGaps = true;
    after.title.enabled = true;
    after.playSong = true;
    const lines = describeChanges(before, after);
    expect(lines.some((l) => l.includes('Gaps between background rows'))).toBe(true);
    expect(lines.some((l) => l.includes('title screen'))).toBe(true);
    expect(lines.some((l) => l.includes('tune now plays'))).toBe(true);
  });
});

describe('describeChanges after a round trip through the AI format', () => {
  it('lists nothing when the design comes back the same', async () => {
    const { designToProject, projectToDesign } = await import('./design');
    const before = defaultProject();
    const after = designToProject({ ...projectToDesign(before), explanation: '' }).project;
    expect(describeChanges(before, { ...after, share: before.share, song: before.song, title: before.title })).toEqual([]);
  });
});

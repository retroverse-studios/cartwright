// Pages to print: what they hold, and that a game's words cannot break them.
import { describe, expect, it } from 'vitest';
import { ACTION_TYPES, PLAYFIELD_WIDTH, SPRITE_MAX_HEIGHT, SPRITE_WIDTH, TRIGGER_TYPES, defaultProject, geometry, newAction } from './project';
import { CARDS_PER_PAGE, SPRITES_PER_PAGE, actionChoice, designSheet, gridSvg, ruleCardPaper, screenPaper, spritePaper, triggerChoice } from './paper';

const count = (text: string, part: string) => text.split(part).length - 1;

describe('a grid', () => {
  it('has a line for every edge of every square', () => {
    const svg = gridSvg({ cols: 8, rows: 16, cellW: 5, cellH: 6.25, label: 'grid' });
    expect(count(svg, '<line')).toBe(9 + 17);
    expect(svg).toContain('width="40.4mm"');
    expect(svg).toContain('height="100.4mm"');
  });

  it('fills the squares that are on and keeps only the border', () => {
    const svg = gridSvg({ cols: 2, rows: 2, cellW: 1, cellH: 1, filled: [[true, false], [false, true]], on: '#f00', off: '#00f', label: 'grid' });
    expect(count(svg, 'fill="#f00"')).toBe(2);
    expect(count(svg, 'fill="#00f"')).toBe(1);
    expect(count(svg, '<line')).toBe(4);
  });
});

describe('blank paper', () => {
  it('sprite paper has grids the size of a sprite', () => {
    const html = spritePaper();
    expect(count(html, '<svg')).toBe(SPRITES_PER_PAGE);
    expect(count(html, '<line')).toBe(SPRITES_PER_PAGE * (SPRITE_WIDTH + 1 + SPRITE_MAX_HEIGHT + 1));
    expect(html).toContain(`${SPRITE_WIDTH} squares wide and up to ${SPRITE_MAX_HEIGHT} tall`);
  });

  it('screen paper has the rows of the chosen background, at the same size on paper', () => {
    for (const detail of ['standard', 'fine'] as const) {
      const rows = geometry(detail).rows;
      const html = screenPaper(detail);
      expect(html).toContain(`${PLAYFIELD_WIDTH} blocks across and ${rows} rows down`);
      expect(count(html, '<line')).toBe(2 * (PLAYFIELD_WIDTH + 1 + rows + 1));
    }
    const height = (html: string) => Number(/aria-label="A blank screen grid" width="[\d.]+mm" height="([\d.]+)mm"/.exec(html)![1]);
    expect(Math.abs(height(screenPaper('standard')) - height(screenPaper('fine')))).toBeLessThan(1);
  });

  it('rule cards list every way a card can start and everything it can do', () => {
    const html = ruleCardPaper();
    expect(count(html, 'class="card"')).toBe(CARDS_PER_PAGE);
    for (const type of TRIGGER_TYPES) expect(html).toContain(triggerChoice(type).replace(/"/g, '&quot;'));
    for (const type of ACTION_TYPES) expect(html).toContain(actionChoice(type));
    expect(new Set(TRIGGER_TYPES.map(triggerChoice)).size).toBe(TRIGGER_TYPES.length);
    expect(new Set(ACTION_TYPES.map(actionChoice)).size).toBe(ACTION_TYPES.length);
  });

  it('carries no script and reaches for nothing outside the page', () => {
    for (const html of [spritePaper(), screenPaper(), ruleCardPaper(), designSheet(defaultProject())]) {
      expect(html).not.toMatch(/<script/i);
      expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
      expect(html).toContain("default-src 'none'");
    }
  });
});

describe('the design sheet', () => {
  it('shows the game as it is', () => {
    const p = defaultProject();
    p.name = 'Ghost Run';
    p.share.author = 'Sam';
    p.enemy.enabled = true;
    p.enemy.name = 'the Ghost';
    p.lives = 3;
    p.rules = [{ id: 'a', when: { type: 'touch', seconds: 1, score: 100, edge: 'top' as const }, then: [{ ...newAction('score'), points: 10 }, newAction('sound')] }];
    const html = designSheet(p, '2026-12-15');
    expect(html).toContain('<h1>Ghost Run</h1>');
    expect(html).toContain('By Sam');
    expect(html).toContain('The Ghost');
    expect(html).toContain('3 lives to start');
    expect(html).toContain('When the player touches the Ghost: add 10 to the score; play the beep sound.');
    expect(html).toContain('When you touch the Ghost, you score 10 points.');
    expect(html).toContain('2026-12-15');
    p.rules[0].when.type = 'timer';
    expect(designSheet(p)).toContain('<li>Every second: add 10 to the score; play the beep sound.</li>');
    expect(count(html, 'aria-label="Screen ')).toBe(1 + p.moreScreens.length);
  });

  it('shows the title picture only when something is drawn on it', () => {
    const p = defaultProject();
    p.title.enabled = true;
    p.title.picture = p.title.picture.map((row) => row.map(() => false));
    expect(designSheet(p)).not.toContain('Title picture');
    p.title.picture[0][0] = true;
    expect(designSheet(p)).toContain('Title picture');
  });

  it('leaves out the second sprite when the game has none', () => {
    const p = defaultProject();
    p.enemy.enabled = false;
    const html = designSheet(p);
    expect(count(html, 'class="swatch"')).toBe(4);
    expect(html).not.toContain('Printed from the design');
  });

  it('cannot be broken by the words in a game', () => {
    const p = defaultProject();
    p.name = '<img src=x onerror=alert(1)>';
    p.share.author = '</style><script>bad()</script>';
    p.share.tagline = '"quoted" & <b>bold</b>';
    p.enemy.name = '<i>it</i>';
    const html = designSheet(p);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<i>it</i>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

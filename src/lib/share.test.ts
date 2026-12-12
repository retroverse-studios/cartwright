// Shared game pages: what they say, and that nothing in a game's words can break the page.
import { describe, expect, it } from 'vitest';
import { defaultProject, newAction } from './project';
import { escapeHtml, fileStem, howToPlay, landingPage, playPage } from './share';

const rom = new Uint8Array(4096).fill(0xea);
const player = 'console.log("player"); var s = "</script><b>";';

describe('how to play', () => {
  it('is written from the design', () => {
    const p = defaultProject();
    p.enemy.name = 'the Ghost';
    p.enemy.behavior = 'chase';
    p.lives = 3;
    p.rules = [{ id: 'a', when: { type: 'touch', seconds: 1, score: 100, edge: 'top' as const }, then: [{ ...newAction('score'), points: 10 }, newAction('enemy-random')] }];
    const lines = howToPlay(p);
    expect(lines).toContain('The Ghost chases you.');
    expect(lines).toContain('You start with 3 lives.');
    expect(lines).toContain('When you touch the Ghost, you score 10 points and the Ghost jumps somewhere new.');
  });

  it('mentions the title menu only when there is one', () => {
    const p = defaultProject();
    expect(howToPlay(p).join(' ')).not.toMatch(/title screen/);
    p.title.enabled = true;
    expect(howToPlay(p)[0]).toMatch(/title screen/);
  });
});

describe('the pages', () => {
  it('keep the game and the player inside one file, safely', () => {
    const p = defaultProject();
    p.name = 'Ghost <Hunt>';
    p.share.description = 'First paragraph.\n\nSecond & last.';
    p.share.credits = 'Thanks to Sam';
    const page = landingPage({ project: p, rom, player, hero: { pictures: ['data:image/png;base64,AAAA', 'data:image/png;base64,BBBB'], kenBurns: true, pixelated: true } });
    expect(page.match(/class="poster"/g)).toHaveLength(2);
    expect(page).toContain('@keyframes slide');
    expect(page).toContain('@keyframes kenburns');
    expect(page).toContain('<title>Ghost &lt;Hunt&gt;</title>');
    expect(page).toContain('<p>Second &amp; last.</p>');
    expect(page).toContain('<li>Thanks to Sam</li>');
    expect(page).toContain(`download="${fileStem(p)}.bin"`);
    // The only script ends are the two real ones.
    expect(page.match(/<\/script>/g)).toHaveLength(2);
    expect(page.match(/<\/style>/g)).toHaveLength(2);
    const data = JSON.parse(page.match(/id="cartwright-game">(.*?)<\/script>/)![1]);
    expect(atob(data.rom).length).toBe(4096);
    // The base64 ROM appears only once (hydrated onto the download link at runtime).
    expect(page.split(data.rom).length - 1).toBe(1);
    expect(playPage({ project: p, rom, player })).not.toContain('Download');
  });

  it('escapes every special character', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });

  it('rejects malicious hero data URLs, escapes script comments and includes a CSP', () => {
    const p = defaultProject();
    p.share.licence = { code: 'MIT', art: 'CC-BY-4.0' };
    const evilPlayer = '/* <!-- comment --> */ console.log("</script>");';
    const page = landingPage({
      project: p,
      rom,
      player: evilPlayer,
      hero: {
        pictures: ['data:image/png," onerror="alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AAAA'],
        kenBurns: false,
        pixelated: true,
      },
    });
    expect(page).toContain('http-equiv="Content-Security-Policy"');
    expect(page).not.toContain('onerror="alert(1)');
    expect(page).not.toContain('image/svg+xml');
    expect(page.match(/class="poster"/g)).toHaveLength(1);
    expect(page).not.toContain('/* <!-- comment');
    expect(page).toContain('rel="noopener noreferrer"');
  });
});

describe('the AI draft', () => {
  it('reads the tagline and description from the answer', async () => {
    const { parseBlurb } = await import('./ai/blurb');
    expect(parseBlurb('TAGLINE: "Run from the ghost"\nDESCRIPTION:\nOne.\n\nTwo.')).toEqual({ tagline: 'Run from the ghost', description: 'One.\n\nTwo.' });
    expect(() => parseBlurb('nothing useful')).toThrow();
  });
});

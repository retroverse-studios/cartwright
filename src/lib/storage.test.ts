// Project loading and normalisation: corrupt or crafted files never crash codegen or inject XSS.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generate } from './codegen';
import { safeFileName } from './files';
import { normalize, saveProject } from './storage';
import { defaultProject } from './project';

describe('project normalisation', () => {
  it('repairs missing, wrong-typed and out-of-range fields into a buildable project', () => {
    const weird = {
      name: 12345,
      detail: 'ultra',
      backgroundColor: Number.NaN,
      playfieldColor: 999,
      scoreColor: -5,
      solidWalls: 'false',
      rowGaps: 'yes',
      lives: 99,
      player: {
        speed: Number.POSITIVE_INFINITY,
        startX: -100,
        startY: 'top',
        sprite: { rows: 'not-rows', color: 'red' },
      },
      enemy: {
        enabled: 'nope',
        name: { evil: true },
        behavior: 'teleport',
        pace: 'ludicrous',
        startX: 999,
        startY: Number.NaN,
        sprite: { rows: null, color: 300 },
      },
      goal: { x: Number.NaN, y: -10 },
      rules: Array.from({ length: 80 }, () => ({
        when: { type: 'touch', seconds: 999, score: 777, edge: 'diagonal' },
        then: Array.from({ length: 30 }, () => ({ type: 'score', points: 50000, sound: 'laser' })),
      })),
    };
    const p = normalize(weird as never);
    expect(typeof p.name).toBe('string');
    expect(typeof p.enemy.name).toBe('string');
    expect(p.detail).toBe('standard');
    expect(p.enemy.behavior).toBe('chase');
    expect(p.enemy.pace).toBe(defaultProject().enemy.pace);
    expect(p.player.speed).toBeGreaterThanOrEqual(1);
    expect(p.player.speed).toBeLessThanOrEqual(4);
    expect(Number.isFinite(p.player.startX)).toBe(true);
    expect(Number.isFinite(p.player.startY)).toBe(true);
    expect(p.rules).toHaveLength(50);
    expect(p.rules[0].then).toHaveLength(20);
    expect(p.rules[0].then[0].points).toBe(1000);
    // Generated code must contain no NaN or undefined values.
    const { source } = generate(p);
    expect(source).not.toMatch(/\b(NaN|undefined|Infinity)\b/);
  });

  it('rejects SVG and HTML-attribute breakout payloads in share.hero.upload', () => {
    const payloads = [
      'data:image/png," onerror="alert(1)',
      'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+',
      'data:image/png;base64,AAAA" /><script>alert(1)</script>',
      'javascript:alert(1)',
    ];
    for (const upload of payloads) {
      const p = normalize({ share: { ...defaultProject().share, hero: { kind: 'upload', moment: 0, kenBurns: false, upload } } });
      expect(p.share.hero.upload).toBe('');
    }
    const valid = 'data:image/png;base64,iVBORw0KGgo=';
    const ok = normalize({ share: { ...defaultProject().share, hero: { kind: 'upload', moment: 0, kenBurns: false, upload: valid } } });
    expect(ok.share.hero.upload).toBe(valid);
  });

  it('migrates schema 1 projects cleanly', () => {
    const p = normalize({ schema: 1 as never, name: 'Old Game', lives: 3 });
    expect(p.schema).toBe(2);
    expect(p.enemy.enabled).toBe(false);
    expect(p.rules).toEqual([]);
    expect(p.lives).toBe(0);
  });
});

describe('saveProject', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns false when localStorage throws QuotaExceededError', () => {
    vi.stubGlobal('localStorage', {
      setItem() {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    });
    expect(saveProject(defaultProject())).toBe(false);
  });
});

describe('safeFileName', () => {
  it('never returns dot-only or punctuation-only names', () => {
    expect(safeFileName('..', 'game')).toBe('game');
    expect(safeFileName('...', 'game')).toBe('game');
    expect(safeFileName('!!!', 'game')).toBe('game');
    expect(safeFileName('  My Game!  ', 'game')).toBe('My-Game');
  });
});

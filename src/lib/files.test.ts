import { describe, expect, it } from 'vitest';
import { inDesktopApp, safeFileName } from './files';

describe('safeFileName', () => {
  it('turns unsafe characters into hyphens and trims leading/trailing dots and hyphens', () => {
    expect(safeFileName('  My Game: Part 1!  ', 'game')).toBe('My-Game-Part-1');
    expect(safeFileName('../../../etc/passwd', 'game')).toBe('etc-passwd');
    expect(safeFileName('...---...', 'fallback')).toBe('fallback');
    expect(safeFileName('', 'game')).toBe('game');
  });

  it('neutralises Windows reserved device names and caps very long names', () => {
    expect(safeFileName('CON', 'game')).toBe('CON-file');
    expect(safeFileName('nul.txt', 'game')).toBe('nul.txt-file');
    expect(safeFileName('COM3', 'game')).toBe('COM3-file');
    expect(safeFileName('LPT1.bin', 'game')).toBe('LPT1.bin-file');
    expect(safeFileName('console', 'game')).toBe('console');
    const long = 'a'.repeat(200);
    expect(safeFileName(long, 'game').length).toBeLessThanOrEqual(120);
  });
});

describe('inDesktopApp', () => {
  it('returns false outside Tauri', () => {
    expect(inDesktopApp()).toBe(false);
  });
});

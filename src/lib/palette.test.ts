import { describe, expect, it } from 'vitest';
import { basicHex, colorValue, cssColor, HUES, LUMAS, pixelValue } from './palette';

describe('NTSC palette helpers', () => {
  it('covers all 16 hues × 8 luminances (128 Atari 2600 colours)', () => {
    expect(HUES * LUMAS).toBe(128);
    const seen = new Set<string>();
    for (let h = 0; h < HUES; h++) {
      for (let l = 0; l < LUMAS; l++) {
        const value = colorValue(h, l);
        expect(value % 2).toBe(0);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(0xfe);
        const css = cssColor(value);
        expect(css).toMatch(/^#[0-9a-f]{6}$/);
        seen.add(css);
      }
    }
    expect(seen.size).toBeGreaterThan(100);
  });

  it('ignores the low bit just like TIA hardware', () => {
    expect(cssColor(0x00)).toBe(cssColor(0x01));
    expect(cssColor(0x46)).toBe(cssColor(0x47));
    expect(pixelValue(0x9a)).toBe(pixelValue(0x9b));
    expect(basicHex(0x1f)).toBe('$1E');
    expect(basicHex(0x00)).toBe('$00');
    expect(basicHex(0xff)).toBe('$FE');
  });

  it('wraps out-of-range inputs safely without throwing', () => {
    expect(cssColor(-1)).toMatch(/^#[0-9a-f]{6}$/);
    expect(cssColor(0x1ff)).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorValue(16, 8)).toBe(0);
  });
});

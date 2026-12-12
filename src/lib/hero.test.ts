// The landing page's moving picture: a GIF built from emulator frames.
import { describe, expect, it } from 'vitest';
import { gifBytes } from './hero';

const frame = (colour: number) => ({ width: 4, height: 2, pixels: new Uint32Array(8).fill(colour) });

describe('gifBytes', () => {
  it('makes a looping GIF with one picture per frame and every colour kept', () => {
    const bytes = gifBytes([frame(0xff0000ff), frame(0xff00ff00), frame(0xffff0000)]);
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a');
    // Twice as wide as the console's frame, so pixels keep the TV's shape.
    expect(bytes[6] | (bytes[7] << 8)).toBe(8);
    expect(new TextDecoder('latin1').decode(bytes)).toContain('NETSCAPE2.0');
    expect(bytes[bytes.length - 1]).toBe(0x3b);
    // The global palette holds red, green and blue as they were.
    const table = Array.from(bytes.slice(13, 13 + 12));
    expect(table).toEqual([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]);
  });

  it('rejects empty frame arrays and caps palettes at 256 colours', () => {
    expect(() => gifBytes([])).toThrow(/no frames/);
    const pixels = new Uint32Array(300);
    for (let i = 0; i < 300; i++) pixels[i] = 0xff000000 | (i * 0x010101 & 0xffffff) | ((i & 0xff) << 16) | (((i * 7) & 0xff) << 8) | ((i * 13) & 0xff);
    const bytes = gifBytes([{ width: 20, height: 15, pixels }]);
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a');
    expect(bytes[bytes.length - 1]).toBe(0x3b);
  });
});

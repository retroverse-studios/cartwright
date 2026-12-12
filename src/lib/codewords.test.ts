import { describe, expect, it } from 'vitest';
import { ASM_DIRECTIVES, ASM_INSTRUCTIONS, BASIC_KEYWORDS, BASIC_NAMES, lookUpWord, wordsFor } from './codewords';

describe('codewords hover documentation', () => {
  it('documents every highlighted assembly directive and instruction', () => {
    for (const dir of ASM_DIRECTIVES) {
      const help = lookUpWord(dir, 'asm');
      expect(help, `missing asm directive doc for ${dir}`).toBeDefined();
      expect(help?.about.length).toBeGreaterThan(5);
    }
    for (const inst of ASM_INSTRUCTIONS) {
      expect(lookUpWord(inst, 'asm'), `missing asm instruction doc for ${inst}`).toBeDefined();
    }
  });

  it('documents every batari Basic keyword, temp1–temp6, bank, and Superchip var0–var47', () => {
    for (const kw of BASIC_KEYWORDS) {
      expect(lookUpWord(kw, 'bas'), `missing Basic keyword doc for ${kw}`).toBeDefined();
    }
    for (const name of BASIC_NAMES) {
      expect(lookUpWord(name, 'bas'), `missing Basic name doc for ${name}`).toBeDefined();
    }
    for (let i = 1; i <= 6; i++) {
      expect(lookUpWord(`temp${i}`, 'bas')?.kind).toBe('name');
    }
    expect(lookUpWord('bank', 'bas')?.kind).toBe('command');
    for (let i = 0; i < 48; i++) {
      expect(lookUpWord(`var${i}`, 'bas')?.about).toContain('Superchip');
    }
    expect(lookUpWord('var48', 'bas')).toBeUndefined();
    expect(lookUpWord('var0', 'asm')).toBeUndefined();
  });

  it('resolves case-insensitively and returns non-empty suggestion lists', () => {
    expect(lookUpWord('COLUBK', 'bas')).toEqual(lookUpWord('colubk', 'bas'));
    expect(lookUpWord('LDA', 'asm')).toEqual(lookUpWord('lda', 'asm'));
    expect(wordsFor('bas').length).toBeGreaterThan(80);
    expect(wordsFor('asm').length).toBeGreaterThan(100);
  });
});

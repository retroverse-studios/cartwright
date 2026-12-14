// The shelf of programs on the Code tab.
import { describe, expect, it } from 'vitest';
import { MAX_FILES, addFile, addProgram, cleanFileName, filesOf, freeName, languageOfProgram, starterShelf, type Shelf } from './programs';

describe('the program shelf', () => {
  it('starts with one example, open', () => {
    const shelf = starterShelf();
    expect(shelf.programs).toHaveLength(1);
    expect(shelf.current).toBe(shelf.programs[0].id);
    expect(languageOfProgram(shelf.programs[0])).toBe('bas');
  });

  it('never gives two programs the same name', () => {
    const shelf = starterShelf();
    const first = addProgram(shelf, 'game.asm', '');
    const second = addProgram(shelf, 'game.asm', '');
    const third = addProgram(shelf, 'GAME.asm', '');
    expect(first.name).toBe('game.asm');
    expect(second.name).toBe('game 2.asm');
    expect(third.name).toBe('GAME 3.asm');
    expect(shelf.current).toBe(third.id);
  });

  it('cleans up names a file system would refuse', () => {
    const shelf = starterShelf();
    expect(freeName(shelf, 'my/odd:name.bas')).toBe('my-odd-name.bas');
    expect(freeName(shelf, '   ')).toBe('program.bas');
    expect(freeName(shelf, 'notes')).toBe('notes.bas');
  });

  it('tells the language from the name', () => {
    const shelf = starterShelf();
    expect(languageOfProgram(addProgram(shelf, 'kernel.asm', ''))).toBe('asm');
  });
});

describe('the other files of an assembly program', () => {
  it('adds files under names nothing else has', () => {
    const shelf: Shelf = { programs: [], current: '' };
    const program = addProgram(shelf, 'game.asm', '; main');
    expect(addFile(program, 'sprites.inc', 'a')?.name).toBe('sprites.inc');
    expect(addFile(program, 'sprites.inc', 'b')?.name).toBe('sprites-2.inc');
    expect(filesOf(program)).toEqual({ 'sprites.inc': 'a', 'sprites-2.inc': 'b' });
  });

  it('keeps a folder in a name, and nothing that reaches outside the program', () => {
    expect(cleanFileName('rooms/hello.inc')).toBe('rooms/hello.inc');
    expect(cleanFileName('rooms\\hello.inc')).toBe('rooms/hello.inc');
    expect(cleanFileName('../../secret.inc')).toBe('secret.inc');
    expect(cleanFileName('/etc/passwd')).toBe('etc/passwd');
    expect(cleanFileName('main.asm')).toBe('file.inc');
    expect(cleanFileName('   ')).toBe('file.inc');
  });

  it('stops at the most files a program can have', () => {
    const shelf: Shelf = { programs: [], current: '' };
    const program = addProgram(shelf, 'game.asm', '; main');
    for (let i = 0; i < MAX_FILES; i++) expect(addFile(program, `f${i}.inc`, '')).not.toBeNull();
    expect(addFile(program, 'one-more.inc', '')).toBeNull();
  });
});

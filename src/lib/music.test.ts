// The Music tab: the notes it offers are the notes the console has, and the
// programs it writes play the tune that was drawn.
import { describe, expect, it } from 'vitest';
import { generate } from './codegen';
import { measureFrames } from './compile-core';
import { startHeadless, type SoundWrite } from './headless';
import {
  MAX_BARS,
  STEPS_PER_BAR,
  defaultSong,
  frequency,
  isEmpty,
  normalizeSong,
  noteName,
  resize,
  rowsFor,
  songToAssembly,
  songToBasic,
  stepsIn,
  type Song,
} from './music';
import { defaultProject } from './project';
import { build, type Language } from './toolchain';

const find = (voice: Parameters<typeof rowsFor>[0], label: string) => rowsFor(voice).find((r) => r.label === label);

describe('the notes on offer', () => {
  it('match the published frequency table', () => {
    // Eckhard Stolberg's guide: tone 4 pitch 29 is 524 Hz, tone 1 pitch 2 is 698.7 Hz.
    expect(frequency(4, 29)).toBeCloseTo(524, 0);
    expect(frequency(1, 2)).toBeCloseTo(698.7, 1);
    expect(frequency(12, 19)).toBeCloseTo(262, 0);
  });

  it('include the C major scale the clear tone can manage', () => {
    expect(find('clear', 'C5')).toMatchObject({ audf: 29 });
    expect(find('clear', 'D5')).toMatchObject({ audf: 26, cents: -15 });
    expect(find('clear', 'E5')).toMatchObject({ audf: 23 });
    expect(find('clear', 'G5')).toMatchObject({ audc: 4, audf: 19 });
    expect(find('clear', 'F4')).toMatchObject({ audc: 12, audf: 14 });
  });

  it('leave out notes the console cannot play in tune', () => {
    expect(find('clear', 'F5')).toBeUndefined();
    expect(find('clear', 'G4')).toBeUndefined();
    expect(find('buzzy', 'F5')).toMatchObject({ audc: 1, audf: 2 });
  });

  it('offer every pitch when asked, highest first', () => {
    const all = rowsFor('clear', true);
    expect(all.length).toBeGreaterThan(rowsFor('clear').length);
    expect(all.map((r) => r.hz)).toEqual([...all.map((r) => r.hz)].sort((a, b) => b - a));
    expect(all.some((r) => !r.inTune)).toBe(true);
  });

  it('names notes in words', () => {
    expect(noteName({ audc: 4, audf: 29 })).toBe('C5, clear');
    expect(noteName({ audc: 15, audf: 30 })).toBe('Kick');
  });
});

describe('a song', () => {
  it('starts with a tune of the right length', () => {
    const song = defaultSong();
    expect(isEmpty(song)).toBe(false);
    for (const channel of song.channels) expect(channel.notes).toHaveLength(stepsIn(song));
  });

  it('is repaired when read from a file', () => {
    const song = normalizeSong({ tempo: 999, bars: 99, channels: [{ notes: [{ audc: 99, audf: -4 }, 'junk'], volume: 0 }] });
    expect(song.tempo).toBe(20);
    expect(song.bars).toBe(MAX_BARS);
    expect(song.channels[0].notes[0]).toEqual({ audc: 15, audf: 0 });
    expect(song.channels[0].notes[1]).toBeNull();
    expect(song.channels[0].volume).toBe(1);
    expect(song.channels[1].notes).toHaveLength(MAX_BARS * STEPS_PER_BAR);
    expect(normalizeSong(null)).toEqual(defaultSong());
  });

  it('keeps its notes when it gets longer or shorter', () => {
    const song = defaultSong();
    const first = song.channels[0].notes[0];
    resize(song, 4);
    expect(song.channels[0].notes).toHaveLength(64);
    resize(song, 1);
    expect(song.channels[0].notes).toHaveLength(16);
    expect(song.channels[0].notes[0]).toEqual(first);
  });
});

/** The values a register was given, without repeats. */
const sequence = (sound: SoundWrite[], register: string) => {
  const values = sound.filter((w) => w.register === register).map((w) => w.value).filter((v, i, all) => i === 0 || v !== all[i - 1]);
  // Every program begins by clearing the chip, which shows up as a 0.
  return values[0] === 0 ? values.slice(1) : values;
};

async function play(source: string, language: Language, frames: number) {
  const result = build(source, language);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  const timing = await measureFrames(result.rom);
  const game = await startHeadless(result.rom);
  game.runFrames(frames);
  return { timing, sound: game.sound, game };
}

/** A four-step tune that is easy to recognise in the sound chip's log. */
function scale(loop: boolean): Song {
  const song = defaultSong();
  resize(song, 1);
  song.tempo = 4;
  song.loop = loop;
  song.channels[0] = { voice: 'clear', volume: 9, fade: false, notes: Array(16).fill(null) };
  song.channels[1] = { voice: 'buzzy', volume: 6, fade: true, notes: Array(16).fill(null) };
  [29, 26, 23, 19].forEach((audf, i) => (song.channels[0].notes[i] = { audc: 4, audf }));
  song.channels[1].notes[0] = { audc: 1, audf: 15 };
  return song;
}

describe('the assembly player', () => {
  it('keeps time and plays the notes in order', async () => {
    const { timing, sound } = await play(songToAssembly(scale(true)), 'asm', 100);
    expect(timing).toMatchObject({ steady: true });
    // Four notes, then twelve steps of silence (pitch 0), then round again.
    expect(sequence(sound, 'AUDF0').slice(0, 6)).toEqual([29, 26, 23, 19, 0, 29]);
    expect(sound.find((w) => w.register === 'AUDC0' && w.value > 0)).toMatchObject({ value: 4 });
    expect(sound.find((w) => w.register === 'AUDV0' && w.value > 0)).toMatchObject({ value: 9 });
  });

  it('fades a channel that is set to fade, and holds one that is not', async () => {
    const { sound } = await play(songToAssembly(scale(true)), 'asm', 12);
    // One quieter each frame, then the next step, four frames on, is a silence.
    expect(sequence(sound, 'AUDV1').slice(0, 5)).toEqual([6, 5, 4, 3, 0]);
    expect(sequence(sound, 'AUDV0').slice(0, 1)).toEqual([9]);
  });

  it('stops at the end when the tune does not repeat', async () => {
    const { sound } = await play(songToAssembly(scale(false)), 'asm', 200);
    expect(sequence(sound, 'AUDF0')).toEqual([29, 26, 23, 19, 0]);
    const last = sound.filter((w) => w.register.startsWith('AUDV')).slice(-2);
    expect(last.map((w) => w.value)).toEqual([0, 0]);
  });

  it('builds the longest tune there can be', async () => {
    const song = defaultSong();
    resize(song, MAX_BARS);
    for (const channel of song.channels) channel.notes = channel.notes.map(() => ({ audc: 4, audf: 29 }));
    const { timing } = await play(songToAssembly(song), 'asm', 10);
    expect(timing).toMatchObject({ steady: true });
  });
});

describe('the batari Basic player', () => {
  it('keeps time and plays the first channel on the second sound channel', async () => {
    const { timing, sound } = await play(songToBasic(scale(true)), 'bas', 100);
    expect(timing).toMatchObject({ steady: true });
    expect(sequence(sound, 'AUDF1').slice(0, 6)).toEqual([29, 26, 23, 19, 0, 29]);
    expect(sequence(sound, 'AUDC0')).toContain(1);
  });

  it('stops at the end when the tune does not repeat', async () => {
    const { sound } = await play(songToBasic(scale(false)), 'bas', 200);
    expect(sequence(sound, 'AUDF1').filter((v) => v !== 0)).toEqual([29, 26, 23, 19]);
    expect(sound.filter((w) => w.register === 'AUDV1').at(-1)).toMatchObject({ value: 0 });
  });
});

describe('a game that plays the tune', () => {
  it('builds, keeps time, and costs four bytes of memory', async () => {
    const quiet = defaultProject();
    const loud = defaultProject();
    loud.playSong = true;
    loud.song = scale(true);
    expect(generate(loud).variablesUsed - generate(quiet).variablesUsed).toBe(4);
    const { timing, sound } = await play(generate(loud).source, 'bas', 100);
    expect(timing).toMatchObject({ steady: true });
    expect(sequence(sound, 'AUDF1').slice(0, 5)).toEqual([29, 26, 23, 19, 0]);
  });

  it('is silent on the music channel when the tune is switched off', async () => {
    const { sound } = await play(generate(defaultProject()).source, 'bas', 60);
    expect(sound.filter((w) => w.register === 'AUDV1' && w.value > 0)).toEqual([]);
  });

  it('lets a sound effect take the shared channel, then gives it back', async () => {
    const project = defaultProject();
    project.playSong = true;
    project.song = scale(true);
    // The tune's second channel plays a held, buzzy note on every step.
    project.song.channels[1] = { voice: 'buzzy', volume: 6, fade: false, notes: Array(16).fill({ audc: 1, audf: 15 }) };
    project.enemy.enabled = false;
    project.lives = 0;
    project.rules = [{ id: 'zap', when: { type: 'fire', seconds: 1, score: 100, edge: 'top' as const }, then: [{ type: 'sound', points: 10, sound: 'beep' }] }];
    const result = build(generate(project).source, 'bas');
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const game = await startHeadless(result.rom);
    game.runFrames(30);
    game.hold('fire');
    game.runFrames(4);
    game.hold('fire', false);
    game.runFrames(60);
    const tones = sequence(game.sound, 'AUDC0');
    // Buzzy tune (1), then the beep's clear tone (4), then the tune again.
    expect(tones.slice(0, 3)).toEqual([1, 4, 1]);
  });

  it('warns when the tune is empty', () => {
    const project = defaultProject();
    project.playSong = true;
    for (const channel of project.song.channels) channel.notes = channel.notes.map(() => null);
    expect(generate(project).warnings.join(' ')).toContain('no notes');
  });

  it('still fits a cartridge with the longest tune', async () => {
    const project = defaultProject();
    project.playSong = true;
    resize(project.song, MAX_BARS);
    for (const channel of project.song.channels) channel.notes = channel.notes.map(() => ({ audc: 4, audf: 29 }));
    const { timing } = await play(generate(project).source, 'bas', 10);
    expect(timing).toMatchObject({ steady: true });
  });

  it('plays volume 1 fading notes in batari Basic instead of silencing them immediately', async () => {
    const s = scale(true);
    s.channels[0].volume = 1;
    s.channels[0].fade = true;
    const { sound } = await play(songToBasic(s), 'bas', 60);
    expect(sound.some((w) => w.register === 'AUDV1' && w.value === 1)).toBe(true);
  });

  it('sanitizes newlines in assembly titles so DASM assembly never breaks', () => {
    const asm = songToAssembly(scale(true), 'Line 1\nlda #0\nLine 3');
    expect(asm.split('\n')[0]).toBe('; Line 1 lda #0 Line 3');
    expect(build(asm, 'asm').ok).toBe(true);
  });
});

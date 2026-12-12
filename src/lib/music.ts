// Music for the Atari 2600: what a tune is, which notes the console can
// really play, and the programs that play a tune.
//
// The sound chip has two channels. Each has a kind of tone (AUDC, 0-15), a
// pitch (AUDF, 0-31) and a volume (AUDV, 0-15). The pitch divides one fixed
// clock by a whole number, so only some notes exist and most are a little
// off. The frequencies here follow Eckhard Stolberg's frequency guide (2000),
// and the choice of useful tones and the drum settings follow Paul Slocum's
// music guide (2003). Both are credited in ACKNOWLEDGEMENTS.md.

/** Shifts of the sound chip per second on an NTSC console: two per TV line. */
const CLOCK = 31440;

export const STEPS_PER_BAR = 16;
export const MAX_BARS = 8;
export const MIN_TEMPO = 2;
export const MAX_TEMPO = 20;

export type VoiceId = 'clear' | 'buzzy' | 'bass' | 'drums';

/** One step of one channel: which tone and which pitch. */
export interface Note {
  /** Kind of tone, 1-15 (AUDC). */
  audc: number;
  /** Pitch, 0-31 (AUDF). A higher number is a lower note. */
  audf: number;
}

export interface Channel {
  /** Which rows the editor shows for this channel. Notes keep their own tone. */
  voice: VoiceId;
  /** 1-15. */
  volume: number;
  /** True: each note dies away. False: it holds until the next step. */
  fade: boolean;
  /** One entry per step; null is silence. */
  notes: (Note | null)[];
}

export interface Song {
  /** TV frames per step: 2 is very fast, 20 is very slow. */
  tempo: number;
  /** 1 to MAX_BARS, of STEPS_PER_BAR steps each. */
  bars: number;
  /** Start again at the end. */
  loop: boolean;
  channels: [Channel, Channel];
}

export const stepsIn = (song: Song) => song.bars * STEPS_PER_BAR;

/** A row of the editor: one note the console can play. */
export interface Row extends Note {
  /** "C5", or a drum's name. */
  label: string;
  /** Sound frequency. 0 for drums. */
  hz: number;
  /** How far from the true note, in hundredths of a semitone. */
  cents: number;
  /** Close enough to sound right beside other notes. */
  inTune: boolean;
}

interface Voice {
  id: VoiceId;
  label: string;
  about: string;
  /** Tone types in this voice, with how far each divides the clock. */
  tones: { audc: number; divisor: number }[];
}

export const VOICES: Voice[] = [
  { id: 'clear', label: 'Clear', about: 'A plain square tone. The widest choice of notes, so use it for tunes.', tones: [{ audc: 4, divisor: 2 }, { audc: 12, divisor: 6 }] },
  { id: 'buzzy', label: 'Buzzy', about: 'A rasping tone that reaches low notes. It has the F that the clear tone lacks.', tones: [{ audc: 1, divisor: 15 }] },
  { id: 'bass', label: 'Bass', about: 'A fat low tone. Very few of its notes are in tune with the others.', tones: [{ audc: 6, divisor: 31 }] },
  { id: 'drums', label: 'Drums', about: 'Hiss and thud, for a beat.', tones: [] },
];

const DRUMS: Row[] = [
  { label: 'Hi-hat', audc: 8, audf: 0, hz: 0, cents: 0, inTune: true },
  { label: 'Snare', audc: 8, audf: 8, hz: 0, cents: 0, inTune: true },
  { label: 'Low snare', audc: 15, audf: 6, hz: 0, cents: 0, inTune: true },
  { label: 'Rumble', audc: 8, audf: 31, hz: 0, cents: 0, inTune: true },
  { label: 'Kick', audc: 15, audf: 30, hz: 0, cents: 0, inTune: true },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Within this many cents a note sounds right in a tune. */
export const IN_TUNE_CENTS = 20;
/** Above this the notes are piercing, and the highest make no sound at all. */
const HIGHEST_HZ = 2200;

/** The frequency a tone type and pitch produce, in Hz. 0 for noise. */
export function frequency(audc: number, audf: number): number {
  const divisor = VOICES.flatMap((v) => v.tones).find((t) => t.audc === audc)?.divisor;
  return divisor ? CLOCK / (divisor * (audf + 1)) : 0;
}

function describe(audc: number, audf: number): Row {
  const hz = frequency(audc, audf);
  const exact = 69 + 12 * Math.log2(hz / 440);
  const nearest = Math.round(exact);
  const cents = Math.round((exact - nearest) * 100);
  return {
    audc,
    audf,
    hz,
    cents,
    inTune: Math.abs(cents) <= IN_TUNE_CENTS,
    label: `${NOTE_NAMES[((nearest % 12) + 12) % 12]}${Math.floor(nearest / 12) - 1}`,
  };
}

/**
 * The notes a voice can play, highest first. With `everything` false, only
 * notes close enough to be in tune, and one way of playing each.
 */
export function rowsFor(voice: VoiceId, everything = false): Row[] {
  if (voice === 'drums') return [...DRUMS];
  const rows: Row[] = [];
  for (const tone of VOICES.find((v) => v.id === voice)!.tones) {
    for (let audf = 0; audf < 32; audf++) {
      const row = describe(tone.audc, audf);
      if (row.hz <= HIGHEST_HZ) rows.push(row);
    }
  }
  rows.sort((a, b) => b.hz - a.hz);
  if (everything) return rows;
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (!row.inTune || seen.has(row.label)) return false;
    seen.add(row.label);
    return true;
  });
}

/** What to call a note in words, such as "C5, clear" or "Kick". */
export function noteName(note: Note): string {
  const drum = DRUMS.find((d) => d.audc === note.audc && d.audf === note.audf);
  if (drum) return drum.label;
  const voice = VOICES.find((v) => v.tones.some((t) => t.audc === note.audc));
  if (!voice) return `tone ${note.audc}, pitch ${note.audf}`;
  const row = describe(note.audc, note.audf);
  return `${row.label}, ${voice.label.toLowerCase()}`;
}

/** Looks a note up by name within a voice, for writing tunes in code. */
function named(voice: VoiceId, label: string): Note {
  const row = rowsFor(voice).find((r) => r.label === label);
  if (!row) throw new Error(`The ${voice} voice has no ${label}.`);
  return { audc: row.audc, audf: row.audf };
}

function line(voice: VoiceId, steps: number, text: string): (Note | null)[] {
  const notes = text.trim().split(/\s+/).map((word) => (word === '.' ? null : named(voice, word)));
  return Array.from({ length: steps }, (_, i) => notes[i] ?? null);
}

export function emptyChannel(voice: VoiceId, steps: number): Channel {
  return { voice, volume: 8, fade: true, notes: Array<Note | null>(steps).fill(null) };
}

/** A short tune to start from, written for Cartwright. */
export function defaultSong(): Song {
  const steps = 2 * STEPS_PER_BAR;
  return {
    tempo: 7,
    bars: 2,
    loop: true,
    channels: [
      {
        voice: 'clear',
        volume: 8,
        fade: true,
        notes: line('clear', steps, 'C5 . E5 . G5 . E5 . C6 . G5 . E5 . G5 . A4 . C5 . F4 . A4 . G5 . E5 . D5 . C5 .'),
      },
      {
        voice: 'buzzy',
        volume: 5,
        fade: true,
        notes: line('buzzy', steps, 'C3 . . . C3 . . . C3 . . . C3 . C3 . F3 . . . F3 . . . C3 . . . C3 . . .'),
      },
    ],
  };
}

const clamp = (value: unknown, low: number, high: number, fallback: number) => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(high, Math.max(low, n));
};

/** Repairs a song read from storage or a file so the editor can trust it. */
export function normalizeSong(raw: unknown): Song {
  const base = defaultSong();
  if (typeof raw !== 'object' || raw === null) return base;
  const input = raw as Partial<Song>;
  const bars = clamp(input.bars, 1, MAX_BARS, base.bars);
  const steps = bars * STEPS_PER_BAR;
  const channel = (value: unknown, fallback: VoiceId): Channel => {
    const c = (typeof value === 'object' && value !== null ? value : {}) as Partial<Channel>;
    const notes = Array.isArray(c.notes) ? c.notes : [];
    return {
      voice: VOICES.some((v) => v.id === c.voice) ? (c.voice as VoiceId) : fallback,
      volume: clamp(c.volume, 1, 15, 8),
      fade: typeof c.fade === 'boolean' ? c.fade : true,
      notes: Array.from({ length: steps }, (_, i) => {
        const n = notes[i] as Partial<Note> | null | undefined;
        if (!n || typeof n.audc !== 'number' || !Number.isFinite(n.audc) || typeof n.audf !== 'number' || !Number.isFinite(n.audf)) return null;
        return { audc: clamp(n.audc, 1, 15, 4), audf: clamp(n.audf, 0, 31, 0) };
      }),
    };
  };
  const channels = Array.isArray(input.channels) ? input.channels : [];
  return {
    tempo: clamp(input.tempo, MIN_TEMPO, MAX_TEMPO, base.tempo),
    bars,
    loop: typeof input.loop === 'boolean' ? input.loop : true,
    channels: [channel(channels[0], 'clear'), channel(channels[1], 'buzzy')],
  };
}

/** Changes the number of bars, keeping the notes that still fit. */
export function resize(song: Song, bars: number): void {
  song.bars = Math.min(MAX_BARS, Math.max(1, Math.round(bars)));
  const steps = stepsIn(song);
  for (const channel of song.channels) {
    channel.notes = Array.from({ length: steps }, (_, i) => channel.notes[i] ?? null);
  }
}

export const hasNotes = (channel: Channel) => channel.notes.some(Boolean);
export const isEmpty = (song: Song) => !song.channels.some(hasNotes);

/** Beats per minute, counting four steps to a beat. */
export const beatsPerMinute = (song: Song) => Math.round(3600 / (4 * song.tempo));

// ----------------------------------------------------------------- programs

/** Numbers laid out sixteen to a line, the way both languages want a table. */
function rowsOf(values: number[], perLine = 16): string[] {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += perLine) lines.push(values.slice(i, i + perLine).join(', '));
  return lines;
}

const tones = (channel: Channel, steps: number) => Array.from({ length: steps }, (_, i) => channel.notes[i]?.audc ?? 0);
const pitches = (channel: Channel, steps: number) => Array.from({ length: steps }, (_, i) => channel.notes[i]?.audf ?? 0);

/**
 * The tune as a complete assembly program: a player that needs nothing else.
 * The top half of the screen shows channel 1 and the bottom half channel 2.
 */
export function songToAssembly(song: Song, title = 'A tune'): string {
  const steps = stepsIn(song);
  const [a, b] = song.channels;
  const out: string[] = [];
  const say = (text = '') => out.push(text);
  const table = (name: string, values: number[]) => {
    say(name);
    for (const row of rowsOf(values)) say(`\t.byte ${row}`);
  };
  const channel = (n: 0 | 1, c: Channel) => {
    say(`\tlda tone${n},x\t\t; the kind of tone. 0 means silence`);
    say(`\tsta AUDC${n}`);
    say(`\tbeq rest${n}`);
    say(`\tlda #${c.volume}\t\t\t; a new note starts at full volume`);
    say(`rest${n}`);
    say(`\tsta volume${n}`);
    say(`\tlda pitch${n},x`);
    say(`\tsta AUDF${n}`);
  };
  const volume = (n: 0 | 1, c: Channel) => {
    say(`\tlda volume${n}`);
    if (c.fade) {
      say(`\tbeq quiet${n}\t\t; each frame the note gets a little quieter`);
      say(`\tdec volume${n}`);
      say(`quiet${n}`);
    }
    say(`\tsta AUDV${n}`);
    say('\tcmp #0');
    say(`\tbeq dark${n}\t\t; the colour of this channel's half of the screen:`);
    say(`\tlda pitch${n},x\t\t; the pitch picks the colour...`);
    say('\tasl');
    say('\tasl');
    say('\tasl');
    say(`\tora volume${n}\t\t; ...and the volume its brightness`);
    say(`dark${n}`);
    say(`\tsta colour${n}`);
  };

  const safeTitle = title.replace(/[\r\n]+/g, ' ').trim();
  say(`; ${safeTitle || 'A tune'}`);
  say('; A tune and the program that plays it, written by Cartwright\'s Music tab.');
  say(';');
  say('; The sound chip has two channels. Each has three settings:');
  say(';   AUDC  the kind of tone, AUDF  the pitch, AUDV  the volume.');
  say('; The tune is four lists near the end: a tone and a pitch for every step of');
  say('; each channel. Sixty times a second the program counts a frame, and every');
  say(`; ${song.tempo} frames it moves on one step and sets the chip from the lists.`);
  say();
  say('\tprocessor 6502');
  say('\tinclude "vcs.h"');
  say('\tinclude "macro.h"');
  say();
  say(`STEPS\tequ ${steps}\t\t\t; steps in the tune`);
  say(`TEMPO\tequ ${song.tempo}\t\t\t; TV frames each step lasts`);
  say();
  say('step\tequ $80\t\t\t; which step is playing');
  say('frames\tequ $81\t\t\t; frames since the step began');
  say('volume0\tequ $82\t\t\t; how loud each channel is now');
  say('volume1\tequ $83');
  say('colour0\tequ $84\t\t\t; what each channel shows on the screen');
  say('colour1\tequ $85');
  say('ended\tequ $86\t\t\t; set when a tune that does not repeat is over');
  say();
  say('\tseg code');
  say('\torg $f000');
  say();
  say('start');
  say('\tCLEAN_START');
  say('\tlda #$ff\t\t; one before step 0, with its time used up,');
  say('\tsta step\t\t; so that the first frame begins step 0');
  say('\tlda #TEMPO-1');
  say('\tsta frames');
  say();
  say('frame');
  say('\tlda #2\t\t\t; tell the TV a new picture starts');
  say('\tsta VBLANK');
  say('\tsta VSYNC');
  say('\tsta WSYNC');
  say('\tsta WSYNC');
  say('\tsta WSYNC');
  say('\tlda #0');
  say('\tsta VSYNC');
  say('\tlda #44\t\t\t; time the blank lines above the picture');
  say('\tsta TIM64T');
  say();
  say('\t; ---- The music ----');
  say('\tlda ended');
  say('\tbne sound');
  say('\tinc frames');
  say('\tlda frames');
  say('\tcmp #TEMPO');
  say('\tbcc sound\t\t; not time for the next step yet');
  say('\tlda #0');
  say('\tsta frames');
  say('\tinc step');
  say('\tlda step');
  say('\tcmp #STEPS');
  say('\tbcc newstep');
  if (song.loop) {
    say('\tlda #0\t\t\t; the end: go back to the start');
    say('\tsta step');
  } else {
    say('\tlda #STEPS-1\t\t; the end: stay on the last step and go quiet');
    say('\tsta step');
    say('\tlda #1');
    say('\tsta ended');
    say('\tlda #0');
    say('\tsta volume0');
    say('\tsta volume1');
    say('\tbeq sound');
  }
  say('newstep');
  say('\tldx step');
  channel(0, a);
  channel(1, b);
  say();
  say('sound');
  say('\tldx step');
  volume(0, a);
  volume(1, b);
  say();
  say('wait');
  say('\tlda INTIM\t\t; wait for the timer, then switch the picture on');
  say('\tbne wait');
  say('\tsta WSYNC');
  say('\tlda #0');
  say('\tsta VBLANK');
  say();
  say('\t; ---- The picture: 192 lines, one colour for each channel ----');
  say('\tlda colour0');
  say('\tsta COLUBK');
  say('\tldx #96');
  say('upper');
  say('\tsta WSYNC');
  say('\tdex');
  say('\tbne upper');
  say('\tlda colour1');
  say('\tsta COLUBK');
  say('\tldx #96');
  say('lower');
  say('\tsta WSYNC');
  say('\tdex');
  say('\tbne lower');
  say();
  say('\tlda #2\t\t\t; the blank lines below the picture');
  say('\tsta VBLANK');
  say('\tlda #36');
  say('\tsta TIM64T');
  say('below');
  say('\tlda INTIM');
  say('\tbne below');
  say('\tsta WSYNC');
  say('\tjmp frame');
  say();
  say('; ---- The tune. One number for each step. ----');
  table('tone0', tones(a, steps));
  table('pitch0', pitches(a, steps));
  table('tone1', tones(b, steps));
  table('pitch1', pitches(b, steps));
  say();
  say('\torg $fffc');
  say('\t.word start');
  say('\t.word start');
  say();
  return out.join('\n');
}

/** The pieces of batari Basic that play a tune, for a game or a program of its own. */
export interface BasicMusic {
  /** Names the tune needs, in order. Each is one of the 26 variables. */
  variables: string[];
  /** Lines that start the tune from the beginning. */
  start: string[];
  /** Lines to run once every frame. */
  everyFrame: string[];
  /** The lists of notes. They must sit where the program never runs into them. */
  tables: string[];
}

/**
 * batari Basic that plays the tune. Channel 1 of the tune uses the console's
 * second sound channel, leaving the first free for sound effects. Channel 2
 * of the tune uses the first whenever `effectBusy` (a variable that is above
 * zero while an effect plays) allows it.
 */
export function songToBasicParts(song: Song, effectBusy?: string): BasicMusic {
  const steps = stepsIn(song);
  const [a, b] = song.channels;
  const useA = hasNotes(a);
  const useB = hasNotes(b);
  const variables = ['songframes', 'songstep'];
  if (useA) variables.push('songloud1');
  if (useB) variables.push('songloud2');

  // 255 is one before 0, so the first frame begins step 0.
  const start = [` songstep = 255 : songframes = ${song.tempo - 1}`];
  if (useA) start.push(' songloud1 = 0 : AUDV1 = 0');
  if (useB) start.push(' songloud2 = 0');

  const lines: string[] = [];
  lines.push(' rem ---- Music: every few frames, move to the next step of the tune ----');
  lines.push(' songframes = songframes + 1');
  lines.push(` if songframes < ${song.tempo} then goto songplay`);
  lines.push(' songframes = 0');
  lines.push(' songstep = songstep + 1');
  lines.push(` if songstep < ${steps} then goto songnote`);
  if (song.loop) {
    lines.push(' songstep = 0');
  } else {
    lines.push(' rem The tune is over. Stay on the last step and keep quiet.');
    lines.push(` songstep = ${steps - 1}${useA ? ' : songloud1 = 0' : ''}${useB ? ' : songloud2 = 0' : ''}`);
    lines.push(' goto songplay');
  }
  lines.push('songnote');
  lines.push(' rem A tone of 0 in the list means silence for this step.');
  if (useA) lines.push(` songloud1 = 0 : if songtone1[songstep] > 0 then songloud1 = ${a.volume}`);
  if (useB) lines.push(` songloud2 = 0 : if songtone2[songstep] > 0 then songloud2 = ${b.volume}`);
  lines.push('songplay');
  if (useA) {
    lines.push(' AUDC1 = songtone1[songstep] : AUDF1 = songpitch1[songstep] : AUDV1 = songloud1');
    if (a.fade) lines.push(' if songloud1 > 0 then songloud1 = songloud1 - 1');
  }
  if (useB) {
    const set = 'AUDC0 = songtone2[songstep] : AUDF0 = songpitch2[songstep] : AUDV0 = songloud2';
    if (effectBusy) {
      lines.push(' rem Sound effects come first on this channel.');
      lines.push(` if ${effectBusy} = 0 then ${set}`);
    } else {
      lines.push(` ${set}`);
    }
    if (b.fade) lines.push(' if songloud2 > 0 then songloud2 = songloud2 - 1');
  }

  const tables: string[] = [];
  const table = (name: string, values: number[]) => {
    tables.push(` data ${name}`);
    for (const row of rowsOf(values)) tables.push(` ${row}`);
    tables.push('end');
  };
  if (useA) {
    table('songtone1', tones(a, steps));
    table('songpitch1', pitches(a, steps));
  }
  if (useB) {
    table('songtone2', tones(b, steps));
    table('songpitch2', pitches(b, steps));
  }
  return { variables, start, everyFrame: lines, tables };
}

/** The tune as a complete batari Basic program, to read, change or paste from. */
export function songToBasic(song: Song, title = 'A tune'): string {
  const parts = songToBasicParts(song);
  const out: string[] = [];
  out.push(` rem ${title.replace(/[^A-Za-z0-9 _-]/g, '')}`);
  out.push(" rem A tune and the lines that play it, written by Cartwright's Music tab.");
  out.push(' rem To use it in a game of your own, copy the dim lines, the lines between');
  out.push(' rem "main" and "drawscreen", and the lists at the end.');
  out.push('');
  parts.variables.forEach((name, i) => out.push(` dim ${name} = ${String.fromCharCode(97 + i)}`));
  out.push('');
  out.push(...parts.start);
  out.push('');
  out.push('main');
  out.push(' COLUBK = songstep * 8 + 2');
  out.push('');
  out.push(...parts.everyFrame);
  out.push('');
  out.push(' drawscreen');
  out.push(' goto main');
  out.push('');
  out.push(' rem ---- The tune. One number for each step. ----');
  out.push(...parts.tables);
  out.push('');
  return out.join('\n');
}

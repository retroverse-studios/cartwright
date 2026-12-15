<script lang="ts">
  // The Music tab: draw a tune on a grid whose rows are the notes the console
  // can really play, and hear it on the emulated console's own sound chip.
  import { untrack } from 'svelte';
  import { compileInWorker } from '../lib/compiler';
  import type { Built } from '../lib/stores/project.svelte';
  import { chooseFile, safeFileName, saveFile } from '../lib/files';
  import {
    MAX_BARS,
    MAX_TEMPO,
    MIN_TEMPO,
    STEPS_PER_BAR,
    VOICES,
    beatsPerMinute,
    emptyChannel,
    isEmpty,
    normalizeSong,
    noteName,
    resize,
    rowsFor,
    songToAssembly,
    songToBasic,
    stepsIn,
    type Note,
    type Row,
    type Song,
  } from '../lib/music';
  import type { Project } from '../lib/project';

  interface Props {
    project: Project;
    /** Whether a playing tune restarts after each change. */
    autoUpdate: boolean;
    /** Plays a cartridge in the game screen. `what` says what it is, for the status line. */
    onplay: (rom: Uint8Array, what: string, fileName: string, focus?: boolean) => Promise<void>;
    onstop: () => void;
    /** Puts a program on the Code tab and goes there. */
    oncode: (fileName: string, source: string) => void;
    onhelp: (section: string) => void;
  }
  let { project = $bindable(), autoUpdate, onplay, onstop, oncode, onhelp }: Props = $props();

  const song = $derived(project.song);
  const steps = $derived(stepsIn(song));
  const title = $derived(project.name.trim() || 'My tune');

  /** True while the tune is playing, so edits restart it. */
  let live = $state(false);
  let audition = $state(true);
  let showAll = $state([false, false]);
  let note = $state('');
  let hover = $state('');
  let request = 0;

  async function playSong(what: Song, label: string, focus = false) {
    const mine = ++request;
    const built = await compileInWorker(songToAssembly(what, title), 'asm');
    if (mine !== request) return;
    if (!built.ok) {
      note = `The tune could not be built. ${built.errors.join(' ')}`;
      return;
    }
    note = '';
    await onplay(built.rom, label, `${safeFileName(title, 'tune')}-tune`, focus);
  }

  /** Builds the whole tune as it is now, for Download ROM. Nothing is played. */
  export async function build(): Promise<Built> {
    if (isEmpty(song)) return { ok: false, message: 'The tune has no notes yet, so there is nothing to save.' };
    const made = await compileInWorker(songToAssembly($state.snapshot(song) as Song, title), 'asm');
    if (!made.ok) return { ok: false, message: `The tune could not be built. ${made.errors.join(' ')}` };
    return { ok: true, rom: made.rom, fileName: `${safeFileName(title, 'tune')}-tune` };
  }

  /** Plays the whole tune. The Play button at the top calls this. */
  export function run(focus = true) {
    if (isEmpty(song)) {
      note = 'The tune has no notes yet. Click a square in one of the grids to add one.';
      return Promise.resolve();
    }
    live = true;
    return playSong($state.snapshot(song) as Song, 'your tune', focus);
  }

  function stop() {
    request++;
    live = false;
    onstop();
  }

  // While the tune is playing, start it again a moment after each change.
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const snap = $state.snapshot(song);
    void snap;
    clearTimeout(timer);
    if (untrack(() => live && autoUpdate)) timer = setTimeout(() => void run(false), 500);
    return () => clearTimeout(timer);
  });

  /** Lets you hear one note by itself, as a tune one step long. */
  function hear(n: Note, channel: 0 | 1) {
    const one: Song = {
      tempo: MAX_TEMPO,
      bars: 1,
      loop: false,
      channels: [emptyChannel('clear', STEPS_PER_BAR), emptyChannel('clear', STEPS_PER_BAR)],
    };
    one.channels[0] = { ...one.channels[0], volume: song.channels[channel].volume, fade: false };
    one.channels[0].notes[0] = { ...n };
    one.channels[0].notes[1] = { ...n };
    void playSong(one, noteName(n), false);
  }

  const same = (a: Note | null, row: Row) => a !== null && a.audc === row.audc && a.audf === row.audf;

  function toggle(channel: 0 | 1, step: number, row: Row) {
    const notes = song.channels[channel].notes;
    if (same(notes[step], row)) {
      notes[step] = null;
      return;
    }
    notes[step] = { audc: row.audc, audf: row.audf };
    if (audition && !live) hear(row, channel);
  }

  function press(event: PointerEvent, channel: 0 | 1, rows: Row[]) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-step]');
    if (!cell) return;
    const row = rows[Number(cell.dataset.row)];
    if (row) toggle(channel, Number(cell.dataset.step), row);
  }

  function point(event: PointerEvent, rows: Row[]) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-step]');
    if (!cell) return;
    const row = rows[Number(cell.dataset.row)];
    if (!row) return;
    const step = Number(cell.dataset.step);
    hover = `Bar ${Math.floor(step / STEPS_PER_BAR) + 1}, step ${(step % STEPS_PER_BAR) + 1}: ${row.label}${tuning(row) ? `, ${tuning(row)}` : ''}`;
  }

  /** "12 cents flat", or nothing for drums and notes that are spot on. */
  function tuning(row: Row): string {
    if (row.hz === 0 || row.cents === 0) return '';
    return `${Math.abs(row.cents)} cents ${row.cents > 0 ? 'sharp' : 'flat'}`;
  }

  function clearChannel(channel: 0 | 1) {
    song.channels[channel].notes = song.channels[channel].notes.map(() => null);
  }

  // ---- Files and the Code tab ----

  async function saveTune() {
    try {
      await saveFile(`${safeFileName(title, 'tune')}.cartwright-tune.json`, JSON.stringify($state.snapshot(song), null, 2), {
        description: 'Cartwright tune',
        extensions: ['json'],
      });
    } catch (e) {
      note = `The tune could not be saved. ${String((e as Error).message ?? e)}`;
    }
  }

  async function openTune() {
    const file = await chooseFile('.json');
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await file.text());
      // A whole project file has its tune inside it.
      const inside = typeof raw === 'object' && raw !== null && 'song' in raw ? (raw as { song: unknown }).song : raw;
      if (typeof inside !== 'object' || inside === null || !('channels' in inside)) throw new Error('It is not a Cartwright tune.');
      project.song = normalizeSong(inside);
      note = '';
    } catch (e) {
      note = `That file could not be opened. ${String((e as Error).message ?? e)}`;
    }
  }

  const grids = $derived(
    ([0, 1] as const).map((index) => {
      const channel = song.channels[index];
      const rows = rowsFor(channel.voice, showAll[index]);
      // Notes drawn with another voice, or out-of-tune ones now hidden, still play.
      const elsewhere = channel.notes.map((n) => (n && !rows.some((row) => same(n, row)) ? n : null));
      return { index, channel, rows, elsewhere, hasElsewhere: elsewhere.some(Boolean) };
    }),
  );
  let cursor = $state<[{ r: number; s: number }, { r: number; s: number }]>([
    { r: 0, s: 0 },
    { r: 0, s: 0 },
  ]);

  function onRollKey(e: KeyboardEvent, ch: 0 | 1, rows: Row[]) {
    if (!rows.length) return;
    let { r, s } = cursor[ch];
    if (e.key === 'ArrowRight') s = (s + 1) % steps;
    else if (e.key === 'ArrowLeft') s = (s - 1 + steps) % steps;
    else if (e.key === 'ArrowDown') r = (r + 1) % rows.length;
    else if (e.key === 'ArrowUp') r = (r - 1 + rows.length) % rows.length;
    else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const row = rows[Math.min(r, rows.length - 1)];
      const notes = project.song.channels[ch].notes;
      if (same(notes[s], row)) {
        notes[s] = null;
      } else {
        notes[s] = { audc: row.audc, audf: row.audf };
        if (audition && !live) hear(notes[s]!, ch);
      }
      return;
    } else return;
    e.preventDefault();
    cursor[ch] = { r, s };
    const row = rows[r];
    hover = `Step ${s + 1}: ${row.label}${row.hz ? ` (${Math.round(row.hz)} Hz${row.cents ? `, ${row.cents > 0 ? '+' : '−'}${Math.abs(row.cents)} cents` : ''})` : ''}`;
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-row="${r}"][data-step="${s}"]`)?.focus();
  }
</script>

<p class="help">
  Draw a tune and hear it on the console's own sound chip. Each row is a note the Atari 2600 can really
  play, and each column is a moment in time. Click a square to put a note there.
  <button type="button" class="more" onclick={() => onhelp('music')}>More about this tab</button>
</p>

<div class="bar">
  <button type="button" class="primary small" onclick={() => run(true)}>{live ? 'Play again' : 'Play the tune'}</button>
  <button type="button" class="small" onclick={stop}>Stop</button>
  <label class="field">
    <span>Speed</span>
    <input
      type="range"
      min={MIN_TEMPO}
      max={MAX_TEMPO}
      step="1"
      value={MAX_TEMPO + MIN_TEMPO - song.tempo}
      oninput={(e) => (song.tempo = MAX_TEMPO + MIN_TEMPO - Number((e.currentTarget as HTMLInputElement).value))}
      aria-label="Speed"
    />
    <output>about {beatsPerMinute(song)} beats a minute</output>
  </label>
  <label class="field">
    <span>Length</span>
    <select value={song.bars} onchange={(e) => resize(song, Number((e.currentTarget as HTMLSelectElement).value))}>
      {#each Array.from({ length: MAX_BARS }, (_, i) => i + 1) as bars}
        <option value={bars}>{bars} {bars === 1 ? 'bar' : 'bars'}</option>
      {/each}
    </select>
  </label>
  <label class="check"><input type="checkbox" bind:checked={project.song.loop} /> Repeat</label>
</div>

<div class="bar">
  <label class="check">
    <input type="checkbox" bind:checked={project.playSong} />
    Play this tune in my game
  </label>
  <label class="check"><input type="checkbox" bind:checked={audition} /> Let me hear a note when I add it</label>
</div>

{#if note}<p class="notice" role="alert">{note}</p>{/if}

{#each grids as grid (grid.index)}
  <section class="channel">
    <div class="bar">
      <h3>Channel {grid.index + 1}</h3>
      <label class="field">
        <span>Sound</span>
        <select bind:value={project.song.channels[grid.index].voice}>
          {#each VOICES as voice}<option value={voice.id}>{voice.label}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Volume</span>
        <input type="range" min="1" max="15" step="1" bind:value={project.song.channels[grid.index].volume} />
        <output>{grid.channel.volume}</output>
      </label>
      <label class="check"><input type="checkbox" bind:checked={project.song.channels[grid.index].fade} /> Notes die away</label>
      {#if grid.channel.voice !== 'drums'}
        <label class="check"><input type="checkbox" bind:checked={showAll[grid.index]} /> Show out-of-tune notes too</label>
      {/if}
      <button type="button" class="small quiet" onclick={() => clearChannel(grid.index)}>Clear</button>
    </div>
    <p class="muted">{VOICES.find((v) => v.id === grid.channel.voice)?.about}</p>

    <div class="scroll">
      <div
        class="roll"
        role="grid"
        tabindex="-1"
        aria-label="Channel {grid.index + 1} notes"
        style:--steps={steps}
        onpointerdown={(e) => press(e, grid.index, grid.rows)}
        onpointermove={(e) => point(e, grid.rows)}
        onpointerleave={() => (hover = '')}
        onkeydown={(e) => onRollKey(e, grid.index, grid.rows)}
      >
        {#if grid.hasElsewhere}
          <div class="label other" title="Notes drawn with another sound. They still play. Click one to remove it.">Other</div>
          {#each grid.elsewhere as n, step}
            <button
              type="button"
              class="cell other"
              class:on={n !== null}
              class:beat={step % 4 === 0}
              class:barline={step % STEPS_PER_BAR === 0}
              title={n ? `${noteName(n)}. Click to remove.` : ''}
              aria-label={n ? `Step ${step + 1}, ${noteName(n)} from another voice, click to remove` : `Step ${step + 1}, empty`}
              disabled={n === null}
              onclick={() => (project.song.channels[grid.index].notes[step] = null)}
            ></button>
          {/each}
        {/if}
        {#each grid.rows as row, r (`${row.audc}:${row.audf}`)}
          <div class="label" class:off={!row.inTune} title={tuning(row) || (row.hz ? 'In tune' : '')}>
            {row.label}{#if row.hz && Math.abs(row.cents) > 9}<small>{row.cents > 0 ? '+' : '−'}{Math.abs(row.cents)}</small>{/if}
          </div>
          {#each grid.channel.notes as n, step}
            {@const active = same(n, row)}
            {@const isFocused = r === Math.min(cursor[grid.index].r, grid.rows.length - 1) && step === Math.min(cursor[grid.index].s, steps - 1)}
            <div
              class="cell"
              role="gridcell"
              tabindex={isFocused ? 0 : -1}
              aria-selected={active}
              aria-label="Step {step + 1}, {row.label}, {active ? 'on' : 'off'}"
              class:on={active}
              class:beat={step % 4 === 0}
              class:barline={step % STEPS_PER_BAR === 0}
              data-row={r}
              data-step={step}
              onfocus={() => (cursor[grid.index] = { r, s: step })}
            ></div>
          {/each}
        {/each}
      </div>
    </div>
  </section>
{/each}

<p class="muted readout">{hover || 'Point at a square to see which note it is. A small number beside a note is how many hundredths of a semitone it is off.'}</p>

<div class="bar foot">
  <button type="button" class="small" onclick={() => oncode(`${safeFileName(title, 'tune')}-tune.bas`, songToBasic($state.snapshot(song) as Song, title))}>
    See it as batari Basic
  </button>
  <button type="button" class="small" onclick={() => oncode(`${safeFileName(title, 'tune')}-tune.asm`, songToAssembly($state.snapshot(song) as Song, title))}>
    See it as assembly
  </button>
  <button type="button" class="small" onclick={saveTune}>Save the tune to a file</button>
  <button type="button" class="small" onclick={openTune}>Open a tune…</button>
</div>

<style>
  .help,
  .muted {
    color: var(--text-muted);
    font-size: 13px;
  }
  .help {
    margin: 6px 0 12px;
  }
  .muted {
    margin: 2px 0 8px;
  }
  .more {
    border: 0;
    background: none;
    padding: 0;
    font-size: inherit;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-bottom: 10px;
  }
  .bar .primary {
    min-width: 0;
  }
  .field,
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .field output {
    color: var(--text-muted);
    font-size: 13px;
  }
  .notice {
    margin: 0 0 10px;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .channel {
    border-top: 1px solid var(--border);
    padding-top: 12px;
    margin-top: 4px;
  }
  h3 {
    font-size: 15px;
    margin: 0;
  }
  .scroll {
    overflow-x: auto;
    padding-bottom: 6px;
    margin-bottom: 8px;
  }
  .roll {
    display: grid;
    grid-template-columns: 62px repeat(var(--steps), 20px);
    grid-auto-rows: 17px;
    width: max-content;
    user-select: none;
    touch-action: pan-x pan-y;
  }
  .label {
    position: sticky;
    left: 0;
    z-index: 1;
    background: var(--surface);
    font-size: 12px;
    line-height: 17px;
    padding-right: 6px;
    text-align: right;
    white-space: nowrap;
  }
  .label small {
    color: var(--text-muted);
    margin-left: 3px;
    font-size: 10px;
  }
  .label.off {
    color: var(--text-muted);
  }
  .label.other {
    color: var(--text-muted);
    font-style: italic;
  }
  .cell {
    border: 0;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
    border-radius: 0;
    padding: 0;
    background: var(--surface-2);
    cursor: pointer;
  }
  .cell.beat {
    background: color-mix(in srgb, var(--text-muted) 16%, var(--surface-2));
  }
  .cell.barline {
    border-left: 2px solid var(--text-muted);
  }
  .cell.on {
    background: var(--accent);
  }
  .cell.other {
    cursor: default;
    opacity: 1;
  }
  .cell.other.on {
    background: var(--text-muted);
    cursor: pointer;
  }
  .readout {
    min-height: 18px;
  }
  .foot {
    margin-top: 6px;
  }
</style>

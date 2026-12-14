<script lang="ts">
  // The Learn tab: open a cartridge file, play it, see what it draws, read its
  // program as assembly, and get an explanation in plain words.
  import { onDestroy } from 'svelte';
  import BlockCanvas from './BlockCanvas.svelte';
  import { AiError } from '../lib/ai';
  import { explainProgram } from '../lib/ai/explain';
  import { KINDS } from '../lib/cartridge';
  import { spawnPoints, spriteHeight, spriteHitsWall, yMaxFor } from '../lib/codegen';
  import { analyzeInWorker, terminateLearnWorker, type Analysis } from '../lib/learn';
  import type { CapturedSprite } from '../lib/learn/capture';
  import { listingText } from '../lib/learn/listing';
  import { cssColor } from '../lib/palette';
  import { addSource, geometry, regrid, type Project } from '../lib/project';
  import { aiStore } from '../lib/stores/ai.svelte';

  interface Props {
    project: Project;
    /** Runs a cartridge in the Play window. */
    onplay: (rom: Uint8Array, name: string, cartridgeType?: string) => Promise<void>;
    /** Builds the person's own game and returns its cartridge, or null if it does not build. */
    buildMine: () => Promise<Uint8Array | null>;
  }
  let { project = $bindable(), onplay, buildMine }: Props = $props();

  const MAX_BYTES = 512 * 1024;

  let rom = $state<Uint8Array | null>(null);
  let analysis = $state<Analysis | null>(null);
  let busy = $state(false);
  let error = $state('');
  let dragging = $state(false);
  let picker: HTMLInputElement;

  let showData = $state(false);
  let borrowed = $state('');
  let previous = $state<Project | null>(null);

  let explaining = $state(false);
  let explanation = $state<{ text: string; shortened: boolean } | null>(null);
  let explainError = $state('');
  const aiReady = $derived(aiStore.canUse('tutor'));
  const aiOff = $derived(!aiStore.allows('tutor'));
  let controller: AbortController | null = null;
  let studyController: AbortController | null = null;
  let studyRequest = 0;

  onDestroy(() => {
    controller?.abort();
    studyController?.abort();
    terminateLearnWorker();
  });

  /** The cartridge being studied, by file name, or '' for the person's own game. */
  let studying = $state('');

  /** The kind of cartridge the person says the file is, by the emulator's name, or '' to work it out. */
  let chosenKind = $state('');

  /** Reads the same file again as another kind of cartridge. */
  function studyAs(kind: string) {
    chosenKind = kind;
    if (rom && analysis) void study(rom, analysis.name, studying === '', kind);
  }

  async function study(bytes: Uint8Array, name: string, own = false, kind = '') {
    chosenKind = kind;
    const mine = ++studyRequest;
    studyController?.abort();
    const ctrl = new AbortController();
    studyController = ctrl;
    studying = own ? '' : name;
    error = '';
    borrowed = '';
    explanation = null;
    explainError = '';
    analysis = null;
    rom = bytes;
    busy = true;
    try {
      const result = await analyzeInWorker(bytes, name, ctrl.signal, kind);
      if (mine !== studyRequest) return;
      analysis = result;
    } catch (e) {
      if (mine !== studyRequest || (e as Error)?.name === 'AbortError') return;
      error = String((e as Error).message ?? e);
    } finally {
      if (mine === studyRequest) {
        busy = false;
        studyController = null;
      }
    }
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      error = `${file.name} is too big to be an Atari 2600 cartridge.`;
      return;
    }
    await study(new Uint8Array(await file.arrayBuffer()), file.name);
  }

  async function openMine() {
    error = '';
    busy = true;
    const bytes = await buildMine();
    busy = false;
    if (!bytes) {
      error = 'Your game does not build at the moment. Press Play to see why.';
      return;
    }
    await study(bytes, `${project.name.trim() || 'My game'} (your game)`, true);
  }

  // ---- Borrowing the look ----
  const copyRows = (rows: boolean[][]) => rows.map((row) => [...row]);
  const remember = () => (previous = $state.snapshot(project) as Project);

  /** Records where a copied part came from, so the game's credits can say so. */
  function credit(key: string, what: string) {
    if (!studying) return;
    addSource(project.share, { key, kind: 'cartridge', what, from: `Copied with the Learn tab from a cartridge file named ${studying}` });
  }

  function useSprite(sprite: CapturedSprite, who: 'player' | 'enemy') {
    remember();
    const target = who === 'player' ? project.player : project.enemy;
    target.sprite = { rows: copyRows(sprite.rows), color: sprite.color };
    if (who === 'enemy') project.enemy.enabled = true;
    credit(who === 'player' ? 'learn-player' : 'learn-enemy', who === 'player' ? 'The player sprite' : 'The second sprite');
    borrowed = `Done. It is now your ${who === 'player' ? 'player' : 'second sprite'}. Change it on the Sprites tab. It is listed under Where things came from on the Share tab.`;
  }

  function useScreen() {
    const screen = analysis?.look?.screen;
    if (!screen) return;
    remember();
    // Cartwright reads a cartridge's screen at the standard detail; a fine project gets each row twice.
    project.playfield = regrid(copyRows(screen.playfield), 'standard', project.detail, geometry(project.detail).rows);
    project.playfieldColor = screen.wallColor;
    project.backgroundColor = screen.backgroundColor;
    // Sprites that now start inside a wall are moved to the nearest free place.
    const { unit } = geometry(project.detail);
    for (const who of [project.player, project.enemy]) {
      const height = spriteHeight(who.sprite.rows);
      if (!spriteHitsWall(project.playfield, who.startX, who.startY, height, unit)) continue;
      const places = spawnPoints(project.playfield, height, { x: who.startX, y: who.startY }, unit, yMaxFor(project.detail));
      const nearest = places.reduce((a, b) =>
        (b.x - who.startX) ** 2 + (b.y - who.startY) ** 2 < (a.x - who.startX) ** 2 + (a.y - who.startY) ** 2 ? b : a,
      );
      who.startX = nearest.x;
      who.startY = nearest.y;
    }
    credit('learn-screen', 'The background and its colours');
    borrowed = 'Done. It is now your screen. Change it on the Screen tab. It is listed under Where things came from on the Share tab.';
  }

  function undo() {
    if (!previous) return;
    project = previous;
    previous = null;
    borrowed = '';
  }

  // ---- The listing ----
  const listing = $derived(analysis ? listingText(analysis.listing, { showData }) : '');

  function saveListing() {
    if (!analysis) return;
    const blob = new Blob([listingText(analysis.listing)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = analysis.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-') + '.asm.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- AI explanation (optional) ----
  async function explain(kind: 'code' | 'design' = 'code') {
    if (!analysis) return;
    controller?.abort();
    explainError = '';
    explanation = null;
    explaining = true;
    const ctrl = new AbortController();
    controller = ctrl;
    try {
      explanation = await explainProgram(
        aiStore.snapshot(),
        { facts: analysis.facts, listing: listingText(analysis.listing, { showData: false, compact: true }) },
        { signal: ctrl.signal },
        kind,
      );
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        explainError = e instanceof AiError ? e.message : `Something went wrong: ${(e as Error).message ?? e}`;
      }
    } finally {
      if (controller === ctrl) {
        explaining = false;
        controller = null;
      }
    }
  }

  const enemyLabel = $derived(project.enemy.name.trim() || 'second sprite');
  const trimmed = (rows: boolean[][]) => rows.slice(0, spriteHeight(rows));
</script>

<p class="help">
  Open an Atari 2600 cartridge file to see how it works: play it, look at what it draws,
  read its program, and get an explanation in plain words.
</p>

<p class="notice quiet-notice">
  Cartwright does not check who owns a file, and cannot. Looking inside a game to learn how it works is
  generally fine. Atari 2600 games are still under copyright, so sharing a game that uses someone else's
  pictures needs their permission. What you do with what you make here is up to you.
</p>

<div
  class="drop"
  class:dragging
  role="group"
  aria-label="Open a cartridge file"
  ondragover={(e) => {
    e.preventDefault();
    dragging = true;
  }}
  ondragleave={() => (dragging = false)}
  ondrop={(e) => {
    e.preventDefault();
    dragging = false;
    void openFile(e.dataTransfer?.files[0]);
  }}
>
  <input
    bind:this={picker}
    type="file"
    accept=".bin,.a26,.rom"
    class="visually-hidden"
    aria-label="Cartridge file"
    onchange={(e) => {
      const input = e.currentTarget as HTMLInputElement;
      void openFile(input.files?.[0]);
      input.value = '';
    }}
  />
  <button type="button" class="primary" onclick={() => picker.click()} disabled={busy}>Open a ROM file…</button>
  <button type="button" onclick={openMine} disabled={busy}>Look inside my own game</button>
  <span class="muted">or drop a .bin file here</span>
</div>

{#if busy}
  <p class="muted" role="status">Reading the cartridge and watching it play for a few seconds…</p>
{/if}
{#if error}
  <p class="notice error" role="alert">{error}</p>
{/if}

{#if analysis && rom}
  <section>
    <div class="head">
      <h3>{analysis.name}</h3>
      <button type="button" class="small" onclick={() => rom && onplay(rom, analysis!.name, analysis!.chosen ? analysis!.cartridgeType : undefined)}>Play it</button>
    </div>
    <p class="muted">
      {analysis.size.toLocaleString()} bytes, {analysis.cartridge}{analysis.chosen ? ' (your choice)' : ''}.
      <label class="kind">
        Kind of cartridge
        <select value={chosenKind} onchange={(e) => studyAs(e.currentTarget.value)} disabled={busy}>
          <option value="">Work it out from the file</option>
          {#each KINDS.filter((k) => k.kind !== 'auto' && k.fits(analysis!.size)) as k}
            <option value={k.emulator}>{k.label}</option>
          {/each}
        </select>
      </label>
      <span>Cartwright guesses the kind from the file's size and contents. If the game does not run, or the listing looks wrong, say what it is.</span>
    </p>
    {#each analysis.problems as problem}
      <p class="notice">{problem}</p>
    {/each}
  </section>

  {#if analysis.facts.length}
    <section>
      <h3>In plain words</h3>
      <p class="muted">What Cartwright can tell for certain from which parts of the console the program uses.</p>
      <ul class="facts">
        {#each analysis.facts as fact}<li>{fact}</li>{/each}
      </ul>

      {#if !aiOff}
      <div class="row">
        <button type="button" onclick={() => explain('code')} disabled={explaining || !aiReady}>
          {explaining ? 'Thinking…' : 'Ask an AI model to explain the program'}
        </button>
        <button type="button" onclick={() => explain('design')} disabled={explaining || !aiReady}>Describe the game's design, for ideas</button>
        {#if explaining}
          <button type="button" class="quiet small" onclick={() => controller?.abort()}>Cancel</button>
        {:else if !aiReady}
          <span class="muted">Optional. Choose a model on the AI helper tab to use this.</span>
        {:else}
          <span class="muted">Optional. Sends the program listing to the service chosen on the AI helper tab.</span>
        {/if}
      </div>
      {/if}
      {#if explainError}<p class="notice error" role="alert">{explainError}</p>{/if}
      {#if explanation}
        <div class="notice">
          <p class="explanation">{explanation.text}</p>
          <p class="muted">
            Written by an AI model from the listing below. It can be wrong: treat it as a guide, not as fact.
            {#if explanation.shortened}Only the first part of the program was sent, because the whole of it is too long for this model.{/if}
          </p>
        </div>
      {/if}
    </section>
  {/if}

  {#if analysis.look}
    <section>
      <h3>What it draws</h3>
      <p class="muted">
        Collected by playing the game for about ten seconds and noting what it sent to the screen.
        It only finds what appeared in that time, and it brings pictures, not behaviour.
      </p>

      {#if borrowed}
        <p class="notice" role="status">
          {borrowed}
          {#if previous}<button type="button" class="small" onclick={undo}>Undo</button>{/if}
        </p>
      {/if}

      {#if analysis.look.sprites.length}
        <div class="sprites">
          {#each analysis.look.sprites as sprite}
            <div class="sprite">
              <div
                class="pixels"
                style:background={cssColor(analysis.look.screen?.backgroundColor ?? 0)}
                aria-hidden="true"
              >
                {#each trimmed(sprite.rows) as row}
                  {#each row as on}
                    <span style:background={on ? cssColor(sprite.color) : 'transparent'}></span>
                  {/each}
                {/each}
              </div>
              <div class="sprite-buttons">
                <button type="button" class="small" onclick={() => useSprite(sprite, 'player')}>Use as player</button>
                <button type="button" class="small" onclick={() => useSprite(sprite, 'enemy')}>Use as {enemyLabel}</button>
              </div>
              {#if sprite.note}<p class="muted tiny">{sprite.note}</p>{/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">No sprites appeared while Cartwright was watching.</p>
      {/if}

      {#if analysis.look.screen}
        {@const screen = analysis.look.screen}
        <div class="screens">
          <figure>
            <BlockCanvas rows={screen.lines} blockWidth={7} rowHeight={1.1} label="The background as the game draws it" />
            <figcaption>As the game draws it</figcaption>
          </figure>
          <figure>
            <BlockCanvas
              rows={screen.playfield.map((blocks) => ({ blocks, color: screen.wallColor, background: screen.backgroundColor }))}
              blockWidth={7}
              rowHeight={17.6}
              label="The background as Cartwright can draw it"
            />
            <figcaption>
              As Cartwright can draw it{screen.note ? ` (${screen.note})` : ''}
              <button type="button" class="small" onclick={useScreen}>Use as my screen</button>
            </figcaption>
          </figure>
        </div>
      {:else}
        <p class="muted">The game drew no background blocks while Cartwright was watching.</p>
      {/if}
    </section>
  {/if}

  {#if analysis.listing.length}
    <section>
      <div class="head">
        <h3>The program</h3>
        <div class="row tight">
          <label class="check"><input type="checkbox" bind:checked={showData} /> Show pictures and tables</label>
          <button type="button" class="small" onclick={saveListing}>Save listing</button>
        </div>
      </div>
      <p class="muted">
        The cartridge turned back into assembly language, with the console's parts named and described.
        Cartwright follows the program from where it starts, so anything it could not reach is shown as data.
        This is a best effort, not the original source.
      </p>
      <!-- Focusable so the long listing can be scrolled from the keyboard. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre class="listing" tabindex="0">{listing}</pre>
    </section>
  {/if}
{/if}

<style>
  .help,
  .muted {
    color: var(--text-muted);
    font-size: 13px;
  }
  .help {
    margin: 6px 0 12px;
  }
  .tiny {
    font-size: 12px;
    margin: 0;
    max-width: 150px;
  }
  .notice {
    margin: 10px 0;
    padding: 10px 12px;
    font-size: 14px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .quiet-notice {
    font-size: 13px;
    color: var(--text-muted);
  }
  .notice button {
    margin-left: 8px;
  }
  .error {
    color: var(--danger);
  }
  .drop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 14px;
    border: 2px dashed var(--border);
    border-radius: 10px;
  }
  .drop.dragging {
    border-color: var(--accent);
    background: var(--surface-2);
  }
  section {
    margin-top: 22px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 15px;
  }
  .kind {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    margin: 0 8px;
    color: var(--text);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 10px;
  }
  .row.tight {
    margin-top: 0;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
  }
  .facts {
    margin: 6px 0 0;
    padding-left: 20px;
    font-size: 14px;
  }
  .explanation {
    margin: 0 0 8px;
    white-space: pre-wrap;
  }
  .sprites {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 10px;
  }
  .sprite {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
  }
  .pixels {
    display: grid;
    grid-template-columns: repeat(8, 9px);
    grid-auto-rows: 9px;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .sprite-buttons {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .screens {
    display: flex;
    flex-wrap: wrap;
    gap: 18px;
    margin-top: 16px;
  }
  figure {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
    max-width: 100%;
  }
  figcaption {
    font-size: 13px;
    color: var(--text-muted);
    max-width: 290px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .listing {
    max-height: 480px;
    overflow: auto;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    font-size: 12px;
    line-height: 1.45;
    margin: 8px 0 0;
  }
</style>

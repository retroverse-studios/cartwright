<script lang="ts">
  import Tv from './Tv.svelte';
  import { aSize, sizeName } from '../lib/cartridge';
  import type { GeneratedCode } from '../lib/codegen';
  import { FIT_HELP } from '../lib/fit';
  import type { PlayStatus, TvHandle } from '../lib/stores/project.svelte';

  /** "an 8K", "a 16K". */
  const an = (size: string) => `${size.startsWith('8') ? 'an' : 'a'} ${size}`;

  type GeneratedState = ({ ok: true } & GeneratedCode) | { ok: false; message: string };

  interface Props {
    status: PlayStatus;
    generated: GeneratedState;
    /** The program that was built, which differs from the plain one when parts moved to other banks. */
    shownSource: string;
    autoUpdate: boolean;
    slowFrame: number;
    fileNote: string;
    /** What Download ROM just saved, or ''. */
    savedNote: string;
    /** What Play and Download ROM build on the open tab, such as "your game". */
    downloadWhat: string;
    storageWarning: string;
    isCodeTab: boolean;
    onhelp: (section: string) => void;
    ontv: (handle: TvHandle | null) => void;
  }

  let {
    status,
    generated,
    shownSource,
    autoUpdate = $bindable(),
    slowFrame,
    fileNote,
    savedNote,
    downloadWhat,
    storageWarning,
    isCodeTab,
    onhelp,
    ontv,
  }: Props = $props();

  let tv = $state<Tv>();
  $effect(() => {
    ontv(tv ?? null);
    return () => ontv(null);
  });
</script>

<section class="play">
  <Tv bind:this={tv} />
  <div class="status" role="status">
    {#if status.kind === 'building'}
      Building your cartridge…
    {:else if status.kind === 'running'}
      <span>Running your game, built as {aSize(status.cartridge)} cartridge. Arrow keys move, Space is the fire button.</span>
    {:else if status.kind === 'tune'}
      <span>Playing {status.what}. Download ROM saves the whole tune as a cartridge.</span>
    {:else if status.kind === 'code'}
      <span>Running {status.name}, built as {aSize(status.cartridge)} cartridge. Arrow keys move, Space is the fire button.</span>
    {:else if status.kind === 'rom'}
      <span>Playing {status.name}. Arrow keys move, Space is the fire button. Press Play to go back to your game. Download ROM saves {downloadWhat}, not this cartridge.</span>
    {:else if status.kind === 'error'}
      <strong class="error">{status.message}</strong>
      {#if status.details.length && status.help}
        <ul class="error-advice">
          {#each status.details as line}<li>{line}</li>{/each}
        </ul>
      {:else if status.details.length}
        <pre class="error-details">{status.details.slice(0, 8).join('\n')}</pre>
      {/if}
      {#if status.help}
        {@const section = status.help}
        <button type="button" class="more" onclick={() => onhelp(section)}>What can I do when a game will not fit?</button>
      {/if}
    {:else}
      Nothing playing. <strong>Play</strong> builds {downloadWhat} and runs it here. <strong>Download ROM</strong> builds it and saves the cartridge file.
    {/if}
  </div>

  {#if storageWarning}<p class="notice error" role="alert">{storageWarning}</p>{/if}
  {#if fileNote}<p class="notice error" role="alert">{fileNote}</p>{/if}
  {#if savedNote}<p class="notice" role="status">{savedNote}</p>{/if}

  {#if isCodeTab}
    <!-- The notes and meters below are about the Sprites, Screen and Rules game. -->
  {:else if !generated.ok}
    <p class="notice error">{generated.message}</p>
  {:else if generated.warnings.length}
    <ul class="notice">
      {#each generated.warnings as warning}
        <li>{warning}</li>
      {/each}
    </ul>
  {/if}

  <label class="check">
    <input type="checkbox" bind:checked={autoUpdate} />
    Update the game as I edit
  </label>

  {#if status.kind === 'running' && !isCodeTab}
    {@const pct = Math.round((status.used / status.room) * 100)}
    {@const banked = status.cartridge > status.room}
    {#if slowFrame > 0}
      <p class="notice">
        This game sometimes takes too long to think. A frame came to {slowFrame} TV lines and a TV
        expects 262, so the picture will jump now and then. Use fewer rules, or fewer steps in each rule.
        <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>Why?</button>
      </p>
    {/if}
    {#if status.outgrew > 0}
      <p class="notice">
        This game is {status.outgrew.toLocaleString()} bytes too big for {an(sizeName(status.outgrewSize))} cartridge{status.outgrewSize > 4096 ? ' with everything in one bank' : ''},
        so Cartwright made it {an(sizeName(status.cartridge))} one{status.cartridge === status.outgrewSize ? ' with its parts in different banks' : ''}. It plays the same.
        {status.moved}
        <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>What does that mean?</button>
      </p>
    {/if}
    <div class="meter">
      <div class="meter-label">
        <span>
          Cartridge space{banked ? `, ${sizeName(status.cartridge)} cartridge` : ''}
          <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>What if it fills up?</button>
        </span>
        <span>{status.used.toLocaleString()} of {status.room.toLocaleString()} bytes{banked ? ' in bank 1' : ''} ({pct}%)</span>
      </div>
      <div class="bar" role="meter" aria-valuemin="0" aria-valuemax={status.room} aria-valuenow={status.used} aria-label="Cartridge space used">
        <div class="fill" style:width="{pct}%"></div>
      </div>
    </div>
  {/if}
  {#if generated.ok && !isCodeTab}
    {@const pct = Math.round((generated.variablesUsed / generated.variablesTotal) * 100)}
    <div class="meter">
      <div class="meter-label">
        <span>Memory for the game <button type="button" class="more" onclick={() => onhelp('tabs')}>What uses it?</button></span>
        <span>{generated.variablesUsed} of {generated.variablesTotal} bytes ({pct}%)</span>
      </div>
      <div class="bar" role="meter" aria-valuemin="0" aria-valuemax={generated.variablesTotal} aria-valuenow={generated.variablesUsed} aria-label="Game memory used">
        <div class="fill" style:width="{pct}%"></div>
      </div>
    </div>
  {/if}

  {#if generated.ok && !isCodeTab}
    <details class="code">
      <summary>See the code Cartwright wrote</summary>
      <p class="help">This is batari Basic, a simple language for the 2600. Cartwright writes it for you from what you draw and the rules you set. Reading it is a good way to learn.</p>
      <pre>{shownSource || generated.source}</pre>
    </details>
  {/if}
</section>

<style>
  .play {
    display: flex;
    flex-direction: column;
    gap: 12px;
    position: sticky;
    top: 16px;
    min-width: 0;
  }
  @media (max-width: 960px) {
    .play {
      position: static;
      order: -1;
    }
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
  .status {
    font-size: 14px;
    min-height: 20px;
  }
  .error {
    color: var(--danger);
  }
  .error-details {
    font-size: 12px;
    white-space: pre-wrap;
    color: var(--text-muted);
  }
  .error-advice {
    margin: 6px 0;
    padding-left: 20px;
    font-size: 13px;
  }
  .notice {
    margin: 0;
    padding: 10px 12px 10px 28px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  p.notice {
    padding-left: 12px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    padding-top: 4px;
  }
  .meter-label {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    color: var(--text-muted);
    margin-bottom: 4px;
  }
  .bar {
    height: 8px;
    background: var(--surface-2);
    border-radius: 4px;
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
  }
  .help {
    color: var(--text-muted);
    font-size: 13px;
    margin: 6px 0 12px;
  }
  .code summary {
    cursor: pointer;
    font-size: 14px;
  }
  .code pre {
    max-height: 360px;
    overflow: auto;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    font-size: 12px;
    line-height: 1.45;
  }
</style>

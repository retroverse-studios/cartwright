<script lang="ts">
  // The emulator screen. Keys reach the game only while the TV has focus,
  // so typing in the editor never moves the player.
  import { onMount } from 'svelte';
  import { Emulator } from '../lib/emulator';

  let canvas: HTMLCanvasElement;
  let screen: HTMLDivElement;
  let emulator: Emulator | null = null;
  let running = $state(false);
  let focused = $state(false);
  // The difficulty switches, kept here because the emulator sets them back to B
  // each time a game starts.
  let left = $state<'A' | 'B'>('B');
  let right = $state<'A' | 'B'>('B');

  onMount(() => {
    emulator = new Emulator(canvas, screen);
    const onResize = () => emulator?.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      void emulator?.dispose();
    };
  });

  export async function play(rom: Uint8Array, { focus = true }: { focus?: boolean } = {}) {
    if (!emulator) throw new Error('The emulator is not ready yet.');
    await emulator.play(rom);
    emulator.setDifficulty(0, left);
    emulator.setDifficulty(1, right);
    running = true;
    emulator.resize();
    if (focus) screen.focus();
  }

  /** Switches the console off: the picture freezes and the sound stops. */
  export async function stop() {
    held = null;
    await emulator?.stop();
    running = false;
  }

  /** Reset and Select spring back, so they are held only while the button is down. */
  let held: 'reset' | 'select' | null = null;
  function pressSwitch(which: 'reset' | 'select') {
    if (held === which) return;
    held = which;
    emulator?.press(which, true);
  }
  function releaseSwitch(which: 'reset' | 'select', focusScreen = true) {
    if (held !== which) return;
    held = null;
    emulator?.press(which, false);
    if (focusScreen) screen.focus();
  }

  function setSwitch(player: 0 | 1, setting: 'A' | 'B') {
    if (player === 0) left = setting;
    else right = setting;
    emulator?.setDifficulty(player, setting);
    screen.focus();
  }

  export async function reset() {
    await emulator?.reset();
    screen.focus();
  }
</script>

<!-- The screen must take keyboard focus so the game, not the page, gets the arrow keys. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="tv"
  class:focused
  bind:this={screen}
  tabindex="0"
  role="application"
  aria-label="Game screen. Click here, then use the arrow keys."
  onfocus={() => (focused = true)}
  onblur={() => (focused = false)}
>
  <canvas bind:this={canvas}></canvas>
  {#if !running}
    <p class="hint"><span>Press <strong>Play</strong> to build your game and run it here.</span></p>
  {:else if !focused}
    <p class="hint overlay">Click the screen to control the game</p>
  {/if}
</div>

<div class="switches" aria-label="Console switches">
  {#each ['reset', 'select'] as const as which}
    <button
      type="button"
      class="small"
      disabled={!running}
      onpointerdown={() => pressSwitch(which)}
      onpointerup={() => releaseSwitch(which, true)}
      onpointercancel={() => releaseSwitch(which, false)}
      onpointerleave={() => releaseSwitch(which, false)}
      onblur={() => releaseSwitch(which, false)}
      onkeydown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) pressSwitch(which);
        }
      }}
      onkeyup={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          releaseSwitch(which, true);
        }
      }}
      title={which === 'reset' ? 'The console\'s Reset switch: most games start again' : 'The console\'s Select switch: many games use it to choose a game or a setting'}
    >
      {which === 'reset' ? 'Reset' : 'Select'}
    </button>
  {/each}
  {#each [0, 1] as const as player}
    {@const value = player === 0 ? left : right}
    <span class="difficulty" role="radiogroup" aria-label={player === 0 ? 'Left difficulty switch' : 'Right difficulty switch'}>
      <span class="label">{player === 0 ? 'Left' : 'Right'} difficulty</span>
      {#each ['A', 'B'] as const as setting}
        <button
          type="button"
          role="radio"
          class="small"
          class:on={value === setting}
          aria-checked={value === setting}
          disabled={!running}
          onclick={() => setSwitch(player, setting)}
          title={setting === 'A' ? 'A: the harder setting' : 'B: the easier setting'}
        >
          {setting}
        </button>
      {/each}
    </span>
  {/each}
</div>

<style>
  .switches {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    font-size: 13px;
  }
  .difficulty {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .difficulty .label {
    color: var(--text-muted);
    margin-right: 2px;
  }
  .difficulty button {
    min-width: 30px;
  }
  .difficulty button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .tv {
    position: relative;
    aspect-ratio: 4 / 3;
    width: 100%;
    background: #000;
    border-radius: 10px;
    overflow: hidden;
    outline: 2px solid transparent;
    outline-offset: 2px;
    box-shadow: 0 0 0 1px var(--border);
  }
  .tv.focused {
    outline-color: var(--accent);
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .hint {
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-items: center;
    color: #c8c8c8;
    font-size: 15px;
    text-align: center;
    padding: 16px;
  }
  .hint.overlay {
    inset: auto 0 0 0;
    padding: 8px;
    background: rgb(0 0 0 / 0.6);
    font-size: 13px;
  }
</style>

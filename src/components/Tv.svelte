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

  export async function play(rom: Uint8Array, { focus = true, cartridgeType }: { focus?: boolean; cartridgeType?: string } = {}) {
    if (!emulator) throw new Error('The emulator is not ready yet.');
    await emulator.play(rom, cartridgeType);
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

  // On-screen touch joystick for phones/tablets, driving the same KeyboardIO listener.
  const JOY_KEYS: Record<'up' | 'down' | 'left' | 'right' | 'fire', { key: string; code: string; keyCode: number }> = {
    left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
    right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
    fire: { key: ' ', code: 'Space', keyCode: 32 },
  };
  let heldJoy = $state<Record<'up' | 'down' | 'left' | 'right' | 'fire', boolean>>({
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
  });
  function setJoy(dir: 'up' | 'down' | 'left' | 'right' | 'fire', down: boolean) {
    if (!running || heldJoy[dir] === down) return;
    heldJoy[dir] = down;
    const spec = JOY_KEYS[dir];
    screen?.dispatchEvent(
      new KeyboardEvent(down ? 'keydown' : 'keyup', {
        key: spec.key,
        code: spec.code,
        keyCode: spec.keyCode,
        which: spec.keyCode,
        bubbles: true,
      }),
    );
  }

  function onDifficultyKey(e: KeyboardEvent, player: 0 | 1, setting: 'A' | 'B') {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const next: 'A' | 'B' = setting === 'A' ? 'B' : 'A';
    setSwitch(player, next);
    (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`[data-diff="${next}"]`)?.focus();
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

<div class="switches" role="group" aria-label="Console switches">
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
          data-diff={setting}
          tabindex={value === setting ? 0 : -1}
          class="small"
          class:on={value === setting}
          aria-checked={value === setting}
          disabled={!running}
          onclick={() => setSwitch(player, setting)}
          onkeydown={(e) => onDifficultyKey(e, player, setting)}
          title={setting === 'A' ? 'A: the harder setting' : 'B: the easier setting'}
        >
          {setting}
        </button>
      {/each}
    </span>
  {/each}
</div>

{#if running}
  <div class="touch-pad" role="group" aria-label="On-screen joystick">
    <div class="dpad">
      <button type="button" class="pad up" class:held={heldJoy.up} aria-label="Up" onpointerdown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setJoy('up', true); }} onpointerup={() => setJoy('up', false)} onpointercancel={() => setJoy('up', false)} onblur={() => setJoy('up', false)}>▲</button>
      <button type="button" class="pad left" class:held={heldJoy.left} aria-label="Left" onpointerdown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setJoy('left', true); }} onpointerup={() => setJoy('left', false)} onpointercancel={() => setJoy('left', false)} onblur={() => setJoy('left', false)}>◀</button>
      <button type="button" class="pad right" class:held={heldJoy.right} aria-label="Right" onpointerdown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setJoy('right', true); }} onpointerup={() => setJoy('right', false)} onpointercancel={() => setJoy('right', false)} onblur={() => setJoy('right', false)}>▶</button>
      <button type="button" class="pad down" class:held={heldJoy.down} aria-label="Down" onpointerdown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setJoy('down', true); }} onpointerup={() => setJoy('down', false)} onpointercancel={() => setJoy('down', false)} onblur={() => setJoy('down', false)}>▼</button>
    </div>
    <button type="button" class="pad fire" class:held={heldJoy.fire} aria-label="Fire" onpointerdown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setJoy('fire', true); }} onpointerup={() => setJoy('fire', false)} onpointercancel={() => setJoy('fire', false)} onblur={() => setJoy('fire', false)}>Fire</button>
  </div>
{/if}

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
  .touch-pad {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-top: 8px;
    touch-action: none;
    user-select: none;
  }
  @media (pointer: coarse) {
    .touch-pad {
      display: flex;
    }
  }
  .dpad {
    display: grid;
    grid-template-columns: repeat(3, 44px);
    grid-template-rows: repeat(3, 44px);
    gap: 4px;
  }
  .pad {
    display: grid;
    place-items: center;
    padding: 0;
    min-width: 44px;
    min-height: 44px;
    touch-action: none;
  }
  .pad.up { grid-column: 2; grid-row: 1; }
  .pad.left { grid-column: 1; grid-row: 2; }
  .pad.right { grid-column: 3; grid-row: 2; }
  .pad.down { grid-column: 2; grid-row: 3; }
  .pad.fire {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    font-weight: 600;
  }
  .pad.held {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
</style>

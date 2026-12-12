<script lang="ts">
  // The 2600's 128 NTSC colours: 16 hues across, 8 brightness levels down.
  import { HUES, LUMAS, basicHex, colorValue, cssColor } from '../lib/palette';

  interface Props {
    value: number;
    label: string;
  }
  let { value = $bindable(), label }: Props = $props();

  let open = $state(false);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  let swatchesEl = $state<HTMLDivElement | null>(null);

  const HUE_NAMES = [
    'Grey', 'Gold', 'Yellow-orange', 'Red-orange', 'Red', 'Magenta', 'Purple', 'Indigo',
    'Blue', 'Sky blue', 'Cyan', 'Teal', 'Green', 'Yellow-green', 'Olive', 'Amber',
  ];

  function close(returnFocus = false) {
    open = false;
    if (returnFocus) trigger?.focus();
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) close(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    // Move focus to the selected swatch when opened.
    queueMicrotask(() => {
      const selected = swatchesEl?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      selected?.focus();
    });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  function onSwatchKey(e: KeyboardEvent, hue: number, luma: number) {
    let nh = hue;
    let nl = luma;
    if (e.key === 'ArrowRight') nh = (hue + 1) % HUES;
    else if (e.key === 'ArrowLeft') nh = (hue + HUES - 1) % HUES;
    else if (e.key === 'ArrowDown') nl = (luma + 1) % LUMAS;
    else if (e.key === 'ArrowUp') nl = (luma + LUMAS - 1) % LUMAS;
    else return;
    e.preventDefault();
    swatchesEl?.querySelector<HTMLButtonElement>(`[data-hue="${nh}"][data-luma="${nl}"]`)?.focus();
  }
</script>

<div class="picker" bind:this={root}>
  <button
    type="button"
    class="current"
    bind:this={trigger}
    aria-expanded={open}
    aria-haspopup="listbox"
    onclick={() => (open = !open)}
    title="Choose a colour"
  >
    <span class="chip" style:background={cssColor(value)}></span>
    <span>{label}</span>
    <code>{basicHex(value)}</code>
  </button>

  {#if open}
    <div class="swatches" bind:this={swatchesEl} role="listbox" aria-label="{label} colour">
      {#each Array.from({ length: LUMAS }, (_, l) => l) as luma}
        {#each Array.from({ length: HUES }, (_, h) => h) as hue}
          {@const v = colorValue(hue, luma)}
          {@const selected = v === (value & 0xfe)}
          <button
            type="button"
            role="option"
            tabindex={selected ? 0 : -1}
            aria-selected={selected}
            aria-label="{HUE_NAMES[hue]}, brightness {luma + 1} of {LUMAS}, {basicHex(v)}"
            data-hue={hue}
            data-luma={luma}
            class="swatch"
            style:background={cssColor(v)}
            title="{HUE_NAMES[hue]} {luma + 1} ({basicHex(v)})"
            onkeydown={(e) => onSwatchKey(e, hue, luma)}
            onclick={() => {
              value = v;
              close(true);
            }}
          ></button>
        {/each}
      {/each}
    </div>
  {/if}
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .current {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    align-self: flex-start;
  }
  .chip {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1px solid var(--border);
  }
  code {
    color: var(--text-muted);
    font-size: 12px;
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(16, 24px);
    grid-auto-rows: 24px;
    gap: 2px;
    padding: 6px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    width: max-content;
    max-width: 100%;
    overflow-x: auto;
  }
  .swatch {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 3px;
    cursor: pointer;
  }
  .swatch[aria-selected='true'] {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>

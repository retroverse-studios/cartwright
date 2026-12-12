<script lang="ts">
  // A grid of on/off cells you paint by clicking or dragging.
  // The first cell you touch decides whether the drag paints or erases.
  interface Props {
    rows: boolean[][];
    onColor: string;
    offColor: string;
    /** Cell width and height in CSS pixels. */
    cellWidth: number;
    cellHeight: number;
    label: string;
    /** When set, clicking a cell calls this instead of painting. */
    onpick?: (row: number, col: number) => void;
  }
  let { rows = $bindable(), onColor, offColor, cellWidth, cellHeight, label, onpick }: Props = $props();

  let gridEl: HTMLDivElement;
  let painting = $state(false);
  let paintValue = true;
  let activeR = $state(0);
  let activeC = $state(0);

  const rowCount = $derived(rows.length);
  const colCount = $derived(rows[0]?.length ?? 0);

  function cellFromPoint(clientX: number, clientY: number): { r: number; c: number } | null {
    const rect = gridEl.getBoundingClientRect();
    // 1px border + 1px gap between cells.
    const x = clientX - rect.left - 1;
    const y = clientY - rect.top - 1;
    if (x < 0 || y < 0) return null;
    const c = Math.floor(x / (cellWidth + 1));
    const r = Math.floor(y / (cellHeight + 1));
    if (r < 0 || r >= rowCount || c < 0 || c >= colCount) return null;
    return { r, c };
  }

  function down(event: PointerEvent) {
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    activeR = cell.r;
    activeC = cell.c;
    if (onpick) {
      onpick(cell.r, cell.c);
      return;
    }
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    painting = true;
    paintValue = !rows[cell.r][cell.c];
    rows[cell.r][cell.c] = paintValue;
  }

  function move(event: PointerEvent) {
    if (!painting) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    if (rows[cell.r]?.[cell.c] !== undefined && rows[cell.r][cell.c] !== paintValue) {
      rows[cell.r][cell.c] = paintValue;
    }
  }

  function up() {
    painting = false;
  }

  function focusCell(r: number, c: number) {
    activeR = Math.min(Math.max(0, r), Math.max(0, rowCount - 1));
    activeC = Math.min(Math.max(0, c), Math.max(0, colCount - 1));
    const el = gridEl?.querySelector<HTMLElement>(`[data-r="${activeR}"][data-c="${activeC}"]`);
    el?.focus();
  }

  function onCellKey(event: KeyboardEvent, r: number, c: number) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusCell(r, c + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusCell(r, c - 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusCell(r + 1, c);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusCell(r - 1, c);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusCell(r, 0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusCell(r, colCount - 1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (onpick) onpick(r, c);
      else if (rows[r]?.[c] !== undefined) rows[r][c] = !rows[r][c];
    }
  }
</script>

<div
  class="grid"
  class:picking={!!onpick}
  bind:this={gridEl}
  role="grid"
  tabindex="-1"
  aria-label={label}
  style:--cols={colCount}
  style:--cw="{cellWidth}px"
  style:--ch="{cellHeight}px"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  {#each rows as row, r}
    <div class="grid-row" role="row">
      {#each row as on, c}
        <div
          class="cell"
          role="gridcell"
          tabindex={r === Math.min(activeR, rowCount - 1) && c === Math.min(activeC, colCount - 1) ? 0 : -1}
          aria-selected={on}
          aria-label="Row {r + 1}, column {c + 1}, {on ? 'filled' : 'empty'}"
          data-cell
          data-r={r}
          data-c={c}
          style:background={on ? onColor : offColor}
          onfocus={() => {
            activeR = r;
            activeC = c;
          }}
          onkeydown={(e) => onCellKey(e, r, c)}
        ></div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--cw));
    grid-auto-rows: var(--ch);
    gap: 1px;
    background: var(--grid-line);
    border: 1px solid var(--grid-line);
    width: max-content;
    touch-action: none;
    user-select: none;
    cursor: crosshair;
  }
  .grid-row {
    display: contents;
  }
  .grid.picking {
    cursor: pointer;
  }
  .cell {
    width: var(--cw);
    height: var(--ch);
  }
  .cell:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    position: relative;
    z-index: 1;
  }
</style>

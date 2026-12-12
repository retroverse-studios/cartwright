<script lang="ts">
  import ColorPicker from './ColorPicker.svelte';
  import ScreenEditor from './ScreenEditor.svelte';
  import { emptyRows, geometry, MAX_SCREENS, PLAYFIELD_WIDTH, type Detail, type Project } from '../lib/project';

  interface Props {
    project: Project;
    ondetail: (detail: Detail) => void;
    onhelp: (section: string) => void;
  }

  let { project = $bindable(), ondetail, onhelp }: Props = $props();

  /** Which screen the Screen tab is painting: 0 is the first. */
  let screenShown = $state(0);
  $effect(() => {
    if (screenShown > project.moreScreens.length) screenShown = project.moreScreens.length;
  });

  const shownRows = () => (screenShown === 0 ? project.playfield : project.moreScreens[screenShown - 1]);
  function setShownRows(rows: boolean[][]) {
    if (screenShown === 0) project.playfield = rows;
    else project.moreScreens[screenShown - 1] = rows;
  }

  function clearScreen() {
    setShownRows(emptyRows(PLAYFIELD_WIDTH, geometry(project.detail).rows));
  }

  function addBorder() {
    const rows = shownRows();
    setShownRows(rows.map((row, r) => row.map((on, c) => on || r === 0 || r === rows.length - 1 || c === 0 || c === PLAYFIELD_WIDTH - 1)));
  }

  function addScreen() {
    project.moreScreens.push(shownRows().map((row) => [...row]));
    screenShown = project.moreScreens.length;
  }

  function deleteScreen() {
    if (screenShown === 0) return;
    if (!confirm(`Delete screen ${screenShown + 1}? This cannot be undone.`)) return;
    project.moreScreens.splice(screenShown - 1, 1);
    screenShown = Math.min(screenShown, project.moreScreens.length);
  }

  function onScreenTabKey(e: KeyboardEvent, index: number, total: number) {
    let next: number;
    if (e.key === 'ArrowRight') next = (index + 1) % total;
    else if (e.key === 'ArrowLeft') next = (index - 1 + total) % total;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = total - 1;
    else return;
    e.preventDefault();
    screenShown = next;
    (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`[data-screen-tab="${next}"]`)?.focus();
  }
</script>

<div class="panel">
  <div class="panel-head">
    <h2>Screen</h2>
    <div class="row-buttons">
      <button type="button" class="quiet small" onclick={addBorder}>Add border</button>
      <button type="button" class="quiet small" onclick={clearScreen}>Clear</button>
    </div>
  </div>
  <p class="help">
    The background picture: 32 blocks across, {geometry(project.detail).rows} down. Blocks are taller than they are wide because the 2600 draws them that way.
    The sprites are shown where they start.
    <button type="button" class="more" onclick={() => onhelp('tabs')}>More about this tab</button>
  </p>
  <div class="screens-bar">
    <div class="screens" role="tablist" aria-label="Screens">
      {#each [project.playfield, ...project.moreScreens] as _, i}
        <button
          type="button"
          role="tab"
          data-screen-tab={i}
          tabindex={screenShown === i ? 0 : -1}
          class="small"
          class:on={screenShown === i}
          aria-selected={screenShown === i}
          onclick={() => (screenShown = i)}
          onkeydown={(e) => onScreenTabKey(e, i, 1 + project.moreScreens.length)}
        >
          Screen {i + 1}
        </button>
      {/each}
    </div>
    <div class="screen-actions">
      {#if project.moreScreens.length < MAX_SCREENS - 1}
        <button type="button" class="quiet small" onclick={addScreen}>+ Add a screen</button>
      {/if}
      {#if screenShown > 0}
        <button type="button" class="quiet small" onclick={deleteScreen}>Delete screen {screenShown + 1}</button>
      {/if}
    </div>
  </div>
  {#if project.moreScreens.length}
    <p class="help">A rule with "go to the next screen" moves between them, and after the last comes back to the first.</p>
  {/if}
  <ScreenEditor bind:project screen={screenShown} />
  <div class="controls inline">
    <ColorPicker bind:value={project.playfieldColor} label="Walls" />
    <ColorPicker bind:value={project.backgroundColor} label="Background" />
    <label class="check">
      <input type="checkbox" bind:checked={project.solidWalls} />
      Walls are solid
    </label>
    <label class="check" title="The console has two shots. Joined-up rows use one of them; with thin gaps between rows, the second sprite can shoot too.">
      <input type="checkbox" bind:checked={project.rowGaps} />
      Gaps between rows (lets {project.enemy.name.trim() || 'the second sprite'} shoot)
    </label>
  </div>
  <fieldset class="detail">
    <legend>Background detail</legend>
    <label class="check">
      <input type="radio" name="detail" checked={project.detail === 'standard'} onchange={() => ondetail('standard')} />
      <span>Standard: {geometry('standard').rows} rows. Fits the smallest cartridge.</span>
    </label>
    <label class="check">
      <input type="radio" name="detail" checked={project.detail === 'fine'} onchange={() => ondetail('fine')} />
      <span>Fine: {geometry('fine').rows} thinner rows, nearly three times as many. Needs an 8K cartridge with an extra memory chip, which also gives the game 48 more bytes of memory.</span>
    </label>
    <button type="button" class="more" onclick={() => onhelp('machine')}>Why does finer cost more?</button>
  </fieldset>
</div>

<style>
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px;
    min-width: 0;
  }
  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 16px;
    margin: 0;
  }
  .help {
    color: var(--text-muted);
    font-size: 13px;
    margin: 6px 0 12px;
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
  .row-buttons {
    display: flex;
    gap: 6px;
  }
  .screens-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-bottom: 10px;
  }
  .screen-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .screens {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .screens .on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .controls.inline {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 14px;
    margin-top: 12px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    padding-top: 4px;
  }
  .detail {
    border: 1px solid var(--border);
    border-radius: 8px;
    margin: 14px 0 0;
    padding: 8px 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: flex-start;
  }
  .detail legend {
    font-size: 13px;
    color: var(--text-muted);
    padding: 0 4px;
  }
</style>

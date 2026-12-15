<script lang="ts">
  interface Props {
    projectName: string;
    playLabel: string;
    building: boolean;
    /** True while Download ROM is building. */
    saving: boolean;
    /** What Download ROM builds on the open tab, such as "your game". */
    downloadWhat: string;
    canUndo: boolean;
    canRedo: boolean;
    onplay: () => void;
    ondownload: () => void;
    onsave: () => void;
    onopen: () => void;
    onstartover: () => void;
    onundo: () => void;
    onredo: () => void;
  }

  let {
    projectName = $bindable(),
    playLabel,
    building,
    saving,
    downloadWhat,
    canUndo,
    canRedo,
    onplay,
    ondownload,
    onsave,
    onopen,
    onstartover,
    onundo,
    onredo,
  }: Props = $props();
</script>

<header class="topbar">
  <div class="brand">
    <span class="logo" aria-hidden="true"></span>
    <h1 class="name">Cartwright</h1>
  </div>
  <label class="project-name">
    <span class="visually-hidden">Game name</span>
    <input bind:value={projectName} maxlength="40" />
  </label>
  <div class="actions">
    <button type="button" class="primary" onclick={onplay} disabled={building}>
      {playLabel}
    </button>
    <button
      type="button"
      onclick={ondownload}
      disabled={saving}
      title="Build {downloadWhat} as it is now and save the cartridge file (.bin) for Stella or a real console"
    >
      {saving ? 'Building…' : 'Download ROM'}
    </button>
    <button type="button" class="quiet" onclick={onundo} disabled={!canUndo} title="Undo the last project change">Undo</button>
    <button type="button" class="quiet" onclick={onredo} disabled={!canRedo} title="Redo the undone change">Redo</button>
    <button type="button" class="quiet" onclick={onsave} title="Save the Sprites, Screen and Rules game as a file you can open again">Save project</button>
    <button type="button" class="quiet" onclick={onopen}>Open project</button>
    <button type="button" class="quiet" onclick={onstartover}>Start over</button>
  </div>
</header>

<style>
  .topbar {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    padding: 12px 20px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    font-size: 18px;
    letter-spacing: 0.02em;
  }
  .brand .name {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
  }
  .logo {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    background: linear-gradient(180deg, #c2410c 0 25%, #ea580c 25% 50%, #f59e0b 50% 75%, #facc15 75%);
  }
  .project-name input {
    font-size: 15px;
    padding: 6px 10px;
    min-width: 0;
    width: 220px;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-left: auto;
    flex-wrap: wrap;
  }
</style>

<script lang="ts">
  import ColorPicker from './ColorPicker.svelte';
  import RuleCards from './RuleCards.svelte';
  import { MAX_LIVES, type Project } from '../lib/project';

  interface Props {
    project: Project;
    onhelp: (section: string) => void;
  }

  let { project = $bindable(), onhelp }: Props = $props();
</script>

<div class="panel">
  <h2>Rules</h2>
  <p class="help">
    Rules turn a drawing into a game. Each one says what happens, and when.
    <button type="button" class="more" onclick={() => onhelp('tabs')}>What each rule does</button>
  </p>
  <div class="controls inline settings">
    <label class="field">
      <span>Lives at the start</span>
      <select bind:value={project.lives}>
        {#each Array.from({ length: MAX_LIVES + 1 }, (_, n) => n) as n}
          <option value={n}>{n === 0 ? 'No lives' : n}</option>
        {/each}
      </select>
    </label>
    <ColorPicker bind:value={project.scoreColor} label="Score and lives" />
    <label class="check">
      <input type="checkbox" bind:checked={project.playSong} />
      Play the tune from the Music tab
    </label>
  </div>
  <RuleCards
    bind:rules={project.rules}
    enemyName={project.enemy.name}
    lives={project.lives}
    enemyOn={project.enemy.enabled}
    solidWalls={project.solidWalls}
    enemyMoves={project.enemy.enabled && project.enemy.behavior !== 'still'}
    screens={1 + project.moreScreens.length}
    rowGaps={project.rowGaps}
  />
</div>

<style>
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px;
    min-width: 0;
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
  .controls.inline {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 14px;
    margin-top: 12px;
  }
  .controls.settings {
    margin: 0 0 16px;
    align-items: center;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    padding-top: 4px;
  }
</style>

<script lang="ts">
  import SpriteEditor from './SpriteEditor.svelte';
  import type { Project } from '../lib/project';

  interface Props {
    project: Project;
    onhelp: (section: string) => void;
  }

  let { project = $bindable(), onhelp }: Props = $props();
  const enemyLabel = $derived(project.enemy.name.trim() || 'Second sprite');
</script>

<div class="panel">
  <h2>Player</h2>
  <p class="help">
    The sprite you steer. 8 pixels wide, up to 16 tall, one colour. Click or drag to draw.
    <button type="button" class="more" onclick={() => onhelp('machine')}>Why so small?</button>
  </p>
  <SpriteEditor bind:sprite={project.player.sprite} backgroundColor={project.backgroundColor} label="Player sprite">
    <label class="field">
      <span>Speed</span>
      <input type="range" min="1" max="4" step="1" bind:value={project.player.speed} />
      <output>{project.player.speed}</output>
    </label>
  </SpriteEditor>
</div>

<div class="panel">
  <div class="panel-head">
    <h2>{enemyLabel}</h2>
    <label class="check">
      <input type="checkbox" bind:checked={project.enemy.enabled} />
      In the game
    </label>
  </div>
  <p class="help">The second sprite: an enemy, a coin, a key. The rules decide what it means.</p>
  {#if project.enemy.enabled}
    <SpriteEditor bind:sprite={project.enemy.sprite} backgroundColor={project.backgroundColor} label="Second sprite">
      <label class="field stack">
        <span>Name</span>
        <input class="text" bind:value={project.enemy.name} maxlength="16" />
      </label>
      <label class="field stack">
        <span>How it moves</span>
        <select bind:value={project.enemy.behavior}>
          <option value="still">Stays still</option>
          <option value="chase">Chases the player</option>
          <option value="patrol-h">Walks left and right</option>
          <option value="patrol-v">Walks up and down</option>
        </select>
      </label>
      {#if project.enemy.behavior !== 'still'}
        <label class="field stack">
          <span>How fast</span>
          <select bind:value={project.enemy.pace}>
            <option value="slow">Slow</option>
            <option value="medium">Medium</option>
            <option value="fast">Fast</option>
          </select>
        </label>
      {/if}
    </SpriteEditor>
  {/if}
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
  .field {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .field.stack {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
  .field .text {
    padding: 6px 10px;
    width: 160px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    padding-top: 4px;
  }
</style>

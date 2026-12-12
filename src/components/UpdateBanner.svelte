<script lang="ts">
  // Desktop app only: says when a newer version exists and installs it when
  // asked. It never installs anything by itself.
  import { onMount } from 'svelte';
  import { check, type Update } from '@tauri-apps/plugin-updater';
  import { relaunch } from '@tauri-apps/plugin-process';

  type Stage = 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'installing' | 'failed';
  let stage = $state<Stage>('idle');
  let update = $state.raw<Update | null>(null);
  let progress = $state<number | null>(null);
  let message = $state('');
  /** True when the person asked, so "nothing new" and errors are worth saying. */
  let asked = false;

  async function look() {
    stage = 'checking';
    message = '';
    try {
      const found = await check({ timeout: 10_000 });
      if (found) {
        if (update && update !== found) void update.close();
        update = found;
        stage = 'available';
      } else {
        if (update) {
          void update.close();
          update = null;
        }
        stage = asked ? 'none' : 'idle';
      }
    } catch (e) {
      // Offline, or the update list could not be read. Stay quiet at start-up.
      stage = asked ? 'failed' : 'idle';
      message = `Cartwright could not check for a newer version. ${String((e as Error)?.message ?? e)}`;
    }
  }

  /** Checks now because the person asked to. */
  export function checkNow() {
    asked = true;
    return look();
  }

  onMount(() => {
    void look();
    return () => {
      void update?.close();
      update = null;
    };
  });

  async function install() {
    if (!update) return;
    stage = 'downloading';
    progress = 0;
    try {
      let total = 0;
      let done = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
        } else if (event.event === 'Progress') {
          done += event.data.chunkLength;
          progress = total > 0 ? Math.min(1, done / total) : null;
        } else {
          stage = 'installing';
          progress = 1;
        }
      });
      await relaunch();
    } catch (e) {
      stage = 'failed';
      message = `The update could not be installed. ${String((e as Error)?.message ?? e)}`;
    }
  }

  function later() {
    void update?.close();
    update = null;
    stage = 'idle';
  }
</script>

{#if stage !== 'idle' && stage !== 'checking'}
  <aside class="update" role="status" aria-live="polite">
    {#if stage === 'none'}
      <span>You have the newest version of Cartwright.</span>
      <button type="button" class="small quiet" onclick={() => (stage = 'idle')}>OK</button>
    {:else if stage === 'failed'}
      <span>{message}</span>
      <button type="button" class="small quiet" onclick={() => (stage = 'idle')}>OK</button>
    {:else if update}
      <span>
        <strong>Cartwright {update.version} is ready.</strong>
        {#if stage === 'available'}
          You have {update.currentVersion}. Your games and programs are kept.
        {:else if stage === 'downloading'}
          Downloading{progress === null ? '…' : ` ${Math.round(progress * 100)}%`}
        {:else}
          Installing…
        {/if}
      </span>
      {#if stage === 'available'}
        <span class="buttons">
          <button type="button" class="small primary" onclick={install}>Install and restart</button>
          <button type="button" class="small quiet" onclick={later}>Later</button>
        </span>
      {:else if stage === 'downloading'}
        <progress value={progress ?? undefined} max="1" aria-label="Update download progress"></progress>
      {/if}
    {/if}
  </aside>
{/if}

<style>
  .update {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    padding: 8px 20px;
    font-size: 14px;
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
  }
  .buttons {
    display: flex;
    gap: 8px;
  }
  .update .primary {
    min-width: 0;
  }
  progress {
    accent-color: var(--accent);
  }
</style>

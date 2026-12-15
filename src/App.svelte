<script lang="ts">
  import { onMount } from 'svelte';
  import Guide from './components/Guide.svelte';
  import PlaySidebar from './components/PlaySidebar.svelte';
  import RulesTab from './components/RulesTab.svelte';
  import ScreenTab from './components/ScreenTab.svelte';
  import SpritesTab from './components/SpritesTab.svelte';
  import TopBar from './components/TopBar.svelte';
  import { inDesktopApp } from './lib/files';
  import { GUIDE_STEPS, HELP_SECTIONS, SCRATCH_STEPS, WALKTHROUGHS, type GuideId } from './lib/help';
  import { addProgram, loadShelf, saveShelf } from './lib/programs';
  import { createProjectStore, type Built } from './lib/stores/project.svelte';

  const store = createProjectStore();

  type Tab = 'sprites' | 'screen' | 'title' | 'rules' | 'music' | 'code' | 'ai' | 'learn' | 'share' | 'help';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'sprites', label: 'Sprites' },
    { id: 'screen', label: 'Screen' },
    { id: 'title', label: 'Title' },
    { id: 'rules', label: 'Rules' },
    { id: 'music', label: 'Music' },
    { id: 'code', label: 'Code' },
    { id: 'ai', label: 'AI helper' },
    { id: 'learn', label: 'Learn' },
    { id: 'share', label: 'Share' },
    { id: 'help', label: 'Help' },
  ];
  const TAB_KEY = 'cartwright.tab';
  const GUIDE_KEY = 'cartwright.guide';
  const remember = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Not fatal.
    }
  };
  const recall = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  // A link can open the help directly: "#help" or "#help-words".
  function helpFromAddress(): string | null {
    const match = /^#help(?:-([a-z]+))?$/.exec(location.hash);
    if (!match) return null;
    return HELP_SECTIONS.some((s) => s.id === match[1]) ? match[1] : 'start';
  }
  const linkedHelp = helpFromAddress();

  function rememberedTab(): Tab {
    const saved = recall(TAB_KEY);
    return TABS.some((t) => t.id === saved) ? (saved as Tab) : 'sprites';
  }
  const initialTab: Tab = linkedHelp ? 'help' : rememberedTab();
  let tab = $state<Tab>(initialTab);
  let helpSection = $state(linkedHelp ?? 'start');

  // Keep visited tabs mounted (hidden when inactive) so proposals, ROM analyses,
  // tutor chats, and Share captures survive tab switches while secondary tabs stay lazy-loaded.
  let visited = $state<Record<Tab, boolean>>({
    sprites: initialTab === 'sprites',
    screen: initialTab === 'screen',
    title: initialTab === 'title',
    rules: initialTab === 'rules',
    music: initialTab === 'music',
    code: initialTab === 'code',
    ai: initialTab === 'ai',
    learn: initialTab === 'learn',
    share: initialTab === 'share',
    help: initialTab === 'help',
  });

  function showTab(id: Tab) {
    store.clearSavedNote();
    visited[id] = true;
    tab = id;
    remember(TAB_KEY, id);
  }
  function showHelp(section: string) {
    helpSection = section;
    showTab('help');
  }

  // Only the desktop app can update itself; the web page is always current.
  const desktop = inDesktopApp();
  let updater = $state<{ checkNow: () => Promise<void> }>();
  let codeTab = $state<{ run: () => Promise<void>; build: () => Promise<Built>; openProgram: (name: string, source: string) => void }>();
  let musicTab = $state<{ run: () => Promise<void>; build: () => Promise<Built> }>();

  // Cache dynamic import promises so each secondary tab loads at most once.
  const loadTitle = () => import('./components/TitleEditor.svelte');
  const loadMusic = () => import('./components/MusicTab.svelte');
  const loadCode = () => import('./components/CodeTab.svelte');
  const loadAssistant = () => import('./components/Assistant.svelte');
  const loadLearn = () => import('./components/Learn.svelte');
  const loadShare = () => import('./components/ShareTab.svelte');
  const loadHelp = () => import('./components/Help.svelte');
  const loadUpdater = () => import('./components/UpdateBanner.svelte');

  onMount(() => {
    const detachStore = store.attachEffects();
    const onHash = () => {
      const section = helpFromAddress();
      if (section) showHelp(section);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.closest('.cm-editor'))) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (!store.canUndo) return;
        e.preventDefault();
        store.undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (!store.canRedo) return;
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      detachStore();
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  function onTabKey(e: KeyboardEvent, index: number) {
    let next: number;
    if (e.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    showTab(TABS[next].id);
    (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`#tab-${TABS[next].id}`)?.focus();
  }

  // The walkthroughs. "new" means nobody has been asked yet, "done" means
  // leave them alone, otherwise it is the walkthrough and step in progress.
  type GuideState = { id: GuideId; step: number } | 'new' | 'done';
  function rememberedGuide(): GuideState {
    const saved = recall(GUIDE_KEY);
    if (saved === null) return 'new';
    const [first, second] = saved.split(':');
    const id: GuideId = second === undefined ? 'starter' : (first as GuideId);
    const step = Number(second ?? first);
    const steps = WALKTHROUGHS[id]?.steps;
    return steps && Number.isInteger(step) && step >= 0 && step < steps.length ? { id, step } : 'done';
  }
  let guide = $state<GuideState>(rememberedGuide());
  function setGuide(id: GuideId, step: number) {
    const steps = WALKTHROUGHS[id].steps;
    guide = { id, step: Math.min(steps.length - 1, Math.max(0, step)) };
    remember(GUIDE_KEY, `${id}:${guide.step}`);
    const wanted = steps[guide.step].tab;
    if (wanted) showTab(wanted);
    else if (tab === 'help') showTab('sprites');
  }
  function startGuide(id: GuideId) {
    if (id === 'scratch') {
      if (!confirm('Building from scratch starts with an empty project. Replace your game? Save it first if you want to keep it.')) return;
      store.resetBlank();
    }
    setGuide(id, 0);
  }
  function closeGuide() {
    guide = 'done';
    remember(GUIDE_KEY, 'done');
  }

  /** What Download ROM builds on this tab. */
  const downloadWhat = $derived(tab === 'code' ? 'the program open on the Code tab' : tab === 'music' ? 'the tune' : 'your game');

  /** Download ROM: the open program on the Code tab, the tune on Music, and the game everywhere else. */
  function download() {
    if (tab === 'code' && codeTab) return void store.downloadRom(codeTab.build);
    if (tab === 'music' && musicTab) return void store.downloadRom(musicTab.build);
    return void store.downloadRom();
  }

  /** The Play button: runs the open program on the Code tab, the tune on Music, and the game everywhere else. */
  function pressPlay() {
    store.clearSavedNote();
    if (tab === 'code' && codeTab) return codeTab.run();
    if (tab === 'music' && musicTab) return musicTab.run();
    return store.play(true);
  }

  /** Puts a program on the Code tab's shelf and goes there. */
  function openAsCode(fileName: string, source: string) {
    if (codeTab) {
      codeTab.openProgram(fileName, source);
    } else {
      const shelf = loadShelf();
      addProgram(shelf, fileName, source);
      saveShelf(shelf);
    }
    showTab('code');
  }

  async function openProject() {
    if (await store.openProjectFile()) showTab('sprites');
  }

  const playLabel = $derived(
    store.status.kind === 'building'
      ? 'Building…'
      : (tab === 'code' ? store.status.kind === 'code' : tab === 'music' ? false : store.hasPlayed && store.status.kind === 'running')
        ? 'Restart'
        : 'Play',
  );
</script>

<a class="skip-link" href="#main-content">Skip to main content</a>

{#if desktop}
  {#await loadUpdater() then { default: UpdateBanner }}
    <UpdateBanner bind:this={updater} />
  {/await}
{/if}

<TopBar
  bind:projectName={store.project.name}
  {playLabel}
  building={store.status.kind === 'building'}
  saving={store.saving}
  {downloadWhat}
  canUndo={store.canUndo}
  canRedo={store.canRedo}
  onplay={pressPlay}
  ondownload={download}
  onsave={() => void store.saveProjectFile()}
  onopen={() => void openProject()}
  onstartover={() => store.startOver()}
  onundo={() => store.undo()}
  onredo={() => store.redo()}
/>

<main id="main-content" class="layout">
  <section class="editors">
    {#if guide === 'new'}
      <aside class="offer" aria-label="Walkthroughs">
        <span><strong>First time here?</strong> A walkthrough stays on screen while you work. Change the starter game in {GUIDE_STEPS.length} steps, or build your own from an empty project in {SCRATCH_STEPS.length}.</span>
        <span class="offer-buttons">
          <button type="button" class="small primary" onclick={() => startGuide('starter')}>Change the starter</button>
          <button type="button" class="small" onclick={() => startGuide('scratch')}>Build from scratch</button>
          <button type="button" class="small quiet" onclick={closeGuide}>No thanks</button>
        </span>
      </aside>
    {:else if guide !== 'done'}
      {@const id = guide.id}
      <Guide
        title={WALKTHROUGHS[id].title}
        steps={WALKTHROUGHS[id].steps}
        step={guide.step}
        onstep={(step) => setGuide(id, step)}
        onclose={closeGuide}
      />
    {/if}

    <div class="tabs" role="tablist" aria-label="What to edit">
      {#each TABS as t, i}
        <button
          type="button"
          id="tab-{t.id}"
          role="tab"
          tabindex={tab === t.id ? 0 : -1}
          aria-selected={tab === t.id}
          aria-controls="panel-{t.id}"
          class:on={tab === t.id}
          onclick={() => showTab(t.id)}
          onkeydown={(e) => onTabKey(e, i)}
        >
          {t.label}
        </button>
      {/each}
    </div>

    {#if visited.sprites}
      <div class="tab-panel" id="panel-sprites" role="tabpanel" aria-labelledby="tab-sprites" hidden={tab !== 'sprites'}>
        <SpritesTab bind:project={store.project} onhelp={showHelp} />
      </div>
    {/if}

    {#if visited.screen}
      <div class="tab-panel" id="panel-screen" role="tabpanel" aria-labelledby="tab-screen" hidden={tab !== 'screen'}>
        <ScreenTab bind:project={store.project} ondetail={(d) => store.setDetail(d)} onhelp={showHelp} />
      </div>
    {/if}

    {#if visited.title}
      <div class="tab-panel" id="panel-title" role="tabpanel" aria-labelledby="tab-title" hidden={tab !== 'title'}>
        <div class="panel">
          <h2>Title screen</h2>
          {#await loadTitle()}
            <p class="help">Loading the title screen editor…</p>
          {:then { default: TitleEditor }}
            <TitleEditor bind:project={store.project} onhelp={showHelp} />
          {:catch}
            <p class="notice error">The title screen editor could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.rules}
      <div class="tab-panel" id="panel-rules" role="tabpanel" aria-labelledby="tab-rules" hidden={tab !== 'rules'}>
        <RulesTab bind:project={store.project} onhelp={showHelp} />
      </div>
    {/if}

    {#if visited.music}
      <div class="tab-panel" id="panel-music" role="tabpanel" aria-labelledby="tab-music" hidden={tab !== 'music'}>
        <div class="panel">
          <h2>Music</h2>
          {#await loadMusic()}
            <p class="help">Loading the music editor…</p>
          {:then { default: MusicTab }}
            <MusicTab bind:this={musicTab} bind:project={store.project} autoUpdate={store.autoUpdate} onplay={store.playTune} onstop={store.stopPlaying} oncode={openAsCode} onhelp={showHelp} />
          {:catch}
            <p class="notice error">The music editor could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.code}
      <div class="tab-panel" id="panel-code" role="tabpanel" aria-labelledby="tab-code" hidden={tab !== 'code'}>
        <div class="panel">
          <h2>Code</h2>
          {#await loadCode()}
            <p class="help">Loading the editor…</p>
          {:then { default: CodeTab }}
            <CodeTab bind:this={codeTab} project={store.project} autoUpdate={store.autoUpdate} onplay={store.playCode} onhelp={showHelp} />
          {:catch}
            <p class="notice error">The editor could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.ai}
      <div class="tab-panel" id="panel-ai" role="tabpanel" aria-labelledby="tab-ai" hidden={tab !== 'ai'}>
        <div class="panel">
          <h2>AI helper</h2>
          {#await loadAssistant()}
            <p class="help">Loading the AI helper…</p>
          {:then { default: Assistant }}
            <Assistant bind:project={store.project} />
          {:catch}
            <p class="notice error">The AI helper could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.learn}
      <div class="tab-panel" id="panel-learn" role="tabpanel" aria-labelledby="tab-learn" hidden={tab !== 'learn'}>
        <div class="panel">
          <h2>Learn from a cartridge</h2>
          {#await loadLearn()}
            <p class="help">Loading the cartridge tools…</p>
          {:then { default: Learn }}
            <Learn bind:project={store.project} onplay={store.playRom} buildMine={store.buildMine} />
          {:catch}
            <p class="notice error">The Learn tab could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.share}
      <div class="tab-panel" id="panel-share" role="tabpanel" aria-labelledby="tab-share" hidden={tab !== 'share'}>
        <div class="panel">
          <h2>Share your game</h2>
          {#await loadShare()}
            <p class="help">Loading the share tools…</p>
          {:then { default: ShareTab }}
            <ShareTab bind:project={store.project} buildMine={store.buildMine} />
          {:catch}
            <p class="notice error">The Share tab could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}

    {#if visited.help}
      <div class="tab-panel" id="panel-help" role="tabpanel" aria-labelledby="tab-help" hidden={tab !== 'help'}>
        <div class="panel">
          <h2>Help</h2>
          {#await loadHelp()}
            <p class="help">Loading Help…</p>
          {:then { default: Help }}
            <Help bind:section={helpSection} onguide={startGuide} />
          {:catch}
            <p class="notice error">Help could not be loaded. Reload the page and try again.</p>
          {/await}
        </div>
      </div>
    {/if}
  </section>

  <PlaySidebar
    status={store.status}
    generated={store.generated}
    shownSource={store.shownSource}
    bind:autoUpdate={store.autoUpdate}
    slowFrame={store.slowFrame}
    fileNote={store.fileNote}
    savedNote={store.savedNote}
    {downloadWhat}
    storageWarning={store.storageWarning}
    isCodeTab={tab === 'code'}
    onhelp={showHelp}
    ontv={(handle) => store.bindTv(handle)}
  />
</main>

<footer class="credits">
  Cartwright is free software under the GPL-3.0, built on batari Basic, DASM and 6502.ts.
  <button type="button" class="more" onclick={() => showHelp('start')}>Help</button>
  {#if desktop}
    <button type="button" class="more" onclick={() => updater?.checkNow()}>Check for a newer version</button>
  {:else}
    <a href="https://cartwright.retroverse.studio/#get" target="_blank" rel="noreferrer">Get the desktop app</a>
  {/if}
  <a href="https://github.com/retroverse-studios/cartwright" target="_blank" rel="noreferrer">Source code</a>
  <a href="https://github.com/retroverse-studios/cartwright/blob/main/ACKNOWLEDGEMENTS.md" target="_blank" rel="noreferrer">Credits and history</a>
  <a href="./third-party-licenses.txt" target="_blank" rel="noreferrer">Licences of the software inside</a>
</footer>

<style>
  .credits {
    padding: 16px 20px 28px;
    font-size: 13px;
    color: var(--text-muted);
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .credits a {
    color: inherit;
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
  .credits .more {
    color: inherit;
  }
  .offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    background: var(--surface);
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: 12px;
    padding: 10px 14px;
    font-size: 14px;
  }
  .offer-buttons {
    display: flex;
    gap: 8px;
  }
  .offer .primary {
    min-width: 0;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 520px);
    gap: 20px;
    padding: 20px;
    align-items: start;
  }
  @media (max-width: 960px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      padding: 16px;
    }
  }
  .editors {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .tab-panel {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .tab-panel[hidden] {
    display: none;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    border-bottom: 1px solid var(--border);
  }
  .tabs button {
    border: 0;
    border-bottom: 3px solid transparent;
    border-radius: 0;
    background: transparent;
    padding: 8px 16px;
    font-size: 15px;
    color: var(--text-muted);
  }
  .tabs button.on {
    color: var(--text);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }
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
  .notice {
    margin: 0;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .error {
    color: var(--danger);
  }
</style>

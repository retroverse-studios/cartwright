<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Assistant from './components/Assistant.svelte';
  import Guide from './components/Guide.svelte';
  import Help from './components/Help.svelte';
  import ShareTab from './components/ShareTab.svelte';
  import Learn from './components/Learn.svelte';
  import MusicTab from './components/MusicTab.svelte';
  import ColorPicker from './components/ColorPicker.svelte';
  import RuleCards from './components/RuleCards.svelte';
  import ScreenEditor from './components/ScreenEditor.svelte';
  import SpriteEditor from './components/SpriteEditor.svelte';
  import TitleEditor from './components/TitleEditor.svelte';
  import Tv from './components/Tv.svelte';
  import { generate } from './lib/codegen';
  import type { CompileResult } from './lib/compile-core';
  import { chooseFile, inDesktopApp, safeFileName, saveFile } from './lib/files';
  import { GUIDE_STEPS, HELP_SECTIONS, SCRATCH_STEPS, WALKTHROUGHS, type GuideId } from './lib/help';
  import { compileInWorker, playInWorker } from './lib/compiler';
  import { sizeName } from './lib/cartridge';
  import { FIT_HELP, measureParts, programSpace } from './lib/fit';
  import { blankProject, changeDetail, emptyRows, geometry, MAX_LIVES, MAX_SCREENS, PLAYFIELD_WIDTH, type Detail } from './lib/project';
  import { addProgram, loadShelf, saveShelf } from './lib/programs';
  import { loadProject, normalize, saveProject } from './lib/storage';

  let project = $state(loadProject());
  let tv: Tv;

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
  let tab = $state<Tab>(linkedHelp ? 'help' : rememberedTab());
  let helpSection = $state(linkedHelp ?? 'start');
  function showTab(id: Tab) {
    tab = id;
    remember(TAB_KEY, id);
  }
  function showHelp(section: string) {
    helpSection = section;
    showTab('help');
  }

  onMount(() => {
    const onHash = () => {
      const section = helpFromAddress();
      if (section) showHelp(section);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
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

  // The walkthroughs. "new" means nobody has been asked yet, "done" means
  // leave them alone, otherwise it is the walkthrough and step in progress.
  // Saved as "scratch:2"; a bare number is a starter step from before there were two.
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
  /** Starts a walkthrough from its first step. Building from scratch empties the project first. */
  function startGuide(id: GuideId) {
    if (id === 'scratch') {
      if (!confirm('Building from scratch starts with an empty project. Replace your game? Save it first if you want to keep it.')) return;
      project = blankProject();
    }
    setGuide(id, 0);
  }
  function closeGuide() {
    guide = 'done';
    remember(GUIDE_KEY, 'done');
  }

  type Status =
    | { kind: 'idle' }
    | { kind: 'building' }
    | { kind: 'running'; used: number; room: number; cartridge: number; outgrew: number }
    | { kind: 'rom'; name: string }
    | { kind: 'code'; name: string }
    | { kind: 'tune'; what: string }
    | { kind: 'error'; message: string; details: string[]; help?: string };
  let status = $state<Status>({ kind: 'idle' });
  let lastRom: Uint8Array | null = $state(null);
  /** The file name Download ROM will offer, without its ending. */
  let lastRomName = '';
  // The Code tab is loaded when first opened, because the editor is large.
  let codeTab = $state<{ run: () => Promise<void> }>();
  let musicTab = $state<{ run: () => Promise<void> }>();
  // Only the desktop app can update itself; the web page is always current.
  const desktop = inDesktopApp();
  let updater = $state<{ checkNow: () => Promise<void> }>();
  let autoUpdate = $state(true);
  let hasPlayed = $state(false);

  // The generator refuses projects that can't fit on a 2600; show why instead of crashing.
  const generated = $derived.by(() => {
    try {
      return { ok: true as const, ...generate(project) };
    } catch (e) {
      return { ok: false as const, message: String((e as Error).message ?? e) };
    }
  });

  // Remember the project, and rebuild the running game shortly after each change.
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const snapshot = $state.snapshot(project);
    saveProject(snapshot);
    // Only edits to the project should trigger this, not Play itself.
    if (untrack(() => hasPlayed && autoUpdate)) {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => void play(false), 500);
    }
    return () => clearTimeout(rebuildTimer);
  });

  /** The Play button: runs the open program on the Code tab, and the game everywhere else. */
  function pressPlay() {
    if (tab === 'code' && codeTab) return codeTab.run();
    if (tab === 'music' && musicTab) return musicTab.run();
    return play(true);
  }

  /** Plays a tune, or one note, from the Music tab. */
  async function playTune(rom: Uint8Array, what: string, fileName: string, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    lastRom = rom;
    lastRomName = fileName;
    try {
      await tv.play(rom, { focus });
      status = { kind: 'tune', what };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play the tune. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function stopPlaying() {
    clearTimeout(rebuildTimer);
    playRequest++;
    await tv.stop();
    hasPlayed = false;
    status = { kind: 'idle' };
  }

  /** Puts a program on the Code tab's shelf and goes there. */
  function openAsCode(fileName: string, source: string) {
    const shelf = loadShelf();
    addProgram(shelf, fileName, source);
    saveShelf(shelf);
    showTab('code');
  }

  /** Plays a program written on the Code tab. */
  async function playCode(rom: Uint8Array, name: string, _result: CompileResult, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    lastRom = rom;
    lastRomName = name.replace(/\.[^.]+$/, '');
    try {
      await tv.play(rom, { focus });
      status = { kind: 'code', name };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  let playRequest = 0;
  async function play(focus = true) {
    const mine = ++playRequest;
    let source: string;
    try {
      source = generate($state.snapshot(project)).source;
    } catch (e) {
      status = { kind: 'error', message: String((e as Error).message ?? e), details: [] };
      return;
    }
    status = { kind: 'building' };
    // Cartwright wrote this program, so it picks the cartridge: 4K, or 8K when 4K is too small.
    const result = await compileInWorker(source, 'bas', { grow: true });
    if (mine !== playRequest) return;
    if (!result.ok) {
      if (result.tooBig) await tooBigForAnyCartridge(result.tooBig.over);
      else status = { kind: 'error', message: result.message, details: result.errors };
      return;
    }
    lastRom = result.rom;
    lastRomName = project.name;
    try {
      await tv.play(result.rom, { focus });
      if (mine !== playRequest) return;
      hasPlayed = true;
      // The game's own code lives in bank 1 of an 8K cartridge, so that is the space to watch.
      const room = result.rom.length > 4096 ? 4096 : result.rom.length;
      const free = programSpace(result.space)?.free ?? result.romBytesFree;
      status = { kind: 'running', used: room - free, room, cartridge: result.rom.length, outgrew: result.outgrew?.over ?? 0 };
      void checkTime(result.rom);
    } catch (e) {
      if (mine !== playRequest) return;
      status = { kind: 'error', message: String((e as Error).message ?? e), details: [] };
    }
  }

  // While the person plays, a copy of the game is played behind the scenes
  // with the buttons pressed, to see whether its rules ever take too long.
  let slowFrame = $state(0);
  let timeCheck = 0;
  async function checkTime(rom: Uint8Array) {
    const mine = ++timeCheck;
    slowFrame = 0;
    const timing = await playInWorker(rom);
    if (mine === timeCheck && timing && timing.longest > 262) slowFrame = timing.longest;
  }

  /** The game does not fit even in the 8K cartridge. Say by how much, and what takes the room. */
  async function tooBigForAnyCartridge(over: number) {
    const snapshot = $state.snapshot(project);
    const parts = await measureParts(snapshot, (source) => compileInWorker(source));
    status = {
      kind: 'error',
      message: `This game is too big, even for an 8K cartridge${over > 0 ? `, by ${over.toLocaleString()} bytes` : ''}.`,
      details: parts.length ? parts.map((p) => p.advice) : ['Remove a rule, or make the tune shorter.'],
      help: FIT_HELP,
    };
  }

  /** Plays a cartridge opened on the Learn tab, leaving the person's own game untouched. */
  async function playRom(rom: Uint8Array, name: string) {
    clearTimeout(rebuildTimer);
    try {
      await tv.play(rom);
      status = { kind: 'rom', name };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  /** Builds the person's game without playing it, for the Learn tab to look inside. */
  async function buildMine(): Promise<Uint8Array | null> {
    try {
      const result = await compileInWorker(generate($state.snapshot(project)).source, 'bas', { grow: true });
      return result.ok ? result.rom : null;
    } catch {
      return null;
    }
  }

  let fileNote = $state('');
  async function download() {
    if (!lastRom) return;
    try {
      await saveFile(`${safeFileName(lastRomName, 'game')}.bin`, lastRom, { description: 'Atari 2600 cartridge', extensions: ['bin'] });
    } catch (e) {
      fileNote = `The cartridge could not be saved. ${String((e as Error).message ?? e)}`;
    }
  }

  // A project file is the Sprites, Screen and Rules game as plain text (JSON).
  async function saveProjectFile() {
    fileNote = '';
    try {
      await saveFile(`${safeFileName(project.name, 'game')}.cartwright.json`, JSON.stringify($state.snapshot(project), null, 2), {
        description: 'Cartwright project',
        extensions: ['json'],
      });
    } catch (e) {
      fileNote = `The project could not be saved. ${String((e as Error).message ?? e)}`;
    }
  }

  async function openProjectFile() {
    fileNote = '';
    const file = await chooseFile('.json');
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await file.text());
      if (typeof raw !== 'object' || raw === null || !('playfield' in raw) || !('player' in raw)) {
        throw new Error('It is not a Cartwright project.');
      }
      if (!confirm(`Replace your game with "${file.name}"? Save the one you have first if you want to keep it.`)) return;
      project = normalize(raw as Partial<typeof project>);
      showTab('sprites');
    } catch (e) {
      fileNote = `That file could not be opened. ${String((e as Error).message ?? e)}`;
    }
  }

  function startOver() {
    if (confirm('Replace your project with the starter example? This cannot be undone.')) {
      project = normalize(null);
    }
  }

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
    // A new screen starts as a copy of the one shown, which is usually the easiest place to begin.
    project.moreScreens.push(shownRows().map((row) => [...row]));
    screenShown = project.moreScreens.length;
  }

  function deleteScreen() {
    if (screenShown === 0) return;
    if (!confirm(`Delete screen ${screenShown + 1}? This cannot be undone.`)) return;
    project.moreScreens.splice(screenShown - 1, 1);
    screenShown = Math.min(screenShown, project.moreScreens.length);
  }

  function setDetail(detail: Detail) {
    if (detail !== project.detail) project = changeDetail($state.snapshot(project), detail);
  }

  const enemyLabel = $derived(project.enemy.name.trim() || 'Second sprite');
</script>

<a class="skip-link" href="#main-content">Skip to main content</a>

{#if desktop}
  {#await import('./components/UpdateBanner.svelte') then { default: UpdateBanner }}
    <UpdateBanner bind:this={updater} />
  {/await}
{/if}

<header class="topbar">
  <div class="brand">
    <span class="logo" aria-hidden="true"></span>
    <h1 class="name">Cartwright</h1>
  </div>
  <label class="project-name">
    <span class="visually-hidden">Game name</span>
    <input bind:value={project.name} maxlength="40" />
  </label>
  <div class="actions">
    <button type="button" class="primary" onclick={pressPlay} disabled={status.kind === 'building'}>
      {status.kind === 'building'
        ? 'Building…'
        : (tab === 'code' ? status.kind === 'code' : tab === 'music' ? false : hasPlayed && status.kind === 'running')
          ? 'Restart'
          : 'Play'}
    </button>
    <button type="button" onclick={download} disabled={!lastRom} title="Save the cartridge file (.bin) for Stella or a real console">
      Download ROM
    </button>
    <button type="button" class="quiet" onclick={saveProjectFile} title="Save the Sprites, Screen and Rules game as a file you can open again">Save project</button>
    <button type="button" class="quiet" onclick={openProjectFile}>Open project</button>
    <button type="button" class="quiet" onclick={startOver}>Start over</button>
  </div>
</header>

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

    <div class="tab-panel" id="panel-{tab}" role="tabpanel" aria-labelledby="tab-{tab}">

    {#if tab === 'sprites'}
      <div class="panel">
        <h2>Player</h2>
        <p class="help">
          The sprite you steer. 8 pixels wide, up to 16 tall, one colour. Click or drag to draw.
          <button type="button" class="more" onclick={() => showHelp('machine')}>Why so small?</button>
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
    {:else if tab === 'screen'}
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
          <button type="button" class="more" onclick={() => showHelp('tabs')}>More about this tab</button>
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
            <input type="radio" name="detail" checked={project.detail === 'standard'} onchange={() => setDetail('standard')} />
            <span>Standard: {geometry('standard').rows} rows. Fits the smallest cartridge.</span>
          </label>
          <label class="check">
            <input type="radio" name="detail" checked={project.detail === 'fine'} onchange={() => setDetail('fine')} />
            <span>Fine: {geometry('fine').rows} thinner rows, nearly three times as many. Needs an 8K cartridge with an extra memory chip, which also gives the game 48 more bytes of memory.</span>
          </label>
          <button type="button" class="more" onclick={() => showHelp('machine')}>Why does finer cost more?</button>
        </fieldset>
      </div>
    {:else if tab === 'title'}
      <div class="panel">
        <h2>Title screen</h2>
        <TitleEditor bind:project onhelp={showHelp} />
      </div>
    {:else if tab === 'learn'}
      <div class="panel">
        <h2>Learn from a cartridge</h2>
        <Learn bind:project onplay={playRom} {buildMine} />
      </div>
    {:else if tab === 'share'}
      <div class="panel">
        <h2>Share your game</h2>
        <ShareTab bind:project {buildMine} />
      </div>
    {:else if tab === 'ai'}
      <div class="panel">
        <h2>AI helper</h2>
        <Assistant bind:project />
      </div>
    {:else if tab === 'music'}
      <div class="panel">
        <h2>Music</h2>
        <MusicTab bind:this={musicTab} bind:project {autoUpdate} onplay={playTune} onstop={stopPlaying} oncode={openAsCode} onhelp={showHelp} />
      </div>
    {:else if tab === 'code'}
      <div class="panel">
        <h2>Code</h2>
        {#await import('./components/CodeTab.svelte')}
          <p class="help">Loading the editor…</p>
        {:then { default: CodeTab }}
          <CodeTab bind:this={codeTab} {project} {autoUpdate} onplay={playCode} onhelp={showHelp} />
        {:catch}
          <p class="notice error">The editor could not be loaded. Reload the page and try again.</p>
        {/await}
      </div>
    {:else if tab === 'help'}
      <div class="panel">
        <h2>Help</h2>
        <Help bind:section={helpSection} onguide={startGuide} />
      </div>
    {:else}
      <div class="panel">
        <h2>Rules</h2>
        <p class="help">
          Rules turn a drawing into a game. Each one says what happens, and when.
          <button type="button" class="more" onclick={() => showHelp('tabs')}>What each rule does</button>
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
        <RuleCards bind:rules={project.rules} enemyName={project.enemy.name} lives={project.lives} enemyOn={project.enemy.enabled} solidWalls={project.solidWalls} enemyMoves={project.enemy.enabled && project.enemy.behavior !== 'still'} screens={1 + project.moreScreens.length} rowGaps={project.rowGaps} />
      </div>
    {/if}
    </div>
  </section>

  <section class="play">
    <Tv bind:this={tv} />
    <div class="status" role="status">
      {#if status.kind === 'building'}
        Building your cartridge…
      {:else if status.kind === 'running'}
        <span>Running. Arrow keys move, Space is the fire button.</span>
      {:else if status.kind === 'tune'}
        <span>Playing {status.what}. Download ROM saves it as a cartridge.</span>
      {:else if status.kind === 'code'}
        <span>Running {status.name}. Arrow keys move, Space is the fire button.</span>
      {:else if status.kind === 'rom'}
        <span>Playing {status.name}. Arrow keys move, Space is the fire button. Press Play to go back to your game.</span>
      {:else if status.kind === 'error'}
        <strong class="error">{status.message}</strong>
        {#if status.details.length && status.help}
          <ul class="error-advice">
            {#each status.details as line}<li>{line}</li>{/each}
          </ul>
        {:else if status.details.length}
          <pre class="error-details">{status.details.slice(0, 8).join('\n')}</pre>
        {/if}
        {#if status.help}
          {@const section = status.help}
          <button type="button" class="more" onclick={() => showHelp(section)}>What can I do when a game will not fit?</button>
        {/if}
      {:else}
        Nothing built yet.
      {/if}
    </div>

    {#if fileNote}<p class="notice error" role="alert">{fileNote}</p>{/if}

    {#if tab === 'code'}
      <!-- The notes and meters below are about the Sprites, Screen and Rules game. -->
    {:else if !generated.ok}
      <p class="notice error">{generated.message}</p>
    {:else if generated.warnings.length}
      <ul class="notice">
        {#each generated.warnings as warning}
          <li>{warning}</li>
        {/each}
      </ul>
    {/if}

    <label class="check">
      <input type="checkbox" bind:checked={autoUpdate} />
      Update the game as I edit
    </label>

    {#if status.kind === 'running' && tab !== 'code'}
      {@const pct = Math.round((status.used / status.room) * 100)}
      {@const banked = status.cartridge > status.room}
      {#if slowFrame > 0}
        <p class="notice">
          This game sometimes takes too long to think. A frame came to {slowFrame} TV lines and a TV
          expects 262, so the picture will jump now and then. Use fewer rules, or fewer steps in each rule.
          <button type="button" class="more" onclick={() => showHelp(FIT_HELP)}>Why?</button>
        </p>
      {/if}
      {#if status.outgrew > 0}
        <p class="notice">
          This game is {status.outgrew.toLocaleString()} bytes too big for a 4K cartridge, so Cartwright made
          it an {sizeName(status.cartridge)} one. It plays the same.
          <button type="button" class="more" onclick={() => showHelp(FIT_HELP)}>What does that mean?</button>
        </p>
      {/if}
      <div class="meter">
        <div class="meter-label">
          <span>
            Cartridge space{banked ? `, ${sizeName(status.cartridge)} cartridge` : ''}
            <button type="button" class="more" onclick={() => showHelp(FIT_HELP)}>What if it fills up?</button>
          </span>
          <span>{status.used.toLocaleString()} of {status.room.toLocaleString()} bytes{banked ? ' in bank 1' : ''} ({pct}%)</span>
        </div>
        <div class="bar" role="meter" aria-valuemin="0" aria-valuemax={status.room} aria-valuenow={status.used} aria-label="Cartridge space used">
          <div class="fill" style:width="{pct}%"></div>
        </div>
      </div>
    {/if}
    {#if generated.ok && tab !== 'code'}
      {@const pct = Math.round((generated.variablesUsed / generated.variablesTotal) * 100)}
      <div class="meter">
        <div class="meter-label">
          <span>Memory for the game <button type="button" class="more" onclick={() => showHelp('tabs')}>What uses it?</button></span>
          <span>{generated.variablesUsed} of {generated.variablesTotal} bytes ({pct}%)</span>
        </div>
        <div class="bar" role="meter" aria-valuemin="0" aria-valuemax={generated.variablesTotal} aria-valuenow={generated.variablesUsed} aria-label="Game memory used">
          <div class="fill" style:width="{pct}%"></div>
        </div>
      </div>
    {/if}

    {#if generated.ok && tab !== 'code'}
      <details class="code">
        <summary>See the code Cartwright wrote</summary>
        <p class="help">This is batari Basic, a simple language for the 2600. Cartwright writes it for you from what you draw and the rules you set. Reading it is a good way to learn.</p>
        <pre>{generated.source}</pre>
      </details>
    {/if}
  </section>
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
  .tab-panel {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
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
    .play {
      order: -1;
    }
  }
  .editors {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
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
  .row-buttons {
    display: flex;
    gap: 6px;
  }
  .play {
    display: flex;
    flex-direction: column;
    gap: 12px;
    position: sticky;
    top: 16px;
    min-width: 0;
  }
  @media (max-width: 960px) {
    .play {
      position: static;
    }
  }
  .status {
    font-size: 14px;
    min-height: 20px;
  }
  .error {
    color: var(--danger);
  }
  .error-details {
    font-size: 12px;
    white-space: pre-wrap;
    color: var(--text-muted);
  }
  .error-advice {
    margin: 6px 0;
    padding-left: 20px;
    font-size: 13px;
  }
  .notice {
    margin: 0;
    padding: 10px 12px 10px 28px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  p.notice {
    padding-left: 12px;
  }
  .meter-label {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    color: var(--text-muted);
    margin-bottom: 4px;
  }
  .bar {
    height: 8px;
    background: var(--surface-2);
    border-radius: 4px;
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
  }
  .code summary {
    cursor: pointer;
    font-size: 14px;
  }
  .code pre {
    max-height: 360px;
    overflow: auto;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    font-size: 12px;
    line-height: 1.45;
  }
</style>

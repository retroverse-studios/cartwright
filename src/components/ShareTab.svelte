<script lang="ts">
  // The Share tab: make one HTML file that plays the game, to email or put
  // on the web. A play page is just the game; a landing page adds a picture,
  // words about the game, how to play, a download and credits.
  import { onDestroy } from 'svelte';
  import { AiError } from '../lib/ai';
  import { chooseFile, saveFile } from '../lib/files';
  import { addSource, ART_LICENCES, CODE_LICENCES, newId, today, type HeroKind, type Project } from '../lib/project';
  import { LICENCE_INFO, licenceNotice } from '../lib/licence';
  import { fileStem, gameName, howToPlay, landingPage, playPage, type Hero } from '../lib/share';
  import { designSheet, ruleCardPaper, screenPaper, spritePaper } from '../lib/paper';
  import type { Frame } from '../lib/headless';
  import { aiStore } from '../lib/stores/ai.svelte';

  interface Props {
    project: Project;
    /** Builds the game and returns its cartridge, or null if it does not build. */
    buildMine: () => Promise<Uint8Array | null>;
  }
  let { project = $bindable(), buildMine }: Props = $props();

  let busy = $state<'' | 'play' | 'landing' | 'draft'>('');
  let note = $state('');
  let error = $state('');
  // Writing the words for you is a suggestion, so the Tutor level does not offer it.
  const aiReady = $derived(aiStore.canUse('suggest'));
  const aiAllowed = $derived(aiStore.allows('suggest'));
  let draftController: AbortController | null = null;
  let unmounted = false;
  let capturedRom: Uint8Array | null = null;
  let capturedTitle = false;

  onDestroy(() => {
    unmounted = true;
    draftController?.abort();
  });

  const sameRom = (a: Uint8Array | null, b: Uint8Array) =>
    a !== null && a.length === b.length && a.every((v, i) => v === b[i]);
  const steps = $derived(howToPlay(project));
  const copied = $derived(project.share.sources.filter((s) => s.kind === 'cartridge'));
  const hasAi = $derived(project.share.sources.some((s) => s.kind === 'ai'));
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

  // ---- The picture at the top of the landing page ----
  const KINDS: { kind: HeroKind; label: string }[] = [
    { kind: 'still', label: 'A moment from the game' },
    { kind: 'gif', label: 'Moving picture (GIF)' },
    { kind: 'slideshow', label: 'Slideshow' },
    { kind: 'upload', label: 'Your own picture' },
  ];
  /** Pictures taken from the game, as data URLs. GIF is encoded lazily when needed. */
  let pictures = $state<{ moments: string[]; gif: string | null } | null>(null);
  let capturedClip: Frame[] | null = null;
  let taking = $state(false);
  let encodingGif = $state(false);
  let pictureNote = $state('');

  // Encode the animated GIF lazily only when the user selects 'gif'.
  $effect(() => {
    if (project.share.hero.kind === 'gif' && pictures && !pictures.gif && capturedClip && !encodingGif) {
      void ensureGif();
    }
  });

  // If the user started on 'upload' and switches to a captured kind, capture on demand.
  $effect(() => {
    if (project.share.hero.kind !== 'upload' && !pictures && !taking && !pictureNote) {
      void takePictures();
    }
  });

  async function ensureGif(): Promise<string | null> {
    if (pictures?.gif) return pictures.gif;
    if (!capturedClip || !capturedClip.length) return null;
    encodingGif = true;
    try {
      const { gifPictureInWorker } = await import('../lib/hero');
      const gif = await gifPictureInWorker(capturedClip);
      if (unmounted) return null;
      if (pictures) pictures = { ...pictures, gif };
      return gif;
    } catch (e) {
      if (!unmounted) pictureNote = `The moving picture could not be made: ${(e as Error).message ?? e}`;
      return null;
    } finally {
      if (!unmounted) encodingGif = false;
    }
  }

  async function takePictures(rom?: Uint8Array | null) {
    if (rom && pictures && sameRom(capturedRom, rom) && capturedTitle === project.title.enabled) return;
    taking = true;
    pictureNote = '';
    try {
      rom ??= await buildMine();
      if (unmounted) return;
      if (!rom) {
        pictureNote = 'The game does not build yet, so there is nothing to take pictures of.';
        return;
      }
      const hero = await import('../lib/hero');
      const capture = await hero.captureGameInWorker(rom, project.title.enabled);
      if (unmounted) return;
      capturedClip = capture.clip;
      const gif = project.share.hero.kind === 'gif' ? await hero.gifPictureInWorker(capture.clip) : null;
      if (unmounted) return;
      pictures = { moments: capture.moments.map(hero.stillPicture), gif };
      capturedRom = rom.slice();
      capturedTitle = project.title.enabled;
    } catch (e) {
      if (!unmounted) pictureNote = `The pictures could not be taken: ${(e as Error).message ?? e}`;
    } finally {
      if (!unmounted) taking = false;
    }
  }

  async function upload() {
    const file = await chooseFile('image/*');
    if (!file) return;
    try {
      const { readUpload } = await import('../lib/hero');
      project.share.hero.upload = await readUpload(file);
      project.share.hero.kind = 'upload';
    } catch (e) {
      pictureNote = (e as Error).message;
    }
  }

  /** The chosen picture, ready for the page. */
  function heroForPage(): Hero | undefined {
    const choice = project.share.hero;
    const kenBurns = choice.kind !== 'gif' && choice.kenBurns;
    if (choice.kind === 'upload' && choice.upload) return { pictures: [choice.upload], kenBurns, pixelated: false };
    if (!pictures) return undefined;
    const still = pictures.moments[choice.moment] ?? pictures.moments[0];
    if (choice.kind === 'gif') return pictures.gif ? { pictures: [pictures.gif], kenBurns: false, pixelated: true } : undefined;
    if (choice.kind === 'slideshow') return { pictures: pictures.moments, kenBurns, pixelated: true };
    return still ? { pictures: [still], kenBurns, pixelated: true } : undefined;
  }

  async function save(kind: 'play' | 'landing') {
    busy = kind;
    note = '';
    error = '';
    try {
      const rom = await buildMine();
      if (!rom) {
        error = 'The game does not build yet. Press Play to see what is wrong, then try again.';
        return;
      }
      const { default: player } = await import('../generated/player.js?raw');
      const snapshot = $state.snapshot(project) as Project;
      let hero: Hero | undefined;
      if (kind === 'landing') {
        if (snapshot.share.hero.kind !== 'upload') {
          await takePictures(rom);
          if (snapshot.share.hero.kind === 'gif') await ensureGif();
        }
        hero = heroForPage();
      }
      const html =
        kind === 'play'
          ? playPage({ project: snapshot, rom, player })
          : landingPage({ project: snapshot, rom, player, hero });
      const name = `${fileStem(snapshot)}${kind === 'play' ? '-play' : ''}.html`;
      if (await saveFile(name, html, { description: 'Web page', extensions: ['html'] })) {
        note = `Saved ${name} (${Math.round(html.length / 1024)} KB). Open it in any web browser to play.`;
      }
    } catch (e) {
      error = `The page could not be made: ${(e as Error).message ?? e}`;
    } finally {
      busy = '';
    }
  }

  // ---- Pages to print ----
  let paperNote = $state('');
  let paperError = $state('');

  async function savePaper(kind: 'sprites' | 'screen' | 'cards' | 'design') {
    paperNote = '';
    paperError = '';
    try {
      const snapshot = $state.snapshot(project) as Project;
      const [name, html] =
        kind === 'sprites'
          ? ['cartwright-sprite-paper.html', spritePaper()]
          : kind === 'screen'
            ? ['cartwright-screen-paper.html', screenPaper(snapshot.detail)]
            : kind === 'cards'
              ? ['cartwright-rule-cards.html', ruleCardPaper()]
              : [`${fileStem(snapshot)}-design-sheet.html`, designSheet(snapshot, today())];
      if (await saveFile(name, html, { description: 'Web page', extensions: ['html'] })) {
        paperNote = `Saved ${name}. Open it in a web browser and choose Print.`;
      }
    } catch (e) {
      paperError = `The page could not be made: ${(e as Error).message ?? e}`;
    }
  }

  async function draft() {
    draftController?.abort();
    const ctrl = new AbortController();
    draftController = ctrl;
    busy = 'draft';
    error = '';
    try {
      const { draftBlurb } = await import('../lib/ai/blurb');
      const blurb = await draftBlurb(aiStore.snapshot(), { name: gameName(project), facts: steps }, { signal: ctrl.signal });
      if (unmounted) return;
      if (blurb.tagline) project.share.tagline = blurb.tagline;
      if (blurb.description) project.share.description = blurb.description;
      addSource(project.share, { key: 'ai-words', kind: 'ai', what: 'A first draft of the tagline and description', from: `The AI helper, using ${aiStore.modelName()}` });
    } catch (e) {
      error = e instanceof AiError ? e.message : `Something went wrong: ${(e as Error).message ?? e}`;
    } finally {
      busy = '';
    }
  }
</script>

<p class="help">
  Make one web page file with your game inside it. It plays in any web browser with nothing to install, so you
  can email it, copy it to a USB stick, or put it on a website such as GitHub Pages or itch.io.
</p>

<div class="choices">
  <section>
    <h3>Play page</h3>
    <p class="help">Just the game screen, the console switches and the keys. The smallest way to send a game.</p>
    <button type="button" onclick={() => save('play')} disabled={busy !== ''}>
      {busy === 'play' ? 'Making the page…' : 'Save play page'}
    </button>
  </section>
  <section>
    <h3>Landing page</h3>
    <p class="help">
      A page about the game: a picture from it, Play in the browser, a download of the cartridge for Stella or a
      real console, what you write below, how to play, and credits.
    </p>
    <button type="button" class="primary" onclick={() => save('landing')} disabled={busy !== ''}>
      {busy === 'landing' ? 'Making the page…' : 'Save landing page'}
    </button>
  </section>
</div>
{#if copied.length}
  <p class="notice warn">
    Parts of this game were copied from other cartridges: {copied.map((s) => s.what.trim() || 'a part').join(', ')}. If any came
    from a published game, sharing it may need the owner's permission. The credits say where each came from; the
    decision to share is yours.
  </p>
{/if}
{#if note}<p class="notice">{note}</p>{/if}
{#if error}<p class="notice error" role="alert">{error}</p>{/if}

<h3>Picture at the top of the landing page</h3>
<div class="kinds" role="radiogroup" aria-label="Kind of picture">
  {#each KINDS as k}
    <label class="check"><input type="radio" bind:group={project.share.hero.kind} value={k.kind} /> {k.label}</label>
  {/each}
</div>
{#if project.share.hero.kind === 'upload'}
  <div class="pictures">
    {#if project.share.hero.upload}<img class="shot chosen photo" src={project.share.hero.upload} alt="What you chose for the top of the page" />{/if}
  </div>
  <div class="row">
    <button type="button" class="small" onclick={upload}>{project.share.hero.upload ? 'Choose a different picture' : 'Choose a picture'}</button>
    {#if project.share.hero.upload}<button type="button" class="small quiet" onclick={() => (project.share.hero.upload = '')}>Remove it</button>{/if}
    <span class="muted">A box painting, a title card, a photo of the cartridge. Big pictures are shrunk to 1280 dots wide.</span>
  </div>
{:else if taking && !pictures}
  <p class="help">Playing the game to take pictures…</p>
{:else if pictures}
  <div class="pictures">
    {#if project.share.hero.kind === 'still'}
      {#each pictures.moments as src, i}
        <button type="button" class="pick" class:chosen={project.share.hero.moment === i} onclick={() => (project.share.hero.moment = i)} aria-label={`Moment ${i + 1}`} aria-pressed={project.share.hero.moment === i}>
          <img class="shot" {src} alt="" />
        </button>
      {/each}
    {:else if project.share.hero.kind === 'gif'}
      {#if pictures.gif}
        <img class="shot chosen big" src={pictures.gif} alt="Three seconds of play" />
      {:else}
        <p class="help">Making the moving picture…</p>
      {/if}
    {:else}
      {#each pictures.moments as src}<img class="shot small-shot" {src} alt="" />{/each}
    {/if}
  </div>
  <div class="row">
    <button type="button" class="small quiet" onclick={() => takePictures()} disabled={taking}>{taking ? 'Taking pictures…' : 'Take the pictures again'}</button>
    <span class="muted">Taken by playing your game with the joystick going round in a square. Saving the page takes them again from the latest version.</span>
  </div>
{/if}
{#if project.share.hero.kind !== 'gif'}
  <label class="check"><input type="checkbox" bind:checked={project.share.hero.kenBurns} /> Slow pan and zoom (the Ken Burns effect)</label>
{/if}
{#if pictureNote}<p class="notice">{pictureNote}</p>{/if}

<h3>Words for the landing page</h3>
<div class="fields">
  <label>
    <span>Made by</span>
    <input bind:value={project.share.author} maxlength="80" placeholder="Your name, as it should appear" />
  </label>
  <label>
    <span>Tagline</span>
    <input bind:value={project.share.tagline} maxlength="120" placeholder="One line that makes someone want to play" />
  </label>
  <label>
    <span>About the game</span>
    <textarea bind:value={project.share.description} rows="5" maxlength="4000" placeholder="A paragraph or two. Leave a blank line between paragraphs."></textarea>
  </label>
  {#if aiAllowed}
  <div class="draft">
    <button type="button" class="small" onclick={draft} disabled={!aiReady || busy !== ''}>
      {busy === 'draft' ? 'Writing…' : 'Draft the tagline and words with AI'}
    </button>
    <span class="muted">
      {aiReady
        ? 'Optional. Sends the name and the how-to-play lines below to the service chosen on the AI helper tab, and replaces both boxes.'
        : 'Optional. Choose a model on the AI helper tab to use this.'}
    </span>
  </div>
  {/if}
</div>

<h3>Where things came from</h3>
<p class="help">
  Cartwright adds a line here when a part arrives from somewhere else: a sprite or screen copied on the Learn
  tab, or a design or words from the AI helper. Change the words, remove a line that no longer applies, or add
  your own. They go in the landing page's credits.
</p>
{#if project.share.sources.length}
  <div class="sources">
    {#each project.share.sources as source, i (source.id)}
      <div class="source" class:copied={source.kind === 'cartridge'}>
        <input bind:value={source.what} maxlength="200" aria-label="What it is" placeholder="What it is" />
        <input bind:value={source.from} maxlength="300" aria-label="Where it came from" placeholder="Who made it, or where it came from" />
        <button type="button" class="small quiet" onclick={() => project.share.sources.splice(i, 1)} aria-label={`Remove ${source.what || 'this line'}`}>Remove</button>
        {#if source.added}<span class="muted">Added {source.added}{source.kind === 'ai' ? ', by AI' : source.kind === 'cartridge' ? ', copied from a cartridge' : ''}</span>{/if}
      </div>
    {/each}
  </div>
{:else}
  <p class="help">Nothing yet: everything in the game is yours.</p>
{/if}
<button type="button" class="small" onclick={() => project.share.sources.push({ id: newId(), key: '', kind: 'person', what: '', from: '', added: today() })}>+ Add a line</button>
<div class="fields thanks">
  <label>
    <span>Other thanks</span>
    <textarea bind:value={project.share.credits} rows="2" maxlength="2000" placeholder="One per line: playtesters, friends, anyone who helped"></textarea>
  </label>
</div>

<h3>Licence</h3>
<p class="help">
  Say what others may do with your game. The program and the art can differ, which is common: code under MIT,
  pictures and music under CC BY. Cartwright's own licence does not reach your game, and batari Basic's says
  games made with it may be licensed however you wish. This is not legal advice.
</p>
<div class="licences">
  <label>
    <span>The program: the cartridge and its batari Basic</span>
    <select bind:value={project.share.licence.code}>
      {#each CODE_LICENCES as l}<option value={l}>{LICENCE_INFO[l].name}</option>{/each}
    </select>
    <span class="muted">{cap(LICENCE_INFO[project.share.licence.code].means)}.</span>
  </label>
  <label>
    <span>The art: pictures, music and words</span>
    <select bind:value={project.share.licence.art}>
      {#each ART_LICENCES as l}<option value={l}>{LICENCE_INFO[l].name}</option>{/each}
    </select>
    <span class="muted">{cap(LICENCE_INFO[project.share.licence.art].means)}.</span>
  </label>
</div>
{#if project.share.licence.code === 'none' && project.share.licence.art === 'none'}
  <button type="button" class="small" onclick={() => (project.share.licence = { code: 'MIT', art: 'CC-BY-4.0' })}>Use MIT for the program and CC BY for the art</button>
{/if}
<p class="help">
  The pages and the batari Basic carry this notice: <em>{licenceNotice(project).join(' ')}</em>
  {#if hasAi}Parts made with AI may have no copyright of their own in some countries; the licence still covers what you made and changed.{/if}
</p>

<h3>How to play</h3>
<p class="help">Written from your design, so it always matches the game. It goes on the landing page as it is.</p>
<ul class="steps">
  {#each steps as line}<li>{line}</li>{/each}
</ul>

<h3>On paper</h3>
<p class="help">
  Pages to print. Each saves as a web page: open it in a browser and choose Print. The grids come out at the same
  size on A4 and US Letter.
</p>
<div class="choices">
  <section>
    <h3>Design sheet</h3>
    <p class="help">A sheet about this game: its sprites, colours and screens, how to play, and every rule card in words.</p>
    <button type="button" onclick={() => savePaper('design')}>Save design sheet</button>
  </section>
  <section>
    <h3>Blank paper for planning</h3>
    <p class="help">
      Grids to draw on in pencil, and rule cards to cut out. The screen paper matches this game's background
      ({project.detail === 'fine' ? 'fine' : 'standard'}).
    </p>
    <div class="row">
      <button type="button" class="small" onclick={() => savePaper('sprites')}>Sprite paper</button>
      <button type="button" class="small" onclick={() => savePaper('screen')}>Screen paper</button>
      <button type="button" class="small" onclick={() => savePaper('cards')}>Rule cards</button>
    </div>
  </section>
</div>
{#if paperNote}<p class="notice">{paperNote}</p>{/if}
{#if paperError}<p class="notice error" role="alert">{paperError}</p>{/if}

<style>
  .kinds,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin: 6px 0 10px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
  }
  .pictures {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pick {
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  .shot {
    display: block;
    width: 160px;
    aspect-ratio: 320 / 212;
    image-rendering: pixelated;
    border: 2px solid var(--border);
    border-radius: 6px;
    background: #000;
  }
  .shot.photo {
    width: auto;
    max-width: 320px;
    max-height: 200px;
    aspect-ratio: auto;
    image-rendering: auto;
  }
  .shot.big {
    width: 320px;
  }
  .small-shot {
    width: 110px;
  }
  .chosen,
  .pick.chosen .shot {
    border-color: var(--accent);
  }
  h3 {
    font-size: 15px;
    margin: 20px 0 4px;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 14px;
  }
  .choices section {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 4px 14px 14px;
  }
  .help {
    color: var(--text-muted);
    font-size: 13px;
    margin: 6px 0 12px;
  }
  .fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 640px;
  }
  .fields label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  .fields input,
  .fields textarea {
    font: inherit;
    font-size: 14px;
    background: var(--surface-2);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 8px;
  }
  .draft {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .muted {
    color: var(--text-muted);
    font-size: 12px;
  }
  .steps {
    font-size: 14px;
    margin: 0;
    padding-left: 20px;
  }
  .notice {
    margin: 12px 0 0;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .sources {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 10px;
    max-width: 860px;
  }
  .source {
    display: grid;
    grid-template-columns: 1fr 2fr auto;
    gap: 6px 8px;
    align-items: center;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface-2);
  }
  @media (max-width: 640px) {
    .source {
      grid-template-columns: 1fr;
    }
  }
  .source.copied {
    border-left: 4px solid var(--accent);
  }
  .source .muted {
    grid-column: 1 / -1;
  }
  .source input,
  .licences select {
    font: inherit;
    font-size: 14px;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 5px 8px;
  }
  .thanks {
    margin-top: 12px;
  }
  .licences {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
    max-width: 860px;
    margin-bottom: 8px;
  }
  .licences label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  .notice.warn {
    border-left: 4px solid var(--accent);
  }
  .notice.error {
    border-color: var(--danger, #c44);
  }
</style>

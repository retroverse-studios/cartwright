<script lang="ts">
  // The Code tab: write batari Basic or assembly language yourself, see what
  // is wrong with it in plain words, and run it in the same game screen.
  import { onDestroy, untrack } from 'svelte';
  import CodeEditor from './CodeEditor.svelte';
  import { AiError } from '../lib/ai';
  import { explainSource } from '../lib/ai/explain';
  import { coach, type Check, type CoachAsk, type CoachTurn } from '../lib/ai/coach';
  import { KINDS, cartridgeOf, kilobytes, kindInfo, kindOf, setCartridge, setKind, type CartridgeKind, type CartridgeSize } from '../lib/cartridge';
  import { generate } from '../lib/codegen';
  import type { CompileResult, FrameTiming } from '../lib/compile-core';
  import { compileInWorker } from '../lib/compiler';
  import type { Built } from '../lib/stores/project.svelte';
  import { BLANK, EXAMPLES } from '../lib/examples';
  import { chooseFile, safeFileName, saveFile } from '../lib/files';
  import { FIT_HELP, spaceAdvice, timeAdvice } from '../lib/fit';
  import { MAX_FILE_BYTES, MAX_FILES, addFile, addProgram, cleanFileName, filesOf, languageOfProgram, loadShelf, saveShelf, starterShelf } from '../lib/programs';
  import { STARTERS } from '../lib/starters';
  import type { Project } from '../lib/project';
  import { aiStore } from '../lib/stores/ai.svelte';

  interface Props {
    /** The game made on the other tabs, for "copy my game here as code". */
    project: Project;
    /** Whether to restart the game after each change. */
    autoUpdate: boolean;
    /** Plays a cartridge in the game screen. */
    onplay: (rom: Uint8Array, name: string, result: CompileResult & { ok: true }, focus?: boolean) => Promise<void>;
    /** Opens the Help tab at a section. */
    onhelp: (section: string) => void;
  }
  let { project, autoUpdate, onplay, onhelp }: Props = $props();

  let shelf = $state(loadShelf());
  const current = $derived(shelf.programs.find((p) => p.id === shelf.current) ?? shelf.programs[0]);
  const language = $derived(languageOfProgram(current));

  $effect(() => saveShelf($state.snapshot(shelf)));

  let editor = $state<CodeEditor>();
  let result = $state.raw<CompileResult | null>(null);
  let building = $state(false);
  let hasRun = $state(false);
  let request = 0;
  let newOpen = $state(false);
  let note = $state('');

  // ---- The files of an assembly program ----

  /** The name of the other file being edited, or '' for the program's main file. */
  let openFile = $state('');
  const extraFiles = $derived(language === 'asm' ? (current.files ?? []) : []);
  const editing = $derived(extraFiles.find((f) => f.name === openFile) ?? null);
  let addingFile = $state(false);
  let newFileName = $state('');

  // ---- The kind of cartridge ----

  /** What a batari Basic program asks for on its "set romsize" line. */
  const basicCartridge = $derived(cartridgeOf(current.source));
  /** What an assembly program says it is on its "; cartridge:" line. */
  const kind = $derived(kindOf(current.source).kind);

  async function buildNow(play: boolean, focus = false) {
    const mine = ++request;
    const { name, source } = current;
    building = true;
    const lang = languageOfProgram(current);
    const built = await compileInWorker(source, lang, { measure: true, files: lang === 'asm' ? filesOf($state.snapshot(current)) : undefined });
    // A newer edit has started its own build; this one is out of date.
    if (mine !== request) return;
    building = false;
    result = built;
    if (built.ok && play) {
      hasRun = true;
      await onplay(built.rom, name, built, focus);
    }
  }

  /** Builds the open program as it is now, for Download ROM. Nothing is played. */
  export async function build(): Promise<Built> {
    const { name, source } = current;
    const lang = languageOfProgram(current);
    const made = await compileInWorker(source, lang, { files: lang === 'asm' ? filesOf($state.snapshot(current)) : undefined });
    if (made.ok) return { ok: true, rom: made.rom, fileName: name.replace(/\.[^.]+$/, '') };
    return {
      ok: false,
      message: made.tooBig
        ? `${name} is too big for its cartridge, so there is nothing to save yet. The note under the editor says what to do.`
        : `${name} has a mistake in it, so there is nothing to save yet. The marks in the editor show where.`,
    };
  }

  /** Builds the open program and plays it. The Play button at the top calls this. */
  export function run() {
    clearTimeout(timer);
    return buildNow(true, true);
  }

  /** Adds a program to the shelf and opens it (used by MusicTab's "Open as code"). */
  export function openProgram(name: string, source: string) {
    startNew(name, source);
  }

  // Build a moment after each change, so mistakes show up while typing.
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    void current.id;
    void current.source;
    void language;
    // A change to any of the program's other files is a change to the program.
    for (const file of current.files ?? []) {
      void file.name;
      void file.source;
    }
    clearTimeout(timer);
    timer = setTimeout(() => void buildNow(untrack(() => autoUpdate && hasRun), false), 700);
    return () => clearTimeout(timer);
  });

  // A different program: forget what was said about the last one.
  $effect(() => {
    void shelf.current;
    aiText = '';
    aiError = '';
    turns = [];
    taskStart = undefined;
    openFile = '';
    addingFile = false;
  });

  const problems = $derived(result && !result.ok ? result.problems : []);

  // ---- When it does not fit ----

  /** What to do about a program that is too big for its cartridge. */
  const tooBigAdvice = $derived(result && !result.ok && result.tooBig ? spaceAdvice(result.tooBig, language) : null);
  /** What to do about frames that run long. Short frames are a counting mistake, not a shortage. */
  const tooSlowAdvice = $derived(result?.ok && result.timing && result.timing.longest > 262 ? timeAdvice(language) : null);

  /** Changes the program to ask for a bigger cartridge. */
  function grow(to: CartridgeSize) {
    current.source = setCartridge(current.source, to);
    note = `The program now asks for ${to === '8k' ? 'an' : 'a'} ${to.toUpperCase()} cartridge, on the line that says "set romsize ${to}".`;
  }

  /** The cartridge dial, for batari Basic: the size, and whether it carries a Superchip. */
  function chooseSize(size: CartridgeSize, extraMemory: boolean) {
    const chip = extraMemory && size !== '2k' && size !== '4k';
    if (size === '4k' && basicCartridge.line === 0) return;
    current.source = setCartridge(current.source, size, chip);
    note = `The program now asks for ${size === '8k' ? 'an' : 'a'} ${size.toUpperCase()} cartridge${chip ? ' with a Superchip' : ''}, on the line that says "set romsize ${size}${chip ? 'SC' : ''}".`;
  }

  /** The cartridge dial, for assembly: the bank-switching scheme. */
  function chooseKind(next: CartridgeKind) {
    current.source = setKind(current.source, next);
    note =
      next === 'auto'
        ? 'Cartwright will work the kind of cartridge out from its size.'
        : `The first line now says "; cartridge: ${next.toUpperCase()}". It tells Cartwright which chip the cartridge has. The program itself still has to be written for that kind: "New…" has a starting program for each.`;
  }

  // ---- More files for an assembly program ----

  function addBlankFile() {
    const wanted = newFileName.trim();
    if (!wanted) return;
    const file = addFile(current, wanted, `; ${cleanFileName(wanted)}\n`);
    if (!file) {
      note = `A program can have ${MAX_FILES} files besides its main one.`;
      return;
    }
    openFile = file.name;
    newFileName = '';
    addingFile = false;
    note = `Bring it into the program with a line that says: include "${file.name}"`;
  }

  async function addFilesFromDisk() {
    const file = await chooseFile('.asm,.inc,.h,.a,.s,.txt');
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      note = 'That file is too big to be part of a 2600 program.';
      return;
    }
    const added = addFile(current, file.name, await file.text());
    if (!added) {
      note = `A program can have ${MAX_FILES} files besides its main one.`;
      return;
    }
    openFile = added.name;
    addingFile = false;
    note = `Bring it into the program with a line that says: include "${added.name}"`;
  }

  function removeFile() {
    if (!editing) return;
    if (!confirm(`Remove "${editing.name}" from this program? This cannot be undone.`)) return;
    current.files = (current.files ?? []).filter((f) => f.name !== editing.name);
    openFile = '';
  }

  /** "2,301 bytes to spare", or the same bank by bank for a bigger cartridge. */
  function spareText(built: CompileResult & { ok: true }): string {
    const bytes = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'byte' : 'bytes'}`;
    const banks = built.space.filter((s) => s.bank > 0);
    if (banks.length < 2) return `with ${bytes(built.romBytesFree)} to spare`;
    const each = banks.map((s) => `${s.free.toLocaleString()} in bank ${s.bank}`);
    return `in ${banks.length} banks. Bytes to spare: ${each.slice(0, -1).join(', ')} and ${each[each.length - 1]}`;
  }

  function timingText(timing: FrameTiming): { good: boolean; text: string } {
    if (timing.steady) return { good: true, text: 'Every frame is 262 lines, so the picture holds steady on a TV.' };
    if (timing.stopped || timing.longest === 0) {
      return {
        good: false,
        text:
          language === 'asm'
            ? 'The program never finished a picture. It needs a loop that sends VSYNC once a frame, and it must not run off the end of the code.'
            : 'The program never finished a picture. It needs a loop that reaches drawscreen and then goes round again.',
      };
    }
    const range = timing.shortest === timing.longest ? `${timing.longest}` : `${timing.shortest} to ${timing.longest}`;
    const why =
      timing.longest > 262
        ? language === 'asm'
          ? 'The line counts add up to too many, or the thinking between pictures takes too long.'
          : 'The program does too much between one drawscreen and the next.'
        : 'The line counts add up to too few.';
    return { good: false, text: `Lines per frame: ${range}. A TV expects exactly 262, so this picture would roll or jitter. ${why}` };
  }

  // ---- The shelf of programs ----

  function startNew(name: string, source: string) {
    addProgram(shelf, name, source);
    newOpen = false;
    result = null;
    note = '';
    openFile = '';
  }

  function copyMyGame() {
    try {
      startNew(`${safeFileName(project.name, 'my-game')}.bas`, generate($state.snapshot(project)).source);
      note = 'This is a copy. Changing it does not change the game on the Sprites, Screen and Rules tabs, and changing those does not change this.';
    } catch (e) {
      note = String((e as Error).message ?? e);
    }
  }

  function remove() {
    if (!confirm(`Delete "${current.name}"? This cannot be undone.`)) return;
    const left = shelf.programs.filter((p) => p.id !== current.id);
    if (left.length === 0) {
      shelf = starterShelf();
    } else {
      shelf.programs = left;
      shelf.current = left[0].id;
    }
    result = null;
  }

  async function openProgramFile() {
    const file = await chooseFile('.bas,.asm,.a,.s,.txt');
    if (!file) return;
    if (file.size > 500_000) {
      note = 'That file is too big to be a 2600 program.';
      return;
    }
    startNew(file.name, await file.text());
  }

  async function saveToFile() {
    try {
      if (editing) {
        const ending = /\.([A-Za-z0-9]+)$/.exec(editing.name)?.[1] ?? 'inc';
        await saveFile(safeFileName(editing.name, 'file.inc'), editing.source, { description: 'Assembly language', extensions: [ending] });
        return;
      }
      await saveFile(
        safeFileName(current.name, language === 'asm' ? 'program.asm' : 'program.bas'),
        current.source,
        language === 'asm'
          ? { description: 'Assembly language', extensions: ['asm'] }
          : { description: 'batari Basic', extensions: ['bas'] },
      );
      if (extraFiles.length) note = `Saved ${current.name}. This program has ${extraFiles.length === 1 ? 'one other file' : `${extraFiles.length} other files`}: choose each under "File" and save it too.`;
    } catch (e) {
      note = `The file could not be saved. ${String((e as Error).message ?? e)}`;
    }
  }

  // ---- Optional: ask an AI model ----

  let aiText = $state('');
  let aiError = $state('');
  let aiBusy = $state(false);
  const aiReady = $derived(aiStore.canUse('tutor'));
  // Off hides this part; a tutor gives hints instead of corrected lines.
  const aiOff = $derived(!aiStore.allows('tutor'));
  const tutor = $derived(aiStore.settings.level === 'tutor');
  let aiController: AbortController | null = null;
  let coachController: AbortController | null = null;

  onDestroy(() => {
    aiController?.abort();
    coachController?.abort();
  });

  async function askAi() {
    if (!aiReady) return;
    aiController?.abort();
    aiBusy = true;
    aiError = '';
    aiText = '';
    const ctrl = new AbortController();
    aiController = ctrl;
    try {
      const timing = result?.ok ? result.timing : undefined;
      const answer = await explainSource(
        aiStore.snapshot(),
        {
          language,
          source: current.source,
          problems: result && !result.ok ? result.errors : [],
          timingNote: timing && !timing.steady ? timingText(timing).text : undefined,
        },
        { signal: ctrl.signal },
      );
      aiText = answer.text + (answer.shortened ? '\n\nOnly the first part of the program was sent, because it is long.' : '');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') aiError = e instanceof AiError ? e.message : `The model could not be reached. ${String((e as Error).message ?? e)}`;
    } finally {
      if (aiController === ctrl) {
        aiBusy = false;
        aiController = null;
      }
    }
  }

  // ---- The tutor: one small task at a time, judged by the build ----

  let turns = $state<CoachTurn[]>([]);
  /** The program when the current task was set. */
  let taskStart = $state<string | undefined>(undefined);
  let question = $state('');
  let coachBusy = $state(false);
  let coachError = $state('');

  function checkOf(built: CompileResult | null): Check {
    if (!built) return { built: false, problems: ['It has not been built yet.'] };
    if (!built.ok) return { built: false, problems: built.errors };
    return { built: true, problems: [], bytesFree: built.romBytesFree, frames: built.timing };
  }

  async function askCoach(ask: CoachAsk) {
    if (!aiReady) return;
    coachController?.abort();
    coachBusy = true;
    coachError = '';
    const ctrl = new AbortController();
    coachController = ctrl;
    try {
      // Judge the program as it is now, not as it was at the last automatic build.
      clearTimeout(timer);
      await buildNow(false);
      const said = ask === 'question' ? question.trim() : { task: 'Give me something to try.', check: 'Check my try.', hint: 'A hint, please.' }[ask];
      const answer = await coach(
        aiStore.snapshot(),
        { language, source: current.source, check: checkOf(result), turns: $state.snapshot(turns), before: ask === 'task' ? undefined : taskStart },
        ask,
        question,
        { signal: ctrl.signal },
      );
      turns.push({ who: 'learner', text: said }, { who: 'tutor', text: answer });
      if (ask === 'task') taskStart = current.source;
      if (ask === 'question') question = '';
    } catch (e) {
      if ((e as Error).name !== 'AbortError') coachError = e instanceof AiError ? e.message : `The model could not be reached. ${String((e as Error).message ?? e)}`;
    } finally {
      if (coachController === ctrl) {
        coachBusy = false;
        coachController = null;
      }
    }
  }

  const needsFixing = $derived(Boolean(result && (!result.ok || (result.timing && !result.timing.steady))));
</script>

<p class="help">
  Write the program yourself, in batari Basic or in assembly language. Rest the pointer on a word to see
  what it means. Mistakes show up as you type.
  <button type="button" class="more" onclick={() => onhelp('code')}>More about this tab</button>
</p>

<div class="bar">
  <label class="visually-hidden" for="program">Program</label>
  <select id="program" bind:value={shelf.current} onchange={() => ((note = ''), (result = null))}>
    {#each shelf.programs as program (program.id)}
      <option value={program.id}>{program.name}</option>
    {/each}
  </select>
  <button type="button" class="small" aria-expanded={newOpen} onclick={() => (newOpen = !newOpen)}>New…</button>
  <button type="button" class="small" onclick={openProgramFile}>Open a file…</button>
  <button type="button" class="small" onclick={saveToFile}>Save to a file</button>
  <button type="button" class="small quiet" onclick={remove}>Delete</button>
</div>

{#if newOpen}
  <div class="new">
    <h3>Start from nothing</h3>
    <div class="row">
      <button type="button" class="small" onclick={() => startNew('program.bas', BLANK.bas)}>Empty batari Basic program</button>
      <button type="button" class="small" onclick={() => startNew('program.asm', BLANK.asm)}>Empty assembly program</button>
    </div>
    <h3>Start from an example</h3>
    <ul>
      {#each EXAMPLES as example}
        <li>
          <button type="button" class="small" onclick={() => startNew(example.file, example.source)}>{example.title}</button>
          <span class="muted">{example.language === 'asm' ? 'Assembly' : 'batari Basic'}. {example.about}</span>
        </li>
      {/each}
    </ul>
    <h3>Start a bigger cartridge, in assembly</h3>
    <p class="muted">
      Each is a whole program that asks every bank for a colour and paints a band with it, so you can see the bank switching work before you build on it.
      <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>What the kinds of cartridge are</button>
    </p>
    <ul>
      {#each STARTERS as starter}
        <li>
          <button type="button" class="small" onclick={() => startNew(starter.file, starter.source)}>{starter.title}</button>
          <span class="muted">{starter.about}</span>
        </li>
      {/each}
    </ul>
    <h3>Start from your game</h3>
    <div class="row">
      <button type="button" class="small" onclick={copyMyGame}>Copy the code of "{project.name.trim() || 'my game'}" here</button>
      <span class="muted">The batari Basic that Cartwright wrote for your Sprites, Screen and Rules.</span>
    </div>
  </div>
{/if}

<label class="name">
  <span>File name</span>
  <input bind:value={current.name} maxlength="60" spellcheck="false" />
  <span class="muted">{language === 'asm' ? 'Assembly language' : 'batari Basic'}. End the name in .bas or .asm to choose.</span>
</label>

<div class="cartridge">
  {#if language === 'bas'}
    <label>
      <span>Cartridge</span>
      <select
        value={basicCartridge.size === '2k' ? '4k' : basicCartridge.size}
        onchange={(e) => chooseSize(e.currentTarget.value as CartridgeSize, basicCartridge.extraMemory)}
      >
        <option value="4k">4K, one bank</option>
        <option value="8k">8K, two banks</option>
        <option value="16k">16K, four banks</option>
        <option value="32k">32K, eight banks</option>
      </select>
    </label>
    <label class="check" title="128 bytes of extra memory on the cartridge. Only cartridges of 8K and up carry it.">
      <input
        type="checkbox"
        checked={basicCartridge.extraMemory}
        disabled={basicCartridge.bytes < 8192}
        onchange={(e) => chooseSize(basicCartridge.size, e.currentTarget.checked)}
      />
      Superchip (extra memory)
    </label>
    <span class="muted">
      {basicCartridge.line > 0 ? `Set on line ${basicCartridge.line}.` : 'No "set romsize" line, so 4K.'}
      {#if basicCartridge.banks > 1}A bigger cartridge only helps once parts of the program are moved below "bank" lines.{/if}
      <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>How banks work</button>
    </span>
  {:else}
    <label>
      <span>Cartridge</span>
      <select value={kind} onchange={(e) => chooseKind(e.currentTarget.value as CartridgeKind)}>
        {#each KINDS as k}
          <option value={k.kind}>{k.label}</option>
        {/each}
      </select>
    </label>
    <span class="muted">
      {kindInfo(kind).about}
      <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>More about the kinds</button>
    </span>
  {/if}
</div>

{#if language === 'asm'}
  <div class="files">
    <label>
      <span>File</span>
      <select bind:value={openFile}>
        <option value="">{current.name} (the program)</option>
        {#each extraFiles as file (file.name)}
          <option value={file.name}>{file.name}</option>
        {/each}
      </select>
    </label>
    <button type="button" class="small" aria-expanded={addingFile} onclick={() => (addingFile = !addingFile)}>Add a file…</button>
    {#if editing}
      <button type="button" class="small quiet" onclick={removeFile}>Remove this file</button>
    {/if}
    <span class="muted">
      {#if editing}
        Part of {current.name}, brought in by a line that says <code>include "{editing.name}"</code>.
      {:else if extraFiles.length === 0}
        A program can be split into several files, joined by <code>include</code> lines.
      {/if}
    </span>
  </div>
  {#if addingFile}
    <form class="row add-file" onsubmit={(e) => (e.preventDefault(), addBlankFile())}>
      <label class="visually-hidden" for="new-file">Name for the new file</label>
      <input id="new-file" bind:value={newFileName} placeholder="A name, such as sprites.inc" maxlength="60" spellcheck="false" />
      <button type="submit" class="small" disabled={!newFileName.trim()}>Add an empty file</button>
      <button type="button" class="small" onclick={addFilesFromDisk}>Add a file from this computer…</button>
    </form>
  {/if}
{/if}

{#if note}<p class="notice">{note}</p>{/if}

{#key `${current.id}/${editing?.name ?? ''}`}
  {#if editing}
    <CodeEditor bind:this={editor} bind:value={editing.source} language="asm" problems={[]} />
  {:else}
    <CodeEditor bind:this={editor} bind:value={current.source} {language} {problems} />
  {/if}
{/key}

<div class="result" role="status">
  {#if result === null}
    <span class="muted">{building ? 'Building…' : 'Not built yet.'}</span>
  {:else if !result.ok}
    <strong class="bad">{result.message}</strong>
    <ul class="problems">
      {#each result.problems.slice(0, 12) as problem}
        <li>
          {#if problem.line > 0}
            <button type="button" class="more" onclick={() => ((openFile = ''), setTimeout(() => editor?.goTo(problem.line)))}>Line {problem.line}</button>:
          {/if}
          {problem.message}
        </li>
      {/each}
    </ul>
    {#if tooBigAdvice}
      <div class="advice">
        <strong>What you can do</strong>
        <ol>
          {#each tooBigAdvice.tries as step}<li>{step}</li>{/each}
        </ol>
        {#if tooBigAdvice.grow}
          {@const bigger = tooBigAdvice.grow}
          <button type="button" class="small" onclick={() => grow(bigger.to)}>{bigger.label}</button>
        {/if}
        <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>More about what to do when it will not fit</button>
      </div>
    {/if}
  {:else}
    {@const timing = result.timing ? timingText(result.timing) : null}
    <span>
      <strong class="good">It builds.</strong>
      {kilobytes(result.rom.length).startsWith('8') ? 'An' : 'A'} {kilobytes(result.rom.length)} cartridge{#if language === 'bas'}, {spareText(result)}{:else if result.cartridge !== 'auto'}, run as {kindInfo(result.cartridge).label.split(' ')[0]}{/if}.
      {#if !hasRun}Press Play to run it.{/if}
    </span>
    {#if timing}
      <p class:bad={!timing.good} class="timing">{timing.text}</p>
    {/if}
    {#if tooSlowAdvice}
      <div class="advice">
        <strong>What you can do</strong>
        <ol>
          {#each tooSlowAdvice as step}<li>{step}</li>{/each}
        </ol>
        <button type="button" class="more" onclick={() => onhelp(FIT_HELP)}>More about what to do when it will not fit</button>
      </div>
    {/if}
  {/if}
</div>

{#if result?.ok && language === 'bas'}
  <details class="more-code">
    <summary>See the assembly language batari Basic turned this into</summary>
    <p class="muted">
      Each line of your program appears as a comment, followed by the processor instructions it became.
    </p>
    <pre>{result.assembly.trim()}</pre>
  </details>
{/if}

{#if !aiOff}
<details class="more-code" open={tutor}>
  <summary>Learn by doing, with an AI tutor (optional)</summary>
  {#if aiReady}
    <p class="muted">
      The tutor sets you one small thing to try in this program. You write it; Cartwright builds it and checks
      the timing, and the tutor tells you how it went. It never writes the code for you.
    </p>
    {#if turns.length}
      <ol class="turns">
        {#each turns as turn}
          <li class={turn.who}><span class="who">{turn.who === 'tutor' ? 'Tutor' : 'You'}</span>{turn.text}</li>
        {/each}
      </ol>
    {/if}
    <div class="row">
      <button type="button" class="small" onclick={() => askCoach('task')} disabled={coachBusy}>
        {taskStart === undefined ? 'Give me something to try' : 'Another task'}
      </button>
      {#if taskStart !== undefined}
        <button type="button" class="small primary" onclick={() => askCoach('check')} disabled={coachBusy}>Check my try</button>
        <button type="button" class="small" onclick={() => askCoach('hint')} disabled={coachBusy}>A hint, please</button>
      {/if}
      {#if turns.length}
        <button type="button" class="small quiet" onclick={() => ((turns = []), (taskStart = undefined))} disabled={coachBusy}>Start over</button>
      {/if}
      {#if coachBusy}
        <span class="muted" role="status">Thinking…</span>
        <button type="button" class="small quiet" onclick={() => coachController?.abort()}>Cancel</button>
      {/if}
    </div>
    <form class="row ask" onsubmit={(e) => (e.preventDefault(), askCoach('question'))}>
      <label class="visually-hidden" for="coach-question">Ask the tutor</label>
      <input id="coach-question" bind:value={question} placeholder="Or ask something: what does drawscreen do?" disabled={coachBusy} />
      <button type="submit" class="small" disabled={coachBusy || !question.trim()}>Ask</button>
    </form>
    {#if coachError}<p class="notice bad" role="alert">{coachError}</p>{/if}
    {#if turns.length}
      <p class="muted">An AI model writes the tutor's words and can be wrong. The build result above is what the compiler really said.</p>
    {/if}
  {:else}
    <p class="muted">Choose a model on the AI helper tab first, then come back.</p>
  {/if}
</details>

<details class="more-code">
  <summary>Ask an AI model about this program (optional)</summary>
  {#if aiReady}
    <div class="row">
      <button type="button" class="small" onclick={askAi} disabled={aiBusy || building}>
        {aiBusy ? 'Thinking…' : needsFixing ? (tutor ? 'Give me a hint' : 'Help me fix it') : 'Explain this program'}
      </button>
      {#if aiBusy}<button type="button" class="small quiet" onclick={() => aiController?.abort()}>Cancel</button>{/if}
      <span class="muted">Your program is sent to the model you chose on the AI helper tab, and nowhere else.</span>
    </div>
  {:else}
    <p class="muted">Nothing here needs AI. If you want it, choose a model on the AI helper tab first, then come back.</p>
  {/if}
  {#if aiError}<p class="notice bad" role="alert">{aiError}</p>{/if}
  {#if aiText}
    <p class="answer">{aiText}</p>
    <p class="muted">An AI model wrote this. It can be wrong. The build result above is what the compiler really said.</p>
  {/if}
</details>
{/if}

<style>
  .turns {
    list-style: none;
    margin: 10px 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .turns li {
    white-space: pre-wrap;
    font-size: 14px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--border);
  }
  .turns li.learner {
    justify-self: end;
    max-width: 80%;
  }
  .turns .who {
    display: block;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-muted);
  }
  .ask input {
    flex: 1 1 240px;
    min-width: 0;
    padding: 6px 10px;
  }
  .help,
  .muted {
    color: var(--text-muted);
    font-size: 13px;
  }
  .help {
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
  .bar,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .bar {
    margin-bottom: 10px;
  }
  .cartridge,
  .files {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 12px;
    margin: 0 0 10px;
  }
  .cartridge label,
  .files label {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    font-size: 14px;
  }
  .cartridge label > span:first-child,
  .files label > span:first-child {
    font-weight: 600;
  }
  .cartridge .muted,
  .files .muted {
    flex: 1 1 260px;
  }
  .add-file {
    margin: 0 0 10px;
  }
  .add-file input {
    flex: 0 1 240px;
    min-width: 0;
    padding: 6px 10px;
  }
  .bar select {
    min-width: 160px;
    max-width: 100%;
  }
  .new {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 12px;
  }
  .new h3 {
    font-size: 14px;
    margin: 12px 0 6px;
  }
  .new h3:first-child {
    margin-top: 0;
  }
  .new ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .new li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
  }
  .name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    margin-bottom: 10px;
  }
  .name input {
    padding: 5px 8px;
    width: 200px;
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    font-size: 13px;
  }
  .notice {
    margin: 0 0 10px;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .result {
    margin-top: 10px;
    font-size: 14px;
    min-height: 22px;
  }
  .problems {
    margin: 6px 0 0;
    padding-left: 20px;
    font-size: 13px;
  }
  .problems li {
    margin-bottom: 4px;
  }
  .advice {
    margin-top: 10px;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .advice ol {
    margin: 6px 0 8px;
    padding-left: 20px;
  }
  .advice li {
    margin-bottom: 4px;
  }
  .timing {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--text-muted);
  }
  .bad {
    color: var(--danger);
  }
  .good {
    color: var(--code-label);
  }
  .more-code {
    margin-top: 12px;
  }
  .more-code summary {
    cursor: pointer;
    font-size: 14px;
  }
  .more-code pre {
    max-height: 320px;
    overflow: auto;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    font-size: 12px;
    line-height: 1.45;
  }
  .more-code .row {
    margin-top: 8px;
  }
  .answer {
    white-space: pre-wrap;
    font-size: 14px;
    line-height: 1.5;
    margin: 10px 0 6px;
    max-width: 72ch;
  }
</style>

<script lang="ts">
  // The AI helper. How much it may do is the level: off, a tutor that only
  // explains, suggestions you accept or not, or building games outright.
  import { onDestroy, onMount } from 'svelte';
  import { AiError, allows, designGame, isReady, loadSettings, modelName, onAiKeysLoaded, saveSettings, type AiLevel } from '../lib/ai';
  import { askTutor } from '../lib/ai/tutor';
  import { describeChanges } from '../lib/changes';
  import { generate } from '../lib/codegen';
  import { forgetKeys, keyPlace, setRemember, type KeyPlace } from '../lib/ai/secrets';
  import { findModels as askForModels, testConnection } from '../lib/ai';
  import { ANTHROPIC_MODELS, ANTHROPIC_PRESETS, isAnthropicItself } from '../lib/ai/models';
  import { OPENAI_PRESETS } from '../lib/ai/openai-compatible';
  import { addSource, changeDetail, type Project } from '../lib/project';

  interface Props {
    project: Project;
  }
  let { project = $bindable() }: Props = $props();

  const initialSettings = loadSettings();
  let settings = $state(initialSettings);
  let keyError = $state('');
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  function persistSettings() {
    saveSettings($state.snapshot(settings), (e) => {
      keyError = `Could not save the API key in the keychain: ${(e as Error)?.message ?? e}`;
    });
  }
  $effect(() => {
    // Track settings fields; debounce persistence so typing a key does not spam OS keychain writes.
    const snap = $state.snapshot(settings);
    void snap;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistSettings();
    }, 300);
    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
    };
  });
  const ready = $derived(isReady(settings));
  // Open the settings the first time; after that it only moves when the person moves it
  // (it must not snap shut while they are still typing a key).
  let settingsOpen = $state(initialSettings.level !== 'off' && !isReady(initialSettings));

  const LEVELS: { id: AiLevel; name: string; what: string }[] = [
    { id: 'off', name: 'Off', what: 'No AI anywhere in Cartwright. Nothing is sent.' },
    { id: 'tutor', name: 'Tutor', what: 'Answers questions and gives hints. It never changes your game or writes code for you.' },
    { id: 'suggest', name: 'Suggest', what: 'Also proposes a game or a change. You see what would change and choose whether to take it.' },
    { id: 'build', name: 'Build', what: 'Also makes or changes a whole game straight away. You can undo it.' },
  ];
  function chooseLevel(level: AiLevel) {
    settings.level = level;
    clearAnswers();
    if (level !== 'off' && !isReady(settings)) settingsOpen = true;
  }
  function clearAnswers() {
    error = '';
    result = null;
    proposal = null;
    tutorAnswer = '';
  }
  let place = $state<KeyPlace>(keyPlace());
  function toggleRemember(on: boolean) {
    setRemember(on);
    place = keyPlace();
  }
  async function forget() {
    keyError = '';
    try {
      await forgetKeys();
      settings.anthropicKey = '';
      settings.openaiKey = '';
      place = keyPlace();
    } catch (e) {
      keyError = `Could not clear the keychain: ${(e as Error)?.message ?? e}`;
    }
  }

  let idea = $state('');
  let mode = $state<'new' | 'change'>('new');
  let busy = $state(false);
  let seconds = $state(0);
  let error = $state('');
  let result = $state<{ explanation: string; notes: string[] } | null>(null);
  let previous = $state<Project | null>(null);
  let controller: AbortController | null = null;
  let modelsController: AbortController | null = null;
  let testController: AbortController | null = null;
  let activeClock: ReturnType<typeof setInterval> | null = null;

  onMount(() =>
    onAiKeysLoaded(() => {
      const loaded = loadSettings();
      if (!settings.anthropicKey && loaded.anthropicKey) settings.anthropicKey = loaded.anthropicKey;
      if (!settings.openaiKey && loaded.openaiKey) settings.openaiKey = loaded.openaiKey;
    }),
  );

  onDestroy(() => {
    controller?.abort();
    modelsController?.abort();
    testController?.abort();
    if (activeClock) clearInterval(activeClock);
  });
  /** At the Suggest level: the design waiting for a yes or no. */
  let proposal = $state<{ project: Project; explanation: string; notes: string[]; changes: string[]; change: boolean } | null>(null);
  let question = $state('');
  let tutorAnswer = $state('');

  /** Runs one request with the clock, cancel button and error handling. */
  async function working(job: (signal: AbortSignal) => Promise<void>) {
    clearAnswers();
    busy = true;
    seconds = 0;
    const clock = setInterval(() => seconds++, 1000);
    activeClock = clock;
    controller?.abort();
    controller = new AbortController();
    try {
      await job(controller.signal);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') error = e instanceof AiError ? e.message : `Something went wrong: ${(e as Error).message ?? e}`;
    } finally {
      clearInterval(clock);
      if (activeClock === clock) activeClock = null;
      controller = null;
      busy = false;
    }
  }

  function ask() {
    return working(async (signal) => {
      const current = $state.snapshot(project) as Project;
      const change = mode === 'change';
      const answer = await designGame($state.snapshot(settings), { idea, change: change ? current : undefined }, { signal });
      // The model does not write music, title screens or extra screens, so those stay as they were.
      const next = changeDetail(
        {
          ...answer.project,
          song: current.song,
          playSong: current.playSong,
          title: changeDetail(current, 'standard').title,
          share: current.share,
          moreScreens: changeDetail(current, 'standard').moreScreens,
        },
        current.detail,
      );
      // Re-check variable limits once the kept tune, title and detail are merged back in.
      try {
        generate(next);
      } catch (e) {
        throw new AiError(`The new design combined with your current tune or title does not fit: ${(e as Error).message}`);
      }
      if (settings.level === 'suggest') {
        proposal = { project: next, explanation: answer.explanation, notes: answer.notes, changes: describeChanges(current, next), change };
      } else {
        take(current, next, change);
        result = { explanation: answer.explanation, notes: answer.notes };
      }
    });
  }

  /** Puts a design in place of the current one, keeping the old one for undo. */
  function take(current: Project, next: Project, change: boolean) {
    previous = current;
    project = next;
    addSource(project.share, {
      key: 'ai-design',
      kind: 'ai',
      what: change ? 'Changes to the design, from a description' : 'The first design (sprites, screen and rules), from a description',
      from: `The AI helper, using ${modelName(settings)}, then edited by the designer`,
    });
  }

  function accept() {
    if (!proposal) return;
    const { project: next, explanation, change } = proposal;
    take($state.snapshot(project) as Project, $state.snapshot(next) as Project, change);
    proposal = null;
    result = { explanation, notes: [] };
  }

  function askQuestion() {
    return working(async (signal) => {
      tutorAnswer = await askTutor($state.snapshot(settings), $state.snapshot(project) as Project, question, { signal });
    });
  }

  function undo() {
    if (!previous) return;
    project = previous;
    previous = null;
    result = null;
  }

  // ---- Settings ----
  // One format menu; the fields below are the same for both: service, address, key, model.
  const presets = $derived(settings.provider === 'anthropic' ? ANTHROPIC_PRESETS : OPENAI_PRESETS);
  const address = $derived(settings.provider === 'anthropic' ? settings.anthropicBaseUrl : settings.openaiBaseUrl);
  function setAddress(url: string) {
    if (settings.provider === 'anthropic') settings.anthropicBaseUrl = url;
    else settings.openaiBaseUrl = url;
    forgetFindings();
  }
  const preset = $derived(presets.find((p) => p.baseUrl.replace(/\/+$/, '') === address.trim().replace(/\/+$/, '')));
  const suggested = $derived(settings.provider === 'anthropic' && isAnthropicItself(settings.anthropicBaseUrl) ? ANTHROPIC_MODELS : []);

  let models = $state<string[]>([]);
  let modelsNote = $state('');
  let testNote = $state<{ good: boolean; text: string } | null>(null);
  let testing = $state(false);
  function forgetFindings() {
    models = [];
    modelsNote = '';
    testNote = null;
  }

  async function findModels() {
    modelsController?.abort();
    modelsController = new AbortController();
    modelsNote = 'Looking…';
    try {
      models = await askForModels($state.snapshot(settings), { signal: modelsController.signal });
      modelsNote = models.length ? `Found ${models.length}. Pick one in the Model box.` : 'The service listed no models.';
      const model = settings.provider === 'anthropic' ? settings.anthropicModel : settings.openaiModel;
      if (models.length && !models.includes(model.trim())) {
        if (settings.provider === 'anthropic') settings.anthropicModel = models[0];
        else settings.openaiModel = models[0];
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      models = [];
      modelsNote = e instanceof AiError ? e.message : 'Could not get the list.';
    } finally {
      modelsController = null;
    }
  }

  async function test() {
    testController?.abort();
    testController = new AbortController();
    testing = true;
    testNote = null;
    try {
      const { reply, seconds } = await testConnection($state.snapshot(settings), { signal: testController.signal });
      testNote = { good: true, text: `It works. ${modelName(settings)} answered "${reply}" in ${seconds} seconds.` };
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      testNote = { good: false, text: e instanceof AiError ? e.message : `It did not work: ${(e as Error).message ?? e}` };
    } finally {
      testing = false;
      testController = null;
    }
  }
</script>

<fieldset class="levels">
  <legend>How much should the AI do?</legend>
  {#each LEVELS as l}
    <label class="level" class:on={settings.level === l.id}>
      <input type="radio" name="ai-level" checked={settings.level === l.id} onchange={() => chooseLevel(l.id)} disabled={busy} />
      <span><strong>{l.name}</strong> {l.what}</span>
    </label>
  {/each}
  <p class="muted">The level also decides what the AI may do on the Code, Learn and Share tabs.</p>
</fieldset>

{#if settings.level === 'off'}
  <p class="help">Cartwright works fully without AI. Choose another level if you want help from a model.</p>
{:else if settings.level === 'tutor'}
  <p class="help">
    Ask how to make something, or why your game does what it does. The tutor answers with the steps to take
    in Cartwright, and you make the changes yourself.
  </p>
  <label class="visually-hidden" for="question">Your question</label>
  <textarea
    id="question"
    rows="3"
    bind:value={question}
    placeholder="How do I make the bat speed up each time I grab a coin?"
    disabled={busy}
  ></textarea>
  <div class="row">
    <button type="button" class="primary" onclick={askQuestion} disabled={busy || !ready || !question.trim()}>
      {busy ? 'Thinking…' : 'Ask'}
    </button>
    {@render waiting()}
  </div>
{:else}
  <p class="help">
    Describe a game in your own words and an AI model will set up the sprites, screen and rules.
    {settings.level === 'suggest' ? 'You see what it would change before anything happens.' : 'It is a starting point: everything it makes can be changed in the other tabs.'}
  </p>

  <label class="visually-hidden" for="idea">Your idea</label>
  <textarea
    id="idea"
    rows="4"
    bind:value={idea}
    placeholder="A treasure hunt in a cave. I collect gold coins for 25 points each while a bat flies back and forth."
    disabled={busy}
  ></textarea>

  <div class="row">
    <label class="check"><input type="radio" bind:group={mode} value="new" disabled={busy} /> Make a new game</label>
    <label class="check"><input type="radio" bind:group={mode} value="change" disabled={busy} /> Change my current game</label>
  </div>

  <div class="row">
    <button type="button" class="primary" onclick={ask} disabled={busy || !ready || !idea.trim()}>
      {busy ? 'Thinking…' : settings.level === 'suggest' ? 'Suggest it' : mode === 'new' ? 'Make it' : 'Change it'}
    </button>
    {@render waiting()}
  </div>
{/if}

{#snippet waiting()}
  {#if busy}
    <button type="button" class="quiet" onclick={() => controller?.abort()}>Cancel</button>
    <span class="muted" role="status">{seconds}s. A model running on your own computer can take a couple of minutes.</span>
  {:else if !ready}
    <span class="muted">Choose an AI model below first.</span>
  {/if}
{/snippet}

{#if error}
  <p class="notice error" role="alert">{error}</p>
{/if}

{#if tutorAnswer}
  <div class="notice" role="status">
    <p class="answer">{tutorAnswer}</p>
    <p class="muted">An AI model wrote this. It can be wrong: press Play to check.</p>
  </div>
{/if}

{#if proposal}
  <div class="notice" role="status">
    <strong>{proposal.change ? 'Suggested changes' : 'A suggested new game'}</strong>
    {#if proposal.explanation}<p>{proposal.explanation}</p>{/if}
    {#if proposal.changes.length}
      <p class="muted">Compared with your game now:</p>
      <ul>
        {#each proposal.changes as line}<li>{line}</li>{/each}
      </ul>
    {:else}
      <p class="muted">It would not change anything in your game.</p>
    {/if}
    {#if proposal.notes.length}
      <p class="muted">Cartwright had to adjust a few things the model sent:</p>
      <ul>
        {#each proposal.notes as note}<li>{note}</li>{/each}
      </ul>
    {/if}
    <div class="row">
      <button type="button" class="primary small" onclick={accept} disabled={!proposal.changes.length}>Use it</button>
      <button type="button" class="small" onclick={() => (proposal = null)}>No thanks</button>
    </div>
  </div>
{/if}

{#if result}
  <div class="notice" role="status">
    <strong>Done. Press Play to try it.</strong>
    {#if result.explanation}<p>{result.explanation}</p>{/if}
    {#if result.notes.length}
      <p class="muted">Cartwright adjusted a few things:</p>
      <ul>
        {#each result.notes as note}<li>{note}</li>{/each}
      </ul>
    {/if}
    {#if previous}
      <button type="button" class="small" onclick={undo}>Undo, bring back my previous game</button>
    {/if}
  </div>
{/if}

<details class="settings" bind:open={settingsOpen}>
  <summary>AI model settings</summary>

  <label class="field">
    <span>API format</span>
    <select bind:value={settings.provider} onchange={forgetFindings}>
      <option value="anthropic">Anthropic-compatible</option>
      <option value="openai">OpenAI-compatible</option>
    </select>
  </label>
  <label class="field">
    <span>Service</span>
    <select
      value={preset?.baseUrl ?? ''}
      onchange={(e) => {
        const url = (e.currentTarget as HTMLSelectElement).value;
        if (url) setAddress(url);
      }}
    >
      {#each presets as p}<option value={p.baseUrl}>{p.label}</option>{/each}
      <option value="">Another service (type its address)</option>
    </select>
  </label>
  <label class="field">
    <span>Address</span>
    <input value={address} oninput={(e) => setAddress((e.currentTarget as HTMLInputElement).value)} placeholder={settings.provider === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1'} />
  </label>
  {#if preset?.note}<p class="muted note">{preset.note}</p>{/if}

  {#if settings.provider === 'anthropic'}
    <label class="field">
      <span>API key</span>
      <input type="password" autocomplete="off" bind:value={settings.anthropicKey} oninput={() => { testNote = null; keyError = ''; }} onblur={persistSettings} />
    </label>
    <label class="field">
      <span>Model</span>
      <input list="ai-models" bind:value={settings.anthropicModel} oninput={() => (testNote = null)} />
      <button type="button" class="small" onclick={findModels}>Find models</button>
    </label>
  {:else}
    <label class="field">
      <span>API key</span>
      <input type="password" autocomplete="off" bind:value={settings.openaiKey} oninput={() => { testNote = null; keyError = ''; }} onblur={persistSettings} placeholder={preset && !preset.needsKey ? 'Not needed' : ''} />
    </label>
    <label class="field">
      <span>Model</span>
      <input list="ai-models" bind:value={settings.openaiModel} oninput={() => (testNote = null)} />
      <button type="button" class="small" onclick={findModels}>Find models</button>
    </label>
  {/if}
  <datalist id="ai-models">
    {#each models.length ? models : suggested as m}<option value={m}></option>{/each}
  </datalist>
  {#if modelsNote}<p class="muted note">{modelsNote}</p>{/if}

  <div class="row">
    <button type="button" class="small" onclick={test} disabled={testing || !ready}>{testing ? 'Testing…' : 'Test the connection'}</button>
    {#if testNote}<span class:good={testNote.good} class:bad={!testNote.good} role="status">{testNote.text}</span>{/if}
  </div>

  <details class="tips">
    <summary>Using another service</summary>
    <p class="muted">
      Cartwright speaks two formats, which nearly every AI service offers one or both of. Look in the service's
      API documentation for a page about using it with Claude Code or the Anthropic SDK (that address goes with
      Anthropic-compatible), or about the OpenAI SDK or "OpenAI-compatible" (that address goes with
      OpenAI-compatible). The address usually ends in <code>/anthropic</code> or <code>/v1</code>, and never
      includes <code>/chat/completions</code> or <code>/messages</code>: Cartwright adds those.
    </p>
    <p class="muted">If the test fails:</p>
    <ul class="muted">
      <li>"Did not accept the API key": some services give separate keys for a subscription plan and for pay-as-you-go, each with its own address.</li>
      <li>"No model called…": press Find models, or copy the exact model name from the service's documentation.</li>
      <li>"Could not reach": check the address. Some services refuse requests from a web page. The desktop app is not affected.</li>
      <li>Subscription plans meant for coding tools may not allow other uses. Check the plan's terms.</li>
    </ul>
  </details>

  <div class="keys">
    {#if place === 'keychain'}
      <p class="muted">Keys are kept in this computer's keychain, not in Cartwright's files, and are sent only to the service they belong to.</p>
    {:else}
      <label class="check">
        <input type="checkbox" checked={place === 'browser'} onchange={(e) => toggleRemember((e.currentTarget as HTMLInputElement).checked)} />
        Remember the key on this computer
      </label>
      <p class="muted">
        {#if place === 'tab'}
          The key is kept in this tab only and forgotten when you close it. Safest on a shared or school computer.
        {:else}
          The key stays in this browser until you forget it. Anyone who uses this browser, and any browser
          extension you have allowed to read pages, could find it. Use a key with a spending limit, or the
          desktop app, which keeps keys in the computer's keychain.
        {/if}
      </p>
    {/if}
    {#if keyError}<p class="bad" role="alert">{keyError}</p>{/if}
    <button type="button" class="quiet small" onclick={forget}>Forget my keys</button>
  </div>

  <p class="muted">
    What you ask, and a description of your game, are sent to the service you choose and nowhere else.
  </p>
</details>

<style>
  .help,
  .muted {
    color: var(--text-muted);
    font-size: 13px;
  }
  .help {
    margin: 6px 0 12px;
  }
  textarea {
    width: 100%;
    font: inherit;
    padding: 10px;
    color: var(--text);
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    resize: vertical;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-top: 10px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
  }
  .notice {
    margin: 12px 0 0;
    padding: 10px 12px;
    font-size: 14px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .notice p {
    margin: 6px 0;
  }
  .notice ul {
    margin: 4px 0 8px;
    padding-left: 20px;
    font-size: 13px;
  }
  .error {
    color: var(--danger);
  }
  .settings {
    margin-top: 18px;
    border-top: 1px solid var(--border);
    padding-top: 12px;
  }
  .settings summary {
    cursor: pointer;
    font-size: 14px;
    font-weight: 600;
  }
  .field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    margin-top: 10px;
  }
  .field > span {
    width: 84px;
  }
  .field input,
  .field select {
    flex: 1 1 200px;
    min-width: 0;
    max-width: 360px;
    padding: 6px 10px;
  }
  .levels {
    margin: 6px 0 14px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .levels legend {
    padding: 0 4px;
    font-size: 14px;
    font-weight: 600;
  }
  .level {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 4px 0;
    font-size: 14px;
  }
  .level span {
    color: var(--text-muted);
  }
  .level strong {
    color: var(--text);
    margin-right: 4px;
  }
  .levels .muted {
    margin: 6px 0 0;
  }
  .answer {
    white-space: pre-wrap;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .note {
    margin: 4px 0 0 92px;
  }
  .good {
    color: var(--success, #6c6);
    font-size: 13px;
  }
  .bad {
    color: var(--danger);
    font-size: 13px;
  }
  .tips {
    margin-top: 12px;
  }
  .tips summary {
    cursor: pointer;
    font-size: 13px;
  }
  .tips ul {
    margin: 4px 0;
    padding-left: 20px;
    font-size: 13px;
  }
  .keys {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }
</style>

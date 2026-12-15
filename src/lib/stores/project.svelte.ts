// Reactive project state, debounced persistence, global undo/redo, and ROM build orchestration.
import { untrack } from 'svelte';
import { candidates, generate, type Candidate } from '../codegen';
import { aSize, kindInfo, sizeName } from '../cartridge';
import { partsOf, type Part } from '../codegen/layout';
import { planProject } from '../codegen/plan';
import type { CompileResult } from '../compile-core';
import { compileInWorker, playInWorker } from '../compiler';
import { chooseFile, safeFileName, saveFile } from '../files';
import { FIT_HELP, describeLayout, measureParts, partsInBank, programSpace } from '../fit';
import { blankProject, changeDetail, type Detail, type Project } from '../project';
import { loadProject, normalize, saveProject } from '../storage';

export type PlayStatus =
  | { kind: 'idle' }
  | { kind: 'building' }
  | {
      kind: 'running';
      used: number;
      room: number;
      cartridge: number;
      /** How many bytes too big the game was for the smallest cartridge it could use, or 0. */
      outgrew: number;
      /** That smallest cartridge's size in bytes. */
      outgrewSize: number;
      /** Where the parts of the game went when they did not all stay in bank 1, as a sentence. */
      moved: string;
    }
  | { kind: 'rom'; name: string }
  | { kind: 'code'; name: string; cartridge: number }
  | { kind: 'tune'; what: string }
  | { kind: 'error'; message: string; details: string[]; help?: string };

/** A cartridge built for Download ROM, or why there is none. */
export type Built = { ok: true; rom: Uint8Array; fileName: string } | { ok: false; message: string };

export interface TvHandle {
  play(rom: Uint8Array, options?: { focus?: boolean; cartridgeType?: string }): Promise<void>;
  stop(): Promise<void>;
}

const MAX_HISTORY = 40;

export function createProjectStore() {
  const initialProject = loadProject();
  let project = $state<Project>(initialProject);
  let status = $state<PlayStatus>({ kind: 'idle' });
  let autoUpdate = $state(true);
  let hasPlayed = $state(false);
  let slowFrame = $state(0);
  let fileNote = $state('');
  /** Says what Download ROM just saved. */
  let savedNote = $state('');
  /** True while Download ROM is building. */
  let saving = $state(false);
  let storageWarning = $state('');

  /** The program that was last built, and the plain one it was built in place of. */
  let built = $state<{ base: string; source: string } | null>(null);

  let tv: TvHandle | null = null;
  let playRequest = 0;
  let timeCheck = 0;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined;
  let historyTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingSnapshot: Project | null = null;

  // ---- Global Undo / Redo ----
  let undoStack = $state<string[]>([]);
  let redoStack = $state<string[]>([]);
  let committedJson = JSON.stringify(initialProject);
  let restoring = false;

  function pushUndo(json: string) {
    if (undoStack[undoStack.length - 1] === json) return;
    undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), json];
    redoStack = [];
  }

  function recordHistory(json: string) {
    if (restoring) {
      committedJson = json;
      return;
    }
    if (json === committedJson) return;
    pushUndo(committedJson);
    committedJson = json;
  }

  function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = undefined;
    }
    if (!pendingSnapshot) return;
    const ok = saveProject(pendingSnapshot);
    pendingSnapshot = null;
    storageWarning = ok
      ? ''
      : 'Your browser storage is full, so changes could not be saved automatically. Use Save project to keep a copy on disk.';
  }

  // Generated batari Basic code (derived once; reused by Play and the sidebar).
  const generated = $derived.by(() => {
    try {
      return { ok: true as const, ...generate(project) };
    } catch (e) {
      return { ok: false as const, message: String((e as Error).message ?? e) };
    }
  });

  /** Only changes when the generated game code changes — share-only edits do not trigger ROM rebuilds. */
  const codeKey = $derived(generated.ok ? generated.source : '');

  function attachEffects(): () => void {
    // Persist project with a 300ms debounce, and track debounced undo checkpoints.
    const cleanupSave = $effect.root(() => {
      $effect(() => {
        const snapshot = $state.snapshot(project) as Project;
        pendingSnapshot = snapshot;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flushSave, 300);

        clearTimeout(historyTimer);
        historyTimer = setTimeout(() => {
          recordHistory(JSON.stringify(snapshot));
        }, 600);

        return () => {
          clearTimeout(saveTimer);
          clearTimeout(historyTimer);
        };
      });

      // Rebuild the running game only when generated code actually changes.
      $effect(() => {
        void codeKey;
        if (untrack(() => hasPlayed && autoUpdate)) {
          clearTimeout(rebuildTimer);
          rebuildTimer = setTimeout(() => void play(false), 500);
        }
        return () => clearTimeout(rebuildTimer);
      });
    });

    const onPageHide = () => flushSave();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      flushSave();
      cleanupSave();
      clearTimeout(rebuildTimer);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  function checkpoint() {
    clearTimeout(historyTimer);
    recordHistory(JSON.stringify($state.snapshot(project)));
  }

  function undo() {
    clearTimeout(historyTimer);
    const currentJson = JSON.stringify($state.snapshot(project));
    if (currentJson !== committedJson) {
      pushUndo(committedJson);
      committedJson = currentJson;
    }
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    undoStack = undoStack.slice(0, -1);
    redoStack = [...redoStack.slice(-(MAX_HISTORY - 1)), committedJson];
    restoring = true;
    try {
      project = normalize(JSON.parse(prev) as Partial<Project>);
      committedJson = prev;
    } finally {
      restoring = false;
    }
  }

  function redo() {
    clearTimeout(historyTimer);
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    redoStack = redoStack.slice(0, -1);
    undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), committedJson];
    restoring = true;
    try {
      project = normalize(JSON.parse(next) as Partial<Project>);
      committedJson = next;
    } finally {
      restoring = false;
    }
  }

  function replaceProject(next: Project) {
    checkpoint();
    project = next;
    const nextJson = JSON.stringify($state.snapshot(project));
    recordHistory(nextJson);
  }

  async function checkTime(rom: Uint8Array) {
    const mine = ++timeCheck;
    slowFrame = 0;
    const timing = await playInWorker(rom);
    if (mine === timeCheck && timing && timing.longest > 262) slowFrame = timing.longest;
  }

  /**
   * The game as a program for each cartridge it could be, smallest first.
   * The first is the one shown as "the code Cartwright wrote" until a build
   * picks another.
   */
  function waysToBuild(snapshot: Project): Candidate[] {
    return candidates(snapshot);
  }

  /** Builds the first cartridge the game fits. */
  async function buildGame(ways: Candidate[]): Promise<CompileResult> {
    return compileInWorker(ways[0].source, 'bas', { grow: true, larger: ways.slice(1).map((c) => c.source) });
  }

  async function tooBigForAnyCartridge(result: CompileResult & { ok: false }, ways: Candidate[]) {
    const snapshot = $state.snapshot(project) as Project;
    // The last cartridge tried, which is the biggest with the parts spread furthest.
    const tried = ways[result.choice ?? ways.length - 1] ?? ways[ways.length - 1];
    const over = result.tooBig?.over ?? 0;
    const bank = result.tooBig?.bank ?? 0;
    const size = sizeName(result.tooBig?.cartridge ?? 8192);
    const spread = Object.keys(tried.layout.banks).length > 0;
    let has: Part[] = [];
    try {
      has = partsOf(planProject(snapshot));
    } catch {
      // The plan was made once already to get this far.
    }
    // Only cutting what the full bank holds will help, so say what that is.
    const here = partsInBank(tried.layout, bank, has);
    const measured = await measureParts(snapshot, (source) => compileInWorker(source));
    const details = measured.filter((p) => here.includes(p.part)).map((p) => p.advice);
    if (spread && bank <= 1) {
      details.push('Bank 1 also holds the main loop: the moves, the second sprite and the wall check. A second sprite that stands still, or walls that are not solid, take less.');
    }
    if (details.length === 0) details.push('Remove a rule, or make the tune shorter.');
    status = {
      kind: 'error',
      message:
        `This game is too big, even for ${size === '8K' ? 'an' : 'a'} ${size} cartridge${over > 0 ? `, by ${over.toLocaleString()} bytes` : ''}.` +
        (spread && bank > 0 ? ` Bank ${bank} is the one that is full.` : ''),
      details,
      help: FIT_HELP,
    };
  }

  async function play(focus = true) {
    const mine = ++playRequest;
    const currentGen = generated;
    if (!currentGen.ok) {
      status = { kind: 'error', message: currentGen.message, details: [] };
      return;
    }
    let ways: Candidate[];
    try {
      ways = waysToBuild($state.snapshot(project) as Project);
    } catch (e) {
      status = { kind: 'error', message: String((e as Error).message ?? e), details: [] };
      return;
    }
    status = { kind: 'building' };
    const result = await buildGame(ways);
    if (mine !== playRequest) return;
    if (!result.ok) {
      if (result.tooBig) await tooBigForAnyCartridge(result, ways);
      else status = { kind: 'error', message: result.message, details: result.errors };
      return;
    }
    const chosen = ways[result.choice ?? 0] ?? ways[0];
    built = { base: currentGen.source, source: chosen.source };
    try {
      if (!tv) return;
      await tv.play(result.rom, { focus });
      if (mine !== playRequest) return;
      hasPlayed = true;
      const room = result.rom.length > 4096 ? 4096 : result.rom.length;
      const free = programSpace(result.space)?.free ?? result.romBytesFree;
      status = {
        kind: 'running',
        used: room - free,
        room,
        cartridge: result.rom.length,
        outgrew: result.outgrew?.over ?? 0,
        outgrewSize: result.outgrew?.cartridge ?? 4096,
        moved: describeLayout(chosen.layout),
      };
      void checkTime(result.rom);
    } catch (e) {
      if (mine !== playRequest) return;
      status = { kind: 'error', message: String((e as Error).message ?? e), details: [] };
    }
  }

  async function playTune(rom: Uint8Array, what: string, _fileName: string, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    try {
      await tv?.play(rom, { focus });
      status = { kind: 'tune', what };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play the tune. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function stopPlaying() {
    clearTimeout(rebuildTimer);
    playRequest++;
    await tv?.stop();
    hasPlayed = false;
    status = { kind: 'idle' };
  }

  async function playCode(rom: Uint8Array, name: string, result: CompileResult, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    try {
      // An assembly program can say what kind of cartridge it is; the emulator cannot always tell.
      await tv?.play(rom, { focus, cartridgeType: result.ok ? kindInfo(result.cartridge).emulator : undefined });
      status = { kind: 'code', name, cartridge: rom.length };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function playRom(rom: Uint8Array, name: string, cartridgeType?: string) {
    clearTimeout(rebuildTimer);
    playRequest++;
    try {
      await tv?.play(rom, { cartridgeType });
      status = { kind: 'rom', name };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function buildMine(): Promise<Uint8Array | null> {
    if (!generated.ok) return null;
    try {
      const result = await buildGame(waysToBuild($state.snapshot(project) as Project));
      return result.ok ? result.rom : null;
    } catch {
      return null;
    }
  }

  /** Builds the Sprites, Screen and Rules game as it is now, without playing it. */
  async function buildGameForDownload(): Promise<Built> {
    if (!generated.ok) return { ok: false, message: generated.message };
    const result = await buildGame(waysToBuild($state.snapshot(project) as Project));
    if (result.ok) return { ok: true, rom: result.rom, fileName: project.name };
    return {
      ok: false,
      message: result.tooBig
        ? 'This game is too big for any cartridge Cartwright can build, so there is nothing to save yet. Press Play to see what takes the room.'
        : `The game could not be built, so there is nothing to save yet. ${result.message}`,
    };
  }

  /**
   * Download ROM: builds what the open tab shows, as it is now, and saves it.
   * Playing first is not needed. The Code and Music tabs pass their own builder;
   * every other tab saves the game.
   */
  async function downloadRom(build: () => Promise<Built> = buildGameForDownload) {
    if (saving) return;
    fileNote = '';
    savedNote = '';
    saving = true;
    try {
      const made = await build();
      if (!made.ok) {
        fileNote = made.message;
        return;
      }
      const name = `${safeFileName(made.fileName, 'game')}.bin`;
      const saved = await saveFile(name, made.rom, { description: 'Atari 2600 cartridge', extensions: ['bin'] });
      if (saved) {
        savedNote = `Built ${name}, ${aSize(made.rom.length)} cartridge (${made.rom.length.toLocaleString('en')} bytes). Open it in Stella or copy it to a flash cartridge.`;
      }
    } catch (e) {
      fileNote = `The cartridge could not be saved. ${String((e as Error).message ?? e)}`;
    } finally {
      saving = false;
    }
  }

  /** Clears the note about the last download, when the person moves on. */
  function clearSavedNote() {
    savedNote = '';
  }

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

  async function openProjectFile(): Promise<boolean> {
    fileNote = '';
    const file = await chooseFile('.json');
    if (!file) return false;
    try {
      const raw: unknown = JSON.parse(await file.text());
      if (typeof raw !== 'object' || raw === null || !('playfield' in raw) || !('player' in raw)) {
        throw new Error('It is not a Cartwright project.');
      }
      if (!confirm(`Replace your game with "${file.name}"? Save the one you have first if you want to keep it.`)) return false;
      replaceProject(normalize(raw as Partial<Project>));
      return true;
    } catch (e) {
      fileNote = `That file could not be opened. ${String((e as Error).message ?? e)}`;
      return false;
    }
  }

  function startOver() {
    if (confirm('Replace your project with the starter example? This can be undone with Undo.')) {
      replaceProject(normalize(null));
    }
  }

  function resetBlank() {
    replaceProject(blankProject());
  }

  function setDetail(detail: Detail) {
    if (detail !== project.detail) replaceProject(changeDetail($state.snapshot(project) as Project, detail));
  }

  return {
    get project() {
      return project;
    },
    set project(value: Project) {
      project = value;
    },
    get status() {
      return status;
    },
    get saving() {
      return saving;
    },
    get savedNote() {
      return savedNote;
    },
    get autoUpdate() {
      return autoUpdate;
    },
    set autoUpdate(value: boolean) {
      autoUpdate = value;
    },
    get hasPlayed() {
      return hasPlayed;
    },
    get slowFrame() {
      return slowFrame;
    },
    get fileNote() {
      return fileNote;
    },
    get storageWarning() {
      return storageWarning;
    },
    get generated() {
      return generated;
    },
    /**
     * The program to show as "the code Cartwright wrote": the one that was
     * built, when the game has not changed since, and the plain one otherwise.
     */
    get shownSource() {
      if (!generated.ok) return '';
      return built && built.base === generated.source ? built.source : generated.source;
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    bindTv(handle: TvHandle | null) {
      tv = handle;
    },
    attachEffects,
    checkpoint,
    undo,
    redo,
    replaceProject,
    play,
    playTune,
    stopPlaying,
    playCode,
    playRom,
    buildMine,
    downloadRom,
    clearSavedNote,
    saveProjectFile,
    openProjectFile,
    startOver,
    resetBlank,
    setDetail,
  };
}

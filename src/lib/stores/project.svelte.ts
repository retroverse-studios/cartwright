// Reactive project state, debounced persistence, global undo/redo, and ROM build orchestration.
import { untrack } from 'svelte';
import { generate } from '../codegen';
import type { CompileResult } from '../compile-core';
import { compileInWorker, playInWorker } from '../compiler';
import { chooseFile, safeFileName, saveFile } from '../files';
import { FIT_HELP, measureParts, programSpace } from '../fit';
import { blankProject, changeDetail, type Detail, type Project } from '../project';
import { loadProject, normalize, saveProject } from '../storage';

export type PlayStatus =
  | { kind: 'idle' }
  | { kind: 'building' }
  | { kind: 'running'; used: number; room: number; cartridge: number; outgrew: number }
  | { kind: 'rom'; name: string }
  | { kind: 'code'; name: string }
  | { kind: 'tune'; what: string }
  | { kind: 'error'; message: string; details: string[]; help?: string };

export interface TvHandle {
  play(rom: Uint8Array, options?: { focus?: boolean }): Promise<void>;
  stop(): Promise<void>;
}

const MAX_HISTORY = 40;

export function createProjectStore() {
  const initialProject = loadProject();
  let project = $state<Project>(initialProject);
  let status = $state<PlayStatus>({ kind: 'idle' });
  let lastRom = $state<Uint8Array | null>(null);
  let lastRomName = '';
  let autoUpdate = $state(true);
  let hasPlayed = $state(false);
  let slowFrame = $state(0);
  let fileNote = $state('');
  let storageWarning = $state('');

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

  async function tooBigForAnyCartridge(over: number) {
    const snapshot = $state.snapshot(project) as Project;
    const parts = await measureParts(snapshot, (source) => compileInWorker(source));
    status = {
      kind: 'error',
      message: `This game is too big, even for an 8K cartridge${over > 0 ? `, by ${over.toLocaleString()} bytes` : ''}.`,
      details: parts.length ? parts.map((p) => p.advice) : ['Remove a rule, or make the tune shorter.'],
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
    const source = currentGen.source;
    status = { kind: 'building' };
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
      if (!tv) return;
      await tv.play(result.rom, { focus });
      if (mine !== playRequest) return;
      hasPlayed = true;
      const room = result.rom.length > 4096 ? 4096 : result.rom.length;
      const free = programSpace(result.space)?.free ?? result.romBytesFree;
      status = { kind: 'running', used: room - free, room, cartridge: result.rom.length, outgrew: result.outgrew?.over ?? 0 };
      void checkTime(result.rom);
    } catch (e) {
      if (mine !== playRequest) return;
      status = { kind: 'error', message: String((e as Error).message ?? e), details: [] };
    }
  }

  async function playTune(rom: Uint8Array, what: string, fileName: string, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    lastRom = rom;
    lastRomName = fileName;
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

  async function playCode(rom: Uint8Array, name: string, _result: CompileResult, focus = true) {
    clearTimeout(rebuildTimer);
    playRequest++;
    lastRom = rom;
    lastRomName = name.replace(/\.[^.]+$/, '');
    try {
      await tv?.play(rom, { focus });
      status = { kind: 'code', name };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function playRom(rom: Uint8Array, name: string) {
    clearTimeout(rebuildTimer);
    playRequest++;
    try {
      await tv?.play(rom);
      status = { kind: 'rom', name };
    } catch (e) {
      status = { kind: 'error', message: `The emulator could not play ${name}. ${String((e as Error).message ?? e)}`, details: [] };
    }
  }

  async function buildMine(): Promise<Uint8Array | null> {
    if (!generated.ok) return null;
    try {
      const result = await compileInWorker(generated.source, 'bas', { grow: true });
      return result.ok ? result.rom : null;
    } catch {
      return null;
    }
  }

  async function downloadRom() {
    if (!lastRom) return;
    fileNote = '';
    try {
      await saveFile(`${safeFileName(lastRomName, 'game')}.bin`, lastRom, { description: 'Atari 2600 cartridge', extensions: ['bin'] });
    } catch (e) {
      fileNote = `The cartridge could not be saved. ${String((e as Error).message ?? e)}`;
    }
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
    get lastRom() {
      return lastRom;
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
    saveProjectFile,
    openProjectFile,
    startOver,
    resetBlank,
    setDetail,
  };
}

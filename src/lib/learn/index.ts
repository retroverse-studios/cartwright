// Main-thread side of the Learn worker.
import type { Analysis } from './analyze';
import LearnWorker from './learn.worker.ts?worker';

export type { Analysis } from './analyze';

const TIMEOUT_MS = 60_000;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();

function stop(reason: string, expected?: Worker) {
  if (expected && worker !== expected) return;
  worker?.terminate();
  worker = null;
  const entries = [...pending.values()];
  pending.clear();
  for (const p of entries) p.reject(new Error(reason));
}

/** Terminates the Learn worker and cancels any in-flight analysis. */
export function terminateLearnWorker(): void {
  stop('Reading the file was cancelled.');
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new LearnWorker();
  w.onmessage = (e: MessageEvent<{ id: number; analysis?: Analysis; error?: string }>) => {
    if (worker !== w) return;
    const p = pending.get(e.data.id);
    pending.delete(e.data.id);
    if (!p) return;
    if (e.data.analysis) p.resolve(e.data.analysis);
    else p.reject(new Error(e.data.error ?? 'Something went wrong while reading the file.'));
  };
  w.onerror = (e) => {
    e.preventDefault();
    stop('Reading the file stopped unexpectedly.', w);
  };
  w.onmessageerror = () => {
    stop('Reading the file returned an unreadable result.', w);
  };
  worker = w;
  return w;
}

/**
 * Studies a cartridge file: its assembly, a plain-words summary, and what it draws.
 * `cartridgeType` is the emulator's name for the kind of cartridge, when the person has said what it is.
 */
export function analyzeInWorker(rom: Uint8Array, name: string, signal?: AbortSignal, cartridgeType = ''): Promise<Analysis> {
  if (signal?.aborted) return Promise.reject(new DOMException('Cancelled.', 'AbortError'));
  // Cancel any earlier in-flight analysis so queued jobs do not starve or time out.
  if (pending.size > 0) stop('Replaced by a newer cartridge.');
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const onAbort = () => {
      if (!pending.has(id)) return;
      pending.delete(id);
      clearTimeout(timer);
      stop('Cancelled.', w);
      reject(new DOMException('Cancelled.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => {
      if (pending.has(id)) stop('Reading the file took too long and was stopped.', w);
    }, TIMEOUT_MS);
    pending.set(id, {
      resolve: (a) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(a);
      },
      reject: (e) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(e);
      },
    });
    // Transfer a copy's buffer so the caller keeps its own ROM without a double copy.
    const copy = new Uint8Array(rom);
    w.postMessage({ id, rom: copy, name, cartridgeType }, [copy.buffer]);
  });
}

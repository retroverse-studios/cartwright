// Where the AI keys are kept, and nowhere else.
//
// In the desktop app they go in the computer's own keychain (Keychain on a
// Mac, Credential Manager on Windows, the secret service on Linux), which
// other programs and web pages cannot read without asking.
//
// In a browser there is no keychain a page can use. What a page saves can be
// read by any page on the same address (Cartwright has its own,
// cartwright.retroverse.studio), by browser extensions and by anyone at the
// computer, so by default a key is kept only in this tab and forgotten when
// it closes. "Remember on this
// computer" keeps it in the browser's storage, which the person chooses
// knowing that.
import { inDesktopApp } from '../files';

export type KeyName = 'anthropic' | 'openai';
export const KEY_NAMES: KeyName[] = ['anthropic', 'openai'];

/** Where the keys are kept, in words for the settings form. */
export type KeyPlace = 'keychain' | 'tab' | 'browser';

const REMEMBER = 'cartwright.ai.remember';
const slot = (name: KeyName) => `cartwright.ai.key.${name}`;

/** The keys, held in memory once read so the rest of the app can ask for them at once. */
const keys: Record<KeyName, string> = { anthropic: '', openai: '' };
let remember = false;
/** Per-key write queue so rapid keychain IPC calls never overtake each other. */
const writeQueue: Record<KeyName, Promise<void>> = { anthropic: Promise.resolve(), openai: Promise.resolve() };

export function getKey(name: KeyName): string {
  return keys[name];
}

export function remembering(): boolean {
  return remember;
}

export function keyPlace(): KeyPlace {
  if (inDesktopApp()) return 'keychain';
  return remember ? 'browser' : 'tab';
}

async function invoke<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

function storage(): { local: Storage | null; session: Storage | null } {
  try {
    return { local: localStorage, session: sessionStorage };
  } catch {
    return { local: null, session: null };
  }
}

function safeGet(store: Storage | null, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(store: Storage | null, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Storage full or unavailable; key remains in memory for this session.
  }
}

function safeRemove(store: Storage | null, key: string): void {
  try {
    store?.removeItem(key);
  } catch {
    // Ignore unavailable storage.
  }
}

/**
 * Reads the keys once, at start-up. Keys an older Cartwright saved inside the
 * settings are moved to their new place, so nothing has to be typed again.
 */
export async function loadKeys(older: Partial<Record<KeyName, string>> = {}): Promise<void> {
  const { local, session } = storage();
  if (inDesktopApp()) {
    for (const name of KEY_NAMES) {
      try {
        keys[name] = (await invoke<string | null>('secret_get', { name })) ?? '';
      } catch {
        keys[name] = '';
      }
      if (!keys[name] && older[name]) await setKey(name, older[name]!);
    }
    return;
  }
  const initialRemember = safeGet(local, REMEMBER) === '1';
  remember = initialRemember;
  const toMigrate: [KeyName, string][] = [];
  for (const name of KEY_NAMES) {
    keys[name] = safeGet(initialRemember ? local : session, slot(name)) ?? '';
    if (!keys[name] && older[name]) toMigrate.push([name, older[name]!]);
  }
  if (toMigrate.length > 0) {
    // An older version kept the key in the browser's storage already, so
    // carry on remembering it until the person says otherwise.
    remember = true;
    safeSet(local, REMEMBER, '1');
    for (const [name, value] of toMigrate) await setKey(name, value);
  }
}

/** Keeps a key, or forgets it when `value` is empty. Serialised per key. */
export function setKey(name: KeyName, value: string): Promise<void> {
  const trimmed = value.trim();
  keys[name] = trimmed;
  if (inDesktopApp()) {
    const next = writeQueue[name].catch(() => {}).then(async () => {
      // Only write the latest value in case a newer edit arrived while queued.
      const current = keys[name];
      await invoke(current ? 'secret_set' : 'secret_delete', current ? { name, value: current } : { name });
    });
    writeQueue[name] = next;
    return next;
  }
  const { local, session } = storage();
  if (trimmed) {
    safeSet(remember ? local : session, slot(name), trimmed);
    safeRemove(remember ? session : local, slot(name));
  } else {
    safeRemove(local, slot(name));
    safeRemove(session, slot(name));
  }
  return Promise.resolve();
}

/** Browser only: keep the keys after the tab closes, or move them back to this tab only. */
export function setRemember(on: boolean): void {
  if (inDesktopApp()) return;
  const { local, session } = storage();
  remember = on;
  if (on) safeSet(local, REMEMBER, '1');
  else safeRemove(local, REMEMBER);
  for (const name of KEY_NAMES) {
    const value = keys[name];
    safeRemove(local, slot(name));
    safeRemove(session, slot(name));
    if (value) safeSet(on ? local : session, slot(name), value);
  }
}

/** Removes every key from wherever it is kept. */
export async function forgetKeys(): Promise<void> {
  for (const name of KEY_NAMES) await setKey(name, '');
  const { local, session } = storage();
  remember = false;
  safeRemove(local, REMEMBER);
  for (const name of KEY_NAMES) {
    safeRemove(local, slot(name));
    safeRemove(session, slot(name));
  }
}

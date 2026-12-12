// Reactive AI settings store shared across Assistant, CodeTab, Learn, and ShareTab.
import { allows, canUse, isReady, loadSettings, modelName, onAiKeysLoaded, saveSettings, type AiLevel, type AiSettings } from '../ai';
import { forgetKeys, keyPlace, setRemember, type KeyPlace } from '../ai/secrets';

const settings = $state<AiSettings>(loadSettings());
let keyError = $state('');
let place = $state<KeyPlace>(keyPlace());
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

function persistNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  dirty = false;
  saveSettings($state.snapshot(settings), (e) => {
    keyError = `Could not save the API key in the keychain: ${(e as Error)?.message ?? e}`;
  });
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistNow();
  }, 300);
}

if (typeof window !== 'undefined') {
  onAiKeysLoaded(() => {
    const loaded = loadSettings();
    if (!settings.anthropicKey && loaded.anthropicKey) settings.anthropicKey = loaded.anthropicKey;
    if (!settings.openaiKey && loaded.openaiKey) settings.openaiKey = loaded.openaiKey;
    place = keyPlace();
  });
  window.addEventListener('pagehide', () => {
    if (dirty) persistNow();
  });
}

export const aiStore = {
  get settings() {
    return settings;
  },
  get keyError() {
    return keyError;
  },
  set keyError(value: string) {
    keyError = value;
  },
  get place() {
    return place;
  },
  get ready() {
    return isReady(settings);
  },
  canUse(need: Exclude<AiLevel, 'off'>) {
    return canUse(settings, need);
  },
  allows(need: Exclude<AiLevel, 'off'>) {
    return allows(settings, need);
  },
  modelName() {
    return modelName(settings);
  },
  snapshot(): AiSettings {
    return $state.snapshot(settings);
  },
  scheduleSave,
  persistNow,
  toggleRemember(on: boolean) {
    setRemember(on);
    place = keyPlace();
    persistNow();
  },
  async forget() {
    keyError = '';
    try {
      await forgetKeys();
      settings.anthropicKey = '';
      settings.openaiKey = '';
      place = keyPlace();
    } catch (e) {
      keyError = `Could not clear the keychain: ${(e as Error)?.message ?? e}`;
    }
  },
};

// The AI helper: turns a person's idea into a checked Cartwright project.
import { designToProject, projectToDesign, type DesignResult } from '../design';
import { generate } from '../codegen';
import type { Project } from '../project';
import { ANTHROPIC_URL, DEFAULT_ANTHROPIC_MODEL, isAnthropicItself } from './models';
import { OPENAI_PRESETS, askOpenAiCompatible, askOpenAiText, listModels } from './openai-compatible';
import { getKey, loadKeys, setKey } from './secrets';
import { AiError, type AskOptions } from './types';

export { AiError } from './types';

/** Which API format the service speaks: Anthropic's Messages, or OpenAI's chat completions. */
export type Provider = 'anthropic' | 'openai';

/**
 * How much the AI may do, from nothing to building whole games. Each level
 * allows everything the one before it does.
 * - off: nothing is ever sent.
 * - tutor: explains and gives hints; never changes the game or writes code for you.
 * - suggest: also proposes changes, which you look over and accept or turn down.
 * - build: also makes or changes a whole game straight away (with undo).
 */
export type AiLevel = 'off' | 'tutor' | 'suggest' | 'build';
export const AI_LEVELS: AiLevel[] = ['off', 'tutor', 'suggest', 'build'];

/** True when the level allows what `need` allows. */
export function allows(settings: Pick<AiSettings, 'level'>, need: AiLevel): boolean {
  return AI_LEVELS.indexOf(settings.level) >= AI_LEVELS.indexOf(need);
}

/** The keys are kept apart from the rest: see ./secrets. */
export interface AiSettings {
  level: AiLevel;
  provider: Provider;
  anthropicBaseUrl: string;
  anthropicKey: string;
  anthropicModel: string;
  openaiBaseUrl: string;
  openaiKey: string;
  openaiModel: string;
}

export function defaultSettings(): AiSettings {
  return {
    level: 'suggest',
    provider: 'anthropic',
    anthropicBaseUrl: ANTHROPIC_URL,
    anthropicKey: '',
    anthropicModel: DEFAULT_ANTHROPIC_MODEL,
    openaiBaseUrl: OPENAI_PRESETS[0].baseUrl,
    openaiKey: '',
    openaiModel: '',
  };
}

const SETTINGS_KEY = 'cartwright.ai';

/** The settings as saved: everything but the keys, which live in ./secrets. */
function readSaved(): Partial<AiSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AiSettings>;
      // Saved before there were levels: keep the helper working as it did.
      if (saved.level === undefined) saved.level = 'build';
      else if (!AI_LEVELS.includes(saved.level as AiLevel)) saved.level = 'suggest';
      return saved;
    }
  } catch {
    // No storage, or nothing saved: use the defaults.
  }
  return {};
}

function writeSaved(settings: AiSettings): void {
  const { anthropicKey: _a, openaiKey: _o, ...rest } = settings;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
  } catch {
    // Not fatal: the settings just won't be remembered.
  }
}

const keyListeners = new Set<() => void>();

/** Runs `listener` once startAi() finishes loading keys (e.g. from OS keychain). */
export function onAiKeysLoaded(listener: () => void): () => void {
  keyListeners.add(listener);
  return () => keyListeners.delete(listener);
}

/**
 * Run once at start-up: reads the keys from where they are kept,
 * and moves any an older version saved with the settings.
 */
export async function startAi(): Promise<void> {
  const saved = readSaved();
  await loadKeys({ anthropic: saved.anthropicKey, openai: saved.openaiKey });
  if (saved.anthropicKey !== undefined || saved.openaiKey !== undefined) writeSaved({ ...defaultSettings(), ...saved });
  for (const listener of keyListeners) listener();
}

export function loadSettings(): AiSettings {
  return { ...defaultSettings(), ...readSaved(), anthropicKey: getKey('anthropic'), openaiKey: getKey('openai') };
}

/** Saves non-key settings synchronously and persists changed keys asynchronously. */
export function saveSettings(settings: AiSettings, onKeyError?: (error: unknown) => void): void {
  writeSaved(settings);
  if (settings.anthropicKey.trim() !== getKey('anthropic')) {
    setKey('anthropic', settings.anthropicKey).catch((e) => onKeyError?.(e));
  }
  if (settings.openaiKey.trim() !== getKey('openai')) {
    setKey('openai', settings.openaiKey).catch((e) => onKeyError?.(e));
  }
}

/** True when a model is set up. Whether the level allows a use is `allows`. */
export function isReady(settings: AiSettings): boolean {
  return settings.provider === 'anthropic'
    ? settings.anthropicKey.trim() !== '' && (isAnthropicItself(settings.anthropicBaseUrl) || settings.anthropicModel.trim() !== '')
    : settings.openaiBaseUrl.trim() !== '' && settings.openaiModel.trim() !== '';
}

/** The model the settings will use, as a person would name it. */
export function modelName(settings: AiSettings): string {
  return settings.provider === 'anthropic'
    ? settings.anthropicModel.trim() || (isAnthropicItself(settings.anthropicBaseUrl) ? 'Claude' : 'a model in the Anthropic format')
    : settings.openaiModel.trim() || 'a model in the OpenAI chat format';
}

export interface Ask {
  idea: string;
  /** The current project, when the person wants it changed rather than replaced. */
  change?: Project;
}

/** True when the level allows `need` and a model is set up. */
export function canUse(settings: AiSettings, need: AiLevel): boolean {
  return allows(settings, need) && isReady(settings);
}

function anthropicConnection(settings: AiSettings) {
  const baseUrl = settings.anthropicBaseUrl.trim() || ANTHROPIC_URL;
  const model = settings.anthropicModel.trim() || (isAnthropicItself(baseUrl) ? DEFAULT_ANTHROPIC_MODEL : '');
  return { baseUrl, apiKey: settings.anthropicKey, model };
}

/** The models the chosen service offers. */
export async function findModels(settings: AiSettings, options: AskOptions = {}): Promise<string[]> {
  if (settings.provider === 'anthropic') {
    const { listAnthropicModels } = await import('./anthropic');
    return listAnthropicModels(anthropicConnection(settings), options);
  }
  return listModels(settings.openaiBaseUrl, settings.openaiKey, options);
}

/**
 * Sends the smallest possible request, to show the address, key and model
 * all work before the person relies on them. Works at any level but Off,
 * since the person asked for it.
 */
export async function testConnection(settings: AiSettings, options: AskOptions = {}): Promise<{ reply: string; seconds: number }> {
  if (settings.level === 'off') throw new AiError('The AI is turned off. Choose a level on the AI helper tab.');
  const started = Date.now();
  const system = 'This is a connection test. Reply with the single word: ready';
  let reply: string;
  if (settings.provider === 'anthropic') {
    const { askAnthropicText } = await import('./anthropic');
    reply = await askAnthropicText(anthropicConnection(settings), system, 'Test', options, 20);
  } else {
    reply = await askOpenAiText(settings.openaiBaseUrl, settings.openaiKey, settings.openaiModel, system, 'Test', options, 20);
  }
  return { reply: reply.trim().slice(0, 80), seconds: Math.round((Date.now() - started) / 100) / 10 };
}

/** Asks the chosen model for plain text. */
export async function askText(settings: AiSettings, system: string, user: string, options: AskOptions = {}): Promise<string> {
  if (settings.level === 'off') throw new AiError('The AI is turned off. Choose a level on the AI helper tab.');
  let text: string;
  if (settings.provider === 'anthropic') {
    const { askAnthropicText } = await import('./anthropic');
    text = await askAnthropicText(anthropicConnection(settings), system, user, options);
  } else {
    text = await askOpenAiText(settings.openaiBaseUrl, settings.openaiKey, settings.openaiModel, system, user, options);
  }
  if (!text.trim()) throw new AiError('The model sent back an empty answer. Try again.');
  return text.trim();
}

/** Asks the chosen model, then checks and repairs what comes back. */
export async function designGame(settings: AiSettings, ask: Ask, options: AskOptions = {}): Promise<DesignResult> {
  if (!allows(settings, 'suggest')) throw new AiError('The AI level chosen does not change games. Choose Suggest or Build on the AI helper tab.');
  const idea = ask.idea.trim().slice(0, 4000);
  if (!idea) throw new AiError('Describe the game you want first.');
  const request = { idea, current: ask.change ? projectToDesign(ask.change) : undefined };

  let raw: unknown;
  if (settings.provider === 'anthropic') {
    // Loaded only when used, so the Anthropic SDK is not part of the first page load.
    const { askAnthropic } = await import('./anthropic');
    raw = await askAnthropic(anthropicConnection(settings), request, options);
  } else {
    raw = await askOpenAiCompatible(settings.openaiBaseUrl, settings.openaiKey, settings.openaiModel, request, options);
  }

  const result = designToProject(raw);
  // The generator has the last word on whether the game fits on a 2600.
  try {
    generate(result.project);
  } catch (error) {
    throw new AiError(`The model designed a game that does not fit: ${(error as Error).message}`);
  }
  return result;
}

// Model names and address checks, kept apart from the Anthropic SDK so the
// settings screen can list them without loading the SDK.
import { AiError } from './types';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

/** Models suggested in the settings; any model ID can be typed in. */
export const ANTHROPIC_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];

export const ANTHROPIC_URL = 'https://api.anthropic.com';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** True when a parsed URL points at this computer (localhost / loopback). */
export function isLocalUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Validates and normalises a user-supplied API base URL.
 * Requires https:// for remote hosts so API keys are never sent in clear text;
 * http:// is allowed only for local loopback servers (Ollama, LM Studio).
 */
export function parseBaseUrl(raw: string, fallback?: string): string {
  const text = raw.trim() || fallback || '';
  if (!text) throw new AiError('Add the server address in the AI helper settings first.');
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AiError('The server address is not a valid web address. Check it in the settings.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiError('The server address must start with https:// (or http://localhost for a local model).');
  }
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new AiError('Use https:// for remote servers so your API key is not sent in plain text (http:// is allowed only for localhost).');
  }
  if (url.username || url.password) {
    throw new AiError('Remove any username or password from the server address. Use the API key field instead.');
  }
  if (url.search || url.hash) {
    throw new AiError('The server address should not include a "?" query or "#" fragment.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

/** True when the address is Anthropic's own, which allows a few extras other services may refuse. */
export function isAnthropicItself(baseUrl: string): boolean {
  const trimmed = baseUrl.trim();
  if (trimmed === '') return true;
  try {
    const url = new URL(trimmed);
    return (
      url.protocol === 'https:' &&
      url.hostname.toLowerCase() === 'api.anthropic.com' &&
      (url.port === '' || url.port === '443') &&
      (url.pathname === '' || url.pathname === '/') &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

/**
 * Cuts a long text to at most `limit` characters, preferring a line break when
 * one exists within the limit (avoiding `lastIndexOf === -1` returning almost the full string).
 */
export function truncateAtLine(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const nl = text.lastIndexOf('\n', limit);
  return nl > 0 ? text.slice(0, nl) : text.slice(0, limit);
}

/**
 * Extracts and parses the first balanced JSON object from a model's text reply.
 * Throws when no plain JSON object is found.
 */
export function extractJsonObject(text: string): Record<string, unknown> {
  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Keep scanning for a balanced object.
    }
    return null;
  };
  const direct = tryParse(text.trim());
  if (direct) return direct;

  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        const found = tryParse(text.slice(start, i + 1));
        if (found) return found;
        start = -1;
      }
    }
  }
  throw new Error('no JSON object');
}

/** Combines an optional caller AbortSignal with a request timeout. */
export function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; clear: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error('Request timed out'));
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    clear: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

/** A service, the address it gives for one API format, and a note on finding the rest. */
export interface ServicePreset {
  label: string;
  baseUrl: string;
  needsKey: boolean;
  /** Shown under the address when this preset is chosen. */
  note?: string;
}

/**
 * Well-known addresses for the Anthropic format. Checked against each
 * service's own documentation in December 2026; they do change.
 */
export const ANTHROPIC_PRESETS: ServicePreset[] = [
  { label: 'Anthropic (Claude)', baseUrl: ANTHROPIC_URL, needsKey: true, note: 'Get a key from the Anthropic Console. A Claude subscription cannot be used here.' },
  { label: 'Z.ai GLM Coding Plan', baseUrl: 'https://api.z.ai/api/anthropic', needsKey: true, note: 'For a Coding Plan key. Check the plan allows use outside coding tools.' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/anthropic', needsKey: true },
  { label: 'Moonshot (Kimi)', baseUrl: 'https://api.moonshot.ai/anthropic', needsKey: true },
];

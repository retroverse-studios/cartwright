// Talks to any service in the Anthropic Messages format through the official
// Anthropic SDK: Anthropic itself, or another service that offers the same
// format at its own address (z.ai, DeepSeek, Moonshot and others).
//
// Requests go straight from the browser to the service with the person's own
// API key, which is why the SDK's browser check is switched off.
import Anthropic from '@anthropic-ai/sdk';
import { DESIGN_SCHEMA } from '../design';
import { AiError, type AskOptions } from './types';
import { systemPrompt, userMessage, type DesignRequest } from './prompt';
import { ANTHROPIC_URL, isAnthropicItself, parseBaseUrl } from './models';

/** Where to send a request, with which key, to which model. */
export interface Connection {
  baseUrl: string;
  apiKey: string;
  model: string;
}

function client(c: Connection, options: AskOptions): Anthropic {
  const baseURL = parseBaseUrl(c.baseUrl, ANTHROPIC_URL);
  const official = isAnthropicItself(baseURL);
  return new Anthropic({
    apiKey: c.apiKey.trim(),
    // Other services often want the key as a bearer token instead, so they get both.
    ...(official ? {} : { defaultHeaders: { 'x-api-key': c.apiKey.trim(), authorization: `Bearer ${c.apiKey.trim()}` } }),
    baseURL,
    dangerouslyAllowBrowser: true,
    fetch: options.fetch,
  });
}

function serviceName(c: Connection): string {
  return isAnthropicItself(c.baseUrl) ? 'Anthropic' : 'The service';
}

/** Turns the SDK's errors into words for the person. */
function explainError(error: unknown, c: Connection): never {
  const who = serviceName(c);
  if (error instanceof Anthropic.APIUserAbortError) throw new AiError('Cancelled.');
  if (error instanceof Anthropic.AuthenticationError) throw new AiError(`${who} did not accept the API key. Check it in the settings.`);
  if (error instanceof Anthropic.PermissionDeniedError) throw new AiError(`This API key is not allowed to use ${c.model}.`);
  if (error instanceof Anthropic.NotFoundError) {
    throw new AiError(
      isAnthropicItself(c.baseUrl)
        ? `Anthropic has no model called "${c.model}". Check the model name in the settings.`
        : `The service has no model called "${c.model}", or the address is wrong. Press "Find models" to check both.`,
    );
  }
  if (error instanceof Anthropic.RateLimitError) throw new AiError(`${who} is rate-limiting this key. Wait a minute and try again.`);
  if (error instanceof Anthropic.APIConnectionError) {
    throw new AiError(
      isAnthropicItself(c.baseUrl)
        ? 'Could not reach Anthropic. Check your internet connection.'
        : `Could not reach ${c.baseUrl.trim()}. Check the address. Some services refuse requests from a web page; if so, use the desktop app.`,
    );
  }
  if (error instanceof Anthropic.APIError) throw new AiError(`${who} returned an error (${error.status ?? 'unknown'}): ${error.message}`);
  throw error;
}

// If one of these models declines a request, Anthropic can re-run it on
// another model server-side instead of returning the refusal.
const SERVER_SIDE_FALLBACK = ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1'];

/** One question, one answer. With a schema, the answer is JSON that matches it. */
async function ask(c: Connection, system: string, user: string, schema: Record<string, unknown> | null, options: AskOptions, maxTokens = 16000): Promise<string> {
  if (!c.apiKey.trim()) throw new AiError('Add your API key in the AI helper settings first.');
  if (!c.model.trim()) throw new AiError('Choose a model in the AI helper settings first.');
  const official = isAnthropicItself(c.baseUrl);
  const fallback = official && SERVER_SIDE_FALLBACK.includes(c.model);

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client(c, options).beta.messages.create(
      {
        model: c.model.trim(),
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
        // Effort and strict JSON output are Anthropic's own; other services may refuse them.
        ...(official
          ? { output_config: { effort: 'medium' as const, ...(schema ? { format: { type: 'json_schema' as const, schema } } : {}) } }
          : {}),
        ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal: options.signal },
    );
  } catch (error) {
    explainError(error, c);
  }

  if (response.stop_reason === 'refusal') throw new AiError('The model declined this request.');
  if (response.stop_reason === 'max_tokens' && maxTokens > 100) throw new AiError('The answer was cut off before it finished.');
  const text = response.content.find((block) => block.type === 'text');
  if (!text || text.type !== 'text' || !text.text.trim()) throw new AiError('The model sent back an empty answer. Try again.');
  return text.text;
}

/** Models sometimes wrap JSON in a code fence or add a sentence around it. */
function parseJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
}

/** A game design, as JSON matching the design schema. */
export async function askAnthropic(c: Connection, request: DesignRequest, options: AskOptions = {}): Promise<unknown> {
  const text = await ask(c, systemPrompt(), userMessage(request), DESIGN_SCHEMA as unknown as Record<string, unknown>, options);
  try {
    return parseJson(text);
  } catch {
    throw new AiError('The model sent back something that was not a game description. Try again.');
  }
}

/** A plain-text answer. */
export function askAnthropicText(c: Connection, system: string, user: string, options: AskOptions = {}, maxTokens?: number): Promise<string> {
  return ask(c, system, user, null, options, maxTokens);
}

/** The model names the service offers, newest first as it lists them. */
export async function listAnthropicModels(c: Omit<Connection, 'model'>, options: AskOptions = {}): Promise<string[]> {
  if (!c.apiKey.trim()) throw new AiError('Add your API key first.');
  const conn = { ...c, model: '' };
  try {
    const names: string[] = [];
    for await (const m of client(conn, options).models.list({ limit: 100 }, { signal: options.signal })) {
      names.push(m.id);
      if (names.length >= 200) break;
    }
    return names;
  } catch (error) {
    if (error instanceof Anthropic.NotFoundError) {
      throw new AiError('This service does not list its models. Type the model name from its documentation.');
    }
    explainError(error, conn);
  }
}

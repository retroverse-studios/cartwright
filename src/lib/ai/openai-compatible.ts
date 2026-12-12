// Asks any server that speaks the OpenAI chat-completions format for a game
// design: OpenAI itself, a local Ollama or LM Studio, OpenRouter, and others.
// There is no one SDK for all of these, so this is a plain HTTP request.
import { DESIGN_SCHEMA } from '../design';
import { AiError, type AskOptions } from './types';
import { systemPrompt, userMessage, type DesignRequest } from './prompt';
import { extractJsonObject, isLocalUrl, parseBaseUrl, withTimeout, type ServicePreset } from './models';

/** Well-known addresses for the OpenAI chat format. Checked in December 2026; they do change. */
export const OPENAI_PRESETS: ServicePreset[] = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', needsKey: true },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, note: 'One key for models from many companies.' },
  { label: 'Ollama (on this computer)', baseUrl: 'http://localhost:11434/v1', needsKey: false, note: 'Free and private, but small models make rough games. From the website, Ollama must be started with OLLAMA_ORIGINS set to allow it.' },
  { label: 'LM Studio (on this computer)', baseUrl: 'http://localhost:1234/v1', needsKey: false, note: 'Start the server in LM Studio first.' },
  { label: 'Z.ai GLM Coding Plan', baseUrl: 'https://api.z.ai/api/coding/paas/v4', needsKey: true, note: 'For a Coding Plan key. A pay-as-you-go key uses https://api.z.ai/api/paas/v4 instead.' },
  { label: 'Moonshot (Kimi)', baseUrl: 'https://api.moonshot.ai/v1', needsKey: true },
];

function headers(apiKey: string): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey.trim()) h.authorization = `Bearer ${apiKey.trim()}`;
  return h;
}

function unreachable(baseUrl: string): AiError {
  const shown = baseUrl.trim().replace(/\/+$/, '');
  return new AiError(
    isLocalUrl(baseUrl)
      ? `Could not reach ${shown}. Check the program is running. If Cartwright is open from a website rather than this computer, the program must also be told to accept requests from it (for Ollama, the OLLAMA_ORIGINS setting).`
      : `Could not reach ${shown}. Check the address and your internet connection.`,
  );
}

const LIST_TIMEOUT_MS = 20_000;
const CHAT_TIMEOUT_MS = 120_000;

/** Reads at most `maxChars` of an error response body without buffering huge HTML pages. */
async function readShortText(response: Response, maxChars = 200): Promise<string> {
  try {
    const reader = response.body?.getReader();
    if (!reader) return (await response.text()).slice(0, maxChars);
    const decoder = new TextDecoder();
    let out = '';
    while (out.length < maxChars) {
      const { done, value } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
    void reader.cancel().catch(() => {});
    return out.slice(0, maxChars);
  } catch {
    return '';
  }
}

/** The model names a server offers, for the settings drop-down. */
export async function listModels(baseUrl: string, apiKey: string, options: AskOptions = {}): Promise<string[]> {
  const cleanUrl = parseBaseUrl(baseUrl);
  const doFetch = options.fetch ?? fetch;
  const timeout = withTimeout(options.signal, LIST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await doFetch(`${cleanUrl}/models`, { headers: headers(apiKey), signal: timeout.signal });
  } catch (error) {
    timeout.clear();
    if (timeout.timedOut()) throw new AiError('The server took too long to answer. Check it is running and try again.');
    if ((error as Error)?.name === 'AbortError' || options.signal?.aborted) throw new AiError('Cancelled.');
    throw unreachable(cleanUrl);
  }
  try {
    if (response.status === 401 || response.status === 403) throw new AiError('The server did not accept the API key.');
    if (!response.ok) throw new AiError(`The server answered with an error (${response.status}).`);
    let body: { data?: { id?: unknown }[] };
    try {
      body = (await response.json()) as { data?: { id?: unknown }[] };
    } catch (error) {
      if (timeout.timedOut()) throw new AiError('The server took too long to answer.');
      if ((error as Error)?.name === 'AbortError' || options.signal?.aborted) throw new AiError('Cancelled.');
      throw new AiError('The server did not send back a model list. Check the address in the settings.');
    }
    return (body.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string').sort();
  } finally {
    timeout.clear();
  }
}

/** One question, one answer, trying each response format in turn until the server accepts one. */
async function chat(
  baseUrl: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  formats: unknown[],
  options: AskOptions,
  maxTokens?: number,
): Promise<{ content: string; cutOff: boolean }> {
  const cleanUrl = parseBaseUrl(baseUrl);
  if (!model.trim()) throw new AiError('Choose a model in the AI helper settings first.');
  const doFetch = options.fetch ?? fetch;
  const timeout = withTimeout(options.signal, CHAT_TIMEOUT_MS);

  const send = (responseFormat: unknown) =>
    doFetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(apiKey),
      signal: timeout.signal,
      body: JSON.stringify({
        model: model.trim(),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(responseFormat ? { response_format: responseFormat } : {}),
        ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
      }),
    });
  const unsupported = (status: number) => status === 400 || status === 422 || status === 501;

  try {
    let response: Response | undefined;
    try {
      for (const format of formats) {
        response = await send(format);
        if (!unsupported(response.status)) break;
      }
    } catch (error) {
      if (timeout.timedOut()) throw new AiError('The server took too long to answer. Try again or use a faster model.');
      if ((error as Error)?.name === 'AbortError' || options.signal?.aborted) throw new AiError('Cancelled.');
      throw unreachable(cleanUrl);
    }
    if (!response) throw unreachable(cleanUrl);

    if (response.status === 401 || response.status === 403) {
      throw new AiError('The server did not accept the API key. Check it in the settings.');
    }
    if (response.status === 404) {
      throw new AiError(`The server has no model called "${model}", or the address is wrong.`);
    }
    if (response.status === 429) throw new AiError('The server is rate-limiting this key. Wait a minute and try again.');
    if (!response.ok) {
      const detail = await readShortText(response, 200);
      throw new AiError(`The server answered with an error (${response.status}). ${detail}`.trim());
    }

    let body: { choices?: { message?: { content?: unknown; refusal?: unknown }; finish_reason?: string }[] };
    try {
      body = (await response.json()) as typeof body;
    } catch (error) {
      if (timeout.timedOut()) throw new AiError('The server took too long to answer.');
      if ((error as Error)?.name === 'AbortError' || options.signal?.aborted) throw new AiError('Cancelled.');
      throw new AiError('The server sent back something that was not JSON. Check the address in the settings.');
    }
    const choice = body.choices?.[0];
    if (typeof choice?.message?.refusal === 'string' && choice.message.refusal) {
      throw new AiError('The model declined this request.');
    }
    const content = choice?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new AiError('The model sent back an empty answer. Try again.');
    return { content, cutOff: choice?.finish_reason === 'length' };
  } finally {
    timeout.clear();
  }
}

/** A game design, as JSON. */
export async function askOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  request: DesignRequest,
  options: AskOptions = {},
): Promise<unknown> {
  // Servers differ in what they support, so ask in the strictest way first:
  // output that must match the schema, then "any JSON object", then plain
  // text (the prompt itself asks for JSON). Whatever comes back is checked
  // by designToProject either way.
  const formats = [
    { type: 'json_schema', json_schema: { name: 'game_design', strict: true, schema: DESIGN_SCHEMA } },
    { type: 'json_object' },
    null,
  ];
  const answer = await chat(baseUrl, apiKey, model, systemPrompt(), userMessage(request), formats, options);
  try {
    return extractJsonObject(answer.content);
  } catch {
    throw new AiError(
      answer.cutOff
        ? 'The answer was cut off before it finished. Try a simpler idea, or a model that allows longer answers.'
        : 'The model sent back something that was not a game description. Try again, or try a more capable model.',
    );
  }
}

/** A plain-text answer. */
export async function askOpenAiText(
  baseUrl: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  options: AskOptions = {},
  maxTokens?: number,
): Promise<string> {
  return (await chat(baseUrl, apiKey, model, system, user, [null], options, maxTokens)).content;
}

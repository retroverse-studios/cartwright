// Asks any server that speaks the OpenAI chat-completions format for a game
// design: OpenAI itself, a local Ollama or LM Studio, OpenRouter, and others.
// There is no one SDK for all of these, so this is a plain HTTP request.
import { DESIGN_SCHEMA } from '../design';
import { AiError, type AskOptions } from './types';
import { systemPrompt, userMessage, type DesignRequest } from './prompt';
import { isLocalUrl, parseBaseUrl, type ServicePreset } from './models';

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

/** The model names a server offers, for the settings drop-down. */
export async function listModels(baseUrl: string, apiKey: string, options: AskOptions = {}): Promise<string[]> {
  const cleanUrl = parseBaseUrl(baseUrl);
  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(`${cleanUrl}/models`, { headers: headers(apiKey), signal: options.signal });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new AiError('Cancelled.');
    throw unreachable(cleanUrl);
  }
  if (response.status === 401 || response.status === 403) throw new AiError('The server did not accept the API key.');
  if (!response.ok) throw new AiError(`The server answered with an error (${response.status}).`);
  let body: { data?: { id?: unknown }[] };
  try {
    body = (await response.json()) as { data?: { id?: unknown }[] };
  } catch {
    throw new AiError('The server did not send back a model list. Check the address in the settings.');
  }
  return (body.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string').sort();
}

/** Models sometimes wrap JSON in a code fence or add a sentence around it. */
function parseJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('no JSON object');
  return JSON.parse(text.slice(start, end + 1));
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
): Promise<{ content: string; cutOff: boolean }> {
  const cleanUrl = parseBaseUrl(baseUrl);
  if (!model.trim()) throw new AiError('Choose a model in the AI helper settings first.');
  const doFetch = options.fetch ?? fetch;

  const send = (responseFormat: unknown) =>
    doFetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(apiKey),
      signal: options.signal,
      body: JSON.stringify({
        model: model.trim(),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(responseFormat ? { response_format: responseFormat } : {}),
      }),
    });
  const unsupported = (status: number) => status === 400 || status === 422 || status === 501;

  let response: Response | undefined;
  try {
    for (const format of formats) {
      response = await send(format);
      if (!unsupported(response.status)) break;
    }
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new AiError('Cancelled.');
    throw unreachable(baseUrl);
  }
  if (!response) throw unreachable(baseUrl);

  if (response.status === 401 || response.status === 403) {
    throw new AiError('The server did not accept the API key. Check it in the settings.');
  }
  if (response.status === 404) {
    throw new AiError(`The server has no model called "${model}", or the address is wrong.`);
  }
  if (response.status === 429) throw new AiError('The server is rate-limiting this key. Wait a minute and try again.');
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new AiError(`The server answered with an error (${response.status}). ${detail.slice(0, 200)}`.trim());
  }

  const body = (await response.json()) as {
    choices?: { message?: { content?: unknown; refusal?: unknown }; finish_reason?: string }[];
  };
  const choice = body.choices?.[0];
  if (typeof choice?.message?.refusal === 'string' && choice.message.refusal) {
    throw new AiError('The model declined this request.');
  }
  const content = choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new AiError('The model sent back an empty answer. Try again.');
  return { content, cutOff: choice?.finish_reason === 'length' };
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
    return parseJson(answer.content);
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
): Promise<string> {
  return (await chat(baseUrl, apiKey, model, system, user, [null], options)).content;
}

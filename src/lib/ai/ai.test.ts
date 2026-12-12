// The AI helper, tested without a network: a stand-in fetch plays the server.
import { describe, expect, it } from 'vitest';
import { generate, spriteHeight, spriteHitsWall } from '../codegen';
import { compile } from '../compile-core';
import { designToProject, projectToDesign, type GameDesign } from '../design';
import { defaultProject } from '../project';
import { AiError, defaultSettings, designGame, type AiSettings } from './index';
import { explainProgram, explainSource } from './explain';
import { listModels } from './openai-compatible';
import { systemPrompt } from './prompt';

const starter = (): GameDesign => projectToDesign(defaultProject());

/** A coin-collecting game, as a model might return it. */
function coinGame(): GameDesign {
  const d = starter();
  d.name = 'Coin Dash';
  d.explanation = 'Grab the coin before the timer takes your points.';
  d.second = { ...d.second, name: 'Coin', movement: 'still', picture: ['..XXXX..', '.XXXXXX.', '.XXXXXX.', '..XXXX..'] };
  d.lives = 0;
  d.rules = [
    { when: 'touch', everySeconds: 1, scoreReaches: 100, edge: 'top', then: [
      { do: 'score', points: 10, sound: 'beep' },
      { do: 'sound', points: 10, sound: 'coin' },
      { do: 'enemy-random', points: 10, sound: 'beep' },
    ] },
  ];
  return d;
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records calls and answers from a queue. */
function fakeServer(answers: { status?: number; json: unknown }[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => (headers[key] = value));
    calls.push({
      url: String(input instanceof Request ? input.url : input),
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : {},
    });
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    return new Response(JSON.stringify(answer.json), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { calls, fetch: fetchImpl };
}

const anthropicMessage = (text: string, stop = 'end_turn') => ({
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: stop === 'refusal' ? [] : [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }],
  stop_reason: stop,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 10 },
});

const chatCompletion = (content: string) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] });

const anthropic = (): AiSettings => ({ ...defaultSettings(), provider: 'anthropic', anthropicKey: 'sk-ant-test' });
const local = (): AiSettings => ({ ...defaultSettings(), provider: 'openai', openaiBaseUrl: 'http://localhost:11434/v1', openaiModel: 'some-model' });

describe('game designs', () => {
  it('a project survives the trip to a design and back unchanged', () => {
    const p = defaultProject();
    const back = designToProject(projectToDesign(p));
    expect(back.notes).toEqual([]);
    expect(generate(back.project).source).toBe(generate(p).source);
  });

  it('turns nonsense into a game that still builds', () => {
    for (const junk of [null, 'hello', 42, [], {}, { rules: 'many', player: 7, playfield: [1, 2, 3], lives: 99 }]) {
      const { project } = designToProject(junk);
      const result = compile(generate(project).source);
      expect(result.ok, JSON.stringify(junk)).toBe(true);
      expect(project.lives).toBeLessThanOrEqual(4);
    }
  });

  it('moves sprites that start inside walls, and says so', () => {
    const d = starter();
    d.player.startColumn = 0;
    d.player.startRow = 0;
    const { project, notes } = designToProject(d);
    const height = spriteHeight(project.player.sprite.rows);
    expect(spriteHitsWall(project.playfield, project.player.startX, project.player.startY, height)).toBe(false);
    expect(notes.join(' ')).toContain('inside a wall');
    // The nearest free place to the top-left corner is just inside the border.
    expect(project.player.startX).toBeLessThan(30);
    expect(project.player.startY).toBeLessThan(24);
  });

  it('separates sprites that start on top of each other', () => {
    const d = starter();
    d.second.startColumn = d.player.startColumn;
    d.second.startRow = d.player.startRow;
    const { project, notes } = designToProject(d);
    expect(notes.join(' ')).toContain('on top of each other');
    expect(Math.abs(project.enemy.startX - project.player.startX) + Math.abs(project.enemy.startY - project.player.startY)).toBeGreaterThan(30);
  });

  it('drops rules Cartwright does not have and keeps the rest', () => {
    const d = coinGame() as unknown as { rules: unknown[] };
    d.rules.push({ when: 'shoot', everySeconds: 1, then: [] });
    (d.rules[0] as { then: unknown[] }).then.push({ do: 'explode', points: 1, sound: 'beep' });
    const { project, notes } = designToProject(d);
    expect(project.rules).toHaveLength(1);
    expect(project.rules[0].then.map((a) => a.type)).toEqual(['score', 'sound', 'enemy-random']);
    expect(notes.join(' ')).toContain('left out');
  });

  it('keeps sprites visible against the background', () => {
    const d = starter();
    d.player.color = { ...d.backgroundColor };
    const { project, notes } = designToProject(d);
    expect(project.player.sprite.color).not.toBe(project.backgroundColor);
    expect(notes.join(' ')).toContain('same colour');
  });

  it('snaps points to a step Cartwright offers and limits numbers', () => {
    const d = coinGame();
    d.rules[0].then[0].points = 12;
    d.player.speed = 99;
    d.lives = -3;
    const { project } = designToProject(d);
    expect(project.rules[0].then[0].points).toBe(10);
    expect(project.player.speed).toBe(4);
    expect(project.lives).toBe(0);
  });
});

describe('the prompt', () => {
  it('includes the schema and a full example, and stays a sensible size', () => {
    const prompt = systemPrompt();
    expect(prompt).toContain('"enemy-random"');
    expect(prompt).toContain('XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX');
    expect(prompt.length).toBeLessThan(12_000);
  });
});

describe('asking Anthropic', () => {
  it('sends the request the API expects and returns a checked project', async () => {
    const server = fakeServer([{ json: anthropicMessage(JSON.stringify(coinGame())) }]);
    const result = await designGame(anthropic(), { idea: 'collect coins' }, { fetch: server.fetch });

    expect(result.project.name).toBe('Coin Dash');
    expect(result.project.enemy.name).toBe('Coin');
    expect(result.explanation).toContain('Grab the coin');
    expect(compile(generate(result.project).source).ok).toBe(true);

    expect(server.calls).toHaveLength(1);
    const call = server.calls[0];
    expect(call.url).toContain('https://api.anthropic.com/v1/messages');
    // SDK 1.x sends the API key as a bearer token.
    expect(call.headers.authorization).toBe('Bearer sk-ant-test');
    expect(call.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(call.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(call.body.model).toBe('claude-opus-5-5');
    expect(call.body.fallbacks).toBe('default');
    expect(call.body.thinking).toBeUndefined();
    expect(call.body.temperature).toBeUndefined();
    const output = call.body.output_config as { effort: string; format: { type: string } };
    expect(output.effort).toBe('medium');
    expect(output.format.type).toBe('json_schema');
    const messages = call.body.messages as { role: string; content: string }[];
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toContain('collect coins');
  });

  it('does not ask for a fallback on models that have none', async () => {
    const server = fakeServer([{ json: anthropicMessage(JSON.stringify(coinGame())) }]);
    await designGame({ ...anthropic(), anthropicModel: 'claude-haiku-5-5' }, { idea: 'x' }, { fetch: server.fetch });
    expect(server.calls[0].body.fallbacks).toBeUndefined();
    expect(server.calls[0].headers['anthropic-beta'] ?? '').not.toContain('fallback');
  });

  it('sends the current game when asked to change it', async () => {
    const server = fakeServer([{ json: anthropicMessage(JSON.stringify(coinGame())) }]);
    await designGame(anthropic(), { idea: 'make the ghost faster', change: defaultProject() }, { fetch: server.fetch });
    const content = (server.calls[0].body.messages as { content: string }[])[0].content;
    expect(content).toContain('"name":"Ghost"');
    expect(content).toContain('make the ghost faster');
  });

  it('explains a refusal, a bad key and a broken answer in plain words', async () => {
    const refused = fakeServer([{ json: anthropicMessage('', 'refusal') }]);
    await expect(designGame(anthropic(), { idea: 'x' }, { fetch: refused.fetch })).rejects.toThrow(/declined/);

    const badKey = fakeServer([{ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }]);
    await expect(designGame(anthropic(), { idea: 'x' }, { fetch: badKey.fetch })).rejects.toThrow(/did not accept the API key/);

    const garbled = fakeServer([{ json: anthropicMessage('Sure! Here is your game') }]);
    await expect(designGame(anthropic(), { idea: 'x' }, { fetch: garbled.fetch })).rejects.toThrow(AiError);
  });

  it('asks for a key before sending anything', async () => {
    const server = fakeServer([{ json: {} }]);
    await expect(designGame({ ...anthropic(), anthropicKey: ' ' }, { idea: 'x' }, { fetch: server.fetch })).rejects.toThrow(/API key/);
    expect(server.calls).toHaveLength(0);
  });
});

describe('asking an OpenAI-compatible server', () => {
  it('asks for schema-checked output and returns a checked project', async () => {
    const server = fakeServer([{ json: chatCompletion(JSON.stringify(coinGame())) }]);
    const result = await designGame(local(), { idea: 'collect coins' }, { fetch: server.fetch });
    expect(result.project.name).toBe('Coin Dash');

    const call = server.calls[0];
    expect(call.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(call.headers.authorization).toBeUndefined();
    expect(call.body.model).toBe('some-model');
    expect((call.body.response_format as { type: string }).type).toBe('json_schema');
    const messages = call.body.messages as { role: string }[];
    expect(messages.map((m) => m.role)).toEqual(['system', 'user']);
  });

  it('steps down to plainer modes for servers without schema support', async () => {
    // Seen with a real Ollama model: 501 "structured output is unavailable".
    const server = fakeServer([
      { status: 501, json: { error: { message: 'structured output is unavailable' } } },
      { status: 400, json: { error: { message: 'response_format is not supported' } } },
      { json: chatCompletion('Here you go:\n```json\n' + JSON.stringify(coinGame()) + '\n```') },
    ]);
    const result = await designGame(local(), { idea: 'collect coins' }, { fetch: server.fetch });
    expect(result.project.name).toBe('Coin Dash');
    expect(server.calls).toHaveLength(3);
    expect((server.calls[1].body.response_format as { type: string }).type).toBe('json_object');
    expect(server.calls[2].body.response_format).toBeUndefined();
  });

  it('sends the key as a bearer token when there is one', async () => {
    const server = fakeServer([{ json: chatCompletion(JSON.stringify(coinGame())) }]);
    await designGame({ ...local(), openaiBaseUrl: 'https://api.openai.com/v1/', openaiKey: 'sk-test' }, { idea: 'x' }, { fetch: server.fetch });
    expect(server.calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect(server.calls[0].headers.authorization).toBe('Bearer sk-test');
  });

  it('explains an unreachable local program', async () => {
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(designGame(local(), { idea: 'x' }, { fetch: down })).rejects.toThrow(/Check the program is running/);
  });

  it('lists the models a server offers', async () => {
    const server = fakeServer([{ json: { data: [{ id: 'zeta' }, { id: 'alpha' }, { nope: 1 }] } }]);
    expect(await listModels('http://localhost:11434/v1', '', { fetch: server.fetch })).toEqual(['alpha', 'zeta']);
    expect(server.calls[0].url).toBe('http://localhost:11434/v1/models');
  });
});

describe('explaining a program', () => {
  const program = { facts: ['It draws with both player sprites.'], listing: 'F000  Start:     SEI\nF001             CLD' };

  it('asks Claude for plain text, with the facts and the listing', async () => {
    const server = fakeServer([{ json: anthropicMessage('It sets up the console.') }]);
    const answer = await explainProgram(anthropic(), program, { fetch: server.fetch });
    expect(answer).toEqual({ text: 'It sets up the console.', shortened: false });
    const body = server.calls[0].body;
    expect((body.output_config as { format?: unknown }).format).toBeUndefined();
    expect(String(body.system)).toContain('beginner');
    const content = (body.messages as { content: string }[])[0].content;
    expect(content).toContain('both player sprites');
    expect(content).toContain('F000  Start:     SEI');
  });

  it('asks an OpenAI-compatible server with no response format', async () => {
    const server = fakeServer([{ json: chatCompletion('  It waits for the TV.  ') }]);
    const answer = await explainProgram(local(), program, { fetch: server.fetch });
    expect(answer.text).toBe('It waits for the TV.');
    expect(server.calls[0].body.response_format).toBeUndefined();
  });

  it('sends only the first part of a very long listing to a local model, and says so', async () => {
    const long = Array.from({ length: 3000 }, (_, i) => `F${i.toString(16).padStart(3, '0')}             NOP`).join('\n');
    const server = fakeServer([{ json: chatCompletion('Lots of waiting.') }]);
    const answer = await explainProgram(local(), { facts: [], listing: long }, { fetch: server.fetch });
    expect(answer.shortened).toBe(true);
    const sent = (server.calls[0].body.messages as { content: string }[])[1].content;
    expect(sent.length).toBeLessThan(25_000);
    expect(sent).toContain('only the first part');
    // Cut at a line end, not in the middle of an instruction.
    expect(sent.endsWith('NOP')).toBe(true);
  });
});

describe('explaining code someone is writing', () => {
  const source = ' rem test\nmain\nCOLUBK = 3\n drawscreen\n goto main';

  it('sends the program with line numbers and what the compiler said', async () => {
    const server = fakeServer([{ json: anthropicMessage('Line 3 needs a space in front.') }]);
    const answer = await explainSource(
      anthropic(),
      { language: 'bas', source, problems: ['Line 3: batari Basic does not understand "=" here.'] },
      { fetch: server.fetch },
    );
    expect(answer.text).toBe('Line 3 needs a space in front.');
    const content = (server.calls[0].body.messages as { content: string }[])[0].content;
    expect(content).toContain('batari Basic');
    expect(content).toContain('It does not build');
    expect(content).toContain('   3  COLUBK = 3');
    expect(String(server.calls[0].body.system)).toContain('do not rewrite their whole program');
  });

  it('asks for an explanation when the program builds', async () => {
    const server = fakeServer([{ json: chatCompletion('It shows one colour.') }]);
    await explainSource(local(), { language: 'asm', source: '\tlda #1', problems: [] }, { fetch: server.fetch });
    const sent = (server.calls[0].body.messages as { content: string }[])[1].content;
    expect(sent).toContain('assembly language');
    expect(sent).toContain('It builds and runs');
  });

  it('passes on a timing problem', async () => {
    const server = fakeServer([{ json: chatCompletion('Too many lines.') }]);
    await explainSource(local(), { language: 'asm', source: '\tlda #1', problems: [], timingNote: 'Lines per frame: 270.' }, { fetch: server.fetch });
    expect((server.calls[0].body.messages as { content: string }[])[1].content).toContain('Lines per frame: 270.');
  });
});

describe('AI levels', () => {
  it('ranks each level above the one before', async () => {
    const { allows } = await import('./index');
    expect(allows({ level: 'off' }, 'tutor')).toBe(false);
    expect(allows({ level: 'tutor' }, 'tutor')).toBe(true);
    expect(allows({ level: 'tutor' }, 'suggest')).toBe(false);
    expect(allows({ level: 'build' }, 'suggest')).toBe(true);
  });

  it('refuses to design a game below Suggest, without asking the network', async () => {
    let called = false;
    const fetch = (async () => {
      called = true;
      return new Response('{}');
    }) as typeof globalThis.fetch;
    await expect(designGame({ ...local(), level: 'tutor' }, { idea: 'a maze' }, { fetch })).rejects.toThrow(/does not change games/);
    expect(called).toBe(false);
  });

  it('the tutor sends the game and the question, and gives back the answer', async () => {
    const { askTutor } = await import('./tutor');
    const { defaultProject } = await import('../project');
    let body = '';
    const fetch = (async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: '1. Open the Rules tab.' } }] }));
    }) as unknown as typeof globalThis.fetch;
    const answer = await askTutor({ ...local(), level: 'tutor' }, defaultProject(), 'How do I add a coin?', { fetch });
    expect(answer).toBe('1. Open the Rules tab.');
    expect(body).toContain('How do I add a coin?');
    expect(body).toContain('Ghost chases you.');
    expect(body).toContain('You cannot change their game');
  });

  it('turned off, nothing is sent', async () => {
    const { askTutor } = await import('./tutor');
    const { defaultProject } = await import('../project');
    await expect(askTutor({ ...local(), level: 'off' }, defaultProject(), 'hi')).rejects.toThrow(/turned off/);
  });
});

describe('another service in the Anthropic format', () => {
  const zai = (): AiSettings => ({ ...anthropic(), anthropicBaseUrl: 'https://api.z.ai/api/anthropic/', anthropicModel: 'glm-5' });

  it('goes to its address, sends the key both ways, and leaves out the Anthropic-only extras', async () => {
    const server = fakeServer([{ json: anthropicMessage('Here it is: ' + JSON.stringify(coinGame())) }]);
    const result = await designGame(zai(), { idea: 'collect coins' }, { fetch: server.fetch });
    expect(result.project.name).toBe('Coin Dash');
    const call = server.calls[0];
    expect(call.url).toBe('https://api.z.ai/api/anthropic/v1/messages');
    expect(call.headers['x-api-key']).toBe('sk-ant-test');
    expect(call.headers.authorization).toBe('Bearer sk-ant-test');
    expect(call.body.output_config).toBeUndefined();
    expect(call.body.fallbacks).toBeUndefined();
    expect(call.body.model).toBe('glm-5');
  });

  it('needs a model name, since there is no default for other services', async () => {
    const { isReady } = await import('./index');
    expect(isReady({ ...zai(), anthropicModel: '' })).toBe(false);
    expect(isReady({ ...anthropic(), anthropicModel: '' })).toBe(true);
  });
});

describe('testing the connection and finding models', () => {
  it('sends a tiny request and reports the reply', async () => {
    const { testConnection } = await import('./index');
    const server = fakeServer([{ json: anthropicMessage('ready') }]);
    const result = await testConnection(anthropic(), { fetch: server.fetch });
    expect(result.reply).toBe('ready');
    expect(server.calls[0].body.max_tokens).toBe(20);
  });

  it('reports a bad key from a test in plain words', async () => {
    const { testConnection } = await import('./index');
    const server = fakeServer([{ status: 401, json: { error: { message: 'bad key' } } }]);
    await expect(testConnection(local(), { fetch: server.fetch })).rejects.toThrow(/did not accept the API key/);
  });

  it('lists models in the Anthropic format', async () => {
    const { findModels } = await import('./index');
    const server = fakeServer([{ json: { data: [{ id: 'claude-opus-5-5', type: 'model' }, { id: 'claude-haiku-5-5', type: 'model' }], has_more: false, first_id: 'a', last_id: 'b' } }]);
    expect(await findModels(anthropic(), { fetch: server.fetch })).toEqual(['claude-opus-5-5', 'claude-haiku-5-5']);
    expect(server.calls[0].url).toContain('https://api.anthropic.com/v1/models');
  });

  it('says so when a service does not list its models', async () => {
    const { findModels } = await import('./index');
    const server = fakeServer([{ status: 404, json: { error: { message: 'not found' } } }]);
    await expect(findModels({ ...anthropic(), anthropicBaseUrl: 'https://example.com/anthropic' }, { fetch: server.fetch })).rejects.toThrow(/does not list its models/);
  });

  it('rejects insecure or malformed base URLs while allowing localhost HTTP', async () => {
    const { parseBaseUrl, isLocalUrl, isAnthropicItself } = await import('./models');
    expect(() => parseBaseUrl('http://api.openai.com/v1')).toThrow(/https:\/\//);
    expect(() => parseBaseUrl('file:///etc/passwd')).toThrow(/https:\/\//);
    expect(() => parseBaseUrl('https://user:pass@api.openai.com/v1')).toThrow(/username/);
    expect(() => parseBaseUrl('https://api.openai.com/v1?x=1')).toThrow(/query/);
    expect(() => parseBaseUrl('')).toThrow(/server address/);
    expect(parseBaseUrl('http://localhost:11434/v1/')).toBe('http://localhost:11434/v1');
    expect(parseBaseUrl('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1');
    expect(isLocalUrl('http://localhost')).toBe(true);
    expect(isLocalUrl('https://evil.example/?x=//localhost/')).toBe(false);
    expect(isAnthropicItself('HTTPS://API.ANTHROPIC.COM:443/')).toBe(true);
  });

  it('refuses connection tests when AI level is off and handles non-JSON/truncated replies cleanly', async () => {
    const { testConnection } = await import('./index');
    await expect(testConnection({ ...anthropic(), level: 'off' })).rejects.toThrow(/turned off/);
    const { extractJsonObject, truncateAtLine } = await import('./models');
    expect(truncateAtLine('a'.repeat(500), 100)).toHaveLength(100);
    expect(extractJsonObject('Here is {a note} and the design: {"name":"Hi"} trailing')).toEqual({ name: 'Hi' });
    expect(() => extractJsonObject('42')).toThrow();
    const { parseBlurb } = await import('./blurb');
    expect(parseBlurb('TAGLINE: Fun\nDESCRIPTION:\nLine one. Description: still kept.')).toEqual({
      tagline: 'Fun',
      description: 'Line one. Description: still kept.',
    });
  });

  it('regrids fine-detail projects cleanly in projectToDesign and accepts lowercase x pixels', async () => {
    const { changeDetail } = await import('../project');
    const fine = changeDetail(defaultProject(), 'fine');
    const design = projectToDesign(fine);
    expect(design.playfield).toHaveLength(11);
    design.player.picture = ['..xxxx..', '.xxxxxx.'];
    const { project } = designToProject(design);
    expect(project.player.sprite.rows[0].slice(2, 6)).toEqual([true, true, true, true]);
  });
});

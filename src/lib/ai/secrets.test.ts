// Where the browser keeps the AI keys: this tab only, unless the person asks.
import { beforeEach, describe, expect, it, vi } from 'vitest';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

let local: MemoryStorage;
let session: MemoryStorage;

/** A fresh copy of the modules, as after a page load. */
async function fresh() {
  vi.resetModules();
  const ai = await import('./index');
  const secrets = await import('./secrets');
  return { ai, secrets };
}
const everything = () => JSON.stringify([...local.data, ...session.data]);

beforeEach(() => {
  local = new MemoryStorage();
  session = new MemoryStorage();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', session);
});

describe('AI keys in a browser', () => {
  it('are kept in this tab only, never with the saved settings', async () => {
    const { ai, secrets } = await fresh();
    await ai.startAi();
    const s = ai.loadSettings();
    ai.saveSettings({ ...s, anthropicKey: 'sk-ant-secret', anthropicModel: 'claude-x' });
    expect(secrets.keyPlace()).toBe('tab');
    expect(JSON.stringify([...local.data])).not.toContain('sk-ant-secret');
    expect(JSON.stringify([...session.data])).toContain('sk-ant-secret');
    expect(ai.loadSettings()).toMatchObject({ anthropicKey: 'sk-ant-secret', anthropicModel: 'claude-x' });
  });

  it('are gone in a new tab unless remembered', async () => {
    let { ai } = await fresh();
    await ai.startAi();
    ai.saveSettings({ ...ai.loadSettings(), anthropicKey: 'sk-ant-secret' });
    session = new MemoryStorage();
    vi.stubGlobal('sessionStorage', session);
    ({ ai } = await fresh());
    await ai.startAi();
    expect(ai.loadSettings().anthropicKey).toBe('');
  });

  it('move to the browser\'s storage when remembered, and back when not', async () => {
    const { ai, secrets } = await fresh();
    await ai.startAi();
    ai.saveSettings({ ...ai.loadSettings(), openaiKey: 'sk-open' });
    secrets.setRemember(true);
    expect(secrets.keyPlace()).toBe('browser');
    expect(JSON.stringify([...local.data])).toContain('sk-open');
    expect(JSON.stringify([...session.data])).not.toContain('sk-open');
    secrets.setRemember(false);
    expect(JSON.stringify([...local.data])).not.toContain('sk-open');
    expect(JSON.stringify([...session.data])).toContain('sk-open');
  });

  it('can all be forgotten and resets remember', async () => {
    const { ai, secrets } = await fresh();
    await ai.startAi();
    ai.saveSettings({ ...ai.loadSettings(), anthropicKey: 'a-key', openaiKey: 'b-key' });
    secrets.setRemember(true);
    await secrets.forgetKeys();
    expect(everything()).not.toMatch(/a-key|b-key/);
    expect(ai.loadSettings()).toMatchObject({ anthropicKey: '', openaiKey: '' });
    expect(secrets.remembering()).toBe(false);
    expect(secrets.keyPlace()).toBe('tab');
  });

  it('saved by an older version inside the settings are moved out, still remembered', async () => {
    local.setItem('cartwright.ai', JSON.stringify({ provider: 'anthropic', anthropicKey: 'old-key', anthropicModel: 'm' }));
    const { ai, secrets } = await fresh();
    await ai.startAi();
    expect(ai.loadSettings()).toMatchObject({ anthropicKey: 'old-key', anthropicModel: 'm' });
    expect(local.getItem('cartwright.ai')).not.toContain('old-key');
    expect(secrets.keyPlace()).toBe('browser');
  });

  it('falls back to suggest when saved level is invalid, and keeps session keys during legacy migration', async () => {
    local.setItem('cartwright.ai', JSON.stringify({ level: 'god-mode', anthropicKey: 'old-a' }));
    session.setItem('cartwright.ai.key.openai', 'tab-openai');
    const { ai } = await fresh();
    await ai.startAi();
    expect(ai.loadSettings()).toMatchObject({ level: 'suggest', anthropicKey: 'old-a', openaiKey: 'tab-openai' });
  });
});

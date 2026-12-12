// Compiler worker lifecycle: timeouts, crashes and unreadable messages fail cleanly without killing replacement workers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static instances: FakeWorker[] = [];
  terminated = false;
  posted: unknown[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  constructor() {
    FakeWorker.instances.push(this);
  }
  postMessage(msg: unknown) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
}

vi.mock('./compiler.worker.ts?worker', () => ({
  default: FakeWorker,
}));

describe('compiler worker wrapper', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWorker.instances = [];
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fails all queued requests on timeout and does not kill a replacement worker later', async () => {
    const { compileInWorker, playInWorker } = await import('./compiler');
    const first = compileInWorker('main\n goto main');
    const second = playInWorker(new Uint8Array(4096));
    const w1 = FakeWorker.instances[0];
    expect(w1).toBeDefined();

    // Advance 10s then enqueue a third request? Better: advance 20s so first times out.
    vi.advanceTimersByTime(20_000);
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1.ok).toBe(false);
    expect(r2).toBeNull();
    expect(w1.terminated).toBe(true);

    // Start a fresh build on the replacement worker and ensure it completes cleanly.
    const third = compileInWorker('main\n goto main');
    const w2 = FakeWorker.instances[1];
    expect(w2).toBeDefined();
    expect(w2.terminated).toBe(false);
    const req = w2.posted[0] as { id: number };
    w2.onmessage?.({
      data: {
        id: req.id,
        result: { ok: true, rom: new Uint8Array(4096), romBytesUsed: 100, romBytesFree: 3996, space: [], listing: '', symbols: '', assembly: '' },
      },
    } as MessageEvent);
    const r3 = await third;
    expect(r3.ok).toBe(true);
    expect(w2.terminated).toBe(false);
  });

  it('ignores late errors from a terminated worker', async () => {
    const { compileInWorker } = await import('./compiler');
    const first = compileInWorker('a');
    const w1 = FakeWorker.instances[0];
    w1.onerror?.({ preventDefault() {} } as ErrorEvent);
    expect((await first).ok).toBe(false);

    const second = compileInWorker('b');
    const w2 = FakeWorker.instances[1];
    // Late error from dead w1 must not terminate w2.
    w1.onerror?.({ preventDefault() {} } as ErrorEvent);
    expect(w2.terminated).toBe(false);
    const req = w2.posted[0] as { id: number };
    w2.onmessage?.({
      data: {
        id: req.id,
        result: { ok: true, rom: new Uint8Array(4096), romBytesUsed: 10, romBytesFree: 4086, space: [], listing: '', symbols: '', assembly: '' },
      },
    } as MessageEvent);
    expect((await second).ok).toBe(true);
  });

  it('handles onmessageerror by restarting cleanly', async () => {
    const { compileInWorker } = await import('./compiler');
    const first = compileInWorker('a');
    const w1 = FakeWorker.instances[0];
    w1.onmessageerror?.({} as MessageEvent);
    const res = await first;
    expect(res.ok).toBe(false);
    expect(w1.terminated).toBe(true);
  });
});

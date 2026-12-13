// Runs landing-page frame capture and GIF encoding off the main thread.
import type { Frame } from './headless';
import { captureGame, gifBytes } from './hero';

type Request =
  | { id: number; action: 'capture'; rom: Uint8Array; titled: boolean }
  | { id: number; action: 'gif'; frames: Frame[]; delayMs?: number };

self.onmessage = async (event: MessageEvent<Request>) => {
  const post = (message: unknown, transfer?: Transferable[]) =>
    (self as unknown as Worker).postMessage(message, transfer ?? []);
  const req = event.data;
  try {
    if (req.action === 'capture') {
      const capture = await captureGame(req.rom, req.titled);
      const transfer: Transferable[] = [
        ...new Set([
          ...capture.moments.map((f) => f.pixels.buffer),
          ...capture.clip.map((f) => f.pixels.buffer),
        ]),
      ];
      post({ id: req.id, ok: true, capture }, transfer);
    } else {
      const bytes = gifBytes(req.frames, req.delayMs);
      post({ id: req.id, ok: true, bytes }, [bytes.buffer]);
    }
  } catch (e) {
    const message = String((e as Error)?.message ?? e);
    post({ id: req.id, ok: false, error: message });
  }
};

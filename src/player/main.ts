// The player inside a shared game page (a play page or a landing page). The
// page carries the cartridge as base64 in a JSON script tag and this script,
// with the emulator's worker built in as text, so the one HTML file works
// from an email attachment, a USB stick or any web host.
import { EmulatorCore } from '../lib/emulator-core';
import workerSource from 'virtual:emulator-worker';

interface Game {
  name: string;
  /** The cartridge, base64. */
  rom: string;
}

const game = JSON.parse(document.getElementById('cartwright-game')!.textContent!) as Game;
const rom = Uint8Array.from(atob(game.rom), (c) => c.charCodeAt(0));
const tv = document.getElementById('tv') as HTMLElement;
const canvas = tv.querySelector('canvas') as HTMLCanvasElement;
let workerUrl: string | null = null;

// Hydrate any cartridge download links from the embedded ROM so the bytes are stored only once.
const downloadHref = `data:application/octet-stream;base64,${game.rom}`;
document.querySelectorAll<HTMLAnchorElement>('[data-download-rom]').forEach((link) => {
  link.href = downloadHref;
});

let emulator: EmulatorCore | null = null;
let starting = false;
const difficulty: ('A' | 'B')[] = ['B', 'B'];

async function start() {
  if (starting) return;
  starting = true;
  // Sound may only start after a click, so the game waits for one.
  workerUrl ??= URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  emulator ??= new EmulatorCore(canvas, tv, workerUrl);
  try {
    await emulator.play(rom);
  } catch (e) {
    tv.dataset.error = `The game could not start: ${(e as Error).message ?? e}`;
    return;
  } finally {
    starting = false;
  }
  emulator.setDifficulty(0, difficulty[0]);
  emulator.setDifficulty(1, difficulty[1]);
  tv.classList.add('running');
  emulator.resize();
  tv.focus();
}

document.querySelectorAll<HTMLElement>('[data-start]').forEach((b) => b.addEventListener('click', () => void start()));

// Reset and Select spring back, so they are held only while pressed.
let held: 'reset' | 'select' | null = null;
const press = (which: 'reset' | 'select') => {
  if (held === which) return;
  held = which;
  emulator?.press(which, true);
};
const release = (which: 'reset' | 'select', focusTv = true) => {
  if (held !== which) return;
  held = null;
  emulator?.press(which, false);
  if (focusTv) tv.focus();
};
document.querySelectorAll<HTMLElement>('[data-hold]').forEach((button) => {
  const which = button.dataset.hold as 'reset' | 'select';
  button.addEventListener('pointerdown', () => press(which));
  button.addEventListener('pointerup', () => release(which, true));
  button.addEventListener('pointercancel', () => release(which, false));
  button.addEventListener('pointerleave', () => release(which, false));
  button.addEventListener('blur', () => release(which, false));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) press(which);
    }
  });
  button.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      release(which, true);
    }
  });
});
window.addEventListener('blur', () => {
  if (held) release(held, false);
});

document.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((button) => {
  const player = Number(button.dataset.difficulty) as 0 | 1;
  const show = () => (button.querySelector('b')!.textContent = difficulty[player]);
  show();
  button.addEventListener('click', () => {
    difficulty[player] = difficulty[player] === 'A' ? 'B' : 'A';
    emulator?.setDifficulty(player, difficulty[player]);
    show();
    tv.focus();
  });
});

tv.addEventListener('focus', () => tv.classList.add('focused'));
tv.addEventListener('blur', () => tv.classList.remove('focused'));
window.addEventListener('resize', () => emulator?.resize());

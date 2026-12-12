// Saving a file to the person's computer and opening one from it.
//
// In a browser, saving is a download and opening is the browser's file
// chooser. In the desktop app (Tauri), a download has nowhere to go, so
// saving uses the system's Save window instead. Opening works the same in
// both.

export interface FileKind {
  /** Shown in the Save window, such as "Atari 2600 cartridge". */
  description: string;
  /** Without dots, such as ["bin", "a26"]. */
  extensions: string[];
}

/** True inside the desktop app. */
export function inDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Saves a file. Returns false if the person cancelled.
 * In a browser the file goes to the downloads folder under `name`.
 */
export async function saveFile(name: string, data: Uint8Array | string, kind: FileKind): Promise<boolean> {
  if (inDesktopApp()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile, writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name, filters: [{ name: kind.description, extensions: kind.extensions }] });
    if (!path) return false;
    if (typeof data === 'string') await writeTextFile(path, data);
    else await writeFile(path, data);
    return true;
  }
  const blob = new Blob([data as BlobPart], { type: typeof data === 'string' ? 'text/plain;charset=utf-8' : 'application/octet-stream' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}

/** Asks for a file and returns it, or null if the person cancelled. */
export function chooseFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    let done = false;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    const finish = (file: File | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(file);
    };
    const onFocus = () => {
      // Fallback for older WebKit/WebViews that do not dispatch `cancel`.
      setTimeout(() => finish(input.files?.[0] ?? null), 300);
    };
    input.onchange = () => finish(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => finish(null));
    window.addEventListener('focus', onFocus, { once: true });
    document.body.append(input);
    input.click();
  });
}

const RESERVED_WIN_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

/** A name that is safe as a file name on every system. */
export function safeFileName(name: string, fallback: string): string {
  const clean = name
    .trim()
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 120)
    .replace(/[.-]+$/, '');
  if (!clean) return fallback;
  return RESERVED_WIN_NAME.test(clean) ? `${clean}-file` : clean;
}

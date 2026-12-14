// The programs a person has written in the Code tab, kept in this browser
// between visits. Storage can be unavailable, so every access is wrapped.
import { EXAMPLES } from './examples';
import { languageOf, type Language } from './language';

const KEY = 'cartwright.code.v1';

/** Another file of an assembly program, which the main file brings in with "include". */
export interface ProgramFile {
  name: string;
  source: string;
}

export interface Program {
  id: string;
  /** A file name, such as "steer.bas". The ending says which language it is. */
  name: string;
  source: string;
  /** The other files of an assembly program. batari Basic programs have none. */
  files?: ProgramFile[];
}

/** The most files a program can have besides its main one, and the most each can hold. */
export const MAX_FILES = 24;
export const MAX_FILE_BYTES = 500_000;

export interface Shelf {
  programs: Program[];
  /** The id of the program that is open. */
  current: string;
}

export const languageOfProgram = (program: Program): Language => languageOf(program.name);

let counter = 0;
const newId = () => `p${Date.now().toString(36)}${(counter++).toString(36)}`;

/** A file name nothing else on the shelf has: "game.bas", "game 2.bas"... */
export function freeName(shelf: Shelf, wanted: string): string {
  const clean = wanted.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+|\.+$/g, '') || 'program.bas';
  const dot = clean.lastIndexOf('.');
  const hasEnding = dot > 0 && dot < clean.length - 1;
  const stem = hasEnding ? clean.slice(0, dot) : clean;
  const ending = hasEnding ? clean.slice(dot) : '.bas';
  const taken = new Set(shelf.programs.map((p) => p.name.toLowerCase()));
  let name = stem + ending;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} ${n}${ending}`;
  return name;
}

/**
 * A name the assembler can open. It may sit in a folder or two, written with
 * "/" ("rooms/hello.inc"), which is how an include line then names it. It is
 * never the name the main file is built under.
 */
export function cleanFileName(wanted: string): string {
  const parts = wanted
    .trim()
    .split(/[\\/]+/)
    .map((part) =>
      part
        .replace(/[^A-Za-z0-9._ -]+/g, '-')
        .replace(/^[^A-Za-z0-9]+/, '')
        .slice(0, 40),
    )
    .filter(Boolean)
    .slice(-3);
  const name = parts.join('/');
  return !name || name.toLowerCase() === 'main.asm' ? 'file.inc' : name;
}

/**
 * Adds a file to a program, under a name nothing else in it has, and returns
 * it. Null when the program already has as many files as it can.
 */
export function addFile(program: Program, wanted: string, source: string): ProgramFile | null {
  // Read the list back from the program after making it. In the app the program
  // is watched for changes, and only the list it hands back is watched too.
  if (!program.files) program.files = [];
  const files = program.files;
  if (files.length >= MAX_FILES) return null;
  const clean = cleanFileName(wanted);
  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ending = dot > 0 ? clean.slice(dot) : '';
  const taken = new Set(files.map((f) => f.name.toLowerCase()));
  let name = clean;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem}-${n}${ending}`;
  files.push({ name, source });
  return files[files.length - 1];
}

/** A program's other files as the build wants them: by name. */
export function filesOf(program: Program): Record<string, string> {
  return Object.fromEntries((program.files ?? []).map((f) => [f.name, f.source]));
}

/** Puts a new program on the shelf and opens it. */
export function addProgram(shelf: Shelf, name: string, source: string, files?: ProgramFile[]): Program {
  const program: Program = { id: newId(), name: freeName(shelf, name), source };
  for (const file of files ?? []) addFile(program, file.name, file.source);
  shelf.programs.push(program);
  shelf.current = program.id;
  return program;
}

/** A first visit starts with the first example, ready to change. */
export function starterShelf(): Shelf {
  const shelf: Shelf = { programs: [], current: '' };
  addProgram(shelf, EXAMPLES[0].file, EXAMPLES[0].source);
  return shelf;
}

export function loadShelf(): Shelf {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Shelf> | null;
    const programs = (Array.isArray(raw?.programs) ? raw.programs : [])
      .filter((p): p is Program => typeof p?.id === 'string' && typeof p?.name === 'string' && typeof p?.source === 'string')
      .map((p) => {
        const program: Program = { id: p.id, name: p.name, source: p.source };
        const files = (Array.isArray(p.files) ? p.files : []).filter(
          (f): f is ProgramFile => typeof f?.name === 'string' && typeof f?.source === 'string' && f.source.length <= MAX_FILE_BYTES,
        );
        for (const file of files.slice(0, MAX_FILES)) addFile(program, file.name, file.source);
        return program;
      });
    if (programs.length === 0) return starterShelf();
    const current = programs.some((p) => p.id === raw?.current) ? (raw!.current as string) : programs[0].id;
    return { programs, current };
  } catch {
    return starterShelf();
  }
}

export function saveShelf(shelf: Shelf): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(shelf));
  } catch {
    // Not fatal: the programs stay in memory until the page closes.
  }
}

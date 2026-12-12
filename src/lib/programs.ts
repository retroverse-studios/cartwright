// The programs a person has written in the Code tab, kept in this browser
// between visits. Storage can be unavailable, so every access is wrapped.
import { EXAMPLES } from './examples';
import { languageOf, type Language } from './language';

const KEY = 'cartwright.code.v1';

export interface Program {
  id: string;
  /** A file name, such as "steer.bas". The ending says which language it is. */
  name: string;
  source: string;
}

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

/** Puts a new program on the shelf and opens it. */
export function addProgram(shelf: Shelf, name: string, source: string): Program {
  const program: Program = { id: newId(), name: freeName(shelf, name), source };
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
      .map((p) => ({ id: p.id, name: p.name, source: p.source }));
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

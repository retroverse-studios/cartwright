// Turns source code into a cartridge: batari Basic through its compiler and
// the DASM assembler, or assembly language through DASM alone.
//
// The compiled compilers come from the batari-basic package (Haroldo O.
// Pinheiro, GPL-3.0), which carries 8bitworkshop's builds of batari Basic and
// DASM (Steven Hugg). The steps below are adapted from that package's
// src/compiler.js. They are redone here for two reasons: so that a program
// with a mistake in it reports the mistake instead of shutting the compiler
// down, and so that assembly language can be built as well.
//
// Runs in a web worker in the browser and directly in Node for the tests.

// @ts-expect-error - the package ships without type definitions.
import bb2600basic from 'batari-basic/src/third-party/bb2600basic';
// @ts-expect-error - as above.
import bbpreprocess from 'batari-basic/src/third-party/bbpreprocess';
// @ts-expect-error - as above.
import DASM from 'batari-basic/src/third-party/dasm';
// @ts-expect-error - as above.
import INCLUDES from 'batari-basic/src/fsContents';

import { cartridgeOf, kilobytes, kindInfo, kindOf, sizeName, type CartridgeKind } from './cartridge';
import type { Language } from './language';

export { languageOf, type Language } from './language';

/** One thing wrong with a program. Line 0 means "somewhere in the program". */
export interface Problem {
  line: number;
  message: string;
}

/**
 * Room left in one 4K bank of the cartridge. Bank 0 means the cartridge is
 * not split into banks. A negative number is how far over the bank is.
 */
export interface BankSpace {
  bank: number;
  free: number;
}

/** A program that needs more room than its cartridge has. */
export interface TooBig {
  /** Bytes over. 0 when the assembler did not say. */
  over: number;
  /** The bank that is full, or 0 when the cartridge has no banks. */
  bank: number;
  /** The cartridge's size in bytes. */
  cartridge: number;
  /** What the assembler reported before it stopped. */
  space: BankSpace[];
}

export interface BuildSuccess {
  ok: true;
  rom: Uint8Array;
  /** Cartridge space in bytes. Only batari Basic reports how much is free. */
  romBytesUsed: number;
  romBytesFree: number;
  /** The same, bank by bank. Empty for assembly language. */
  space: BankSpace[];
  /** The assembler's listing: every line with the bytes it became. */
  listing: string;
  /** Names and their addresses, one per line. */
  symbols: string;
  /** For batari Basic, the assembly language it was turned into. */
  assembly: string;
  /**
   * The kind of cartridge an assembly program says it is, for the emulator.
   * 'auto' means the emulator works it out, which is right for batari Basic.
   */
  cartridge: CartridgeKind;
}

/** Other files of an assembly program, by name, for its "include" lines. */
export type ExtraFiles = Record<string, string>;

export interface BuildFailure {
  ok: false;
  message: string;
  problems: Problem[];
  /** The same problems as text, for places that only show lines. */
  errors: string[];
  /** Set when the only thing wrong is that the program does not fit. */
  tooBig?: TooBig;
}

export type BuildResult = BuildSuccess | BuildFailure;

// ---------------------------------------------------------------- plumbing

interface FileSystem {
  init(input: () => number | null): void;
  mkdir(path: string): void;
  writeFile(path: string, data: string, options: { encoding: 'utf8' }): void;
  readFile(path: string, options: { encoding: 'utf8' }): string;
  readFile(path: string): Uint8Array;
}
interface Tool {
  FS: FileSystem;
  callMain?: (args: string[]) => void;
  run?: (args: string[]) => void;
}
type ToolFactory = (options: Record<string, unknown>) => Tool;

/** Thrown in place of the tool's own "exit", which would stop the whole worker. */
class Stopped extends Error {
  constructor(readonly status: number) {
    super(`The tool stopped with status ${status}.`);
  }
}

/** Starts one of the compiled tools with its output going to `out` and `err`. */
function start(factory: ToolFactory, out: (line: string) => void, err: (line: string) => void, extra: Record<string, unknown> = {}): Tool {
  return factory({
    noInitialRun: true,
    print: out,
    printErr: err,
    // Newer builds call quit; DASM's older build calls onExit first.
    quit: (status: number) => {
      throw new Stopped(status);
    },
    onExit: (status: number) => {
      throw new Stopped(status);
    },
    ...extra,
  });
}

/** Runs the tool. Returns its exit status; 0 when it finished normally. */
function run(tool: Tool, args: string[]): number {
  // In Node, DASM's build ends the whole process when it gives up. Stand in
  // for process.exit while it runs so that the tests survive a bad program.
  const maybe = (globalThis as { process?: { exit?: (status?: number) => never } }).process;
  const node = maybe && typeof maybe.exit === 'function' ? maybe : null;
  const realExit = node?.exit;
  if (node) {
    node.exit = (status?: number) => {
      throw new Stopped(Number(status ?? 0));
    };
  }
  try {
    (tool.callMain ?? tool.run)!.call(tool, args);
    return 0;
  } catch (e) {
    if (e instanceof Stopped) return e.status;
    // Emscripten's own "ExitStatus" object, when it gets past the hooks above.
    const status = (e as { status?: unknown } | null)?.status;
    if (typeof status === 'number') return status;
    throw e;
  } finally {
    if (node && realExit) node.exit = realExit;
  }
}

const utf8 = new TextEncoder();

function typeIn(fs: FileSystem, text: string) {
  const bytes = utf8.encode(text);
  let i = 0;
  fs.init(() => (i < bytes.length ? bytes[i++] : null));
}

function failure(message: string, problems: Problem[]): BuildFailure {
  // The same problem often arrives twice (once per assembler pass).
  const seen = new Set<string>();
  const unique = problems.filter((p) => {
    const key = `${p.line}:${p.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  unique.sort((a, b) => a.line - b.line);
  return {
    ok: false,
    message,
    problems: unique,
    errors: unique.map((p) => (p.line > 0 ? `Line ${p.line}: ${p.message}` : p.message)),
  };
}

const count = (n: number) => n.toLocaleString('en');

/** The failure for a program with nothing wrong except its size. */
function doesNotFit(tooBig: TooBig, language: Language): BuildFailure {
  const cartridge = `${sizeName(tooBig.cartridge)} cartridge`;
  const by = tooBig.over > 0 ? `${count(tooBig.over)} ${tooBig.over === 1 ? 'byte' : 'bytes'}` : '';
  let message: string;
  if (language === 'asm') {
    message = `The code runs ${by ? `${by} ` : ''}past the next "org" line. Each "org" starts a piece of the cartridge at a set place, and what comes before it has to end there. On a 4K cartridge that is 4,096 bytes, and the last 4 are the start addresses.`;
  } else if (tooBig.bank > 0) {
    message = by ? `Bank ${tooBig.bank} of the ${cartridge} is ${by} too full.` : `Bank ${tooBig.bank} of the ${cartridge} is full.`;
  } else {
    message = by ? `It is ${by} too big for a ${cartridge}.` : `It does not fit in a ${cartridge}.`;
  }
  return { ...failure('The program is too big.', [{ line: 0, message }]), tooBig };
}

const word = (name: string) => new RegExp(`(^|[^\\w.])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`);
const withoutComment = (line: string) => {
  const at = line.indexOf(';');
  return at < 0 ? line : line.slice(0, at);
};

// ------------------------------------------------------------- the assembler

interface Assembled {
  status: number;
  rom: Uint8Array | null;
  listing: string;
  symbols: string;
  /** "file (line): error: message" lines, already split up. */
  errors: { file: string; line: number; message: string }[];
  /** Names used but never defined. */
  missing: string[];
  /** Room left, as batari Basic's own files report it. */
  space: BankSpace[];
  /** How far the code ran past where it had to end, when the assembler said. */
  overrun: number;
  /** Anything else the assembler said that looked like trouble. */
  notes: string[];
}

function assemble(files: Record<string, string>): Assembled {
  const result: Assembled = { status: 0, rom: null, listing: '', symbols: '', errors: [], missing: [], space: [], overrun: 0, notes: [] };
  const missing = new Set<string>();
  const say = (line: string) => {
    const text = String(line);
    // "2301 bytes of ROM space left", or "... left in bank 2". Negative when over.
    const space = /(-?\d+) bytes of ROM space left(?: in bank (\d+))?/.exec(text);
    if (space) {
      const bank = Number(space[2] ?? 0);
      result.space = [...result.space.filter((s) => s.bank !== bank), { bank, free: Number(space[1]) }];
      return;
    }
    // "segment:  ff9c   vs current org: 1027b": the code ran past its end.
    const past = /segment:\s+([0-9a-f]+).*vs current org:\s+([0-9a-f]+)/i.exec(text);
    if (past) result.overrun = Math.max(0, parseInt(past[2], 16) - parseInt(past[1], 16));
    // "name   0000 ????   (R )" in the list of unresolved symbols.
    const unknown = /^(\S+)\s+0000\s+\?\?\?\?/.exec(text);
    if (unknown) {
      // Local labels arrive with a scope number in front: "0.nowhere".
      missing.add(unknown[1].replace(/^\d+(?=\.)/, ''));
      return;
    }
    if (complaint(text)) return;
    if (/^(Warning:|unable |Fatal|Aborting|segment:)/i.test(text.trim())) result.notes.push(text.trim());
  };
  // "main.asm (12): error: Unknown Mnemonic 'foo'." The assembler writes these
  // to the screen for some mistakes and into the listing for others.
  const complaint = (text: string): boolean => {
    const error = /^\/?([^( ]+)\s*\((\d+)\)\s*:\s*(?:error|fatal)\s*:\s*(.*)/i.exec(text);
    if (!error) return false;
    result.errors.push({ file: error[1], line: Number(error[2]), message: error[3].trim() });
    return true;
  };
  const tool = start(DASM as ToolFactory, say, say);
  const folders = new Set<string>();
  for (const [name, content] of Object.entries(files)) {
    // A file in a folder: make the folder, and each one above it, first.
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/');
      if (folders.has(folder)) continue;
      folders.add(folder);
      try {
        tool.FS.mkdir(folder);
      } catch {
        // It is already there.
      }
    }
    tool.FS.writeFile(name, content, { encoding: 'utf8' });
  }
  result.status = run(tool, ['main.asm', '-f3', '-lmain.lst', '-omain.bin', '-smain.sym']);
  const read = <T>(get: () => T): T | null => {
    try {
      return get();
    } catch {
      return null;
    }
  };
  result.listing = read(() => tool.FS.readFile('main.lst', { encoding: 'utf8' })) ?? '';
  for (const line of result.listing.split('\n')) if (line.includes('): ')) complaint(line);
  result.symbols = read(() => tool.FS.readFile('main.sym', { encoding: 'utf8' })) ?? '';
  const rom = read(() => tool.FS.readFile('main.bin'));
  result.rom = rom && rom.length > 0 ? new Uint8Array(rom) : null;
  result.missing = [...missing];
  return result;
}

/** Plain words for the assembler's most common complaints. */
function plainAssemblerMessage(message: string): string {
  const mnemonic = /Unknown Mnemonic '(.+?)'/i.exec(message);
  if (mnemonic) return `"${mnemonic[1]}" is not an instruction the 6507 has, or a name that is missing its label column.`;
  if (/Branch out of range/i.test(message)) return `${message} A branch can only jump about 127 bytes. Use jmp for longer jumps.`;
  if (/Label mismatch/i.test(message)) return `${message} This usually means a name is defined twice.`;
  if (/Origin Reverse-indexed/i.test(message)) return 'The program is too big to fit before the next "org" line.';
  return message;
}

/** Cartridge sizes the emulator and real hardware accept without extra chips being named. */
const ROM_SIZES = [2048, 4096, 8192, 16384, 32768];

/**
 * A file name the assembler can be given. It may sit in a folder or two
 * ("rooms/hello.inc"), but never reach outside the program: each part starts
 * with a letter or digit, so ".." and a leading "/" are not names.
 */
export const safeFileName = (name: string) =>
  name.length <= 80 && /^[A-Za-z0-9][A-Za-z0-9._ -]*(\/[A-Za-z0-9][A-Za-z0-9._ -]*){0,2}$/.test(name) && name.toLowerCase() !== 'main.asm';

function buildAssembly(source: string, extra: ExtraFiles = {}): BuildResult {
  const lines = source.split('\n');
  const { kind } = kindOf(source);
  const info = kindInfo(kind);
  // The program's own files come last, so one named vcs.h replaces the one Cartwright carries.
  const files: Record<string, string> = { 'vcs.h': INCLUDES['vcs.h'], 'macro.h': INCLUDES['macro.h'] };
  for (const [name, text] of Object.entries(extra)) if (safeFileName(name)) files[name] = text;
  const out = assemble({ ...files, 'main.asm': source });
  const problems: Problem[] = out.errors.map((e) => ({
    line: e.file === 'main.asm' ? e.line : 0,
    message: e.file === 'main.asm' ? plainAssemblerMessage(e.message) : `${e.file} line ${e.line}: ${plainAssemblerMessage(e.message)}`,
  }));
  // "include" of a file the program does not have. The assembler says so in its own way.
  for (const note of out.notes) {
    const absent = /unable to open (?:file )?['"]?([^'"\s]+)['"]?/i.exec(note);
    if (!absent) continue;
    const at = lines.findIndex((line) => /^\s*(include|incbin)\b/i.test(line) && line.includes(absent[1]));
    problems.push({ line: at + 1, message: `There is no file called "${absent[1]}" in this program. Add it with "Add a file", or check the spelling.` });
  }
  for (const name of out.missing) {
    const pattern = word(name);
    const found = lines.findIndex((line) => pattern.test(withoutComment(line)));
    problems.push({ line: found + 1, message: `Nothing is called "${name}". Check the spelling, and that it is defined somewhere.` });
  }
  const inferredCartridge = out.rom && info.fits(out.rom.length) ? out.rom.length : 4096;
  const tooBig: TooBig = { over: out.overrun, bank: 0, cartridge: inferredCartridge, space: [] };
  if (problems.length) {
    const result = failure('The assembler found a problem.', problems);
    // "Too big" arrives as a mistake on one line. Keep the line and say what it means.
    return out.errors.some((e) => /Origin Reverse-indexed/i.test(e.message)) ? { ...result, tooBig } : result;
  }
  if (out.notes.some((note) => /vs current org/i.test(note))) return doesNotFit(tooBig, 'asm');
  if (!out.rom) {
    const notes = out.notes.map((message) => ({ line: 0, message }));
    return failure(
      'The assembler stopped without making a cartridge.',
      notes.length ? notes : [{ line: 0, message: 'It gave no reason. A common cause is a program too big for the space between its "org" lines.' }],
    );
  }
  if (!info.fits(out.rom.length)) {
    const came = `It came to ${out.rom.length.toLocaleString('en')} bytes.`;
    const { line } = kindOf(source);
    return failure('The program built, but it is not the size of a cartridge.', [
      kind === 'auto'
        ? {
            line: 0,
            message: `${came} A cartridge is 2K, 4K, 8K, 16K or 32K (4K is 4,096 bytes). A 4K program starts with "org $f000" and ends with the start address at "org $fffc". For another kind of cartridge, choose it under "Cartridge" above the program.`,
          }
        : { line, message: `${came} ${info.label.split(' ')[0]} cartridges are ${info.sizes}, and this is ${kilobytes(out.rom.length)}. Check the "org" lines, or choose another kind of cartridge.` },
    ]);
  }
  return {
    ok: true,
    rom: out.rom,
    romBytesUsed: out.rom.length,
    romBytesFree: 0,
    space: [],
    listing: out.listing,
    symbols: out.symbols,
    assembly: source,
    cartridge: kind,
  };
}

// ------------------------------------------------------------ batari Basic

/**
 * This build of batari Basic is older than the one the manual describes and
 * does not know ";" comments. Turn them into "rem" lines, which it does know,
 * keeping every line where it was so that line numbers still match.
 */
export function oldDialect(source: string): string {
  let inAssembly = false;
  return source
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const text = line.trim();
      if (inAssembly) {
        if (/^end(?:\s*(?:;.*)?)$/i.test(text)) inAssembly = false;
        return line;
      }
      if (/^asm(?:\s*(?:;.*)?)$/i.test(text)) {
        inAssembly = true;
        return line;
      }
      if (/^rem\b/i.test(text)) return line;
      if (text.startsWith(';')) {
        const words = text.replace(/^;+/, '').replace(/:/g, ' ').trim();
        return words ? ` rem ${words}` : '';
      }
      const at = line.indexOf(';');
      return at < 0 ? line : line.slice(0, at).trimEnd();
    })
    .join('\n');
}

/** Plain words for batari Basic's most common complaints. */
function plainBasicMessage(message: string): string {
  const text = message.replace(/^Error:\s*/i, '').trim();
  const keyword = /Unknown keyword:\s*(.*)/i.exec(text);
  if (keyword) {
    return `batari Basic does not understand "${keyword[1].trim()}" here. If this line is a command, it must start with a space. Only labels start at the left edge.`;
  }
  if (/missing "then"/i.test(text)) return 'This "if" has no "then".';
  return text;
}

/**
 * Finds which source line each part of the generated assembly came from.
 * batari Basic writes every statement into its output as a comment
 * (".L05 ;  goto nowhere"), so the two can be matched up by their text.
 */
function sourceLines(generated: string[], source: string[]): number[] {
  const squash = (text: string) => text.replace(/\s+/g, '');
  const squashed = source.map(squash);
  const lineOf = new Array<number>(generated.length).fill(0);
  let pointer = 0;
  let current = 0;
  for (let i = 0; i < generated.length; i++) {
    const statement = /^\.L\d+ ;(.*)$/.exec(generated[i]);
    if (statement) {
      const wanted = squash(statement[1]);
      for (let s = pointer; s < squashed.length; s++) {
        if (squashed[s] === wanted) {
          current = s + 1;
          pointer = s + 1;
          break;
        }
      }
    }
    lineOf[i] = current;
  }
  return lineOf;
}

function buildBasic(original: string): BuildResult {
  // Without a line break at the very end, batari Basic garbles the last line
  // and says nothing. A program that ends in "return" then runs off its end.
  const source = `${oldDialect(original).replace(/\s+$/, '')}\n`;
  const sourceText = source.split('\n');

  // Step 1: the preprocessor spaces the program out for the compiler.
  let spaced = '';
  const preNotes: string[] = [];
  const pre = start(bbpreprocess as ToolFactory, (line) => (spaced += line + '\n'), (line) => preNotes.push(String(line)), { noFSInit: true });
  typeIn(pre.FS, source);
  const preStatus = run(pre, []);
  if (preNotes.length || preStatus !== 0) {
    return failure(
      'batari Basic could not read the program.',
      preNotes.length ? preNotes.map((message) => ({ line: 0, message })) : [{ line: 0, message: 'The preprocessor stopped unexpectedly.' }],
    );
  }

  // Step 2: batari Basic turns it into assembly language.
  let generated = '';
  const problems: Problem[] = [];
  const said: string[] = [];
  const compiler = start(
    bb2600basic as ToolFactory,
    (line) => (generated += line + '\n'),
    (line) => {
      const text = String(line);
      const numbered = /\((\d+)\):?\s*(.+)/.exec(text);
      if (numbered) problems.push({ line: Number(numbered[1]), message: plainBasicMessage(numbered[2]) });
      else if (text.trim()) said.push(text.trim());
    },
    { noFSInit: true, TOTAL_MEMORY: 64 * 1024 * 1024 },
  );
  compiler.FS.mkdir('share');
  compiler.FS.mkdir('share/includes');
  for (const [name, content] of Object.entries(INCLUDES as Record<string, string>)) {
    compiler.FS.writeFile(`share/includes/${name}`, content, { encoding: 'utf8' });
  }
  typeIn(compiler.FS, spaced);
  compiler.FS.writeFile('main.bas', spaced, { encoding: 'utf8' });
  const status = run(compiler, ['-i', '/share', 'main.bas']);
  if (problems.length) return failure('batari Basic found a problem.', problems);
  if (status !== 0) {
    return failure(
      'batari Basic stopped without making a cartridge.',
      said.length
        ? said.slice(0, 6).map((message) => ({ line: 0, message }))
        : [{ line: 0, message: 'It gave no reason. Look at the last line you changed. Commands must start with a space, and every "if" needs a "then".' }],
    );
  }

  // Step 3: put the generated assembly together with batari Basic's own
  // routines, in the order batari Basic asks for.
  let order: string[];
  let redefs: string;
  try {
    order = compiler.FS.readFile('includes.bB', { encoding: 'utf8' }).trim().split('\n');
    redefs = compiler.FS.readFile('2600basic_variable_redefs.h', { encoding: 'utf8' });
  } catch {
    return failure('batari Basic stopped without making a cartridge.', said.slice(0, 6).map((message) => ({ line: 0, message })));
  }
  const halves = generated.split('bB.asm file is split here');
  let combined = '';
  const mineRanges: { start: number; end: number }[] = [];
  for (const name of order) {
    let text: string;
    if (name === 'bB.asm') text = halves[0];
    else if (name === 'bB2.asm') text = halves[1] ?? '';
    else text = (INCLUDES as Record<string, string>)[name] ?? '';
    combined += `\n\n;;;${name}\n\n`;
    const isMine = name === 'bB.asm' || name === 'bB2.asm';
    const startLine = combined.split('\n').length;
    combined += text;
    if (isMine && text) mineRanges.push({ start: startLine, end: combined.split('\n').length });
  }

  // Step 4: assemble.
  const out = assemble({ 'main.asm': combined, '2600basic.h': INCLUDES['2600basic.h'], '2600basic_variable_redefs.h': redefs });
  const asmLines = combined.split('\n');
  const mineEntries: { asmLine: number; text: string }[] = [];
  for (const r of mineRanges) {
    for (let ln = r.start; ln <= r.end; ln++) mineEntries.push({ asmLine: ln, text: asmLines[ln - 1] ?? '' });
  }
  const lineOf = sourceLines(
    mineEntries.map((e) => e.text),
    sourceText,
  );
  const asmToSource = new Map<number, number>();
  mineEntries.forEach((e, idx) => asmToSource.set(e.asmLine, lineOf[idx] ?? 0));
  const toSource = (asmLine: number) => asmToSource.get(asmLine) ?? 0;

  // A bank that is over reports a negative number of bytes left.
  const cartridge = cartridgeOf(source).bytes;
  const space = [...out.space].sort((a, b) => a.bank - b.bank);
  const full = space.find((s) => s.free < 0);
  const tooBig: TooBig | null = full
    ? { over: -full.free, bank: full.bank, cartridge, space }
    : out.overrun > 0
      ? { over: out.overrun, bank: 0, cartridge, space }
      : null;

  const dimLine = (name: string) => sourceText.findIndex((line) => new RegExp(`^\\s+dim\\s+${name}\\b`).test(line)) + 1;
  for (const e of out.errors) {
    // This is the assembler's way of saying a bank is full, which is reported below.
    if (tooBig && /Origin Reverse-indexed/i.test(e.message)) continue;
    if (e.file === 'main.asm') {
      const line = toSource(e.line);
      // batari Basic let the line through, but what it wrote for it is not valid.
      const garbled = /Syntax Error|Illegal Addressing mode/i.test(e.message);
      if (garbled && problems.some((p) => p.line === line)) continue;
      problems.push({
        line,
        message: garbled
          ? 'batari Basic could not make sense of this line. Look for a missing word, such as "then", or a stray symbol.'
          : plainAssemblerMessage(e.message),
      });
    } else if (/Value mismatch/i.test(e.message)) {
      // "name = a" in the list of names batari Basic made from the dim lines.
      const header = e.file === '2600basic_variable_redefs.h' ? redefs : ((INCLUDES as Record<string, string>)[e.file] ?? '');
      const name = /^\s*(\w+)\s*=/.exec(header.split('\n')[e.line - 1] ?? '')?.[1];
      if (!name) continue;
      problems.push({
        line: dimLine(name),
        message: `"${name}" is given two different meanings. Either two dim lines use it, or batari Basic already has something called "${name}".`,
      });
    } else {
      problems.push({ line: 0, message: `${e.file} line ${e.line}: ${e.message}` });
    }
  }
  // Names batari Basic tests for but does not need show up as "missing" too.
  // The ones that matter are the ones this program's own code uses.
  for (const name of out.missing) {
    const pattern = word(name);
    const at = mineEntries.findIndex((entry) => !entry.text.startsWith('.L') && pattern.test(withoutComment(entry.text)));
    if (at >= 0) {
      const label = name.replace(/^\./, '');
      problems.push({ line: lineOf[at] ?? 0, message: `Nothing is called "${label}". Check the spelling of the label or variable.` });
    }
  }
  if (problems.length) return failure('The program has a mistake batari Basic did not catch.', problems);
  if (tooBig) return doesNotFit(tooBig, 'bas');
  if (!out.rom) {
    const notes = [...out.notes, ...out.missing.map((name) => `Nothing is called "${name}".`)].slice(0, 6);
    return failure(
      'The assembler stopped without making a cartridge.',
      notes.length ? notes.map((message) => ({ line: 0, message })) : [{ line: 0, message: 'It gave no reason. The program may be too big for a 4K cartridge.' }],
    );
  }
  if (!ROM_SIZES.includes(out.rom.length)) {
    return failure('The assembler could not finish the program.', [
      { line: 0, message: out.notes[0] ?? 'It gave no reason. Look at the last line you changed.' },
    ]);
  }
  const free = space.reduce((sum, s) => sum + s.free, 0);
  return {
    ok: true,
    rom: out.rom,
    romBytesUsed: out.rom.length - free,
    romBytesFree: free,
    space,
    listing: out.listing,
    symbols: out.symbols,
    assembly: halves.filter(Boolean).join('\n'),
    cartridge: 'auto',
  };
}

/**
 * Builds a cartridge from source code. Never throws. `files` are the other
 * files of an assembly program, for its "include" lines.
 */
export function build(source: string, language: Language, files?: ExtraFiles): BuildResult {
  try {
    return language === 'asm' ? buildAssembly(source, files) : buildBasic(source);
  } catch (e) {
    const message = String((e as Error)?.message ?? e).split('\n')[0];
    return failure('The compiler broke while reading this program.', [{ line: 0, message }]);
  }
}

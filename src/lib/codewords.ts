// Plain-words notes on the words that turn up in 2600 programs: the console's
// registers, the processor's instructions, and batari Basic's commands. The
// code editor shows them when the pointer rests on a word, and offers them
// while typing. Written for Cartwright; the register notes are the ones the
// Learn tab uses.
import { RIOT, TIA_READ, TIA_WRITE } from './learn/hardware';
import type { Language } from './language';

export type WordKind = 'register' | 'instruction' | 'directive' | 'command' | 'name';

export interface WordHelp {
  word: string;
  kind: WordKind;
  about: string;
}

const REGISTERS: WordHelp[] = [...Object.values(TIA_WRITE), ...Object.values(TIA_READ), ...Object.values(RIOT)].map((r) => ({
  word: r.name,
  kind: 'register' as const,
  about: r.about,
}));

const list = (kind: WordKind, words: Record<string, string>): WordHelp[] =>
  Object.entries(words).map(([word, about]) => ({ word, kind, about }));

/** The 6507's instructions. A, X and Y are its three one-byte registers. */
const INSTRUCTIONS = list('instruction', {
  adc: 'add a number to A, plus 1 if the carry flag is set',
  and: 'keep only the bits of A that are also set in the other number',
  asl: 'shift the bits one place left, which doubles the number',
  bcc: 'branch if the carry flag is clear',
  bcs: 'branch if the carry flag is set',
  beq: 'branch if the last result was zero, or two compared numbers were equal',
  bit: 'test bits of memory against A without changing either',
  bmi: 'branch if the last result had its top bit set (128 or more)',
  bne: 'branch if the last result was not zero, or two compared numbers differed',
  bpl: 'branch if the last result had its top bit clear (under 128)',
  brk: 'stop and jump to the interrupt address. Rarely wanted on the 2600',
  bvc: 'branch if the overflow flag is clear',
  bvs: 'branch if the overflow flag is set',
  clc: 'clear the carry flag. Do this before adding',
  cld: 'switch off decimal mode, so that sums work in ordinary binary',
  cli: 'allow interrupts. The 2600 has none',
  clv: 'clear the overflow flag',
  cmp: 'compare A with a number, setting the flags for a branch',
  cpx: 'compare X with a number, setting the flags for a branch',
  cpy: 'compare Y with a number, setting the flags for a branch',
  dec: 'take 1 away from a byte of memory',
  dex: 'take 1 away from X',
  dey: 'take 1 away from Y',
  eor: 'flip the bits of A that are set in the other number',
  inc: 'add 1 to a byte of memory',
  inx: 'add 1 to X',
  iny: 'add 1 to Y',
  jmp: 'carry on from another place in the program',
  jsr: 'run a subroutine, then come back here',
  lda: 'load a number into A',
  ldx: 'load a number into X',
  ldy: 'load a number into Y',
  lsr: 'shift the bits one place right, which halves the number',
  nop: 'do nothing for 2 cycles. Used to wait',
  ora: 'set the bits of A that are set in the other number',
  pha: 'put A on the stack',
  php: 'put the flags on the stack',
  pla: 'take the top of the stack into A',
  plp: 'take the top of the stack into the flags',
  rol: 'shift the bits left through the carry flag',
  ror: 'shift the bits right through the carry flag',
  rti: 'return from an interrupt',
  rts: 'return from a subroutine',
  sbc: 'subtract a number from A. Set the carry flag first with sec',
  sec: 'set the carry flag. Do this before subtracting',
  sed: 'switch on decimal mode, used for scores',
  sei: 'block interrupts',
  sta: 'store A in memory or in a register',
  stx: 'store X in memory or in a register',
  sty: 'store Y in memory or in a register',
  tax: 'copy A into X',
  tay: 'copy A into Y',
  tsx: 'copy the stack pointer into X',
  txa: 'copy X into A',
  txs: 'copy X into the stack pointer',
  tya: 'copy Y into A',
});

const DIRECTIVES = list('directive', {
  processor: 'tells the assembler which chip the program is for. Always 6502 here',
  include: 'pulls in another file. vcs.h names the registers and macro.h has handy macros',
  org: 'says at which address the following code goes. A 4K cartridge starts at $f000',
  seg: 'starts a named section of the program',
  equ: 'gives a name to a number or an address',
  ds: 'leaves a gap of so many bytes',
  '.byte': 'puts these numbers into the cartridge as they are, one byte each',
  '.word': 'puts a two-byte number into the cartridge, such as an address',
  byte: 'puts these numbers into the cartridge as they are, one byte each',
  word: 'puts a two-byte number into the cartridge, such as an address',
  dc: 'puts constant bytes or words into the cartridge (dc.b for bytes, dc.w for words)',
  'dc.b': 'puts these bytes into the cartridge as they are',
  'dc.w': 'puts these two-byte words into the cartridge',
  hex: 'puts raw hexadecimal bytes into the cartridge without $ prefixes',
  incbin: 'copies a binary file straight into the cartridge here',
  rorg: 'sets the address the 6507 sees this code at, used for bank switching',
  'seg.u': 'starts an uninitialised section, used for naming RAM variables',
  set: 'gives a symbol a number that can be changed later during assembly',
  mac: 'starts a named macro (a reusable block of assembly lines), ended by endm',
  endm: 'ends a macro started with mac',
  if: 'assembles the following lines only if the expression is non-zero',
  ifconst: 'assembles the following lines only if a symbol has been defined',
  ifnconst: 'assembles the following lines only if a symbol has not been defined',
  else: 'the alternative branch of an assembler if / ifconst / ifnconst block',
  endif: 'ends an assembler if / ifconst / ifnconst block',
  repeat: 'repeats the following lines a fixed number of times, ended by repend',
  repend: 'ends a repeat block',
  align: 'pads forward to the next multiple of a boundary (e.g. align 256 avoids page-crossing penalties)',
  echo: 'prints a message while assembling, such as how many bytes remain',
  subroutine: 'starts a fresh scope for local labels that begin with a dot',
  CLEAN_START: 'a macro from macro.h that clears memory and both chips when the console is switched on',
  VERTICAL_SYNC: 'a macro from macro.h that sends the signal starting a new picture',
  SLEEP: 'a macro from macro.h that waits an exact number of cycles',
});

const COMMANDS = list('command', {
  rem: 'a note for people. batari Basic ignores the rest of the line',
  dim: 'gives one of the 26 variables, a to z, a better name',
  const: 'gives a name to a number that never changes',
  set: 'changes how batari Basic builds the program, such as which display routine to use',
  if: 'does what follows "then" only when the test is true',
  then: 'what to do when the "if" test is true',
  else: 'what to do when the "if" test is false',
  goto: 'carries on from the named label',
  gosub: 'runs the routine at the named label, then comes back at "return"',
  return: 'goes back to just after the gosub that came here',
  for: 'repeats the lines down to "next", counting as it goes',
  next: 'the end of a "for" loop',
  drawscreen: 'draws one frame on the TV. The main loop must reach this 60 times a second',
  data: 'a list of numbers, ended by "end". Read one with name[position]',
  end: 'ends a block: a sprite, a playfield, a data list or assembly',
  asm: 'starts a block of assembly language, ended by "end"',
  'playfield:': 'the background picture, 32 characters across and 11 rows. X is a block and a dot is empty',
  'player0:': 'the picture for the first sprite, one row per line, bottom row first',
  'player1:': 'the picture for the second sprite, one row per line, bottom row first',
  pfpixel: 'switches one background block on, off or over. pfpixel column row on',
  pfhline: 'draws a row of background blocks',
  pfvline: 'draws a column of background blocks',
  pfread: 'tells whether a background block is on. Used in "if"',
  pfscroll: 'slides the whole background one step',
  collision: 'true when two things overlapped on the last frame, such as collision(player0,playfield)',
  rand: 'a random number from 0 to 255',
  on: 'jumps to one of several labels, picked by a number: on x goto a b c',
  bank: 'starts the next 4K bank in an 8K, 16K or 32K cartridge (e.g. bank 2)',
});

const NAMES = list('name', {
  player0x: 'where the first sprite is, across. About 1 to 152 is on the screen',
  player0y: 'where the first sprite is, down. Bigger numbers are lower',
  player1x: 'where the second sprite is, across',
  player1y: 'where the second sprite is, down',
  missile0x: 'where missile 0 is, across',
  missile0y: 'where missile 0 is, down',
  missile1x: 'where missile 1 is, across',
  missile1y: 'where missile 1 is, down',
  missile0height: 'how tall missile 0 is',
  missile1height: 'how tall missile 1 is',
  ballx: 'where the ball is, across',
  bally: 'where the ball is, down',
  ballheight: 'how tall the ball is',
  score: 'the six-digit score at the bottom of the screen',
  scorecolor: 'the colour of the score',
  joy0up: 'true while the left joystick is pushed up',
  joy0down: 'true while the left joystick is pushed down',
  joy0left: 'true while the left joystick is pushed left',
  joy0right: 'true while the left joystick is pushed right',
  joy0fire: 'true while the left fire button is held',
  joy1up: 'true while the right joystick is pushed up',
  joy1down: 'true while the right joystick is pushed down',
  joy1left: 'true while the right joystick is pushed left',
  joy1right: 'true while the right joystick is pushed right',
  joy1fire: 'true while the right fire button is held',
  switchreset: 'true while the Reset switch on the console is held',
  switchselect: 'true while the Select switch on the console is held',
  switchbw: 'true when the console is set to black and white',
  temp1: 'a spare variable. Its value does not survive drawscreen',
  temp2: 'a spare variable. Its value does not survive drawscreen',
  temp3: 'a spare variable. Its value does not survive drawscreen',
  temp4: 'a spare variable. Its value does not survive drawscreen',
  temp5: 'a spare variable. Its value does not survive drawscreen',
  temp6: 'a spare variable. Its value does not survive drawscreen',
  pfscore1: 'the bar to the left of the score, as 8 bits',
  pfscore2: 'the bar to the right of the score, as 8 bits',
  pfscorecolor: 'the colour of the bars beside the score',
});

const TABLE: Record<Language, Map<string, WordHelp>> = { bas: new Map(), asm: new Map() };
for (const entry of [...REGISTERS, ...COMMANDS, ...NAMES]) TABLE.bas.set(entry.word.toLowerCase(), entry);
for (const entry of [...REGISTERS, ...INSTRUCTIONS, ...DIRECTIVES]) TABLE.asm.set(entry.word.toLowerCase(), entry);

/** What a word means in this language, if Cartwright has a note on it. */
export function lookUpWord(word: string, language: Language): WordHelp | undefined {
  const table = TABLE[language];
  const key = word.toLowerCase();
  const found = table.get(key) ?? table.get(`${key}:`);
  if (found) return found;
  if (language === 'bas' && /^var([0-9]|[1-3][0-9]|4[0-7])$/.test(key)) {
    return { word: key, kind: 'name', about: 'one of the 48 extra variables (var0 to var47) on a Superchip cartridge (8kSC)' };
  }
  return undefined;
}

/** Every word with a note, for the editor's suggestions. */
export function wordsFor(language: Language): WordHelp[] {
  return [...TABLE[language].values()];
}

export const KIND_LABEL: Record<WordKind, string> = {
  register: 'Console register',
  instruction: 'Processor instruction',
  directive: 'Assembler word',
  command: 'batari Basic command',
  name: 'batari Basic name',
};

/** For the editor's colouring. */
export const BASIC_KEYWORDS = new Set(COMMANDS.map((c) => c.word.replace(/:$/, '')));
export const BASIC_NAMES = new Set(NAMES.map((n) => n.word));
export const ASM_INSTRUCTIONS = new Set(INSTRUCTIONS.map((i) => i.word));
export const ASM_DIRECTIVES = new Set(['processor', 'include', 'incbin', 'org', 'rorg', 'seg', 'seg.u', 'equ', 'set', 'ds', 'dc', 'dc.b', 'dc.w', 'byte', 'word', '.byte', '.word', 'mac', 'endm', 'if', 'ifconst', 'ifnconst', 'else', 'endif', 'repeat', 'repend', 'align', 'echo', 'subroutine', 'hex']);
export const REGISTER_NAMES = new Set(REGISTERS.map((r) => r.word));

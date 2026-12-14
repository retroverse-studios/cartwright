// What to say when something does not fit.
//
// A 2600 game can run out of three things: cartridge space, memory, and time
// in each frame. This file turns a build result into plain advice, cheapest
// fix first, and knows which fixes Cartwright can make for the person.
//
// The facts about bank switching come from the batari Basic manual (Random
// Terrain's edition, linked in the Help tab), checked against the older
// compiler Cartwright carries. That compiler has no "vblank" section, so the
// advice does not mention one.
import { nextSizeUp, setCartridge, sizeName, type CartridgeSize } from './cartridge';
import { generate } from './codegen';
import { partsIn, type Layout, type Part } from './codegen/layout';
import type { Language } from './language';
import type { Project } from './project';
import type { BankSpace, BuildResult, TooBig } from './toolchain';

/** The Help section that explains all of this. */
export const FIT_HELP = 'fit';

export interface Advice {
  /** Things to try, cheapest first. */
  tries: string[];
  /** A bigger cartridge that Cartwright can switch the program to. */
  grow?: { to: CartridgeSize; label: string };
}

const count = (n: number) => n.toLocaleString('en');

/** What to do about a program that is too big for its cartridge. */
export function spaceAdvice(tooBig: TooBig, language: Language): Advice {
  if (language === 'asm') {
    return {
      tries: [
        'Trim it first. A data table costs one byte for every number in it, and lines that appear twice can become one subroutine reached with jsr.',
        'A bigger cartridge is possible, but in assembly you write the bank switching yourself. Help explains how it works.',
      ],
    };
  }
  const banks = Math.max(1, tooBig.cartridge / 4096);
  const bigger = nextSizeUp(tooBig.cartridge);
  if (banks === 1) {
    return {
      tries: [
        'Make it an 8K cartridge. Your program then gets about 4,000 bytes to itself. On a 4K cartridge it shares the space with batari Basic\'s own drawing code, which takes about 1,300. Nothing else in the program has to change.',
        'Or trim it. A data table costs one byte for every number in it, and lines that appear twice can become one subroutine reached with gosub.',
      ],
      grow: { to: '8k', label: 'Make it an 8K cartridge' },
    };
  }
  const last = tooBig.bank === banks;
  const elsewhere = last ? `an earlier bank, such as bank ${banks - 1}` : `another bank, such as bank ${tooBig.bank + 1}`;
  const tries = [
    last
      ? `The last bank also holds batari Basic's own drawing code, so it has less room than the others. Move part of what is below the " bank ${banks}" line to ${elsewhere}.`
      : `Move part of the program to ${elsewhere}. Put it below a line that says " bank ${tooBig.bank + 1}", and reach it with "goto name bank${tooBig.bank + 1}" or "gosub name bank${tooBig.bank + 1}".`,
    'A data table has to sit in the same bank as the lines that read it, so move the two together.',
  ];
  if (!bigger) return { tries };
  tries.push(
    `A ${sizeName(tooBig.cartridge * 2)} cartridge adds ${banks === 2 ? 'two' : 'four'} more empty banks. The program still has to be moved into them by hand, as above.`,
  );
  return { tries, grow: { to: bigger, label: `Make it a ${sizeName(tooBig.cartridge * 2)} cartridge` } };
}

/** What to do about frames that take too long. A bigger cartridge is not on the list. */
export function timeAdvice(language: Language): string[] {
  if (language === 'asm') {
    return [
      'A bigger cartridge will not fix this. It adds space, and this is a shortage of time.',
      'Check the line counts first: 3 lines of VSYNC, 37 of vertical blank, 192 of picture and 30 of overscan make 262.',
      'If the counts are right, the thinking between pictures is running past its timer. Do less in each frame, or split a job across two frames.',
    ];
  }
  return [
    'A bigger cartridge will not fix this. It adds space, and this is a shortage of time.',
    'Do less between one drawscreen and the next. Loops are the usual cause: about 120 simple steps fit in a frame and 200 do not.',
    'Spread the work out. Do one job on even frames and another on odd ones, or move a slow job forward one step per frame.',
    'pfread is slow. Check only the block in front of a sprite, not every block around it.',
  ];
}

/**
 * The smallest program that uses a second bank. The Help tab shows it, and a
 * test builds and runs it.
 */
export const BANK_EXAMPLE = ` set romsize 8k

main
 gosub movemonsters bank2
 drawscreen
 goto main

 bank 2

movemonsters
 rem the lines you moved go here
 return`;

// ---------------------------------------------- the Sprites, Screen and Rules game

const PART_NAMES: Record<Part, string> = { title: 'the title screen', tune: 'the tune', screens: 'the extra screens', rules: 'the rules' };

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/**
 * Where the parts of a built game went, in a sentence: "The title screen is
 * in bank 2. The tune and the rules are in bank 3." Empty when nothing moved
 * out of bank 1.
 */
export function describeLayout(layout: Layout): string {
  const banks = [...new Set(Object.values(layout.banks))].sort((a, b) => a - b);
  return banks
    .map((bank) => {
      const parts = partsIn(layout, bank, Object.keys(layout.banks) as Part[]).map((part) => PART_NAMES[part]);
      const text = listed(parts);
      return `${text[0].toUpperCase()}${text.slice(1)} ${parts.length > 1 || parts[0] === PART_NAMES.screens || parts[0] === PART_NAMES.rules ? 'are' : 'is'} in bank ${bank}.`;
    })
    .join(' ');
}

/** The parts of a game kept in a bank of the layout. Bank 1 holds whatever did not move. */
export function partsInBank(layout: Layout, bank: number, has: Part[]): Part[] {
  return partsIn(layout, bank === 0 ? 1 : bank, has);
}

/** Room in the bank that holds the program itself: bank 1, or the whole of a 4K cartridge. */
export function programSpace(space: BankSpace[]): BankSpace | null {
  return space.find((s) => s.bank <= 1) ?? null;
}

const spaceOf = (result: BuildResult): BankSpace[] => (result.ok ? result.space : (result.tooBig?.space ?? []));

/** How many bytes one part of a game takes. */
export interface PartSize {
  part: 'tune' | 'rules' | 'title' | 'screens';
  bytes: number;
  /** What the person can do about it. */
  advice: string;
}

/**
 * Finds out how much of a game its tune, title screen, extra screens and rules
 * take, by building it again without each and seeing how much room comes back.
 * The biggest part comes first. Works for a game that is too big to build.
 */
export async function measureParts(project: Project, build: (source: string) => Promise<BuildResult>): Promise<PartSize[]> {
  // An 8K build reports the room in bank 1 even when the game overflows it.
  const freeFor = async (p: Project): Promise<number | null> => {
    let source: string;
    try {
      source = setCartridge(generate(p).source, '8k');
    } catch {
      return null;
    }
    return programSpace(spaceOf(await build(source)))?.free ?? null;
  };
  const whole = await freeFor(project);
  if (whole === null) return [];
  const parts: PartSize[] = [];
  if (project.playSong) {
    const without = await freeFor({ ...project, playSong: false });
    if (without !== null && without > whole) {
      parts.push({
        part: 'tune',
        bytes: without - whole,
        advice: `The tune takes ${count(without - whole)} bytes. On the Music tab, make it shorter or untick "Play this tune in my game".`,
      });
    }
  }
  if (project.title?.enabled) {
    const without = await freeFor({ ...project, title: { ...project.title, enabled: false } });
    if (without !== null && without > whole) {
      parts.push({
        part: 'title',
        bytes: without - whole,
        advice: `The title screen takes ${count(without - whole)} bytes. On the Title tab, remove a menu choice or switch the title screen off.`,
      });
    }
  }
  if (project.moreScreens.length) {
    const without = await freeFor({ ...project, moreScreens: [] });
    if (without !== null && without > whole) {
      parts.push({
        part: 'screens',
        bytes: without - whole,
        advice: `The ${project.moreScreens.length === 1 ? 'extra screen takes' : `${project.moreScreens.length} extra screens take`} ${count(without - whole)} bytes. Remove a screen on the Screen tab.`,
      });
    }
  }
  if (project.rules.length) {
    const without = await freeFor({ ...project, rules: [] });
    if (without !== null && without > whole) {
      parts.push({
        part: 'rules',
        bytes: without - whole,
        advice: `The ${project.rules.length === 1 ? 'rule takes' : `${project.rules.length} rules take`} ${count(without - whole)} bytes. Remove a rule, or some of the steps in one.`,
      });
    }
  }
  return parts.sort((a, b) => b.bytes - a.bytes);
}

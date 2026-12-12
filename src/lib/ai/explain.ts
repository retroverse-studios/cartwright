// Asks an AI model to explain a cartridge's program in plain words.
// Optional: the Learn tab's built-in notes work without it.
import type { AskOptions } from './types';
import { askText, type AiSettings } from './index';
import { truncateAtLine } from './models';

export interface ProgramToExplain {
  /** What Cartwright worked out by itself, as plain sentences. */
  facts: string[];
  /** The assembly listing, without data tables. */
  listing: string;
}

export interface Explanation {
  text: string;
  /** True when the listing was too long to send whole. */
  shortened: boolean;
}

// How much listing to send, in characters. Models running on a home computer
// usually take in far less at once than hosted ones.
const LIMIT = { anthropic: 160_000, openai: 24_000 };

const SYSTEM = `You explain Atari 2600 programs to a curious beginner who cannot read assembly language.

You are given a listing that a tool produced automatically from a cartridge file, plus a few facts the tool is sure of. The listing has limits you must keep in mind: labels are just addresses, memory locations are named ram_80 to ram_FF with no hint of what they hold, and some code may be missing because the tool only follows jumps it can see.

Write a short, friendly explanation in plain words:

1. One paragraph on what the program appears to do overall.
2. How it builds each TV picture: where it signals a new frame, where it does its thinking, and where it draws line by line. Point to the labels or addresses so the reader can find each part.
3. How it reads the controls, makes sound, and tells when things touch, if it does.
4. Two or three things worth noticing, such as a clever trick or how a sprite is positioned.
5. What you could not work out.

Rules:
- Say "probably" or "it looks like" when you are inferring, and say plainly when you cannot tell. Never invent details that are not in the listing.
- Explain any technical word the first time you use it.
- Describe what the code does; do not guess which published game it is.
- Plain text only. Short paragraphs. Put each heading on its own line. No tables, no code blocks.
- Keep it under 500 words.`;

const DESIGN_SYSTEM = `You help someone who makes small Atari 2600 games find ideas. They opened a cartridge to see how it works. You are given a listing a tool produced automatically from the cartridge file, plus facts the tool is sure of. Labels are just addresses and memory has no meaningful names, so you must infer.

Describe the game's design, not its code, in plain words:
1. What the player probably does, and what they are trying to achieve.
2. The rules you can see evidence of: what moves, what counts as a hit, how points or lives seem to work, what ends the game.
3. One or two design ideas worth borrowing, such as how the challenge grows or what makes it tense.
4. One idea for a different game of their own that uses one of those ideas, which they could build in Cartwright with a player, a second sprite, walls, a goal, a shot, timers, score and lives. It must be their own game, not a copy of this one.

Rules:
- Say "probably" or "it looks like" when inferring, and say what you cannot tell. Never invent details.
- Do not guess which published game it is, and do not name one.
- Plain text only. Short paragraphs. Under 350 words.`;

export type ExplainKind = 'code' | 'design';

export async function explainProgram(settings: AiSettings, program: ProgramToExplain, options: AskOptions = {}, kind: ExplainKind = 'code'): Promise<Explanation> {
  const limit = LIMIT[settings.provider];
  const shortened = program.listing.length > limit;
  const listing = shortened ? truncateAtLine(program.listing, limit) : program.listing;

  const user = [
    'Facts the tool is sure of:',
    ...program.facts.map((fact) => `- ${fact}`),
    '',
    shortened ? 'The listing (only the first part; the rest was too long to include):' : 'The listing:',
    '',
    listing,
  ].join('\n');

  return { text: await askText(settings, kind === 'design' ? DESIGN_SYSTEM : SYSTEM, user, options), shortened };
}

/** Source code someone is writing in the Code tab. */
export interface SourceToExplain {
  language: 'bas' | 'asm';
  source: string;
  /** What the compiler said is wrong, if it did not build. */
  problems: string[];
  /** How long the frames are, when the program built but does not keep time. */
  timingNote?: string;
}

const LANGUAGE_NAME = { bas: 'batari Basic', asm: '6507 assembly language for the DASM assembler' };

const CODE_SYSTEM = `You help someone who is learning to program the Atari 2600. They may never have programmed before. They are writing the program themselves and want to understand it, so explain and suggest; do not rewrite their whole program.

Rules:
- Plain words. Explain any technical word the first time you use it.
- Refer to lines by number and quote the line, so they can find it.
- When something is wrong, say what is wrong, why, and show the corrected line or lines only.
- If you are not sure, say so. Never invent a command, register or instruction.
- In batari Basic, commands start with a space and labels start at the left edge. Sprite rows are listed bottom row first. There are 26 variables, a to z.
- An NTSC frame must be exactly 262 TV lines. In assembly that is 3 lines of vertical sync, 37 of vertical blank, 192 of picture and 30 of overscan.
- Plain text only. Short paragraphs. No tables. Keep it under 400 words.`;

const TUTOR_RULES = `

You are their tutor, so they learn by doing. These rules replace the one above about showing corrected lines:
- Never write corrected lines or new code for them. Point to the line, say what kind of problem it is and why, and give a hint they can act on.
- When it builds, explain one part and suggest one small change to try, as a question or a challenge, without giving the code.
- End with one question that checks they understood, or asks what they think will happen.`;

/** Asks an AI model to explain a program being written, or to help fix it. */
export async function explainSource(settings: AiSettings, program: SourceToExplain, options: AskOptions = {}): Promise<Explanation> {
  const limit = LIMIT[settings.provider];
  const shortened = program.source.length > limit;
  const source = shortened ? truncateAtLine(program.source, limit) : program.source;
  const numbered = source
    .split('\n')
    .map((line, i) => `${String(i + 1).padStart(4)}  ${line}`)
    .join('\n');
  const broken = program.problems.length > 0;
  const user = [
    `This is a program in ${LANGUAGE_NAME[program.language]}.`,
    broken
      ? 'It does not build. The compiler said:'
      : program.timingNote
        ? `It builds, but: ${program.timingNote}`
        : 'It builds and runs. Explain what it does, part by part, and suggest one small change to try next.',
    ...(broken ? [...program.problems.map((p) => `- ${p}`), '', 'Explain each problem and how to fix it.'] : []),
    !broken && program.timingNote ? 'Explain the likely cause and how to fix it.' : '',
    '',
    shortened ? 'The program (only the first part; the rest was too long to include), with line numbers:' : 'The program, with line numbers:',
    '',
    numbered,
  ].join('\n');

  // A tutor points the way and lets the learner write the fix themselves.
  const system = settings.level === 'tutor' ? CODE_SYSTEM + TUTOR_RULES : CODE_SYSTEM;
  return { text: await askText(settings, system, user, options), shortened };
}

// Asks an AI model for a tagline and a short description of a game, for its
// shared page. It is given only facts taken from the design, so it can add
// flavour but has nothing to invent features from.
import { AiError, type AskOptions } from './types';
import { askText, type AiSettings } from './index';

export interface Blurb {
  tagline: string;
  description: string;
}

const SYSTEM = `You write the words for a small web page about a homemade Atari 2600 game.

You are given the game's name and facts about how it plays. Write:
- a tagline: one short line, under 12 words, that makes someone want to play;
- a description: one or two short paragraphs, under 120 words in all, in a warm, plain voice.

Rules:
- Use only the facts given. Do not add levels, power-ups, stories, characters or features that are not in the facts.
- You may give the game a little mood or setting, as long as it does not promise anything the game does not do.
- No hype words such as "epic", "ultimate" or "addictive". No exclamation marks.
- Answer in exactly this form and nothing else:
TAGLINE: <the tagline>
DESCRIPTION:
<the description>`;

export function parseBlurb(text: string): Blurb {
  const tagline = text.match(/TAGLINE:\s*(.+)/i)?.[1]?.trim() ?? '';
  const description = text.match(/DESCRIPTION:\s*([\s\S]*)/i)?.[1]?.trim() ?? '';
  if (!tagline && !description) throw new AiError('The model did not answer in the expected form. Try again.');
  return { tagline: tagline.replace(/^["']|["']$/g, ''), description };
}

export async function draftBlurb(settings: AiSettings, game: { name: string; facts: string[] }, options: AskOptions = {}): Promise<Blurb> {
  const user = [`Name: ${game.name}`, 'How it plays:', ...game.facts.map((f) => `- ${f}`)].join('\n');
  return parseBlurb(await askText(settings, SYSTEM, user, options));
}

// A Cartwright project: everything the person has made, as plain data.
// The code generator turns this into batari Basic, so nothing here is code.
import { defaultSong, type Song } from './music';

/** batari Basic's standard screen: 32 blocks across, 11 rows down. */
export const PLAYFIELD_WIDTH = 32;
export const PLAYFIELD_HEIGHT = 11;

/**
 * How fine the background is. Standard is batari Basic's usual 11 rows, each
 * 8 units tall. Fine has 31 rows of 3 units; it keeps the rows in a memory
 * chip on an 8K cartridge (a Superchip), which also frees 48 more bytes.
 * Both start at the same place and use the same units, so sprite positions
 * mean the same in each.
 *
 * Why 32 rows and not 24: the browser's batari Basic keeps perfect time at 16
 * and 32, but at 24 a pfread that finds a block makes the frame 261 lines.
 */
export type Detail = 'standard' | 'fine';
export const DETAILS: Detail[] = ['standard', 'fine'];

export interface Geometry {
  /** Rows of blocks that show. */
  rows: number;
  /** Units tall each row is; sprite rows are one unit. */
  unit: number;
  /** batari Basic's pfres: one more row than shows. */
  pfres: number;
}

export function geometry(detail: Detail = 'standard'): Geometry {
  return detail === 'fine' ? { rows: 31, unit: 3, pfres: 32 } : { rows: PLAYFIELD_HEIGHT, unit: 8, pfres: 12 };
}

/** Rows above the title screen's menu: the screen less 5 rows of words and a gap. */
export function titlePictureHeight(detail: Detail = 'standard'): number {
  return geometry(detail).rows - 6;
}

/**
 * The same picture at another detail. Each new row takes the old row under
 * its middle. Where several new rows share one old row (going coarser), a
 * block shows if any of them had one, so thin walls are kept.
 */
export function regrid(rows: boolean[][], from: Detail, to: Detail, height: number): boolean[][] {
  const width = rows[0]?.length ?? PLAYFIELD_WIDTH;
  const empty = () => Array<boolean>(width).fill(false);
  if (from === to) {
    const same = rows.slice(0, height).map((row) => [...row]);
    while (same.length < height) same.push(empty());
    return same;
  }
  const a = geometry(from).unit;
  const b = geometry(to).unit;
  const out = Array.from({ length: height }, empty);
  if (b < a) {
    // Finer: each new row copies the old row its middle falls in.
    out.forEach((row, r) => {
      const source = rows[Math.floor(((r + 0.5) * b) / a)];
      if (source) source.forEach((on, c) => (row[c] = on));
    });
  } else {
    // Coarser: each old row adds its blocks to the new row its middle falls in.
    rows.forEach((source, r) => {
      const row = out[Math.floor(((r + 0.5) * a) / b)];
      if (row) source.forEach((on, c) => (row[c] ||= on));
    });
  }
  return out;
}

/** The project at another detail, with its background and title picture redrawn to suit. */
export function changeDetail(project: Project, to: Detail): Project {
  const from = project.detail ?? 'standard';
  const g = geometry(to);
  const yMax = g.rows * g.unit;
  return {
    ...project,
    detail: to,
    playfield: regrid(project.playfield, from, to, g.rows),
    moreScreens: (project.moreScreens ?? []).map((rows) => regrid(rows, from, to, g.rows)),
    title: { ...project.title, picture: regrid(project.title.picture, from, to, titlePictureHeight(to)) },
    player: { ...project.player, startY: Math.min(yMax, project.player.startY) },
    enemy: { ...project.enemy, startY: Math.min(yMax, project.enemy.startY) },
    goal: { ...project.goal, y: Math.min(yMax, Math.max(GOAL_HEIGHT, project.goal.y)) },
  };
}

/** A player sprite is always 8 pixels wide on the 2600. */
export const SPRITE_WIDTH = 8;
export const SPRITE_MAX_HEIGHT = 16;

/** Lives are drawn as pips beside the score; four fit. */
export const MAX_LIVES = 4;

export interface Sprite {
  /** Rows from top to bottom; each row has SPRITE_WIDTH pixels. */
  rows: boolean[][];
  /** 2600 colour value ($00-$FE). */
  color: number;
}

export interface Player {
  sprite: Sprite;
  startX: number;
  startY: number;
  /** Pixels moved per frame while the joystick is held (1-4). */
  speed: number;
}

/** How the second sprite moves on its own. */
export type Behavior = 'still' | 'chase' | 'patrol-h' | 'patrol-v';
export const BEHAVIORS: Behavior[] = ['still', 'chase', 'patrol-h', 'patrol-v'];
export type Pace = 'slow' | 'medium' | 'fast';
export const PACES: Pace[] = ['slow', 'medium', 'fast'];

/** The second sprite: an enemy, a coin, a key... whatever the rules make it. */
export interface Enemy {
  enabled: boolean;
  /** Shown in rule cards, e.g. "Ghost" or "Coin". */
  name: string;
  sprite: Sprite;
  startX: number;
  startY: number;
  behavior: Behavior;
  pace: Pace;
}

export type TriggerType = 'touch' | 'fire' | 'timer' | 'no-lives' | 'score' | 'wall' | 'edge' | 'place' | 'shot' | 'hit';
export type Edge = 'top' | 'bottom' | 'left' | 'right';
export type ActionType =
  | 'score'
  | 'lose-life'
  | 'player-home'
  | 'enemy-home'
  | 'enemy-random'
  | 'sound'
  | 'game-over'
  | 'gain-life'
  | 'flash'
  | 'goal-random'
  | 'enemy-faster'
  | 'enemy-slower'
  | 'shoot'
  | 'enemy-shoot'
  | 'next-screen';
export type SoundName = 'beep' | 'coin' | 'zap' | 'boom';

/** "When ..." Every field is always present so forms can bind to it. */
export interface Trigger {
  type: TriggerType;
  /** Only used by the timer trigger. */
  seconds: number;
  /** Only used by the score trigger: the score that sets it off, once a game. */
  score: number;
  /** Only used by the edge trigger. */
  edge: Edge;
}

/** "... then". Fields a given action doesn't use are ignored. */
export interface Action {
  type: ActionType;
  /** Only used by the score action. */
  points: number;
  /** Only used by the sound action. */
  sound: SoundName;
}

export interface Rule {
  id: string;
  when: Trigger;
  then: Action[];
}

/** A screen shown before the game, with a menu of settings. */
export interface TitleScreen {
  enabled: boolean;
  /** The picture above the menu, titlePictureHeight(detail) rows of PLAYFIELD_WIDTH blocks. */
  picture: boolean[][];
  /** Colour of the picture, the menu words and the arrows. */
  color: number;
  backgroundColor: number;
  /** Offer Easy, Medium and Hard. They change how fast the second sprite moves. */
  difficulty: boolean;
  /** Offer switching the sound effects off. */
  soundSwitch: boolean;
  /** Offer switching the tune off. */
  musicSwitch: boolean;
}

export interface Project {
  schema: 2;
  name: string;
  /** How fine the background is. */
  detail: Detail;
  backgroundColor: number;
  playfieldColor: number;
  /** geometry(detail).rows rows of PLAYFIELD_WIDTH blocks. */
  playfield: boolean[][];
  /** When true, sprites can't move through the playfield. */
  solidWalls: boolean;
  /**
   * Thin gaps between background rows. batari Basic needs missile 0 to join
   * the rows up, so leaving the gaps frees it for the second sprite's shot.
   */
  rowGaps: boolean;
  player: Player;
  enemy: Enemy;
  /** Lives at the start of a game (0 = this game doesn't use lives). */
  lives: number;
  scoreColor: number;
  rules: Rule[];
  /** The tune made on the Music tab. */
  song: Song;
  /** When true, the game plays the tune while it runs. */
  playSong: boolean;
  title: TitleScreen;
  /** Words for the pages made on the Share tab. */
  share: ShareInfo;
  /** The goal: a small block the player can reach, used by "reaches the goal" rules. */
  goal: Goal;
  /** Screens after the first (which is `playfield`), reached by "go to the next screen". */
  moreScreens: boolean[][][];
}

/** One screen plus up to three more: each costs cartridge space, not memory. */
export const MAX_SCREENS = 4;

/** Every screen's walls, the first one first. */
export const allScreens = (project: Pick<Project, 'playfield' | 'moreScreens'>) => [project.playfield, ...project.moreScreens];

/** Where the goal is, in the same units as a sprite's start (y is its bottom row). */
export interface Goal {
  x: number;
  y: number;
}

/** The goal is drawn by the console's ball: 4 pixels wide and this many rows tall. */
export const GOAL_HEIGHT = 8;

/** Does any rule use the goal? Only then is it drawn, and placed on the Screen tab. */
export function usesGoal(project: Pick<Project, 'rules'>): boolean {
  return project.rules.some((r) => r.when.type === 'place' || r.then.some((a) => a.type === 'goal-random'));
}

/** What a shared game's page says about it, besides what the game itself shows. */
export interface ShareInfo {
  /** Who made it, as it should appear on the page. */
  author: string;
  /** One line under the name. */
  tagline: string;
  /** A paragraph or two about the game. Blank lines start new paragraphs. */
  description: string;
  /** Thanks and sources, one per line. */
  credits: string;
  /** The picture at the top of the landing page. */
  hero: HeroChoice;
  /** Where parts of the game came from, recorded as they arrive. The designer can edit or remove each. */
  sources: Source[];
  /** How others may use the game. */
  licence: Licence;
}

/** One part of the game that came from somewhere else. */
export interface Source {
  id: string;
  /**
   * What put it there, so a newer copy of the same part replaces the older
   * one: 'learn-player', 'learn-enemy', 'learn-screen', 'ai-design', 'ai-words'.
   * Empty for sources the designer added.
   */
  key: string;
  kind: 'cartridge' | 'ai' | 'person';
  /** What in the game it is, such as "The player sprite". */
  what: string;
  /** Where it came from, such as "a cartridge file named river.bin". */
  from: string;
  /** The day it was added, as YYYY-MM-DD. */
  added: string;
}

export type CodeLicence = 'none' | 'MIT' | 'GPL-3.0-or-later' | 'CC0-1.0';
export type ArtLicence = 'none' | 'CC-BY-4.0' | 'CC-BY-SA-4.0' | 'CC0-1.0';

/** The program (the cartridge and its code) and the art (pictures, music, words) can have different licences. */
export interface Licence {
  code: CodeLicence;
  art: ArtLicence;
}

export const CODE_LICENCES: CodeLicence[] = ['none', 'MIT', 'GPL-3.0-or-later', 'CC0-1.0'];
export const ART_LICENCES: ArtLicence[] = ['none', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0'];

/** Today's date where the designer is, as YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Adds a source, replacing an older one put there the same way. */
export function addSource(share: ShareInfo, source: Omit<Source, 'id' | 'added'>): void {
  const entry: Source = { ...source, id: newId(), added: today() };
  const at = source.key ? share.sources.findIndex((s) => s.key === source.key) : -1;
  if (at >= 0) share.sources[at] = entry;
  else share.sources.push(entry);
}

export type HeroKind = 'still' | 'gif' | 'slideshow' | 'upload';
export const HERO_KINDS: HeroKind[] = ['still', 'gif', 'slideshow', 'upload'];

export interface HeroChoice {
  kind: HeroKind;
  /** Which moment, for a still. */
  moment: number;
  /** A slow pan and zoom over a still, a slideshow or an uploaded picture. */
  kenBurns: boolean;
  /** The uploaded picture as a data URL, or empty. */
  upload: string;
}

/** The largest uploaded picture kept, as a data URL, so projects stay small enough to save. */
export const UPLOAD_LIMIT = 1_500_000;

/** Strict raster base64 data URL check (rejects SVG, HTML/quote breakouts, and non-base64). */
const RASTER_DATA_URL = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;
export function isSafeImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && RASTER_DATA_URL.test(value);
}

export function defaultShare(): ShareInfo {
  return {
    author: '',
    tagline: '',
    description: '',
    credits: '',
    hero: { kind: 'still', moment: 0, kenBurns: false, upload: '' },
    sources: [],
    licence: { code: 'none', art: 'none' },
  };
}

export const TRIGGER_TYPES: TriggerType[] = ['touch', 'shot', 'hit', 'fire', 'timer', 'score', 'wall', 'edge', 'place', 'no-lives'];
export const EDGES: Edge[] = ['top', 'bottom', 'left', 'right'];
/** Scores a "when the score reaches" rule can wait for. */
export const SCORE_TARGETS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
export const ACTION_TYPES: ActionType[] = [
  'score',
  'lose-life',
  'player-home',
  'enemy-home',
  'enemy-random',
  'gain-life',
  'enemy-faster',
  'enemy-slower',
  'goal-random',
  'shoot',
  'enemy-shoot',
  'next-screen',
  'flash',
  'sound',
  'game-over',
];
export const SOUND_NAMES: SoundName[] = ['beep', 'coin', 'zap', 'boom'];
export const SCORE_STEPS = [1, 5, 10, 25, 50, 100];

let nextId = 1;
export function newId(): string {
  return `r${Date.now().toString(36)}${(nextId++).toString(36)}`;
}

export function newAction(type: ActionType = 'score'): Action {
  return { type, points: 10, sound: 'beep' };
}

export function newRule(type: TriggerType = 'touch'): Rule {
  return { id: newId(), when: { type, seconds: 1, score: 100, edge: 'top' }, then: [newAction()] };
}

/** Rule text, shared by the editor and the generated code's comments. */
export function describeTrigger(trigger: Trigger, enemyName: string): string {
  switch (trigger.type) {
    case 'touch':
      return `the player touches ${enemyName}`;
    case 'fire':
      return 'the fire button is pressed';
    case 'timer':
      return trigger.seconds === 1 ? 'every second' : `every ${trigger.seconds} seconds`;
    case 'no-lives':
      return 'there are no lives left';
    case 'score':
      return `the score reaches ${trigger.score}`;
    case 'wall':
      return 'the player bumps into a wall';
    case 'edge':
      return `the player reaches the ${trigger.edge} edge`;
    case 'place':
      return 'the player reaches the goal';
    case 'shot':
      return `a shot hits ${enemyName}`;
    case 'hit':
      return `a shot from ${enemyName} hits the player`;
  }
}

export function describeAction(action: Action, enemyName: string): string {
  switch (action.type) {
    case 'score':
      return `add ${action.points} to the score`;
    case 'lose-life':
      return 'lose a life';
    case 'player-home':
      return 'send the player back to the start';
    case 'enemy-home':
      return `send ${enemyName} back to its start`;
    case 'enemy-random':
      return `move ${enemyName} to a random place`;
    case 'sound':
      return `play the ${action.sound} sound`;
    case 'game-over':
      return 'end the game';
    case 'gain-life':
      return 'gain a life';
    case 'flash':
      return 'flash the screen';
    case 'goal-random':
      return 'move the goal to a random place';
    case 'enemy-faster':
      return `make ${enemyName} faster`;
    case 'enemy-slower':
      return `make ${enemyName} slower`;
    case 'shoot':
      return 'fire a shot';
    case 'enemy-shoot':
      return `${enemyName} fires a shot at the player`;
    case 'next-screen':
      return 'go to the next screen';
  }
}

function parseRows(picture: string): boolean[][] {
  return picture
    .trim()
    .split('\n')
    .map((line) => [...line.trim()].map((ch) => ch === 'X'));
}

/** A starter project: dodge the ghost for as long as you can. */
export function defaultProject(): Project {
  return {
    schema: 2,
    name: 'My first game',
    detail: 'standard',
    backgroundColor: 0x00,
    playfieldColor: 0x84,
    playfield: parseRows(`
XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
X..............................X
X..............................X
X.......XXXX........XXXX.......X
X..............................X
X..............................X
X..............................X
X.......XXXX........XXXX.......X
X..............................X
X..............................X
XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`),
    solidWalls: true,
    rowGaps: false,
    player: {
      sprite: {
        color: 0x1e,
        rows: parseRows(`
...XX...
..XXXX..
...XX...
.XXXXXX.
X.XXXX.X
..XXXX..
..X..X..
.XX..XX.`),
      },
      startX: 33,
      startY: 48,
      speed: 1,
    },
    enemy: {
      enabled: true,
      name: 'Ghost',
      sprite: {
        color: 0x46,
        rows: parseRows(`
..XXXX..
.XXXXXX.
XX.XX.XX
XX.XX.XX
XXXXXXXX
XXXXXXXX
XXXXXXXX
X.XX.XX.`),
      },
      startX: 121,
      startY: 48,
      behavior: 'chase',
      pace: 'medium',
    },
    lives: 3,
    scoreColor: 0x0e,
    rules: [
      {
        id: 'starter-caught',
        when: { type: 'touch', seconds: 1, score: 100, edge: 'top' },
        then: [
          { type: 'lose-life', points: 10, sound: 'beep' },
          { type: 'sound', points: 10, sound: 'boom' },
          { type: 'player-home', points: 10, sound: 'beep' },
          { type: 'enemy-home', points: 10, sound: 'beep' },
        ],
      },
      {
        id: 'starter-survive',
        when: { type: 'timer', seconds: 1, score: 100, edge: 'top' },
        then: [{ type: 'score', points: 10, sound: 'beep' }],
      },
      {
        id: 'starter-over',
        when: { type: 'no-lives', seconds: 1, score: 100, edge: 'top' },
        then: [{ type: 'game-over', points: 10, sound: 'beep' }],
      },
    ],
    song: defaultSong(),
    playSong: false,
    title: defaultTitle(),
    share: defaultShare(),
    goal: { x: 121, y: 40 },
    moreScreens: [],
  };
}

export function defaultTitle(): TitleScreen {
  return {
    enabled: false,
    picture: emptyRows(PLAYFIELD_WIDTH, titlePictureHeight()),
    color: 0x1e,
    backgroundColor: 0x00,
    difficulty: true,
    soundSwitch: true,
    musicSwitch: true,
  };
}

/** An empty project for the from-scratch walkthrough: no pictures, walls or rules. */
export function blankProject(): Project {
  const base = defaultProject();
  return {
    ...base,
    name: 'My game',
    playfield: emptyRows(PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT),
    solidWalls: false,
    rowGaps: false,
    player: { ...base.player, sprite: { color: 0x0e, rows: emptyRows(SPRITE_WIDTH, SPRITE_MAX_HEIGHT) }, speed: 1 },
    enemy: {
      ...base.enemy,
      enabled: false,
      name: '',
      sprite: { color: 0x1e, rows: emptyRows(SPRITE_WIDTH, SPRITE_MAX_HEIGHT) },
      behavior: 'still',
      pace: 'slow',
    },
    lives: 0,
    rules: [],
  };
}

export function emptyRows(width: number, height: number): boolean[][] {
  return Array.from({ length: height }, () => Array<boolean>(width).fill(false));
}

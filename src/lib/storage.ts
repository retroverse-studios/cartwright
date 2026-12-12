// Keeps the current project in this browser between visits.
// Storage can be unavailable (private windows, blocked site data), so every
// access is wrapped and the app works without it.
import { X_MAX, yMaxFor } from './codegen';
import {
  ACTION_TYPES,
  BEHAVIORS,
  MAX_LIVES,
  PACES,
  PLAYFIELD_WIDTH,
  SOUND_NAMES,
  SPRITE_MAX_HEIGHT,
  SPRITE_WIDTH,
  DETAILS,
  GOAL_HEIGHT,
  MAX_SCREENS,
  EDGES,
  SCORE_TARGETS,
  TRIGGER_TYPES,
  geometry,
  isSafeImageDataUrl,
  titlePictureHeight,
  type Behavior,
  type Detail,
  type Pace,
  defaultProject,
  defaultShare,
  ART_LICENCES,
  CODE_LICENCES,
  type ArtLicence,
  type CodeLicence,
  type Source,
  HERO_KINDS,
  UPLOAD_LIMIT,
  type HeroChoice,
  type HeroKind,
  defaultTitle,
  type ShareInfo,
  type TitleScreen,
  newId,
  type Action,
  type Project,
  type Rule,
} from './project';
import { normalizeSong } from './music';

const KEY = 'cartwright.project.v1';
const MAX_RULES = 50;
const MAX_ACTIONS_PER_RULE = 20;

/** Pads or crops a grid to an exact size so editors always get a full grid. */
function fitRows(rows: unknown, width: number, height: number): boolean[][] {
  const src = Array.isArray(rows) ? rows : [];
  return Array.from({ length: height }, (_, r) => {
    const row = Array.isArray(src[r]) ? src[r] : [];
    return Array.from({ length: width }, (_, c) => row[c] === true);
  });
}

const num = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const clampInt = (value: unknown, low: number, high: number, fallback: number) =>
  Math.min(high, Math.max(low, Math.round(num(value, fallback))));
const color = (value: unknown, fallback: number) => Math.min(0xfe, Math.max(0, Math.round(num(value, fallback)) & ~1));
const obj = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

function fitRules(input: unknown): Rule[] | null {
  if (!Array.isArray(input)) return null;
  const rules: Rule[] = [];
  for (const raw of input) {
    if (rules.length >= MAX_RULES) break;
    const r = obj(raw);
    const when = obj(r.when);
    if (!TRIGGER_TYPES.includes(when.type as Rule['when']['type'])) continue;
    const then: Action[] = [];
    for (const rawAction of Array.isArray(r.then) ? r.then : []) {
      if (then.length >= MAX_ACTIONS_PER_RULE) break;
      const a = obj(rawAction);
      if (!ACTION_TYPES.includes(a.type as Action['type'])) continue;
      then.push({
        type: a.type as Action['type'],
        points: clampInt(a.points, 1, 1000, 10),
        sound: SOUND_NAMES.includes(a.sound as Action['sound']) ? (a.sound as Action['sound']) : 'beep',
      });
    }
    rules.push({
      id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : newId(),
      when: {
        type: when.type as Rule['when']['type'],
        seconds: clampInt(when.seconds, 1, 60, 1),
        score: SCORE_TARGETS.includes(when.score as number) ? (when.score as number) : 100,
        edge: EDGES.includes(when.edge as Rule['when']['edge']) ? (when.edge as Rule['when']['edge']) : 'top',
      },
      then,
    });
  }
  return rules;
}

/** A title screen from a file, or the default (switched off) if it has none. */
function fitTitle(input: unknown, detail: Detail): TitleScreen {
  const base = defaultTitle();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const t = input as Partial<TitleScreen>;
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  return {
    enabled: flag(t.enabled, base.enabled),
    picture: fitRows(t.picture, PLAYFIELD_WIDTH, titlePictureHeight(detail)),
    color: color(t.color, base.color),
    backgroundColor: color(t.backgroundColor, base.backgroundColor),
    difficulty: flag(t.difficulty, base.difficulty),
    soundSwitch: flag(t.soundSwitch, base.soundSwitch),
    musicSwitch: flag(t.musicSwitch, base.musicSwitch),
  };
}

/** The Share tab's words from a file, each cut to a sensible length. */
function fitShare(input: unknown): ShareInfo {
  const base = defaultShare();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const s = input as Partial<ShareInfo>;
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
  const licence = obj(s.licence);
  return {
    author: text(s.author, 80),
    tagline: text(s.tagline, 120),
    description: text(s.description, 4000),
    credits: text(s.credits, 2000),
    hero: fitHero(s.hero, base.hero),
    sources: fitSources(s.sources),
    licence: {
      code: CODE_LICENCES.includes(licence.code as CodeLicence) ? (licence.code as CodeLicence) : 'none',
      art: ART_LICENCES.includes(licence.art as ArtLicence) ? (licence.art as ArtLicence) : 'none',
    },
  };
}

function fitSources(input: unknown): Source[] {
  if (!Array.isArray(input)) return [];
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
  return input
    .filter((s): s is Partial<Source> => !!s && typeof s === 'object' && !Array.isArray(s))
    .slice(0, 50)
    .map((s) => ({
      id: text(s.id, 40) || newId(),
      key: text(s.key, 40),
      kind: s.kind === 'cartridge' || s.kind === 'ai' ? s.kind : 'person',
      what: text(s.what, 200),
      from: text(s.from, 300),
      added: text(s.added, 10),
    }));
}

function fitHero(input: unknown, base: HeroChoice): HeroChoice {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const h = input as Partial<HeroChoice>;
  const upload = isSafeImageDataUrl(h.upload) && h.upload.length <= UPLOAD_LIMIT ? h.upload : '';
  return {
    kind: HERO_KINDS.includes(h.kind as HeroKind) ? (h.kind as HeroKind) : base.kind,
    moment: clampInt(h.moment, 0, 10, 0),
    kenBurns: h.kenBurns === true,
    upload,
  };
}

/**
 * Makes any loaded (or default) project safe for the editors. Projects saved
 * by the first version (schema 1) had no second sprite or rules; they keep
 * what they had and get the second sprite switched off.
 */
export function normalize(input: Partial<Project> | null | undefined): Project {
  const base = defaultProject();
  const raw = obj(input);
  const old = raw.schema === 1;
  const detail: Detail = DETAILS.includes(raw.detail as Detail) ? (raw.detail as Detail) : 'standard';
  const yMax = yMaxFor(detail);
  const rows = geometry(detail).rows;
  const rawPlayer = obj(raw.player);
  const rawPlayerSprite = obj(rawPlayer.sprite);
  const rawEnemy = obj(raw.enemy);
  const rawEnemySprite = obj(rawEnemy.sprite);
  const rawGoal = obj(raw.goal);

  const p: Project = {
    schema: 2,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : base.name,
    detail,
    backgroundColor: color(raw.backgroundColor, base.backgroundColor),
    playfieldColor: color(raw.playfieldColor, base.playfieldColor),
    playfield: fitRows(raw.playfield, PLAYFIELD_WIDTH, rows),
    moreScreens: (Array.isArray(raw.moreScreens) ? raw.moreScreens : [])
      .slice(0, MAX_SCREENS - 1)
      .map((screen: unknown) => fitRows(screen, PLAYFIELD_WIDTH, rows)),
    solidWalls: typeof raw.solidWalls === 'boolean' ? raw.solidWalls : base.solidWalls,
    rowGaps: raw.rowGaps === true,
    player: {
      sprite: {
        rows: fitRows(rawPlayerSprite.rows, SPRITE_WIDTH, SPRITE_MAX_HEIGHT),
        color: color(rawPlayerSprite.color, base.player.sprite.color),
      },
      startX: clampInt(rawPlayer.startX, 1, X_MAX, base.player.startX),
      startY: clampInt(rawPlayer.startY, 1, yMax, base.player.startY),
      speed: clampInt(rawPlayer.speed, 1, 4, base.player.speed),
    },
    enemy: {
      enabled: typeof rawEnemy.enabled === 'boolean' ? rawEnemy.enabled : base.enemy.enabled,
      name: typeof rawEnemy.name === 'string' ? rawEnemy.name.slice(0, 40) : base.enemy.name,
      sprite: {
        rows: fitRows(rawEnemySprite.rows, SPRITE_WIDTH, SPRITE_MAX_HEIGHT),
        color: color(rawEnemySprite.color, base.enemy.sprite.color),
      },
      startX: clampInt(rawEnemy.startX, 1, X_MAX, base.enemy.startX),
      startY: clampInt(rawEnemy.startY, 1, yMax, base.enemy.startY),
      behavior: BEHAVIORS.includes(rawEnemy.behavior as Behavior) ? (rawEnemy.behavior as Behavior) : base.enemy.behavior,
      pace: PACES.includes(rawEnemy.pace as Pace) ? (rawEnemy.pace as Pace) : base.enemy.pace,
    },
    lives: clampInt(raw.lives, 0, MAX_LIVES, base.lives),
    scoreColor: color(raw.scoreColor, base.scoreColor),
    rules: fitRules(raw.rules) ?? base.rules,
    // Projects saved before the Music tab have no tune; they get the starter one, switched off.
    song: normalizeSong(raw.song),
    playSong: raw.playSong === true,
    title: fitTitle(raw.title, detail),
    share: fitShare(raw.share),
    goal: {
      x: clampInt(rawGoal.x, 1, X_MAX, base.goal.x),
      y: clampInt(rawGoal.y, GOAL_HEIGHT, yMax, base.goal.y),
    },
  };
  if (old) {
    p.enemy.enabled = false;
    p.rules = [];
    p.lives = 0;
  }
  return p;
}

export function loadProject(): Project {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    // Fall through to the starter project.
  }
  return normalize(defaultProject());
}

/** Saves the project to browser storage. Returns false if storage is full or unavailable. */
export function saveProject(project: Project): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

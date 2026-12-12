// The game description an AI model writes and reads.
//
// It is the Project in a form that is easy for a language model: pictures are
// rows of text ("..XXXX.."), colours are a hue and a brightness, and positions
// are playfield blocks. Nothing a model returns is trusted: designToProject
// repairs or drops anything that would not make a working game, and says what
// it changed.
import { positionForCell, spawnPoints, spriteHeight, spriteHitsWall, X_MAX, Y_MAX, cellForPosition } from './codegen';
import { colorValue } from './palette';
import {
  ACTION_TYPES,
  BEHAVIORS,
  MAX_LIVES,
  PACES,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_WIDTH,
  SCORE_STEPS,
  SOUND_NAMES,
  SPRITE_MAX_HEIGHT,
  SPRITE_WIDTH,
  TRIGGER_TYPES,
  EDGES,
  SCORE_TARGETS,
  changeDetail,
  type Edge,
  defaultProject,
  newId,
  usesGoal,
  type Action,
  type ActionType,
  type Behavior,
  type Pace,
  type Project,
  type Rule,
  type SoundName,
  type TriggerType,
  GOAL_HEIGHT,
} from './project';

export interface DesignColor {
  /** 0-15: which colour (0 is grey). */
  hue: number;
  /** 0-7: how bright. */
  brightness: number;
}

export interface DesignSprite {
  /** Up to 16 rows of exactly 8 characters: X for a pixel, . for empty. */
  picture: string[];
  color: DesignColor;
  /** Playfield block where the sprite's top-left corner starts. */
  startColumn: number;
  startRow: number;
}

export interface GameDesign {
  name: string;
  /** Plain words for the person: what the game is and how to play it. */
  explanation: string;
  backgroundColor: DesignColor;
  wallColor: DesignColor;
  scoreColor: DesignColor;
  /** 11 rows of exactly 32 characters: X for a wall block, . for empty. */
  playfield: string[];
  solidWalls: boolean;
  lives: number;
  player: DesignSprite & { speed: number };
  second: DesignSprite & { inGame: boolean; name: string; movement: Behavior; pace: Pace };
  /** Where the goal block sits, for "place" rules: a column and row of the playfield. */
  goal: { column: number; row: number };
  rules: {
    when: TriggerType;
    /** Only for the timer trigger. */
    everySeconds: number;
    /** Only for the score trigger. */
    scoreReaches: number;
    /** Only for the edge trigger. */
    edge: Edge;
    then: { do: ActionType; points: number; sound: SoundName }[];
  }[];
}

// JSON Schema for the design. It uses only what strict structured outputs
// accept (no number ranges or string lengths); designToProject enforces those.
const color = {
  type: 'object',
  properties: { hue: { type: 'integer' }, brightness: { type: 'integer' } },
  required: ['hue', 'brightness'],
  additionalProperties: false,
};
const spriteProps = {
  picture: { type: 'array', items: { type: 'string' } },
  color,
  startColumn: { type: 'integer' },
  startRow: { type: 'integer' },
};
export const DESIGN_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    explanation: { type: 'string' },
    backgroundColor: color,
    wallColor: color,
    scoreColor: color,
    playfield: { type: 'array', items: { type: 'string' } },
    solidWalls: { type: 'boolean' },
    lives: { type: 'integer' },
    player: {
      type: 'object',
      properties: { ...spriteProps, speed: { type: 'integer' } },
      required: ['picture', 'color', 'startColumn', 'startRow', 'speed'],
      additionalProperties: false,
    },
    second: {
      type: 'object',
      properties: {
        ...spriteProps,
        inGame: { type: 'boolean' },
        name: { type: 'string' },
        movement: { type: 'string', enum: BEHAVIORS },
        pace: { type: 'string', enum: PACES },
      },
      required: ['picture', 'color', 'startColumn', 'startRow', 'inGame', 'name', 'movement', 'pace'],
      additionalProperties: false,
    },
    goal: {
      type: 'object',
      properties: { column: { type: 'integer' }, row: { type: 'integer' } },
      required: ['column', 'row'],
      additionalProperties: false,
    },
    rules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          when: { type: 'string', enum: TRIGGER_TYPES },
          everySeconds: { type: 'integer' },
          scoreReaches: { type: 'integer' },
          edge: { type: 'string', enum: EDGES },
          then: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                do: { type: 'string', enum: ACTION_TYPES },
                points: { type: 'integer' },
                sound: { type: 'string', enum: SOUND_NAMES },
              },
              required: ['do', 'points', 'sound'],
              additionalProperties: false,
            },
          },
        },
        required: ['when', 'everySeconds', 'scoreReaches', 'edge', 'then'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'name', 'explanation', 'backgroundColor', 'wallColor', 'scoreColor', 'playfield',
    'solidWalls', 'lives', 'player', 'second', 'goal', 'rules',
  ],
  additionalProperties: false,
} as const;

// ---------------- Project -> design ----------------

const toColor = (value: number): DesignColor => ({ hue: (value >> 4) & 0x0f, brightness: (value >> 1) & 0x07 });
const toPicture = (rows: boolean[][]) => rows.map((row) => row.map((on) => (on ? 'X' : '.')).join(''));

export function projectToDesign(input: Project): GameDesign {
  // The AI design format always uses the 11-row standard grid; regrid fine projects cleanly.
  const project = input.detail === 'standard' ? input : changeDetail(input, 'standard');
  const sprite = (who: Project['player'] | Project['enemy']): DesignSprite => {
    const height = spriteHeight(who.sprite.rows);
    const cell = cellForPosition(who.startX, who.startY, height);
    return {
      picture: toPicture(who.sprite.rows.slice(0, height)),
      color: toColor(who.sprite.color),
      startColumn: Math.round(cell.col),
      startRow: Math.round(cell.row),
    };
  };
  return {
    name: project.name,
    explanation: '',
    backgroundColor: toColor(project.backgroundColor),
    wallColor: toColor(project.playfieldColor),
    scoreColor: toColor(project.scoreColor),
    playfield: toPicture(project.playfield),
    solidWalls: project.solidWalls,
    lives: project.lives,
    player: { ...sprite(project.player), speed: project.player.speed },
    second: {
      ...sprite(project.enemy),
      inGame: project.enemy.enabled,
      name: project.enemy.name,
      movement: project.enemy.behavior,
      pace: project.enemy.pace,
    },
    goal: (() => {
      const cell = cellForPosition(project.goal.x, project.goal.y, GOAL_HEIGHT);
      return { column: Math.round(cell.col), row: Math.round(cell.row) };
    })(),
    rules: project.rules.map((rule) => ({
      when: rule.when.type,
      everySeconds: rule.when.seconds,
      scoreReaches: rule.when.score,
      edge: rule.when.edge,
      then: rule.then.map((a) => ({ do: a.type, points: a.points, sound: a.sound })),
    })),
  };
}

// ---------------- Design -> project ----------------

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, fallback: number) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const text = (v: unknown, fallback: string, max: number) =>
  (typeof v === 'string' && v.trim() ? v.trim() : fallback).slice(0, max);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

function fromPicture(v: unknown, width: number, height: number): boolean[][] {
  const rows = Array.isArray(v) ? v : [];
  return Array.from({ length: height }, (_, r) => {
    const line = typeof rows[r] === 'string' ? (rows[r] as string) : '';
    return Array.from({ length: width }, (_, c) => 'Xx#1'.includes(line[c] ?? '.') && line[c] !== undefined);
  });
}

function fromColor(v: unknown, fallback: number): number {
  if (!isObject(v)) return fallback;
  return colorValue(clamp(int(v.hue, 0), 0, 15), clamp(int(v.brightness, 4), 0, 7));
}

/** Two colours a person could tell apart on a TV. */
const distinct = (a: number, b: number) => Math.abs(((a >> 1) & 7) - ((b >> 1) & 7)) >= 2 || (a >> 4) !== (b >> 4);

export interface DesignResult {
  project: Project;
  explanation: string;
  /** What was repaired or left out, in plain words. */
  notes: string[];
}

export function designToProject(raw: unknown): DesignResult {
  const base = defaultProject();
  const notes: string[] = [];
  const d: Loose = isObject(raw) ? raw : {};
  if (!isObject(raw)) notes.push('The answer was not a game description, so the starter game was used.');

  const backgroundColor = fromColor(d.backgroundColor, base.backgroundColor);
  /** Keeps things visible against the background. */
  const visible = (value: number, what: string, report = true): number => {
    if (distinct(value, backgroundColor)) return value;
    if (report) notes.push(`The ${what} was the same colour as the background, so its brightness was changed.`);
    const brightness = (backgroundColor >> 1) & 7;
    return (value & 0xf0) | ((brightness >= 4 ? brightness - 4 : brightness + 4) << 1);
  };

  const playfield = Array.isArray(d.playfield)
    ? fromPicture(d.playfield, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT)
    : base.playfield;
  const solidWalls = typeof d.solidWalls === 'boolean' ? d.solidWalls : true;

  const rules: Rule[] = [];
  let dropped = 0;
  for (const r of Array.isArray(d.rules) ? d.rules.slice(0, 8) : []) {
    if (!isObject(r) || !TRIGGER_TYPES.includes(r.when as TriggerType)) {
      dropped++;
      continue;
    }
    const then: Action[] = [];
    for (const a of Array.isArray(r.then) ? r.then.slice(0, 6) : []) {
      if (!isObject(a) || !ACTION_TYPES.includes(a.do as ActionType)) {
        dropped++;
        continue;
      }
      const points = int(a.points, 10);
      then.push({
        type: a.do as ActionType,
        // The score steps on offer; pick the nearest.
        points: SCORE_STEPS.reduce((best, step) => (Math.abs(step - points) < Math.abs(best - points) ? step : best)),
        sound: oneOf(a.sound, SOUND_NAMES, 'beep'),
      });
    }
    if (then.length === 0) {
      if (!Array.isArray(r.then) || r.then.length === 0) dropped++;
      continue;
    }
    rules.push({
      id: newId(),
      when: {
        type: r.when as TriggerType,
        seconds: clamp(int(r.everySeconds, 1), 1, 60),
        // The score targets on offer; pick the nearest.
        score: SCORE_TARGETS.reduce((best, t) => (Math.abs(t - int(r.scoreReaches, 100)) < Math.abs(best - int(r.scoreReaches, 100)) ? t : best)),
        edge: oneOf(r.edge, EDGES, 'top'),
      },
      then,
    });
  }
  if (dropped) notes.push(`${dropped} rule ${dropped === 1 ? 'step was' : 'steps were'} left out because Cartwright has no such rule yet.`);
  if (Array.isArray(d.rules) && d.rules.length > 8) notes.push('Only the first 8 rules were kept.');

  const sprite = (v: unknown, fallback: Project['player']['sprite'], what: string, active = true) => {
    const s: Loose = isObject(v) ? v : {};
    let rows = fromPicture(s.picture, SPRITE_WIDTH, SPRITE_MAX_HEIGHT);
    if (!rows.some((row) => row.some(Boolean))) {
      if (active) notes.push(`The ${what} had no picture, so a starter picture was used.`);
      rows = fromPicture(
        fallback.rows.map((row) => row.map((on) => (on ? 'X' : '.')).join('')),
        SPRITE_WIDTH,
        SPRITE_MAX_HEIGHT,
      );
    }
    const height = spriteHeight(rows);
    const want = positionForCell(
      clamp(int(s.startColumn, 4), 0, PLAYFIELD_WIDTH - 2),
      clamp(int(s.startRow, 5), 0, PLAYFIELD_HEIGHT - 1),
      height,
    );
    return {
      rows,
      height,
      color: visible(fromColor(s.color, fallback.color), what, active),
      x: clamp(want.x, 1, X_MAX),
      y: clamp(want.y, height, Y_MAX),
    };
  };

  /** The free place nearest to (x, y), or the same place if it is already free. */
  const clearOfWalls = (x: number, y: number, height: number, what: string, report = true, maxCol = PLAYFIELD_WIDTH - 2) => {
    if (!solidWalls || !spriteHitsWall(playfield, x, y, height)) return { x, y };
    let best = { x, y };
    let bestDistance = Infinity;
    for (let yy = height; yy <= Y_MAX; yy += 2) {
      for (let xx = 17; xx <= 17 + maxCol * 4; xx += 2) {
        if (spriteHitsWall(playfield, xx, yy, height)) continue;
        const distance = (xx - x) ** 2 + (yy - y) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { x: xx, y: yy };
        }
      }
    }
    if (bestDistance === Infinity) {
      if (report) notes.push(`There is no room for the ${what} between the walls.`);
      return { x, y };
    }
    if (report) notes.push(`The ${what} started inside a wall, so it was moved to the nearest free place.`);
    return best;
  };

  const p = sprite(d.player, base.player.sprite, 'player');
  const playerAt = clearOfWalls(p.x, p.y, p.height, 'player');

  const second: Loose = isObject(d.second) ? d.second : {};
  const enabled = typeof second.inGame === 'boolean' ? second.inGame : true;
  const e = sprite(d.second, base.enemy.sprite, 'second sprite', enabled);
  let enemyAt = clearOfWalls(e.x, e.y, e.height, 'second sprite', enabled);
  const g: Loose = isObject(d.goal) ? d.goal : {};
  const goalWant = positionForCell(
    clamp(int(g.column, 28), 0, PLAYFIELD_WIDTH - 1),
    clamp(int(g.row, 4), 0, PLAYFIELD_HEIGHT - 1),
    GOAL_HEIGHT,
  );
  const goalUsed = usesGoal({ rules });
  const goalAt = clearOfWalls(clamp(goalWant.x, 1, X_MAX), clamp(goalWant.y, GOAL_HEIGHT, Y_MAX), GOAL_HEIGHT, 'goal', goalUsed, PLAYFIELD_WIDTH - 1);
  const overlaps =
    Math.abs(enemyAt.x - playerAt.x) < SPRITE_WIDTH + 4 &&
    enemyAt.y - e.height < playerAt.y + 4 &&
    playerAt.y - p.height < enemyAt.y + 4;
  if (enabled && overlaps) {
    // Starting on top of each other would set off "touch" rules straight away.
    const places = spawnPoints(solidWalls ? playfield : [], e.height, enemyAt);
    const far = places.reduce((a, b) =>
      (b.x - playerAt.x) ** 2 + (b.y - playerAt.y) ** 2 > (a.x - playerAt.x) ** 2 + (a.y - playerAt.y) ** 2 ? b : a,
    );
    if (far.x !== enemyAt.x || far.y !== enemyAt.y) {
      enemyAt = far;
      notes.push('The two sprites started on top of each other, so the second one was moved away.');
    }
  }

  let lives = clamp(int(d.lives, 0), 0, MAX_LIVES);

  if (lives > 0 && !rules.some((rule) => rule.then.some((a) => a.type === 'lose-life'))) {
    lives = 0;
    notes.push('The game had lives but no rule that takes one away, so lives were switched off.');
  }

  const project: Project = {
    schema: 2,
    name: text(d.name, 'My game', 40),
    // A model draws the standard background; the caller changes it to the person's detail.
    detail: 'standard',
    backgroundColor,
    playfieldColor: visible(fromColor(d.wallColor, base.playfieldColor), 'walls'),
    playfield,
    solidWalls,
    // The second sprite's shot needs the console's other missile, which joined-up rows use.
    rowGaps: rules.some((r) => r.then.some((a) => a.type === 'enemy-shoot')),
    player: {
      sprite: { rows: p.rows, color: p.color },
      startX: playerAt.x,
      startY: playerAt.y,
      speed: clamp(int(isObject(d.player) ? d.player.speed : 1, 1), 1, 4),
    },
    enemy: {
      enabled,
      name: text(second.name, 'Enemy', 16),
      sprite: { rows: e.rows, color: e.color },
      startX: enemyAt.x,
      startY: enemyAt.y,
      behavior: oneOf(second.movement, BEHAVIORS, 'still'),
      pace: oneOf(second.pace, PACES, 'medium'),
    },
    lives,
    goal: goalAt,
    moreScreens: [],
    scoreColor: visible(fromColor(d.scoreColor, base.scoreColor), 'score'),
    rules,
    // A model designs the game, not the music. The caller keeps the person's tune.
    song: base.song,
    playSong: false,
    // Nor the title screen; the caller keeps the person's.
    title: base.title,
    share: base.share,
  };

  return { project, explanation: text(d.explanation, '', 600), notes };
}

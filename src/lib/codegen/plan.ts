// First stage of code generation: validates rules, derives feature flags,
// and allocates batari Basic variables for a Project.
import { isEmpty, songToBasicParts, type BasicMusic } from '../music';
import { menuLines, type MenuLine } from '../title';
import {
  EDGES,
  GOAL_HEIGHT,
  MAX_LIVES,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_WIDTH,
  SPRITE_WIDTH,
  allScreens,
  geometry,
  usesGoal,
  type Action,
  type Edge,
  type Pace,
  type Project,
  type Rule,
  type TitleScreen,
} from '../project';

/** Limits of the standard kernel's coordinate system. */
export const X_MIN = 1;
export const X_MAX = 152;
export const Y_MAX = 88;

/** batari Basic's standard kernel leaves 26 one-byte variables (a-z) for the game. */
export const VARIABLES_TOTAL = 26;
/** A Superchip holds the background, which frees 48 more (var0 to var47). */
export const SUPERCHIP_VARIABLES = 48;

export type Direction = 'left' | 'right' | 'up' | 'down';

/** Every pace the second sprite can have, slowest first. Easy and Hard use the ends. */
export type MovePace = 'crawl' | Pace | 'dash';
export const PACE_LADDER: MovePace[] = ['crawl', 'slow', 'medium', 'fast', 'dash'];

export class TooManyVariablesError extends Error {
  constructor(total = VARIABLES_TOTAL) {
    super(
      `This game needs more than ${total} variables. Remove a timer rule to free some${total === VARIABLES_TOTAL ? ', or choose the fine background on the Screen tab, which brings 48 more' : ''}.`,
    );
  }
}

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));

export const plain = (text: string) => text.replace(/[^A-Za-z0-9 _-]/g, '').trim();

/** The lowest a sprite can go: the bottom of the background's last row. */
export function yMaxFor(detail: Project['detail'] = 'standard'): number {
  const g = geometry(detail);
  return g.rows * g.unit;
}

/** Rows with at least one pixel set, keeping the sprite's top-left anchored. */
export function trimmedSpriteRows(rows: boolean[][]): boolean[][] {
  let last = rows.length - 1;
  while (last >= 0 && !rows[last].some(Boolean)) last--;
  const kept = rows.slice(0, last + 1);
  return kept.length > 0 ? kept : [Array<boolean>(SPRITE_WIDTH).fill(false)];
}

export function spriteHeight(rows: boolean[][]): number {
  return trimmedSpriteRows(rows).length;
}

/**
 * Would a sprite at (x, y) overlap a playfield block? Mirrors the wall check
 * in the generated code: blocks are 4 pixels wide and `unit` units tall.
 */
export function spriteHitsWall(playfield: boolean[][], x: number, y: number, height: number, unit = 8): boolean {
  if (x < 10) return false;
  const colFirst = x > 16 ? Math.floor((x - 17) / 4) : 0;
  if (colFirst > PLAYFIELD_WIDTH - 1) return false;
  const colLast = Math.min(PLAYFIELD_WIDTH - 1, Math.floor((x - 10) / 4));
  const rowFirst = Math.max(0, Math.floor((y - height) / unit));
  const rowLast = Math.min(Math.max(PLAYFIELD_HEIGHT, playfield.length) - 1, Math.floor((y - 1) / unit));
  for (let r = rowFirst; r <= rowLast; r++) {
    for (let c = colFirst; c <= colLast; c++) {
      if (playfield[r]?.[c]) return true;
    }
  }
  return false;
}

/** Sixteen places a sprite can appear without touching a wall, spread over the screen. */
export function spawnPoints(playfield: boolean[][], height: number, fallback: { x: number; y: number }, unit = 8, yMax = Y_MAX) {
  const free: { x: number; y: number }[] = [];
  for (let y = height; y <= yMax; y += 4) {
    for (let col = 0; col < PLAYFIELD_WIDTH - 1; col++) {
      const x = 17 + col * 4;
      if (!spriteHitsWall(playfield, x, y, height, unit)) free.push({ x, y });
    }
  }
  if (free.length === 0) return Array.from({ length: 16 }, () => fallback);
  // Step through the free places with a stride that has no common factor with
  // the list length, so the sixteen picks land all over the screen.
  let stride = Math.max(1, Math.floor(free.length / 16) | 1);
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  while (gcd(stride, free.length) !== 1) stride++;
  return Array.from({ length: 16 }, (_, i) => free[(i * stride + Math.floor(stride / 2)) % free.length]);
}

/** The ball draws one pixel left of a sprite at the same x, and slightly lower. */
export const ballAt = (at: { x: number; y: number }) => ({ x: at.x + 1, y: Math.max(GOAL_HEIGHT, at.y - 3) });

export interface CodegenPlan {
  project: Project;
  warnings: string[];
  fine: boolean;
  grid: ReturnType<typeof geometry>;
  yMax: number;
  variablesTotal: number;
  playerRows: boolean[][];
  playerHeight: number;
  playerSpeed: number;
  playerStart: { x: number; y: number };
  hasEnemy: boolean;
  gaps: boolean;
  pm: 'missile0' | 'missile1';
  enemyRows: boolean[][];
  enemyHeight: number;
  enemyStart: { x: number; y: number };
  enemyName: string;
  enemyMoves: boolean;
  startLives: number;
  showLives: boolean;
  walls: boolean;
  rules: Rule[];
  touchRules: Rule[];
  fireRules: Rule[];
  timerRules: Rule[];
  noLivesRules: Rule[];
  scoreRules: Rule[];
  wallRules: Rule[];
  edgeRules: Rule[];
  edges: Edge[];
  placeRules: Rule[];
  shotRules: Rule[];
  hitRules: Rule[];
  usesFlash: boolean;
  goalOn: boolean;
  usesGoalRandom: boolean;
  changesPace: boolean;
  shoots: boolean;
  screens: boolean[][][];
  manyScreens: boolean;
  enemyShoots: boolean;
  usesScore: boolean;
  usesSound: boolean;
  usesGameOver: boolean;
  usesRandom: boolean;
  usesLoseLife: boolean;
  names: string[];
  dims: string[];
  timerVars: string[];
  reachedVars: string[];
  music: BasicMusic | null;
  title: TitleScreen | null;
  offer: { difficulty: boolean; sound: boolean; music: boolean };
  menu: MenuLine[];
  settings: string[];
}

export function planProject(project: Project): CodegenPlan {
  const { player, enemy } = project;
  const warnings: string[] = [];
  const fine = project.detail === 'fine';
  const grid = geometry(project.detail);
  const yMax = yMaxFor(project.detail);
  const variablesTotal = VARIABLES_TOTAL + (fine ? SUPERCHIP_VARIABLES : 0);
  /** The 26 letters first, then the Superchip's var0 to var47. */
  const storage = (i: number) => (i < VARIABLES_TOTAL ? String.fromCharCode(97 + i) : `var${i - VARIABLES_TOTAL}`);

  const playerRows = trimmedSpriteRows(player.sprite.rows);
  const playerHeight = playerRows.length;
  const playerSpeed = clamp(player.speed, 1, 4);
  const playerStart = {
    x: clamp(player.startX, X_MIN, X_MAX),
    y: clamp(player.startY, playerHeight, yMax),
  };

  const hasEnemy = enemy.enabled;
  /** Gaps between background rows free missile 0, so the second sprite can shoot too. */
  const gaps = project.rowGaps === true;
  /** The player's shot: missile 1 while the rows are joined, missile 0 (the player's own colour) with gaps. */
  const pm: 'missile0' | 'missile1' = gaps ? 'missile0' : 'missile1';
  const enemyRows = trimmedSpriteRows(enemy.sprite.rows);
  const enemyHeight = enemyRows.length;
  const enemyStart = {
    x: clamp(enemy.startX, X_MIN, X_MAX),
    y: clamp(enemy.startY, enemyHeight, yMax),
  };
  const enemyName = plain(enemy.name) || 'the other sprite';
  const enemyMoves = hasEnemy && enemy.behavior !== 'still';

  const startLives = clamp(project.lives, 0, MAX_LIVES);
  const walls = project.solidWalls;

  // ---- Work out which rules can run, and what they need ----
  // Pass 1: filter each rule's static prerequisites and invalid actions.
  let rules: Rule[] = [];
  for (const rule of project.rules) {
    if (rule.when.type === 'touch' && !hasEnemy) {
      warnings.push('A rule waits for the player to touch the second sprite, but it is switched off.');
      continue;
    }
    if (rule.when.type === 'shot' && !hasEnemy) {
      warnings.push('A rule waits for a shot to hit the second sprite, but it is switched off.');
      continue;
    }
    if (rule.when.type === 'hit' && (!hasEnemy || !gaps)) {
      const why = !hasEnemy
        ? 'the second sprite is switched off'
        : 'the background rows are joined, which uses up the second shot. Tick "Gaps between rows" on the Screen tab';
      warnings.push(`A rule waits for a shot to hit the player, but ${why}.`);
      continue;
    }
    if (rule.when.type === 'no-lives' && startLives === 0) {
      warnings.push('A rule waits for the lives to run out, but lives are set to 0.');
      continue;
    }
    if (rule.when.type === 'wall' && !walls) {
      warnings.push('A rule waits for the player to bump into a wall, but walls are not solid. Tick "Walls are solid" on the Screen tab.');
      continue;
    }
    const actions = rule.then.filter((action) => {
      // Losing a life when there are none left would loop forever.
      if (rule.when.type === 'no-lives' && action.type === 'lose-life') return false;
      if (action.type === 'next-screen' && project.moreScreens.length === 0) {
        warnings.push('"Go to the next screen" was skipped because the game has only one screen. Add one on the Screen tab.');
        return false;
      }
      if ((action.type === 'enemy-faster' || action.type === 'enemy-slower') && !enemyMoves) {
        warnings.push(`"Make ${enemyName} faster or slower" was skipped because ${enemyName} does not move by itself.`);
        return false;
      }
      if (action.type === 'enemy-shoot' && (!hasEnemy || !gaps)) {
        warnings.push(
          hasEnemy
            ? `"${enemyName} fires a shot" was skipped: the background rows are joined, which uses up the second shot. Tick "Gaps between rows" on the Screen tab.`
            : '"The second sprite fires a shot" was skipped because the second sprite is switched off.',
        );
        return false;
      }
      if (action.type === 'gain-life' && startLives === 0) {
        warnings.push('"Gain a life" was skipped because lives are set to 0.');
        return false;
      }
      if (action.type === 'lose-life' && startLives === 0) {
        warnings.push('"Lose a life" was skipped because lives are set to 0.');
        return false;
      }
      if ((action.type === 'enemy-home' || action.type === 'enemy-random') && !hasEnemy) {
        warnings.push('An action moves the second sprite, but it is switched off.');
        return false;
      }
      return true;
    });
    if (actions.length > 0) rules.push({ ...rule, then: actions });
  }

  // Pass 2: fixpoint filter for triggers that depend on actions in other active rules.
  for (;;) {
    const hasAction = (type: Action['type']) => rules.some((r) => r.then.some((a) => a.type === type));
    const kept: Rule[] = [];
    for (const rule of rules) {
      if (rule.when.type === 'shot' && !hasAction('shoot')) {
        warnings.push('A rule waits for a shot to hit, but no rule fires a shot. Add "fire a shot" to a fire-button rule.');
        continue;
      }
      if (rule.when.type === 'hit' && !hasAction('enemy-shoot')) {
        warnings.push(`A rule waits for a shot to hit the player, but no rule makes ${enemyName} fire a shot.`);
        continue;
      }
      if (rule.when.type === 'score' && !hasAction('score')) {
        warnings.push(`A rule waits for the score to reach ${rule.when.score}, but no rule adds to the score.`);
        continue;
      }
      kept.push(rule);
    }
    if (kept.length === rules.length) break;
    rules = kept;
  }

  const allActions = rules.flatMap((r) => r.then);
  const uses = (type: Action['type']) => allActions.some((a) => a.type === type);
  const touchRules = rules.filter((r) => r.when.type === 'touch');
  const fireRules = rules.filter((r) => r.when.type === 'fire');
  const timerRules = rules.filter((r) => r.when.type === 'timer');
  const noLivesRules = rules.filter((r) => r.when.type === 'no-lives');
  const scoreRules = rules.filter((r) => r.when.type === 'score');
  const wallRules = rules.filter((r) => r.when.type === 'wall');
  const edgeRules = rules.filter((r) => r.when.type === 'edge');
  const edges = EDGES.filter((e) => edgeRules.some((r) => r.when.edge === e));
  const usesFlash = uses('flash');
  const goalOn = usesGoal({ rules });
  const placeRules = rules.filter((r) => r.when.type === 'place');
  const usesGoalRandom = uses('goal-random');
  const changesPace = enemyMoves && (uses('enemy-faster') || uses('enemy-slower'));
  const shoots = uses('shoot');
  const screens = uses('next-screen') ? allScreens(project) : [project.playfield];
  const manyScreens = screens.length > 1;
  const shotRules = rules.filter((r) => r.when.type === 'shot');
  const enemyShoots = uses('enemy-shoot');
  const hitRules = rules.filter((r) => r.when.type === 'hit');
  const usesScore = uses('score');
  const usesSound = uses('sound');
  const usesGameOver = uses('game-over');
  const usesRandom = uses('enemy-random');
  const usesLoseLife = uses('lose-life');
  const showLives = startLives > 0;
  if (showLives && !usesLoseLife) {
    warnings.push('The game has lives, but no rule ever takes one away.');
  }
  if (showLives && usesLoseLife && noLivesRules.length === 0) {
    warnings.push('Nothing happens when the lives run out. Add a "no lives left" rule.');
  }

  // ---- Variables: named so the generated code reads like the rule cards ----
  const names: string[] = [];
  const dims: string[] = [];
  const variable = (name: string, what = ''): string => {
    if (names.length >= variablesTotal) throw new TooManyVariablesError(variablesTotal);
    const letter = storage(names.length);
    if (what) dims.push(` rem ${what}`);
    dims.push(` dim ${name} = ${letter}`);
    names.push(name);
    return name;
  };
  if (walls) {
    variable('wantx', 'Where a sprite is trying to go, and how tall it is.');
    variable('wanty');
    variable('sprheight');
    variable('blocked', '1 when a wall is in the way.');
    variable('colfirst', 'The playfield blocks being checked.');
    variable('collast');
    variable('rowfirst');
    variable('rowlast');
    variable('scancol');
    variable('scanrow');
  }
  if (enemyMoves) variable('framecount', 'Goes up by one every frame.');
  if (enemyMoves && enemy.behavior !== 'chase') variable('enemydir', '0 = left or up, 1 = right or down.');
  if (touchRules.length) variable('touching', '1 while the two sprites overlap.');
  if (fireRules.length) variable('firedown', '1 while the fire button is held.');
  if (timerRules.length) variable('ticks', 'Frames since the last full second.');
  const timerVars = timerRules.map((_, i) => variable(`timer${i + 1}`, i === 0 ? 'Seconds counted for each timer rule.' : ''));
  const reachedVars = scoreRules.map((_, i) => variable(`reached${i + 1}`, i === 0 ? '1 once the score has reached the number in each score rule.' : ''));
  if (wallRules.length) {
    variable('bumped', '1 if a wall stopped the player this frame.');
    variable('bumping', '1 while the player stays pushed against a wall.');
  }
  for (const [i, edge] of edges.entries()) variable(`at${edge}`, i === 0 ? '1 while the player is at that edge of the screen.' : '');
  if (usesFlash) variable('flashleft', 'Frames of white flash still to show.');
  if (placeRules.length) variable('ongoal', '1 while the player is touching the goal.');
  if (manyScreens) {
    variable('screennow', `Which screen is up: 0 to ${screens.length - 1}.`);
    variable('newscreen', '1 when a rule has asked for the next screen this frame.');
  }
  if (shoots) {
    variable('facing', 'The way the player last moved: 1 up, 2 down, 3 left, 4 right.');
    variable('shotdir', 'The way the shot is flying, as facing, or 0 when there is no shot.');
  }
  if (enemyShoots) variable('eshotdir', `The way ${enemyName}'s shot is flying, as facing, or 0 when there is none.`);
  if (changesPace) variable('pacenow', `${enemyName}'s pace: 0 crawl, 1 slow, 2 medium, 3 fast, 4 dash.`);
  if (showLives) variable('livesleft', 'Lives remaining.');
  if (usesSound) variable('soundleft', 'Frames of sound still to play.');
  if (usesGameOver) {
    variable('gameisover', '1 after the game has ended, then a short pause before fire restarts it.');
    variable('overwait');
  }
  // The tune from the Music tab. It shares the first sound channel with the
  // sound effects, which come first.
  let music: BasicMusic | null = null;
  if (project.playSong && project.song) {
    if (isEmpty(project.song)) {
      warnings.push('The game is set to play your tune, but the tune has no notes.');
    } else {
      music = songToBasicParts(project.song, usesSound ? 'soundleft' : undefined);
      music.variables.forEach((name, i) => variable(name, i === 0 ? 'Where the tune has got to, and how loud each channel is.' : ''));
    }
  }

  // ---- Title screen and its menu ----
  const title = project.title?.enabled ? project.title : null;
  const offer = {
    difficulty: !!title?.difficulty && enemyMoves,
    sound: !!title?.soundSwitch && usesSound,
    music: !!title?.musicSwitch && music !== null,
  };
  if (title?.difficulty && !enemyMoves) {
    warnings.push('Easy, Medium and Hard change how fast the second sprite moves, but it does not move, so the menu leaves them out.');
  }
  const menu = title ? menuLines(offer) : [];
  if (title) {
    const busy = new Set([...(music?.variables ?? []), 'soundleft', 'livesleft']);
    const lendable = names.filter((n) => !busy.has(n));
    const menuVariable = (name: string, what: string) => {
      const host = lendable.shift();
      if (!host) return variable(name, what);
      dims.push(` rem ${what} Shares a byte with ${host}, which the title screen does not use.`);
      dims.push(` dim ${name} = ${storage(names.indexOf(host))}`);
      return name;
    };
    if (menu.length > 1) menuVariable('menuline', 'Which line of the title screen menu is showing.');
    menuVariable('menuheld', '1 until the joystick and buttons are let go, so one push moves the menu once.');
    for (const line of menu) if (line.variable) variable(line.variable, `A setting from the menu: ${line.values.join(', ').toLowerCase()}.`);
  }
  if (scoreRules.length) {
    dims.push(' rem The six-digit score, two digits in each byte.', ' dim scorehigh = score', ' dim scoremiddle = score+1', ' dim scorelow = score+2');
  }
  if (fine && walls) dims.push(' rem The background bytes, read straight from the Superchip.', ' dim pfbytes = playfield');
  if (fine && (title || manyScreens)) dims.push(' rem The same bytes, for writing: a Superchip is written at a different address.', ' dim pfw = playfield-128');

  const settings = ['menuline', 'menuheld', 'level', 'soundoff', 'musicoff'];

  return {
    project,
    warnings,
    fine,
    grid,
    yMax,
    variablesTotal,
    playerRows,
    playerHeight,
    playerSpeed,
    playerStart,
    hasEnemy,
    gaps,
    pm,
    enemyRows,
    enemyHeight,
    enemyStart,
    enemyName,
    enemyMoves,
    startLives,
    showLives,
    walls,
    rules,
    touchRules,
    fireRules,
    timerRules,
    noLivesRules,
    scoreRules,
    wallRules,
    edgeRules,
    edges,
    placeRules,
    shotRules,
    hitRules,
    usesFlash,
    goalOn,
    usesGoalRandom,
    changesPace,
    shoots,
    screens,
    manyScreens,
    enemyShoots,
    usesScore,
    usesSound,
    usesGameOver,
    usesRandom,
    usesLoseLife,
    names,
    dims,
    timerVars,
    reachedVars,
    music,
    title,
    offer,
    menu,
    settings,
  };
}

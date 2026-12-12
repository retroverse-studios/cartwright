// Turns a Project into batari Basic source code.
//
// This is the only place that knows batari Basic syntax. Everything it emits
// uses the standard kernel, so the display timing is batari Basic's job and is
// always correct; the code here only runs between frames.
import { licenceNotice } from './licence';
import { isEmpty, songToBasicParts, type BasicMusic } from './music';
import { basicHex } from './palette';
import { LEFT_RIGHT_ARROWS, TEXT_HEIGHT, UP_DOWN_ARROWS, menuLines, textRows } from './title';
import {
  EDGES,
  MAX_LIVES,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_WIDTH,
  SPRITE_WIDTH,
  describeAction,
  geometry,
  describeTrigger,
  type Action,
  type Project,
  type Rule,
  type SoundName,
  type Pace,
  GOAL_HEIGHT,
  usesGoal,
  allScreens,
} from './project';

/** Limits of the standard kernel's coordinate system. */
export const X_MIN = 1;
export const X_MAX = 152;
export const Y_MAX = 88;

/** batari Basic's standard kernel leaves 26 one-byte variables (a-z) for the game. */
export const VARIABLES_TOTAL = 26;
/** A Superchip holds the background, which frees 48 more (var0 to var47). */
export const SUPERCHIP_VARIABLES = 48;

/** The lowest a sprite can go: the bottom of the background's last row. */
export function yMaxFor(detail: Project['detail'] = 'standard'): number {
  const g = geometry(detail);
  return g.rows * g.unit;
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/**
 * Where a sprite's top-left corner sits when placed on playfield block (col, row).
 * `unit` is how many units tall a row is: 8 on the standard background, 3 on the fine one.
 */
export function positionForCell(col: number, row: number, height: number, unit = 8) {
  return { x: 17 + col * 4, y: row * unit + height };
}

/** The reverse: which block a sprite's top-left corner is in (may be fractional). */
export function cellForPosition(x: number, y: number, height: number, unit = 8) {
  return { col: (x - 17) / 4, row: (y - height) / unit };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));

/** Rows with at least one pixel set, keeping the sprite's top-left anchored. */
function trimmedSpriteRows(rows: boolean[][]): boolean[][] {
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

/** Every pace the second sprite can have, slowest first. Easy and Hard use the ends. */
type MovePace = 'crawl' | Pace | 'dash';
const PACE_LADDER: MovePace[] = ['crawl', 'slow', 'medium', 'fast', 'dash'];

/** The bit for each of the 32 columns within its byte of batari Basic's background. */
const COLBIT = (() => {
  const bits = [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];
  const order = [...bits, ...[...bits].reverse()];
  return [...order, ...order];
})();

/** A picture as the bytes batari Basic keeps for it: four a row. */
function backgroundBytes(rows: boolean[][]): number[] {
  return rows.flatMap((row) =>
    [0, 1, 2, 3].map((k) => row.slice(k * 8, k * 8 + 8).reduce((v, on, i) => (on ? v | COLBIT[k * 8 + i] : v), 0)),
  );
}

/** AUDC (tone type), AUDF (pitch) and length in frames for each sound. */
const SOUNDS: Record<SoundName, { tone: number; pitch: number; frames: number }> = {
  beep: { tone: 4, pitch: 15, frames: 10 },
  coin: { tone: 4, pitch: 7, frames: 24 },
  zap: { tone: 1, pitch: 5, frames: 16 },
  boom: { tone: 8, pitch: 24, frames: 30 },
};

/** Pips beside the score for 0-4 lives, filled from the left. */
const LIFE_BARS = ['%00000000', '%10000000', '%10100000', '%10101000', '%10101010'];

export interface GeneratedCode {
  source: string;
  /** Sprite heights after trimming empty rows from the bottom. */
  spriteHeight: number;
  enemyHeight: number;
  /** How many game variables the project uses. */
  variablesUsed: number;
  /** How many there are: 26, or 74 with a Superchip. */
  variablesTotal: number;
  /** Things that will not work as the person probably expects. */
  warnings: string[];
}

export class TooManyVariablesError extends Error {
  constructor(total = VARIABLES_TOTAL) {
    super(
      `This game needs more than ${total} variables. Remove a timer rule to free some${total === VARIABLES_TOTAL ? ', or choose the fine background on the Screen tab, which brings 48 more' : ''}.`,
    );
  }
}

export function generate(project: Project): GeneratedCode {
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
  const pm = gaps ? 'missile0' : 'missile1';
  const enemyRows = trimmedSpriteRows(enemy.sprite.rows);
  const enemyHeight = enemyRows.length;
  const enemyStart = {
    x: clamp(enemy.startX, X_MIN, X_MAX),
    y: clamp(enemy.startY, enemyHeight, yMax),
  };
  // Names end up in comments in the generated code, so keep them to plain characters.
  const plain = (text: string) => text.replace(/[^A-Za-z0-9 _-]/g, '').trim();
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
  /** The edges some rule waits for, each checked once a frame. */
  const edges = EDGES.filter((e) => edgeRules.some((r) => r.when.edge === e));
  const usesFlash = uses('flash');
  const goalOn = usesGoal({ rules });
  const placeRules = rules.filter((r) => r.when.type === 'place');
  const usesGoalRandom = uses('goal-random');
  /** Speed steps only make sense when the second sprite moves by itself. */
  const changesPace = enemyMoves && (uses('enemy-faster') || uses('enemy-slower'));
  const shoots = uses('shoot');
  /** Every screen, when a rule moves between them; otherwise only the first is in the game. */
  const screens = uses('next-screen') ? allScreens(project) : [project.playfield];
  const manyScreens = screens.length > 1;
  const shotRules = rules.filter((r) => r.when.type === 'shot');
  const enemyShoots = uses('enemy-shoot');
  const hitRules = rules.filter((r) => r.when.type === 'hit');
  // The ball draws one pixel left of a sprite at the same x, and its rows sit
  // a little lower (measured in the emulator), so the goal is moved to match.
  const ballAt = (at: { x: number; y: number }) => ({ x: at.x + 1, y: Math.max(GOAL_HEIGHT, at.y - 3) });
  const usesScore = uses('score');
  const usesSound = uses('sound');
  const usesGameOver = uses('game-over');
  const usesRandom = uses('enemy-random');
  const showLives = startLives > 0;
  if (showLives && !uses('lose-life')) {
    warnings.push('The game has lives, but no rule ever takes one away.');
  }
  if (showLives && uses('lose-life') && noLivesRules.length === 0) {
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
    // The menu's own two bytes matter only on the title screen, and many of the
    // game's matter only during play, so the menu borrows those when it can.
    // Not the tune's or the sound's: they are busy on the title screen too.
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
  /** Settings survive from one game to the next, so a new game does not clear them. */
  const settings = ['menuline', 'menuheld', 'level', 'soundoff', 'musicoff'];

  const lines: string[] = [];
  const say = (line = '') => lines.push(line);
  let labelCount = 0;
  const label = (stem: string) => `${stem}${++labelCount}`;

  // ---- Actions ----
  const emitAction = (action: Action) => {
    say(` rem ${describeAction(action, enemyName)}`);
    switch (action.type) {
      case 'score':
        say(` score = score + ${clamp(action.points, 1, 1000)}`);
        break;
      case 'lose-life':
        say(' if livesleft > 0 then livesleft = livesleft - 1');
        if (noLivesRules.length) say(' if livesleft = 0 then gosub outoflives');
        break;
      case 'player-home':
        say(` player0x = ${playerStart.x} : player0y = ${playerStart.y}`);
        break;
      case 'enemy-home':
        say(` player1x = ${enemyStart.x} : player1y = ${enemyStart.y}`);
        break;
      case 'enemy-random':
        say(' temp1 = rand & 15');
        say(' player1x = spawnx[temp1] : player1y = spawny[temp1]');
        break;
      case 'sound': {
        const s = SOUNDS[action.sound] ?? SOUNDS.beep;
        say(`${offer.sound ? ' if soundoff = 0 then' : ''} AUDC0 = ${s.tone} : AUDF0 = ${s.pitch} : soundleft = ${s.frames}`);
        break;
      }
      case 'game-over':
        say(' gameisover = 1 : overwait = 45');
        break;
      case 'gain-life':
        say(` if livesleft < ${MAX_LIVES} then livesleft = livesleft + 1`);
        break;
      case 'flash':
        say(' flashleft = 6');
        break;
      case 'goal-random':
        say(' temp1 = rand & 15');
        say(' ballx = goalx[temp1] : bally = goaly[temp1]');
        break;
      case 'shoot': {
        // From the middle of the player; one shot at a time.
        const skip = label('shootdone');
        say(` if shotdir > 0 then goto ${skip}`);
        say(` shotdir = facing : ${pm}x = player0x + 3 : ${pm}y = player0y - ${Math.floor(playerHeight / 2)}`);
        say(skip);
        break;
      }
      case 'enemy-shoot': {
        // Aimed at the player along whichever way is further: across, or up and down.
        const skip = label('eshootdone');
        const across = label('eshootacross');
        say(` if eshotdir > 0 then goto ${skip}`);
        say(' temp1 = player0x - player1x');
        say(' if player0x < player1x then temp1 = player1x - player0x');
        say(' temp2 = player0y - player1y');
        say(' if player0y < player1y then temp2 = player1y - player0y');
        say(` if temp1 > temp2 then goto ${across}`);
        say(' eshotdir = 2');
        say(' if player0y < player1y then eshotdir = 1');
        say(` goto ${skip}x`);
        say(across);
        say(' eshotdir = 4');
        say(' if player0x < player1x then eshotdir = 3');
        say(`${skip}x`);
        say(` missile1x = player1x + 3 : missile1y = player1y - ${Math.floor(enemyHeight / 2)}`);
        say(skip);
        break;
      }
      case 'next-screen':
        say(` screennow = screennow + 1 : newscreen = 1`);
        say(` if screennow = ${screens.length} then screennow = 0`);
        break;
      case 'enemy-faster':
        say(' if pacenow < 4 then pacenow = pacenow + 1');
        break;
      case 'enemy-slower':
        say(' if pacenow > 0 then pacenow = pacenow - 1');
        break;
    }
  };
  const emitRuleBody = (rule: Rule) => {
    say(` rem ---- When ${describeTrigger(rule.when, enemyName)} ----`);
    for (const action of rule.then) emitAction(action);
  };

  /** A shot moving one frame's worth, and removed at the edges or a solid wall. */
  const emitShotFlight = (stem: string, dir: string, m: string) => {
    say(` if ${dir} = 0 then goto ${stem}done`);
    say(` if ${dir} = 1 then ${m}y = ${m}y - 2`);
    say(` if ${dir} = 2 then ${m}y = ${m}y + 2`);
    say(` if ${dir} = 3 then ${m}x = ${m}x - 3`);
    say(` if ${dir} = 4 then ${m}x = ${m}x + 3`);
    say(` if ${m}x < 4 then goto ${stem}gone`);
    say(` if ${m}x > 156 then goto ${stem}gone`);
    say(` if ${m}y < 4 then goto ${stem}gone`);
    say(` if ${m}y > ${yMax} then goto ${stem}gone`);
    if (walls) say(` if collision(${m},playfield) then goto ${stem}gone`);
    say(` goto ${stem}done`);
    say(`${stem}gone`);
    say(` ${dir} = 0 : ${m}y = 200`);
    say(`${stem}done`);
    say();
  };

  // ---- Moving a sprite one step ----
  /** True when the sprite is too close to the screen edge to take the step. */
  const atEdge = (sprite: string, direction: Direction, step: number, height: number) => {
    switch (direction) {
      case 'left':
        return `${sprite}x < ${X_MIN + step}`;
      case 'right':
        return `${sprite}x > ${X_MAX - step}`;
      case 'up':
        return `${sprite}y < ${height + step}`;
      case 'down':
        return `${sprite}y > ${yMax - step}`;
    }
  };
  /** Take the step unless a wall is in the way; `onBlocked` runs if one is. */
  const emitStep = (sprite: 'player0' | 'player1', direction: Direction, step: number, height: number, onBlocked?: string) => {
    const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
    const sign = direction === 'left' || direction === 'up' ? '-' : '+';
    if (!walls) {
      say(` ${sprite}${axis} = ${sprite}${axis} ${sign} ${step}`);
      return;
    }
    say(` wantx = ${sprite}x : wanty = ${sprite}y : sprheight = ${height}`);
    say(` want${axis} = ${sprite}${axis} ${sign} ${step}`);
    say(` gosub wall${direction}`);
    if (onBlocked) say(` if blocked = 1 then ${onBlocked}`);
    say(` if blocked = 0 then ${sprite}${axis} = want${axis}`);
  };

  /**
   * One way of moving the second sprite, ending at "enemydone". The paces are
   * how often it moves and how far: every fourth frame, every second frame,
   * every frame, two pixels a frame, or three.
   */
  const emitEnemyMove = (pace: MovePace, tag: string) => {
    const step = pace === 'dash' ? 3 : pace === 'fast' ? 2 : 1;
    const lbl = (stem: string) => `${stem}${tag}`;
    if (pace === 'crawl') say(' if framecount{0} then goto enemydone');
    if (pace === 'crawl') say(' if framecount{1} then goto enemydone');
    if (pace === 'slow') say(' if framecount{0} then goto enemydone');
    const edge = (direction: Direction) => atEdge('player1', direction, step, enemyHeight);
    const move = (direction: Direction, onBlocked?: string) => emitStep('player1', direction, step, enemyHeight, onBlocked);
    if (enemy.behavior === 'chase') {
      // One direction per move keeps the wall checks cheap.
      const bit = pace === 'crawl' ? 2 : pace === 'slow' ? 1 : 0;
      say(` if framecount{${bit}} then goto ${lbl('chasevertical')}`);
      say(' if player1x = player0x then goto enemydone');
      say(` if player1x > player0x then goto ${lbl('chaseleft')}`);
      say(` if ${edge('right')} then goto enemydone`);
      move('right');
      say(' goto enemydone');
      say(lbl('chaseleft'));
      say(` if ${edge('left')} then goto enemydone`);
      move('left');
      say(' goto enemydone');
      say(lbl('chasevertical'));
      say(' if player1y = player0y then goto enemydone');
      say(` if player1y > player0y then goto ${lbl('chaseup')}`);
      say(` if ${edge('down')} then goto enemydone`);
      move('down');
      say(' goto enemydone');
      say(lbl('chaseup'));
      say(` if ${edge('up')} then goto enemydone`);
      move('up');
    } else {
      const [back, forth]: Direction[] = enemy.behavior === 'patrol-h' ? ['left', 'right'] : ['up', 'down'];
      say(` if enemydir = 1 then goto ${lbl('patrolforth')}`);
      say(` if ${edge(back)} then enemydir = 1 : goto enemydone`);
      if (walls) move(back, 'enemydir = 1');
      else move(back);
      say(' goto enemydone');
      say(lbl('patrolforth'));
      say(` if ${edge(forth)} then enemydir = 0 : goto enemydone`);
      if (walls) move(forth, 'enemydir = 0');
      else move(forth);
    }
    say(' goto enemydone');
  };

  /**
   * A subroutine that puts a whole picture into the fine background. The
   * Superchip holds 124 bytes of it, too many to copy in one frame, so it goes
   * in quarters with a frame drawn after each.
   */
  const emitCopy = (name: string, table: string, bytes: number[], colors?: { bg: string; pf: string; p0: string; p1?: string }) => {
    say(` rem Put up a whole picture, a quarter each frame.`);
    say(name);
    for (let start = 0; start < bytes.length; start += 32) {
      const end = Math.min(bytes.length, start + 32) - 1;
      say(` for temp1 = ${start} to ${end}`);
      say(` temp2 = ${table}[temp1]`);
      say(' pfw[temp1] = temp2');
      say(' next');
      if (end < bytes.length - 1) {
        if (colors) {
          say(` COLUBK = ${colors.bg} : COLUPF = ${colors.pf} : COLUP0 = ${colors.p0}${colors.p1 ? ` : COLUP1 = ${colors.p1}` : ''}`);
        }
        say(' drawscreen');
      }
    }
    say(' return');
    say(` data ${table}`);
    for (let i = 0; i < bytes.length; i += 16) say(' ' + bytes.slice(i, i + 16).join(', '));
    say('end');
    say();
  };

  /**
   * The title screen: a picture over a one-line menu. Up and down (or Select)
   * change the line, left and right change its setting, fire (or Reset) starts.
   * The game's own background goes in when the game starts.
   */
  function emitTitle() {
    if (!title) return;
    const fg = basicHex(title.color);
    const bg = basicHex(title.backgroundColor);
    const textTop = grid.rows - TEXT_HEIGHT;
    // Arrows sit in the margins either side of the blocks, level with the words.
    const arrowsY = (height: number) => textTop * grid.unit + Math.max(0, Math.floor((TEXT_HEIGHT * grid.unit - height) / 2)) + height;
    const blank = picture(['........']);
    say(' rem ---- Title screen ----');
    for (const line of menu) if (line.variable && line.start) say(` ${line.variable} = ${line.start}`);
    say('title');
    say(' AUDV0 = 0 : AUDV1 = 0');
    if (usesSound) say(' soundleft = 0');
    if (showLives) say(' pfscore1 = 0');
    if (music) {
      say(' rem The tune plays on the title screen too.');
      for (const line of music.start) say(line);
    }
    if (menu.length > 1) say(' menuline = 0');
    say(' menuheld = 1');
    say(` player0x = 5 : player0y = ${arrowsY(menu.length > 1 ? UP_DOWN_ARROWS.length : 1)}`);
    say(` player1x = 146 : player1y = ${arrowsY(LEFT_RIGHT_ARROWS.length)}`);
    say(' gosub showmenu');
    if (fine) {
      say(` COLUBK = ${bg} : COLUPF = ${fg} : COLUP0 = ${fg} : COLUP1 = ${fg}`);
      say(' gosub drawtitle');
    }
    say('titleloop');
    say(` COLUBK = ${bg} : COLUPF = ${fg} : COLUP0 = ${fg} : COLUP1 = ${fg}`);
    say(' rem The score from the last game stays on show.');
    say(` scorecolor = ${usesScore ? basicHex(project.scoreColor) : bg}`);
    if (showLives) say(` pfscorecolor = ${bg}`);
    if (music) say(' gosub playtune');
    say(' if switchreset then goto startgame');
    say(' rem Wait for everything to be let go before the next push counts.');
    say(' if menuheld = 0 then goto titleinput');
    for (const input of ['joy0fire', 'joy0up', 'joy0down', 'joy0left', 'joy0right', 'switchselect']) {
      say(` if ${input} then goto titledraw`);
    }
    say(' menuheld = 0');
    say(' goto titledraw');
    say('titleinput');
    say(' if joy0fire then goto startgame');
    if (menu.length > 1) {
      const last = menu.length - 1;
      say(' if switchselect then goto menudown');
      say(' if joy0down then goto menudown');
      say(' if joy0up then goto menuup');
      say(' if joy0left then goto menuleft');
      say(' if joy0right then goto menuright');
      say(' goto titledraw');
      say('menudown');
      say(` menuline = menuline + 1 : if menuline > ${last} then menuline = 0`);
      say(' goto menumoved');
      say('menuup');
      say(` if menuline = 0 then menuline = ${last + 1}`);
      say(' menuline = menuline - 1');
      say(' goto menumoved');
      for (const side of ['left', 'right'] as const) {
        say(`menu${side}`);
        menu.forEach((line, i) => {
          if (line.variable) say(` if menuline = ${i} then goto ${side}${i}`);
        });
        say(' goto titledraw');
        menu.forEach((line, i) => {
          if (!line.variable) return;
          const v = line.variable;
          const count = line.values.length;
          say(`${side}${i}`);
          if (side === 'left') {
            say(` if ${v} = 0 then ${v} = ${count}`);
            say(` ${v} = ${v} - 1`);
          } else {
            say(` ${v} = ${v} + 1 : if ${v} > ${count - 1} then ${v} = 0`);
          }
          say(' goto menumoved');
        });
      }
      say('menumoved');
      say(' menuheld = 1');
      say(' gosub showmenu');
    }
    say('titledraw');
    say(' drawscreen');
    say(' goto titleloop');
    say();
    say(' rem ---- Leave the title screen and put up the game background ----');
    say('startgame');
    if (!manyScreens) {
      if (fine) say(' gosub drawgame');
      else emitPlayfield(project.playfield);
    }
    say();

    // The menu pictures, one for each line and setting, in a subroutine so the
    // program runs past them.
    titleTables.push(() => {
      say(' rem ---- The title screen, one picture for each line of the menu ----');
      say('showmenu');
      emitSprite('player0', menu.length > 1 ? picture(UP_DOWN_ARROWS) : blank);
      if (menu.length > 1) {
        menu.forEach((_, i) => {
          if (i > 0) say(` if menuline = ${i} then goto menu${i}`);
        });
      }
      const blankRow = Array<boolean>(PLAYFIELD_WIDTH).fill(false);
      const titlePic = Array.from({ length: Math.max(0, textTop - 1) }, (_, r) => title.picture[r] ?? blankRow);
      /** All the menu's words, 20 bytes each, for the fine background. */
      const wordBytes: number[] = [];
      menu.forEach((line, i) => {
        say(`menu${i}`);
        emitSprite('player1', line.variable ? picture(LEFT_RIGHT_ARROWS) : blank);
        line.values.forEach((value, j) => {
          const here = `menu${i}value${j}`;
          if (line.values.length > 1) say(here);
          if (line.variable && j < line.values.length - 1) say(` if ${line.variable} <> ${j} then goto menu${i}value${j + 1}`);
          say(` rem ${value}`);
          const words = textRows(value) ?? [];
          if (fine) {
            // Only the rows of words change, so only they are written: copying
            // the whole background would take longer than a frame allows.
            say(` temp4 = ${wordBytes.length} : goto menuwords`);
            wordBytes.push(...backgroundBytes(words));
          } else {
            emitPlayfield([...titlePic, blankRow, ...words]);
            say(' return');
          }
        });
      });
      say();
      if (fine) {
        say(' rem Copy one line of words into the bottom rows of the background.');
        say('menuwords');
        // The loop counter is the place to write: temp5 does not survive the loop.
        say(` for temp1 = ${textTop * 4} to ${textTop * 4 + TEXT_HEIGHT * 4 - 1}`);
        say(' temp2 = menutext[temp4]');
        say(' pfw[temp1] = temp2');
        say(' temp4 = temp4 + 1');
        say(' next');
        say(' return');
        say(' data menutext');
        for (let i = 0; i < wordBytes.length; i += 20) say(' ' + wordBytes.slice(i, i + 20).join(', '));
        say('end');
        say();
        emitCopy('drawtitle', 'titlepicture', backgroundBytes([...titlePic, blankRow]), { bg, pf: fg, p0: fg, p1: fg });
        if (!manyScreens) {
          emitCopy('drawgame', 'gamepicture', backgroundBytes(project.playfield.slice(0, grid.rows)), {
            bg: basicHex(project.backgroundColor),
            pf: basicHex(project.playfieldColor),
            p0: basicHex(player.sprite.color),
            p1: hasEnemy ? basicHex(enemy.sprite.color) : undefined,
          });
        }
      }
      if (music) {
        say(' rem ---- The tune, from the game or the title screen ----');
        say('playtune');
        if (offer.music) {
          say(' if musicoff = 0 then goto tuneon');
          say(` AUDV1 = 0${usesSound ? ' : if soundleft = 0 then AUDV0 = 0' : ' : AUDV0 = 0'}`);
          say(' return');
          say('tuneon');
        }
        for (const line of music.everyFrame) say(line);
        say(' return');
        say();
      }
    });
  }
  const titleTables: (() => void)[] = [];

  // ================= The program =================
  say(` rem Generated by Cartwright from "${plain(project.name) || 'a game'}".`);
  say(' rem Changes made here are replaced the next time you press Play.');
  {
    const { code, art } = project.share.licence;
    if (project.share.author.trim() || code !== 'none' || art !== 'none') {
      // Dots, commas, colons and brackets are safe in a rem line (checked with the JS compiler).
      for (const line of licenceNotice(project)) say(` rem ${line.replace(/[^A-Za-z0-9 .,:()_-]/g, '').trim()}`);
    }
  }
  say();
  if (fine) {
    say(` rem The fine background: ${grid.pfres} rows (${grid.rows} show) kept in a Superchip, the memory chip`);
    say(' rem on an 8K cartridge. It also frees var0 to var47 for the game.');
    say(' set romsize 8kSC');
    say(` const pfres = ${grid.pfres}`);
  }
  if (!gaps) {
    say(' rem Draw the background without a gap between rows (uses up missile 0).');
    say(' set kernel_options no_blank_lines');
  } else {
    say(' rem The background keeps a thin gap between rows, so missile 0 is free for a second shot.');
  }
  if (showLives) {
    say(' rem Show bars beside the score; Cartwright uses them for lives.');
    say(' const pfscore = 1');
  }
  say();
  if (scoreRules.length) {
    dims.push(' rem The six-digit score, two digits in each byte.', ' dim scorehigh = score', ' dim scoremiddle = score+1', ' dim scorelow = score+2');
  }
  if (fine && walls) dims.push(' rem The background bytes, read straight from the Superchip.', ' dim pfbytes = playfield');
  if (fine && (title || manyScreens)) dims.push(' rem The same bytes, for writing: a Superchip is written at a different address.', ' dim pfw = playfield-128');
  if (dims.length) {
    say(" rem ---- Names for the game's variables ----");
    for (const d of dims) say(d);
    say();
  }
  const emitPlayfield = (rows: boolean[][]) => {
    say(' playfield:');
    for (let r = 0; r < grid.rows; r++) {
      const row = rows[r] ?? [];
      let text = '';
      for (let c = 0; c < PLAYFIELD_WIDTH; c++) text += row[c] ? 'X' : '.';
      say(text);
    }
    say('end');
  };
  const emitSprite = (name: string, rows: boolean[][]) => {
    say(` ${name}:`);
    for (const row of [...rows].reverse()) {
      let bits = '';
      for (let c = 0; c < SPRITE_WIDTH; c++) bits += row[c] ? '1' : '0';
      say(` %${bits}`);
    }
    say('end');
  };
  const picture = (lines: string[]) => lines.map((line) => [...line].map((ch) => ch === 'X'));

  if (title) emitTitle();
  else if (!manyScreens) {
    say(' rem ---- Background picture (the playfield) ----');
    emitPlayfield(project.playfield);
    say();
  }
  say(' rem ---- A new game starts here ----');
  say('restart');
  say(` player0x = ${playerStart.x} : player0y = ${playerStart.y}`);
  if (hasEnemy) say(` player1x = ${enemyStart.x} : player1y = ${enemyStart.y}`);
  say(' score = 0');
  say(' AUDV0 = 0');
  if (showLives) say(` livesleft = ${startLives} : pfscore2 = 0`);
  const holdFireOnStart = fireRules.length > 0 && (title !== null || usesGameOver);
  const resets = names.filter(
    (n) =>
      !['wantx', 'wanty', 'sprheight', 'blocked', 'colfirst', 'collast', 'rowfirst', 'rowlast', 'scancol', 'scanrow', 'livesleft', ...settings].includes(n) &&
      !(holdFireOnStart && n === 'firedown'),
  );
  for (let i = 0; i < resets.length; i += 4) {
    say(' ' + resets.slice(i, i + 4).map((n) => `${n} = 0`).join(' : '));
  }
  if (holdFireOnStart) say(' firedown = 1');
  if (goalOn) {
    const b = ballAt(project.goal);
    say(` ballx = ${b.x} : bally = ${b.y}`);
  }
  if (shoots) say(` facing = 4 : ${pm}y = 200`);
  if (enemyShoots) say(' eshotdir = 0 : missile1y = 200');
  if (manyScreens) {
    say(' rem Every game starts on the first screen.');
    say(' screennow = 0 : gosub screen0');
  }
  if (changesPace) {
    const chosen = PACE_LADDER.indexOf(enemy.pace);
    say(` pacenow = ${chosen}`);
    if (offer.difficulty) {
      say(` if level = 0 then pacenow = ${chosen - 1}`);
      say(` if level = 2 then pacenow = ${chosen + 1}`);
    }
  }
  if (music) {
    say(' rem Start the tune from the beginning.');
    for (const line of music.start) say(line);
  }
  say();
  say(' rem ---- Main loop: runs once per frame, 60 times a second ----');
  say('main');
  say(` COLUBK = ${basicHex(project.backgroundColor)}`);
  if (usesFlash) say(' if flashleft > 0 then flashleft = flashleft - 1 : COLUBK = $0E');
  if (shoots && gaps) {
    say(' rem The player\'s shot is missile 0, drawn in the player\'s colour, 2 pixels wide.');
    say(' NUSIZ0 = $10 : missile0height = 2');
  } else if (shoots) {
    say(' rem The shot is missile 1, drawn in the second sprite\'s colour, 2 pixels wide.');
    say(' NUSIZ1 = $10 : missile1height = 2');
    if (!hasEnemy) say(` COLUP1 = ${basicHex(player.sprite.color)}`);
  }
  if (enemyShoots) {
    say(` rem ${enemyName}'s shot is missile 1, in its colour, 2 pixels wide.`);
    say(' NUSIZ1 = $10 : missile1height = 2');
  }
  if (goalOn) {
    say(' rem The goal is the ball: 4 pixels wide, in the walls\' colour.');
    say(` CTRLPF = $21 : ballheight = ${GOAL_HEIGHT}`);
  }
  say(` COLUPF = ${basicHex(project.playfieldColor)}`);
  say(` COLUP0 = ${basicHex(player.sprite.color)}`);
  if (hasEnemy) say(` COLUP1 = ${basicHex(enemy.sprite.color)}`);
  // With no score in the game, the digits are drawn in the background colour.
  say(` scorecolor = ${basicHex(usesScore ? project.scoreColor : project.backgroundColor)}`);
  if (showLives) {
    say(` pfscorecolor = ${basicHex(project.scoreColor)}`);
    say(' pfscore1 = lifebars[livesleft]');
  }
  say();
  say(' rem The sprites. batari Basic lists rows bottom first.');
  emitSprite('player0', playerRows);
  if (hasEnemy) emitSprite('player1', enemyRows);
  say();
  say(' rem The reset switch on the console starts a new game.');
  say(' if switchreset then goto restart');
  say();
  if (usesSound) {
    say(' rem ---- Sound: fade out whatever is playing ----');
    say(' if soundleft = 0 then goto sounddone');
    say(' soundleft = soundleft - 1');
    say(' AUDV0 = soundleft / 2');
    say('sounddone');
    say();
  }
  if (music && title) {
    say(' gosub playtune');
    say();
  } else if (music) {
    for (const line of music.everyFrame) say(line);
    say();
  }
  if (usesGameOver) {
    say(' rem ---- Game over: freeze until fire is pressed ----');
    say(' if gameisover = 0 then goto playing');
    say(' if overwait > 0 then overwait = overwait - 1 : goto draw');
    say(` if joy0fire then goto ${title ? 'title' : 'restart'}`);
    say(' goto draw');
    say('playing');
    say();
  }
  if (enemyMoves) {
    say(' framecount = framecount + 1');
    say();
  }

  // ---- Player ----
  say(' rem ---- Joystick moves the player ----');
  if (wallRules.length) say(' bumped = 0');
  for (const direction of ['left', 'right', 'up', 'down'] as const) {
    const done = label('joydone');
    say(` if !joy0${direction} then goto ${done}`);
    if (shoots) say(` facing = ${{ up: 1, down: 2, left: 3, right: 4 }[direction]}`);
    say(` if ${atEdge('player0', direction, playerSpeed, playerHeight)} then goto ${done}`);
    emitStep('player0', direction, playerSpeed, playerHeight, wallRules.length ? 'bumped = 1' : undefined);
    say(done);
  }
  say();

  // ---- Second sprite ----
  if (enemyMoves) {
    say(` rem ---- ${enemyName} moves by itself ----`);
    if (changesPace) {
      say(' rem Rules can change the pace, so there is a way of moving for each one.');
      for (let i = 1; i < PACE_LADDER.length; i++) say(` if pacenow = ${i} then goto enemypace${i}`);
      PACE_LADDER.forEach((pace, i) => {
        if (i > 0) say(`enemypace${i}`);
        emitEnemyMove(pace, `p${i}`);
      });
    } else if (offer.difficulty) {
      // Easy is one pace slower than the one chosen on the Sprites tab, Hard one faster.
      const chosen = PACE_LADDER.indexOf(enemy.pace);
      say(' rem Easy is one pace slower than the one chosen, Hard one faster.');
      say(' if level = 0 then goto enemyeasy');
      say(' if level = 2 then goto enemyhard');
      emitEnemyMove(PACE_LADDER[chosen], 'medium');
      say('enemyeasy');
      emitEnemyMove(PACE_LADDER[chosen - 1], 'easy');
      say('enemyhard');
      emitEnemyMove(PACE_LADDER[chosen + 1], 'hard');
    } else {
      emitEnemyMove(enemy.pace, '');
    }
    say('enemydone');
    say();
  }

  // ---- Rules (check shot hits before moving shots / testing wall hits) ----
  if (shotRules.length) {
    say(' rem A shot that hits is used up.');
    say(' if shotdir = 0 then goto shothitdone');
    say(` if !collision(${pm},player1) then goto shothitdone`);
    say(` shotdir = 0 : ${pm}y = 200`);
    for (const rule of shotRules) emitRuleBody(rule);
    say('shothitdone');
    say();
  }
  if (hitRules.length) {
    say(` rem A shot from ${enemyName} that hits the player is used up.`);
    say(' if eshotdir = 0 then goto eshothitdone');
    say(' if !collision(missile1,player0) then goto eshothitdone');
    say(' eshotdir = 0 : missile1y = 200');
    for (const rule of hitRules) emitRuleBody(rule);
    say('eshothitdone');
    say();
  }

  if (shoots) {
    say(' rem ---- The shot flies, and is gone at an edge or a solid wall ----');
    emitShotFlight('shot', 'shotdir', pm);
  }
  if (enemyShoots) {
    say(` rem ---- ${enemyName}'s shot flies, and is gone at an edge or a solid wall ----`);
    emitShotFlight('eshot', 'eshotdir', 'missile1');
  }
  if (touchRules.length) {
    say(' rem The 2600 itself notices when two sprites overlap.');
    say(' if !collision(player0,player1) then touching = 0 : goto touchdone');
    say(' if touching = 1 then goto touchdone');
    say(' touching = 1');
    for (const rule of touchRules) emitRuleBody(rule);
    say('touchdone');
    say();
  }
  if (fireRules.length) {
    say(' if !joy0fire then firedown = 0 : goto firedone');
    say(' if firedown = 1 then goto firedone');
    say(' firedown = 1');
    for (const rule of fireRules) emitRuleBody(rule);
    say('firedone');
    say();
  }
  scoreRules.forEach((rule, i) => {
    // The score is six digits kept as three bytes, two digits in each, so
    // comparing byte by byte from the left compares the whole number.
    const digits = String(clamp(rule.when.score, 1, 999999)).padStart(6, '0');
    const [high, middle, low] = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 6)];
    const done = `scoredone${i + 1}`;
    const hit = `scorehit${i + 1}`;
    say(` rem Has the score reached ${rule.when.score}? Once a game.`);
    say(` if ${reachedVars[i]} = 1 then goto ${done}`);
    say(` if scorehigh > $${high} then goto ${hit}`);
    say(` if scorehigh < $${high} then goto ${done}`);
    say(` if scoremiddle > $${middle} then goto ${hit}`);
    say(` if scoremiddle < $${middle} then goto ${done}`);
    say(` if scorelow < $${low} then goto ${done}`);
    say(hit);
    say(` ${reachedVars[i]} = 1`);
    emitRuleBody(rule);
    say(done);
    say();
  });
  if (wallRules.length) {
    say(' rem Once for each bump: not again until the player moves off the wall.');
    say(' if bumped = 0 then bumping = 0 : goto walldone');
    say(' if bumping = 1 then goto walldone');
    say(' bumping = 1');
    for (const rule of wallRules) emitRuleBody(rule);
    say('walldone');
    say();
  }
  for (const edge of edges) {
    const direction = ({ top: 'up', bottom: 'down', left: 'left', right: 'right' } as const)[edge];
    say(` rem Once each time the player gets to the ${edge} edge.`);
    say(` if ${atEdge('player0', direction, playerSpeed, playerHeight)} then goto edgehit${edge}`);
    say(` at${edge} = 0 : goto edgedone${edge}`);
    say(`edgehit${edge}`);
    say(` if at${edge} = 1 then goto edgedone${edge}`);
    say(` at${edge} = 1`);
    const here = edgeRules.filter((r) => r.when.edge === edge);
    for (const rule of here) emitRuleBody(rule);
    if (manyScreens && here.some((r) => r.then.some((a) => a.type === 'next-screen')) && !here.some((r) => r.then.some((a) => a.type === 'player-home'))) {
      say(' rem Through the door: come in from the opposite side.');
      say(
        {
          right: ` player0x = ${X_MIN + playerSpeed + 2}`,
          left: ` player0x = ${X_MAX - playerSpeed - 2}`,
          top: ` player0y = ${yMax - playerSpeed - 2}`,
          bottom: ` player0y = ${playerHeight + playerSpeed + 2}`,
        }[edge],
      );
    }
    say(`edgedone${edge}`);
    say();
  }
  if (placeRules.length) {
    say(' rem Once each time the player touches the goal (the console spots the touch).');
    say(' if !collision(player0,ball) then ongoal = 0 : goto goaldone');
    say(' if ongoal = 1 then goto goaldone');
    say(' ongoal = 1');
    for (const rule of placeRules) emitRuleBody(rule);
    say('goaldone');
    say();
  }
  if (timerRules.length) {
    say(' rem Count frames into seconds for the timer rules.');
    say(' ticks = ticks + 1');
    say(' if ticks < 60 then goto timersdone');
    say(' ticks = 0');
    timerRules.forEach((rule, i) => {
      const seconds = clamp(rule.when.seconds, 1, 240);
      const done = label('timerdone');
      say(` ${timerVars[i]} = ${timerVars[i]} + 1`);
      say(` if ${timerVars[i]} < ${seconds} then goto ${done}`);
      say(` ${timerVars[i]} = 0`);
      emitRuleBody(rule);
      say(done);
    });
    say('timersdone');
    say();
  }

  if (manyScreens) {
    say(' rem Put up the next screen when a rule asked for it.');
    say(' if newscreen = 0 then goto screendone');
    say(' newscreen = 0');
    screens.forEach((_, i) => say(` if screennow = ${i} then gosub screen${i}`));
    say('screendone');
    say();
  }
  say('draw');
  say(' drawscreen');
  say(' goto main');
  say();

  // ---- Subroutines and tables ----
  for (const emit of titleTables) emit();
  if (manyScreens) {
    const gameColors = {
      bg: basicHex(project.backgroundColor),
      pf: basicHex(project.playfieldColor),
      p0: basicHex(player.sprite.color),
      p1: hasEnemy ? basicHex(enemy.sprite.color) : undefined,
    };
    screens.forEach((rows, i) => {
      if (fine) emitCopy(`screen${i}`, `screenpicture${i}`, backgroundBytes(rows.slice(0, grid.rows)), gameColors);
      else {
        say(` rem Screen ${i + 1}.`);
        say(`screen${i}`);
        emitPlayfield(rows);
        say(' return');
        say();
      }
    });
  }
  if (noLivesRules.length && uses('lose-life')) {
    say('outoflives');
    for (const rule of noLivesRules) emitRuleBody(rule);
    say(' return');
    say();
  }
  if (walls) {
    say(' rem ---- Is there a wall where the sprite wants to go? ----');
    say(` rem Each playfield block is 4 pixels wide and ${grid.unit} units tall. A sprite only`);
    say(' rem ever enters one new column or row per step, so only that edge is checked.');
    const narrow: Record<Direction, string> = {
      left: 'collast = colfirst',
      right: 'colfirst = collast',
      up: 'rowlast = rowfirst',
      down: 'rowfirst = rowlast',
    };
    for (const [direction, keep] of Object.entries(narrow)) {
      say(`wall${direction}`);
      say(' gosub wallrange');
      say(' if blocked = 2 then blocked = 0 : return');
      say(` ${keep}`);
      say(' goto wallscan');
    }
    say('wallscan');
    say(' for scanrow = rowfirst to rowlast');
    if (fine) {
      // pfread is slow on a bank-switched cartridge, and a sprite crosses up to six
      // fine rows, so read the background's bytes in the Superchip directly:
      // four bytes a row, eight blocks a byte, and colbit says which bit.
      say(' temp3 = scanrow * 4');
      say(' for scancol = colfirst to collast');
      say(' temp4 = scancol / 8 : temp4 = temp4 + temp3');
      say(' temp5 = colbit[scancol]');
      say(' temp5 = temp5 & pfbytes[temp4]');
      say(' if temp5 then blocked = 1 : return');
    } else {
      say(' for scancol = colfirst to collast');
      say(' if pfread(scancol, scanrow) then blocked = 1 : return');
    }
    say(' next');
    say(' next');
    say(' return');
    say();
    say(' rem Which blocks would the sprite cover? blocked = 2 means it is off the playfield.');
    say('wallrange');
    say(' blocked = 2');
    say(' if wantx < 10 then return');
    say(' colfirst = 0');
    say(' if wantx > 16 then colfirst = wantx - 17 : colfirst = colfirst / 4');
    say(` if colfirst > ${PLAYFIELD_WIDTH - 1} then return`);
    say(' collast = wantx - 10 : collast = collast / 4');
    say(` if collast > ${PLAYFIELD_WIDTH - 1} then collast = ${PLAYFIELD_WIDTH - 1}`);
    if (grid.unit === 8) {
      say(' rowfirst = wanty - sprheight : rowfirst = rowfirst / 8');
      say(' rowlast = wanty - 1 : rowlast = rowlast / 8');
    } else {
      // Dividing by a number that is not a power of two is slow on the 6507, so look it up.
      say(' rowfirst = wanty - sprheight : rowfirst = rowof[rowfirst]');
      say(' rowlast = wanty - 1 : rowlast = rowof[rowlast]');
    }
    say(` if rowlast > ${grid.rows - 1} then rowlast = ${grid.rows - 1}`);
    say(' blocked = 0');
    say(' return');
    say();
  }
  if (walls && fine) {
    say(' rem The bit for each column within its byte of the background.');
    say(' data colbit');
    say(' ' + COLBIT.join(', '));
    say('end');
    say();
  }
  if (walls && grid.unit !== 8) {
    say(` rem Which row of blocks each height is in: the height divided by ${grid.unit}.`);
    say(' data rowof');
    const heights = Array.from({ length: yMax + 1 }, (_, y) => Math.floor(y / grid.unit));
    for (let i = 0; i < heights.length; i += 16) say(' ' + heights.slice(i, i + 16).join(', '));
    say('end');
    say();
  }
  if (showLives) {
    say(' rem One bar beside the score for each life.');
    say(' data lifebars');
    say(' ' + LIFE_BARS.join(', '));
    say('end');
    say();
  }
  if (music) {
    say(' rem ---- The tune. One number for each step. ----');
    for (const line of music.tables) say(line);
    say();
  }
  const spawnPlayfield = manyScreens
    ? Array.from({ length: grid.rows }, (_, r) => Array.from({ length: PLAYFIELD_WIDTH }, (_, c) => screens.some((s) => s[r]?.[c])))
    : project.playfield;
  const safeSpawns = (height: number, fallback: { x: number; y: number }) => {
    const combined = spawnPoints(spawnPlayfield, height, fallback, grid.unit, yMax);
    if (!manyScreens || combined.some((p) => p.x !== fallback.x || p.y !== fallback.y)) return combined;
    return spawnPoints(project.playfield, height, fallback, grid.unit, yMax);
  };
  if (usesRandom) {
    const points = safeSpawns(enemyHeight, enemyStart);
    say(` rem Sixteen places ${enemyName} can appear without landing in a wall.`);
    say(' data spawnx');
    say(' ' + points.map((p) => p.x).join(', '));
    say('end');
    say(' data spawny');
    say(' ' + points.map((p) => p.y).join(', '));
    say('end');
    say();
  }

  if (usesGoalRandom) {
    const points = safeSpawns(GOAL_HEIGHT, project.goal).map(ballAt);
    say(' rem Sixteen places the goal can move to without landing in a wall.');
    say(' data goalx');
    say(' ' + points.map((p) => p.x).join(', '));
    say('end');
    say(' data goaly');
    say(' ' + points.map((p) => p.y).join(', '));
    say('end');
    say();
  }

  return {
    source: lines.join('\n'),
    spriteHeight: playerHeight,
    enemyHeight,
    variablesUsed: names.length,
    variablesTotal,
    warnings: [...new Set(warnings)],
  };
}

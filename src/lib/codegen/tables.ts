// Emits subroutines and data tables placed after the main loop.
import { basicHex } from '../palette';
import { GOAL_HEIGHT, PLAYFIELD_WIDTH } from '../project';
import { backgroundBytes, COLBIT, type Emitter } from './emit';
import { ballAt, spawnPoints, type CodegenPlan, type Direction } from './plan';
import { emitTitleTables } from './title';

/** Pips beside the score for 0-4 lives, filled from the left. */
const LIFE_BARS = ['%00000000', '%10000000', '%10100000', '%10101000', '%10101010'];

export function emitSubroutinesAndTables(plan: CodegenPlan, em: Emitter) {
  const {
    project,
    fine,
    grid,
    yMax,
    hasEnemy,
    enemyHeight,
    enemyStart,
    enemyName,
    walls,
    showLives,
    manyScreens,
    screens,
    noLivesRules,
    usesLoseLife,
    usesRandom,
    usesGoalRandom,
    music,
    title,
    offer,
    usesSound,
  } = plan;
  const { say, emitCopy, emitPlayfield, emitRuleBody, into } = em;

  emitTitleTables(plan, em);

  if (manyScreens) {
    into('screens');
    const gameColors = {
      bg: basicHex(project.backgroundColor),
      pf: basicHex(project.playfieldColor),
      p0: basicHex(project.player.sprite.color),
      p1: hasEnemy ? basicHex(project.enemy.sprite.color) : undefined,
    };
    screens.forEach((rows, i) => {
      if (fine) emitCopy(`screen${i}`, `screenpicture${i}`, backgroundBytes(rows.slice(0, grid.rows)), gameColors, [undefined]);
      else {
        say(` rem Screen ${i + 1}.`);
        say(`screen${i}`);
        emitPlayfield(rows);
        say(` ${em.back([undefined])}`);
        say();
      }
    });
    into();
  }

  // The rules reach this and the lists of places, so they go where the rules are.
  into('rules');
  if (noLivesRules.length && usesLoseLife) {
    say('outoflives');
    for (const rule of noLivesRules) emitRuleBody(rule);
    say(` ${em.back()}`);
    say();
  }
  into();

  if (walls) {
    say(' rem ---- Is there a wall where the sprite wants to go? ----');
    say(` rem Each playfield block is 4 pixels wide and ${grid.unit} units tall. A sprite only`);
    say(' rem ever enters one new column or row per step, so only that edge is checked.');
    const back = em.back();
    const narrow: Record<Direction, string> = {
      left: 'collast = colfirst',
      right: 'colfirst = collast',
      up: 'rowlast = rowfirst',
      down: 'rowfirst = rowlast',
    };
    for (const [direction, keep] of Object.entries(narrow)) {
      say(`wall${direction}`);
      say(' gosub wallrange');
      say(` if blocked = 2 then blocked = 0 : ${back}`);
      say(` ${keep}`);
      say(' goto wallscan');
    }
    say('wallscan');
    say(' for scanrow = rowfirst to rowlast');
    if (fine) {
      say(' temp3 = scanrow * 4');
      say(' for scancol = colfirst to collast');
      say(' temp4 = scancol / 8 : temp4 = temp4 + temp3');
      say(' temp5 = colbit[scancol]');
      say(' temp5 = temp5 & pfbytes[temp4]');
      say(` if temp5 then blocked = 1 : ${back}`);
    } else {
      say(' for scancol = colfirst to collast');
      say(` if pfread(scancol, scanrow) then blocked = 1 : ${back}`);
    }
    say(' next');
    say(' next');
    say(` ${back}`);
    say();
    say(' rem Which blocks would the sprite cover? blocked = 2 means it is off the playfield.');
    say('wallrange');
    say(' blocked = 2');
    say(` if wantx < 10 then ${back}`);
    say(' colfirst = 0');
    say(' if wantx > 16 then colfirst = wantx - 17 : colfirst = colfirst / 4');
    say(` if colfirst > ${PLAYFIELD_WIDTH - 1} then ${back}`);
    say(' collast = wantx - 10 : collast = collast / 4');
    say(` if collast > ${PLAYFIELD_WIDTH - 1} then collast = ${PLAYFIELD_WIDTH - 1}`);
    if (grid.unit === 8) {
      say(' rowfirst = wanty - sprheight : rowfirst = rowfirst / 8');
      say(' rowlast = wanty - 1 : rowlast = rowlast / 8');
    } else {
      say(' rowfirst = wanty - sprheight : rowfirst = rowof[rowfirst]');
      say(' rowlast = wanty - 1 : rowlast = rowof[rowlast]');
    }
    say(` if rowlast > ${grid.rows - 1} then rowlast = ${grid.rows - 1}`);
    say(' blocked = 0');
    say(` ${back}`);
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
    into('tune');
    if (em.tune && em.tune.mode !== 'inline') {
      const back = em.back(em.tune.callers);
      say(` rem ---- The tune, from the game${title ? ' or the title screen' : ''} ----`);
      say('playtune');
      if (offer.music) {
        say(' if musicoff = 0 then goto tuneon');
        say(` AUDV1 = 0${usesSound ? ' : if soundleft = 0 then AUDV0 = 0' : ' : AUDV0 = 0'}`);
        say(` ${back}`);
        say('tuneon');
      }
      for (const line of music.everyFrame) say(line);
      say(` ${back}`);
      say();
    }
    say(' rem ---- The tune. One number for each step. ----');
    for (const line of music.tables) say(line);
    say();
    into();
  }

  const spawnPlayfield = manyScreens
    ? Array.from({ length: grid.rows }, (_, r) => Array.from({ length: PLAYFIELD_WIDTH }, (_, c) => screens.some((s) => s[r]?.[c])))
    : project.playfield;
  const safeSpawns = (height: number, fallback: { x: number; y: number }) => {
    const combined = spawnPoints(spawnPlayfield, height, fallback, grid.unit, yMax);
    if (!manyScreens || combined.some((p) => p.x !== fallback.x || p.y !== fallback.y)) return combined;
    return spawnPoints(project.playfield, height, fallback, grid.unit, yMax);
  };

  into('rules');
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
  into();
}

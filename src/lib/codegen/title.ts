// Emits the title screen loop, menu transitions, and title screen tables.
import { basicHex } from '../palette';
import { PLAYFIELD_WIDTH } from '../project';
import { LEFT_RIGHT_ARROWS, TEXT_HEIGHT, UP_DOWN_ARROWS, textRows } from '../title';
import { backgroundBytes, picture, type Emitter } from './emit';
import type { CodegenPlan } from './plan';

export function emitTitle(plan: CodegenPlan, em: Emitter) {
  const { title, menu, grid, fine, music, usesSound, showLives, usesScore, manyScreens, project } = plan;
  if (!title) return;
  const { say, emitPlayfield, at, into, bankOf } = em;
  const fg = basicHex(title.color);
  const bg = basicHex(title.backgroundColor);
  const textTop = grid.rows - TEXT_HEIGHT;
  const moved = bankOf('title') !== 1;
  const arrowsY = (height: number) => textTop * grid.unit + Math.max(0, Math.floor((TEXT_HEIGHT * grid.unit - height) / 2)) + height;

  say(' rem ---- Title screen ----');
  for (const line of menu) if (line.variable && line.start) say(` ${line.variable} = ${line.start}`);
  if (moved) {
    say(` rem The title screen is in bank ${bankOf('title')}.`);
    say(` goto ${at('title', 'title')}`);
    say();
    into('title');
    say(' rem ---- Title screen ----');
  }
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
  if (fine) {
    say(' rem Show a frame first. After a game, this frame has already done its work,');
    say(' rem and copying the words and the picture needs a whole one.');
    say(` COLUBK = ${bg} : COLUPF = ${bg} : COLUP0 = ${bg} : COLUP1 = ${bg}`);
    say(' drawscreen');
  }
  say(' gosub showmenu');
  if (fine) {
    say(` COLUBK = ${bg} : COLUPF = ${bg} : COLUP0 = ${bg} : COLUP1 = ${bg}`);
    say(' drawscreen');
    say(` COLUBK = ${bg} : COLUPF = ${fg} : COLUP0 = ${fg} : COLUP1 = ${fg}`);
    say(' gosub drawtitle');
  }
  say('titleloop');
  say(` COLUBK = ${bg} : COLUPF = ${fg} : COLUP0 = ${fg} : COLUP1 = ${fg}`);
  say(' rem The score from the last game stays on show.');
  say(` scorecolor = ${usesScore ? basicHex(project.scoreColor) : bg}`);
  if (showLives) say(` pfscorecolor = ${bg}`);
  if (music) say(` gosub ${at('playtune', 'tune')}`);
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
  if (moved) {
    say(' rem Back to bank 1, where the game is.');
    say(` goto ${at('restart')}`);
    into();
  }
  say();
}

export function emitTitleTables(plan: CodegenPlan, em: Emitter) {
  const { title, menu, grid, fine, manyScreens, hasEnemy, project } = plan;
  if (!title) return;
  const { say, emitPlayfield, emitSprite, emitCopy } = em;
  const fg = basicHex(title.color);
  const bg = basicHex(title.backgroundColor);
  const textTop = grid.rows - TEXT_HEIGHT;
  const blank = picture(['........']);
  em.into('title');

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
        say(` temp4 = ${wordBytes.length} : goto menuwords`);
        wordBytes.push(...backgroundBytes(words));
      } else {
        emitPlayfield([...titlePic, blankRow, ...words]);
        say(` ${em.back()}`);
      }
    });
  });
  say();
  if (fine) {
    say(' rem Copy one line of words into the bottom rows of the background.');
    say('menuwords');
    say(` for temp1 = ${textTop * 4} to ${textTop * 4 + TEXT_HEIGHT * 4 - 1}`);
    say(' temp2 = menutext[temp4]');
    say(' pfw[temp1] = temp2');
    say(' temp4 = temp4 + 1');
    say(' next');
    say(` ${em.back()}`);
    say(' data menutext');
    for (let i = 0; i < wordBytes.length; i += 20) say(' ' + wordBytes.slice(i, i + 20).join(', '));
    say('end');
    say();
    emitCopy('drawtitle', 'titlepicture', backgroundBytes([...titlePic, blankRow]), { bg, pf: fg, p0: fg, p1: fg });
    if (!manyScreens) {
      emitCopy('drawgame', 'gamepicture', backgroundBytes(project.playfield.slice(0, grid.rows)), {
        bg: basicHex(project.backgroundColor),
        pf: basicHex(project.playfieldColor),
        p0: basicHex(project.player.sprite.color),
        p1: hasEnemy ? basicHex(project.enemy.sprite.color) : undefined,
      });
    }
  }
  em.into();
}

// Shared batari Basic emission primitives used across the codegen modules.
import {
  MAX_LIVES,
  PLAYFIELD_WIDTH,
  SPRITE_WIDTH,
  describeAction,
  describeTrigger,
  type Action,
  type Rule,
  type SoundName,
} from '../project';
import type { Layout, Part } from './layout';
import { clamp, X_MAX, X_MIN, type CodegenPlan, type Direction, type MovePace } from './plan';

/** The bit for each of the 32 columns within its byte of batari Basic's background. */
export const COLBIT = (() => {
  const bits = [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];
  const order = [...bits, ...[...bits].reverse()];
  return [...order, ...order];
})();

/** A picture as the bytes batari Basic keeps for it: four a row. */
export function backgroundBytes(rows: boolean[][]): number[] {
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

export const picture = (lines: string[]) => lines.map((line) => [...line].map((ch) => ch === 'X'));

export function createEmitter(plan: CodegenPlan, layout: Layout = { size: '4k', banks: {} }) {
  // The program is written bank by bank. Bank 1 comes first and holds the main loop.
  const sections = new Map<number, string[]>([[1, []]]);
  let bank = 1;
  const say = (line = '') => sections.get(bank)!.push(line);
  /** The bank a part of the game is in. */
  const bankOf = (part: Part) => layout.banks[part] ?? 1;
  /** Writes what follows into a part's bank, or into bank 1 when no part is named. */
  const into = (part?: Part) => {
    bank = part ? bankOf(part) : 1;
    if (!sections.has(bank)) sections.set(bank, []);
  };
  /**
   * A label as a goto or gosub names it from here: the bare name in the same
   * bank, and "name bank2" from another. batari Basic does the bank switch.
   */
  const at = (name: string, part?: Part) => {
    const there = part ? bankOf(part) : 1;
    return there === bank ? name : `${name} bank${there}`;
  };
  /**
   * The word that ends a subroutine. On a cartridge with banks a plain
   * "return" first works out which bank called, every time. Saying so is
   * quicker: "thisbank" when every caller is in the subroutine's own bank,
   * "otherbank" when none is. `callers` are the parts that call it, with
   * undefined for the main loop; left out, it means "only its own bank".
   */
  const back = (callers?: (Part | undefined)[]) => {
    if (layout.size === '4k') return 'return';
    const from = (callers ?? []).map((part) => (part ? bankOf(part) : 1));
    if (from.every((b) => b === bank)) return 'return thisbank';
    if (from.every((b) => b !== bank)) return 'return otherbank';
    return 'return';
  };
  /**
   * How the tune gets played each frame.
   * - 'inline': its lines sit in the main loop.
   * - 'main': a subroutine the main loop calls.
   * - 'rules': a subroutine the rules call, because the two share a bank away
   *   from the main loop. The main loop then makes one call a frame into that
   *   bank, not two. A finished game runs no rules, so there it calls the tune.
   */
  const tune = ((): { mode: 'inline' | 'main' | 'rules'; callers: (Part | undefined)[] } | null => {
    if (!plan.music) return null;
    const title: Part[] = plan.title ? ['title'] : [];
    if (bankOf('tune') === 1 && !plan.title) return { mode: 'inline', callers: [] };
    if (bankOf('tune') !== 1 && plan.rules.length > 0 && bankOf('rules') === bankOf('tune')) {
      return { mode: 'rules', callers: ['rules', ...(plan.usesGameOver ? [undefined] : []), ...title] };
    }
    return { mode: 'main', callers: [undefined, ...title] };
  })();
  /** The whole program: bank 1, then each other bank under its "bank" line. */
  const source = () => {
    const out = [...sections.get(1)!];
    for (const n of [...sections.keys()].filter((b) => b !== 1).sort((a, b) => a - b)) {
      out.push(` rem ======== Bank ${n} of the cartridge ========`, ` bank ${n}`, '', ...sections.get(n)!);
    }
    return out.join('\n');
  };
  let labelCount = 0;
  const label = (stem: string) => `${stem}${++labelCount}`;

  const emitPlayfield = (rows: boolean[][]) => {
    say(' playfield:');
    for (let r = 0; r < plan.grid.rows; r++) {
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

  const emitCopy = (
    name: string,
    table: string,
    bytes: number[],
    colors?: { bg: string; pf: string; p0: string; p1?: string },
    callers?: (Part | undefined)[],
  ) => {
    say(' rem Put up a whole picture, a quarter each frame. Each quarter gets a frame to');
    say(' rem itself, the last one too, so whatever runs next starts on a fresh frame.');
    say(name);
    for (let start = 0; start < bytes.length; start += 32) {
      const end = Math.min(bytes.length, start + 32) - 1;
      say(` for temp1 = ${start} to ${end}`);
      say(` temp2 = ${table}[temp1]`);
      say(' pfw[temp1] = temp2');
      say(' next');
      if (colors) {
        say(` COLUBK = ${colors.bg} : COLUPF = ${colors.pf} : COLUP0 = ${colors.p0}${colors.p1 ? ` : COLUP1 = ${colors.p1}` : ''}`);
      }
      say(' drawscreen');
    }
    say(` ${back(callers)}`);
    say(` data ${table}`);
    for (let i = 0; i < bytes.length; i += 16) say(' ' + bytes.slice(i, i + 16).join(', '));
    say('end');
    say();
  };

  const atEdge = (sprite: string, direction: Direction, step: number, height: number) => {
    switch (direction) {
      case 'left':
        return `${sprite}x < ${X_MIN + step}`;
      case 'right':
        return `${sprite}x > ${X_MAX - step}`;
      case 'up':
        return `${sprite}y < ${height + step}`;
      case 'down':
        return `${sprite}y > ${plan.yMax - step}`;
    }
  };

  const emitStep = (sprite: 'player0' | 'player1', direction: Direction, step: number, height: number, onBlocked?: string) => {
    const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
    const sign = direction === 'left' || direction === 'up' ? '-' : '+';
    if (!plan.walls) {
      say(` ${sprite}${axis} = ${sprite}${axis} ${sign} ${step}`);
      return;
    }
    say(` wantx = ${sprite}x : wanty = ${sprite}y : sprheight = ${height}`);
    say(` want${axis} = ${sprite}${axis} ${sign} ${step}`);
    say(` gosub wall${direction}`);
    if (onBlocked) say(` if blocked = 1 then ${onBlocked}`);
    say(` if blocked = 0 then ${sprite}${axis} = want${axis}`);
  };

  const emitAction = (action: Action) => {
    say(` rem ${describeAction(action, plan.enemyName)}`);
    switch (action.type) {
      case 'score':
        say(` score = score + ${clamp(action.points, 1, 1000)}`);
        break;
      case 'lose-life':
        say(' if livesleft > 0 then livesleft = livesleft - 1');
        if (plan.noLivesRules.length) say(' if livesleft = 0 then gosub outoflives');
        break;
      case 'player-home':
        say(` player0x = ${plan.playerStart.x} : player0y = ${plan.playerStart.y}`);
        break;
      case 'enemy-home':
        say(` player1x = ${plan.enemyStart.x} : player1y = ${plan.enemyStart.y}`);
        break;
      case 'enemy-random':
        say(' temp1 = rand & 15');
        say(' player1x = spawnx[temp1] : player1y = spawny[temp1]');
        break;
      case 'sound': {
        const s = SOUNDS[action.sound] ?? SOUNDS.beep;
        say(`${plan.offer.sound ? ' if soundoff = 0 then' : ''} AUDC0 = ${s.tone} : AUDF0 = ${s.pitch} : soundleft = ${s.frames}`);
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
        const skip = label('shootdone');
        say(` if shotdir > 0 then goto ${skip}`);
        say(` shotdir = facing : ${plan.pm}x = player0x + 3 : ${plan.pm}y = player0y - ${Math.floor(plan.playerHeight / 2)}`);
        say(skip);
        break;
      }
      case 'enemy-shoot': {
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
        say(` missile1x = player1x + 3 : missile1y = player1y - ${Math.floor(plan.enemyHeight / 2)}`);
        say(skip);
        break;
      }
      case 'next-screen':
        say(' screennow = screennow + 1 : newscreen = 1');
        say(` if screennow = ${plan.screens.length} then screennow = 0`);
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
    say(` rem ---- When ${describeTrigger(rule.when, plan.enemyName)} ----`);
    for (const action of rule.then) emitAction(action);
  };

  const emitShotFlight = (stem: string, dir: string, m: string) => {
    say(` if ${dir} = 0 then goto ${stem}done`);
    say(` if ${dir} = 1 then ${m}y = ${m}y - 2`);
    say(` if ${dir} = 2 then ${m}y = ${m}y + 2`);
    say(` if ${dir} = 3 then ${m}x = ${m}x - 3`);
    say(` if ${dir} = 4 then ${m}x = ${m}x + 3`);
    say(` if ${m}x < 4 then goto ${stem}gone`);
    say(` if ${m}x > 156 then goto ${stem}gone`);
    say(` if ${m}y < 4 then goto ${stem}gone`);
    say(` if ${m}y > ${plan.yMax} then goto ${stem}gone`);
    if (plan.walls) say(` if collision(${m},playfield) then goto ${stem}gone`);
    say(` goto ${stem}done`);
    say(`${stem}gone`);
    say(` ${dir} = 0 : ${m}y = 200`);
    say(`${stem}done`);
    say();
  };

  const emitEnemyMove = (pace: MovePace, tag: string) => {
    const step = pace === 'dash' ? 3 : pace === 'fast' ? 2 : 1;
    const lbl = (stem: string) => `${stem}${tag}`;
    if (pace === 'crawl') say(' if framecount{0} then goto enemydone');
    if (pace === 'crawl') say(' if framecount{1} then goto enemydone');
    if (pace === 'slow') say(' if framecount{0} then goto enemydone');
    const edge = (direction: Direction) => atEdge('player1', direction, step, plan.enemyHeight);
    const move = (direction: Direction, onBlocked?: string) => emitStep('player1', direction, step, plan.enemyHeight, onBlocked);
    if (plan.project.enemy.behavior === 'chase') {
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
      const [back, forth]: Direction[] = plan.project.enemy.behavior === 'patrol-h' ? ['left', 'right'] : ['up', 'down'];
      say(` if enemydir = 1 then goto ${lbl('patrolforth')}`);
      say(` if ${edge(back)} then enemydir = 1 : goto enemydone`);
      if (plan.walls) move(back, 'enemydir = 1');
      else move(back);
      say(' goto enemydone');
      say(lbl('patrolforth'));
      say(` if ${edge(forth)} then enemydir = 0 : goto enemydone`);
      if (plan.walls) move(forth, 'enemydir = 0');
      else move(forth);
    }
    say(' goto enemydone');
  };

  return {
    source,
    bankOf,
    into,
    at,
    back,
    tune,
    say,
    label,
    emitPlayfield,
    emitSprite,
    emitCopy,
    atEdge,
    emitStep,
    emitAction,
    emitRuleBody,
    emitShotFlight,
    emitEnemyMove,
  };
}

export type Emitter = ReturnType<typeof createEmitter>;

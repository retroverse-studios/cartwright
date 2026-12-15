// Pages to print: blank grid paper for planning a game away from the screen,
// and a sheet that shows a finished design.
//
// Each is one web page with no script and no outside files. The person opens
// it in a browser and prints it. Grids are drawn as SVG in millimetres, so
// they come out the same size on A4 and on US Letter.
import { cssColor, basicHex } from './palette';
import {
  ACTION_TYPES,
  PLAYFIELD_WIDTH,
  SPRITE_MAX_HEIGHT,
  SPRITE_WIDTH,
  TRIGGER_TYPES,
  allScreens,
  describeAction,
  describeTrigger,
  geometry,
  newAction,
  newRule,
  type ActionType,
  type Detail,
  type Project,
  type TriggerType,
} from './project';
import { escapeHtml, gameName, howToPlay } from './share';

/** The editors' own shapes: a sprite square is 20 by 25, a background block 14 by 28 (or 14 by 10 when fine). */
const SPRITE_SHAPE = 25 / 20;
const blockShape = (detail: Detail) => (geometry(detail).unit === 8 ? 28 : 10) / 14;

const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const CSS = `
@page { margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; padding: 12mm; max-width: 210mm; font: 11pt/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; background: #fff; }
h1 { font-size: 16pt; margin: 0 0 2mm; }
h2 { font-size: 12pt; margin: 6mm 0 2mm; }
p { margin: 0 0 3mm; }
.tip { background: #eef3ff; border: 1px solid #c5d3f5; border-radius: 4px; padding: 3mm; margin-bottom: 6mm; }
.small { font-size: 9pt; color: #444; }
.sheet { break-after: page; }
.sheet:last-child { break-after: auto; }
.grids { display: flex; flex-wrap: wrap; gap: 6mm 8mm; }
.grids figure { margin: 0; break-inside: avoid; }
.blank { display: flex; gap: 2mm; align-items: baseline; margin-top: 1.5mm; font-size: 9pt; }
.blank span { flex: 1; border-bottom: 0.3mm solid #777; height: 5mm; }
svg { display: block; }
.cards { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.card { border: 0.5mm solid #111; border-radius: 3mm; padding: 4mm; break-inside: avoid; }
.card b { display: block; font-size: 10pt; letter-spacing: 0.08em; }
.line { border-bottom: 0.3mm solid #777; height: 8mm; }
.then .line::before { content: "\\25A2"; margin-right: 2mm; position: relative; top: 2.5mm; }
.columns { columns: 2; column-gap: 10mm; }
.columns li { break-inside: avoid; }
ul { margin: 0 0 3mm; padding-left: 5mm; }
ol { margin: 0 0 3mm; padding-left: 9mm; }
.swatches { display: flex; flex-wrap: wrap; gap: 3mm 8mm; }
.swatch { display: flex; align-items: center; gap: 2mm; }
.swatch i { width: 9mm; height: 9mm; border: 0.3mm solid #111; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
svg rect { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
footer { margin-top: 8mm; font-size: 9pt; color: #444; }
@media print { body { padding: 0; max-width: none; } .tip { display: none; } }
`;

const TIP =
  '<p class="tip">To print this page, choose Print in your browser (Ctrl+P, or ⌘P on a Mac). This box is left off the paper.</p>';

function page(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">
<title>${escapeHtml(title)}</title>
<meta name="generator" content="Cartwright">
<style>${CSS}</style>
</head>
<body>
${TIP}
${body}
</body>
</html>
`;
}

const mm = (n: number) => +n.toFixed(2);

interface GridOptions {
  cols: number;
  rows: number;
  /** One square, in millimetres. */
  cellW: number;
  cellH: number;
  /** A heavier line every this many columns and rows; 0 for none. */
  everyCol?: number;
  everyRow?: number;
  /** Squares to fill, and the colours to use. Left out, the grid is blank. */
  filled?: boolean[][];
  on?: string;
  off?: string;
  label: string;
}

/** A grid as SVG, sized in millimetres. */
export function gridSvg(o: GridOptions): string {
  const w = o.cols * o.cellW;
  const h = o.rows * o.cellH;
  const parts: string[] = [];
  if (o.filled) {
    parts.push(`<rect width="${mm(w)}" height="${mm(h)}" fill="${o.off ?? '#fff'}"/>`);
    o.filled.slice(0, o.rows).forEach((row, r) =>
      row.slice(0, o.cols).forEach((cell, c) => {
        if (cell) parts.push(`<rect x="${mm(c * o.cellW)}" y="${mm(r * o.cellH)}" width="${mm(o.cellW)}" height="${mm(o.cellH)}" fill="${o.on ?? '#111'}"/>`);
      }),
    );
  }
  const line = (x1: number, y1: number, x2: number, y2: number, heavy: boolean) =>
    `<line x1="${mm(x1)}" y1="${mm(y1)}" x2="${mm(x2)}" y2="${mm(y2)}" stroke="${heavy ? '#111' : '#999'}" stroke-width="${heavy ? 0.35 : 0.15}"/>`;
  // A filled picture keeps only its border, so the lines do not hide the colours.
  for (let c = 0; c <= o.cols; c++) {
    const edge = c === 0 || c === o.cols;
    if (o.filled && !edge) continue;
    parts.push(line(c * o.cellW, 0, c * o.cellW, h, edge || (!!o.everyCol && c % o.everyCol === 0)));
  }
  for (let r = 0; r <= o.rows; r++) {
    const edge = r === 0 || r === o.rows;
    if (o.filled && !edge) continue;
    parts.push(line(0, r * o.cellH, w, r * o.cellH, edge || (!!o.everyRow && r % o.everyRow === 0)));
  }
  // Half a line's width of room all round, so the border is not cut off.
  const pad = 0.2;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(o.label)}" width="${mm(w + pad * 2)}mm" height="${mm(h + pad * 2)}mm" viewBox="${-pad} ${-pad} ${mm(w + pad * 2)} ${mm(h + pad * 2)}">${parts.join('')}</svg>`;
}

const blank = (label: string) => `<div class="blank">${label} <span></span></div>`;

/** How many blank sprites the sprite paper holds. */
export const SPRITES_PER_PAGE = 8;

/** Blank grids for drawing sprites in pencil. */
export function spritePaper(): string {
  // Two rows of four have to fit US Letter, which is shorter than A4.
  const cellW = 4.6;
  const grid = gridSvg({ cols: SPRITE_WIDTH, rows: SPRITE_MAX_HEIGHT, cellW, cellH: cellW * SPRITE_SHAPE, everyCol: 4, everyRow: 4, label: 'A blank sprite grid' });
  const one = `<figure>${grid}${blank('Name')}${blank('Colour')}</figure>`;
  return page(
    'Sprite paper',
    `<div class="sheet">
<h1>Sprite paper</h1>
<p class="small">A sprite is ${SPRITE_WIDTH} squares wide and up to ${SPRITE_MAX_HEIGHT} tall, in one colour. Shade the squares that are on. The squares are a little taller than wide, as they are on the TV. A sprite shorter than ${SPRITE_MAX_HEIGHT} rows uses the top of the grid.</p>
<div class="grids">${one.repeat(SPRITES_PER_PAGE)}</div>
</div>`,
  );
}

/** Blank grids for drawing a screen's background in pencil. */
export function screenPaper(detail: Detail = 'standard'): string {
  const rows = geometry(detail).rows;
  // Two screens have to fit one sheet of US Letter.
  const cellW = 4.3;
  const cellH = cellW * blockShape(detail);
  const grid = gridSvg({ cols: PLAYFIELD_WIDTH, rows, cellW, cellH, everyCol: 8, everyRow: detail === 'fine' ? 8 : 0, label: 'A blank screen grid' });
  const score = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="${mm(PLAYFIELD_WIDTH * cellW + 0.4)}mm" height="7.4mm" viewBox="-0.2 -0.2 ${mm(PLAYFIELD_WIDTH * cellW + 0.4)} 7.4"><rect width="${mm(PLAYFIELD_WIDTH * cellW)}" height="7" fill="none" stroke="#111" stroke-width="0.35" stroke-dasharray="1.5 1"/><text x="${mm((PLAYFIELD_WIDTH * cellW) / 2)}" y="4.9" text-anchor="middle" font-size="3.2" font-family="sans-serif" fill="#444">The score is drawn here</text></svg>`;
  const one = `<figure>${grid}${score}${blank('Screen')}</figure>`;
  const kind = detail === 'fine' ? 'the fine background' : 'the standard background';
  return page(
    'Screen paper',
    `<div class="sheet">
<h1>Screen paper</h1>
<p class="small">A screen is ${PLAYFIELD_WIDTH} blocks across and ${rows} rows down (${kind}). Shade the blocks that are walls. Every block on a screen is the same colour. A game can have up to four screens.</p>
<div class="grids">${one.repeat(2)}</div>
</div>`,
  );
}

const OTHER = 'the other sprite';

/** What a card can start with, written with a gap where a number or a choice goes. */
export function triggerChoice(type: TriggerType): string {
  switch (type) {
    case 'timer':
      return 'every ___ seconds';
    case 'score':
      return 'the score reaches ___';
    case 'edge':
      return 'the player reaches the ___ edge (top, bottom, left or right)';
    default:
      return describeTrigger(newRule(type).when, OTHER);
  }
}

/** What a card can do, written with a gap where a number or a choice goes. */
export function actionChoice(type: ActionType): string {
  switch (type) {
    case 'score':
      return 'add ___ to the score';
    case 'sound':
      return 'play a sound (beep, coin, zap or boom)';
    default:
      return describeAction(newAction(type), OTHER);
  }
}

/** How many blank cards the rule card paper holds. */
export const CARDS_PER_PAGE = 8;

/** Blank "When … then …" cards to cut out, and the list of what a card can say. */
export function ruleCardPaper(): string {
  const card = `<div class="card"><b>WHEN</b><div class="line"></div><div class="then"><b style="margin-top:3mm">THEN</b><div class="line"></div><div class="line"></div><div class="line"></div></div></div>`;
  const list = (items: string[]) => `<ul>${items.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`;
  return page(
    'Rule cards',
    `<div class="sheet">
<h1>Rule cards</h1>
<p class="small">Each card is one rule. Write what starts it after WHEN, and up to three things that happen after THEN. Cut the cards out and lay them on a table to plan the game. The next page lists what a card can say.</p>
<div class="cards">${card.repeat(CARDS_PER_PAGE)}</div>
</div>
<div class="sheet">
<h1>What a card can say</h1>
<h2>When…</h2>
${list(TRIGGER_TYPES.map(triggerChoice))}
<h2>Then…</h2>
<div class="columns">${list(ACTION_TYPES.map(actionChoice))}</div>
<p class="small">"${OTHER}" is the second sprite. In the game it has the name you give it.</p>
</div>`,
  );
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "When the player…", but "Every second" and not "When every second". */
const whenWords = (trigger: string) => (trigger.startsWith('every ') ? cap(trigger) : `When ${trigger}`);

/** One page that shows a game's design: its pictures, colours, rules and how it plays. */
export function designSheet(project: Project, date = ''): string {
  const other = project.enemy.name.trim() || OTHER;
  const name = gameName(project);
  const author = project.share.author.trim();
  const tagline = project.share.tagline.trim();
  const back = cssColor(project.backgroundColor);

  const sprite = (label: string, rows: boolean[][], color: number) =>
    `<figure>${gridSvg({ cols: SPRITE_WIDTH, rows: Math.max(rows.length, 1), cellW: 3, cellH: 3 * SPRITE_SHAPE, filled: rows, on: cssColor(color), off: back, label })}<figcaption class="small">${escapeHtml(label)}</figcaption></figure>`;
  const sprites = [sprite('The player', project.player.sprite.rows, project.player.sprite.color)];
  if (project.enemy.enabled) sprites.push(sprite(cap(other), project.enemy.sprite.rows, project.enemy.sprite.color));

  const swatch = (label: string, value: number) =>
    `<span class="swatch"><i style="background:${cssColor(value)}"></i>${escapeHtml(label)} ${basicHex(value)}</span>`;
  const colours = [swatch('Background', project.backgroundColor), swatch('Walls', project.playfieldColor), swatch('Player', project.player.sprite.color)];
  if (project.enemy.enabled) colours.push(swatch(cap(other), project.enemy.sprite.color));
  colours.push(swatch('Score', project.scoreColor));

  const cellW = 2.6;
  const screens = allScreens(project).map((rows, i) => {
    const label = `Screen ${i + 1}`;
    return `<figure>${gridSvg({ cols: PLAYFIELD_WIDTH, rows: rows.length, cellW, cellH: cellW * blockShape(project.detail), filled: rows, on: cssColor(project.playfieldColor), off: back, label })}<figcaption class="small">${label}</figcaption></figure>`;
  });
  // A title screen with nothing drawn on it would print as an empty box.
  if (project.title.enabled && project.title.picture.some((row) => row.some(Boolean))) {
    screens.unshift(
      `<figure>${gridSvg({ cols: PLAYFIELD_WIDTH, rows: project.title.picture.length, cellW, cellH: cellW * blockShape(project.detail), filled: project.title.picture, on: cssColor(project.title.color), off: cssColor(project.title.backgroundColor), label: 'The title picture' })}<figcaption class="small">Title picture</figcaption></figure>`,
    );
  }

  const facts = [
    project.lives > 0 ? `${project.lives} ${project.lives === 1 ? 'life' : 'lives'} to start` : 'No lives are counted',
    `${allScreens(project).length} ${allScreens(project).length === 1 ? 'screen' : 'screens'}, with ${project.detail === 'fine' ? 'the fine' : 'the standard'} background`,
    project.title.enabled ? 'It has a title screen' : 'It has no title screen',
    project.playSong ? 'A tune plays during the game' : 'No tune plays during the game',
  ];

  const rules = project.rules.map(
    (rule) => `<li>${escapeHtml(whenWords(describeTrigger(rule.when, other)))}: ${escapeHtml(rule.then.map((a) => describeAction(a, other)).join('; ') || 'nothing happens')}.</li>`,
  );
  const list = (items: string[]) => `<ul>${items.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`;

  return page(
    `${name}: design sheet`,
    `<h1>${escapeHtml(name)}</h1>
${tagline ? `<p>${escapeHtml(tagline)}</p>` : ''}
${author ? `<p class="small">By ${escapeHtml(author)}</p>` : ''}
<h2>Sprites</h2>
<div class="grids">${sprites.join('')}</div>
<h2>Colours</h2>
<div class="swatches">${colours.join('')}</div>
<p class="small">The numbers are the console's colour values. A printer will not match the TV exactly.</p>
<h2>Screens</h2>
<div class="grids">${screens.join('')}</div>
<h2>How to play</h2>
${list(howToPlay(project))}
<h2>The game</h2>
${list(facts)}
<h2>Rule cards</h2>
${rules.length ? `<ol>${rules.join('')}</ol>` : '<p>This game has no rule cards yet.</p>'}
<footer>Made with Cartwright, an Atari 2600 game maker.${date ? ` Printed from the design as it was on ${escapeHtml(date)}.` : ''}</footer>`,
  );
}

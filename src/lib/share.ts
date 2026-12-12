// Shared game pages: one HTML file with the emulator and the cartridge inside,
// so a game can be sent by email or put on any web host and played with
// nothing installed. A play page is just the game; a landing page adds a
// picture, a description, how to play, a download and credits.
import { LICENCE_INFO, licenceNotice } from './licence';
import { isSafeImageDataUrl, type Action, type Project, type Rule } from './project';

export interface SharedGame {
  project: Project;
  rom: Uint8Array;
  /** The player script from scripts/player.mjs. */
  player: string;
  /** The picture at the top of the landing page. */
  hero?: Hero;
}

/** One picture, or several shown in turn, as data URLs. */
export interface Hero {
  pictures: string[];
  /** A slow pan and zoom. */
  kenBurns: boolean;
  /** Keep the pixels sharp when scaled, for pictures of the game itself. */
  pixelated: boolean;
}

/** Seconds each picture of a slideshow stays up. */
const SLIDE_SECONDS = 4;

function heroHtml(hero: Hero, name: string): string {
  const pictures = hero.pictures.filter(isSafeImageDataUrl);
  const n = pictures.length;
  if (n === 0) return '';
  const total = n * SLIDE_SECONDS;
  const css: string[] = [];
  const animations = (i: number) => {
    const list: string[] = [];
    if (n > 1) list.push(`slide ${total}s ${i * SLIDE_SECONDS}s infinite`);
    if (hero.kenBurns) list.push(n > 1 ? `kenburns ${total}s ${i * SLIDE_SECONDS}s infinite` : 'kenburns 14s ease-in-out infinite alternate');
    return list.length ? ` style="animation: ${list.join(', ')}"` : '';
  };
  if (n > 1) {
    // Each picture fades in, stays for its turn, and fades out as the next comes in.
    const share = 100 / n;
    const fade = Math.min(share / 4, 4);
    css.push(`@keyframes slide { 0% { opacity: 0 } ${fade.toFixed(2)}% { opacity: 1 } ${share.toFixed(2)}% { opacity: 1 } ${(share + fade).toFixed(2)}% { opacity: 0 } 100% { opacity: 0 } }`);
    css.push('#tv .poster { opacity: 0 }');
  }
  if (hero.kenBurns) {
    const end = n > 1 ? `${(100 / n + 4).toFixed(2)}%` : '100%';
    css.push(`@keyframes kenburns { 0% { transform: scale(1) translate(0, 0) } ${end} { transform: scale(1.18) translate(-3%, -2%) } ${n > 1 ? '100% { transform: scale(1.18) translate(-3%, -2%) } ' : ''}}`);
  }
  css.push('@media (prefers-reduced-motion: reduce) { #tv .poster { animation: none !important; opacity: 1 } #tv .poster ~ .poster { display: none } }');
  if (!hero.pixelated) css.push('#tv .poster { image-rendering: auto }');
  const images = pictures
    .map((src, i) => `<img class="poster" src="${escapeHtml(src)}" alt="${i === 0 ? `A picture of ${escapeHtml(name)}` : ''}"${animations(i)}>`)
    .join('\n  ');
  return `<style>${css.join('\n')}</style>\n  ${images}`;
}

/** The name to show for a game. */
export function gameName(project: Project): string {
  return project.name.trim() || 'My Atari game';
}

/** How the game plays, as plain sentences taken from the design itself. */
export function howToPlay(project: Project): string[] {
  const other = project.enemy.name.trim() || 'the other sprite';
  const lines: string[] = [];
  if (project.title.enabled) {
    lines.push('The game opens on its title screen. Push up and down to choose a line of the menu, left and right to change it, and press fire to start.');
  }
  lines.push('Move with the joystick.' + (project.solidWalls ? ' The walls stop you.' : ''));
  if (project.enemy.enabled && project.enemy.behavior !== 'still') {
    const moves: Record<typeof project.enemy.behavior, string> = {
      chase: `${cap(other)} chases you.`,
      'patrol-h': `${cap(other)} goes back and forth.`,
      'patrol-v': `${cap(other)} goes up and down.`,
    };
    const line = moves[project.enemy.behavior];
    if (line) lines.push(line);
  }
  if (project.lives > 0) lines.push(`You start with ${project.lives} ${project.lives === 1 ? 'life' : 'lives'}.`);
  for (const rule of project.rules) {
    const line = ruleSentence(rule, other);
    if (line) lines.push(line);
  }
  return lines;
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A rule as one plain sentence, or '' for a rule that only plays sounds or flashes. */
export function ruleSentence(rule: Rule, other: string): string {
  const when = {
    touch: `When you touch ${other}`,
    shot: `When your shot hits ${other}`,
    hit: `When a shot from ${other} hits you`,
    fire: 'When you press fire',
    timer: rule.when.seconds === 1 ? 'Every second' : `Every ${rule.when.seconds} seconds`,
    'no-lives': 'When your lives run out',
    score: `When your score reaches ${rule.when.score}`,
    wall: 'When you bump into a wall',
    edge: `When you reach the ${rule.when.edge} of the screen`,
    place: 'When you reach the goal',
  }[rule.when.type];
  const what = (a: Action) =>
    ({
      score: `you score ${a.points} ${a.points === 1 ? 'point' : 'points'}`,
      'lose-life': 'you lose a life',
      'player-home': 'you go back to the start',
      'enemy-home': `${other} goes back to its start`,
      'enemy-random': `${other} jumps somewhere new`,
      sound: '',
      'game-over': 'the game ends',
      'gain-life': 'you gain a life',
      'goal-random': 'the goal moves somewhere new',
      'enemy-faster': `${other} speeds up`,
      'enemy-slower': `${other} slows down`,
      shoot: 'you fire a shot',
      'enemy-shoot': `${other} shoots at you`,
      'next-screen': 'you go on to the next screen',
      flash: '',
    })[a.type];
  // Sounds are part of the fun, not the rules, so they are left out.
  const parts = rule.then.map(what).filter(Boolean);
  if (!parts.length) return '';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${when}, ${list}.`;
}

export const KEYS = 'Click the game screen first. Arrow keys move, Space is the fire button.';

/** Text made safe to put in HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** A file name made from the game's name. */
export function fileStem(project: Project): string {
  return gameName(project).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'game';
}

function scripts(game: SharedGame): string {
  // Prevent closing the script tag or entering HTML5 script-data double-escaped state.
  const data = JSON.stringify({ name: gameName(game.project), rom: base64(game.rom) }).replace(/</g, '\\u003c');
  const player = game.player.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return `<script type="application/json" id="cartwright-game">${data}</script>\n<script>${player}</script>`;
}

const CSS = `
:root { color-scheme: dark; --bg: #16130f; --panel: #221d17; --text: #f1e9dc; --muted: #b3a690; --accent: #f08a24; --border: #3b3228; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 32px 20px 48px; }
h1 { font-size: 40px; line-height: 1.1; margin: 0 0 6px; letter-spacing: -0.01em; }
h2 { font-size: 20px; margin: 36px 0 8px; }
.tagline { font-size: 19px; color: var(--muted); margin: 0 0 4px; }
.by { color: var(--muted); margin: 0 0 20px; font-size: 14px; }
#tv { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #000; border-radius: 10px; overflow: hidden; outline: none; border: 2px solid var(--border); }
#tv.focused { border-color: var(--accent); }
#tv canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
#tv .poster { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
#tv .start { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); }
#tv.running .poster, #tv.running .start { display: none; }
#tv[data-error]::after { content: attr(data-error); position: absolute; inset: auto 0 0; padding: 10px; background: #000c; color: #fff; }
button, .button { font: inherit; font-size: 15px; padding: 9px 16px; border-radius: 8px; border: 1px solid var(--border); background: var(--panel); color: var(--text); cursor: pointer; text-decoration: none; display: inline-block; }
.primary { background: var(--accent); border-color: var(--accent); color: #1b1207; font-weight: 600; }
.start { font-size: 20px; padding: 12px 26px; box-shadow: 0 4px 24px #000a; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0 0; }
.switches { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 0; }
.switches button { font-size: 13px; padding: 6px 12px; }
.keys { color: var(--muted); font-size: 14px; margin: 10px 0 0; }
ul { padding-left: 22px; }
li { margin: 4px 0; }
footer { margin-top: 40px; color: var(--muted); font-size: 13px; border-top: 1px solid var(--border); padding-top: 14px; }
a { color: var(--accent); }
`;

// Self-contained page: block all network requests, frames and external resources.
// 'unsafe-eval' is needed by 6502.ts's microevent dispatcher; 'unsafe-inline' by the embedded player.
const PAGE_CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; child-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";

function head(title: string, description = ''): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">
<title>${escapeHtml(title)}</title>
${description ? `<meta name="description" content="${escapeHtml(description)}">\n` : ''}<meta name="generator" content="Cartwright">
<style>${CSS}</style>
</head>`;
}

function tv(name: string, hero?: Hero, play = '▶ Play'): string {
  return `<div id="tv" tabindex="0" role="application" aria-label="${escapeHtml(name)}: the game screen. Click it, then use the arrow keys and Space.">
  <canvas></canvas>
  ${hero?.pictures.length ? heroHtml(hero, name) : ''}
  <button type="button" class="primary start" data-start>${escapeHtml(play)}</button>
</div>
<div class="switches" aria-label="Console switches">
  <button type="button" data-hold="reset" title="Starts the game again">Reset</button>
  <button type="button" data-hold="select" title="Some games use it to choose a game">Select</button>
  <button type="button" data-difficulty="0" title="A is harder, B easier">Left difficulty <b>B</b></button>
  <button type="button" data-difficulty="1" title="A is harder, B easier">Right difficulty <b>B</b></button>
</div>
<p class="keys">${escapeHtml(KEYS)}</p>`;
}

const MADE_WITH = 'Made with Cartwright, an Atari 2600 game maker. The emulator is 6502.ts by Christian Speckner (MIT licence); its notice and those of the parts it uses are in this page\'s source.';

function licenceHtml(project: Project): string {
  const { code, art } = project.share.licence;
  const links = [...new Set([code, art])]
    .filter((l) => Boolean(LICENCE_INFO[l]?.url))
    .map((l) => `<a href="${escapeHtml(LICENCE_INFO[l].url)}" rel="noopener noreferrer">${escapeHtml(LICENCE_INFO[l].name)}</a>`);
  return `<p>${licenceNotice(project).map(escapeHtml).join(' ')}</p>${links.length ? `\n<p>The licence${links.length > 1 ? 's' : ''} in full: ${links.join(', ')}.</p>` : ''}`;
}

/** Just the game: a screen, the console switches and the keys. */
export function playPage(game: SharedGame): string {
  const name = gameName(game.project);
  return `${head(name)}
<body>
<main>
<h1>${escapeHtml(name)}</h1>
${tv(name)}
<footer>${licenceNotice(game.project).map(escapeHtml).join(' ')}<br>${escapeHtml(MADE_WITH)}</footer>
</main>
${scripts(game)}
</body>
</html>
`;
}

function paragraphs(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

/** A page about the game: picture, play, download, description, how to play, credits. */
export function landingPage(game: SharedGame): string {
  const { project } = game;
  const name = gameName(project);
  const { author, tagline, description, credits } = project.share;
  const rom = `data:application/octet-stream;base64,${base64(game.rom)}`;
  const creditLines = [
    ...project.share.sources.filter((s) => s.what.trim() || s.from.trim()).map((s) => [s.what.trim(), s.from.trim()].filter(Boolean).join(': ')),
    ...credits.split('\n').map((l) => l.trim()).filter(Boolean),
  ];
  return `${head(name, tagline)}
<body>
<main>
<h1>${escapeHtml(name)}</h1>
${tagline.trim() ? `<p class="tagline">${escapeHtml(tagline.trim())}</p>` : ''}
${author.trim() ? `<p class="by">By ${escapeHtml(author.trim())}</p>` : '<p class="by">A game for the Atari 2600</p>'}
${tv(name, game.hero, '▶ Play in the browser')}
<div class="actions">
  <a class="button" href="${rom}" download="${fileStem(project)}.bin">Download the cartridge (.bin)</a>
</div>
${description.trim() ? `<h2>About the game</h2>\n${paragraphs(description)}` : ''}
<h2>How to play</h2>
<ul>
${howToPlay(project).map((l) => `  <li>${escapeHtml(l)}</li>`).join('\n')}
</ul>
<h2>On a real console or in Stella</h2>
<p>The cartridge file (.bin) runs in Stella, the free Atari 2600 emulator, and on a real console with a flash cartridge. In Stella, F2 is the Reset switch (Fn+F2 on a Mac laptop).</p>
<h2>Credits</h2>
<ul>
${creditLines.map((l) => `  <li>${escapeHtml(l)}</li>`).join('\n')}
  <li>${escapeHtml(MADE_WITH)}</li>
</ul>
<h2>Licence</h2>
${licenceHtml(project)}
</main>
${scripts(game)}
</body>
</html>
`;
}

// The words behind the Help tab and the first-game walkthrough.
//
// Everything here is written for Cartwright. Where a fact comes from someone
// else's guide, the guide is linked in READING and credited in
// ACKNOWLEDGEMENTS.md. Numbers that the app also uses (lives, playfield size,
// memory) are read from the code in Help.svelte, not typed here, so the help
// cannot drift away from what the app does.
import { MAX_LIVES, type ActionType, type Behavior, type Pace, type SoundName, type TriggerType } from './project';

/** The tabs the walkthrough can send someone to. */
export type GuideTab = 'sprites' | 'screen' | 'title' | 'rules' | 'music';

export interface GuideStep {
  title: string;
  /** One paragraph per entry. */
  text: string[];
  /** The tab this step happens on, if it needs one. */
  tab?: GuideTab;
}

/** The two walkthroughs: change the starter game, or build one from a blank project. */
export type GuideId = 'starter' | 'scratch';

/** The first walkthrough. It assumes the starter game, where a ghost chases the player. */
export const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Play the starter game',
    text: [
      'Press Play at the top of the page. Cartwright builds a cartridge and runs it in the game screen.',
      'Click that screen, then steer with the arrow keys. A ghost chases you. You score 10 points for every second you stay free, and you lose a life each time it catches you.',
    ],
  },
  {
    title: 'Redraw the player',
    tab: 'sprites',
    text: [
      'Each square in the Player grid is one pixel. Click a square to switch it on or off, or drag to paint several.',
      'Pick a new colour beside the grid. About half a second after you stop drawing, the game restarts with your picture in it.',
    ],
  },
  {
    title: 'Change the ghost',
    tab: 'sprites',
    text: [
      'Scroll down to the second sprite. Give it a new name, and the rule cards will use that name.',
      'Try "Walks left and right" under How it moves, then play again. It is a different game already.',
    ],
  },
  {
    title: 'Paint the screen',
    tab: 'screen',
    text: [
      'Click or drag on the grid to add and remove wall blocks. The sprites cannot walk through them while "Walls are solid" is ticked.',
      'Choose Place player, then click a block, to set where the player starts. A chasing sprite cannot find its way round a wall, so walls are how the player escapes.',
    ],
  },
  {
    title: 'Read the rules, then add one',
    tab: 'rules',
    text: [
      'The starter game has three rules. Read each card as a sentence that starts with "When".',
      'Press Add a rule. Set it to "When the fire button is pressed, then play a sound" and choose zap. Click the game screen and press Space to hear it.',
    ],
  },
  {
    title: 'Watch the two meters',
    text: [
      'Under the game are two bars. Cartridge space is how much of the 4,096 bytes on the cartridge your game fills. Memory for the game is how many of the console\'s spare bytes your rules need.',
      'If the cartridge fills up, Cartwright moves the game to a bigger one and tells you. Walls and timers cost the most memory. If that bar fills up, Cartwright tells you what to remove.',
    ],
  },
  {
    title: 'Keep your game',
    text: [
      'Download ROM saves your game as a .bin file. That file is a real Atari 2600 cartridge image, and the Stella emulator will play it.',
      'Your project stays in this browser between visits. Save project, at the top, writes it to a file that you can open again here or on another computer.',
    ],
  },
];

/**
 * The second walkthrough. It starts from blankProject() and builds a coin
 * game: grab the coin as many times as you can before 30 seconds run out.
 */
export const SCRATCH_STEPS: GuideStep[] = [
  {
    title: 'Draw your player',
    tab: 'sprites',
    text: [
      'Your project is now empty: no sprites, no walls, no rules. Step by step you will build a small game from nothing. The player grabs a coin as many times as they can before 30 seconds run out.',
      'Draw your player in the Player grid. Click a square to switch it on, or drag to paint several. Six to eight rows is plenty. Pick a colour beside the grid.',
    ],
  },
  {
    title: 'Try it out',
    tab: 'sprites',
    text: [
      'Press Play at the top of the page, click the game screen, and steer with the arrow keys. There is no game yet, only someone walking about.',
      'Too slow? Move the Speed slider to 2. From now on the game restarts by itself about half a second after each change.',
    ],
  },
  {
    title: 'Make a coin',
    tab: 'sprites',
    text: [
      'Scroll down to the second sprite and tick In the game. Draw a coin in its grid. It starts out yellow.',
      'Type Coin in the Name box. The rule cards will call it that. Leave How it moves on Stays still for now.',
    ],
  },
  {
    title: 'Build the room',
    tab: 'screen',
    text: [
      'Press Add border to put a wall round the edge, then click or drag to add a few blocks inside. Tick Walls are solid so that nobody walks through them. Pick colours for the walls and the background.',
      'Choose Place player and click a block to set where the player starts. Do the same with Place Coin.',
    ],
  },
  {
    title: 'Score a point',
    tab: 'rules',
    text: [
      'Press Add a rule. The new card already says "When the player touches Coin, then add to the score", and it gives 10 points.',
      'Press "+ and…" and choose play a sound, then coin. Press "+ and…" again and choose move Coin to a random place. Play, and grab the coin. It jumps somewhere new each time.',
    ],
  },
  {
    title: 'Add a clock',
    tab: 'rules',
    text: [
      'Add a second rule. Change "When" to time passes and set it to every 30 seconds. Change "then" to end the game.',
      'Now the game stops after 30 seconds. Press Space to play again; the score starts from 0. Try to beat it.',
    ],
  },
  {
    title: 'Make it harder',
    tab: 'sprites',
    text: [
      'Go back to Coin and set How it moves to Walks up and down, or Walks left and right. A moving coin is harder to catch. Try each speed under How fast.',
      'A slower player makes it harder too. Move the Speed slider and play until it feels fair.',
    ],
  },
  {
    title: 'Add music',
    tab: 'rules',
    text: [
      'Above the rule cards, tick "Play the tune from the Music tab". Cartwright comes with a short tune, so you hear it as soon as the game restarts.',
      'To change the tune, open the Music tab. Each column is a step of the tune and each row a note.',
    ],
  },
  {
    title: 'Add a title screen',
    tab: 'title',
    text: [
      'Type a name for your game in the box at the top, next to Cartwright. Then tick "Show a title screen before the game" and press "Write the game\'s name".',
      'Leave the three menu settings ticked and play. The game now opens on your title. Push down to reach Easy, Medium and Hard, push right to change it, and press Space to start. When the 30 seconds are up you come back to the title, with your score still showing.',
    ],
  },
  {
    title: 'Keep it',
    text: [
      'Save project writes your game to a file that you can open here again. Download ROM saves the cartridge itself, a .bin file.',
      'The Stella emulator plays it: the arrow keys and Space are the joystick, and F2 is the Reset switch (Fn+F2 on a Mac laptop). You built it from an empty cartridge.',
    ],
  },
];

export const WALKTHROUGHS: Record<GuideId, { title: string; steps: GuideStep[] }> = {
  starter: { title: 'Change the starter game', steps: GUIDE_STEPS },
  scratch: { title: 'Build a game from scratch', steps: SCRATCH_STEPS },
};

export interface HelpSection {
  id: string;
  label: string;
}

export const HELP_SECTIONS: HelpSection[] = [
  { id: 'start', label: 'Start here' },
  { id: 'ideas', label: 'What shall I make?' },
  { id: 'tabs', label: 'What each part does' },
  { id: 'limits', label: 'What it cannot do yet' },
  { id: 'music', label: 'Making music' },
  { id: 'code', label: 'Writing code' },
  { id: 'machine', label: 'Why the 2600 is like this' },
  { id: 'fit', label: 'When it will not fit' },
  { id: 'words', label: 'Words' },
  { id: 'problems', label: 'Problems' },
  { id: 'reading', label: 'Read more' },
];

// Typed as Records so adding a rule, sound or movement to the app without
// explaining it here is a compile error.
export const TRIGGER_HELP: Record<TriggerType, { name: string; detail: string }> = {
  touch: {
    name: 'The player touches the second sprite',
    detail:
      'Runs once, at the moment the two sprites first overlap. They have to move apart before it can run again, so standing on a coin scores once.',
  },
  shot: {
    name: 'A shot hits the second sprite',
    detail:
      'Runs when a shot from "Fire a shot" hits it, and the shot is used up. Add a step that moves the second sprite (back to its start, or somewhere random), or the next shot hits it in the same place.',
  },
  hit: {
    name: 'A shot from the second sprite hits the player',
    detail:
      'Runs when a shot from "The second sprite fires a shot" hits the player, and the shot is used up. Usually: lose a life and play a sound. Needs gaps between background rows (see the Screen tab).',
  },
  fire: {
    name: 'The fire button is pressed',
    detail: 'Runs once for each press. Holding the button down does not repeat it.',
  },
  timer: {
    name: 'Time passes',
    detail:
      'Runs every so many seconds, from 1 to 60. The game counts 60 frames as one second. Each timer rule uses one more byte of memory.',
  },
  score: {
    name: 'The score reaches a number',
    detail:
      'Runs once a game, the first time the score reaches the number you choose, from 10 to 10,000. Good for a bonus, or for ending the game as a win. Each one uses a byte of memory.',
  },
  wall: {
    name: 'The player bumps into a wall',
    detail:
      'Runs once each time the player walks into a wall, not again until the player moves away from it. Only works with "Walls are solid" ticked on the Screen tab. Uses two bytes of memory.',
  },
  edge: {
    name: 'The player reaches an edge of the screen',
    detail:
      'Runs once when the player gets to the top, bottom, left or right edge. Pair it with "send the player back to the start" and a score for a game about crossing the screen.',
  },
  place: {
    name: 'The player reaches the goal',
    detail:
      'The goal is a small block in the walls\' colour. Choosing this rule puts it on the Screen tab, where "Place the goal" moves it. Runs once each time the player touches it. Pair it with "move the goal to a random place" for a second thing to collect.',
  },
  'no-lives': {
    name: 'There are no lives left',
    detail: 'Runs when a "lose a life" step takes the last life. Most games put "end the game" here.',
  },
};

export const ACTION_HELP: Record<ActionType, { name: string; detail: string }> = {
  score: {
    name: 'Add to the score',
    detail:
      'The score has six digits and sits at the bottom of the screen. It stays hidden until a rule adds to it.',
  },
  'lose-life': {
    name: 'Lose a life',
    detail: 'Removes one of the bars beside the score. It does nothing if the game starts with no lives.',
  },
  'player-home': {
    name: 'Send the player back to the start',
    detail: 'Moves the player to the place you chose on the Screen tab.',
  },
  'enemy-home': {
    name: 'Send the second sprite back to its start',
    detail: 'Moves the second sprite to the place you chose on the Screen tab.',
  },
  'enemy-random': {
    name: 'Move the second sprite to a random place',
    detail:
      'Cartwright picks 16 places that are clear of the walls, and the game chooses one of them. This is how a coin reappears somewhere new.',
  },
  'gain-life': {
    name: 'Gain a life',
    detail: `Adds a bar beside the score, up to ${MAX_LIVES}. Only offered when the game has lives.`,
  },
  'goal-random': {
    name: 'Move the goal to a random place',
    detail: 'Picks one of 16 places clear of the walls, as the second sprite does.',
  },
  'enemy-faster': {
    name: 'Make the second sprite faster',
    detail:
      'One step up the five paces (crawl, slow, medium, fast, dash) for the rest of the game. A new game starts at the pace chosen on the Sprites tab, or the menu\'s Easy or Hard one.',
  },
  'enemy-slower': {
    name: 'Make the second sprite slower',
    detail: 'One step down the same five paces, never slower than a crawl.',
  },
  'next-screen': {
    name: 'Go to the next screen',
    detail:
      'Puts up the walls of the next screen drawn on the Screen tab, and after the last one goes back to the first. On a "reaches an edge" rule the player also comes in from the opposite side, like walking through a door. Everything else stays where it is, so leave a gap in the walls where the player arrives.',
  },
  shoot: {
    name: 'Fire a shot',
    detail:
      'Sends a small shot the way the player last moved, faster than any sprite. One shot at a time: firing again does nothing until it hits something, a solid wall or the edge of the screen. With joined-up background rows the console draws it in the second sprite\'s colour; with gaps between rows, in the player\'s.',
  },
  'enemy-shoot': {
    name: 'The second sprite fires a shot at the player',
    detail:
      'Sends a shot from the second sprite towards the player, straight across or straight up or down, whichever is the longer way. One shot at a time. Put it on a timer rule so it fires every few seconds. The console has only two shots: this one needs "Gaps between rows" ticked on the Screen tab, because joined-up rows use the other one. The player\'s shot is then drawn in the player\'s colour, and this one in the second sprite\'s.',
  },
  flash: {
    name: 'Flash the screen',
    detail: 'Turns the background white for a tenth of a second, so the player notices something happened. Uses a byte of memory.',
  },
  sound: {
    name: 'Play a sound',
    detail: 'The sound fades out by itself. A new sound cuts off the one before it, because Cartwright uses one of the two sound channels.',
  },
  'game-over': {
    name: 'End the game',
    detail:
      'Freezes everything. After a short pause, the fire button starts a new game with the score back at zero.',
  },
};

export const SOUND_HELP: Record<SoundName, string> = {
  beep: 'a short note',
  coin: 'a longer, higher note',
  zap: 'a short buzz',
  boom: 'a burst of noise',
};

export const BEHAVIOR_HELP: Record<Behavior, string> = {
  still: 'Stays where you put it. Good for a coin, a key or a door.',
  chase:
    'Heads for the player, one step sideways and then one step up or down. It does not know how to go round a wall.',
  'patrol-h': 'Walks left until it meets a wall or the edge of the screen, then turns round.',
  'patrol-v': 'Walks up until it meets a wall or the edge of the screen, then turns round.',
};

export const PACE_HELP: Record<Pace, string> = {
  slow: 'one pixel every second frame',
  medium: 'one pixel every frame',
  fast: 'two pixels every frame',
};

/**
 * What each feature costs out of the game's spare memory, in bytes. These are
 * the variables generate() in codegen.ts sets aside; a test compares the two.
 */
export const MEMORY_BYTES = {
  solidWalls: 10,
  movingSprite: 1,
  patrolExtra: 1,
  touchRules: 1,
  fireRules: 1,
  timerRules: 1,
  eachTimerRule: 1,
  eachScoreRule: 1,
  wallRules: 2,
  eachEdgeRule: 1,
  flash: 1,
  placeRules: 1,
  manyScreens: 2,
  shoot: 2,
  enemyShoot: 1,
  changesPace: 1,
  lives: 1,
  sound: 1,
  gameOver: 2,
  tune: 2,
  eachTuneChannel: 1,
  title: 1,
  menuLines: 1,
  eachSetting: 1,
  /** The menu's two bytes, borrowed from the game when it has bytes to lend. */
  borrowed: 2,
};

export interface Word {
  term: string;
  meaning: string;
}

/** Kept in alphabetical order; a test checks it. */
export const WORDS: Word[] = [
  {
    term: '6507',
    meaning:
      'The console\'s processor. It is a cheaper version of the 6502, the chip in the Apple II.',
  },
  {
    term: 'Assembly language',
    meaning:
      'The lowest-level way to write a program, one processor instruction per line. The original 2600 games were written in it. Cartwright never asks you to.',
  },
  {
    term: 'Atari 2600',
    meaning:
      'The games console Atari released in 1977. It was first sold as the Video Computer System, so you will also see it called the VCS.',
  },
  {
    term: 'Ball',
    meaning:
      'A small square the console can draw in the walls\' colour as well as the sprites. Cartwright uses it for the goal.',
  },
  {
    term: 'Bank',
    meaning:
      'One 4,096-byte piece of a cartridge that is bigger than 4K. The console can see one bank at a time.',
  },
  {
    term: 'Bankswitching',
    meaning:
      'A trick that lets a cartridge hold more than 4,096 bytes by swapping banks in and out. Cartwright makes a plain 4K cartridge when the game fits. When it does not, it makes an 8K, 16K or 32K one and puts the title screen, the tune, the extra screens and the rules in banks of their own.',
  },
  {
    term: 'batari Basic',
    meaning:
      'A simple programming language for the 2600, started by Fred Quimby in 2005. Cartwright writes your game in it, and you can read the result under "See the code Cartwright wrote".',
  },
  {
    term: 'Byte',
    meaning:
      'One small number, from 0 to 255. The console has 128 of them to remember things with while a game runs.',
  },
  {
    term: 'Cartridge',
    meaning:
      'The plastic block that held a game. Inside is a chip with the program on it. A standard one holds 4,096 bytes, which people call 4K.',
  },
  {
    term: 'Collision',
    meaning:
      'Two things overlapping on the screen. The console notices this by itself, and the "touches" rule uses it.',
  },
  {
    term: 'Emulator',
    meaning:
      'A program that behaves like the console, so a game can run on a modern computer. The game screen in Cartwright is one. Stella is the best known.',
  },
  {
    term: 'Fire button',
    meaning: 'The one button on the Atari joystick. In Cartwright it is the Space key.',
  },
  {
    term: 'Flash cartridge',
    meaning:
      'A cartridge you can load game files onto, usually from a memory card, to play them on a real console.',
  },
  {
    term: 'Flicker',
    meaning:
      'Showing a sprite on some frames and not others, so that more things appear to be on screen than the console can draw at once. Cartwright games do not flicker.',
  },
  {
    term: 'Frame',
    meaning:
      'One complete picture on the TV. The console draws 60 of them a second, and your rules run once for each.',
  },
  {
    term: 'Homebrew',
    meaning:
      'A game made by a hobbyist for an old console, long after the companies stopped. The 2600 has had a homebrew scene since 1995.',
  },
  {
    term: 'Kernel',
    meaning:
      'The part of a 2600 program that draws the picture, line by line, in step with the TV. It is the hardest part to write. Cartwright uses the one that comes with batari Basic.',
  },
  {
    term: 'Missile',
    meaning:
      'A thin line the console can draw, one for each sprite, used for shots. Cartwright uses them for player and second-sprite shooting.',
  },
  {
    term: 'NTSC and PAL',
    meaning:
      'The two main TV systems of the time. NTSC, used in North America and Japan, has 262 lines and 60 pictures a second. PAL, used in most of Europe and in Australia, has 312 lines and 50. Cartwright makes NTSC games.',
  },
  {
    term: 'Player',
    meaning:
      'Confusingly, the console\'s own word for a sprite. It has two, called player 0 and player 1. In Cartwright, player 0 is the one you steer and player 1 is the second sprite.',
  },
  {
    term: 'Playfield',
    meaning:
      'The console\'s word for the background picture made of large blocks. The Screen tab is where you paint it.',
  },
  {
    term: 'RAM',
    meaning:
      'The memory a game uses while it runs, for things such as positions, the score and lives. The 2600 has 128 bytes of it.',
  },
  {
    term: 'Reset switch',
    meaning:
      'A switch on the console that starts a new game. Cartwright games obey it. In the browser, press Restart at the top of the page.',
  },
  {
    term: 'RIOT',
    meaning:
      'The chip that holds the console\'s memory, reads the joysticks and switches, and keeps a timer.',
  },
  {
    term: 'ROM',
    meaning:
      'Memory that cannot be changed, which is what a cartridge chip is. People also say "a ROM" for the file that holds a copy of a cartridge. Download ROM gives you that file.',
  },
  {
    term: 'Scanline',
    meaning:
      'One line of the TV picture, drawn from left to right. A frame has 262 of them, and about 192 are the visible picture.',
  },
  {
    term: 'Sprite',
    meaning:
      'A small picture that moves over the background. On the 2600 a sprite is 8 pixels wide.',
  },
  {
    term: 'Stella',
    meaning:
      'The standard Atari 2600 emulator, free for Windows, Mac and Linux. It was also the code name of the console while Atari was designing it.',
  },
  {
    term: 'Superchip',
    meaning:
      'A chip in some bigger cartridges that adds 128 bytes of memory to the console\'s own 128. In batari Basic, "set romsize 8kSC" asks for one.',
  },
  {
    term: 'TIA',
    meaning:
      'The Television Interface Adaptor, the chip that makes the picture and the sound. A program tells it what to draw on each line as the line is being drawn.',
  },
];

export interface Reading {
  title: string;
  by: string;
  url: string;
  why: string;
}

/** Each link was opened and its author checked on 28 November 2026, the Kevin Horton one on 29 November, and the other-tools links on 6 December. */
export const READING: { heading: string; items: Reading[] }[] = [
  {
    heading: 'Play your game somewhere else',
    items: [
      {
        title: 'Stella',
        by: 'Bradford W. Mott, Stephen Anthony and the Stella team',
        url: 'https://stella-emu.github.io/',
        why: 'The emulator to trust. Open your downloaded .bin file in it. If Stella and Cartwright disagree about your game, Stella is right.',
      },
      {
        title: 'UnoCart 2600',
        by: 'Robin Edwards',
        url: 'https://github.com/robinhedwards/UnoCart-2600',
        why: 'An open design for a cartridge that plays game files from a memory card on a real console. The Harmony cartridge and the PlusCart do the same job.',
      },
    ],
  },
  {
    heading: 'Learn batari Basic',
    items: [
      {
        title: 'batari Basic Commands',
        by: 'Fred "batari" Quimby, adapted by Duane Alan Hahn',
        url: 'https://www.randomterrain.com/atari-2600-memories-batari-basic-commands.html',
        why: 'The manual for the language Cartwright writes. Read it beside the code Cartwright shows you.',
      },
      {
        title: 'Interactive TIA Color Charts and Tools',
        by: 'Duane Alan Hahn',
        url: 'https://www.randomterrain.com/atari-2600-memories-tia-color-charts.html',
        why: 'Every colour the console can show, with its number.',
      },
      {
        title: '8bitworkshop',
        by: 'Steven Hugg',
        url: 'https://8bitworkshop.com/',
        why: 'When you want to write the code yourself, go here. It is a code editor, emulator and debugger in the browser, for batari Basic and assembly. Paste in the code Cartwright wrote and carry on from there.',
      },
    ],
  },
  {
    heading: 'Learn how the console works',
    items: [
      {
        title: '2600 101',
        by: 'Kirk Israel',
        url: 'https://alienbill.com/2600/101/',
        why: 'A short first tutorial in assembly language. It expects you to have programmed something before.',
      },
      {
        title: 'Atari 2600 Programming for Newbies',
        by: 'Andrew Davie, adapted by Duane Alan Hahn',
        url: 'https://www.randomterrain.com/atari-2600-memories-tutorial-andrew-davie-01.html',
        why: 'The long course that many homebrew programmers started with. It explains the TV, the timing and the chips from nothing.',
      },
      {
        title: "Let's Make a Game!",
        by: 'Darrell Spice, Jr., adapted by Duane Alan Hahn',
        url: 'https://www.randomterrain.com/atari-2600-lets-make-a-game-spiceware-00.html',
        why: 'Builds a complete assembly game called Collect, one step at a time.',
      },
      {
        title: "Stella Programmer's Guide",
        by: 'Steve Wright, Atari, 1979. Web version by Charles Sinnett and B. Watson',
        url: 'https://alienbill.com/2600/101/docs/stella.html',
        why: "Atari's own manual for the machine. Dry, short, and still the reference.",
      },
      {
        title: 'Atari 2600 Music and Sound Programming Guide',
        by: 'Paul Slocum',
        url: 'https://www.qotile.net/files/2600_music_guide.txt',
        why: 'Why 2600 music sounds slightly out of tune, and which notes the console can play.',
      },
      {
        title: 'Cart Information: cart sizes and bankswitching methods',
        by: 'Kevin Horton, 1997. Copy kept by AtariAge',
        url: 'https://www.atariage.com/2600/programming/bankswitch_sizes.txt',
        why: 'How every kind of bigger cartridge swaps its banks. Read it before writing bank switching in assembly.',
      },
    ],
  },
  {
    heading: 'History and people',
    items: [
      {
        title: 'Racing the Beam',
        by: 'Nick Montfort and Ian Bogost, MIT Press',
        url: 'https://mitpress.mit.edu/9780262539760/racing-the-beam/',
        why: 'A book about how the odd hardware shaped six famous games. No programming needed to enjoy it.',
      },
      {
        title: 'AtariAge forums',
        by: 'Founded by Albert Yarusso',
        url: 'https://forums.atariage.com/forum/65-batari-basic/',
        why: 'Where the homebrew community talks. This link goes to the batari Basic forum.',
      },
    ],
  },
  {
    heading: 'Other tools',
    items: [
      {
        title: 'Atari Dev Studio',
        by: 'chunkypixel',
        url: 'https://github.com/chunkypixel/atari-dev-studio',
        why: 'An extension for Visual Studio Code that brings batari Basic, the DASM assembler and Stella together on your own computer. The usual next step when a game outgrows the browser.',
      },
      {
        title: 'VCS Game Maker',
        by: 'Haroldo O. Pinheiro',
        url: 'https://haroldo-ok.itch.io/vcs-game-maker',
        why: 'Another way to make a 2600 game in the browser without code, built from blocks. Cartwright follows the trail it blazed.',
      },
      {
        title: 'PlayerPal and Atari Background Builder',
        by: 'Kirk Israel',
        url: 'https://alienbill.com/2600/playerpalnext.html',
        why: 'The sprite editor many homebrewers started with. Its sister tool, Atari Background Builder, draws large backgrounds.',
      },
      {
        title: 'MiniDig',
        by: 'Collected from the Stella mailing list',
        url: 'https://www.qotile.net/minidig/',
        why: 'The best of twenty years of the Stella mailing list: guides, tutorials and the technical notes the homebrew craft was built on.',
      },
    ],
  },
  {
    heading: 'Designing with AI',
    items: [
      {
        title: 'Design the Game, Direct the AI',
        by: 'Michael Borck, who made Cartwright',
        url: 'https://michael-borck.github.io/design-the-game-direct-ai/',
        why: 'A free online book on designing 2600 games and directing AI models to build them. A chapter covers Cartwright and how to choose how much the AI does.',
      },
    ],
  },
];

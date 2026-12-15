<script lang="ts">
  // The manual, inside the app. The words live in ../lib/help.ts; numbers that
  // the app also uses are read from the code so the two cannot disagree.
  import { KINDS } from '../lib/cartridge';
  import { SUPERCHIP_VARIABLES, VARIABLES_TOTAL } from '../lib/codegen';
  import { EXAMPLES } from '../lib/examples';
  import { BANK_EXAMPLE, timeAdvice } from '../lib/fit';
  import { IN_TUNE_CENTS, VOICES } from '../lib/music';
  import {
    ACTION_HELP,
    BEHAVIOR_HELP,
    GUIDE_STEPS,
    HELP_SECTIONS,
    MEMORY_BYTES,
    PACE_HELP,
    READING,
    SCRATCH_STEPS,
    SOUND_HELP,
    TRIGGER_HELP,
    WORDS,
    type GuideId,
  } from '../lib/help';
  import {
    ACTION_TYPES,
    MAX_LIVES,
    geometry,
    PLAYFIELD_HEIGHT,
    PLAYFIELD_WIDTH,
    MAX_SCREENS,
    SCORE_STEPS,
    SOUND_NAMES,
    SPRITE_MAX_HEIGHT,
    SPRITE_WIDTH,
    titlePictureHeight,
    TRIGGER_TYPES,
    type Behavior,
    type Pace,
  } from '../lib/project';

  interface Props {
    /** Which part of the help is showing. */
    section: string;
    /** Starts a walkthrough. */
    onguide: (id: GuideId) => void;
  }
  let { section = $bindable(), onguide }: Props = $props();

  const BEHAVIORS: { id: Behavior; label: string }[] = [
    { id: 'still', label: 'Stays still' },
    { id: 'chase', label: 'Chases the player' },
    { id: 'patrol-h', label: 'Walks left and right' },
    { id: 'patrol-v', label: 'Walks up and down' },
  ];
  const PACES: Pace[] = ['slow', 'medium', 'fast'];

  const M = MEMORY_BYTES;
  const MEMORY_COSTS: { what: string; bytes: string }[] = [
    { what: 'Walls are solid', bytes: `${M.solidWalls}` },
    { what: 'A second sprite that moves', bytes: `${M.movingSprite}, or ${M.movingSprite + M.patrolExtra} if it walks back and forth` },
    { what: 'Any "touches" rules', bytes: `${M.touchRules}` },
    { what: 'Any "fire button" rules', bytes: `${M.fireRules}` },
    { what: 'Timer rules', bytes: `${M.timerRules}, plus ${M.eachTimerRule} for each timer rule` },
    { what: 'Each "score reaches" rule', bytes: `${M.eachScoreRule}` },
    { what: 'Any "bumps into a wall" rules', bytes: `${M.wallRules}` },
    { what: 'Each edge watched by an "edge" rule', bytes: `${M.eachEdgeRule}` },
    { what: 'Any "reaches the goal" rules', bytes: `${M.placeRules}` },
    { what: '"Flash the screen"', bytes: `${M.flash}` },
    { what: 'Multiple screens', bytes: `${M.manyScreens}` },
    { what: 'Player shooting', bytes: `${M.shoot}` },
    { what: 'Second sprite shooting back', bytes: `${M.enemyShoot}` },
    { what: 'Changing the second sprite\'s speed', bytes: `${M.changesPace}` },
    { what: 'Lives', bytes: `${M.lives}` },
    { what: 'Any sound', bytes: `${M.sound}` },
    { what: '"End the game"', bytes: `${M.gameOver}` },
    { what: 'The tune playing in the game', bytes: `${M.tune}, plus ${M.eachTuneChannel} for each channel with notes in it` },
    { what: 'A title screen', bytes: `${M.title}, plus ${M.menuLines} if the menu has settings, and ${M.eachSetting} for each setting. Up to ${M.borrowed} of those are borrowed from bytes the game uses only during play, so they often cost nothing.` },
  ];

  let filter = $state('');
  const shownWords = $derived.by(() => {
    const wanted = filter.trim().toLowerCase();
    if (!wanted) return WORDS;
    return WORDS.filter((w) => w.term.toLowerCase().includes(wanted) || w.meaning.toLowerCase().includes(wanted));
  });

  const current = $derived(HELP_SECTIONS.some((s) => s.id === section) ? section : 'start');
</script>

<nav class="sections" aria-label="Help sections">
  {#each HELP_SECTIONS as s}
    <button type="button" class="small" class:on={current === s.id} aria-current={current === s.id ? 'page' : undefined} onclick={() => (section = s.id)}>
      {s.label}
    </button>
  {/each}
</nav>

<div class="manual">
  {#if current === 'start'}
    <p>
      Cartwright makes Atari 2600 games, and there are two ways to work. You can draw two sprites, paint a
      screen, and write rules as sentences that start with "When", and Cartwright writes the program. Or
      you can write the program yourself on the Code tab. Both build a real cartridge.
    </p>
    <div class="callout">
      <div>
        <strong>New here? Change the starter game.</strong>
        <p>{GUIDE_STEPS.length} short steps that turn the starter game into your own. The walkthrough stays on screen while you work.</p>
      </div>
      <button type="button" class="primary" onclick={() => onguide('starter')}>Start the walkthrough</button>
    </div>
    <div class="callout">
      <div>
        <strong>Ready for more? Build a game from scratch.</strong>
        <p>{SCRATCH_STEPS.length} steps from an empty project to a coin game against the clock, with music and a title screen. It replaces the game you have, so save it first.</p>
      </div>
      <button type="button" class="primary" onclick={() => onguide('scratch')}>Build from scratch</button>
    </div>

    <h3>The short version</h3>
    <ol>
      <li>Press <strong>Play</strong> at the top of the page.</li>
      <li>Click the game screen so that it listens to the keyboard.</li>
      <li>Change something on the Sprites, Screen or Rules tab. The game restarts with your change.</li>
      <li>Press <strong>Download ROM</strong> to keep the game as a cartridge file.</li>
    </ol>

    <h3>Controls</h3>
    <table>
      <tbody>
        <tr><th scope="row">Arrow keys</th><td>The joystick</td></tr>
        <tr><th scope="row">Space</th><td>The fire button</td></tr>
        <tr><th scope="row">On-screen pad (touchscreens)</th><td>A directional pad and Fire button appear under the screen on phones and tablets</td></tr>
        <tr><th scope="row">Undo and Redo, at the top</th><td>Step back or forward through recent project changes (also Ctrl+Z / Cmd+Z and Ctrl+Shift+Z / Cmd+Shift+Z outside text boxes)</td></tr>
        <tr><th scope="row">Restart, at the top</th><td>Builds the game again and starts it from the beginning</td></tr>
        <tr><th scope="row">Reset and Select, under the screen</th><td>The console's two springy switches. Hold the button down to hold the switch down. Most games start again on Reset, and many use Select to choose a game or a setting.</td></tr>
        <tr><th scope="row">Left and right difficulty, under the screen</th><td>The console's two difficulty switches. A is the harder setting and B the easier one. Each game decides what they change, and many ignore them.</td></tr>
      </tbody>
    </table>
    <p class="muted">The keys reach the game only after you click its screen. An orange outline shows that it is listening.</p>

    <h3>Where your game is kept</h3>
    <p>
      Cartwright saves your project in this browser every time you change it. It is not sent anywhere, and it
      is not in any other browser or on any other computer. Clearing this site's data deletes it.
    </p>
    <p>
      <strong>Save project</strong> writes the Sprites, Screen and Rules game to a file on your computer.
      <strong>Open project</strong> reads one back. Use them to keep a copy, to move a game to another
      computer, or to send it to someone. Programs on the Code tab have their own Save and Open buttons.
    </p>
    <p>
      <strong>Start over</strong> replaces your project with the starter game. It asks first, and you can
      press <strong>Undo</strong> to bring your game back.
    </p>

    <h3>The browser and the desktop app</h3>
    <p>
      Cartwright runs in a browser with nothing installed, and there is a desktop app for macOS, Windows and
      Linux. They are the same app. The desktop one works with no internet connection and saves files with
      your system's Save window. Each keeps its own games, so use Save project to move one across.
    </p>
    <p>
      The desktop app looks for a newer version when it starts and tells you in a bar at the top. It
      installs only when you press the button, and your games and programs are kept. The browser version
      is always the newest.
    </p>

    <h3>Why the name?</h3>
    <p>
      A <em>-wright</em> is a maker or builder — a shipwright builds ships, a playwright makes plays, and a
      cartwright historically built carts. Here, <strong>cart</strong> means an Atari 2600
      <strong>cartridge</strong>: Cartwright is a workshop for making cartridges. The name also doubles as
      getting the <strong>cart</strong> — and the <strong>CRT</strong> — <strong>right</strong>, keeping
      every television frame steady at 262 scanlines, and shares a happy coincidence with Steve Wright, who
      wrote Atari's 1979 <em>Stella Programmer's Guide</em>.
    </p>
  {:else if current === 'ideas'}
    <p>
      The hardest part of a first game is choosing it. This page is about finding an idea that suits
      Cartwright, and making it your own.
    </p>

    <h3>Start from what Cartwright does well</h3>
    <p>
      The Sprites, Screen and Rules tabs give you a player, one other sprite, walls, a goal, shots, a
      score, lives and a clock, on up to {MAX_SCREENS} screens. Small games made from those parts work
      best:
    </p>
    <ul>
      <li><strong>Dodge.</strong> Something chases you and the score climbs while you stay free. The starter game is one.</li>
      <li><strong>Collect.</strong> Reach the goal, it jumps somewhere new, and you score. Add a chaser and it becomes a race.</li>
      <li><strong>Maze.</strong> Walls that stop you, a goal at the far side, and something patrolling the way.</li>
      <li><strong>Duel.</strong> You shoot at the other sprite and it shoots back.</li>
      <li><strong>A journey.</strong> Reach an edge or the goal to go on to the next screen, each one harder to cross.</li>
      <li><strong>Beat the clock.</strong> Rules that fire every few seconds make the game speed up or run out.</li>
    </ul>
    <p>
      Some kinds of game fight the tabs: a world that scrolls, crowds of enemies, jumping between
      platforms, two players, and games told in words.
      <button type="button" class="more" onclick={() => (section = 'limits')}>What it cannot do yet</button>
      has the full list, and says how the Code tab gets past it.
    </p>

    <h3>Three places to find an idea</h3>
    <ul>
      <li>
        <strong>A kind of game you like.</strong> Think about what you enjoy doing in it: the chase, the
        near miss, the tidy-up. Build that feeling. Leave the game it came from behind.
      </li>
      <li>
        <strong>A gap.</strong> A great many 2600 games are about shooting or racing. Everyday subjects
        such as gardening, delivering the post or herding sheep are much rarer. A subject few people
        have tried is interesting before a single sprite is drawn.
      </li>
      <li>
        <strong>Something that is not a game.</strong> A job, a sport, a board game, a walk you know
        well, a story you were told. Ask what the person in it is trying to do and what gets in the way.
        Those two answers are your goal and your other sprite.
      </li>
    </ul>
    <p>
      Then say the game in one sentence: who you are, what you want, and what stops you. If the sentence
      works, the rule cards usually follow from it.
    </p>

    <h3>Make it yours</h3>
    <p>
      Most games begin as "like that one, but…". The "but" is where your game is. Change the setting, the
      goal and at least one rule, and give everything your own names and your own pictures. By then it is
      a different game, and a better one for having your ideas in it.
    </p>

    <h3>Other people's games</h3>
    <p>
      A kind of game belongs to nobody. Anyone may make a maze game or a game about dodging. A particular
      game belongs to the people who made it:
    </p>
    <ul>
      <li>Do not use its name, or a name made to be mistaken for it.</li>
      <li>Do not copy its characters, pictures, music or the layout of its screens.</li>
      <li>Do not remake it under a new title. A copy with the name changed is still a copy.</li>
    </ul>
    <p>
      Saying what inspired you is different, and welcome. A line such as "inspired by the maze games of
      the early 1980s" in your credits on the Share tab is honest and polite. This is plain guidance and
      not legal advice. If you plan to sell a game, check for yourself.
    </p>
    <p class="muted">
      For more on choosing and shaping a game, the free book <em>Design the Game, Direct the AI</em> has a
      card for each kind of game, with a checklist and the usual traps:
      <a href="https://michael-borck.github.io/design-the-game-direct-ai/appendices/a-genre-cards.html" target="_blank" rel="noreferrer">Genre cards</a>.
    </p>
  {:else if current === 'tabs'}
    <h3>Sprites</h3>
    <p>
      A sprite is a small picture that moves. You get two. Each is {SPRITE_WIDTH} pixels wide, up to
      {SPRITE_MAX_HEIGHT} tall, and one colour. Click a square to switch it on or off, or drag to paint.
      Cartwright ignores empty rows at the bottom, so a short sprite really is short in the game.
    </p>
    <p>
      The <strong>player</strong> is the one the joystick steers. Speed is how many pixels it moves in each
      frame, from 1 to 4. The screen is 160 pixels wide and there are 60 frames a second, so speed 4 crosses
      the screen in under a second.
    </p>
    <p>
      The <strong>second sprite</strong> is whatever your rules make it: an enemy, a coin, a door. Untick
      "In the game" to leave it out. Its name appears in the rule cards.
    </p>
    <table>
      <thead><tr><th scope="col">How it moves</th><th scope="col">What it does</th></tr></thead>
      <tbody>
        {#each BEHAVIORS as b}
          <tr><th scope="row">{b.label}</th><td>{BEHAVIOR_HELP[b.id]}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="muted">
      How fast: {#each PACES as pace, i}{i > 0 ? ', ' : ''}{pace} is {PACE_HELP[pace]}{/each}.
    </p>

    <h3>Screen</h3>
    <p>
      The background is a grid of blocks, {PLAYFIELD_WIDTH} across and {PLAYFIELD_HEIGHT} down. Each block
      is half as wide as a sprite and as tall as 8 sprite rows, which is why the grid looks stretched. All
      the blocks share one colour.
    </p>
    <p>
      <strong>Background detail</strong> chooses how tall the blocks are. Standard gives {PLAYFIELD_HEIGHT} rows.
      Fine gives {geometry('fine').rows} thinner rows, each about a third as tall, for narrow passages and
      smaller letters. Fine makes the game an 8K cartridge with a Superchip, a memory chip on the cartridge
      that holds the background and leaves {SUPERCHIP_VARIABLES} more bytes for the game. Switching keeps
      your walls and sprites where they were, as near as the new rows allow.
    </p>
    <ul>
      <li><strong>Paint walls</strong> lets you click or drag to add and remove blocks.</li>
      <li><strong>Place player</strong> and <strong>Place</strong> the second sprite set where each one starts. Click a block and the sprite's top-left corner goes there.</li>
      <li><strong>Add border</strong> draws a wall round the edge. <strong>Clear</strong> removes every block.</li>
      <li><strong>Walls are solid</strong> stops both sprites at the blocks. Untick it and the blocks are only decoration.</li>
    </ul>
    <p class="muted">
      Cartwright does not stop you placing a sprite on top of a wall. A sprite that starts inside a solid wall
      may not be able to move.
    </p>

    <h3>Title</h3>
    <p>
      A title screen comes before the game: a picture you draw, and under it a menu that Cartwright draws in
      block letters, one line at a time. Up and down choose a line, left and right change it, and fire starts
      the game. On a real console, Select also moves through the menu and Reset starts the game. When the
      game ends it comes back to the title, and the last score stays on show.
    </p>
    <ul>
      <li><strong>Write the game's name</strong> fills the picture with the name in the same block letters. Draw over it, or draw your own.</li>
      <li><strong>Easy, Medium and Hard</strong> change how fast the second sprite moves. Medium is the pace you chose on the Sprites tab, Easy one slower and Hard one faster.</li>
      <li><strong>Sound on and off</strong> switches off the sounds that rules play. <strong>Music on and off</strong> switches off the tune.</li>
    </ul>
    <p class="muted">
      A setting that would change nothing is left out of the menu, for example Easy, Medium and Hard when the
      second sprite stands still. The block letters are big because the standard background has only
      {PLAYFIELD_HEIGHT} rows, and 5 of them go to the words. With the fine background the letters are a
      third as tall and the picture gets {titlePictureHeight('fine')} rows.
    </p>

    <h3>Rules</h3>
    <p>
      A rule is a card with one "When" and one or more steps. The steps run in order, top to bottom. Without
      rules the sprites move and nothing else happens.
    </p>
    <table>
      <thead><tr><th scope="col">When</th><th scope="col">How it behaves</th></tr></thead>
      <tbody>
        {#each TRIGGER_TYPES as type}
          <tr><th scope="row">{TRIGGER_HELP[type].name}</th><td>{TRIGGER_HELP[type].detail}</td></tr>
        {/each}
      </tbody>
    </table>
    <table>
      <thead><tr><th scope="col">Then</th><th scope="col">How it behaves</th></tr></thead>
      <tbody>
        {#each ACTION_TYPES as type}
          <tr><th scope="row">{ACTION_HELP[type].name}</th><td>{ACTION_HELP[type].detail}</td></tr>
        {/each}
      </tbody>
    </table>
    <p>
      Points come in steps of {SCORE_STEPS.join(', ')}. There are {SOUND_NAMES.length} sounds.
      {#each SOUND_NAMES as sound}{`${sound[0].toUpperCase() + sound.slice(1)} is ${SOUND_HELP[sound]}. `}{/each}
    </p>
    <p>
      <strong>Lives at the start</strong> can be anything up to {MAX_LIVES}. They show as small bars beside
      the score. Choose "No lives" for a game that does not use them. A game with lives needs two rules to be
      complete: one that takes a life away, and one for when there are none left.
    </p>

    <h3>AI helper</h3>
    <p>
      Describe a game and an AI model fills in the sprites, screen and rules. You supply the model, either
      with your own key or by running one on your computer. The model never writes code. Cartwright checks
      what comes back, repairs what it can, and lists what it changed. Treat the result as a first draft.
    </p>
    <p>
      One setting decides how much it may do. <strong>Off</strong>: no AI anywhere. <strong>Tutor</strong>:
      it answers questions with the steps to take and gives hints, but never changes your game or writes code
      for you. <strong>Suggest</strong>: it also proposes a game or a change, shows what would change, and
      waits for you to say yes. <strong>Build</strong>: it makes the change straight away, with an undo. A
      teacher might choose Tutor; someone who wants a quick start, Build.
    </p>

    <h3>Learn</h3>
    <p>
      Open a cartridge file, or your own game, to see how it works. Cartwright plays it for a few seconds,
      shows the sprites and background it drew, and turns the program back into labelled assembly language.
      You can copy a sprite or a background into your own game. Rules do not come across, only pictures.
    </p>
    <p>
      Cartwright guesses the kind of cartridge from the file's size and from instructions it recognises,
      as emulators do. If the game does not run, or the listing looks wrong, choose the kind under
      <strong>Kind of cartridge</strong>. Cartridges that swap small slices (3F, 3E and E0) are listed
      slice by slice, with the last slice, which is always in view, at the end.
    </p>

    <h3>Share</h3>
    <p>
      Saves your game as one web page file, with the game and a small emulator inside it. It plays in any
      web browser with nothing to install, even opened straight from an email or a USB stick.
    </p>
    <ul>
      <li><strong>Play page</strong> is just the game screen, the console switches and the keys.</li>
      <li><strong>Landing page</strong> adds a picture at the top (a moment from your game, three seconds of play as a moving GIF, a slideshow of moments, or a picture of your own, with an optional slow pan and zoom), a download of the cartridge, your tagline and description, how to play (written from your design) and credits. The AI helper can draft the tagline and description.</li>
    </ul>
    <p>
      <strong>Where things came from</strong> lists parts that arrived from elsewhere: a sprite or screen copied
      on the Learn tab (with the cartridge's file name), or a design or words from the AI helper. Cartwright adds
      each line as it happens; you can change the words, remove a line, or add your own. They become the landing
      page's credits. If parts were copied from another cartridge, the tab reminds you that sharing a published
      game's pictures may need permission, but it never stops you.
    </p>
    <p>
      <strong>Licence</strong> says what others may do with your game, with one choice for the program and one
      for the pictures, music and words. Until you choose, the notice says all rights reserved. Cartwright's own
      GPL licence does not reach your game, and batari Basic lets games made with it use any licence.
    </p>
    <p class="muted">
      To put a page on the web, upload the one file: on GitHub Pages name it index.html; on itch.io, zip it
      as index.html and choose "This file will be played in the browser".
    </p>
    <p>
      <strong>On paper</strong> saves pages to print. Each is a web page: open it in a browser and choose
      Print. The grids come out the same size on A4 and US Letter.
    </p>
    <ul>
      <li><strong>Design sheet</strong> shows this game: its sprites, colours and screens, how to play, and every rule card in words.</li>
      <li><strong>Sprite paper</strong> has eight blank sprite grids to draw on in pencil.</li>
      <li><strong>Screen paper</strong> has two blank screens, with the rows of the background this game uses.</li>
      <li><strong>Rule cards</strong> has eight blank "When … then …" cards to cut out, and a page listing what a card can say.</li>
    </ul>

    <h3>Beside the game screen</h3>
    <ul>
      <li><strong>Update the game as I edit</strong> rebuilds the game about half a second after each change, once you have pressed Play. Untick it if the restarts get in your way.</li>
      <li><strong>Cartridge space</strong> shows how much of the cartridge's 4,096 bytes the game fills. Part of it is the routine that draws the picture, so the bar never starts at zero. A game that outgrows 4,096 bytes gets a bigger cartridge, and Cartwright says so. <button type="button" class="more" onclick={() => (section = 'fit')}>When it will not fit</button> explains.</li>
      <li><strong>Memory for the game</strong> shows how many of the {VARIABLES_TOTAL} spare bytes of memory your game needs. The table below says what costs what.</li>
      <li><strong>See the code Cartwright wrote</strong> shows the batari Basic program. The comments in it use the words from your rule cards. Editing it there does nothing, because Cartwright writes it again each time.</li>
      <li>Notes under the screen are warnings, such as a rule that can never run. The game still builds.</li>
    </ul>
    <table>
      <thead><tr><th scope="col">Feature</th><th scope="col">Bytes of memory</th></tr></thead>
      <tbody>
        {#each MEMORY_COSTS as cost}
          <tr><th scope="row">{cost.what}</th><td>{cost.bytes}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else if current === 'limits'}
    <p>
      The Sprites, Screen and Rules tabs make one kind of game well. Here is what they cannot make yet, and
      where to go when your game needs more.
    </p>
    <h3>Three steps, each with more power</h3>
    <ol>
      <li><strong>The tabs and rule cards.</strong> Quick, and hard to get wrong: Cartwright writes the program, keeps it on time and fits it on the cartridge. The price is the limits below.</li>
      <li><strong>batari Basic, on the Code tab.</strong> Every game made on the tabs is a batari Basic program, and you can carry on from it: more sprites' worth of tricks, numbers of your own, rules inside rules, animation. batari Basic still draws the picture for you, so some things stay out of reach.</li>
      <li><strong>Assembly language, also on the Code tab.</strong> What the original games were written in. Nothing is decided for you, so anything the console can do, you can do, including the drawing code itself. It is the slowest way to make a game and the easiest to get wrong.</li>
    </ol>
    <p class="muted">
      Moving up a step is one way: changes made in the code do not go back to the tabs. On the Code tab,
      <strong>Copy the code of your game here</strong> starts from a copy, and the tabs keep the original.
    </p>
    <h3>Pictures</h3>
    <ul>
      <li>Two sprites: the player and one other. No crowds of enemies.</li>
      <li>Each sprite is one colour and one picture. It does not animate.</li>
      <li>The background is {PLAYFIELD_WIDTH} by {PLAYFIELD_HEIGHT} blocks, or {PLAYFIELD_WIDTH} by {geometry('fine').rows} with the fine background, in one colour, and it never changes during the game.</li>
      <li>Up to {MAX_SCREENS} screens, each with its own walls, in a set order: "go to the next screen" always goes forward, and after the last comes back to the first. No going back a screen, no map, and no scrolling.</li>
      <li>The sprites, the goal and the places things appear at random belong to the first screen.</li>
    </ul>
    <h3>Rules</h3>
    <ul>
      <li>Ten kinds of "When": touching the second sprite, a shot hitting it, its shot hitting the player, the fire button, time passing, the score reaching a number, bumping into a wall, reaching an edge of the screen, reaching the goal, and running out of lives.</li>
      <li>Only the player sets off walls, edges and the goal; the second sprite does not. There is one goal, a small block in the walls' colour.</li>
      <li>Rules cannot hold numbers of their own or contain other rules. A game that needs that has outgrown the cards: carry on from its batari Basic on the Code tab.</li>
      <li>The console has two shots, called missiles. Joining the background's rows up without gaps uses one of them, so by default only the player can shoot. Tick "Gaps between rows" on the Screen tab and the second sprite can shoot too; thin dark lines then show between rows. One shot each at a time.</li>
      <li>Only the second sprite's pace can change during the game, and only the background colour, with a quick flash.</li>
    </ul>
    <h3>The rest of the game</h3>
    <ul>
      <li>The title screen's menu offers three settings: Easy, Medium and Hard, sound, and music. You cannot add your own.</li>
      <li>One player, on the left joystick. The console's difficulty switches do nothing.</li>
      <li>One tune, and it plays on the title screen and through the whole game.</li>
      <li>American (NTSC) televisions only. A European (PAL) set shows the wrong colours and runs slower.</li>
    </ul>
    <p class="muted">
      Some of this is the console and can never change; <button type="button" class="more" onclick={() => (section = 'machine')}>Why the 2600 is like this</button>
      explains which. The rest is Cartwright still growing.
    </p>
  {:else if current === 'music'}
    <p>
      The Music tab is a grid for drawing tunes. Time runs from left to right, and higher notes are
      higher up. The console has two sound channels, so there are two grids, and each plays one note at
      a time.
    </p>

    <h3>Making a tune</h3>
    <ol>
      <li>Click a square to put a note there. Click it again to take it away.</li>
      <li>Press <strong>Play the tune</strong>. While it plays, each change starts it again, unless you have unticked "Update the game as I edit".</li>
      <li>Leave squares empty for silence. A note lasts one square, so fill several in a row for a long note and untick "Notes die away".</li>
      <li>Use the second grid for a bass line or a drum beat.</li>
    </ol>

    <h3>Why some notes are missing</h3>
    <p>
      The sound chip makes a note by dividing one fixed speed by a whole number from 1 to 32. Most
      notes of a piano fall between two of those numbers, so the console cannot play them. The grid shows
      the notes it can play to within {IN_TUNE_CENTS} hundredths of a semitone. A small number beside a
      note says how far off it is.
    </p>
    <p>
      The clear sound has no F in its upper range and no G in its lower one. The buzzy sound has the F.
      This is why Atari 2600 music often changes sound in the middle of a tune, and why it always seems
      slightly out of tune. "Show out-of-tune notes too" lets you use the rest anyway.
    </p>

    <h3>The four sounds</h3>
    <table>
      <tbody>
        {#each VOICES as voice}
          <tr><th scope="row">{voice.label}</th><td>{voice.about}</td></tr>
        {/each}
      </tbody>
    </table>

    <h3>Putting it in a game</h3>
    <p>
      Tick <strong>Play this tune in my game</strong>. The tune's first channel gets a sound channel to
      itself. Its second channel shares the other one with your sound effects, and the effects win, so a
      beep or a boom briefly covers that part of the tune. The tune costs {MEMORY_BYTES.tune +
        2 * MEMORY_BYTES.eachTuneChannel} bytes of the game's memory.
    </p>
    <p>
      <strong>See it as batari Basic</strong> and <strong>See it as assembly</strong> put the tune and the
      program that plays it on the Code tab. Read it there to see how a tune is stored, or copy it into a
      program of your own.
    </p>

    <h3>What you hear</h3>
    <p>
      The tune plays on the emulated console, through the same sound chip as a game, so what you hear is
      what a real Atari 2600 would play. A PAL console, the kind sold in Europe and Australia, plays
      everything very slightly lower and slower.
    </p>
  {:else if current === 'code'}
    <p>
      The Code tab is for writing the program yourself. Nothing on the other tabs needs it, and nothing on
      it needs the other tabs. Use whichever suits what you are making, or both.
    </p>

    <h3>Two languages</h3>
    <p>
      <strong>batari Basic</strong> is the easier one. You say where the sprites are and what the rules
      are, and it takes care of drawing the picture. It is the language Cartwright itself writes. Its file
      names end in .bas.
    </p>
    <p>
      <strong>Assembly language</strong> is what the original games were written in. You give the
      processor one instruction at a time and draw every line of the picture yourself. It is slower to
      write and nothing is hidden. Its file names end in .asm.
    </p>

    <h3>Where to start</h3>
    <ol>
      <li>Press <strong>New</strong> and pick an example. There are {EXAMPLES.length}, and each says in its first lines what to try changing.</li>
      <li>Press <strong>Play</strong>. The program runs in the same game screen as everything else.</li>
      <li>Change one number and watch what happens. Then change it back.</li>
      <li>Rest the pointer on any word that is coloured. A note says what it means.</li>
    </ol>
    <p>
      "Copy the code of my game here", also under New, gives you the batari Basic for the game you made on
      the Sprites, Screen and Rules tabs. It is a copy. After that the two go their own ways.
    </p>

    <h3>When something is wrong</h3>
    <p>
      Cartwright builds the program a moment after you stop typing. A mistake gets a red mark beside its
      line and a sentence underneath saying what is wrong. Click the line number to go there.
    </p>
    <p>
      The two rules of batari Basic that catch everyone: a command must start with a space, and a label
      must not. Sprite pictures are listed bottom row first.
    </p>

    <h3>Lines per frame</h3>
    <p>
      After each build Cartwright runs the program for about a second without showing it and counts the
      TV lines in each frame. A TV needs exactly 262. More or fewer and the picture rolls. In batari Basic
      too many lines means the program does too much between one drawscreen and the next. In assembly it
      usually means the line counts do not add up.
    </p>

    <h3>The cartridge</h3>
    <p>
      <strong>Cartridge</strong>, above the program, sets how big the cartridge is and how it switches
      banks. For batari Basic it changes the <code>set romsize</code> line. For assembly it adds a
      <code>; cartridge:</code> comment that tells Cartwright what kind of cartridge the program is
      written for.
      <button type="button" class="more" onclick={() => (section = 'fit')}>When it will not fit</button>
      explains the kinds.
    </p>

    <h3>A program in several files</h3>
    <p>
      An assembly program can be split into files. <strong>Add a file</strong> makes an empty one or
      brings one in from your computer, and <strong>File</strong> chooses which you are editing. A line
      such as <code>include "sprites.inc"</code> in the program brings a file in where that line stands.
      A name can have a folder in front, as in <code>rooms/hello.inc</code>. <code>vcs.h</code> and
      <code>macro.h</code> are always there, and a file of your own with either name takes its place.
      Mistakes in another file are listed with that file's name and line.
    </p>
    <p>
      This is how a kit of ready-made routines is used: add the kit's files, and include them. The
      assembler inside Cartwright is an older build of DASM, so a file written for a newer one may need
      a small change. The usual one is <code>.</code> where newer files write <code>*</code> for "the
      address here".
    </p>

    <h3>Keeping your programs</h3>
    <p>
      Programs stay in this browser, like your game. <strong>Save to a file</strong> writes the open
      file to your computer, and <strong>Open a file</strong> reads one back as a new program. A program
      in several files is saved one file at a time. <strong>Download ROM</strong>
      builds the open program as it is now and saves it as a cartridge. You do not need to play it
      first. If the program has a mistake, it says so and saves nothing.
    </p>

    <h3>What this compiler does not know</h3>
    <p>
      The batari Basic inside Cartwright is an older build than the manual on Random Terrain describes. It
      builds about two thirds of the manual's example programs. It has no DPC+ cartridge support, and some
      newer commands stop it. Cartwright turns the manual's <code>;</code> comments into
      <code>rem</code> for you, because this build does not know them.
    </p>

    <h3>AI is a choice</h3>
    <p>
      At the bottom of the Code tab you can ask an AI model to explain a program or help fix one. It is off
      until you set a model up on the AI helper tab, and nothing else here depends on it. At the Tutor level
      it gives hints instead of corrected lines, so you write the fix yourself. It can be wrong. The build
      result is what the compiler really said.
    </p>
    <p>
      <strong>Learn by doing</strong>, just above it, is a tutor. It sets you one small task in the program
      you have open, such as a new colour or a faster sprite. You make the change, press <em>Check my try</em>,
      and Cartwright builds the program and measures every frame. The tutor reads that result and the lines
      you changed, says whether it worked and what to look for when you press Play, and offers a hint if not.
      Its facts come from Cartwright's own notes on each word in your program, the same ones you see when you
      rest the pointer on a word.
    </p>

    <h3>How Cartwright itself was made</h3>
    <p>
      Most of Cartwright's code was written by generative AI models under the direction of its author, who
      reviewed, edited and approved the work. No AI runs when you press Play: your design becomes a program
      by fixed rules, the same way every time. With the AI helper off, a game you make here has no
      AI-written part.
      <a href="https://github.com/retroverse-studios/cartwright/blob/main/AI-USE.md" target="_blank" rel="noreferrer">How AI was used</a> gives the details.
    </p>
  {:else if current === 'machine'}
    <p>
      Most of what feels odd in Cartwright comes straight from the console. Atari designed it in the
      mid-1970s to play two kinds of game, bat-and-ball and tanks, as cheaply as possible. Everything since
      has been a workaround.
    </p>

    <h3>There is no memory for the picture</h3>
    <p>
      A modern computer keeps the whole screen in memory and changes it at leisure. Memory cost too much in
      1977, so the 2600 has none for the picture. The program has to tell the video chip what to show on
      each line of the TV while the TV is drawing that line, 262 lines a frame, 60 frames a second. Miss the
      timing and the picture tears or rolls.
    </p>
    <p>
      That line-by-line code is called the kernel, and writing one is the hard part of 2600 programming.
      Cartwright uses the kernel that comes with batari Basic. It is why every Cartwright game has the same
      layout: a screen of blocks, two sprites, and a score at the bottom.
    </p>

    <h3>Why only two sprites, and why so narrow</h3>
    <p>
      The video chip can hold two sprite shapes at a time, and each shape is one byte, which is 8 pixels.
      Games that seem to show more are reusing a sprite further down the screen, or switching sprites on
      and off so fast that the eye blends them. Cartwright does neither yet.
    </p>
    <p>
      The chip also has two thin lines called missiles and a square called the ball. Cartwright uses the ball
      for the goal and the missiles for shots (the second shot is free when background rows keep thin gaps).
    </p>

    <h3>Why the background is made of big blocks</h3>
    <p>
      The background hardware is cruder than the sprites. The chip can show 40 blocks across the screen,
      each 4 pixels wide, and batari Basic's kernel uses the middle {PLAYFIELD_WIDTH}. All of them are one
      colour, because the chip has one colour setting for the background blocks.
    </p>

    <h3>Why so few colours on screen</h3>
    <p>
      The console can make 128 colours, 16 hues at 8 levels of brightness. That is generous. The limit is
      how many it can use at once. Cartwright sets five: the background, the walls, each sprite, and the
      score.
    </p>

    <h3>Where a game lives</h3>
    <p>
      A game uses two kinds of storage, and both get called memory. They are different things in
      different places.
    </p>
    <ul>
      <li>
        <strong>The cartridge</strong> holds the program, the pictures and the tunes. Nothing is loaded
        from it. Its chip is wired straight to the processor, which reads each instruction off the
        cartridge as it runs. The console can read it and never change it. This is the size on the label:
        4K is 4,096 bytes.
      </li>
      <li>
        <strong>Working memory</strong> holds whatever changes while you play: the score, the lives, where
        each sprite is. It is inside the console, and there are 128 bytes of it. Switch the console off
        and it is gone.
      </li>
    </ul>
    <table>
      <thead>
        <tr><th scope="col">Cartridge</th><th scope="col">Room for the program</th><th scope="col">Working memory</th></tr>
      </thead>
      <tbody>
        <tr><th scope="row">Plain</th><td>2K or 4K</td><td>The console's 128 bytes</td></tr>
        <tr><th scope="row">Bank switched</th><td>8K, 16K or 32K</td><td>The console's 128 bytes</td></tr>
        <tr><th scope="row">With a Superchip</th><td>8K, 16K or 32K</td><td>128 more bytes, on the cartridge</td></tr>
        <tr><th scope="row">3E, in assembly language</th><td>8K to 512K</td><td>Up to 32K more, on the cartridge</td></tr>
      </tbody>
    </table>
    <p>
      The processor can see 4K of cartridge at a time. A bigger cartridge is cut into pieces called banks
      and shows them in turn, so a title screen can sit in one bank, the rules in another and the tune in
      a third. Code can only read what is in view, so a picture and the code that draws it go in the same
      bank.
      <button type="button" class="more" onclick={() => (section = 'fit')}>When it will not fit</button>
      says how Cartwright does this for you.
    </p>

    <h3>Why memory runs out</h3>
    <p>
      One byte of working memory holds one number up to 255, and batari Basic's kernel needs most of the
      128. It leaves {VARIABLES_TOTAL} for your game, and the "Memory for the game" bar counts those. A
      game with the fine background has {VARIABLES_TOTAL + SUPERCHIP_VARIABLES}, because its cartridge
      carries a Superchip. The kernel uses the rest of that chip to hold the finer background.
    </p>

    <h3>Why the sounds are simple</h3>
    <p>
      There are two sound channels. Each has a tone type, a volume, and one of 32 pitches. Thirty-two is too
      few to land on every musical note, which is why music on the 2600 always sounds a little off.
      Cartwright uses one channel for its sound effects.
    </p>

    <h3>Why rules have to be quick</h3>
    <p>
      Your rules run in the short gap after the TV finishes one picture and before it starts the next. If
      they took too long, the next picture would start late and the screen would roll. A handful of rules
      fits easily. A great many firing at once do not, and Cartwright warns you when a game runs long.
    </p>
  {:else if current === 'fit'}
    <p>
      The 2600 is small in three ways, and a game can outgrow any of them. This page says how you find out
      which one, and what to do about it, cheapest fix first.
    </p>
    <table>
      <thead>
        <tr><th scope="col">What ran out</th><th scope="col">How you find out</th><th scope="col">First thing to try</th></tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Cartridge space</th>
          <td>A message says the game or program is too big, and by how many bytes.</td>
          <td>A bigger cartridge.</td>
        </tr>
        <tr>
          <th scope="row">Memory</th>
          <td>A message says the game needs more than {VARIABLES_TOTAL} variables. In your own program, you run out of letters.</td>
          <td>Use less, pack more into each byte, or choose the fine background for {SUPERCHIP_VARIABLES} more.</td>
        </tr>
        <tr>
          <th scope="row">Time</th>
          <td>The picture rolls or jitters. A note under the game, or on the Code tab, says a frame is more than 262 lines.</td>
          <td>Do less in each frame.</td>
        </tr>
      </tbody>
    </table>

    <h3>Cartridge space</h3>
    <p>
      A plain cartridge holds 4,096 bytes, called 4K, and the console's processor cannot see more than
      that at once. A bigger cartridge gets round this with <strong>bank switching</strong>. It holds two
      or more 4K pieces called banks, and a small chip inside swaps one for another when the program asks.
      The console still sees 4K at a time. Most of the bigger games of the 1980s worked this way.
    </p>
    <p>
      <strong>On the Sprites, Screen and Rules tabs</strong> Cartwright does this for you. It builds the
      smallest cartridge your game fits and puts a note under the game screen when that is more than 4K.
      The game plays the same. It tries these in turn:
    </p>
    <ol>
      <li><strong>4K</strong>, with everything together. (A game with the fine background starts at 8K, because it needs the memory chip.)</li>
      <li><strong>8K</strong>, with your game in bank 1 and batari Basic's drawing code moved to bank 2.</li>
      <li><strong>8K</strong> again, with the title screen, the tune and the extra screens moved into the room left in bank 2.</li>
      <li><strong>16K</strong>: the title screen in bank 2, the tune and the rules in bank 3, the extra screens in bank 4.</li>
      <li><strong>32K</strong>: the title screen, the tune, the extra screens and the rules in a bank each.</li>
    </ol>
    <p>
      A bigger cartridge only gains room when parts of the game move to other banks, so that is what the
      steps do. What always stays in bank 1 is the main loop: the colours, the joystick, the second
      sprite's movement and the wall check. The Cartridge space bar counts bank 1, and the note says
      which parts went where. <strong>See the code Cartwright wrote</strong> shows the program as it was
      built, with a <code>bank</code> line where each bank starts.
    </p>
    <p>
      If a game is too big even then, the message names the bank that is full and says how many bytes
      each part in it takes, so you know what to cut.
    </p>
    <p>
      Space is not the only thing a big game runs out of. The 26 variables and the time in each frame
      run out as well, and a bigger cartridge adds neither. A call into another bank and back takes about
      a TV line and a half of that time, which is why Cartwright keeps the tune and the rules in one
      bank where it can. On a 16K or 32K cartridge batari Basic draws the picture two TV lines lower
      than on an 8K one. The frame is still 262 lines.
    </p>
    <p>
      <strong>On the Code tab</strong> the choice is yours. When a batari Basic program is too big, the
      message says by how many bytes and offers <strong>Make it an 8K cartridge</strong>. That adds one
      line near the top of the program:
    </p>
    <pre> set romsize 8k</pre>
    <p>
      With that line your program has bank 1 to itself, about 4,000 bytes. On a 4K cartridge it shares the
      space with batari Basic's own drawing code, which takes about 1,300. That code moves to bank 2, and
      bank 2 still has about 2,700 bytes free.
    </p>
    <p>To use the room in bank 2, move part of the program below a <code>bank 2</code> line and say which bank when you jump to it:</p>
    <pre>{BANK_EXAMPLE}</pre>
    <ul>
      <li>Write <code>bank 2</code> with a space to start a bank, and <code>bank2</code> without one after goto or gosub.</li>
      <li>A jump between banks is slower than an ordinary one. A few in each frame is fine. Hundreds are not.</li>
      <li>A data table has to sit in the same bank as the lines that read it, so move the two together.</li>
      <li>Sprite pictures can stay where they are. batari Basic puts them in the last bank by itself.</li>
      <li>The last bank always has less room, because the drawing code lives there.</li>
    </ul>
    <p>
      <code>set romsize 16k</code> gives four banks and <code>set romsize 32k</code> gives eight. They add
      empty banks, and the program still has to be moved into them as above.
    </p>
    <p>
      A bigger cartridge costs nothing in an emulator. Stella works out the kind of cartridge from the
      file. Flash cartridges play them on a real console as well. A cartridge built to hold one game needs
      a board with the bank switching chip on it.
    </p>
    <p>
      On the Code tab the <strong>Cartridge</strong> setting above a batari Basic program changes that
      line for you: 4K, 8K, 16K or 32K, and a tick for the Superchip, 128 bytes of extra memory that
      cartridges of 8K and up can carry.
    </p>

    <h3>Kinds of cartridge, in assembly language</h3>
    <p>
      In assembly language you write the bank switching yourself, and there is more than one way to do
      it. Different makers built different chips. Cartwright knows these:
    </p>
    <table>
      <thead>
        <tr><th>Kind</th><th>Size</th><th>How it works</th></tr>
      </thead>
      <tbody>
        {#each KINDS.filter((k) => k.kind !== 'auto') as k}
          <tr><td>{k.label.split(' ')[0]}</td><td>{k.sizes}</td><td>{k.about}</td></tr>
        {/each}
      </tbody>
    </table>
    <p>
      F8, F6 and F4 swap the whole 4K the console sees. The swap happens underneath the running program,
      so the few instructions that do it have to sit at the same address in every bank. 3F, 3E and E0
      swap smaller slices and keep the last slice always in view, so a program that lives there never
      swaps itself away. Under <strong>New…</strong> on the Code tab there is a small working program for
      each kind. Each asks every bank for a colour and paints a band of the screen with it.
    </p>
    <p>
      The <strong>Cartridge</strong> setting above an assembly program says which kind it is. It adds a
      comment as the first line:
    </p>
    <pre>; cartridge: 3E</pre>
    <p>
      That line is Cartwright's own. It changes nothing in the cartridge file. It tells Cartwright's
      emulator which chip to pretend is on the board, and which sizes to accept. It matters because
      several kinds cannot be told apart from the file: an emulator guesses from the size and from
      instructions it recognises, and can guess wrong. A 3E cartridge is the hardest, because it can be
      any size. Choosing a kind does not rewrite the program for it. A program is written for one kind
      from the start.
    </p>
    <p>
      When you download the cartridge and open it somewhere else, that emulator makes its own guess.
      Stella lets you correct it under Game Properties. The starting programs are written so that the
      usual guesses come out right.
    </p>
    <p>
      Cartridges with a processor of their own (DPC+, CDF and the like) are not on the list. They need a
      second compiler for that processor, which Cartwright does not carry. Kevin Horton's guide, under
      <button type="button" class="more" onclick={() => (section = 'reading')}>Read more</button>, describes
      every kind of cartridge.
    </p>

    <h3>Memory</h3>
    <p>
      The console has 128 bytes of memory. batari Basic's drawing code keeps most of them and leaves
      {VARIABLES_TOTAL} for the game, named a to z. The fine background on the Screen tab adds
      {SUPERCHIP_VARIABLES} more, var0 to var47.
    </p>
    <p>
      <strong>On the Sprites, Screen and Rules tabs</strong> the Memory for the game bar counts them. When
      it is full, Cartwright tells you what to remove. Solid walls cost {MEMORY_BYTES.solidWalls} bytes
      and every timer rule costs one, so those are the places to look. The table under
      <button type="button" class="more" onclick={() => (section = 'tabs')}>What each part does</button>
      lists every cost.
    </p>
    <p><strong>On the Code tab</strong> there are three ways to get more out of the same memory:</p>
    <ul>
      <li>
        One variable can hold eight yes-or-no answers. After <code>dim flags = a</code>, the eight are
        <code>{'flags{0}'}</code> to <code>{'flags{7}'}</code>, and each can be set to 0 or 1 and tested with if.
      </li>
      <li>A variable that is only needed for a moment can be used again for something else later in the frame.</li>
      <li>
        A cartridge can carry memory of its own. <code>set romsize 8kSC</code> asks for an 8K cartridge
        with a Superchip, and gives the program 48 more variables named var0 to var47. On a plain
        cartridge those 48 names are the memory that holds the walls, so writing to them scribbles on the
        screen.
      </li>
    </ul>

    <h3>Time</h3>
    <p>
      The program does its thinking in the gaps between one picture and the next. If the thinking takes
      too long, the next picture starts late, the frame comes to more than 262 lines, and the TV loses its
      place.
    </p>
    <p>
      A bigger cartridge does not help here. It adds space, and this is a shortage of time. No cartridge
      makes the processor faster.
    </p>
    <p>
      <strong>On the Sprites, Screen and Rules tabs</strong> a handful of rules fits easily. The trouble
      comes when many rules fire in the same frame, for example a dozen that all start with "When the
      player touches", each with several steps. Each time it builds your game, Cartwright also plays a
      copy behind the scenes for a few seconds, pressing fire and steering. If a frame runs long it puts a
      note under the game screen. The cure is fewer rules, or fewer steps in each. That check plays only
      a few seconds, so it can miss a rule that fires later in the game.
    </p>
    <p><strong>On the Code tab</strong> every build is run for a moment and measured. When a frame is too long:</p>
    <ul>
      {#each timeAdvice('bas').slice(1) as tip}<li>{tip}</li>{/each}
    </ul>

    <h3>If none of that is enough</h3>
    <p>
      Then the idea is bigger than the machine, which happened to the people who made the original games
      too. Their answer was to find the simple game inside the idea: fewer things on screen, one screen at
      a time, one job per frame. The limits are why 2600 games look the way they do.
    </p>
  {:else if current === 'words'}
    <label class="filter">
      <span>Find a word</span>
      <input type="search" bind:value={filter} placeholder="kernel, ROM, playfield…" />
    </label>
    <dl>
      {#each shownWords as word (word.term)}
        <dt>{word.term}</dt>
        <dd>{word.meaning}</dd>
      {:else}
        <dd class="muted">No word here matches "{filter}".</dd>
      {/each}
    </dl>
  {:else if current === 'problems'}
    <dl class="faq">
      <dt>The arrow keys scroll the page, or do nothing</dt>
      <dd>Click the game screen first. It shows an orange outline while it is listening to the keyboard.</dd>

      <dt>Nothing happens when the sprites touch</dt>
      <dd>
        Touching does nothing by itself. Add a rule that starts with "When the player touches". Check that
        the second sprite has "In the game" ticked on the Sprites tab.
      </dd>

      <dt>There is no score on the screen</dt>
      <dd>The score appears once a rule has an "add to the score" step.</dd>

      <dt>The game ended and will not start again</dt>
      <dd>Wait a moment, then press Space. You can also press Restart at the top of the page.</dd>

      <dt>A sprite will not move, or gets stuck</dt>
      <dd>
        It probably starts inside a wall. Go to the Screen tab, choose its Place tool, and click an empty
        block.
      </dd>

      <dt>The ghost gets stuck behind a wall</dt>
      <dd>
        That is how "Chases the player" works. It heads straight for the player and stops when a wall is in
        the way. Use fewer walls, or accept it as the player's way to escape.
      </dd>

      <dt>My change did not show up in the game</dt>
      <dd>
        The game follows your edits only after the first press of Play, and only while "Update the game as
        I edit" is ticked. Press Restart to be sure.
      </dd>

      <dt>"This game needs more than {VARIABLES_TOTAL} variables"</dt>
      <dd>
        Your rules need more memory than the console has spare. Remove a timer rule. If that is not enough,
        untick "Walls are solid", which frees {MEMORY_BYTES.solidWalls} bytes, or choose the fine background
        on the Screen tab, which brings {SUPERCHIP_VARIABLES} more.
      </dd>

      <dt>"This game is too big", or "The program is too big"</dt>
      <dd>
        It needs more cartridge space than it has.
        <button type="button" class="more" onclick={() => (section = 'fit')}>When it will not fit</button>
        has the ways out.
      </dd>

      <dt>A note says Cartwright made an 8K, 16K or 32K cartridge</dt>
      <dd>
        Your game outgrew the standard 4K cartridge, so Cartwright built the smallest bigger one it
        fits, with some of its parts moved to other banks. The note says which. It plays the same.
        <button type="button" class="more" onclick={() => (section = 'fit')}>When it will not fit</button>
        lists the sizes it tries.
      </dd>

      <dt>A warning note appeared under the game</dt>
      <dd>
        Cartwright spotted a rule that cannot work, for example one that waits for lives to run out in a game
        with no lives. The note says which. The game still runs without that rule.
      </dd>

      <dt>My game has gone</dt>
      <dd>
        Projects live in this browser unless you saved one to a file with Save project. A different
        browser, a private window, or clearing site data gives you the starter game again. If you only
        downloaded the ROM, the Learn tab can open it and copy the sprites and background back. The rules
        have to be set again by hand.
      </dd>

      <dt>The AI helper gives an error</dt>
      <dd>
        Open "AI model settings" on that tab. A hosted service needs your own key. A model on your own
        computer needs its program running, and may need to be told to accept requests from this site.
        Press "Test the connection" to check the address, key and model together, and open "Using another
        service" there for help finding the right address.
      </dd>

      <dt>My game looks different in Stella</dt>
      <dd>
        Believe Stella. Then please
        <a href="https://github.com/retroverse-studios/cartwright/issues" target="_blank" rel="noreferrer">report it</a>,
        because Cartwright's emulator should match.
      </dd>
    </dl>
  {:else}
    <p>
      Cartwright hides the code. These are the places to go when you want to see it, written by the people
      who worked the machine out. Each link opens in a new tab.
    </p>
    {#each READING as group}
      <h3>{group.heading}</h3>
      <ul class="links">
        {#each group.items as item}
          <li>
            <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
            <span class="muted">by {item.by}</span>
            <p>{item.why}</p>
          </li>
        {/each}
      </ul>
    {/each}
    <p class="muted">
      Everyone whose work Cartwright builds on is listed in the
      <a href="https://github.com/retroverse-studios/cartwright/blob/main/ACKNOWLEDGEMENTS.md" target="_blank" rel="noreferrer">credits and history</a>.
    </p>
  {/if}
</div>

<style>
  .sections {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 10px 0 14px;
  }
  .sections .on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .manual {
    font-size: 14px;
    line-height: 1.5;
    max-width: 72ch;
  }
  .manual :global(p) {
    margin: 0 0 10px;
  }
  h3 {
    font-size: 15px;
    margin: 18px 0 6px;
  }
  h3:first-child {
    margin-top: 0;
  }
  ol,
  ul {
    margin: 0 0 10px;
    padding-left: 22px;
  }
  li {
    margin-bottom: 4px;
  }
  .muted {
    color: var(--text-muted);
    font-size: 13px;
  }
  .callout {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    border-radius: 10px;
    padding: 12px 14px;
    margin: 12px 0 4px;
  }
  .callout p {
    margin: 2px 0 0;
    color: var(--text-muted);
    font-size: 13px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 4px 0 12px;
    font-size: 13px;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 6px 10px 6px 0;
    border-bottom: 1px solid var(--border);
  }
  thead th {
    color: var(--text-muted);
    font-weight: 600;
  }
  tbody th {
    font-weight: 600;
    width: 38%;
  }
  .filter {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .filter input {
    padding: 6px 10px;
    width: min(100%, 260px);
  }
  dl {
    margin: 0;
  }
  dt {
    font-weight: 600;
    margin-top: 12px;
  }
  dt:first-child {
    margin-top: 0;
  }
  dd {
    margin: 2px 0 0;
  }
  .links {
    list-style: none;
    padding: 0;
  }
  .links li {
    margin-bottom: 10px;
  }
  .links p {
    margin: 2px 0 0;
  }
  a {
    color: var(--accent);
  }
  .more {
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  pre {
    margin: 6px 0 10px;
    padding: 10px 12px;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow-x: auto;
  }
</style>

# Cartwright

A workshop for making Atari 2600 games, in your browser or as a desktop app.
Draw and set rules without writing any code, write the code yourself, or mix
the two. AI help is there if you want it and out of the way if you do not.

Cartwright itself was made with generative AI models, which wrote most of its
code under the author's direction. The author reviewed, edited and approved the work.
[AI-USE.md](AI-USE.md) says what the models did, what they did not, and how
the work is checked.

**[Try it in your browser](https://cartwright.retroverse.studio/app/)**, read the
[in-app manual](https://cartwright.retroverse.studio/app/#help), or see the
[project page](https://cartwright.retroverse.studio/).

[![Cartwright: a sprite editor beside a running Atari 2600 game](site/img/app.png)](https://cartwright.retroverse.studio/)

Draw two sprites, paint a screen, set some rules, press **Play**, and your game
runs on an emulated 2600 right next to the editor. **Download ROM** gives you a
real cartridge file, the kind that emulators such as
[Stella](https://stella-emu.github.io/) and flash cartridges for the original
console load. It is a standard 4K cartridge, or an 8K, 16K or 32K one when
your game outgrows that, with the title screen, the tune, the extra screens
and the rules moved into banks of their own.

The 2600 is small, and some ideas will not fit. When that happens Cartwright
says what ran out, cartridge space, memory or time, and what to do about it.

Or open the **Code** tab and write batari Basic or assembly language in an
editor that explains the words under your pointer, marks mistakes as you type,
and tells you whether your picture would hold steady on a real TV.

## What a game can have

Made on the visual tabs, with no code:

- **Sprites:** the player, and a second sprite that stays still, chases the
  player or walks back and forth, at three paces. 8 pixels wide, up to 16
  tall, one colour each.
- **Screens:** up to four, painted in chunky blocks, with solid or
  walk-through walls. A *fine* background gives thinner rows on an 8K
  cartridge with a Superchip.
- **Rules:** "When ... then ..." cards. When the player touches the second
  sprite, a shot hits it, its shot hits the player, fire is pressed, time
  passes, the score reaches a number, the player bumps a wall, reaches an
  edge or the goal, or the lives run out; then score, lose or gain a life,
  move a sprite or the goal, change the second sprite's pace, fire a shot,
  go to the next screen, play a sound, flash the screen or end the game.
- **Shooting:** the player always can. The second sprite can shoot back when
  the background keeps thin gaps between its rows (a Screen tab choice: the
  console has two shots, and joining the rows uses one).
- **A goal** to reach, score, up to four lives, sound effects, a tune from
  the Music tab, and a title screen with a menu for difficulty, sound and
  music.

What is missing: more than two sprites, scrolling, and gravity and jumping.
The Code tab has none of these limits, and there is no step-by-step debugger
yet.

The browser version always has the newest features. The desktop app is
released for macOS, Windows and Linux, catches up at each release, and has
been tried on a Mac only.

## Run it on your own computer

You need [Node.js](https://nodejs.org/) 22.12 or later (Node 24 recommended).

```sh
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173). Press
**Play**, click the game screen, and use the arrow keys.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the editor with live reload |
| `npm run build` | Build a static site into `dist/` (works from any web server, or inside Tauri/Electron) |
| `npm test` | Build real games, play them in a headless emulator and check the pixels |
| `npm run typecheck` | Type-check (`npm run check` does the same) |
| `npm run build:site` | Build the app and assemble the public site (landing page plus app) into `_site/` |
| `npm run desktop` | Open the desktop app with live reload (needs [Rust](https://rustup.rs/)) |
| `npm run desktop:build` | Make the desktop app and its installer for the computer you are on |

The public site is published by GitHub Actions on every push to `main`
(`.github/workflows/pages.yml`): the landing page comes from `site/`, and the
app is served under `/app/`.

## How it works

```text
what you draw ──► batari Basic code ──► batari Basic compiler ──► 4K to 32K ROM ──► emulator
 (project data)    (src/lib/codegen.ts)   (batari-basic, in a worker)          (6502.ts, in a worker)
```

- **You do not have to write code.** On the Sprites, Screen and Rules tabs
  Cartwright writes [batari Basic](https://en.wikipedia.org/wiki/Batari_Basic)
  for you. Open **See the code Cartwright wrote** to read it, or copy it to
  the Code tab and carry on by hand.
- **The hard timing is already solved.** On the 2600 the program has to draw
  the picture line by line in step with the TV beam. Cartwright uses batari
  Basic's standard display routine (its "kernel"), so your game logic runs in
  the quiet time between frames and can't break the picture. After each build
  a copy is played for three seconds with the controls pressed, and Cartwright
  says if any frame ran long.
- **Everything runs in the browser.** The compiler and emulator run in web
  workers, so there's nothing to install and nothing is sent to a server.
- **Tests play the game.** `src/lib/headless.ts` runs a ROM in the emulator
  without a window and reads the screen. The tests use it to check that sprites
  are the right way up, walls really stop them, rules fire when they should,
  and every frame takes exactly 262 scanlines (so the picture never rolls).

## The Music tab

Draw a tune on a grid and hear it on the emulated console's own sound chip.

- **Only notes that exist.** The 2600 can reach 32 pitches per kind of tone,
  and most piano notes fall between them. Each row of the grid is a note the
  console can play to within 20 hundredths of a semitone, and says how far off
  it is. You can switch the out-of-tune ones on if you want them.
- **Two channels**, as on the console, with four sounds: clear, buzzy, bass
  and drums.
- **In your game.** Tick "Play this tune in my game" and it plays behind the
  game. Sound effects share one channel with it and take priority.
- **As code.** One click puts the tune and the program that plays it on the
  Code tab, in batari Basic or assembly, to read or reuse.
- **As a cartridge.** Download ROM saves a 4K cartridge that plays the tune.

The note table is worked out in `src/lib/music.ts` and checked against Eckhard
Stolberg's published frequencies. Tests run each generated player and read
what it sends to the sound chip.

## The Code tab

Write the program yourself, in either of two languages:

- **batari Basic** (`.bas`), the easier one, and the language Cartwright
  writes.
- **Assembly language** (`.asm`) for the DASM assembler, which is how the
  original games were written.

What the editor does for you:

- **Explains words.** Rest the pointer on a register, a processor instruction
  or a batari Basic command and a note says what it does, in plain words.
- **Finds mistakes as you type.** A mistake gets a mark on its line and a
  sentence saying what is wrong. `src/lib/toolchain.ts` maps the assembler's
  complaints back to the line of batari Basic that caused them.
- **Counts the lines in each frame.** After every build the program runs for
  about a second without a window. A TV needs exactly 262 lines per frame;
  the editor says so when yours has more or fewer.
- **Starts you off.** Six short example programs, written for Cartwright, each
  with a list of things to try changing. A test builds every one.
- **Saves and opens files**, so your programs are ordinary `.bas` and `.asm`
  files you can use anywhere.
- **Offers AI, never requires it.** With a model set up on the AI helper tab:
  - *Learn by doing*: a tutor sets one small task in your program, you make
    the change, and it judges your try from the real build, the bytes left
    and the frame timing. It never writes the code for you. Its facts come
    from a fact sheet and from the editor's own notes on each word.
  - *Explain this program* or *Help me fix it*. At the Tutor level the fix
    is a hint, not corrected lines.

Limits worth knowing: the batari Basic compiler inside is an older build than
the Random Terrain manual describes (it builds about two thirds of the
manual's examples), there is no debugger, and a program is one file.

## The desktop app

The same app in its own window, built with [Tauri](https://tauri.app/). It
adds a native Save window and OS keychain storage for AI keys; everything else
is identical to the web version, and it needs no internet connection once
installed.

```sh
npm run desktop:build
```

makes the app for the computer you are on.

The desktop app checks for a newer version when it starts, says so in a bar at
the top, and installs it only when you press the button. Its update files are
signed with Cartwright's own key.

The [project page](https://cartwright.retroverse.studio/#get) offers the
browser version and a direct download for each platform, and picks out the one
for the visitor's computer. The links are written into the site when it is
built, from the newest release (`scripts/site.mjs` and `site/downloads.js`).

Releases go through the shared pipeline in
[app-hq](https://github.com/michael-borck/app-hq)
(`.github/workflows/release.yml` is a thin caller). Pushing a tag such as
`v0.2.0` tests the app, builds it for macOS, Windows and Linux, signs and
notarizes the macOS builds, publishes a GitHub release, and republishes the
project page so its download buttons point at the new files. Running the
workflow by hand only checks that signing works. Windows and Linux builds are
not signed.

## Saving and sharing

- **Save project** writes the game to a `.cartwright.json` file, and **Open
  project** reads one back. Without them a project lives only in the browser
  it was made in.
- **Download ROM** builds what the open tab shows, as it is now, and saves
  the cartridge for Stella or a flash cartridge. You do not need to press
  Play first. On the Code tab it builds the open program, and on the Music
  tab the whole tune.
- The **Share** tab makes one HTML file with the emulator and the cartridge
  inside, which works from an email attachment, a USB stick or any web host:
  a *play page* (just the game), or a *landing page* with a picture or a GIF
  recorded from real play, your words, how to play (written from the rules),
  a download and credits. The AI helper can draft the words.
- The Share tab also saves pages to print: a *design sheet* of the game
  (sprites, colours, screens, how to play and every rule card in words), and
  blank *sprite paper*, *screen paper* and *rule cards* for planning with a
  pencil. Each is a web page with no script, sized to fit A4 and US Letter.
- **Credits follow the game.** A sprite or screen copied from another
  cartridge on the Learn tab, or a design from the AI helper, is recorded and
  listed in the credits. You choose a licence for the code and for the art;
  Cartwright's GPL does not reach your game.

## Help inside the app

The **Help** tab is the manual. It has two walkthroughs, seven steps that turn
the starter game into your own and ten that build a game from a blank screen, a plain-words account of every tab and rule, the
reasons behind the console's limits, a glossary, a list of common problems,
and links to the guides the 2600 community wrote. A link can open it directly:
[`/app/#help`](https://cartwright.retroverse.studio/app/#help).

The words are in `src/lib/help.ts`. The numbers in them come from the code, and
`src/lib/help.test.ts` checks the memory table against the code generator, so
the help cannot quietly go out of date.

## The AI helper

Optional, and inactive until you configure a key or local model (default level: Suggest, or switch to Off so nothing is ever shown). One setting says how much it may do:

- **Off:** no AI anywhere in Cartwright, and nothing is sent.
- **Tutor:** answers "how do I...?" with the steps to take in Cartwright's own
  menus, and gives hints on the Code tab. It never changes your game or
  writes code for you.
- **Suggest:** also proposes a game or a change from your description, shows a
  plain list of what would change, and waits for you to accept it.
- **Build:** makes or changes the whole game straight away, with an undo.

You bring the model, in either of two API formats:

- **Anthropic-compatible:** Claude with your own Anthropic key, or another
  service that offers this format (Z.ai, DeepSeek, Moonshot and others).
- **OpenAI-compatible:** OpenAI, OpenRouter, Z.ai, Moonshot, or a model on your
  own computer through Ollama or LM Studio (free and private, but slower and
  rougher).

The settings fill in the address for common services, find the models a
service offers, and test the connection. A model never writes code for the
visual side: it fills in a game description, and Cartwright checks and repairs
it (sprites stuck in walls, rules that do not exist) and says what it changed.

What you ask, and a description of your game, go only to the service you
choose. In the browser a key stays in the tab until you close it, unless you
tick *Remember*; the desktop app keeps keys in the computer's keychain.

## The Learn tab

Open any Atari 2600 cartridge file (or your own game) to see how it works:

- **Play it** in the built-in emulator.
- **In plain words:** what the program uses, worked out from which parts of the
  console it touches. No AI needed.
- **What it draws:** Cartwright plays the game for about ten seconds, notes
  what it sends to the screen, and shows the sprites and background it found.
  You can copy them into your own game. It finds only what appeared while it
  watched, and it brings pictures, not behaviour.
- **The program:** the cartridge turned back into assembly language, with the
  console's registers named and described. It is a best effort, not the
  original source: code it could not follow is shown as data.
- **Ask an AI model** (optional) to explain the program, or to describe the
  game's design for ideas, ending with an idea for a game of your own.

Cartwright ships no games and does not check who owns a file you open. Looking
inside a game to learn is generally fine; Atari 2600 games are still under
copyright, so sharing a game that uses someone else's pictures needs their
permission.

## Roadmap

Done: the visual tabs and rule cards above, the Music, Code, Learn, Share and
Help tabs, the AI levels and tutor, and a desktop app that updates itself.

Next, roughly in order:

1. **Squeeze:** show where a program's cartridge space and frame time go, and
   suggest savings. The way past batari Basic's limits is a one-way
   "continue in assembly" from the code it generated.
2. Rebuild current batari Basic for the browser, so the Code tab accepts
   everything the manual describes.
3. A debugger for the Code tab: pause, step, and watch memory and variables.
4. An MCP server, so your own AI assistant can drive Cartwright.
5. Cartwright's own display code, for games that need more than the fine
   background gives.
6. A signed installer for Windows.

The reasoning behind these, and ideas parked for later, are in
[docs/IDEAS.md](docs/IDEAS.md).

## Why "Cartwright"?

A *-wright* is a maker or builder — a shipwright builds ships, a playwright
makes plays, and a cartwright historically built carts. Here, **cart** means an
Atari 2600 **cartridge**: Cartwright is a workshop for making cartridges. The
name also doubles as getting the **cart** — and the **CRT** — **right**
(keeping every NTSC frame steady at 262 scanlines), and shares a happy
coincidence with Steve Wright, author of Atari's 1979 *Stella Programmer's
Guide*.

## Credits and licence

Cartwright is free software under the [GPL-3.0](LICENSE), because it carries
batari-basic-js, which is under that licence. The GPL covers Cartwright, not
the games you make with it: batari Basic's terms let you license a game
however you like.

It runs on batari Basic (Fred Quimby and contributors), the DASM assembler, batari-basic-js (Haroldo O. Pinheiro), the
6502.ts emulator (Christian Speckner), and the people who worked out how to
program this machine and wrote it down. The full list, with licences and a
short history of the 2600 homebrew scene, is in
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md), along with who made Cartwright and
how: with generative AI models, reviewed, edited and approved by the author
(details in [AI-USE.md](AI-USE.md)).
The book [*Design the Game, Direct the AI*](https://michael-borck.github.io/design-the-game-direct-ai/)
has a chapter on Cartwright.

Atari and Atari 2600 are trademarks of Atari Interactive, Inc. Cartwright is
not affiliated with or endorsed by Atari.

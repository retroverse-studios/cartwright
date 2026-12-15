# Ideas to revisit

Notes on things we discussed and decided to leave for later, with the reasons,
so they can be picked up again without redoing the thinking.

Last updated: 2026-12-09 (the roadmap after Stage 1; first batch of new rules).

## Direction (decided 28 November 2026)

Cartwright is a workshop for the Atari 2600 and nothing else: what
8bitworkshop is for many machines, for this one. The person chooses how to
work. Draw and set rules, write batari Basic, write assembly, or move between
them. AI is offered and never required. Something small that teaches one idea
is as welcome as a whole game.

This replaces the earlier line "do not become a code editor".

What follows from it:

- Every feature has to work with no AI and with no code.
- The visual side and the code side share the game screen, the compiler and
  the help. Code can start from a visual game, as a copy.
- Explanations in plain words are part of each feature, not an extra.
- Added 29 November 2026: Cartwright is a tool for building a whole game,
  with every tool that takes (pictures, rules, music, code). The 2600 is small,
  so some designs will not fit. When that happens Cartwright says so in plain
  words, says what ran out, and offers the way out, for example an 8K
  cartridge. See "When it will not fit" below.

## Agreed order of work

1. Rule cards and a second sprite. **Done.**
2. AI helper inside the app, using your own key. **Done.**
3. Help tab, Code tab, Music tab, project files, desktop app. **Done**
   (desktop built and checked on a Mac only).
4. Rebuild current batari Basic for the browser. Now the most useful next
   step, because people type their own code into it.
5. A debugger for the Code tab.
6. MCP server.
7. Revisit the visual engine only when a specific game idea won't fit.

## Roadmap after Stage 1 (decided 9 December 2026)

Stage 1 is done: console switch buttons, a limits page, a title screen
with a menu, music on the title, the fine background, and the
from-scratch tutorial. In order from here:

1. **Share a game.** Two exports, both one HTML file with the emulator and
   the cartridge inside, so they work from an email attachment, a USB stick
   or any web host, with nothing to install:
   - *Play page*: just the game screen, the controls, and the console
     buttons.
   - *Landing page*: a hero (title, one line, a picture from the real
     game), Play in the browser, Download ROM, a description, how to play,
     and credits. The description is written by the designer, or drafted
     by the AI helper from the game's facts. An animated GIF recorded from
     real play comes later.
2. **Credits that follow the game.** When something comes from another
   cartridge in the Learn tab (a screen or a sprite), the project records
   where it came from. Exports carry a credits section. Using parts of a
   commercial game shows a plain warning about copyright before export,
   but never blocks it: the decision is the designer's.
3. **More rule choices, still no language.** Rules stay "When ... then ...",
   each blank a dropdown that lists only what makes sense in this design
   (as "lose a life" already disappears from "when lives run out"). For
   example "when the player touches *the Ghost*" lists the sprites that
   exist; "play *the tune*" appears only if there is one. New choices
   planned: when the score reaches a number, when a sprite touches a wall,
   when the player reaches a place; change speed, next screen, something
   to shoot.
   **First batch done 2026-12-09:** when the score reaches a number, when
   the player bumps into a wall, when the player reaches an edge; gain a
   life, flash the screen; and each list offers only what the design can
   use, with a note on any rule part that will not run. **Second batch:**
   a goal (the console's ball) with "reaches the goal" and "move the goal",
   and "make the second sprite faster / slower". **Third batch:** "fire a
   shot" and "when a shot hits" (player only: missile 1). **Fourth batch:**
   up to four screens and "go to the next screen" (on an edge rule the
   player comes in from the opposite side). The limits page now sets out
   the three steps: cards, then batari Basic, then assembly.
   The line not to cross: no variables, no rules inside rules, no loops.
   A game that needs those has outgrown the cards, and the Code tab is the
   next step, starting from the batari Basic the cards made.
4. **AI levels.** (Done, December 2026.) One setting: Off, Suggest (proposes a change you accept
   or not), Build (today's helper: a whole game from a description), and
   Tutor. The AI only ever writes Cartwright's own project format for the
   visual side, so what it builds always works.
5. **Tutor.** (Done, December 2026: "Learn by doing" on the Code tab, and "Describe the game's design" on the Learn tab.) For batari Basic or assembly. It reads the program open in
   the Code tab, asks the learner to try something rather than writing it
   for them, and uses the build and the timing check to say whether it
   worked. Grounded in reference material, so its 2600 facts are right.
   The Learn tab gains "describe this game's design" for inspiration.
6. **Squeeze: find bytes and cycles.** A Code tab mode that shows where the
   cartridge space and the time each frame go, and suggests savings, with
   the AI if one is chosen. It does not mean leaving batari Basic: bB
   already compiles to assembly, so the way past its limits is a one-way
   "continue in assembly" that opens the generated assembly as your own
   program. The visual side keeps generating bB.
7. **Stage 2: Cartwright's own display code** for higher resolution, when
   a game needs more than the fine background gives.

Learned from Scratch, and kept: blocks that cannot be put together wrong
(our cards), instant play, a low floor and a high ceiling (the Code tab),
and sharing with credit (items 1 and 2).

## When it will not fit

A game can run out of three things: cartridge space, memory and time in each
frame. Each has its own message and its own fix, and the Help tab has a page
on all three. `src/lib/fit.ts` holds the advice and `src/lib/cartridge.ts` the
cartridge sizes.

What happens now:

- **Space, visual game.** Cartwright writes the game for each cartridge it
  could be and builds the first one it fits: 4K, 8K with everything in bank 1,
  8K with the title screen, tune and extra screens in bank 2, 16K, then 32K
  (`src/lib/codegen/layout.ts`). A note says which parts went where. Too big
  for all of them gets a message naming the full bank and the bytes each part
  in it takes.
- **Space, Code tab.** The message gives the bytes over, or the bank that is
  full. One button adds `set romsize 8k`, and a Cartridge setting above the
  program chooses the size. Moving code into other banks is explained and
  left to the person.
- **Kinds of cartridge, assembly.** A `; cartridge: 3E` comment says which
  bank-switching scheme a program is written for (F8, F6, F4, E0, 3F, 3E).
  Cartwright's emulator is told the kind, because it cannot always be guessed
  from the file. `src/lib/starters.ts` has a working program for each.
- **Several files.** An assembly program can have more files, joined by
  `include`. The lab kit's example builds this way, byte for byte the same as
  its own build, once one `*` is changed to `.` for the older DASM here.
- **Time, visual game.** After each build a copy is played for three seconds
  with fire pressed and the joystick moved, and a note appears if a frame is
  longer than 262 lines.
- **Time, Code tab.** Measured on every build, as before, now with advice.
- **Memory.** Unchanged: the visual game counts its 26 variables.

Found while building it:

- A visual game with about 16 rules of six steps each already runs long
  frames, in 4K or 8K. For rule-heavy games the time limit arrives at about
  the same point as the 4K space limit, so the 8K cartridge mostly buys room
  for the tune.
- An 8K build gives the program about 4,000 bytes in bank 1 and leaves about
  2,700 free in bank 2, beside batari Basic's own code.
- A title screen takes about 1,700 to 1,900 bytes and a full tune about 900.
  Moving both out of bank 1 roughly triples the room left for rules.
- A call into another bank and back takes about a TV line and a half. The tune
  and the rules run every frame, so they share a bank and the main loop makes
  one call. `return thisbank` and `return otherbank` are quicker than a plain
  `return` on a banked cartridge, and this compiler accepts both.
- On a 16K or 32K cartridge batari Basic draws the picture two TV lines lower
  than on 8K. The frame is still 262 lines.
- A standard game with a title screen, a tune, lives and solid walls runs out
  of the 26 variables before it runs out of space.
- The compiler Cartwright carries garbled the last line of a program that did
  not end with a line break, without a word. The build step now adds one.
- That compiler has no `vblank` section and no `r000`/`w000` names. With
  `set romsize 8kSC` it does free `var0` to `var47`.

Still to do:

- Spread a visual game's rules over two frames when there are many, so that
  rule-heavy games keep time.
- Make the played check smarter. It can miss a rule that fires later than
  three seconds in.
- A count of memory for programs written in the Code tab.

## The engine: batari Basic for now

Cartwright turns a project into batari Basic, and batari Basic turns that into
a cartridge. Only `src/lib/codegen.ts` knows batari Basic, and the tests check
screen pixels rather than code, so the engine can be swapped later.

Alternatives considered:

- **Write assembly directly** (the original spec in this folder). Any screen
  layout and tighter code, but we would write and debug the display code
  ourselves, which is the hardest part of the 2600.
- **A prebuilt engine plus data tables.** No compiler in the app at all, but
  the engine still has to be written in assembly first, and it is the least
  flexible.

Reasons to revisit: wanting more than two sprites, a different screen layout,
or running out of time per frame.

Steps that stay inside batari Basic and are worth trying first:

- The multisprite kernel (more sprites, with limits on the background).
- The player-colours option (a different colour on each sprite row).
- ~~Missile 1 and the ball are unused~~ (Done: missile 1/0 are used for player & second-sprite shooting, and the ball is used for the goal.)

## The browser build of the compiler

`batari-basic` on npm is batari Basic and the DASM assembler compiled to
JavaScript. It works, but it is an old build that has not been updated since
2024. Known problems:

- Some invalid programs make it quit silently instead of reporting an error.
  This matters little while Cartwright writes all the code.
- Including `6lives.asm` (life icons) together with `no_blank_lines` fails with
  "Label mismatch". Cartwright shows lives as bars beside the score instead.

Learned since (November 2026):

- The compiled files inside `batari-basic` were copied from 8bitworkshop in
  January 2021, so they are Steven Hugg's build. Which batari Basic version
  they are is not recorded anywhere I could find.
- It is an older dialect than the Random Terrain manual describes. It rejects
  `;` comments, and only 1 of the manual's 64 example programs builds with it
  unchanged. Cartwright is unaffected because it writes `rem` comments.
- batari Basic 1.1d builds from source on a Mac in seconds with a stock C
  compiler, and built 71 of 80 example programs. The current upstream release
  is v1.9 (October 2025).
- Licence check: the 1.1d archive's README says "free of charge but not in the
  public domain". The current repository says GPL v2 for the compiler and CC0
  for its 2600 routines, with games yours to license. Build from the current
  repository, not from an old archive.

The fix is to recompile current batari Basic and DASM to WebAssembly with
Emscripten. That replaces one dependency; the app does not need rewriting.
A desktop app could bundle the native compiler instead, but then the web and
desktop versions would behave differently, so one WebAssembly build for both
is the better route.

## Music tab

**Done:** a two-channel step grid whose rows are the notes the console can
play in tune; four sounds; speed, length, repeat, volume and fade; hearing a
note as you add it; the tune inside a visual game; the tune as batari Basic
or assembly on the Code tab; tune files; a cartridge that plays the tune.

How it works:

- A note's frequency is 31,440 divided by the tone's own divisor and by the
  pitch plus one. The divisors are 2 (tone 4), 6 (tone 12), 15 (tone 1) and
  31 (tone 6). This matches Stolberg's table.
- Playing means writing a small assembly player with the tune in it, building
  it, and running it in the emulator. That takes under a tenth of a second,
  and the sound is the emulated chip's, not an imitation.
- In a game the tune's first channel uses the console's second sound channel.
  Its second channel uses the first, and waits while a sound effect plays.

Not checked: nobody has listened to it. The tests read the numbers sent to the
sound chip, which proves the right notes are asked for in the right order, not
that it sounds good.

Not done:

- A moving marker that shows where the tune has got to.
- Drag to paint, copy and paste a bar, undo.
- Notes longer than one step, and a different volume for each note.
- More than one tune, and choosing a tune for the title screen or game over.
- A rule action "play the tune" or "stop the tune".
- Importing TIATracker songs, the format the homebrew scene uses.
- PAL tuning. The same numbers play about 13 cents lower there.
- Keyboard use. The grid works with a mouse or a finger only, which is poor
  for people who cannot use either.

## Code tab

**Done:** an editor (CodeMirror) for batari Basic and 4K assembly; notes on
hover for registers, processor instructions and batari Basic words; mistakes
marked on the line with a reason; a lines-per-frame check after every build;
six example programs with tests; save and open files; "copy my game here as
code"; an optional AI explanation.

How it works, for whoever picks it up next:

- `src/lib/toolchain.ts` runs the compiled tools itself, with its own stand-in
  for their "exit", so a bad program reports an error. Before this, most
  batari Basic syntax errors stopped the compiler with no message.
- Assembler errors point at generated assembly. batari Basic writes each
  source line into its output as a comment, and `sourceLines` uses that to
  find the line the person wrote.
- When a name is missing, the assembler also lists a few dozen names batari
  Basic tests for but does not need. Only names used in the person's own
  code are reported.
- `;` comments are turned into `rem` before compiling. With that, 41 of the
  manual's 64 examples build, up from 1.
- The frame check runs the cartridge in the worker for 80 frames and compares
  every frame with 262 lines. It caught two of my own templates (263 and 261
  lines) while I was writing them.

Not done:

- **Debugger.** Pause, step a frame, step an instruction, breakpoints, a view
  of the 128 bytes of memory with batari Basic's variable names, the chip
  registers. 6502.ts has the internals. This is the biggest gap against
  8bitworkshop.
- **Where the time goes.** Show which lines of a frame the program spent in
  its own code, not only how many lines there were.
- **Bigger cartridges.** batari Basic's bankswitching may work already
  (`set romsize 8k`); untested. DPC+ needs the newer compiler.
- **Several files** in one program, and `include` of your own files.
- **PAL.** The frame check and the emulator assume NTSC.
- **Cycle counts** beside each assembly line, from the listing.
- **Graphics helpers.** Draw a sprite in the pixel grid and paste it into the
  code as `%` rows. The grids already exist.
- **Going back.** Code to visual project is not possible in general. A copy
  made from a visual game could keep a link, so the person can see what
  changed.
- The Learn tab's disassembly could open in the Code tab as an `.asm` file.
- Two way-out buttons: open in 8bitworkshop, open in Stella (desktop).

## Emulators and debugging

- **6502.ts** is what Cartwright uses, for the Play window and for tests. It
  is TypeScript, runs in the browser and in Node, and has debugger internals
  we do not expose yet.
- **Stella** has the best debugger, but it is a C++ desktop program. I found
  no official browser build. Its libretro core has been compiled with
  Emscripten, which gives the emulator without the debugger screens.
- **Gopher2600** is written in Go, runs without a window, and has a scriptable
  debugger. Its repository contains WebAssembly-related files; whether a
  usable browser build exists is unverified.

Ideas:

- An "Open in Stella" button in the desktop app for deep debugging.
- Show the game's variables live beside the Play window, using the symbol map
  the compiler already produces.
- A "time per frame" meter. The headless runner already measures scanlines per
  frame; a frame longer than 262 lines means the logic ran out of time. As a
  rough guide, a loop of 120 simple steps per frame fits and 200 does not.

## AI

The AI should fill in the project data (sprites, screen, rules) and never
write code, so any model's output can be checked before it is used. Cartwright
can then build the result and look at the screen with the headless emulator.

- **Bring your own key:** Anthropic's API can be called straight from the
  browser; one OpenAI-compatible connector covers OpenAI, Ollama, LM Studio
  and OpenRouter. A hosted copy of Cartwright needs Ollama's allowed-origins
  setting changed.
- **Claude subscriptions** cannot be used inside a third-party app.
- **ACP (Agent Client Protocol)** lets editors host agents such as Claude
  Code. It does not help here.
- **MCP (Model Context Protocol)** is the route that works with an assistant
  you already have: Cartwright offers tools such as "set sprite", "add rule"
  and "build and screenshot", and your own assistant drives it. It needs a
  small local program, so it belongs with the desktop app.

Found while building it:

- Tested for real against a local Ollama model (gemma4): it made a working
  coin-collecting game in about two minutes. That model refused
  schema-checked output, so the connection steps down to plainer modes.
- The Anthropic connection is tested against a stand-in server only; it has
  not yet been run with a real key.
- Next step for quality: build the model's game, play a few seconds in the
  headless emulator, and send problems back to the model before showing it.

## Desktop app

**Done:** a Tauri shell (`src-tauri/`), `npm run desktop` and
`npm run desktop:build`. The Mac app is about 12 MB and its disk image under
4 MB.

Releases follow the app-hq playbook. `.github/workflows/release.yml` calls
app-hq's shared `tauri-release.yml`: a `v*` tag runs the tests, builds four
targets (macOS arm64 and Intel, Ubuntu, Windows), signs and notarizes macOS
with the fleet's Developer ID, and publishes the release. A manual run is a
signing check only. `.github/workflows/ci.yml` calls the shared `ci-node.yml`
on every pull request.

Set up on 28 November 2026:

- The seven Apple secrets are in the repository, synced with app-hq's
  `sync-apple-secrets.sh`. Cartwright is in app-hq's registry and signing
  list.
- Updates are signed with Cartwright's own key. It was made with
  `tauri signer generate` and lives in `~/.certs/cartwright-updater.key`,
  `.key.pub` and `.password`, like the other apps' keys. The repository has
  it as `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
  Back those three files up. If the key is lost, installed copies can no
  longer be updated and people have to download the app again.
- The app looks for
  `releases/latest/download/latest.json`, which the release workflow writes.

- `main` is protected with app-hq's `protect-default-branch.sh`, and
  `validate / validate` is the required check. Changes go through a pull
  request.
- **v0.1.0 went out on 28 November 2026.** The manual notarize check passed
  first. All four builds succeeded, and the downloaded Apple silicon app
  reports "Notarized Developer ID".

To release again: bump the version in `package.json`,
`src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` in a commit called
`chore: release vX.Y.Z`, merge it, then tag `vX.Y.Z` on `main` and push the
tag. Installed copies will offer the new version the next time they start.

How the download buttons work:

- `scripts/site.mjs` asks GitHub for the newest release while the site is
  being built and writes `downloads.json`. The page reads that file, so
  visitors do not hit GitHub's rate limit and never see the releases page.
- The release workflow starts the site workflow again when it finishes. It
  has to do that itself, because a release published by a workflow does not
  set off other workflows.
- `site/downloads.js` decides which file is for which computer, and is used
  by both the build and the page. A test feeds it the real file names.
- A browser on a Mac often will not say whether the Mac is Apple silicon or
  Intel. The page assumes Apple silicon and says how to tell.

Checked on this Mac: the app starts, builds and plays the visual game, builds
and plays a Code tab program, and the Learn tab reads a cartridge, with no
errors. A temporary build reported these from inside the window.

Not checked: the Save and Open windows, sound and the keyboard. Nobody has
installed the Windows or Linux builds; they built, and that is all that is
known. An update from one version to the next has not happened yet.

Things to know:

- **Windows is not signed.** It shows a SmartScreen warning. app-hq's runbook
  prefers Azure Trusted Signing when that is set up. A build made on your own
  Mac with `npm run desktop:build` is not signed either; only the release
  workflow signs.
- **exFAT drives.** macOS writes `._name` files beside every file on them, and
  Tauri's build stops when it finds one in `src-tauri/capabilities`.
  `scripts/desktop.mjs` removes them and keeps Rust's build folder on the
  main disk.
- The web and desktop versions use the same compiled compiler on purpose, so
  a program behaves the same in both.

Still to come here: the MCP server, "Open in Stella", and opening a `.bas`,
`.asm` or project file by double-clicking it. The landing page's screenshots
predate the Music and Code tabs and need retaking.

## More game

**Done:** shooting (both sprites), score/wall/edge/goal triggers, speed/flash/screen actions, up to four screens, a title screen, and touch controls on coarse-pointer devices.

Not done yet:

- Sprite animation frames.
- PAL television support.
- Change colour action.

## Learn tab

**Done:** open a ROM, play it, see a plain-words summary, borrow the sprites
and background it draws, read labelled assembly, and optionally ask an AI
model to explain it.

How it works, for whoever picks it up next:

- "What it draws" hooks the emulator's video chip and samples the registers
  at fixed points on every TV line. The beam position is re-read before every
  sample, because most programs reset the chip's line counter while starting
  up (finding that took a while).
- The disassembler follows the program from the reset vector. Code reached
  only through jump tables shows as data.

Ideas not done:

- Follow the program while it runs, to find code the static trace misses.
- Open `.asm` and `.bas` files in a code mode (the assembler and batari Basic
  are already inside). 8bitworkshop already does this well.
- **Modding an existing ROM** (changing a sprite inside someone else's game
  and saving the result). Left out on purpose: unlike everything else here,
  all it can produce is a changed copy of someone else's game. Borrowing a
  sprite into your own game is the supported route.

## Help

**Done:** a Help tab with a seven-step walkthrough, a description of every tab
and rule, the reasons for the console's limits, a glossary, common problems
and a reading list. The words are in `src/lib/help.ts`. `#help` or
`#help-words` in the address opens it directly.

Rules for whoever adds to it:

- Write it fresh and link to the original. Hardware facts are free to
  restate; other people's wording and code are not.
- Read numbers from the code. A new rule type without a help entry is a
  compile error, and a test checks the memory table against the generator.
- Credit any new source in `ACKNOWLEDGEMENTS.md`.

Ideas not done:

- Have the walkthrough notice when a step is finished, and point at the
  control it is talking about.
- ~~A second walkthrough that builds a coin-collecting game from an empty project.~~ (Done: 10-step from-scratch walkthrough.)
- Explain the generated code line by line, beside the code view. The comments
  in it already use the rule-card words.
- Screenshots or short clips in the help. None yet, so it stays small.
- Help in other languages. All the words are in one file, which makes this
  possible.

## Compared with 8bitworkshop

Checked against its source in November 2026. The two do different jobs.

| | Cartwright | 8bitworkshop |
| --- | --- | --- |
| You make a game by | Drawing and choosing rules, or writing code | Writing code |
| Languages | None needed; batari Basic and assembly if wanted | Assembly, batari Basic, C, Wiz and more |
| Consoles | Atari 2600 | About 36 platforms |
| What a game can be | Visual: two sprites, up to 4 screens, 4K or 8K/8kSC. Code: anything in 2K–32K | Anything the console can do |
| Debugger | None. A lines-per-frame check only | Step, step back, breakpoints, memory, a per-scanline timing view |
| Errors | Mapped to your line, in plain words | The compiler's own messages |
| Help while typing | Notes on registers, instructions and commands | None found |
| Desktop app | Yes | Not offered |
| Sprite editor | Its own grids | Edits pictures written in the source code |
| Opens an existing ROM | Yes, and explains it | Runs from source; a ROM opens as raw bytes |
| AI | Optional helper that fills in the project | None |
| Saving | Browser, plus files | Browser, GitHub sync, share links, ZIP |
| Learning material | Help tab, walkthrough, 6 examples | About 37 example programs and a book |
| Maturity | New, one person | About ten years old, still maintained |

What to take from it:

- **A way out.** "Open this in 8bitworkshop" for the generated code, so nobody
  is stuck at Cartwright's ceiling. 8bitworkshop accepts code in a share link.
  Check first that its batari Basic accepts what Cartwright writes.
- **Share links.** A Cartwright project is small enough to fit in an address.
- **GitHub sync.** Project files are done; syncing is not.
- **A recording.** It makes a short GIF of the game. Good for showing off.
- **Timing view.** Its view of where each scanline's time goes is the grown-up
  version of our planned "time per frame" meter.
- It can run the same emulator Cartwright uses (6502.ts) as an alternative to
  its default, Javatari.

The batari Basic compiler is the same build in both, so Cartwright's limits
with the manual's newer commands are 8bitworkshop's limits too.

## Copyright position

- Cartwright ships no ROMs, links to none, and does not check ownership of
  files a person opens. It cannot, and a tick-box would not change the law.
- It says so once, plainly, on the Learn tab.
- No Atari 2600 game is old enough for its copyright to have expired.
- Not legal advice.

## VCS Game Maker

The closest existing tool. Its original code is MIT, but work since October
2026 is under the PolyForm Shield licence, which forbids building a competing
product from it. Cartwright shares no code with it. Contacting its current
developer about collaborating is still an option.

## Demo mode

Suggested 2026-12-01, not decided. A way to make a demo, in the demoscene
sense, without writing 6502: a timeline of parts, each part an effect
(colour bars, a playfield pattern, a 48-pixel logo, scrolling text), with
the person choosing colours, timing and words.

- Each effect is a kernel written once and proven to keep 262 lines (the
  Lockstep approach). The person changes only its data, so the
  timing cannot break.
- The parts are joined on one cartridge using the bankswitching of the
  console's own time: F8, F6 or F4, with a Superchip if needed. No ARM.
- Music comes from TIATracker songs rather than a new tracker. Its player
  is Apache 2.0.
- The Learn tab could show its working: click a line of the picture and
  see which writes made it and why.

Who it is for: learners, and anyone who wants their name scrolling on a
real 2600. Sceners write their own code and would not use it. A demo made
from stock parts will not win a compo.

The cost: visual games go through batari Basic today. This needs assembly
kernels spread over several banks, which Cartwright does not generate yet.

Nearest existing tools: SvOlli's fridgegrid (for demo coders, not
beginners), Atari Background Builder (playfield and 48-pixel screens),
TIATracker (music).

## Print tab: label, manual, box and poster

A first step is done (2026-12-15): the Share tab has an "On paper" section
that saves a design sheet of the game and blank sprite paper, screen paper
and rule cards (`src/lib/paper.ts`). They are plain web pages the person
prints from a browser, so there is no PDF or canvas work in them yet.
Not done from the same list of ideas: a tune sheet, a colour chart, a
memory and space map, a quick reference card, a flash cartridge pack and a
teacher's pack.

Suggested 2026-12-06, not decided. A tab that makes the things that came
with a cartridge in a shop: the label, the end label, the box front and
back, a folded manual and a poster. Each comes out as a PNG and a page or
PDF to print.

The rule that shapes it comes from the studio's own games: image models
cannot spell. Paintings are made with no lettering, and Cartwright sets all the type itself.

What already exists to learn from (sibling studio repos):

- Wake Diver's box/print/poster/manual composition scripts.
- Please Go On's full print kit (label, end label, box front and back, poster) as PNG and PDF.
- Stella's Evolution's `compose_box.py` layout across four boxes.

Phases, each useful without the next:

1. **From the game's facts, no AI.** Cartwright knows the name, sprites,
   colours, rule cards, score, lives and controls, so it can write the
   manual's how to play, controls and scoring from them. A manual written
   from the rule cards cannot promise a feature the game does not have.
   The box back uses the game's own sprites, blown up with scanlines, and
   screenshots taken from the emulator.
2. **Upload a painting.** The box front and labels set the title bands,
   tagline and coloured rules over it, in `compose_box.py`'s layout redone
   for a browser canvas, so Cartwright boxes look like the studio's.
3. **AI for words.** The AI helper's providers (Claude, or anything in the
   OpenAI chat format) draft a tagline, a box blurb and a story page. They
   are given the facts from phase 1 and asked for flavour, not mechanics.
4. **AI for pictures.** Needs an image model, which a Claude key does not
   give. OpenAI's image API or an image model on OpenRouter works from the
   browser. A local Stable Diffusion server (SwarmUI, ComfyUI) works from
   the desktop app, which can make the request where a browser would block
   it. The prompt always asks for no text, as the studio's `limn` prompts
   do.

Also:

- **Provenance.** When AI made the art or the words, the manual's credits
  say so, following the provenance card in *Design the Game, Direct the
  AI* (Appendix D).
- **Sizes.** Take the label and box sizes from the studio's scripts and
  check them against a real cartridge and box before calling them right.
- **Other people's art.** The same note as the Learn tab: a game shared
  with someone else's pictures needs their permission.

The cost: a canvas layout engine for type over pictures, and a print path
(PDF or a print stylesheet) in both the browser and the desktop app.
Phase 4 adds a new kind of provider and costs users money per picture.

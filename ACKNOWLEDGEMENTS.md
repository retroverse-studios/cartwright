# Credits and history

Cartwright is a thin layer on top of decades of other people's work. This page
says whose. It is not complete and cannot be: the Atari 2600 scene is almost
fifty years deep. If you or your project belong here, or something is wrong,
please open an issue.

## Who made this, and how

I have followed the Atari 2600 scene for years, mostly from the edges:
reading AtariAge, playing homebrews, and trying batari Basic and a few simple
screens in assembly. I never felt I had much to contribute, and I am not an
expert on this machine. The people on the rest of this page are.

What changed was working with generative AI models. They let me make things I could not
have made on my own: Cartwright, the cartridges at
[2600.retroverse.studio](https://2600.retroverse.studio/), and the worlds at
[worlds.retroverse.studio](https://worlds.retroverse.studio/). I wrote about
working this way in
[*Design the Game, Direct the AI*](https://michael-borck.github.io/design-the-game-direct-ai/).
Much of Cartwright's code was written by generative AI models under my
direction. I reviewed, edited and approved the work, and its tests check it by
building and playing the games it makes. [AI-USE.md](AI-USE.md) gives the
details. If you find something wrong about
the 2600 here, please open an issue.

## What Cartwright is built on

These run inside Cartwright every time you press Play.

| Project | What it does here | By | Licence |
| --- | --- | --- | --- |
| [batari Basic](https://github.com/batari-Basic/batari-Basic) | The language Cartwright writes your game in, and the display routines that draw it | Fred "batari" Quimby, maintained today by Mike Saarna and contributors | Compiler GPL v2; its 2600 assembly routines CC0 |
| [DASM](https://github.com/dasm-assembler/dasm) | Turns batari Basic's assembly into the cartridge file | Matthew Dillon, maintained today by the dasm-assembler project | GPL v2 |
| [batari-basic-js](https://github.com/haroldo-ok/batari-basic-js) | batari Basic and DASM packaged to run in a browser. Its compiled files were [copied from 8bitworkshop](https://github.com/haroldo-ok/batari-basic-js/commit/7adcd6c946f358ce2e56e2614c84cbdb8300b901), so Steven Hugg's build is running here too | Haroldo O. Pinheiro | GPL-3.0 |
| [6502.ts](https://github.com/6502ts/6502.ts) | The Atari 2600 emulator behind the Play window and the automated tests | Christian Speckner | MIT |
| [CodeMirror](https://codemirror.net/) | The code editor on the Code tab | Marijn Haverbeke and contributors | MIT |
| [gifenc](https://github.com/mattdesl/gifenc) | Makes the moving picture on a landing page | Matt DesLauriers | MIT |
| [Tauri](https://tauri.app/) | The desktop app's window, its Save window, updates and keychain storage | The Tauri Programme within the Commons Conservancy | MIT or Apache-2.0 |
| [Svelte](https://svelte.dev/), [Vite](https://vite.dev/), [TypeScript](https://www.typescriptlang.org/), [Vitest](https://vitest.dev/) | The app itself and its build and test tools | Their respective teams | MIT, Apache-2.0 |
| [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript) | Talks to Claude when you use the AI helper with an Anthropic key | Anthropic | Apache-2.0 |

The built app includes a file with the full licence text of every package
inside it (`third-party-licenses.txt`, linked from the bottom of the page).
Cartwright itself is released under the [GPL-3.0](LICENSE).

## Projects that showed the way

Cartwright uses no code from these, but it would not exist without them.

- **[Stella](https://stella-emu.github.io/)**, the reference Atari 2600
  emulator and debugger. Begun by Bradford W. Mott in 1996 and carried on by
  Stephen Anthony and the Stella team. If Cartwright's emulator and Stella ever
  disagree, Stella is right. Download your ROM and try it there.
- **Distella**, by Dan Boris and Bob Colbert, the disassembler that has
  turned 2600 cartridges back into readable assembly since the 1990s.
  Cartwright's Learn tab follows the same idea: start where the console
  starts, and follow the program.
- **[Gopher2600](https://github.com/JetSetIlly/Gopher2600)** by Stephen
  Illingworth, an emulator and debugger with a scriptable, windowless mode
  that shaped how Cartwright tests games.
- **[8bitworkshop](https://8bitworkshop.com/)** by Steven Hugg, which proved
  that writing, building and running a 2600 game can all happen in a browser
  tab, and his book *Making Games for the Atari 2600* (2016). It is where to
  go for a debugger and for the other consoles of the time. Cartwright's Code
  tab follows its lead for the 2600 alone.
- **[VCS Game Maker](https://haroldo-ok.itch.io/vcs-game-maker)**, started by
  Haroldo O. Pinheiro, a visual, no-code 2600 game maker in the browser.
  Cartwright follows the trail it blazed.
- **[Javatari](https://github.com/ppeccin/javatari.js)** by Paulo Augusto
  Peccin, a 2600 emulator for the web.
- **[Atari Dev Studio](https://github.com/chunkypixel/atari-dev-studio)** by
  chunkypixel and **Visual batari Basic** by Jeff Wierer, which gathered the
  homebrew tools into one place.
- **TIATracker** by Andre "Kylearan" Wichmann, the music tool of the scene,
  and **PlayerPal** and **Atari Background Builder** by Kirk Israel, the
  sprite and background editors many homebrewers started with.

## The people and places that taught everyone

- **The *Stella Programmer's Guide*** by Steve Wright (Atari, 1979). The
  original manual for the machine, and still the first thing to read.
- **The Stella mailing list**, started in 1996, where the modern homebrew
  craft was worked out in public, message by message.
- **[AtariAge](https://atariage.com/)**, founded by Albert Yarusso: the forums
  where the scene lives, and the publisher that has put hundreds of homebrew
  games onto real cartridges.
- **Andrew Davie**, for *Atari 2600 Programming for Newbies*, the tutorial
  series that began on AtariAge in 2003 and has started countless programmers.
- **Kirk Israel**, for *2600 101*, the gentlest introduction there is.
- **Nick Bensema**, for *How to Draw a Playfield* and his guide to cycle
  counting.
- **Darrell Spice, Jr. (SpiceWare)**, for the *Collect* tutorial, which builds
  a complete game step by step.
- **Duane Alan Hahn**, for the [Random Terrain](https://www.randomterrain.com/)
  batari Basic pages, in practice the manual for the language.
- **Nick Montfort and Ian Bogost**, for *Racing the Beam* (MIT Press, 2009),
  the book that explains why this odd machine shaped the games made for it.
- **Paul Slocum**, for the *Atari 2600 Music and Sound Programming Guide*
  (2003), which sets out which notes the console can play in tune, which
  kinds of tone are worth using, and how to make drums. The Music tab's
  choice of sounds and its drum settings follow it.
- **Eckhard Stolberg**, for the *Sound Frequency and Waveform Guide* (2000),
  which lists the frequency of every tone and pitch. The Music tab's notes
  are checked against it. His tables build on **Ron Fries**'s TIASOUND and
  **Glenn Saunders**'s note charts.
- **Kevin Horton**, for
  [*Cart Information*](https://www.atariage.com/2600/programming/bankswitch_sizes.txt)
  (1997), which worked out how every kind of bigger cartridge swaps its
  banks. Cartwright's help on what to do when a game will not fit leans on
  it, and on the bank switching chapter of the batari Basic manual. The
  Code tab's starting programs for the F8, F6, F4, E0, 3F and 3E kinds of
  cartridge, and the way the Learn tab reads those kinds, were written from
  his descriptions of them.
- **Charles Sinnett** and **B. Watson**, who rebuilt the *Stella Programmer's
  Guide* as text and then as a web page, which is the copy most people read.
- **Robin Edwards**, for the open-source UnoCart 2600, and the makers of the
  Harmony cartridge and the PlusCart, which put homebrew games onto real
  consoles.

The example programs on the Code tab were written for Cartwright. The
assembly sprite example places its sprite with the "divide by 15" routine,
which comes from Atari's *Battlezone* and was worked out and passed around on
the Stella mailing list. `src/lib/toolchain.ts` adapts the build steps from
Haroldo O. Pinheiro's batari-basic-js.

Cartwright's Help tab was written from these sources. It explains things in
its own words and links to the originals. If a passage is wrong, the mistake
is Cartwright's, not theirs.

## A very short history

- **1975.** MOS Technology, with a team led by Chuck Peddle, releases the 6502
  processor for a fraction of what its rivals cost. The 2600 uses the 6507, a
  cut-down version.
- **1977.** Atari releases the Video Computer System, later called the 2600.
  Its chip set grew out of work at Cyan Engineering by Steve Mayer and Ron
  Milner, with Joe Decuir, and its video chip, the TIA, was designed by Jay
  Miner. The project's code name was Stella. The console has 128 bytes of
  memory and no memory for the picture at all: the program draws every line
  of every frame as the TV beam passes.
- **1977 to the early 1990s.** Programmers at Atari, Activision, Imagic and
  elsewhere keep finding tricks the designers never planned for. A machine
  built to play *Pong* and *Tank* variations ends up running games far beyond
  them.
- **1995.** Ed Federmeyer releases *Edtris 2600*, the first game made by a
  hobbyist for the console. The homebrew era begins.
- **1996.** The Stella mailing list starts, and Bradford Mott releases the
  Stella emulator. Hobbyists can now learn together and test without burning
  chips.
- **2001 onward.** AtariAge becomes the home of the community and starts
  publishing homebrew games on cartridges.
- **2005.** Fred Quimby releases batari Basic. For the first time, making a
  2600 game does not require assembly language.
- **Since then.** Hardware such as the Harmony cartridge (Fred Quimby and
  Chris Walton) gives new games abilities the 1977 console never had, and
  browser tools make it possible to start with nothing installed.

Cartwright is one more small step along that road: batari Basic removed the
need for assembly, and Cartwright tries to remove the need for code.

## Trademarks

Atari and Atari 2600 are trademarks of Atari Interactive, Inc. Cartwright is
not affiliated with or endorsed by Atari. Other names belong to their owners.

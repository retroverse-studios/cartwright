# How AI was used to make Cartwright

Some people in the Atari 2600 scene would rather not use tools made with AI.
This page is here so they can decide with the facts in front of them.

## What generative AI models did

- Wrote most of Cartwright's code: the editors, the code that turns your
  sprites, screens and rules into a batari Basic program, the Code tab and
  its example and starting programs, the Music tab, the Learn tab, the
  Share tab and its pages to print, the desktop app and the website.
- Wrote most of the automated tests.
- Drafted the help text, the README, the credits page and the landing page.
- Explained 2600 facts while the work was done, looked up from the batari
  Basic manual, the Stella Programmer's Guide and the community's tutorials.

- Made the trailer on the landing page, with
  [Trailerwright](https://github.com/retroverse-studios/trailerwright): wrote
  its words, painted its pictures, and made its music and narration. The app
  in it is the real one, recorded as it ran while a program clicked through
  it, and the drawing is sped up.

Several different models were used over the life of the project.

## What I did

I chose what Cartwright should do and who it is for, directed the work, and
reviewed, edited and approved what the models produced. I played the games it
makes and checked them in [Stella](https://stella-emu.github.io/). I am a
long-time watcher of the scene, not a 2600 expert (see
[Credits and history](ACKNOWLEDGEMENTS.md)).

## The song

*When This, Then That*, the song on this project's page, is one to listen to. Generative AI models wrote its words, from the project's README, and made its music and singing. Michael Borck picked it by ear from three takes. [How the song was made](https://third-voice.retroverse.studio/making-of.html) is told in the Third Voice project, which keeps our songs.

## What AI did not make

The parts that do the real work on the console were written by people:
batari Basic, the DASM assembler, the 6502.ts emulator and the browser build of
batari Basic. They are listed, with their authors and licences, in
[Credits and history](ACKNOWLEDGEMENTS.md). Cartwright uses them unchanged.

## How the work is checked

- More than 300 automated tests build games with the real compiler and run
  them in the emulator. They check that the games build, that every frame is
  exactly 262 TV lines, and that sprites, shots, scores and sounds do what the
  rules say.
- Facts in the help text were checked against the batari Basic manual and the
  Stella Programmer's Guide. Mistakes may remain. If you find one, please
  [open an issue](https://github.com/retroverse-studios/cartwright/issues) or
  send a pull request.

## The games you make

No AI model runs when you press Play. Cartwright turns your design into a
program with fixed rules written in its own code, so the same design always
gives the same program.

The AI helper is optional. It does nothing until you give it a key or a
local model, and you can set it to Off. With it off, or never set up, a game
you make in Cartwright has no AI-written part.

## The project history

Later commits carry a co-author line that names the model which helped.
Earlier commits do not, so the git history does not mark every change an AI
model wrote. Treat the whole of Cartwright as made with AI help.

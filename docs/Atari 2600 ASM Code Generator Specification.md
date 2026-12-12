> **Historical specification:** This early design document (Python/YAML to raw 6502 assembly CLI) has been superseded by the TypeScript / Svelte / batari Basic browser and Tauri desktop application in this repository. It is kept for background context.

# Atari 2600 ASM Code Generator: Specification

Nov 27, 2026 · @Michael Borck

## 1. Overview

This project is a deterministic code generator that emits cycle-checked 6502 assembly for stock Atari 2600 cartridges (2K, 4K, or 8K F8 banking, TIA output only). The user describes a game in a config file and gets a DASM-ready project: frame skeleton, playfield, sprites, music player, menu, input, and banking. An LLM is an optional front end that writes the config and explains errors; it never writes timing-critical code.

### Goals

- Raw assembly output, one level below batari Basic, readable and editable by hand
- Every kernel line verified against the 76-cycle scanline budget at generation time
- Simple banking only: 2K, 4K, and 8K (F8). No ARM, no coprocessor, no extra RAM carts
- NTSC and PAL from one config switch
- Reusable, tested modules (playfield, sprites, music, menu, input) rather than one-off templates

### Non-goals

- Bank-switching schemes beyond F8 (F6, F4, FE, 3F, DPC and DPC+)
- Replacing hand-written kernels for expert use; the output is a starting point
- Generating a whole game from a prompt
- Emulation. Stella is the reference emulator and debugger

### Design principles

1. **Templates over generation.** Timing-critical code comes from hand-verified templates with parameters, not free-form synthesis.
2. **Fail loudly.** A kernel line over budget, or a frame that is not 262 (NTSC) or 312 (PAL) scanlines, is a build error.
3. **Plain output.** Generated assembly is commented and uses named labels so a person can take over the file.
4. **Config is the source of truth.** Regenerating from config should be safe; hand edits go in marked user sections.

### Role of the LLM

The LLM turns a plain-language request into the config file, explains a failed cycle check in plain words, and suggests changes. It is optional: the tool must work fully from a hand-written config.

## 2. Target hardware constraints

The generator targets a stock 6507-based 2600 with a TIA, a RIOT chip and 128 bytes of RAM. These figures come from memory and must be checked against the Stella Programmer's Guide before the tool relies on them.

| Item | NTSC | PAL |
| --- | --- | --- |
| Scanlines per frame | 262 | 312 |
| Frame rate | about 60 Hz | about 50 Hz |
| VSYNC lines | 3 | 3 |
| CPU cycles per scanline | 76 | 76 |
| Color clocks per scanline | 228 (68 HBLANK + 160 visible) | 228 |
| Visible lines (typical kernel) | about 192 | about 228 |
| Color palette | NTSC table | PAL table (different hues) |

### Memory and cartridge

- RAM: 128 bytes at $80-$FF, shared with the stack. The generator tracks every allocation and errors on overflow.
- ROM sizes: 2K (mirrored to fill the window), 4K (one bank), 8K (two 4K banks, F8).
- F8 banking: accessing $1FF8 selects bank 0 and $1FF9 selects bank 1. Code that does the switch must exist at the same address in both banks.
- Reset and interrupt vectors live at the top of the ROM window and must be present in every bank.

### TIA outputs used

- Playfield: 20 bits across the left half (PF0 upper 4 bits, PF1, PF2), repeated or mirrored on the right.
- Players 0 and 1, missiles 0 and 1, and the ball, with NUSIZ sizes and copies.
- Audio: two channels, each with AUDC (4-bit waveform), AUDF (5-bit pitch divider) and AUDV (4-bit volume).

### Out of scope hardware

No ARM or other coprocessors, no extra RAM carts, no paddle or keypad support in version 1 (joystick and fire button only).

## 3. Architecture and config format

The tool is a pipeline: one config file in, a buildable DASM project out, with checks at the end.

1. **Parse and validate** the YAML config (schema errors stop here).
2. **Allocate** RAM variables and ROM space across banks.
3. **Select templates** for each enabled module and fill in parameters.
4. **Convert assets**: PNG sprites and playfield bitmaps become data tables; TIATracker output becomes music data.
5. **Emit** the .asm files plus a Makefile or build script.
6. **Verify**: run the cycle checker and frame-length checks, then optionally build with DASM and test in a headless emulator.

### Proposed project layout

```text
mygame/
  game.yaml          # the config (source of truth)
  assets/            # PNG sprites, playfield bitmaps, TIATracker files
  src/generated/     # tool output; do not hand edit
  src/user/          # hand-written game logic hooks
  build/             # DASM output (.bin, .lst, .sym)
```

### Example config

```yaml
project:
  name: demo
  tv: ntsc            # ntsc | pal
  rom: 8k             # 2k | 4k | 8k  (8k = F8 banking)

kernel:
  type: two_line      # two_line | one_line
  visible_lines: 192

playfield:
  source: assets/arena.png
  mode: mirror        # mirror | repeat | asymmetric
  colors: per_line    # fixed | per_line

sprites:
  - name: player
    source: assets/ship.png
    object: p0        # p0 | p1 | m0 | m1 | ball
    size: 1x          # NUSIZ setting

audio:
  engine: tiatracker
  songs: [assets/title.tia, assets/level1.tia]

states: [menu, play, gameover]

menu:
  items: [Start, Options]
  style: playfield_text

input:
  joystick: [0]
  fire: true
```

The config schema should be versioned (`schema: 1`) so later tool versions can migrate old files.

## 4. Modules: kernel, playfield, sprites

The frame skeleton is the foundation: every other module plugs into it, and the cycle checker depends on it.

### 4.1 Frame skeleton and kernel

- Emits the standard loop: VSYNC (3 lines), VBLANK, visible kernel, overscan.
- VBLANK and overscan hold game logic, input reading and the music update. Each gets a cycle budget, using a timer (TIM64T) so the frame length stays exact.
- Kernel types: a two-line kernel (data updated every second scanline, more cycles per update) and a one-line kernel (more detail, far fewer free cycles).
- Every kernel line carries a cycle annotation in the output so the budget is visible.
- Hard errors: any line over 76 cycles, or a frame that does not total 262 (NTSC) or 312 (PAL) lines.

### 4.2 Playfield

- Input: a PNG or text bitmap, 20 pixels wide for mirror and repeat modes, 40 for asymmetric.
- Register handling the generator must get right: PF0 uses only its upper 4 bits and displays left to right; PF1 displays most significant bit first; PF2 displays least significant bit first. Mirroring is set through CTRLPF.
- Modes: **mirror** and **repeat** need no mid-line writes. **Asymmetric** rewrites PF registers during the line, so the checker must confirm each write lands in the correct window.
- Optional per-line color table (COLUPF) and a score mode.
- Output: data tables (one row per kernel line or pair of lines) plus the drawing routine.

### 4.3 Sprites (players, missiles, ball)

- Horizontal positioning: coarse placement with a RESPx strobe after a counted delay loop, then fine adjustment with HMPx and HMOVE. The generator emits one shared positioning routine with its cycle cost documented.
- Vertical position: kernel-line comparison against a Y variable, using a lookup or counter, with a per-sprite height.
- NUSIZ copies and sizes, reflection, and per-line color tables.
- Input: PNG sprite sheets, converted to byte tables, with frame lists for animation.
- Known hazards the generator must handle: HMOVE timing artifacts at the left edge of the screen, and sprite or missile overlap if two objects share a line.

| Module | Needs from kernel | Main risk |
| --- | --- | --- |
| Playfield (mirror, repeat) | One data fetch per line or line pair | Low |
| Playfield (asymmetric) | Mid-line register writes | Write timing |
| Sprites | Per-line Y compare and graphics fetch | Cycle budget |
| Missiles and ball | Enable and size per line | Cycle budget |

## 5. Modules: music, state and menu, input, banking

### 5.1 Music and sound

- Primary path: import TIATracker output and wire its player routine into the frame, called once per frame from VBLANK or overscan.
- Fallback path: a minimal built-in player with a note table of (AUDC, AUDF, duration) entries per channel.
- Separate NTSC and PAL pitch tables, because the same AUDF value sounds different at 60 Hz and 50 Hz frame rates.
- Sound effects steal a channel from the music for a set number of frames, then hand it back.
- The cycle checker records the player's worst-case cost and compares it to the VBLANK or overscan budget.

### 5.2 State machine and menu

- A single RAM variable holds the current state (menu, play, gameover). A jump table dispatches to the logic and kernel for that state.
- Each state may use a different kernel, so the menu can show text while the game uses sprites.
- Menu text: a small playfield font (blocky characters drawn in the playfield) or a sprite font using the two players.
- Menu navigation: joystick up and down moves the cursor, fire selects, with a debounce counter.
- Transitions can trigger a music change and a screen blank for a few frames.

### 5.3 Input

- Joystick directions are read from SWCHA, with the fire button on INPT4 (player 0) and INPT5 (player 1).
- Generated helpers: read, debounce, and edge detection (pressed this frame versus held).
- Console switches (SWCHB: reset, select, difficulty) are read for restart and menu shortcuts.

### 5.4 Banking

- 2K and 4K: no banking. The generator sets the vectors and handles 2K mirroring.
- 8K (F8): two 4K banks. A trampoline stub, placed at the same address in both banks, performs cross-bank calls by touching $1FF8 or $1FF9 and then jumping.
- Allocation rules: kernel code that must run without a switch stays in one bank; data tables go in the other. The allocator reports free bytes per bank.
- Vectors are written to the top of both banks.
- A build check confirms the stub is byte-identical in both banks and that no direct jump crosses a bank boundary.

## 6. Verification and testing

The cycle checker is the feature that justifies building this tool, so it comes first and gates every release.

### Static checks (at generation time)

| Check | Failure means |
| --- | --- |
| Every kernel line is 76 cycles or fewer | Picture glitches or the frame rolls |
| Frame totals 262 (NTSC) or 312 (PAL) lines | Unstable sync, rolling picture |
| VBLANK and overscan work fits its timer budget | Logic or music overruns the frame |
| RAM allocation stays within $80-$FF, with stack headroom | Variables overwrite the stack |
| Bank stub identical in both banks (8K) | Crash on first bank switch |
| Vectors present in every bank | Cartridge does not start |

The checker works by annotating each instruction with its cycle cost (including page-cross and branch penalties) and summing along every path through a scanline. Branches take the worst case.

### Build and emulator checks

1. Assemble with DASM and fail on any warning.
2. Run a headless emulator for a few seconds and compare scanlines per frame against the expected total.
3. Open the result in Stella for visual review. Stella's debugger is the reference for cycle counts and TIA state.

### Test assets

- A golden set of small known-good ROMs (one per module) that must always pass.
- Deliberately broken configs that must fail with a clear message, such as an over-budget kernel.
- Snapshot tests: the same config must always produce byte-identical assembly.

## 7. LLM front end, build order and open questions

### LLM front end (last phase)

- **Request to config:** turns "a mirrored arena with one ship and a title song" into a valid config file, validated against the schema before use.
- **Error explainer:** takes a checker failure (for example, line 143 at 79 cycles) and suggests a fix in plain words.
- **Documentation lookup:** answers hardware questions from a curated reference set (Stella Programmer's Guide, DASM manual, community notes), citing the source.
- **Guardrail:** the LLM never edits generated timing-critical code. Anything it suggests goes back through the generator and the checker.

### Suggested build order

1. Frame skeleton with the cycle checker (NTSC first, then PAL)
2. Playfield generator (mirror and repeat, then asymmetric)
3. Sprite positioning and drawing
4. F8 banking, trampoline stub and the bank checks
5. State machine, menu and input helpers
6. TIATracker player integration
7. Headless emulator test harness
8. LLM front end

Steps 1 to 4 already produce something useful with no LLM at all.

### Open questions

- Implementation language: Python is the likely choice for fast iteration; is a single-file CLI enough or does it need a package?
- Cycle checker approach: parse generated assembly, or compute cycles in the generator as each instruction is emitted?
- Headless emulator: which emulator supports scripted frame and scanline counts?
- Does TIATracker's exported player fit within the VBLANK budget alongside input and game logic, and does it support both NTSC and PAL tables?
- How are user game-logic hooks declared so regeneration never overwrites hand-written code?
- Should version 1 include paddle controllers, or stay joystick-only?
- How much of the hardware detail in this spec needs correcting against the Stella Programmer's Guide?

### References to gather

- Stella Programmer's Guide (Steve Wright), the main TIA and RIOT reference
- DASM assembler documentation
- TIATracker documentation and player source
- Stella emulator and debugger documentation
- AtariAge 2600 programming forum threads on kernels and banking

No sources were opened while writing this spec; all hardware figures are from memory and flagged for verification.

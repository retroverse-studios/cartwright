// Assembly programs to start a bank-switched cartridge from.
//
// Each one is the smallest whole program that uses its kind of cartridge: a
// frame loop that asks every bank for a colour and paints one band of the
// screen with it. If a band is missing or the wrong colour, the switch to
// that bank is not working, which is the first thing to know.
//
// They are Cartwright's own code, written from the facts in Kevin Horton's
// "Cart Information" guide. A test builds each one, runs it as the kind of
// cartridge it names, and checks every band.
import type { CartridgeKind } from './cartridge';

export interface Starter {
  id: string;
  /** The file name a copy of it gets. */
  file: string;
  kind: CartridgeKind;
  title: string;
  /** One or two sentences on what it shows. */
  about: string;
  source: string;
}

/** A colour for band `n`: a different hue each, at a middling brightness. */
const colourOf = (n: number) => `$${(((n * 2 + 2) & 15) * 16 + 6).toString(16).padStart(2, '0')}`;

/** The frame loop every starter shares. `ask` fills "colours" before the picture. */
function frameLoop(bands: number, ask: string): string {
  return `Frame
	lda #2			; three lines that tell the TV a picture starts
	sta VSYNC
	sta WSYNC
	sta WSYNC
	sta WSYNC
	lda #0
	sta VSYNC

	lda #44			; a timer for the 37 blank lines above the picture
	sta TIM64T
${ask}
WaitTop
	lda INTIM		; wait for the timer to run out
	bne WaitTop
	sta WSYNC
	sta VBLANK		; A is 0: switch the picture on

	ldx #0			; the picture: ${bands} bands of ${192 / bands} lines
Band
	lda colours,x
	sta COLUBK
	ldy #${192 / bands}
Line
	sta WSYNC
	dey
	bne Line
	inx
	cpx #${bands}
	bne Band

	lda #2			; switch the picture off for the lines below it
	sta VBLANK
	ldy #30
Bottom
	sta WSYNC
	dey
	bne Bottom
	jmp Frame
`;
}

const HEAD = `	processor 6502
	include "vcs.h"
	include "macro.h"
`;

/** Atari's schemes: F8, F6 and F4. Whole 4K banks, swapped by touching an address. */
function atari(kind: 'f8' | 'f6' | 'f4'): string {
  const banks = { f8: 2, f6: 4, f4: 8 }[kind];
  const hotspot = { f8: '$fff8', f6: '$fff6', f4: '$fff4' }[kind];
  const size = banks * 4;
  const others = Array.from({ length: banks - 1 }, (_, i) => i + 1)
    .map(
      (n) => `
; ---- Bank ${n} ----
	org $${(n * 0x1000).toString(16)}
	rorg $f000
Work${n}
	lda #${colourOf(n)}		; this bank's colour
	jmp Home
	ENDBANK ${n}
`,
    )
    .join('');
  return `; cartridge: ${kind.toUpperCase()}
; ${size === 8 ? 'An' : 'A'} ${size}K cartridge in ${banks} banks of 4K (the ${kind.toUpperCase()} scheme).
;
; The console sees one bank at a time, always at $F000 to $FFFF. Touching the
; address HOTSPOT+n brings in bank n. The swap happens under the running
; program: the next instruction is read from the new bank, at the address
; after the one that did the touching. So the few instructions that swap
; banks are the same in every bank, and sit at the same address in each.
; ENDBANK puts them there.
;
; This program asks every bank for a colour and paints a band with each.

${HEAD}
BANKS	= ${banks}
HOTSPOT	= ${hotspot}		; touching HOTSPOT+n brings in bank n

	seg.u memory
	org $80
colours	ds BANKS		; the colour each bank answered with

; Where the swapping instructions sit, in every bank.
GoBank	= $ffe0			; run the routine of bank X, then come back
Home	= $ffe6			; how a bank's routine ends
Reset	= $ffea			; where the console starts

	MAC ENDBANK		; ENDBANK n closes bank n
	org {1}*$1000+$fe0
	rorg $ffe0
	cmp HOTSPOT,x		; GoBank: touch the address that brings in bank X...
	jmp Work{1}		; ...and this line is now read from bank X
	bit HOTSPOT		; Home: bring bank 0 back...
	rts			; ...and return to whoever called GoBank
	bit HOTSPOT		; Reset: any bank may be in at switch-on, so bring in bank 0
	jmp Start
	org {1}*$1000+$ffc
	rorg $fffc
	.word Reset		; the address the console starts at
	.word Reset
	ENDM

; ---- Bank 0: the program ----
	seg code
	org $0000
	rorg $f000
Start
	CLEAN_START

${frameLoop(
  banks,
  `
	ldx #BANKS-1		; ask each bank for its colour
Ask
	jsr GoBank		; comes back with the colour in A
	sta colours,x
	dex
	bpl Ask
`,
)}
Work0
	lda #${colourOf(0)}		; this bank's colour
	jmp Home
	ENDBANK 0
${others}`;
}

/** Tigervision's 3F: 2K slices in the lower half, the last slice always in the upper half. */
function tigervision(): string {
  const slices = [0, 1, 2]
    .map(
      (n) => `
; ---- Slice ${n} ----
	org $${(n * 0x800).toString(16).padStart(4, '0')}
	rorg $f000
	lda #${colourOf(n)}		; this slice's colour
	rts
`,
    )
    .join('');
  return `; cartridge: 3F
; An 8K cartridge in four slices of 2K (the 3F scheme, from Tigervision).
;
; The upper half of what the console sees, $F800 to $FFFF, always shows the
; last slice. The program lives there, so it never swaps itself away.
; Storing a number at $3F puts that slice in the lower half, $F000 to $F7FF.
;
; This program asks each of the other slices for a colour and paints a band
; with each, and a last band with a colour of its own.
;
; Emulators guess the kind of cartridge from the file. For 3F they look for
; "sta $3F" more than once, so this program uses sta, and not stx or sty.

${HEAD}
SLICE	= $3f			; store n here to bring slice n into the lower half

	seg.u memory
	org $80
colours	ds 4

	seg code
${slices}
; ---- Slice 3: always there ----
	org $1800
	rorg $f800
Start
	CLEAN_START
	lda #0			; which slice is in the lower half at switch-on is not known,
	sta SLICE		; so choose one

${frameLoop(
  4,
  `
	ldx #2			; ask each of the other slices for its colour
Ask
	txa
	sta SLICE		; slice X is now at $F000
	jsr $f000		; its routine comes back with the colour in A
	sta colours,x
	dex
	bpl Ask
	lda #${colourOf(3)}		; and the colour of this slice
	sta colours+3
`,
)}
	org $1ffc
	rorg $fffc
	.word Start		; the address the console starts at
	.word Start
`;
}

/** 3E: 3F with 1K banks of memory that can take the lower half's place. */
function threeE(): string {
  const slices = [0, 1, 2, 3, 4, 5, 6]
    .map(
      (n) => `
; ---- Slice ${n} ----
	org $${(n * 0x800).toString(16).padStart(4, '0')}
	rorg $f000
	lda #${colourOf(n)}		; this slice's colour
	rts
`,
    )
    .join('');
  return `; cartridge: 3E
; A 16K cartridge in eight slices of 2K, with extra memory (the 3E scheme).
;
; 3E works like 3F: the upper half, $F800 to $FFFF, always shows the last
; slice, and storing a number at $3F puts that slice in the lower half.
; It adds memory. Storing a number at $3E puts 1K of memory in the lower half
; in place of a slice. That memory is read at $F000 to $F3FF and written at
; $F400 to $F7FF, so the byte read at $F000 is the one written at $F400.
; A 3E cartridge can be any number of 2K slices, up to 512K.
;
; Emulators guess the kind of cartridge from the file, and 3E is the hardest
; to guess: it can be any size. Some look for "sta $3E" followed by "lda #0",
; and Stella for "sta $3E" along with "sta $3F" twice, which is why the
; program below uses sta each time. Cartwright does not guess. It reads the
; first line of this program.
;
; The top band's colour is kept in the cartridge's memory and counts up, so
; it changes slowly. The other seven bands each come from a slice.

${HEAD}
SLICE	= $3f			; store n here to bring slice n into the lower half
MEMORY	= $3e			; store n here to bring memory bank n there instead
READ	= $f000			; where that memory is read...
WRITE	= $f400			; ...and where the same bytes are written

	seg.u memory
	org $80
colours	ds 8

	seg code
${slices}
; ---- Slice 7: always there ----
	org $3800
	rorg $f800
Start
	CLEAN_START
	lda #0			; which slice is in the lower half at switch-on is not known,
	sta SLICE		; so choose one
	sta MEMORY		; then put memory bank 0 there in its place
	lda #0
	sta WRITE		; start the count at 0

${frameLoop(
  8,
  `
	lda #0
	sta MEMORY		; bring in the memory
	ldx READ		; the count so far
	inx
	stx WRITE		; one more, kept for the next frame
	txa
	lsr			; a slower change of colour
	lsr
	sta colours

	ldx #6			; ask each of the other slices for its colour
Ask
	txa
	sta SLICE		; slice X is now at $F000
	jsr $f000		; its routine comes back with the colour in A
	sta colours+1,x
	dex
	bpl Ask
`,
)}
	org $3ffc
	rorg $fffc
	.word Start		; the address the console starts at
	.word Start
`;
}

/** Parker Brothers' E0: eight 1K slices and four 1K windows. */
function parker(): string {
  const slices = [0, 1, 2, 3, 4, 5, 6]
    .map(
      (n) => `
; ---- Slice ${n} ----
	org $${(n * 0x400).toString(16).padStart(4, '0')}
	rorg $f000
	lda #${colourOf(n)}		; this slice's colour
	rts
`,
    )
    .join('');
  return `; cartridge: E0
; An 8K cartridge in eight slices of 1K (the E0 scheme, from Parker Brothers).
;
; The console sees four windows of 1K. The last, $FC00 to $FFFF, always shows
; slice 7, and the program lives there. Each of the other three windows can
; show any slice:
;   touching $FFE0+n puts slice n in the window at $F000
;   touching $FFE8+n puts slice n in the window at $F400
;   touching $FFF0+n puts slice n in the window at $F800
; So keep the program's own code below $FFE0.
;
; This program uses the first window only. It asks each of the other slices
; for a colour and paints a band with each, and a last band of its own.
;
; Emulators guess the kind of cartridge from the file. For E0 they look for
; an instruction that touches one of those addresses directly, such as the
; "lda $ffe9" at Start.

${HEAD}
WINDOW0	= $ffe0			; touch WINDOW0+n to bring slice n to $F000

	seg.u memory
	org $80
colours	ds 8

	seg code
${slices}
; ---- Slice 7: always there ----
	org $1c00
	rorg $fc00
Start
	CLEAN_START
	lda $ffe9		; slice 1 in the window at $F400...
	lda $fff2		; ...and slice 2 in the one at $F800, so both start out known

${frameLoop(
  8,
  `
	ldx #6			; ask each of the other slices for its colour
Ask
	cmp WINDOW0,x		; slice X is now at $F000
	jsr $f000		; its routine comes back with the colour in A
	sta colours,x
	dex
	bpl Ask
	lda #${colourOf(7)}		; and the colour of this slice
	sta colours+7
`,
)}
	org $1ffc
	rorg $fffc
	.word Start		; the address the console starts at
	.word Start
`;
}

export const STARTERS: Starter[] = [
  {
    id: 'f8',
    file: 'banks-f8.asm',
    kind: 'f8',
    title: '8K in two banks (F8)',
    about: "Atari's own scheme, and the one most 8K games used. Shows the few instructions that must be the same in every bank.",
    source: atari('f8'),
  },
  {
    id: 'f6',
    file: 'banks-f6.asm',
    kind: 'f6',
    title: '16K in four banks (F6)',
    about: 'The same idea with four banks.',
    source: atari('f6'),
  },
  {
    id: 'f4',
    file: 'banks-f4.asm',
    kind: 'f4',
    title: '32K in eight banks (F4)',
    about: 'The same idea with eight banks, the most the Atari schemes go to.',
    source: atari('f4'),
  },
  {
    id: '3f',
    file: 'slices-3f.asm',
    kind: '3f',
    title: '8K in 2K slices (3F)',
    about: 'The program stays in the last slice and brings the others in below it, so nothing has to be repeated in every bank.',
    source: tigervision(),
  },
  {
    id: '3e',
    file: 'slices-3e.asm',
    kind: '3e',
    title: '16K in 2K slices, with memory (3E)',
    about: 'Like 3F, with banks of extra memory on the cartridge. It can grow to 512K.',
    source: threeE(),
  },
  {
    id: 'e0',
    file: 'slices-e0.asm',
    kind: 'e0',
    title: '8K in 1K slices (E0)',
    about: 'Three windows that can each show any slice. Good for a program made of many small pieces.',
    source: parker(),
  },
];

/** The colour starter `id` paints in band `n`, as the number the program stores. */
export const starterColour = (n: number) => parseInt(colourOf(n).slice(1), 16);

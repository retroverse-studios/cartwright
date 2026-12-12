// The Atari 2600's hardware registers: their names (as in the Stella
// Programmer's Guide and the standard vcs.h file) and what each one does, in
// plain words. The descriptions are the built-in, no-AI explanation.

interface Register {
  name: string;
  about: string;
}

/** Video chip (TIA) registers a program writes to, by address. */
export const TIA_WRITE: Record<number, Register> = {
  0x00: { name: 'VSYNC', about: 'start or end the signal that tells the TV a new picture begins' },
  0x01: { name: 'VBLANK', about: 'turn the picture off or on (off while the game thinks)' },
  0x02: { name: 'WSYNC', about: 'wait for the start of the next TV line' },
  0x03: { name: 'RSYNC', about: 'reset the line counter (rarely used)' },
  0x04: { name: 'NUSIZ0', about: 'size and number of copies of player 0 and missile 0' },
  0x05: { name: 'NUSIZ1', about: 'size and number of copies of player 1 and missile 1' },
  0x06: { name: 'COLUP0', about: 'colour of player 0 and missile 0' },
  0x07: { name: 'COLUP1', about: 'colour of player 1 and missile 1' },
  0x08: { name: 'COLUPF', about: 'colour of the playfield and ball' },
  0x09: { name: 'COLUBK', about: 'background colour' },
  0x0a: { name: 'CTRLPF', about: 'playfield options: mirror the right half, score colours, ball size' },
  0x0b: { name: 'REFP0', about: 'flip player 0 left to right' },
  0x0c: { name: 'REFP1', about: 'flip player 1 left to right' },
  0x0d: { name: 'PF0', about: 'playfield picture, first 4 blocks of the line' },
  0x0e: { name: 'PF1', about: 'playfield picture, next 8 blocks' },
  0x0f: { name: 'PF2', about: 'playfield picture, last 8 blocks of the half' },
  0x10: { name: 'RESP0', about: 'put player 0 wherever the TV beam is right now' },
  0x11: { name: 'RESP1', about: 'put player 1 wherever the TV beam is right now' },
  0x12: { name: 'RESM0', about: 'put missile 0 wherever the TV beam is right now' },
  0x13: { name: 'RESM1', about: 'put missile 1 wherever the TV beam is right now' },
  0x14: { name: 'RESBL', about: 'put the ball wherever the TV beam is right now' },
  0x15: { name: 'AUDC0', about: 'sound channel 0: kind of tone' },
  0x16: { name: 'AUDC1', about: 'sound channel 1: kind of tone' },
  0x17: { name: 'AUDF0', about: 'sound channel 0: pitch' },
  0x18: { name: 'AUDF1', about: 'sound channel 1: pitch' },
  0x19: { name: 'AUDV0', about: 'sound channel 0: volume' },
  0x1a: { name: 'AUDV1', about: 'sound channel 1: volume' },
  0x1b: { name: 'GRP0', about: 'the 8 pixels of player 0 for this line' },
  0x1c: { name: 'GRP1', about: 'the 8 pixels of player 1 for this line' },
  0x1d: { name: 'ENAM0', about: 'show or hide missile 0' },
  0x1e: { name: 'ENAM1', about: 'show or hide missile 1' },
  0x1f: { name: 'ENABL', about: 'show or hide the ball' },
  0x20: { name: 'HMP0', about: 'how far to nudge player 0 sideways' },
  0x21: { name: 'HMP1', about: 'how far to nudge player 1 sideways' },
  0x22: { name: 'HMM0', about: 'how far to nudge missile 0 sideways' },
  0x23: { name: 'HMM1', about: 'how far to nudge missile 1 sideways' },
  0x24: { name: 'HMBL', about: 'how far to nudge the ball sideways' },
  0x25: { name: 'VDELP0', about: 'delay player 0 by one line (a trick for smoother or denser drawing)' },
  0x26: { name: 'VDELP1', about: 'delay player 1 by one line' },
  0x27: { name: 'VDELBL', about: 'delay the ball by one line' },
  0x28: { name: 'RESMP0', about: 'lock missile 0 to player 0' },
  0x29: { name: 'RESMP1', about: 'lock missile 1 to player 1' },
  0x2a: { name: 'HMOVE', about: 'apply all the sideways nudges now' },
  0x2b: { name: 'HMCLR', about: 'clear all the sideways nudges' },
  0x2c: { name: 'CXCLR', about: 'clear the collision flags' },
};

/** Video chip registers a program reads, by address (low 4 bits). */
export const TIA_READ: Record<number, Register> = {
  0x0: { name: 'CXM0P', about: 'has missile 0 hit a player?' },
  0x1: { name: 'CXM1P', about: 'has missile 1 hit a player?' },
  0x2: { name: 'CXP0FB', about: 'has player 0 hit the playfield or ball?' },
  0x3: { name: 'CXP1FB', about: 'has player 1 hit the playfield or ball?' },
  0x4: { name: 'CXM0FB', about: 'has missile 0 hit the playfield or ball?' },
  0x5: { name: 'CXM1FB', about: 'has missile 1 hit the playfield or ball?' },
  0x6: { name: 'CXBLPF', about: 'has the ball hit the playfield?' },
  0x7: { name: 'CXPPMM', about: 'have the two players, or the two missiles, hit each other?' },
  0x8: { name: 'INPT0', about: 'paddle 0' },
  0x9: { name: 'INPT1', about: 'paddle 1' },
  0xa: { name: 'INPT2', about: 'paddle 2' },
  0xb: { name: 'INPT3', about: 'paddle 3' },
  0xc: { name: 'INPT4', about: 'fire button, left joystick' },
  0xd: { name: 'INPT5', about: 'fire button, right joystick' },
};

/** Input and timer chip (RIOT) registers, by address. */
export const RIOT: Record<number, Register> = {
  0x280: { name: 'SWCHA', about: 'joystick directions for both players' },
  0x281: { name: 'SWACNT', about: 'set the joystick port as input or output' },
  0x282: { name: 'SWCHB', about: 'console switches: reset, select, colour, difficulty' },
  0x283: { name: 'SWBCNT', about: 'set the console switch port as input or output' },
  0x284: { name: 'INTIM', about: 'read the timer' },
  0x285: { name: 'TIMINT', about: 'has the timer run out?' },
  0x294: { name: 'TIM1T', about: 'start the timer, counting every cycle' },
  0x295: { name: 'TIM8T', about: 'start the timer, counting every 8 cycles' },
  0x296: { name: 'TIM64T', about: 'start the timer, counting every 64 cycles (the usual way to time a frame)' },
  0x297: { name: 'T1024T', about: 'start the timer, counting every 1024 cycles' },
};

export interface Symbol {
  name: string;
  about?: string;
  /** 'tia' | 'riot' | 'ram' | 'rom', for the summary. */
  where: 'tia' | 'riot' | 'ram' | 'rom';
}

/**
 * What lives at an address. The 2600 decodes addresses loosely, so the same
 * chip appears at many addresses; this follows the same rules the console does.
 */
export function lookUp(address: number, writing: boolean): Symbol {
  if (address & 0x1000) return { name: '', where: 'rom' };
  if (address & 0x0080) {
    if (address & 0x0200) {
      let riot: Register | undefined;
      if ((address & 0x04) === 0) {
        // I/O ports: SWCHA, SWACNT, SWCHB, SWBCNT
        riot = RIOT[0x280 | (address & 0x03)];
      } else if (!writing) {
        // Reading the timer / timer flag (A2=1; A0 selects INTIM vs TIMINT)
        riot = RIOT[0x284 | (address & 0x01)];
      } else if (address & 0x10) {
        // Writing timer intervals (A2=1, A4=1): TIM1T, TIM8T, TIM64T, T1024T
        riot = RIOT[0x294 | (address & 0x03)];
      }
      return riot ? { ...riot, where: 'riot' } : { name: `$${hex(address, 4)}`, where: 'riot' };
    }
    return { name: `ram_${hex(0x80 | (address & 0x7f), 2)}`, where: 'ram' };
  }
  const tia = writing ? TIA_WRITE[address & 0x3f] : TIA_READ[address & 0x0f];
  return tia ? { ...tia, where: 'tia' } : { name: `$${hex(address, 2)}`, where: 'tia' };
}

export function hex(value: number, digits: number): string {
  return value.toString(16).toUpperCase().padStart(digits, '0');
}

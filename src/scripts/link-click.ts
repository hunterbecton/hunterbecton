import { playSpec, unlock, type PlayHandle, type Spec } from '@foleyjs/core';

// A soft tap from the same family as the lamp switch, without its spring or rattle.
// The peaks are set so both sound equally loud at the same volume.
// Times are in seconds and frequencies in Hz.
export const linkClick: Spec = [
  { kind: 'noise', at: 0, filter: 'bandpass', f: 3400, f2: null, glide: 0.01, q: 1.1, a: 0.0004, d: 0.009, peak: 0.33, send: 0 },
  { kind: 'noise', at: 0, filter: 'bandpass', f: 1450, f2: null, glide: 0.01, q: 2.2, a: 0.0006, d: 0.016, peak: 0.3, send: 0 },
  { kind: 'tone', at: 0, wave: 'sine', f: 560, f2: 400, glide: 0.02, a: 0.001, d: 0.028, peak: 0.088, send: 0 },
];

// Four glassy notes and a breath of air climb with the light that crosses the email address.
const note = (at: number, f: number, peak: number, d: number): Spec[number] =>
  ({ kind: 'tone', at, wave: 'sine', f, f2: null, glide: 0.01, a: 0.003, d, peak, send: 0.25 });
export const copiedChime: Spec = [
  note(0.05, 1319, 0.05, 0.2),
  note(0.17, 1661, 0.055, 0.22),
  note(0.29, 1976, 0.06, 0.25),
  note(0.42, 2637, 0.06, 0.5),
  note(0.42, 5274, 0.014, 0.26),
  { kind: 'noise', at: 0, filter: 'bandpass', f: 3500, f2: 9000, glide: 0.5, q: 0.9, a: 0.4, d: 0.36, peak: 0.02, send: 0.2 },
];

let sound: PlayHandle | undefined;

export function playLink() {
  try {
    sound = playSpec(linkClick, { id: 'link', volume: 0.68 });
  } catch {
    // Browsers can block Web Audio. The link still works in silence.
  }
}

export function playCopied() {
  try {
    // Sustained notes sound louder than a tap, so this sits lower to stay close to the link sound.
    playSpec(copiedChime, { id: 'copied', volume: 0.27 });
  } catch {
    // The glint still shows that the address was copied.
  }
}

/** Start the audio engine ahead of the sound. */
export function primeLink() {
  try {
    unlock();
  } catch {
    // A browser may only allow audio once the tap is complete.
  }
}

// Going Back to a cached page would otherwise finish a tap that the navigation cut short.
addEventListener('pagehide', () => sound?.stop());

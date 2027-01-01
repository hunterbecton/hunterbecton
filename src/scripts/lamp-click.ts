import type { NoiseLayer, Spec } from '@foleyjs/core';

export function lampClick(powered: boolean, lead = 0): Spec {
  const pitch = powered ? 1 : 0.9;
  const stop = powered ? 0.0031 : 0.0036;

  // A filtered impact. Foley takes time in seconds and frequency in Hz.
  function impact(at: number, f: number, q: number, a: number, d: number, peak: number): NoiseLayer {
    return {
      kind: 'noise', filter: 'bandpass', f: f * pitch, q, at: lead + at, a, d, peak,
      f2: null, glide: 0.01, send: 0,
    };
  }

  return [
    // The spring snaps through, with a little chatter in the first millisecond.
    impact(0, 7100, 1.2, 0.00021, 0.009, 0.37),
    impact(0, 5880, 4, 0.00033, 0.012, 0.36),
    impact(0.00082, 6120, 3, 0.00018, 0.007, 0.31),
    impact(0, 780, 1.5, 0.001, 0.038, 0.042),
    // The rocker hits its stop. The housing resonates briefly as it settles.
    impact(stop, 3750, 2.4, 0.00018, 0.009, 0.11),
    impact(stop, 7200, 1.4, 0.0003, 0.041, 0.035),
    impact(stop, 3290, 9, 0.001, 0.06, 0.035),
    impact(stop, 3780, 11, 0.00024, 0.012, 0.25),
  ];
}

// A timestamp lets the next page resume the same warmup and motion.
export const lampKey = 'lava-lamp-start';

export function lampStart() {
  try {
    const start = Number(sessionStorage.getItem(lampKey));
    return Number.isFinite(start) && start > 0 ? start : 0;
  } catch {
    return 0;
  }
}

export function rememberLamp(on: boolean) {
  try {
    if (on) sessionStorage.setItem(lampKey, String(Date.now()));
    else sessionStorage.removeItem(lampKey);
  } catch {
    // Storage can be blocked. The switch still works on this page.
  }
}

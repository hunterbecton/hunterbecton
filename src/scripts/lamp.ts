import { getAnalyser, playSpec, unlock } from '@foleyjs/core';
import { lampClick } from './lamp-click';
import { lampStart, rememberLamp } from './lamp-session';
import { createLava, warmup, W, H, X, Y, type Point } from './lava';

type Lava = ReturnType<typeof createLava>;
type Draw = ReturnType<Lava['createView']>;

function surface(host: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.ariaHidden = 'true';
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const svg = host.querySelector('svg')!;
  const { width, height } = svg.viewBox.baseVal;
  const logo = new Path2D();
  for (const path of svg.querySelectorAll('path')) {
    // The header shifts the second initial right for legibility.
    logo.addPath(new Path2D(path.getAttribute('d')!), path.transform.baseVal.consolidate()?.matrix);
  }

  // Only the transparent canvas overhangs the SVG.
  canvas.style.left = (-100 * X) / width + '%';
  canvas.style.top = (-100 * Y) / height + '%';
  canvas.style.width = (100 * W) / width + '%';
  canvas.style.height = (100 * H) / height + '%';
  return { host, canvas, ctx, logo, width, height };
}

export function enableLamp(button: HTMLButtonElement) {
  const footer = surface(button);
  if (!footer) return;
  const { canvas, ctx, logo, width, height } = footer;
  const header = surface(document.querySelector<HTMLElement>('header .lamp-mark')!);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active), (prefers-contrast: more)');
  let still = reduced.matches;
  let lamp: Lava | undefined;
  let drawFooter: Draw | undefined, drawHeader: Draw | undefined;
  let visible = false,
    headerVisible = false;
  let frame = 0,
    previous = 0,
    slowFrames = 0;
  let displayScale = 0,
    density = 1;
  let detail: 1 | 2 = 1;
  let cursor: Point | undefined;
  let press: PointerEvent | undefined;
  let dragged = false;
  let showSwitchAfter = 0;
  let powered = false;

  // Keep the small ring during ignition and while pushing wax. Offer the
  // switch again once the pointer rests, without covering the first rise.
  function showRing(delay = 1100) {
    if (button.dataset.cursor) button.dataset.cursor = '';
    showSwitchAfter = Math.max(showSwitchAfter, performance.now() + delay);
  }

  function fit() {
    if (!drawFooter) return;
    const scale = (button.getBoundingClientRect().width * devicePixelRatio) / width;
    if (scale === displayScale) return;
    displayScale = scale;
    // Keep the simulation at or below its usual budget. Only contours
    // need individual samples for each pixel on a high-density display.
    detail = scale > 1.5 ? 2 : 1;
    density = Math.min(1.5, Math.max(0.875, scale) / detail);
    slowFrames = 0;
    request();
  }

  function request() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function paintFooter(render: Draw) {
    // Resize before drawing so a slow device never shows a blank frame.
    if (slowFrames >= 4 && density > 0.625) {
      density = Math.max(0.625, density - 0.25);
      slowFrames = 0;
    }
    const w = Math.round(W * density) * detail;
    const h = Math.round(H * density) * detail;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const start = performance.now();
    render(ctx, detail);
    // Keep the fallback visible until the first frame is ready.
    if (!canvas.parentNode) button.prepend(canvas);
    slowFrames = performance.now() - start > 24 ? slowFrames + 1 : 0;
  }

  function draw(now: number) {
    frame = 0;
    if (!lamp) return;
    const dt = previous ? Math.max(0, (now - previous) / 1000) : 0;
    previous = now;
    const moving = lamp.advance(dt, powered, still);
    if (drawFooter) paintFooter(drawFooter);
    if (header && powered && headerVisible) {
      if (!drawHeader) {
        // The header is at most 48 CSS pixels tall. Keep its grid small.
        header.canvas.width = W * 0.375;
        header.canvas.height = H * 0.375;
        drawHeader = lamp.createView(header.logo);
      }
      drawHeader(header.ctx, 1);
      if (!header.canvas.parentNode) header.host.prepend(header.canvas);
    }
    if (!moving) {
      previous = slowFrames = 0;
      return;
    }
    if (powered && !press && now >= showSwitchAfter && !button.dataset.cursor)
      button.dataset.cursor = 'Turn off';
    request();
  }

  function sync() {
    document.documentElement.toggleAttribute('data-lamp-on', powered);
    const showFooter = visible && !button.disabled;
    const showHeader = powered && headerVisible;
    if (!showFooter && drawFooter) {
      drawFooter = undefined;
      press = cursor = undefined;
      displayScale = slowFrames = 0;
      canvas.remove();
      canvas.width = 0;
    }
    if (!showHeader) header?.canvas.remove();
    if (!powered) drawHeader = undefined;
    // Hold the clock between marks. No frames run while both are offscreen.
    if (!showFooter && !showHeader) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!powered) {
        lamp = undefined;
        previous = 0;
      }
      return;
    }
    lamp ??= createLava(logo);
    if (showFooter) {
      drawFooter ??= lamp.createView();
      fit();
    }
    request();
  }

  // Give Foley's compressor the duration of the press to settle before the
  // first transient. Only a completed switch action actually plays the cue.
  function primeAudio() {
    try {
      unlock();
    } catch {
      // A browser may only allow audio once the click is complete.
    }
  }

  function toggle() {
    powered = !powered;
    rememberLamp(powered);
    button.ariaPressed = String(powered);
    button.toggleAttribute('data-ignition', powered);
    try {
      // Some touch browsers defer audio until release. Only allow extra
      // startup time if the audio context hasn't already had it.
      const age = getAnalyser()?.context.currentTime ?? 0;
      playSpec(lampClick(powered, Math.max(0, 0.035 - age)), { id: 'lamp', volume: 0.68 });
    } catch {
      // Browsers can block Web Audio. The lamp still works in silence.
    }
    press = cursor = undefined;
    if (powered) previous = performance.now();
    if (powered && !still) showRing(warmup * 1000);
    else button.dataset.cursor = powered ? 'Turn off' : 'Turn on';
    sync();
  }

  // Restoring a page or changing display preferences never flips the switch.
  function restore() {
    const startedAt = lampStart();
    still = reduced.matches;
    cancelAnimationFrame(frame);
    frame = previous = slowFrames = showSwitchAfter = 0;
    lamp = cursor = press = undefined;
    drawFooter = drawHeader = undefined;
    displayScale = 0;
    canvas.remove();
    canvas.width = 0;
    button.removeAttribute('data-ignition');
    button.disabled = contrast.matches;
    powered = !button.disabled && startedAt > 0;
    button.ariaPressed = String(powered);
    button.dataset.cursor = button.disabled ? '' : powered ? 'Turn off' : 'Turn on';
    if (powered) {
      lamp = createLava(logo);
      lamp.advance(Math.max(0, Date.now() - startedAt) / 1000, true, still);
    }
    sync();
  }

  function point(event: PointerEvent): Point {
    const box = button.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * width) / box.width,
      y: ((event.clientY - box.top) * height) / box.height,
    };
  }

  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    dragged = false;
    primeAudio();
    if (!powered || still) return;
    press = event;
    cursor = point(event);
    button.setPointerCapture(event.pointerId);
  });

  button.addEventListener('pointermove', event => {
    if (!powered || !lamp || still || !event.isPrimary) return;
    if (press && event.pointerId !== press.pointerId) return;
    if (press && !dragged) {
      if (Math.hypot(press.clientX - event.clientX, press.clientY - event.clientY) < 5) return;
      dragged = true;
    }
    showRing();
    const p = point(event);
    if (cursor) lamp.move(cursor, p, !!press);
    cursor = p;
  });

  function release(event?: PointerEvent) {
    if (!press || (event && event.pointerId !== press.pointerId)) return;
    press = cursor = undefined;
    if (dragged) showRing();
  }
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('pointerleave', () => {
    if (!press) cursor = undefined;
  });
  button.addEventListener('contextmenu', event => event.preventDefault());
  button.addEventListener('click', event => {
    // Captured drags can also produce clicks. Keyboard clicks have detail 0.
    if (dragged && event.detail !== 0) return;
    toggle();
  });
  button.addEventListener('keydown', event => {
    if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) primeAudio();
    if (event.key === 'Escape' && powered) toggle();
  });

  window.addEventListener('blur', () => release());
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      release();
      cancelAnimationFrame(frame);
      previous = frame = 0;
    } else sync();
  });
  contrast.addEventListener('change', restore);
  reduced.addEventListener('change', restore);
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === button) visible = entry.isIntersecting;
      else headerVisible = entry.isIntersecting;
    }
    sync();
  });
  observer.observe(button);
  // Center the glow on the lamp, wherever the layout puts it.
  const glow = document.querySelector<HTMLElement>('#contact .glow')!;
  new ResizeObserver(() => {
    const mark = button.getBoundingClientRect();
    const room = glow.getBoundingClientRect();
    glow.style.setProperty('--x', mark.left + mark.width / 2 - room.left + 'px');
    glow.style.setProperty('--y', mark.top + mark.height / 2 - room.top + 'px');
    glow.style.setProperty('--lamp', mark.width + 'px');
  }).observe(glow);
  if (header) observer.observe(header.host);
  // A different page in this tab may have switched the lamp on or off.
  window.addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
  restore();
}

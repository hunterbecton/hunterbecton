import type { Light } from '../data/projects';
import fragment from './light.frag?raw';

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Text fades over these shares of the screen as it leaves and reaches its resting place. */
const FADE_OUT = 0.18;
const FADE_IN = 0.28;

interface Scene {
  /** Position in the project list. 1.5 is halfway between the second and third. */
  project: number;
  drift: number;
  text: [width: number, height: number];
  textLift: number;
  textOpacity: number;
  leaving: number;
}

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
const ease = (x: number) => x * x * x * (x * (6 * x - 15) + 10);

function channels(hex: string) {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
}

/** Colors blend in OKLab so lime reaches orange through gold instead of brown. */
function toOklab(hex: string) {
  const [r, g, b] = channels(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Returns undefined when the browser can't run the shader. The CSS gradients stay in place. */
export function createRenderer(canvas: HTMLCanvasElement, lights: Light[]) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn('The light could not start.', gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());

  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
    return uniforms.get(name)!;
  };
  const palettes = lights.map(({ colors }) => new Float32Array(colors.flatMap(toOklab)));
  gl.uniform3fv(at('paper'), channels(getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()));

  let phase = 1.7;

  return {
    advance(seconds: number, project: number) {
      phase += seconds * 0.085 * between(lights, project, 'speed');
    },
    draw(scene: Scene, view: { width: number; height: number; density: number; header: number; pointer: [number, number]; grain: number }) {
      const width = Math.round(view.width * view.density);
      const height = Math.round(view.height * view.density);
      if (!width || !height) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);

      const { index, next, blend } = neighbors(lights.length, scene.project);
      gl.uniform2f(at('size'), width, height);
      gl.uniform2f(at('pointer'), ...view.pointer);
      gl.uniform2f(at('text'), ...scene.text);
      gl.uniform1f(at('phase'), phase);
      gl.uniform1f(at('grain'), view.grain);
      gl.uniform1f(at('drift'), scene.drift);
      gl.uniform1f(at('blend'), blend);
      gl.uniform1f(at('textLift'), scene.textLift);
      gl.uniform1f(at('textOpacity'), scene.textOpacity);
      gl.uniform1f(at('headerHeight'), view.header);
      gl.uniform1f(at('leaving'), scene.leaving);
      gl.uniform1f(at('angle'), between(lights, scene.project, 'angle') * (Math.PI / 180));
      for (const name of ['scale', 'stretch', 'swirl', 'repeat', 'softness', 'sheen'] as const) {
        gl.uniform1f(at(name), between(lights, scene.project, name));
      }
      gl.uniform3fv(at('current'), palettes[index]!);
      gl.uniform3fv(at('following'), palettes[next]!);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

function neighbors(count: number, project: number) {
  const index = clamp(Math.floor(project), 0, count - 1);
  return { index, next: Math.min(index + 1, count - 1), blend: project - index };
}

function between(lights: Light[], project: number, name: Exclude<keyof Light, 'colors'>) {
  const { index, next, blend } = neighbors(lights.length, project);
  const from = lights[index]![name];
  const to = lights[next]![name];
  // These two multiply the picture, so even steps need a ratio.
  return name === 'scale' || name === 'stretch' ? from * (to / from) ** blend : mix(from, to, blend);
}

/** Fills a stage with the light and moves it with the page. Each panel in the stage is one project. */
export function startLight(stage: HTMLElement, header: HTMLElement) {
  const canvas = stage.querySelector<HTMLCanvasElement>('.light canvas')!;
  const panels = [...stage.querySelectorAll<HTMLElement>('.panel')].map((panel) => ({
    panel,
    story: panel.querySelector<HTMLElement>('.story')!,
    copy: panel.querySelector<HTMLElement>('.copy')!,
    light: JSON.parse(panel.dataset.settings!) as Light,
    place: Number(panel.dataset.place),
    /** Scroll positions between which this project's text holds still. */
    start: 0,
    end: 0,
    text: [0, 0] as [number, number],
  }));
  const lights = panels.map(({ light }) => light);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let renderer = createRenderer(canvas, lights);
  if (!renderer) return;

  let width = 0;
  let height = 0;
  let headerShare = 0;
  /** Drops below 1 on devices that can't draw every frame in time. */
  let quality = 1;
  let shown = 0;
  let previous = 0;
  let slowFrames = 0;
  let request = 0;
  let visible = true;
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };

  const density = () => Math.min(devicePixelRatio, 1.5) * quality;

  function measure() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const bar = header.firstElementChild as HTMLElement;
    const headerInset = parseFloat(getComputedStyle(header).paddingTop);
    headerShare = (headerInset * 2 + bar.offsetHeight) / height;
    for (const project of panels) {
      const { panel, story, copy } = project;
      const inset = parseFloat(getComputedStyle(story).top);
      // Pages scroll by whole pixels, so round outward or the text rests just short of fully shown.
      project.start = Math.floor(panel.offsetTop + parseFloat(getComputedStyle(panel).paddingTop) - inset);
      project.end = Math.ceil(panel.offsetTop + panel.offsetHeight - story.offsetHeight - inset);
      project.text = [(copy.offsetLeft + copy.offsetWidth) / width, (height - inset - copy.offsetTop) / height];
    }
  }

  /** Where the page is among the projects at a scroll position. */
  function progress(y: number) {
    const index = Math.max(0, panels.findLastIndex(({ start }) => start <= y));
    const { panel, place, start, end } = panels[index]!;
    const next = panels[index + 1];
    const project = next ? index + ease(clamp((y - end) / (next.start - end))) : index;
    return { project, drift: 0.5 + place + (y - start) / (next ? next.start - start : panel.offsetHeight) };
  }

  function showText() {
    for (const { copy } of panels) copy.removeAttribute('style');
  }

  function drawStills() {
    for (const [index, { panel, place, text }] of panels.entries()) {
      renderer!.draw(
        { project: index, drift: place + 0.5, text, textLift: 0, textOpacity: 1, leaving: 0 },
        { width, height, density: density(), header: headerShare, pointer: [0, 0], grain: 0 },
      );
      let picture = panel.querySelector('canvas');
      if (!picture) {
        picture = document.createElement('canvas');
        picture.ariaHidden = 'true';
        panel.prepend(picture);
      }
      picture.width = canvas.width;
      picture.height = canvas.height;
      picture.getContext('2d')!.drawImage(canvas, 0, 0);
    }
  }

  function frame(now: number) {
    request = requestAnimationFrame(frame);
    // Use the restored scroll position directly on the first frame.
    const y = scrollY;
    if (!previous) shown = y;
    const elapsed = previous ? now - previous : 16;
    const seconds = Math.min(0.05, elapsed / 1000);
    previous = now;

    // Lower the resolution if this device can't keep up.
    slowFrames = elapsed > 24 && elapsed < 200 ? slowFrames + 1 : Math.max(0, slowFrames - 0.5);
    if (slowFrames > 24 && quality > 0.5) {
      quality *= 0.82;
      slowFrames = 0;
    }

    shown += (y - shown) * (1 - Math.exp(-seconds * 14));
    pointer.x += (pointer.toX - pointer.x) * (1 - Math.exp(-seconds * 4));
    pointer.y += (pointer.toY - pointer.y) * (1 - Math.exp(-seconds * 4));

    const scene: Scene = {
      ...progress(shown),
      text: [1, 1],
      textLift: 0,
      textOpacity: 0,
      leaving: clamp((y - (stage.offsetHeight - height)) / height),
    };
    for (const [index, { copy, start, end, text }] of panels.entries()) {
      const early = index ? Math.max(0, start - y) / height : 0;
      const late = index < panels.length - 1 ? Math.max(0, y - end) / height : 0;
      const opacity = 1 - clamp(early / FADE_IN + late / FADE_OUT);
      copy.style.opacity = String(opacity);
      copy.style.pointerEvents = opacity < 0.5 ? 'none' : '';
      if (opacity > 0) Object.assign(scene, { text, textLift: late - early, textOpacity: opacity });
    }

    renderer!.advance(seconds, scene.project);
    renderer!.draw(scene, { width, height, density: density(), header: headerShare, pointer: [pointer.x, pointer.y], grain: (now / 1000) % 1 });
    stage.dataset.light = 'moving';
  }

  /** Draw every frame while the light is on screen, or once per project when the visitor prefers less motion. */
  function update() {
    cancelAnimationFrame(request);
    request = 0;
    previous = 0;
    if (!renderer) return;
    measure();
    if (still.matches) {
      showText();
      drawStills();
      stage.dataset.light = 'still';
    } else if (visible && !document.hidden) {
      request = requestAnimationFrame(frame);
    }
  }

  new ResizeObserver(update).observe(canvas);
  // Keep the shaded area behind the text in step with the local editor.
  if (import.meta.env.DEV) {
    const copySize = new ResizeObserver(update);
    for (const { copy } of panels) copySize.observe(copy);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry!.isIntersecting;
    if (!still.matches) update();
  }).observe(stage);
  document.addEventListener('visibilitychange', update);
  document.fonts.ready.then(update);
  still.addEventListener('change', update);

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    renderer = undefined;
    cancelAnimationFrame(request);
    delete stage.dataset.light;
    showText();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(canvas, lights);
    update();
  });

  stage.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    pointer.toX = event.clientX / innerWidth - 0.65;
    pointer.toY = 0.5 - event.clientY / innerHeight;
  });

  // Tab can land on text that is still faded out. Bring its project to rest.
  for (const project of panels) {
    project.copy.addEventListener('focusin', () => {
      if (!still.matches && project.copy.querySelector(':focus-visible')) scrollTo({ top: project.start });
    });
  }
}

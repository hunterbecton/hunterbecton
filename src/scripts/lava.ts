/** Positions are in the large logo's 356 x 296 viewBox. The extra margin is for rising wax. */
export const W = 560,
  H = 408,
  X = 102,
  Y = 56;
export interface Point {
  x: number;
  y: number;
}
type Vent = [x: number, y: number, nx: number, ny: number];
export const warmup = 2.5;
const initialPhase = 7.46 - warmup;
const { sin, cos, PI, abs, min, max } = Math;
const clamp = (v: number) => min(1, max(0, v));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const spill = 0.8;

// Two passes over the alpha mask give distances in viewBox units, on either side of the ink.
function distanceTo(silhouette: ImageData, inside: boolean) {
  const { width: w, height: h } = silhouette;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < dist.length; i++) {
    const opaque = silhouette.data[4 * i + 3] > 127;
    dist[i] = opaque === inside ? 0 : 999;
  }
  for (let i = w + 1; i < w * h - 1; i++)
    dist[i] = min(
      dist[i],
      dist[i - 1] + 1,
      dist[i - w] + 1,
      dist[i - w - 1] + Math.SQRT2,
      dist[i - w + 1] + Math.SQRT2
    );
  for (let i = w * (h - 1) - 2; i > 0; i--)
    dist[i] = min(
      dist[i],
      dist[i + 1] + 1,
      dist[i + w] + 1,
      dist[i + w - 1] + Math.SQRT2,
      dist[i + w + 1] + Math.SQRT2
    );
  return dist;
}
// The outline gives way where the wax pushes against it. Leave room for the
// letter spacing by measuring how much open space surrounds each edge.
function lampWalls(logo: Path2D) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(X, Y);
  ctx.fill(logo, 'evenodd');
  const silhouette = ctx.getImageData(0, 0, W, H);
  canvas.width = 0;
  const dist = distanceTo(silhouette, true);
  const inside = distanceTo(silhouette, false);
  const area = new Uint32Array(W * H);
  const signed = new Float32Array(W * H);
  for (let row = 0; row < H; row++) {
    let ink = 0;
    for (let i = row * W; i < (row + 1) * W; i++) {
      if (inside[i]) ink++;
      area[i] = ink + (row ? area[i - W] : 0);
      const alpha = silhouette.data[4 * i + 3] / 255;
      signed[i] = alpha > 0 && alpha < 1 ? 0.5 - alpha : inside[i] ? 0.5 - inside[i] : dist[i] - 0.5;
    }
  }
  const room = new Float32Array(W * H);
  const r = 33;
  for (let row = r; row < H - r; row++) {
    for (let col = r; col < W - r; col++) {
      const i = row * W + col;
      if (abs(signed[i]) > 32) continue;
      const a = i - W * r,
        b = i + W * r;
      const filled = area[b + r] - area[b - r] - area[a + r] + area[a - r];
      // Compensate for how far the sample is from the contour.
      const coverage = filled / (4 * r * r) + signed[i] / (2 * r);
      // The pointed end of the b needs extra clearance from the h even
      // though it has open space below it.
      const dx = col - X - 206,
        dy = row - Y - 292;
      const tip = smooth((dx * dx + dy * dy - 100) / 1024);
      room[i] = min(tip, smooth((0.64 - coverage) / 0.2));
    }
  }
  // Filter the raster steps out of the contour before applying pressure.
  for (const channel of [signed, room]) {
    const tmp = new Float32Array(channel.length);
    for (let i = 2; i < tmp.length - 2; i++)
      tmp[i] =
        (channel[i - 2] + 4 * channel[i - 1] + 6 * channel[i] + 4 * channel[i + 1] + channel[i + 2]) / 16;
    for (let i = 2 * W; i < tmp.length - 2 * W; i++)
      channel[i] = (tmp[i - 2 * W] + 4 * tmp[i - W] + 6 * tmp[i] + 4 * tmp[i + W] + tmp[i + 2 * W]) / 16;
  }
  // Only release a drop within reach of the brush. Sample normals along
  // open edges where the drop can rise without crossing the lettering.
  const rim: Vent[] = [];
  for (let row = r; row < H - r; row += 2) {
    for (let col = r; col < W - r; col += 2) {
      const i = row * W + col;
      if (abs(signed[i]) > 1.6 || room[i] < 0.55) continue;
      const x = col - X,
        y = row - Y;
      const dx = signed[i + 4] - signed[i - 4],
        dy = signed[i + 4 * W] - signed[i - 4 * W];
      const length = Math.hypot(dx, dy);
      const nx = dx / length,
        ny = dy / length;
      if ((x < 65 && nx < -0.45) || (x > 284 && nx > 0.45) || (y < 46 && ny < -0.65 && abs(x - 146) > 26)) {
        rim.push([x, y, nx, ny]);
      }
    }
  }
  return { signed, room, rim };
}

export function createLava(logo: Path2D) {
  // A restored lamp may only need the header until the visitor scrolls.
  let outline: ReturnType<typeof lampWalls> | undefined;
  const footerOutline = () => (outline ??= lampWalls(logo));
  // The bulb dims almost instantly. Wax loses buoyancy more slowly, and
  // the current keeps moving forwards even while the blobs sink.
  let temperature = 0,
    bulb = 0,
    elapsed = 0;
  let time = initialPhase;

  // Each blob lifts out of its own pool, then eases into the steady orbit.
  // Orbit center, travel, radius, speed, phase, delay and duration in seconds,
  // then an optional horizontal bend to pass around the opening in the b.
  const bodies = [
    [55, 171, 13, 81, 36, 0.45, 0.81, 0.62, 1.65],
    [84, 113, 24, 64, 17, 0.65, 3.5, 0.44, 1.4],
    [113, 58, 24, 54, 25, 0.5, 2.45, 0.95, 1.43],
    [147, 189, 10, 58, 29, 0.44, 5.23, 0.37, 1.5],
    [181, 199, 15, 65, 13, 0.58, 1.8, 0.84, 1.32],
    [213, 111, 15, 80, 33, 0.39, 3.56, 0.78, 1.64],
    [249, 213, 36, 42, 21, 0.47, 1.3, 1.03, 1.25],
    [284, 149, 29, 65, 30, 0.38, 0.35, 0.54, 1.42, 28],
    [320, 177, 16, 52, 19, 0.6, 4.2, 1.13, 1.36],
    [132, 241, 19, 35, 18, 0.71, 3.73, 0.98, 1.27],
    [217, 55, 30, 27, 13, 0.71, 5.6, 0.49, 1.59, -45],
    [50, 151, 24, 78, 11, 0.68, 3.2, 0.3, 1.12],
  ].map(([cx, cy, ax, ay, r, rate, p, delay, duration, bend = 0]) => ({
    bend,
    delay,
    duration,
    cx,
    cy,
    ax,
    ay,
    r,
    rate,
    p,
    px: cx,
    py: cy,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
  }));

  // The displacement grid gives an immediate smear. Individual blobs keep their momentum on release.
  const step = 10,
    columns = W / step + 2,
    rows = Math.ceil(H / step) + 2;
  const driftX = new Float32Array(columns * rows),
    driftY = new Float32Array(columns * rows);
  let resting = true;
  function move(a: Point, b: Point, dragging: boolean) {
    if (dragging && temperature > 0.85) releaseDrop(b);
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    if (len < 0.1 || len > 185) return;
    const width = dragging ? 86 : 65;
    for (const body of bodies) {
      const radius = body.r + width * 0.85;
      const u = (body.px - b.x) / radius,
        v = (body.py - b.y) / radius;
      const force = max(0, 1 - u * u - v * v) * (dragging ? 2.65 : 1.4);
      body.vx += force * (dx + u * len * 0.62);
      body.vy += force * (dy + v * len * 0.62);
    }
    const count = Math.ceil(len / 12);
    for (let n = 1; n <= count; n++) {
      const px = mix(a.x, b.x, n / count) + X,
        py = mix(a.y, b.y, n / count) + Y;
      for (let y = max(0, Math.floor((py - width) / step)); y <= min(rows - 1, (py + width) / step); y++) {
        for (
          let x = max(0, Math.floor((px - width) / step));
          x <= min(columns - 1, (px + width) / step);
          x++
        ) {
          const u = (x * step - px) / width,
            v = (y * step - py) / width;
          const k = 1 - u * u - v * v;
          if (k <= 0) continue;
          const i = x + y * columns,
            w = (k * k * (dragging ? 0.92 : 0.46)) / count;
          const vx = driftX[i] + w * (dx + u * len * 0.72),
            vy = driftY[i] + w * (dy + v * len * 0.72);
          const maxD = dragging ? 58 : 34,
            damping = min(1, maxD / Math.hypot(vx, vy));
          driftX[i] = vx * damping;
          driftY[i] = vy * damping;
        }
      }
    }
    resting = false;
  }
  function drift(field: Float32Array, x: number, y: number) {
    if (resting) return 0;
    const col = (x + X) / step,
      row = (y + Y) / step;
    const ix = Math.floor(col),
      iy = Math.floor(row);
    if (ix < 0 || ix >= columns - 1 || iy < 0 || iy >= rows - 1) return 0;
    const i = ix + iy * columns;
    return mix(
      mix(field[i], field[i + 1], col - ix),
      mix(field[i + columns], field[i + columns + 1], col - ix),
      row - iy
    );
  }
  function settle(dt: number) {
    for (const body of bodies) {
      body.vx = (body.vx - 8 * body.x * dt) * Math.exp(-4.3 * dt);
      body.vy = (body.vy - 8 * body.y * dt) * Math.exp(-4.3 * dt);
      body.x += dt * body.vx;
      body.y += dt * body.vy;
      const limit = min(1, 51 / Math.hypot(body.x, body.y));
      body.x *= limit;
      body.y *= limit;
    }
    if (resting) return;
    const fade = Math.exp(-dt * 2.8);
    let peak = 0;
    for (let i = 0; i < driftX.length; i++) {
      driftX[i] *= fade;
      driftY[i] *= fade;
      peak = max(peak, abs(driftX[i]), abs(driftY[i]));
    }
    resting = peak < 0.035;
  }

  let lastVent: Vent | undefined;
  let lastSent = -1;
  const spurts: { origin: Vent; born: number; size: number }[] = [];

  function releaseDrop(p: Point) {
    if (time - lastSent < 0.42) return;
    const distance = ([x, y]: Vent) => (x - p.x) ** 2 + (y - p.y) ** 2;
    if (lastVent && time - lastSent < 1.5 && distance(lastVent) < 58 ** 2) return;
    let near = 30 ** 2;
    let origin: Vent | undefined;
    for (const vent of footerOutline().rim) {
      const d = distance(vent);
      if (d < near) {
        near = d;
        origin = vent;
      }
    }
    if (!origin) return;
    lastVent = origin;
    lastSent = time;
    spurts.push({ origin, born: time, size: 14 + Math.random() * 13 });
  }

  // Update the shared clock and gesture state once, even when both marks are visible.
  function advance(dt: number, powered: boolean, still: boolean) {
    if (still) {
      temperature = powered ? warmup : 0;
      bulb = powered ? 1 : 0;
      elapsed = powered ? 8 : 0;
    } else {
      temperature = max(0, min(warmup, temperature + dt * (powered ? 1 : -1.9)));
      bulb = clamp(bulb + dt * (powered ? 1 / 0.24 : -1 / 0.32));
      elapsed += dt;
    }
    const settled = !powered && temperature === 0 && bulb === 0;
    if (settled) {
      elapsed = 0;
      spurts.length = 0;
      lastSent = -1;
      lastVent = undefined;
      driftX.fill(0);
      driftY.fill(0);
      resting = true;
      for (const body of bodies) body.x = body.y = body.vx = body.vy = 0;
    }
    time = initialPhase + elapsed;
    while (spurts.length && time - spurts[0].born >= 4.35) spurts.shift();
    settle(min(dt, 0.06));
    return !still && !settled;
  }

  // Each mark has its own letter spacing and pixel grid.
  function createView(alternate?: Path2D) {
    const mask = alternate ? lampWalls(alternate) : footerOutline();
    let density: number, ww: number, wh: number, waxFrame: ImageData;
    let pixels: Uint32Array;
    let waxDist: Float32Array, surfaceDist: Float32Array, wall: Float32Array, freedom: Float32Array;
    let grain: Float32Array, wave: Float32Array;

    function resize(width: number, height: number, detail: 1 | 2) {
      ww = width / detail;
      wh = height / detail;
      density = ww / W;
      const d = density;
      waxFrame = new ImageData(width, height);
      pixels = new Uint32Array(waxFrame.data.buffer);
      grain = new Float32Array(ww * wh);
      for (let i = 0; i < grain.length; i++) grain[i] = (Math.random() - 0.5) * (detail === 2 ? 9 : 13) * d;
      // Split the two lighting waves into column and row terms so only
      // the row phases need trigonometry while the lamp is moving.
      wave = new Float32Array(ww * 4);
      for (let col = 0; col < ww; col++) {
        const x = col / d - X;
        wave[4 * col] = sin(x * 0.023);
        wave[4 * col + 1] = cos(x * 0.023);
        wave[4 * col + 2] = cos(x * 0.012);
        wave[4 * col + 3] = sin(x * 0.012);
      }
      waxDist = new Float32Array(ww * wh);
      surfaceDist = new Float32Array(ww * wh);
      wall = new Float32Array(ww * wh);
      freedom = new Float32Array(ww * wh);
      const { signed, room } = mask;
      // Sample across a small area so the rim stays smooth between pixels.
      for (let row = 0; row < wh; row++) {
        const y = min(H - 4, max(2, (row + 0.5) / d - 0.5));
        const v = y % 1;
        for (let col = 0; col < ww; col++) {
          const x = min(W - 4, max(2, (col + 0.5) / d - 0.5));
          const u = x % 1;
          const i = row * ww + col,
            j = Math.floor(y) * W + Math.floor(x);
          wall[i] = mix(mix(signed[j], signed[j + 1], u), mix(signed[j + W], signed[j + W + 1], u), v);
          freedom[i] = mix(mix(room[j], room[j + 1], u), mix(room[j + W], room[j + W + 1], u), v);
        }
      }
    }

    function pool(x: number, y: number, rx: number, ry: number, soft = 24, data = waxDist) {
      const scale = min(rx, ry),
        width = ww,
        d = density;
      const radius = 1 + 36 / scale,
        hx = rx * d,
        hy = ry * d;
      const cx = (X + x) * d,
        cy = (Y + y) * d;
      const top = max(0, Math.floor(cy - hy * radius)),
        bottom = min(wh, cy + hy * radius);
      for (let row = top; row < bottom; row++) {
        const v = (row - cy) / hy;
        const span = hx * Math.sqrt(max(0, radius * radius - v * v));
        const left = max(0, Math.floor(cx - span)),
          right = min(width, cx + span);
        for (let col = left; col < right; col++) {
          const u = (col - cx) / hx,
            i = col + row * width;
          const squared = u * u + v * v;
          const distance = squared < 1 ? (squared - 1) * 0.5 * scale : (Math.sqrt(squared) - 1) * scale;
          const gap = data[i] - distance;
          if (gap >= soft) data[i] = distance;
          else if (gap > -soft) data[i] -= ((soft + gap) * (soft + gap)) / (4 * soft);
        }
      }
    }

    // Each drop and the wax below it share a surface until the neck pinches off.
    function rise(origin: Vent, index: number, u: number, r: number, active = false) {
      const [x0, y0, nx, ny] = origin;
      const s = spill;
      const lift = smooth((u - 0.14) / 0.92);
      const stretch = smooth(u / 0.44);
      const dist =
        (!active ? -19 + (r + 92) * stretch : -6 + (r + 33) * stretch) + sin(11 * u + index) * 8 * lift;
      let x = x0 + nx * dist * s + sin(index + u * 13) * 8 * lift;
      let y = y0 + ny * dist * s - (y0 + 48) * lift;
      const swell = clamp(u * 8) * smooth((1 - u) / 0.22) * smooth((y + 50) / 37);
      const size = r * swell * s * smooth(temperature / 1.5);
      if (size < 0.25) return;
      const dx = drift(driftX, x, y),
        dy = drift(driftY, x, y);
      x += dx * 0.69;
      y += dy * 0.69;
      x = max(-X + size * 1.2, min(W - X - size * 1.2, x));
      y = max(-Y + size * 1.2, min(H - Y - size * 1.2, y));
      const ratio = 0.96 + 0.1 * sin(19 * u + index) - 0.17 * sin(PI * stretch);
      const rx = size * ratio,
        ry = size * (1.96 - ratio);

      pool(x, y, rx, ry, 33 * s, surfaceDist);
    }

    function drops() {
      // Start each stream at the foot of a letter, so there are no drops in
      // midair when the bulb comes on.
      const left: Vent = [16, 240, -1, 0.06];
      const right: Vent = [322, 242, 1, 0.04];
      const cycle = (side: Vent, index: number, wait: number, period: number, radius: number) => {
        if (elapsed >= wait) rise(side, index, ((elapsed - wait) / period) % 1, radius);
      };
      cycle(left, 0, 0.78, 9.4, 23);
      cycle(left, 1, 6.14, 9.4, 12);
      cycle(right, 6, 1.54, 10.6, 27);
      cycle(right, 7, 7, 10.6, 17);
      const t = time;
      for (const drop of spurts) rise(drop.origin, drop.born, (t - drop.born) / 4.35, drop.size, true);
    }

    function wax(t: number) {
      waxDist.fill(45);
      // Flat, heavy wax swells as the light hits it. The reservoirs recede as
      // the blobs stretch upwards, leaving the usual three pools at the base.
      const drain = smooth((temperature - 0.4) / 1.6);
      const swell = 8 * sin(PI * smooth(temperature / 1.2));
      const depth = mix(44, 32, drain) + swell;
      // Low humps of cooled wax melt into the pools as the bulb warms.
      const solid = 1 - smooth(temperature / 0.85);
      if (solid > 0.02) {
        pool(42, 227, 23 * solid, 21 * solid, 14);
        pool(140, 248, 25 * solid, 27 * solid, 16);
        pool(176, 248, 19 * solid, 15 * solid, 13);
        pool(287, 246, 24 * solid, 27 * solid, 14);
      }
      pool(
        52 + 12 * sin(t * 0.51) * drain,
        mix(260, 244 + 12 * sin(t * 0.6), drain),
        mix(63, 47, drain),
        depth
      );
      pool(
        159 + 7 * cos(t * 0.7) * drain,
        mix(283, 273 + 7 * sin(t * 0.39), drain),
        mix(71, 53, drain),
        depth
      );
      pool(
        272 + 15 * sin(t * 0.5) * drain,
        mix(280, 256 + 12 * cos(t * 0.48), drain),
        mix(87, 63, drain),
        depth
      );

      // The first column climbs the stem of the b and spreads under its crown.
      const lift = smooth((temperature - 0.32) / (warmup - 0.32));
      const crown = smooth((lift - 0.77) / 0.23);
      pool(
        mix(237, 194 + 25 * sin(t * 0.37), lift) - 27 * sin(PI * lift),
        mix(279, 18 + 10 * cos(t * 0.41), lift),
        mix(24, 63, crown),
        30 + 15 * sin(PI * lift)
      );
      for (const body of bodies) {
        const { cx, cy, ax, ay, r, rate, p, delay, duration } = body;
        const v = t * rate + p;
        const rise = smooth((temperature - delay) / duration);
        const baseX = cx < 120 ? 53 : cx < 180 ? 152 : 267;
        const baseY = cx < 120 ? 244 : 270;
        const x = cx + ax * sin(v * 0.81 + p);
        const y = cy + ay * cos(v);
        const stretch = sin(PI * rise);
        const k = 1 + 0.14 * cos(2 * v + 0.3) - 0.22 * stretch;
        body.px = mix(baseX, x, rise) + body.bend * stretch + body.x;
        body.py = mix(baseY, y, rise) + body.y;
        // Start submerged. Slightly stagger the split from the pool.
        const radius = r * (0.42 + 0.58 * smooth(rise / 0.35));
        pool(body.px, body.py, radius * k, (radius * 1.06) / k, 18);
      }
    }

    const shiftX = new Float32Array(columns),
      shiftY = new Float32Array(columns);
    function displace() {
      const give = spill * smooth((temperature - 0.3) / 1.45);
      const w = ww,
        h = wh,
        scale = density,
        distances = waxDist;
      // Advect the wax before applying the wall, so the same swipe bends the
      // wax and the contour. A soft intersection rounds off confined lobes.
      const surface = surfaceDist;
      const gridScale = 1 / (scale * step);
      for (let row = 0; row < h; row++) {
        // Interpolate the pointer displacement vertically once per scanline.
        if (!resting) {
          const y = row * gridScale;
          const top = Math.floor(y);
          for (let k = 0; k < columns; k++) {
            const j = top * columns + k;
            shiftX[k] = mix(driftX[j], driftX[j + columns], y - top) * 0.72 * scale;
            shiftY[k] = mix(driftY[j], driftY[j + columns], y - top) * 0.72 * scale;
          }
        }
        for (let col = 0; col < w; col++) {
          const i = row * w + col;
          const edge = wall[i];
          if (edge > 46) {
            surface[i] = 45;
            continue;
          }
          let d = distances[i];
          const x = col * gridScale;
          const k = Math.floor(x);
          if (!resting && (shiftX[k] || shiftX[k + 1] || shiftY[k] || shiftY[k + 1])) {
            const u = max(0, min(w - 2, col - mix(shiftX[k], shiftX[k + 1], x - k)));
            const v = max(0, min(h - 2, row - mix(shiftY[k], shiftY[k + 1], x - k)));
            const left = Math.floor(u),
              top = Math.floor(v),
              q = left + top * w;
            d = mix(
              mix(distances[q], distances[q + 1], u - left),
              mix(distances[q + w], distances[q + w + 1], u - left),
              v - top
            );
          }
          const flex = freedom[i] * give;
          const reach = flex ? flex * (5 + 24 * smooth((6 - d - 0.36 * max(0, edge)) / 25)) : 0;
          const limit = edge + 4 - reach;
          const overlap = max(0, 12 - abs(d - limit));
          surface[i] = max(d, limit) + (overlap * overlap) / 48;
        }
      }
    }
    function shade(t: number, detail: 1 | 2) {
      const w = ww,
        h = wh,
        scale = density,
        surface = surfaceDist;
      const data = waxFrame.data;
      const output = waxFrame.width;
      const resolution = scale * detail;
      const band = 1.25 / scale;
      pixels.fill(0);
      const filament = smooth(bulb);
      const lit = smooth(temperature / 1.45);
      const flare = (1 - smooth((temperature - 0.35) / 1.2)) * filament;
      const cold = 1 - filament;
      // The interior sees one broad light. Only the curved edge reflects a
      // glint, sampled a few pixels up and to the left along the surface.
      const stride = Math.round(4 * scale) * w;
      const glint = stride + Math.round(2 * scale);
      for (let row = 0; row < h; row++) {
        const y = row / scale - Y;
        const heat = clamp((y + 18) / 335),
          center = sin(heat * 3.1);
        // The bulb lights the floor first. Heat spreads through the logo
        // independently of the buoyancy that carries the wax upwards.
        const floor = smooth((y - 134) / 145);
        const power = mix(lit, 1, floor * filament);
        const lightAtBase = flare * floor;
        const baseR = 56 + heat * 85 + center * 12;
        const baseB = 72 - 28 * heat + 35 * center;
        const phaseA = 0.5 * t - y * 0.03;
        const phaseB = y * 0.054 - 0.32 * t;
        const cosA = 0.15 * cos(phaseA),
          sinA = 0.15 * sin(phaseA);
        const cosB = 0.11 * cos(phaseB),
          sinB = 0.11 * sin(phaseB);
        for (let col = 0; col < w; col++) {
          const i = row * w + col;
          const d = surface[i];
          const edge = wall[i];
          if (min(d, edge) > band) continue;
          const start = (row * output + col) * detail;
          const noise = grain[i];

          // Shade the logo and the wax once per cell. Only cells which
          // straddle the contour need both colors.
          let red = 0,
            green = 0,
            blue = 0;
          if (d >= -band) {
            const glow = 1 / (1 + 0.003 * d * d);
            red = (baseR + 82 * glow) * (0.55 + 0.45 * power) + 52 * lightAtBase + noise;
            green = 13 + heat * 4 + glow * 9 + 36 * lightAtBase + noise;
            blue = (baseB - 24 * glow) * (0.52 + 0.48 * power) + noise;
            if (cold) {
              const base = 35 + 14 * (1 - heat) + noise * 0.37;
              red = mix(red, base + (3 + 12 * lit) * glow, cold);
              green = mix(green, base - 2, cold);
              blue = mix(blue, base + 3, cold);
            }
          }
          let waxR = 0,
            waxG = 0,
            waxB = 0;
          if (d <= band) {
            const k = 4 * col;
            const light =
              0.31 +
              heat * 0.29 +
              wave[k] * cosA +
              wave[k + 1] * sinA +
              wave[k + 2] * cosB -
              wave[k + 3] * sinB;
            const rim = 1 / (1 + 0.61 * d * d);
            const reflection = i > glint ? clamp((surface[i - glint] - d) / 4.5) : 0;
            const highlight = (reflection * reflection * reflection) / (1 + 0.31 * (d + 3.2) ** 2);
            const slope =
              i >= stride && i + stride < surface.length ? surface[i + stride] - surface[i - stride] : 0;
            const diffuse = clamp(slope * 0.085 + 0.5);
            waxR = 255 - abs(noise);
            waxG =
              noise + 29 + 163 * light + 73 * rim + 81 * highlight + 65 * (diffuse - 0.37) + 85 * lightAtBase;
            waxB = 11 + noise + 27 * light + 43 * rim + 72 * highlight + 69 * lightAtBase;
            if (cold) {
              const wax = clamp((-d + 1) / 19);
              const up = clamp(0.5 - slope * 0.065);
              const sheen = (7 + 32 * up ** 4) / (1 + 0.28 * (d + 3.6) ** 2);
              const shade = 30 + 13 * wax + 11 * up + noise * 0.55 + sheen;
              waxR = mix(waxR, shade + 16 + 6 * wax + 65 * lit, cold);
              waxG = mix(waxG, shade, cold);
              waxB = mix(waxB, shade + 3 - 10 * lit, cold);
            }
          }
          if (d < -band || (d > band && edge < -band)) {
            const off = start * 4;
            data[off] = d < 0 ? waxR : red;
            data[off + 1] = d < 0 ? waxG : green;
            data[off + 2] = d < 0 ? waxB : blue;
            data[off + 3] = 255;
            if (detail === 2) {
              pixels[start + 1] = pixels[start + output] = pixels[start + output + 1] = pixels[start];
            }
            continue;
          }

          // A quarter-cell offset from the center gives the four display
          // samples. Normalize coverage where merging blobs flatten the field.
          const dx = (surface[i + 1] - surface[i - 1]) / 8;
          const dy = (surface[i + w] - surface[i - w]) / 8;
          const wx = (wall[i + 1] - wall[i - 1]) / 8;
          const wy = (wall[i + w] - wall[i - w]) / 8;
          const sharpness = resolution / max(0.4, 4 * scale * Math.sqrt(dx * dx + dy * dy));
          for (let j = 0; j < detail * detail; j++) {
            const dist = detail === 1 ? d : d + (j & 1 ? dx : -dx) + (j < 2 ? -dy : dy);
            const boundary = detail === 1 ? edge : edge + (j & 1 ? wx : -wx) + (j < 2 ? -wy : wy);
            const coverage = clamp(0.5 - dist * sharpness);
            const opacity = max(coverage, clamp(0.5 - boundary * resolution));
            if (!opacity) continue;
            // Escaping wax has no logo behind it. Apply coverage just once.
            const a = coverage / opacity;
            const off = 4 * (start + (j & 1) + (j < 2 ? 0 : output));
            data[off] = mix(red, waxR, a);
            data[off + 1] = mix(green, waxG, a);
            data[off + 2] = mix(blue, waxB, a);
            data[off + 3] = 255 * opacity;
          }
        }
      }
    }

    return function draw(ctx: CanvasRenderingContext2D, detail: 1 | 2) {
      const { width, height } = ctx.canvas;
      if (width !== waxFrame?.width || height !== waxFrame.height || ww * detail !== width)
        resize(width, height, detail);
      wax(time);
      displace();
      drops();
      shade(time, detail);
      ctx.putImageData(waxFrame, 0, 0);
    };
  }

  return { advance, createView, move };
}

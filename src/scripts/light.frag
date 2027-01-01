#version 300 es
precision highp float;

in vec2 uv;
out vec4 color;

uniform vec2 size;
uniform vec2 pointer;
uniform float phase;
uniform float grain;
// How far the page has scrolled, in projects.
uniform float drift;

uniform float scale;
uniform float stretch;
uniform float angle;
uniform float swirl;
uniform float repeat;
uniform float softness;
uniform float sheen;

// Five colors each for two neighboring projects, darkest to lightest, in OKLab.
uniform vec3 current[5];
uniform vec3 following[5];
uniform float blend;

// Width and height of the text block as a share of the screen, measured from the bottom left.
uniform vec2 text;
uniform float textLift;
uniform float textOpacity;
uniform float headerHeight;
// 0 while the light is pinned, 1 once it has scrolled away.
uniform float leaving;
uniform vec3 paper;

float hash(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * 0.1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}

vec3 toLinear(vec3 lab) {
  vec3 lms = vec3(
    lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z,
    lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z,
    lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z
  );
  lms *= lms * lms;
  return max(vec3(
    4.0767416621 * lms.x - 3.3077115913 * lms.y + 0.2309699292 * lms.z,
    -1.2684380046 * lms.x + 2.6097574011 * lms.y - 0.3413193965 * lms.z,
    -0.0041960863 * lms.x - 0.7034186147 * lms.y + 1.7076147010 * lms.z
  ), 0.0);
}

vec3 toScreen(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  // Step back on tall screens so a phone shows more than one fold.
  float zoom = mix(3.1, 2.1, smoothstep(0.6, 1.2, size.x / size.y));
  vec2 p = (uv - 0.5) * vec2(size.x / size.y, 1.0) * zoom + pointer * 0.05;
  float c = cos(angle), s = sin(angle);
  p = mat2(c, -s, s, c) * p;
  p *= vec2(1.0 / stretch, mix(1.0, 1.75, smoothstep(1.0, 3.3, stretch))) / scale;
  p = p * 0.92 + vec2(drift * 0.55, -drift * 0.3);
  for (int i = 1; i < 6; i++) {
    float f = float(i);
    p.x += swirl * 0.62 / f * sin(f * 1.55 * p.y + phase + f * 1.3);
    p.y += swirl * 0.55 / f * cos(f * 1.35 * p.x - phase * 0.8 + f * 0.7);
  }

  // Two waves cross in the folded space. One lights a fold and the other leans it toward the pale colors.
  float halfRepeat = mix(1.0, repeat, 0.5);
  float fold = 0.5 + 0.5 * sin((p.x * 1.45 + p.y * 0.7) * repeat);
  float lean = 0.5 + 0.5 * sin((p.y * 2.1 - p.x * 0.6) * halfRepeat + 1.0);
  float line = pow(0.5 + 0.5 * sin((p.x * 2.7 + p.y * 2.2) * halfRepeat), mix(20.0, 5.0, softness));

  // The folds carry on behind the text, but less light falls on them. The edge bends with the folds.
  vec2 at = uv + 0.035 * vec2(sin(p.y * 1.3), cos(p.x * 1.1));
  vec2 fromText = max(at - vec2(0.0, textLift), 0.0) / (text * 1.38);
  // The shade outlasts the text, so the last of it stays readable while it fades.
  float shade = (1.0 - pow(1.0 - textOpacity, 3.0)) * (1.0 - smoothstep(0.72, 1.46, pow(dot(fromText * fromText, fromText), 1.0 / 3.0)));
  if (headerHeight > 0.0) {
    shade = 1.0 - (1.0 - shade) * (1.0 - smoothstep(1.0 - 2.9 * headerHeight, 1.0 - 0.34 * headerHeight, at.y));
  }
  float open = pow(1.0 - shade, 1.6);

  float edge = mix(0.22, 0.0, softness);
  float body = smoothstep(0.16 + edge, 0.90 - edge * 0.6, fold * 1.06);
  float under = smoothstep(0.55, 1.0, lean) * 0.55 * (1.0 - fold);
  float pale = open * smoothstep(0.55 + edge * 0.4, 1.10 - edge * 0.4, fold * (0.45 + 0.75 * lean));
  float shine = open * line * smoothstep(0.35, 1.0, fold) * sheen;

  // The next project's colors reach the brightest folds first, then run down into the dark ones.
  float turn = smoothstep(0.0, 1.0, clamp(blend * 1.9 - (1.0 - max(body * 0.8, pale)) * 0.9, 0.0, 1.0));
  vec3 tone[5];
  for (int i = 0; i < 5; i++) tone[i] = mix(current[i], following[i], turn);

  vec3 light = mix(toLinear(tone[0]), toLinear(tone[2]), body);
  light = mix(light, toLinear(mix(tone[1], tone[2], 0.28)), under);
  light = mix(light, toLinear(tone[3]), pale);
  light = mix(light, toLinear(tone[4]), clamp(shine, 0.0, 1.0));
  light *= mix(0.90, 1.0, smoothstep(0.0, 0.6, lean + 0.35 * line));
  light = mix(light, toLinear(tone[0]), 0.52 * shade) * mix(1.0, 0.48, shade);

  // Soften the brightest folds under the gray text without flattening their shadows.
  float brightness = dot(light, vec3(0.2126, 0.7152, 0.0722));
  float peak = brightness / 0.065;
  light *= mix(1.0, inversesqrt(1.0 + peak * peak), smoothstep(0.55, 0.93, shade));

  vec3 result = toScreen(light) + (hash(gl_FragCoord.xy + grain * 61.0) - 0.5) * 0.038;
  // Sink into the page as the light scrolls away.
  color = vec4(mix(paper, result, smoothstep(0.0, 1.0, uv.y / max(leaving * 0.8, 0.0001))), 1.0);
}

const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
`;

// ---------- Card front: generated cover + title + glass ----------
export const cardVert = /* glsl */ `
uniform float uVel;
varying vec2 vUv;
varying float vDepth;
varying vec3 vN;
varying vec3 vView;

void main() {
  vUv = uv;
  vec3 p = position;
  p.z -= sin(uv.x * 3.14159) * uVel * 0.12;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  vView = normalize(-mv.xyz);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const cardFrag = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uHover;
uniform float uAlpha;
uniform float uSeed;
uniform float uVel;
uniform float uDim;
uniform int uKind;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform sampler2D uText;
uniform sampler2D uCover;
uniform float uHasCover;
uniform float uBand;
varying vec2 vUv;
varying float vDepth;
varying vec3 vN;
varying vec3 vView;

${noise}

float voronoi(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float m = 1.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash2(i + g);
    o = 0.5 + 0.5 * sin(uTime * 0.6 + 6.2831 * o);
    m = min(m, length(g + o - f));
  }
  return m;
}

float pattern(vec2 p, float t) {
  if (uKind == 0) {
    vec2 q = vec2(fbm(p * 2.0 + t), fbm(p * 2.0 - t + 3.1));
    return fbm(p * 2.4 + q * 2.2);
  } else if (uKind == 1) {
    return pow(1.0 - voronoi(p * 3.6 + uSeed), 2.6);
  } else if (uKind == 2) {
    float r = length(p + vec2(sin(t) * 0.15, cos(t * 0.7) * 0.1));
    float v = 0.5 + 0.5 * sin(r * 38.0 - uTime * 1.6 + fbm(p * 3.0 + t) * 5.0);
    return v * smoothstep(1.2, 0.0, r);
  } else if (uKind == 3) {
    vec2 g = p * 16.0;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float n = smoothstep(0.35, 0.9, noise(id * 0.25 + vec2(t * 2.0, -t)));
    float d = 1.0 - smoothstep(0.38 * n - 0.04, 0.38 * n, length(f));
    return max(d * (0.4 + n), 0.08);
  }
  float w = p.y + fbm(p * 1.4 + t) * 0.7;
  float s = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(w * 26.0));
  return s * (0.3 + fbm(p * 2.5 - t) * 0.9);
}

vec3 paint(float v) {
  return mix(mix(uC1, uC2, smoothstep(0.2, 0.7, v)), uC3, smoothstep(0.72, 1.0, v));
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 local = (vUv - 0.5) * uRes;
  float d = sdRoundBox(local, uRes * 0.5, 0.14);
  if (d > 0.0) discard;
  float aa = 1.0 - smoothstep(-0.012, 0.0, d);

  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  p *= 1.0 - uHover * 0.1;
  p += uMouse * 0.05 * uHover;
  float t = uTime * 0.18 + uSeed * 10.0;
  float shift = abs(uVel) * 0.03 + uHover * 0.004;

  vec3 col;
  if (uHasCover > 0.5) {
    // Project image or video: zoom in on hover, drift with the mouse, split RGB on speed.
    vec2 cuv = (vUv - 0.5) * (1.0 - uHover * 0.07) + 0.5 + uMouse * 0.012 * uHover;
    col.r = texture2D(uCover, cuv + vec2(shift * 0.5, 0.0)).r;
    col.g = texture2D(uCover, cuv).g;
    col.b = texture2D(uCover, cuv - vec2(shift * 0.5, 0.0)).b;
    // Frosted caption strip: blur the cover under the title so its own text can't clash with ours.
    float frost = smoothstep(uBand + 0.06, uBand - 0.04, vUv.y);
    if (frost > 0.001) {
      vec3 blur = vec3(0.0);
      for (int k = 0; k < 12; k++) {
        float a = float(k) * 2.39996;
        float r = 0.012 + 0.03 * fract(float(k) * 0.618);
        blur += texture2D(uCover, cuv + vec2(cos(a), sin(a) * 1.6) * r).rgb;
      }
      col = mix(col, blur / 12.0, frost);
    }
  } else {
    col.r = paint(pattern(p + vec2(shift, 0.0), t)).r;
    col.g = paint(pattern(p, t)).g;
    col.b = paint(pattern(p - vec2(shift, 0.0), t)).b;
    col = col * 0.7;
  }

  // Darken the caption strip with a soft edge, so the title always reads.
  float strip = smoothstep(uBand + 0.08, uBand - 0.06, vUv.y);
  col *= 1.0 - strip * 0.62;
  col += strip * vec3(0.012, 0.014, 0.02);
  // A hairline at the top of the strip, like the edge of a glass panel.
  col += smoothstep(0.004, 0.0, abs(vUv.y - (uBand + 0.01))) * 0.08;

  // Frosted glass over the cover: a little cooler, so the title reads.
  col = mix(col, vec3(0.06, 0.065, 0.08), 0.2);

  // Title, split into RGB on speed; it sits "deeper" than the glass and shifts against the mouse.
  vec2 tuv = vUv - uMouse * 0.01 * uHover;
  vec3 txt = vec3(
    texture2D(uText, tuv + vec2(shift * 0.35, 0.0)).r,
    texture2D(uText, tuv).r,
    texture2D(uText, tuv - vec2(shift * 0.35, 0.0)).r
  );
  col = col * (1.0 - txt) + vec3(1.2) * txt;

  // Glass: fresnel, a sheen band that follows the mouse, and a lit inner rim.
  float fr = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 3.0);
  col += fr * 0.2 * vec3(0.7, 0.8, 1.0);
  float band = (vUv.x * 0.8 + vUv.y) - (0.9 + uMouse.x * 0.5);
  col += smoothstep(0.25, 0.0, abs(band)) * 0.035 * (0.5 + uHover * 0.5);
  col += smoothstep(-0.05, 0.0, d) * vec3(0.55, 0.6, 0.7) * 0.28;

  col += (hash(vUv * 900.0 + fract(uTime * 7.0)) - 0.5) * 0.04;
  col *= 1.0 - uDim * 0.7;
  col *= smoothstep(24.0, 9.0, vDepth);

  gl_FragColor = vec4(col, uAlpha * aa);
}
`;

// ---------- Dust: colored particle clouds ----------
export const dustVert = /* glsl */ `
attribute vec3 aColor;
attribute float aRnd;
attribute float aSize;
uniform float uTime;
uniform float uPR;
varying vec3 vColor;
varying float vA;

void main() {
  vec3 p = position;
  float t = uTime * 0.25 + aRnd * 6.283;
  p.x += sin(t + p.y * 0.5) * 0.15;
  p.y += cos(t * 0.8) * 0.12;
  p.z += sin(t * 0.6 + p.x) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  gl_PointSize = aSize * uPR * (26.0 / dist);
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vA = smoothstep(28.0, 8.0, dist) * smoothstep(1.0, 3.0, dist) * (0.55 + 0.45 * sin(uTime * 1.7 + aRnd * 40.0));
}
`;

export const dustFrag = /* glsl */ `
uniform float uAlpha;
varying vec3 vColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * a * a * vA * uAlpha, 1.0);
}
`;

// ---------- Sky: slow nebula tinted by the active project ----------
export const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFrag = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform float uTime;
varying vec3 vDir;
${noise}
void main() {
  vec3 d = normalize(vDir);
  vec2 q = vec2(atan(d.z, d.x) * 1.2, d.y * 2.0);
  float n = fbm(q * 1.5 + vec2(uTime * 0.01, 0.0));
  float n2 = fbm(q * 2.5 - vec2(0.0, uTime * 0.015) + 5.0);
  vec3 col = vec3(0.006, 0.007, 0.012);
  col += uA * 0.07 * smoothstep(0.35, 0.85, n);
  col += uB * 0.05 * smoothstep(0.4, 0.9, n2);
  gl_FragColor = vec4(col, 1.0);
}
`;

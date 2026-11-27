// ===========================================================================
// GLSL sources — STARGRAZER
// ===========================================================================
const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
${GLSL_PAL}
const float TILE = ${TILE.toFixed(1)};
const float INVT = ${(1 / TILE).toExponential(8)};
const float CB = ${CLOUD_BASE.toFixed(1)}, CH = ${CLOUD_H.toFixed(1)}, CTHR = ${CLOUD_THR.toFixed(3)};
const float MAXD = ${MAXD.toFixed(1)};
const bool NOCLOUD = ${NO_CLOUDS};
float bayer(vec2 fc) {
  ivec2 q = ivec2(fc) & ivec2(3);
  int i = q.x + q.y * 4;
  float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return (B[i] + 0.5) / 16.0;
}
float plat(float x, float w) { float f = fract(x); return floor(x) + clamp((f - 1.0 + w) / w, 0.0, 1.0); }
float TH = 0.5, TH2 = 0.5;
void setDither(vec2 fc) { TH = bayer(fc); TH2 = bayer(vec2(fc.y, fc.x) + vec2(2.0, 1.0)); }
vec3 dmix(vec3 a, vec3 b, float t) { return t > TH ? b : a; }
vec3 dmix2(vec3 a, vec3 b, float t) { return t > TH2 ? b : a; }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
vec3 ramp4(vec3 a, vec3 b, vec3 c, vec3 d, float x) {
  float y = plat(clamp(x, 0.0, 3.0), 0.4);
  int i = int(min(floor(y), 2.0)); float f = y - float(i);
  vec3 lo = i == 0 ? a : (i == 1 ? b : c), hi = i == 0 ? b : (i == 1 ? c : d);
  return dmix(lo, hi, f);
}
vec3 ramp6(vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec3 f, float x) {
  float y = plat(clamp(x, 0.0, 5.0), 0.4);
  int i = int(min(floor(y), 4.0)); float g = y - float(i);
  vec3 lo = i == 0 ? a : (i == 1 ? b : (i == 2 ? c : (i == 3 ? d : e)));
  vec3 hi = i == 0 ? b : (i == 1 ? c : (i == 2 ? d : (i == 3 ? e : f)));
  return dmix(lo, hi, g);
}
vec3 ramp5(vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, float x) {
  float y = plat(clamp(x, 0.0, 4.0), 0.4);
  int i = int(min(floor(y), 3.0)); float f = y - float(i);
  vec3 lo = i == 0 ? a : (i == 1 ? b : (i == 2 ? c : d)), hi = i == 0 ? b : (i == 1 ? c : (i == 2 ? d : e));
  return dmix(lo, hi, f);
}
uint uh(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v.x ^ v.y;
}
float h21(vec2 c) { return float(uh(uvec2(ivec2(c) + 65536)) & 0xffffffu) / 16777216.0; }
vec3 h23(vec2 c) { uint a = uh(uvec2(ivec2(c) + 65536)); return vec3(float(a & 1023u), float((a >> 10u) & 1023u), float((a >> 20u) & 1023u)) / 1024.0; }
float h11(float x) { return h21(vec2(x, 17.0)); }
float n1(float x, float per) {
  float i = floor(x), f = fract(x);
  return mix(h11(mod(i, per)), h11(mod(i + 1.0, per)), f * f * (3.0 - 2.0 * f));
}
float vn2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
`;

const FS_TRI_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// ---------------------------------------------------------------------------
// World: raymarched night prairie, thin clouds, moon + stars + aurora sky
// ---------------------------------------------------------------------------
const WORLD_FS = GLSL_HEAD + `
uniform sampler2D uHeight, uShade, uDetail, uCloud, uPShadow;
uniform vec3 uCam, uCamR, uCamU, uCamF;
uniform vec2 uTan, uRes;
uniform mat4 uVP;
uniform float uTime, uPixAng, uMaxH;
uniform vec3 uSun;          // toward the moon
uniform vec2 uSunH;
uniform vec2 uCloudOff;
uniform mat4 uShMat;
uniform vec3 uUfo;
uniform float uShadowOn;
uniform vec4 uHover;        // xz, radius, strength (grass waves)
uniform vec4 uBeam;         // xz, radius, strength (tractor beam spot)
uniform float uPool;        // overdrive under-glow on the ground
out vec4 oCol;

// ---------------------------------------------------------------- terrain
float hRaw(vec2 xz) { return textureLod(uHeight, xz * INVT, 0.0).r; }
float hSurf(vec2 xz) { return max(hRaw(xz), 0.0); }
vec3 decodeN(vec2 e) { vec2 n = e * 2.0 - 1.0; return vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); }
float terrMarch(vec3 ro, vec3 rd, float tmax) {
  float ta = 0.0;
  if (ro.y > uMaxH) { if (rd.y >= 0.0) return -1.0; ta = (ro.y - uMaxH) / (-rd.y); }
  if (ta > tmax) return -1.0;
  float t = ta, lt = ta;
  for (int i = 0; i < 150; i++) {
    vec3 p = ro + rd * t;
    if (p.y > uMaxH + 2.0 && rd.y > 0.0) return -1.0;
    float d = p.y - hSurf(p.xz);
    if (d < 0.0) {
      float a0 = lt, a1 = t;
      for (int k = 0; k < 7; k++) { float m = 0.5 * (a0 + a1); vec3 q = ro + rd * m; if (q.y - hSurf(q.xz) < 0.0) a1 = m; else a0 = m; }
      return a1;
    }
    lt = t;
    t += max(d * 0.55, 0.12 + t * 0.0022);
    if (t > tmax) break;
  }
  return -1.0;
}

// ---------------------------------------------------------------- thin clouds
void cloudShape(vec2 xz, float lod, out float bot, out float top) {
  vec2 c = textureLod(uCloud, (xz + uCloudOff) * INVT, lod).rg;
  float k = clamp((c.r + (c.g - 0.5) * 0.12 - CTHR) / (1.0 - CTHR), 0.0, 1.0);
  float dome = sqrt(k);
  top = CB + CH * dome * (0.65 + 0.55 * c.g);
  bot = CB - CH * 0.3 * dome;
}
float cloudMarch(vec3 ro, vec3 rd, float tmax, out float lodOut) {
  lodOut = 0.0;
  if (NOCLOUD) return -1.0;
  float y0 = CB - CH * 0.32, y1 = CB + CH * 1.22;
  float ta = 0.0, tb = tmax;
  if (abs(rd.y) > 1e-5) { float t0 = (y0 - ro.y) / rd.y, t1 = (y1 - ro.y) / rd.y; ta = max(min(t0, t1), 0.0); tb = min(max(t0, t1), tmax); }
  else if (ro.y < y0 || ro.y > y1) return -1.0;
  if (ta >= tb) return -1.0;
  float t = ta, lt = ta;
  for (int i = 0; i < 56; i++) {
    vec3 p = ro + rd * t;
    float lod = clamp(log2(1.0 + t * uPixAng * 0.15), 0.0, 4.0);
    float b, tp; cloudShape(p.xz, lod, b, tp);
    float f = (tp - b < 0.3) ? abs(p.y - CB) + 1.5 : max(b - p.y, p.y - tp);
    if (f < 0.0) {
      float a0 = lt, a1 = t;
      for (int k = 0; k < 6; k++) { float m = 0.5 * (a0 + a1); vec3 q = ro + rd * m; float bb, tt; cloudShape(q.xz, lod, bb, tt); if (tt - bb > 0.3 && q.y > bb && q.y < tt) a1 = m; else a0 = m; }
      lodOut = lod;
      return a1;
    }
    lt = t;
    t += max(f * 0.55, 1.5 + t * 0.005);
    if (t > tb) break;
  }
  return -1.0;
}

// ---------------------------------------------------------------- night sky
vec3 grad9(float E[9], vec3 C[9], float v) {
  for (int i = 0; i < 8; i++) {
    if (v < E[i + 1]) {
      float f = clamp((v - E[i]) / (E[i + 1] - E[i]), 0.0, 1.0);
      return dmix(C[i], C[i + 1], clamp((f - 0.62) / 0.38, 0.0, 1.0));
    }
  }
  return C[8];
}
const float SE[9] = float[9](0.0, 0.035, 0.09, 0.17, 0.29, 0.45, 0.66, 0.85, 1.01);
vec3 skyMoon(float e) { vec3 C[9] = vec3[9](N5, N4, N3, N2, N2, N1, K2, K2, K1); return grad9(SE, C, e); }
vec3 skySide(float e) { vec3 C[9] = vec3[9](N4, N3, N2, N1, N1, K2, K2, K1, K1); return grad9(SE, C, e); }
vec3 skyAway(float e) { vec3 C[9] = vec3[9](PU3, PU2, PU1, N1, K2, K2, K1, K1, K1); return grad9(SE, C, e); }
float azi(vec3 rd) { vec2 hd = rd.xz / max(length(rd.xz), 1e-4); return acos(clamp(dot(hd, uSunH), -1.0, 1.0)) / 3.14159265; }
vec3 skyAt(float e, float a) {
  if (a < 0.16) return skyMoon(e);
  if (a < 0.28) return dmix2(skyMoon(e), skySide(e), (a - 0.16) / 0.12);
  if (a < 0.55) return skySide(e);
  if (a < 0.7) return dmix2(skySide(e), skyAway(e), (a - 0.55) / 0.15);
  return skyAway(e);
}
vec3 skyGrad(vec3 rd) { return skyAt(max(rd.y, 0.0), azi(rd)); }
vec3 hazeCol(vec3 rd) { return skyAt(0.0, azi(rd)); }
vec3 farHaze(vec3 rd) { return dmix(hazeCol(rd), N3, 0.3); }

// faint teal-green nebula haze hugging the horizon all the way round
vec3 nebula(vec3 rd, vec3 col) {
  float e = rd.y;
  if (e < -0.02 || e > 0.16) return col;
  float a = azi(rd);
  float phi = atan(rd.z, rd.x);
  float x = (phi / 6.2831853 + 0.5) * 64.0;
  float band = 0.05 + 0.05 * n1(x * 0.5 + 7.0, 32.0) + 0.03 * n1(x * 2.0, 128.0);
  float v = smoothstep(band, 0.0, e) * (0.55 + 0.45 * n1(x + uTime * 0.01, 64.0)) * mix(0.45, 1.0, smoothstep(0.1, 0.4, a));
  float y = plat(v * 2.4, 0.4);
  if (y < 0.02) return col;
  vec3 c = y < 1.0 ? dmix(col, T1, y) : dmix(T1, T2, y - 1.0);
  return c;
}

// faint teal aurora: thin dithered curtains with vertical rays, brightest along
// their wavy lower edge, fading upward; only on the side of the sky away from the moon
vec3 aurora(vec3 rd, vec3 col) {
  float e = rd.y;
  if (e < 0.01 || e > 0.45) return col;
  float a = azi(rd);
  if (a < 0.32) return col;
  float phi = atan(rd.z, rd.x);
  float x = phi / 6.2831853 + 0.5;
  float env = smoothstep(0.48, 0.82, n1(x * 10.0 + uTime * 0.01, 10.0)) * smoothstep(0.32, 0.6, a);
  if (env <= 0.0) return col;
  float base = 0.035 + 0.05 * n1(x * 40.0 + uTime * 0.03, 40.0);
  float hgt = 0.1 + 0.14 * n1(x * 18.0 + 7.0, 18.0);
  float t = (e - base) / hgt;
  if (t < 0.0 || t > 1.0) return col;
  float rays = n1(x * 360.0 + uTime * 0.35, 360.0);
  rays = rays * rays;
  float v = env * (1.0 - t) * (1.0 - t) * smoothstep(0.0, 0.08, t) * (0.25 + 1.1 * rays);
  if (v < 0.06) return col;
  vec3 c = v > 0.5 ? dmix(T1, T2, (v - 0.5) * 2.5) : dmix(col, T1, v * 2.0);
  return lum(c) > lum(col) ? c : col;
}
// twinkling pixel stars (fixed on the celestial sphere)
vec3 stars(vec3 rd, vec3 col, float moonAng) {
  if (rd.y < 0.015) return col;
  vec3 p = rd * 150.0;
  vec3 ci = floor(p);
  uint hh = uh(uvec2(uint(int(ci.x) + 512) * 2048u + uint(int(ci.y) + 512), uint(int(ci.z) + 512)));
  float r0 = float(hh & 0xffffu) / 65536.0;
  if (r0 > 0.06) return col;
  vec3 jit = vec3(float((hh >> 16u) & 255u), float((hh >> 24u) & 255u), float((hh >> 8u) & 255u)) / 255.0 - 0.5;
  vec3 sp = normalize(ci + 0.5 + jit * 0.6);
  float px = uPixAng;
  vec3 off = rd - sp;
  float ox = dot(off, uCamR), oy = dot(off, uCamU);
  float d = max(abs(ox), abs(oy));
  float base = 1.0 - r0 / 0.06;
  float tw = sin(uTime * (1.3 + 3.5 * fract(r0 * 97.0)) + r0 * 400.0);
  float b = (base * base * 1.1 + tw * 0.22) * smoothstep(0.015, 0.12, rd.y) * smoothstep(0.08, 0.5, moonAng);
  if (d < px * 0.55) {
    if (b > 0.78) return WHT;
    if (b > 0.5) return M3;
    if (b > 0.26) return M1;
    if (b > 0.08) return lum(col) < lum(N5) ? N5 : col;
    return col;
  }
  if (b > 0.9 && d < px * 1.6 && (abs(ox) < px * 0.5 || abs(oy) < px * 0.5)) return M2;
  return col;
}
// the huge full moon: maria, limb, stepped halo rings
vec3 moon(vec3 rd, vec3 col, float ang) {
  float mz = dot(uSun, uCamF), rz = dot(rd, uCamF);
  if (mz < 0.05 || rz < 0.05) return col;
  float k = 0.5 * uRes.y / uTan.y;
  vec2 dpx = (vec2(dot(rd, uCamR), dot(rd, uCamU)) / rz - vec2(dot(uSun, uCamR), dot(uSun, uCamU)) / mz) * k;
  float R = 0.115, rpx = R * k;
  float hr = length(dpx) / (rpx * 3.1);
  if (hr < 1.0) {
    float y = plat(pow(1.0 - hr, 1.6) * 3.0, 0.3);
    vec3 rc = y < 1.0 ? dmix(col, N4, y) : (y < 2.0 ? dmix(N4, N5, y - 1.0) : dmix(N5, M1, y - 2.0));
    if (lum(rc) > lum(col)) col = rc;
  }
  if (length(dpx) < rpx) {
    vec2 q = dpx / rpx;
    float r = length(q);
    float m = vn2(q * 1.7 + vec2(3.1, 7.7)) * 0.75 + vn2(q * 3.4 + vec2(11.0, 2.0)) * 0.25;
    vec3 c = MCR;
    if (m > 0.54) c = MMA;
    if (m > 0.64) c = MMB;
    // a few crisp craters: dark rim, bright floor
    vec2 cq = q * 3.2 + vec2(0.37, 0.61), ci = floor(cq), cf = fract(cq) - 0.5;
    float ch = h21(ci + 31.0);
    if (ch > 0.72) { float cr = length(cf - (h23(ci).xy - 0.5) * 0.3); if (cr < 0.22) c = cr > 0.15 ? MMB : MCR; }
    if (r > 0.9) c = dmix(c, M3, (r - 0.9) / 0.1 * 1.6);
    return c;
  }
  return col;
}
vec3 sky(vec3 rd) {
  vec3 col = skyGrad(rd);
  float ang = acos(clamp(dot(rd, uSun), -1.0, 1.0));
  col = nebula(rd, col);
  col = aurora(rd, col);
  col = stars(rd, col, ang);
  col = moon(rd, col, ang);
  return col;
}
vec3 applyFog(vec3 col, vec3 p, float t, vec3 rd) {
  float f = 1.0 - exp(-t * 0.00026);
  f *= mix(1.15, 0.8, clamp(p.y / 120.0, 0.0, 1.0));
  f = max(f, smoothstep(0.5 * MAXD, 0.97 * MAXD, t));
  f = plat(clamp(f, 0.0, 1.0) * 4.0, 0.55) / 4.0;
  return mix(col, rd.y < 0.0 ? farHaze(rd) : hazeCol(rd), f);
}

// ---------------------------------------------------------------- shadows & saucer fx
float cloudShadow(vec3 p) {
  if (NOCLOUD) return 1.0;
  float y = CB + CH * 0.4;
  if (p.y >= y) return 1.0;
  vec3 q = p + uSun * ((y - p.y) / uSun.y);
  vec2 c = textureLod(uCloud, (q.xz + uCloudOff) * INVT, 1.0).rg;
  float k = c.r + (c.g - 0.5) * 0.12 - CTHR;
  return 1.0 - 0.45 * smoothstep(-0.02, 0.03, k);   // thin clouds: faint shadows
}
float ufoShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  if (dot(p - uUfo, uSun) > 0.0) return 1.0;
  vec4 s = uShMat * vec4(p, 1.0);
  vec2 uv = s.xy * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return textureLod(uPShadow, uv, 0.0).r > 0.5 ? 0.0 : 1.0;
}
// darkening directly under the hovering saucer (soft contact shadow)
float ufoContact(vec3 p) {
  float agl = uUfo.y - p.y;
  if (agl < 0.0 || agl > 70.0) return 0.0;
  float r = length(p.xz - uUfo.xz), R = 7.4 * (1.0 + agl * 0.012);
  if (r > R) return 0.0;
  return (1.0 - agl / 70.0) * (1.0 - smoothstep(0.55, 1.0, r / R) * 0.75);
}
float hoverWave(vec3 p) {
  if (uHover.w <= 0.0) return 0.0;
  float d = length(p.xz - uHover.xy);
  if (d > uHover.z) return 0.0;
  float fall = (1.0 - d / uHover.z) * uHover.w;
  float w = fract(d * 0.16 - uTime * 1.7);
  if (fall < TH2 * 0.85) return 0.0;
  return w < 0.26 ? 1.2 : (w < 0.38 ? -0.6 : 0.0);
}
vec3 beamSpot(vec3 p, vec3 col) {
  if (uBeam.w <= 0.0) return col;
  float d = length(p.xz - uBeam.xy), R = uBeam.z;
  if (d > R * 1.3) return col;
  float rr = d / R;
  if (rr < 1.0) {
    float rip = fract(rr * 3.0 - uTime * 1.4);
    float v = (0.5 + 0.5 * (1.0 - rr)) * uBeam.w;
    if (rip < 0.16) v += 0.4 * uBeam.w;
    if (rr > 0.9) v += 0.55 * uBeam.w;
    float y = plat(v * 3.0, 0.3);
    vec3 c = y < 1.0 ? dmix(col, T3, y) : (y < 2.0 ? dmix(T3, T4, y - 1.0) : (y < 3.0 ? dmix(T4, T5, y - 2.0) : dmix(T5, T6, y - 3.0)));
    return lum(c) > lum(col) ? c : col;
  }
  float g = (1.3 - rr) / 0.3 * 0.55 * uBeam.w;
  return g > TH ? (lum(T2) > lum(col) ? T2 : col) : col;
}

// ---------------------------------------------------------------- prairie ground
vec3 shadeLand(vec3 p, vec3 rd, float t, float fp, vec2 fc, float hr) {
  vec2 uv = p.xz * INVT;
  float lod = clamp(log2(max(fp, 1.0) / 4.0) + 0.5, 0.0, 7.0);
  vec4 sh = textureLod(uShade, uv, lod);
  vec4 dt = textureLod(uDetail, uv, lod);
  vec4 df = textureLod(uDetail, uv * 16.0, clamp(log2(max(fp, 0.05) / 0.25) + 0.5, 0.0, 9.0));
  vec3 n = decodeN(sh.xy);
  float ao = sh.w;
  float moonv = clamp(dot(n, uSun) * 2.6 + 0.05, 0.0, 1.0);
  float shad = sh.z * cloudShadow(p) * ufoShadow(p);
  float lit = moonv * shad;
  float copse = smoothstep(0.25, 0.85, dt.r);
  float x = 0.7 + 1.1 * ao + 3.4 * lit + (df.a - 0.5) * 0.5 - copse * 0.9;
  x += hoverWave(p);
  x -= ufoContact(p) * 2.2 * (1.0 - uPool);
  float pathD = abs(dt.b * 255.0 - 128.0) / 127.0 * 12.0;
  bool path = pathD < 1.5 + (df.a - 0.5) * 1.8 && hr > 0.4;
  // fine grass tufts (fade out where a pixel covers more than a tuft)
  float tf = mix(vn2(p.xz * 1.7), 0.5, smoothstep(0.35, 1.3, fp));
  vec3 col;
  if (path) col = ramp6(K2, PU1, D1, D2, D3, D4, x - 0.2 + (df.g - 0.5) * 0.6);
  else {
    float hue = dt.g + (df.g - 0.5) * 0.3;
    float tuft = (tf - 0.5) * 0.9;
    if (hr < 0.7) col = ramp6(K2, PU1, PU2, D1, D2, G2, x + tuft);           // muddy bank
    else if (hue > 0.5) col = ramp6(K2, PU1, PU2, G1, G2, G3, x + tuft);
    else col = ramp6(K2, PU1, PU2, B1, B2, B3, x + tuft);
    // far copses read as dark conifer patches where the sprites have faded out
    float far = smoothstep(500.0, 1100.0, t);
    if (copse * far > TH2 * 0.9) col = x > 3.6 ? C3 : (x > 2.2 ? C2 : C1);
    // moon-silvered grass tips on bright slopes
    if (lit > 0.85 && tf > 0.82 && fp < 0.4) col = tf > 0.92 ? M1 : (hue > 0.5 ? G4 : B4);
  }
  if (uPool > 0.0) {
    float d = length(p.xz - uUfo.xz), R = 9.0 + (uUfo.y - p.y) * 0.35;
    float g = uPool * (1.0 - d / R) * 1.6;
    if (g > 0.0) col = g > 1.0 ? dmix(T3, T4, g - 1.0) : dmix(col, T2, g * 1.6);
  }
  return beamSpot(p, col);
}

// ---------------------------------------------------------------- streams + puddles
vec3 shadeWater(vec3 p, vec3 rd, float t, float fp, vec2 fc, float hr) {
  float depth = -hr;
  vec2 uv = p.xz * INVT;
  vec4 sh = textureLod(uShade, uv, 0.0);
  vec4 df = textureLod(uDetail, uv * 16.0, clamp(log2(max(fp, 0.05) / 0.25) + 0.5, 0.0, 9.0));
  float shad = sh.z * cloudShadow(p) * ufoShadow(p);
  float xi = 1.15 + clamp(depth / 1.6, 0.0, 2.2) + (1.0 - shad) * 1.2 + ufoContact(p) * 1.5;
  float y = plat(xi, 0.3);
  vec3 C[6] = vec3[6](WA4, WA3, WA2, WA1, WA0, K1);
  int i = int(min(floor(y), 4.0));
  vec3 col = dmix(C[i], C[i + 1], clamp(y - float(i), 0.0, 1.0));
  // rippled mirror: night sky, stars and the moon
  vec2 wv = (df.ag - 0.5) * 0.12 + 0.03 * vec2(sin(p.x * 0.4 + uTime * 1.5), sin(p.z * 0.35 - uTime * 1.2));
  vec3 wn = normalize(vec3(wv.x, 1.0, wv.y));
  vec3 rr = reflect(rd, wn); rr.y = abs(rr.y);
  float cosv = clamp(-rd.y, 0.0, 1.0);
  float F = 0.05 + 0.95 * pow(1.0 - cosv, 5.0);
  float ang = acos(clamp(dot(rr, uSun), -1.0, 1.0));
  vec3 refl = stars(rr, skyGrad(rr), ang);
  col = mix(col, refl, plat(F * 3.0, 0.5) / 3.0 * 0.9 * (0.6 + 0.4 * shad));
  // silver moon glitter path
  if (shad > 0.5) {
    vec2 gc = floor(p.xz / 0.8), gw = mod(gc, 5120.0);
    float slot = floor(uTime * 3.0 + h21(gw) * 7.0);
    vec3 rn = h23(gw + vec2(slot * 13.0, slot * 29.0)) - 0.5;
    float sd = dot(reflect(rd, normalize(vec3(rn.x * 0.3, 1.0, rn.y * 0.3))), uSun);
    if (sd > 0.9994) col = WHT; else if (sd > 0.9978) col = M3;
    float broad = pow(clamp(dot(reflect(rd, vec3(0.0, 1.0, 0.0)), uSun), 0.0, 1.0), 60.0);
    col = mix(col, M2, plat(broad * 2.0, 0.5) * 0.4);
  }
  // slow pale ripples drifting across the surface
  float rip = sin(dot(p.xz, vec2(0.21, 0.13)) + df.a * 3.0 - uTime * 1.3) + sin(dot(p.xz, vec2(-0.09, 0.27)) + uTime * 0.9);
  if (rip > 1.55 && shad > 0.5) col = fp < 0.6 ? WA5 : WA4;
  else if (rip > 1.25 && shad > 0.5) col = dmix(col, WA4, 0.5);
  float e = max(fp, 0.05) * 1.3;
  float g = max(abs(hRaw(p.xz + vec2(e, 0.0)) - hr), abs(hRaw(p.xz + vec2(0.0, e)) - hr));
  if (depth < g) col = M1;
  else if (depth < g * 2.2) col = dmix(col, WA4, 0.55);
  return beamSpot(p, col);
}

// ---------------------------------------------------------------- thin night clouds
vec3 shadeCloud(vec3 p, vec3 rd, float t, float fp, float lod) {
  float e = 6.0 + fp;
  float b0, t0, bx, tx, bz, tz;
  cloudShape(p.xz, lod, b0, t0);
  cloudShape(p.xz + vec2(e, 0.0), lod, bx, tx);
  cloudShape(p.xz + vec2(0.0, e), lod, bz, tz);
  bool bottom = p.y < 0.5 * (b0 + t0) && rd.y > 0.0;
  vec3 n = bottom ? normalize(vec3((bx - b0) / e, -1.0, (bz - b0) / e)) : normalize(vec3(-(tx - t0) / e, 1.0, -(tz - t0) / e));
  float lit = clamp(dot(n, uSun) * 1.9 + 0.25, 0.0, 1.0) * ufoShadow(p);
  float x = 0.4 + 1.0 * clamp((p.y - CB) / CH, 0.0, 1.0) + 3.2 * lit;
  if (bottom) x = min(x, 1.2);
  if (dot(rd, uSun) > 0.6 && abs(dot(n, rd)) < 0.3) x += 1.2;
  float y = plat(clamp(x, 0.0, 5.0), 0.4);
  vec3 C[6] = vec3[6](K2, N1, N2, N3, N4, M1);
  int i = int(min(floor(y), 4.0));
  return dmix(C[i], C[i + 1], clamp(y - float(i), 0.0, 1.0));
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  setDither(fc);
  vec2 ndc = fc / uRes * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + uCamR * (ndc.x * uTan.x) + uCamU * (ndc.y * uTan.y));
  vec3 ro = uCam;
  float lodC;
  float tc = cloudMarch(ro, rd, MAXD, lodC);
  float tt = terrMarch(ro, rd, tc > 0.0 ? tc : MAXD);
  vec3 col; float t = -1.0;
  if (tt > 0.0) {
    t = tt;
    vec3 p = ro + rd * t;
    float fp = t * uPixAng;
    float hr = hRaw(p.xz);
    col = hr < 0.0 ? shadeWater(p, rd, t, fp, fc, hr) : shadeLand(p, rd, t, fp, fc, hr);
    col = applyFog(col, p, t, rd);
  } else if (tc > 0.0) {
    t = tc;
    vec3 p = ro + rd * t;
    col = shadeCloud(p, rd, t, t * uPixAng, lodC);
    col = applyFog(col, p, t * 0.7, rd);
  } else col = rd.y < 0.0 ? farHaze(rd) : sky(rd);
  oCol = vec4(col, 0.0);
  if (t > 0.0) { vec4 c = uVP * vec4(ro + rd * t, 1.0); gl_FragDepth = clamp(c.z / c.w * 0.5 + 0.5, 0.0, 1.0); }
  else gl_FragDepth = 1.0;
}
`;

// ---------------------------------------------------------------------------
// Composite: 1px dark outline around objects, palette quantisation + Bayer
// ---------------------------------------------------------------------------
const COMP_FS = GLSL_HEAD + `
uniform sampler2D uScene;
uniform vec3 uPal[${PAL_NAMES.length}];
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 mx = textureSize(uScene, 0) - 1;
  vec4 c = texelFetch(uScene, p, 0);
  if (c.a < 0.5) {
    float a = texelFetch(uScene, clamp(p + ivec2(1, 0), ivec2(0), mx), 0).a;
    a = max(a, texelFetch(uScene, clamp(p - ivec2(1, 0), ivec2(0), mx), 0).a);
    a = max(a, texelFetch(uScene, clamp(p + ivec2(0, 1), ivec2(0), mx), 0).a);
    a = max(a, texelFetch(uScene, clamp(p - ivec2(0, 1), ivec2(0), mx), 0).a);
    if (a > 0.5) { o = vec4(K0, 1.0); return; }
  }
  vec3 col = c.rgb;
  const vec3 W = vec3(0.32, 0.46, 0.22);
  float d1 = 1e9, d2 = 1e9; vec3 c1 = col, c2 = col;
  for (int i = 0; i < ${PAL_NAMES.length}; i++) {
    vec3 q = uPal[i];
    vec3 d = col - q;
    float dd = dot(d * d, W);
    if (dd < d1) { d2 = d1; c2 = c1; d1 = dd; c1 = q; }
    else if (dd < d2) { d2 = dd; c2 = q; }
  }
  vec3 e = c2 - c1;
  float tt = dot((col - c1) * e, W) / max(dot(e * e, W), 1e-7);
  o = vec4(tt > bayer(gl_FragCoord.xy) ? c2 : c1, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Static meshes: saucer + barns + fences (flat 3-tone shading)
// materials: 0 hull, 1 hull panel, 2 dome glass (dithered), 4 emitter, 5 seat, 6 interior,
//            7 hull dark band, 20 barn wall, 21 roof, 22 trim, 23 window glow, 24 wood, 100+i rim lamp i
// ---------------------------------------------------------------------------
const MESH_VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in float aMat;
uniform mat4 uVP, uM;
out vec3 vN; out vec3 vOP; out vec3 vWP; flat out int vMat;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vN = mat3(uM) * aNor; vOP = aPos; vWP = w.xyz; vMat = int(aMat + 0.5);
  gl_Position = uVP * w;
}`;
const MESH_FS = GLSL_HEAD + `
uniform vec3 uSun, uEye;
uniform float uGlow, uTime, uSpin, uAlpha, uLamps, uFlash;
in vec3 vN; in vec3 vOP; in vec3 vWP; flat in int vMat;
out vec4 o;
vec3 t3(vec3 a, vec3 b, vec3 c, int t) { return t == 2 ? a : (t == 1 ? b : c); }
void main() {
  setDither(gl_FragCoord.xy);
  vec3 n = normalize(vN);
  float l = dot(n, uSun) * 0.85 + n.y * 0.18;
  int tone = l > 0.36 ? 2 : (l > 0.04 ? 1 : 0);
  vec3 c;
  int m = vMat;
  float alpha = uAlpha;
  if (m >= 100) {
    // chasing rim lamps: magenta / cyan / amber running round the rim
    float idx = float(m - 100);
    int k = int(mod(idx, 3.0));
    float ph = fract(uTime * 1.1 - idx / ${LAMPS / 3}.0);   // three chase waves round the rim
    bool on = ph < 0.42;
    if (uLamps > 0.5) on = fract(uTime * 8.0 + idx * 0.5) < 0.5;
    c = k == 0 ? (on ? MAG : MAG2) : (k == 1 ? (on ? CYN : CYN2) : (on ? AMB : AMB2));
    if (!on) c = k == 0 ? PU3 : (k == 1 ? T2 : W3);
    if (on && ph < 0.1) c = WHT;
    if (on && ph > 0.3 && uLamps < 0.5) c = k == 0 ? MAG2 : (k == 1 ? CYN2 : AMB2);
  }
  else if (m == 0) c = t3(S1, S2, S3, tone);
  else if (m == 1) c = t3(S2, S3, S4, tone);
  else if (m == 7) c = t3(S4, K2, K1, tone);
  else if (m == 8) c = t3(WHT, S1, S2, tone);
  else if (m == 9) c = fract(uTime * 0.6 + vOP.x * 0.13 + vOP.z * 0.07) < 0.06 ? T6 : T5;
  else if (m == 2) {
    // teal glass: solid at grazing angles and in the moon glint, dithered see-through elsewhere
    vec3 v = normalize(uEye - vWP);
    float ndv = abs(dot(n, v));
    float sp = dot(reflect(-v, n), uSun);
    if (sp > 0.965) c = WHT;
    else if (sp > 0.9) c = T6;
    else if (ndv < 0.28) c = T5;
    else if (ndv < 0.42) c = T4;
    else { if (TH > 0.32) discard; c = tone == 2 ? T6 : (tone == 1 ? T5 : T4); }
  }
  else if (m == 4) c = uGlow > 0.8 ? WHT : (uGlow > 0.45 ? T6 : (uGlow > 0.2 ? T5 : T4));
  else if (m == 10) c = uGlow > 0.6 ? T6 : (uGlow > 0.3 ? T5 : T4);
  else if (m == 5) c = t3(MAG2, PU3, PU2, tone);
  else if (m == 6) c = uGlow > 0.72 ? t3(T4, T3, T2, tone) : t3(T2, T1, K2, tone);
  else if (m == 20) c = t3(BR3, BR2, BR1, tone);
  else if (m == 21) c = t3(N3, N2, K2, tone);
  else if (m == 22) c = t3(M3, M1, N3, tone);
  else if (m == 23) c = fract(uTime * 0.37 + vOP.x * 0.1) < 0.03 ? AMB : YEL;
  else if (m == 24) { c = t3(W4, W3, W2, tone); alpha = 0.0; }
  else c = t3(S2, S3, S4, tone);
  // score flash: the dome, cabin and emitter blink white
  if (uFlash > 0.0 && (m == 2 || m == 6 || m == 4 || m == 10 || m == 5)) c = uFlash > 0.5 ? WHT : T6;
  o = vec4(c, alpha);
}
`;

// ---------------------------------------------------------------------------
// Cows: instanced, articulated low-poly Holsteins
// ---------------------------------------------------------------------------
const COW_VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in float aMat; in float aPart;
in vec4 aI0;   // x y z yaw
in vec4 aI1;   // walk phase, head-down, flail, scale
in vec4 aI2;   // roll, pitch, seed, beam-lit
uniform mat4 uVP;
uniform float uTime;
out vec3 vN; out vec3 vOP; flat out int vMat; flat out float vSeed; flat out float vLit;
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main() {
  vec3 p = aPos, n = aNor;
  int part = int(aPart + 0.5);
  float ph = aI1.x, head = aI1.y, flail = aI1.z;
  float wig = sin(uTime * 13.0 + aI2.z * 40.0);
  if (part == 1) {
    vec3 pv = vec3(0.0, 1.22, 0.84);
    mat3 R = rotX(head * 0.95 - flail * 0.5 * wig);
    p = pv + R * (p - pv); n = R * n;
  } else if (part >= 2 && part <= 5) {
    float gait = (part == 2 || part == 5) ? 1.0 : -1.0;
    bool front = part <= 3;
    vec3 pv = vec3(p.x > 0.0 ? 0.28 : -0.28, 0.7, front ? 0.62 : -0.76);
    float a = sin(ph) * 0.5 * gait * (1.0 - flail) + flail * 1.1 * sin(uTime * 15.0 + float(part) * 1.9 + aI2.z * 9.0);
    mat3 R = rotX(a);
    p = pv + R * (p - pv); n = R * n;
  } else if (part == 6) {
    vec3 pv = vec3(0.0, 1.38, -1.06);
    mat3 R = rotZ(sin(uTime * 2.1 + aI2.z * 9.0) * 0.35 + flail * 0.9 * wig);
    p = pv + R * (p - pv); n = R * n;
  }
  vec3 c = vec3(0.0, 1.0, 0.0);
  mat3 T = rotZ(aI2.x) * rotX(aI2.y);
  p = c + T * (p - c); n = T * n;
  p *= aI1.w;
  mat3 Y = rotY(aI0.w);
  vN = Y * n; vOP = aPos; vMat = int(aMat + 0.5); vSeed = aI2.z; vLit = aI2.w;
  gl_Position = uVP * vec4(aI0.xyz + Y * p, 1.0);
}`;
const COW_FS = GLSL_HEAD + `
uniform vec3 uSun;
in vec3 vN; in vec3 vOP; flat in int vMat; flat in float vSeed; flat in float vLit;
out vec4 o;
float rnd(float a) { return fract(sin(a) * 43758.5453); }
bool spot(vec3 q, float seed) {
  // patches live on a cylinder wrapped round the body axis so every side gets some
  float a = atan(q.y - 1.0, q.x);
  vec2 uv = vec2(a * 0.95, q.z * 1.35) + vec2(seed * 31.0, seed * 17.0);
  float v = vn2(uv) * 0.65 + vn2(uv * 2.3 + 5.0) * 0.35;
  return v > 0.56;
}
void main() {
  vec3 n = normalize(vN);
  float l = dot(n, uSun) * 0.9 + n.y * 0.3;
  int tone = l > 0.34 ? 2 : (l > -0.04 ? 1 : 0);
  vec3 c;
  bool lit = vLit > 0.5;
  if (vMat == 0) {
    bool black = spot(vOP, vSeed);
    if (lit) c = black ? (tone == 2 ? N2 : (tone == 1 ? K1 : K0)) : (tone == 2 ? WHT : (tone == 1 ? M4 : T6));
    else c = black ? (tone == 2 ? N3 : (tone == 1 ? K2 : K1)) : (tone == 2 ? M4 : (tone == 1 ? M2 : M1));
  }
  else if (vMat == 1) c = tone == 2 ? PK1 : (tone == 1 ? PK2 : PU2);
  else if (vMat == 2) c = K1;
  else if (vMat == 3) c = tone == 2 ? M3 : M1;
  else c = K2;
  o = vec4(c, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Trees: instanced sprites (conifers + shrubs), moonlit on one side
// ---------------------------------------------------------------------------
const TREE_VS = `#version 300 es
in vec2 aCorner;
in vec4 aT0;    // x y z size
in vec2 aT1;    // type, seed
uniform mat4 uVP;
uniform vec3 uCamR, uCamU, uCamF, uOff, uCam;
out vec2 vUV; flat out vec2 vT; out float vFade;
void main() {
  vec3 base = aT0.xyz + uOff;
  vFade = 1.0 - smoothstep(650.0, 1050.0, length(base - uCam));
  float h = aT0.w, w = aT1.x > 0.5 ? h * 0.42 : h * 0.62;
  float k = clamp(-uCamF.y * 1.4 - 0.4, 0.0, 1.0);          // looking straight down -> face the camera
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), uCamU, k));
  vec3 rt = normalize(vec3(uCamR.x, 0.0, uCamR.z) * (1.0 - k) + uCamR * k + vec3(1e-4, 0.0, 0.0));
  vUV = aCorner; vT = aT1;
  gl_Position = uVP * vec4(base + rt * (aCorner.x * w) + up * (aCorner.y * h), 1.0);
}`;
const TREE_FS = GLSL_HEAD + `
uniform float uMoonX;
in vec2 vUV; flat in vec2 vT; in float vFade;
out vec4 o;
void main() {
  if (vFade < bayer(gl_FragCoord.xy)) discard;
  float x = vUV.x, y = vUV.y, seed = vT.y;
  float side = x * (uMoonX >= 0.0 ? 1.0 : -1.0);
  vec3 c;
  if (vT.x > 0.5) {
    if (y < 0.1) { if (abs(x) > 0.13) discard; c = W2; }
    else {
      float t = (y - 0.1) / 0.9, tier = fract(t * 3.0);
      float wdt = ((1.0 - t) * (0.62 + 0.38 * (1.0 - tier)) + 0.03) * (0.9 + 0.2 * fract(seed * 17.0));
      if (abs(x) > wdt) discard;
      c = side > 0.2 * wdt ? (abs(x) > wdt * 0.65 ? C3 : C2) : (side < -0.35 * wdt ? C0 : C1);
      if (tier < 0.1 && side > 0.0) c = C3;
    }
  } else {
    vec2 q = vec2(x, (y - 0.46) / 0.46);
    float a = atan(q.y, q.x);
    float r = 0.84 + 0.12 * sin(a * 5.0 + seed * 20.0) + 0.06 * sin(a * 9.0 + seed * 7.0);
    if (length(q) > r || y < 0.03) discard;
    c = side > 0.25 ? C3 : (side < -0.25 ? C0 : C1);
    if (q.y > 0.45 && side > -0.15) c = C3;
    if (q.y < -0.6) c = C0;
  }
  o = vec4(c, 0.0);
}
`;

// ---------------------------------------------------------------------------
// Tractor beam: translucent dithered column with rising rings
// ---------------------------------------------------------------------------
const BEAM_VS = `#version 300 es
in vec3 aPos;      // unit cylinder: (cos a, t, sin a), t 0 top .. 1 bottom
uniform mat4 uVP;
uniform vec3 uTop;
uniform float uR0, uR1, uLen;
uniform vec3 uCamPos;
out float vT; out vec3 vN; out vec3 vV;
void main() {
  float t = aPos.y;
  float r = mix(uR0, uR1, t);
  vec3 w = uTop + vec3(aPos.x * r, -t * uLen, aPos.z * r);
  vT = t; vN = normalize(vec3(aPos.x, (uR1 - uR0) / uLen, aPos.z)); vV = normalize(uCamPos - w);
  gl_Position = uVP * vec4(w, 1.0);
}`;
const BEAM_FS = GLSL_HEAD + `
uniform float uTime, uInt, uLen;
in float vT; in vec3 vN; in vec3 vV;
out vec4 o;
void main() {
  float th = bayer(gl_FragCoord.xy);
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float ring = fract(vT * uLen / 5.0 + uTime * 1.1);
  float a = 0.26 * uInt;
  vec3 c = T4;
  if (facing < 0.38) { a = 0.62 * uInt; c = T5; }
  if (ring < 0.09) { a = 0.9 * uInt; c = T6; }
  else if (ring < 0.16) { a = max(a, 0.5 * uInt); c = T5; }
  a *= 1.0 - smoothstep(0.82, 1.0, vT) * 0.55;
  if (a < th) discard;
  o = vec4(c, 0.0);
}
`;

const SHADOW_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uVP, uM;
void main() { gl_Position = uVP * uM * vec4(aPos, 1.0); }`;
const SHADOW_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(1.0); }`;

// 1px lines (ion trails)
const LINE_VS = `#version 300 es
in vec3 aPos; in float aA;
uniform mat4 uVP;
out float vA;
void main() { vA = aA; gl_Position = uVP * vec4(aPos, 1.0); }`;
const LINE_FS = GLSL_HEAD + `
uniform vec3 uCol, uCol2;
in float vA;
out vec4 o;
void main() { float th = bayer(gl_FragCoord.xy); if (vA < th) discard; o = vec4(vA > 0.7 ? uCol2 : uCol, 0.0); }
`;

// ---------------------------------------------------------------------------
// Particles: 0 dust, 1 beam sparkle, 2 score star, 3 splash, 4 flat ring,
//            5 ion spark, 6 flash, 7 "!" alarm bubble
// ---------------------------------------------------------------------------
const PART_VS = `#version 300 es
in vec2 aCorner;
in vec4 aP0;  // xyz, size
in vec4 aP1;  // type, age01, seed, opacity
uniform mat4 uVP;
uniform vec3 uCamR, uCamU;
out vec2 vC; flat out vec4 vP;
void main() {
  float s = aP0.w * 0.5;
  vec3 w = (abs(aP1.x - 4.0) < 0.5) ? aP0.xyz + vec3(aCorner.x * s, 0.0, aCorner.y * s)
                                    : aP0.xyz + (uCamR * aCorner.x + uCamU * aCorner.y) * s;
  vC = aCorner; vP = aP1;
  gl_Position = uVP * vec4(w, 1.0);
}`;
const PART_FS = GLSL_HEAD + `
uniform vec3 uSunV;
in vec2 vC; flat in vec4 vP;
out vec4 o;
void main() {
  setDither(gl_FragCoord.xy);
  int type = int(vP.x + 0.5);
  float age = vP.y, seed = vP.z, op = vP.w;
  vec2 c = vC;
  float r = length(c);
  float th = TH;
  vec3 col;
  float ang = atan(c.y, c.x);
  float lump = 0.84 + 0.1 * sin(ang * 3.0 + seed * 6.2831) + 0.06 * sin(ang * 5.0 + seed * 17.0);
  if (type == 0) {
    if (r > lump) discard;
    vec3 n = vec3(c, sqrt(max(0.0, 1.0 - r * r)));
    float x = 1.4 + 1.6 * dot(n, uSunV) - age * 0.8;
    col = ramp5(K2, PU1, PU2, D1, D2, x);
    if ((1.0 - age) * op * (1.0 - r * 0.4) < th) discard;
  } else if (type == 1) {
    if (max(abs(c.x), abs(c.y)) > 0.7) discard;
    float tw = fract(seed * 7.0 + age * 5.0);
    col = tw < 0.25 ? WHT : (tw < 0.6 ? T6 : T5);
    if ((1.0 - age) * op < th * 0.8) discard;
  } else if (type == 2) {
    float arm = min(abs(c.x), abs(c.y));
    if (!(arm < 0.16 && r < 1.0) && r > 0.36) discard;
    col = r < 0.3 ? WHT : (age < 0.5 ? T6 : T5);
    if ((1.0 - age) * op < th * 0.7) discard;
  } else if (type == 3) {
    if (r > lump) discard;
    col = dot(vec3(c, sqrt(max(0.0, 1.0 - r * r))), uSunV) > 0.0 ? M4 : M2;
    if ((1.0 - age) * op < th) discard;
  } else if (type == 4) {
    if (r > 1.0 || r < (seed < 0.1 ? 0.91 : 0.82)) discard;
    col = seed < 0.1 ? (age < 0.35 ? T5 : T4) : (seed > 0.5 ? (age < 0.3 ? D3 : D2) : M2);
    if ((1.0 - age) * op < th) discard;
  } else if (type == 5) {
    if (r > 0.6) discard;
    col = age < 0.4 ? CYN : (age < 0.75 ? T5 : T3);
    if ((1.0 - age) * op < th * 0.8) discard;
  } else if (type == 6) {
    if (r > 1.0) discard;
    col = r < 0.4 ? WHT : (r < 0.72 ? T6 : T5);
    if ((1.0 - age) * (1.15 - r) < th) discard;
  } else {
    // little "!" alarm bubble above a startled cow
    vec2 q = c * vec2(1.0, -1.0);
    if (max(abs(q.x), abs(q.y)) > 0.9) discard;
    bool bang = abs(q.x) < 0.2 && (q.y < 0.35 || (q.y > 0.5 && q.y < 0.8));
    bool border = max(abs(q.x), abs(q.y)) > 0.72;
    col = bang ? K1 : (border ? K1 : WHT);
    if (age > 0.85 && th > 0.5) discard;
  }
  o = vec4(col, 0.0);
}
`;

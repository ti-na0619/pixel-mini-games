
/* ============================ WEBGL2 RENDERER ============================
   Pass 1  underwater FBO : tarp floor (+caustics, fish/poi shadows), hose,
                            fish, submerged poi, rising bubbles  (alpha = fish mask)
   Pass 2  scene FBO      : rim, ground, water surface (per-pixel refraction
                            ray-trace into pass 1 + reflection + bulb glints),
                            everything above the water line     (alpha = object id)
   Pass 3  post           : 1px outlines, vignette, palette snap with 4x4 Bayer  */
const SH_HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\n';
const SH_UNI = `
uniform mat4 u_vp;
uniform vec3 u_cam;
uniform float u_time;
uniform vec4 u_pool;
uniform float u_poolD;
uniform sampler2D u_ripple;
uniform vec3 u_bulbP[3];
uniform vec3 u_bulbC[3];
uniform vec3 u_amb;
uniform float u_clip;
`;
const SH_FUN = `
float ambWave(vec2 p){
  float t = u_time;
  return 0.00060*sin(dot(p, vec2(8.0, 3.0)) + t*1.35) + 0.00042*sin(dot(p, vec2(-4.5, 9.5)) + t*1.85)
       + 0.00028*sin(dot(p, vec2(14.0, -12.0)) + t*2.9) + 0.00020*sin(dot(p, vec2(-21.0, -17.0)) + t*3.7)
       + 0.00016*sin(dot(p, vec2(47.0, 29.0)) + t*5.3) + 0.00012*sin(dot(p, vec2(-38.0, 61.0)) + t*6.1)
       + 0.00006*sin(dot(p, vec2(83.0, -41.0)) + t*8.3);
}
float waterH(vec2 p){
  vec2 uv = (p - u_pool.xy) / u_pool.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -9.0;
  return texture(u_ripple, uv).r + ambWave(p);
}
vec3 bulbLight(vec3 p, vec3 n){
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++){
    vec3 d = u_bulbP[i] - p; float r2 = dot(d, d);
    acc += u_bulbC[i] * max(dot(n, d * inversesqrt(r2)), 0.0) / (1.0 + r2 * 0.35);
  }
  return acc;
}
float stallShadow(vec3 p){
  float s = 1.0;
  float e = p.z + 0.64 + 0.02*sin(p.x*11.0 + 1.3) + 0.01*sin(p.x*29.0);
  s *= mix(0.58, 1.0, clamp(e*28.0 + 0.5, 0.0, 1.0));            // stall awning edge across the far end
  vec2 q = (p.xz - vec2(-0.31, 0.80)) * vec2(1.0, 0.8);
  s *= mix(0.68, 1.0, clamp((length(q) - 0.16)*16.0, 0.0, 1.0));  // the player's own shoulder
  return s;
}
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
const SH_FRAG = `
void clipWater(vec3 w){
  if (u_clip == 0.0) return;
  float h = waterH(w.xz);
  if (u_clip > 0.0 && w.y > h) discard;
  if (u_clip < 0.0 && w.y <= h) discard;
}
`;
const vsrc = (b) => SH_HEAD + SH_UNI + SH_FUN + b;
const fsrc = (b) => SH_HEAD + SH_UNI + SH_FUN + SH_FRAG + b;

/* ---------- tarp: floor + walls + lip over the rim ---------- */
const TARP_VS = vsrc(`
uniform sampler2D u_tarp;
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_uv; layout(location=3) in float a_kind;
out vec3 v_w; out vec3 v_n; out vec2 v_uv; out float v_k;
void main(){
  vec3 p = a_pos;
  if (a_kind < 0.5) p.y += (texture(u_tarp, a_uv).r - 0.5) * 0.04;
  v_w = p; v_n = a_nrm; v_uv = a_uv; v_k = a_kind;
  gl_Position = u_vp * vec4(p, 1.0);
}`);
const TARP_FS = fsrc(`
uniform sampler2D u_tarp;
uniform sampler2DArray u_caus;
uniform vec3 u_causF;
uniform vec4 u_fsh[48];
uniform vec2 u_fdir[48];
uniform int u_fn;
uniform vec4 u_poiS;
uniform float u_poiPaper;
in vec3 v_w; in vec3 v_n; in vec2 v_uv; in float v_k;
out vec4 o;
float caus(vec2 p, vec2 q){
  vec2 ruv = (p - u_pool.xy) / u_pool.zw; float e = 1.0 / 64.0;
  float hx = texture(u_ripple, ruv + vec2(e, 0.0)).r - texture(u_ripple, ruv - vec2(e, 0.0)).r;
  float hz = texture(u_ripple, ruv + vec2(0.0, e)).r - texture(u_ripple, ruv - vec2(0.0, e)).r;
  vec2 uv = q / 0.30 + vec2(hx, hz) * 55.0;
  return mix(texture(u_caus, vec3(uv, u_causF.x)).r, texture(u_caus, vec3(uv, u_causF.z)).r, u_causF.y);
}
float fishShadow(vec3 p){
  float s = 1.0;
  vec3 L = normalize(u_bulbP[0] - p);
  for (int i = 0; i < 48; i++){
    if (i >= u_fn) break;
    vec4 f = u_fsh[i];
    float h = f.w - p.y;
    if (h <= 0.0) continue;
    vec2 c = f.xy - L.xz / L.y * h;
    vec2 d = p.xz - c, dir = u_fdir[i];
    float a = dot(d, dir), b = dot(d, vec2(-dir.y, dir.x));
    float la = f.z * (0.46 + h * 1.4), lb = f.z * (0.17 + h * 0.9);
    float r = (a*a) / (la*la) + (b*b) / (lb*lb);
    s *= 1.0 - (0.46 / (1.0 + h * 8.0)) * clamp((1.0 - r) * 3.0, 0.0, 1.0);
  }
  return s;
}
float poiShadow(vec3 p){
  if (u_poiS.w <= 0.0) return 1.0;
  vec3 L = u_bulbP[0];
  float t = (u_poiS.y - p.y) / (L.y - p.y);
  if (t <= 0.0 || t >= 1.0) return 1.0;
  vec2 q = mix(p.xz, L.xz, t);
  float d = length(q - u_poiS.xz), R = u_poiS.w;
  float rim = 1.0 - clamp((abs(d - R) - 0.005) * 220.0, 0.0, 1.0);
  float disk = 1.0 - clamp((d - R) * 200.0, 0.0, 1.0);
  return 1.0 - clamp(disk * 0.32 * u_poiPaper + rim * 0.5, 0.0, 0.62);
}
void main(){
  vec3 n; float ao;
  if (v_k < 0.5){
    vec4 t = texture(u_tarp, v_uv);
    vec2 nxz = t.gb * 2.0 - 1.0;
    n = vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y);
    ao = t.a / 0.8;
  } else {
    float f = sin(v_uv.x * 95.0 + 2.0 * sin(v_uv.x * 17.0)) + 0.5 * sin(v_uv.x * 230.0 + 1.7);
    vec3 tg = normalize(cross(v_n, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
    n = normalize(v_n + tg * f * (v_k < 1.5 ? 0.22 : 0.10));
    ao = v_k < 1.5 ? mix(0.55, 1.0, smoothstep(-u_poolD, 0.03, v_w.y)) : 1.0;
  }
  vec3 base = vec3(0.10, 0.50, 0.93) * (0.94 + 0.09 * vnoise(v_w.xz * 45.0 + v_w.y * 30.0));
  vec3 lit = u_amb + bulbLight(v_w, n);
  vec3 col = base * lit * ao;
  vec3 V = normalize(u_cam - v_w);
  for (int i = 0; i < 3; i++){
    vec3 L = normalize(u_bulbP[i] - v_w);
    col += u_bulbC[i] * pow(max(dot(n, normalize(L + V)), 0.0), 70.0) * 0.16;
  }
  if (v_w.y < -0.003){
    vec2 q = v_k < 0.5 ? v_w.xz : vec2(v_uv.x * 1.3, v_w.y * 1.6);
    float c = caus(v_w.xz, q);
    col += vec3(1.0, 0.95, 0.82) * c * 0.34 * clamp(dot(lit, vec3(0.4)), 0.3, 1.4) * ao;
  }
  float sh = stallShadow(v_w) * poiShadow(v_w);
  if (v_k < 0.5) sh *= fishShadow(v_w);
  o = vec4(col * sh, 0.0);
}`);

/* ---------- water surface: per-pixel refraction ray-trace + reflection ---------- */
const WATER_VS = vsrc(`
layout(location=0) in vec3 a_pos;
out vec3 v_w;
void main(){ v_w = a_pos; gl_Position = u_vp * vec4(a_pos, 1.0); }`);
const WATER_FS = fsrc(`
uniform sampler2D u_under;
uniform sampler2D u_underD;
uniform mat4 u_ivp;
uniform vec2 u_res;
uniform float u_cell;
uniform float u_slope;
in vec3 v_w;
out vec4 o;
vec2 toUV(vec3 p){ vec4 c = u_vp * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
vec3 fromDepth(vec2 uv){
  float d = texture(u_underD, uv).r;
  vec4 w = u_ivp * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return w.xyz / w.w;
}
vec3 skyEnv(vec3 P, vec3 R){
  vec3 col = vec3(0.030, 0.026, 0.060);                          // night sky
  if (R.y > 0.0){
    vec3 Q = P + R * ((1.62 - P.y) / R.y);                       // stall canopy at 1.62m
    float inside = step(abs(Q.x), 0.82) * step(-1.35, Q.z) * step(Q.z, 1.5);
    float stripe = step(0.5, fract(Q.x * 2.6 + 0.25));
    vec3 can = mix(vec3(0.20, 0.06, 0.06), vec3(0.24, 0.20, 0.19), stripe);
    can *= 0.6 + 0.8 * length(bulbLight(vec3(Q.x, 1.55, Q.z), vec3(0.0, -1.0, 0.0)));
    col = mix(col, can, inside);
  }
  return col;
}
void main(){
  vec2 xz = v_w.xz; float e = u_cell;
  float h0 = waterH(xz);
  float hx1 = waterH(xz + vec2(e, 0.0)), hx0 = waterH(xz - vec2(e, 0.0));
  float hz1 = waterH(xz + vec2(0.0, e)), hz0 = waterH(xz - vec2(0.0, e));
  vec3 N = normalize(vec3((hx0 - hx1) / (2.0*e) * u_slope, 1.0, (hz0 - hz1) / (2.0*e) * u_slope));
  vec3 P = vec3(xz.x, h0, xz.y);
  vec3 V = normalize(P - u_cam);
  vec2 suv = gl_FragCoord.xy / u_res;
  // ---- refraction: bend the eye ray at the surface (Snell, n=1.333) and trace it down to the depth
  //      of whatever the underwater pass saw here, refine once, then fetch that pixel.
  vec3 Rr = refract(V, N, 0.7502);
  Rr.y = min(Rr.y, -0.08); Rr = normalize(Rr);
  float yU = clamp(fromDepth(suv).y, -u_poolD, P.y - 0.002);
  vec3 H = P + Rr * ((yU - P.y) / Rr.y);
  float yU2 = clamp(fromDepth(clamp(toUV(H), vec2(0.0), vec2(1.0))).y, -u_poolD, P.y - 0.002);
  H = P + Rr * ((yU2 - P.y) / Rr.y);
  vec2 uv = clamp(toUV(H), vec2(0.5) / u_res, vec2(1.0) - vec2(0.5) / u_res);
  vec2 px = (floor(uv * u_res) + 0.5) / u_res;                 // snap: crisp pixel-level distortion
  vec4 U = texture(u_under, px);
  vec2 tx = 1.0 / u_res;
  float mN = max(max(texture(u_under, px + vec2(tx.x, 0.0)).a, texture(u_under, px - vec2(tx.x, 0.0)).a),
                 max(texture(u_under, px + vec2(0.0, tx.y)).a, texture(u_under, px - vec2(0.0, tx.y)).a));
  vec3 under = U.rgb;
  if (U.a < 0.3 && mN > 0.3) under = mix(under, vec3(0.03, 0.05, 0.15), 0.8);   // 1px outline around the poi (fish mask 0.2: none)
  // ---- absorption / in-scatter along the refracted path (clear water, deeper = bluer)
  float path = length(H - P);
  vec3 T = exp(-vec3(1.25, 0.55, 0.28) * path);
  vec3 scat = vec3(0.04, 0.30, 0.62) * (0.55 + 0.35 * length(bulbLight(P, vec3(0.0, 1.0, 0.0))));
  vec3 col = under * T + scat * (1.0 - T.g);
  // ---- reflection: canopy/night sky, mirrored bulbs, sharp glints
  vec3 Rf = reflect(V, N);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
  col = mix(col, skyEnv(P, Rf), clamp(F * 1.6, 0.0, 1.0));
  for (int i = 0; i < 3; i++){
    vec3 d = u_bulbP[i] - P; float l = length(d); vec3 L = d / l;
    float c = dot(Rf, L), ang = 0.030 / l;
    float core = smoothstep(cos(ang * 0.42), cos(ang * 0.18), c);
    float rim = smoothstep(cos(ang * 0.95), cos(ang * 0.45), c);
    float halo = smoothstep(cos(ang * 3.0), cos(ang * 0.9), c);
    col = mix(col, vec3(0.98, 0.62, 0.26), rim * 0.6);
    col = mix(col, vec3(1.0, 0.95, 0.72), core) + u_bulbC[i] * halo * 0.12;
    // glitter path: ripples scatter the bulb into twinkling pixel sparkles
    float s = pow(max(dot(N, normalize(L - V)), 0.0), 380.0);
    float tw = hash12(floor(gl_FragCoord.xy) + floor(u_time * 10.0) * 7.31);
    col = mix(col, vec3(1.0, 0.94, 0.74), step(0.62, s * (0.45 + tw)) * min(1.0, length(u_bulbC[i])));
  }
  col *= mix(0.72, 1.0, stallShadow(P));
  o = vec4(col, 0.0);
}`);

/* ---------- instanced low-poly goldfish ---------- */
const FISH_VS = vsrc(`
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_part;
layout(location=3) in vec4 a_i0; layout(location=4) in vec4 a_i1; layout(location=5) in vec4 a_i2;
out vec3 v_w; out vec3 v_l; flat out vec3 v_n; flat out vec4 v_info;
void main(){
  vec3 p = a_pos, n = a_nrm;
  float part = a_part.x, u = a_part.y, ph = a_i1.z, flop = a_i2.z;
  float w = u * u;
  p.z += sin(ph - u * 3.4) * (0.075 + 0.22 * flop) * w + a_i1.w * w * 0.55;
  if (part > 0.5 && part < 1.5) p.y += sin(ph * 1.2 - u * 4.0) * 0.035 * w;
  if (part > 1.5 && part < 2.5) p.y += sin(ph * 0.8 + a_i2.y * 9.0) * 0.03 * abs(p.z);
  float cr = cos(a_i2.w), sr = sin(a_i2.w);
  p = vec3(p.x, p.y * cr - p.z * sr, p.y * sr + p.z * cr); n = vec3(n.x, n.y * cr - n.z * sr, n.y * sr + n.z * cr);
  float cp = cos(a_i1.y), sp = sin(a_i1.y);
  p = vec3(p.x * cp - p.y * sp, p.x * sp + p.y * cp, p.z); n = vec3(n.x * cp - n.y * sp, n.x * sp + n.y * cp, n.z);
  float cy = cos(a_i1.x), sy = sin(a_i1.x);
  vec3 f = vec3(cy, 0.0, sy), r = vec3(-sy, 0.0, cy);
  vec3 world = a_i0.xyz + (f * p.x + vec3(0.0, p.y, 0.0) + r * p.z) * a_i0.w;
  v_w = world; v_l = a_pos; v_n = f * n.x + vec3(0.0, n.y, 0.0) + r * n.z; v_info = vec4(a_i2.x, a_i2.y, part, u);
  gl_Position = u_vp * vec4(world, 1.0);
}`);
const FISH_FS = fsrc(`
uniform sampler2DArray u_caus;
uniform vec3 u_causF;
uniform float u_mask;
in vec3 v_w; in vec3 v_l; flat in vec3 v_n; flat in vec4 v_info;
out vec4 o;
void main(){
  clipWater(v_w);
  float sp = v_info.x, seed = v_info.y, part = v_info.z;
  vec3 n = normalize(v_n);
  vec3 base, belly, fin;
  if (sp < 0.5){                                   // kingyo: orange-red, some sarasa (white patches)
    base = vec3(0.96, 0.33, 0.11); belly = vec3(1.0, 0.62, 0.26); fin = vec3(1.0, 0.50, 0.24);
    float v = fract(seed * 13.7);
    if (v > 0.74 && vnoise(v_l.xz * vec2(7.0, 9.0) + seed * 17.0) > 0.55) base = vec3(0.98, 0.95, 0.90);
    else if (v < 0.3) base = vec3(1.0, 0.46, 0.13);
  } else if (sp < 1.5){                            // ryukin: red & white
    float m = vnoise(v_l.xz * vec2(5.0, 7.0) + vec2(seed * 11.0, seed * 5.0) + v_l.y * 2.0);
    base = m > 0.47 ? vec3(0.88, 0.15, 0.13) : vec3(0.99, 0.96, 0.93);
    belly = vec3(0.99, 0.94, 0.90); fin = m > 0.62 ? vec3(0.95, 0.42, 0.38) : vec3(1.0, 0.90, 0.88);
  } else if (sp < 2.5){                            // demekin: velvet black
    base = vec3(0.10, 0.08, 0.15); belly = vec3(0.18, 0.14, 0.24); fin = vec3(0.13, 0.11, 0.20);
  } else {                                         // golden koi
    base = vec3(1.0, 0.74, 0.16); belly = vec3(1.0, 0.82, 0.42); fin = vec3(1.0, 0.70, 0.30);
    if (vnoise(v_l.xz * vec2(6.0, 6.0) + seed * 7.0) > 0.64) base = vec3(1.0, 0.56, 0.14);
  }
  vec3 c = (part > 0.5 && part < 3.5) ? fin : (n.y < -0.35 ? belly : base);
  if (part > 3.5) c = (sp > 1.5 && sp < 2.5) ? vec3(0.30, 0.26, 0.42) : vec3(0.04, 0.03, 0.07);
  vec3 L = normalize(u_bulbP[0] - v_w), V = normalize(u_cam - v_w);
  float nl = dot(n, L);
  float tone = nl > 0.5 ? 1.12 : (nl > -0.1 ? 0.88 : 0.64);           // 3-tone toon ramp
  vec3 lit = c * tone * (u_amb * 1.3 + bulbLight(v_w, n) * 0.75 + 0.2);
  float s = pow(max(dot(reflect(-L, n), V), 0.0), sp > 2.5 ? 20.0 : 14.0);
  if (sp > 2.5) lit += vec3(1.0, 0.95, 0.7) * s * 0.9;                  // koi metallic sheen
  if (sp > 1.5 && sp < 2.5) lit += vec3(0.35, 0.40, 0.78) * s * 0.7;    // moor velvet sheen
  if (v_w.y < -0.004 && part < 3.5){
    float cc = texture(u_caus, vec3(v_w.xz / 0.30, u_causF.x)).r;
    lit += lit * cc * 0.30 * max(n.y, 0.0);
  }
  o = vec4(lit, u_mask);
}`);

/* ---------- generic lit mesh: rim wood, ground, clips, bulbs, poi frame ---------- */
const MESH_VS = vsrc(`
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec3 a_col; layout(location=3) in float a_mat;
uniform mat4 u_model;
out vec3 v_w; out vec3 v_lp; flat out vec3 v_n; flat out vec3 v_col; flat out float v_mat;
void main(){
  vec4 w = u_model * vec4(a_pos, 1.0);
  v_w = w.xyz; v_lp = a_pos; v_n = normalize(mat3(u_model) * a_nrm); v_col = a_col; v_mat = a_mat;
  gl_Position = u_vp * w;
}`);
const MESH_FS = fsrc(`
uniform float u_mask;
uniform vec3 u_tint;
uniform vec3 u_tintL;
uniform vec3 u_tintD;
in vec3 v_w; in vec3 v_lp; flat in vec3 v_n; flat in vec3 v_col; flat in float v_mat;
out vec4 o;
void main(){
  clipWater(v_w);
  vec3 n = normalize(v_n), col;
  vec3 L0 = normalize(u_bulbP[0] - v_w);
  float nl = dot(n, L0);
  if (v_mat < 0.5){                                     // flat toon
    float tone = nl > 0.55 ? 1.12 : (nl > 0.05 ? 0.88 : 0.62);
    col = v_col * tone * (u_amb + bulbLight(v_w, n) + 0.12);
  } else if (v_mat < 1.5){                              // wooden rim planks
    vec2 q = v_col.r > 0.5 ? vec2(v_w.z, v_w.x) : vec2(v_w.x, v_w.z);
    if (abs(n.y) < 0.5) q = vec2(q.x, v_w.y * 1.6);
    float pl = floor(q.y * 26.0 + 0.5);
    float seam = step(0.86, fract(q.y * 26.0 + 0.5)) + step(0.95, fract(q.x * 2.2 + pl * 0.37));
    float grain = vnoise(vec2(q.x * 55.0 + pl * 7.3, q.y * 5.0 + pl * 3.1));
    vec3 wc = mix(vec3(0.42, 0.23, 0.12), vec3(0.78, 0.50, 0.25), grain * 0.65 + hash12(vec2(pl, 3.0)) * 0.35);
    wc *= 1.0 - min(seam, 1.0) * 0.5;
    col = wc * (u_amb * 0.9 + bulbLight(v_w, n) * 1.05);
  } else if (v_mat < 2.5){                              // dark ground with warm pools of light
    float g = vnoise(v_w.xz * 9.0) * 0.6 + hash12(floor(v_w.xz * 160.0)) * 0.4;
    col = vec3(0.16, 0.12, 0.17) * (0.55 + g * 0.7) * (u_amb * 0.9 + bulbLight(v_w, n) * 1.2);
  } else if (v_mat < 3.5){                              // glowing bulb glass
    float f = max(dot(n, normalize(u_cam - v_w)), 0.0);
    col = mix(vec3(1.0, 0.55, 0.20), vec3(1.0, 0.98, 0.86), smoothstep(0.3, 0.8, f)) * 1.3;
  } else if (v_mat < 4.5){                              // poi frame: 3-tone translucent plastic
    col = nl > 0.62 ? u_tintL : (nl > 0.08 ? u_tint : u_tintD);
  } else {                                              // metal clip
    float tone = nl > 0.5 ? 1.15 : 0.7;
    col = vec3(0.55, 0.58, 0.64) * tone * (u_amb + bulbLight(v_w, n));
  }
  if (v_mat < 2.5) col *= stallShadow(v_w);
  o = vec4(col, u_mask);
}`);

/* ---------- poi paper: low-poly disc, 3-tone flat shaded, soaks from centre, tears ---------- */
const PAPER_VS = vsrc(`
layout(location=0) in vec4 a_p;
uniform mat4 u_model;
uniform float u_sag;
uniform float u_flut;
out vec3 v_w; out float v_r; flat out float v_thr; out vec2 v_l;
void main(){
  float r = a_p.z, k = 1.0 - r * r;
  float y = -u_sag * k + sin(u_time * 31.0 + a_p.x * 9.0 + a_p.y * 7.0) * u_flut * k * 0.08;
  vec4 w = u_model * vec4(a_p.x, y, a_p.y, 1.0);
  v_w = w.xyz; v_r = r; v_thr = a_p.w; v_l = a_p.xy;
  gl_Position = u_vp * w;
}`);
const PAPER_FS = fsrc(`
uniform float u_tear;
uniform float u_wet;
uniform float u_see;
in vec3 v_w; in float v_r; flat in float v_thr; in vec2 v_l;
out vec4 o;
void main(){
  clipWater(v_w);
  // ragged hole that grows from the centre; what survives hangs off the frame as scraps
  vec2 ang = v_l / max(v_r, 1e-3);
  float rag = vnoise(ang * 2.6 + 7.0) * 0.62 + vnoise(ang * 7.5 + 3.0) * 0.38;
  if (u_tear > 0.0 && v_r < u_tear * (0.52 + 0.55 * rag)) discard;
  vec3 n = normalize(cross(dFdx(v_w), dFdy(v_w)));
  if (dot(n, u_cam - v_w) < 0.0) n = -n;
  float nl = dot(n, normalize(u_bulbP[0] - v_w));
  float tone = nl > 0.86 ? 1.0 : (nl > 0.62 ? 0.84 : 0.68);
  float wl = clamp(u_wet * 1.9 - v_r * 1.05 + (hash12(floor(v_l * 9.0)) - 0.5) * 0.22, 0.0, 1.0);
  vec3 c = mix(vec3(0.99, 0.98, 0.95), vec3(0.72, 0.81, 0.90), wl) * tone * (0.70 + 0.22 * length(bulbLight(v_w, n)));
  float a = mix(mix(0.88, 0.62, u_see), 0.46, wl);    // close-up: thin washi you can line fish up through
  if (u_tear > 0.5) { c = vec3(0.96, 0.96, 0.97) * tone; a = 0.95; }   // limp, clumped torn scraps hanging on the frame
  o = vec4(c, a);
}`);

/* ---------- semi-transparent air hose ---------- */
const HOSE_VS = vsrc(`
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm;
out vec3 v_w; out vec3 v_n;
void main(){ v_w = a_pos; v_n = a_nrm; gl_Position = u_vp * vec4(a_pos, 1.0); }`);
const HOSE_FS = fsrc(`
in vec3 v_w; in vec3 v_n;
out vec4 o;
void main(){
  clipWater(v_w);
  vec3 n = normalize(v_n), V = normalize(u_cam - v_w);
  float f = 1.0 - abs(dot(n, V));
  vec3 L = normalize(u_bulbP[0] - v_w);
  float s = pow(max(dot(n, normalize(L + V)), 0.0), 36.0);
  vec3 c = vec3(0.86, 0.93, 0.97) * (0.55 + 0.5 * length(bulbLight(v_w, n))) + s * 0.8;
  o = vec4(c, clamp(mix(0.42, 0.97, pow(f, 1.3)) + s, 0.0, 1.0));
}`);

/* ---------- point sprites: bubbles, droplets, foam, paper flakes, pop rings, bulb glow ---------- */
const PTS_VS = vsrc(`
layout(location=0) in vec4 a_p; layout(location=1) in vec4 a_c;
uniform float u_focal;
out vec3 v_c; flat out float v_s; out vec3 v_w;
void main(){
  vec4 cp = u_vp * vec4(a_p.xyz, 1.0);
  gl_Position = cp;
  float px = a_p.w * u_focal / max(cp.w, 0.05);
  float mn = a_c.a > 0.5 && a_c.a < 1.5 ? 2.0 : 1.0;
  gl_PointSize = clamp(floor(px + 0.5), mn, 96.0);
  v_c = a_c.rgb; v_s = a_c.a; v_w = a_p.xyz;
}`);
const PTS_FS = fsrc(`
in vec3 v_c; flat in float v_s; in vec3 v_w;
out vec4 o;
void main(){
  if (u_clip > 0.0) clipWater(v_w);
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q);
  if (v_s < 0.5){ if (r > 1.0) discard; o = vec4(v_c, 1.0); }
  else if (v_s < 1.5){                       // bubble: bright rim, clear centre, highlight
    if (r > 1.0) discard;
    float hl = step(length(q - vec2(-0.35, -0.35)), 0.3);
    o = vec4(v_c, r > 0.42 ? 0.95 : (hl > 0.5 ? 0.9 : 0.12));
  }
  else if (v_s < 2.5){ o = vec4(v_c, 0.95); }  // paper flake
  else if (v_s < 3.5){                       // glow halo (additive)
    float a = max(1.0 - sqrt(r), 0.0); a = a * a * 0.55;
    o = vec4(v_c * a, a);
  } else {                                   // pop ring
    if (r > 1.0 || r < 0.5) discard; o = vec4(v_c, 0.85);
  }
}`);

const LINE_VS = vsrc(`
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_col;
out vec3 v_c;
void main(){ v_c = a_col; gl_Position = u_vp * vec4(a_pos, 1.0); }`);
const LINE_FS = fsrc(`
in vec3 v_c; out vec4 o;
void main(){ o = vec4(v_c, 0.0); }`);

/* ---------- post: outline + vignette + fade + palette quantisation w/ ordered 4x4 Bayer ---------- */
const POST_VS = SH_HEAD + `
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const POST_FS = SH_HEAD + `
uniform sampler2D u_scene;
uniform vec3 u_pal[32];
uniform vec2 u_res;
uniform vec2 u_shake;
uniform float u_dither;
uniform float u_fade;
uniform float u_vig;
uniform vec4 u_flash;   // rgb + amount: >0 blends toward the colour, <0 darkens (light/dark alternation)
out vec4 o;
const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
vec4 fetch(ivec2 p){ return texelFetch(u_scene, clamp(p, ivec2(0), ivec2(u_res) - 1), 0); }
void main(){
  ivec2 fp = ivec2(gl_FragCoord.xy);
  ivec2 ip = fp + ivec2(u_shake);
  vec4 s = fetch(ip);
  float nb = max(max(fetch(ip + ivec2(1, 0)).a, fetch(ip - ivec2(1, 0)).a), max(fetch(ip + ivec2(0, 1)).a, fetch(ip - ivec2(0, 1)).a));
  vec3 c = s.rgb;
  if (nb > s.a + 0.1) c = vec3(0.043, 0.039, 0.07);            // 1px dark outline outside objects
  vec2 uv = gl_FragCoord.xy / u_res - 0.5; uv.x *= u_res.x / u_res.y;
  c *= 1.0 - u_vig * smoothstep(0.10, 0.42, dot(uv, uv));
  c = mix(c, vec3(0.0), u_fade);
  if (u_flash.a > 0.0) c = mix(c, u_flash.rgb, u_flash.a); else c *= 1.0 + u_flash.a;
  ivec2 bp = fp & 3;
  c += ((float(BAYER[bp.y * 4 + bp.x]) + 0.5) / 16.0 - 0.5) * u_dither;
  vec3 best = u_pal[0]; float bd = 1e9;
  for (int i = 0; i < 32; i++){
    vec3 p = u_pal[i], d = c - p; float rm = (c.r + p.r) * 0.5;
    float dd = (2.0 + rm) * d.r * d.r + 4.0 * d.g * d.g + (3.0 - rm) * d.b * d.b;
    if (dd < bd){ bd = dd; best = p; }
  }
  o = vec4(best, 1.0);
}`;

/* =========================== geometry builders =========================== */
function fishGeom(sp) {
  const P = [
    { bw: 0.21, bh: 0.24, tl: 0.46, spread: 0.78, droop: 0.10, dorsal: 0.10, fin: 0.19, eye: 0.040, bulge: 0 },
    { bw: 0.30, bh: 0.36, tl: 0.70, spread: 1.00, droop: 0.16, dorsal: 0.17, fin: 0.21, eye: 0.045, bulge: 0 },
    { bw: 0.27, bh: 0.30, tl: 0.55, spread: 0.92, droop: 0.14, dorsal: 0.12, fin: 0.19, eye: 0.105, bulge: 1 },
    { bw: 0.17, bh: 0.17, tl: 0.32, spread: 0.45, droop: 0.06, dorsal: 0.07, fin: 0.15, eye: 0.034, bulge: 0 },
  ][sp];
  const v = [];
  const tri = (a, b, c, part, outward) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (outward) { const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3; if (nx * (cx - outward[0]) + ny * (cy - outward[1]) + nz * (cz - outward[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; } }
    else if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const q of [a, b, c]) v.push(q[0], q[1], q[2], nx, ny, nz, part, clamp(0.5 - q[0], 0, 1.7));
  };
  const xs = [0.5, 0.40, 0.24, 0.04, -0.18, -0.36, -0.5], pr = [0.0, 0.62, 0.92, 1.0, 0.86, 0.52, 0.24], S = 6;
  const rings = xs.map((x, k) => { const r = []; for (let s = 0; s < S; s++) { const a = s / S * TAU + TAU / 12; r.push([x, Math.sin(a) * P.bh * pr[k], Math.cos(a) * P.bw * pr[k]]); } return r; });
  const nose = [0.54, -0.01, 0];
  for (let s = 0; s < S; s++) tri(nose, rings[1][s], rings[1][(s + 1) % S], 0, [0.3, 0, 0]);
  for (let k = 1; k < xs.length - 1; k++) for (let s = 0; s < S; s++) {
    const a = rings[k][s], b = rings[k][(s + 1) % S], c = rings[k + 1][(s + 1) % S], d = rings[k + 1][s], ax = [(xs[k] + xs[k + 1]) / 2, 0, 0];
    tri(a, d, c, 0, ax); tri(a, c, b, 0, ax);
  }
  const tc = [-0.5, 0, 0];
  for (let s = 0; s < S; s++) tri(tc, rings[6][s], rings[6][(s + 1) % S], 0, [-0.2, 0, 0]);
  // tail: horizontal-ish forked fan (reads clearly from above)
  const base = [-0.46, 0.0, 0], N = 6, tipPts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, ph = (t - 0.5) * 2 * P.spread;
    const len = P.tl * (0.58 + 0.42 * Math.pow(Math.abs(t - 0.5) * 2, 0.8));
    tipPts.push([-0.46 - len * Math.cos(ph), -P.droop * Math.abs(Math.sin(ph)) * 0.6 + 0.02, len * Math.sin(ph)]);
  }
  for (let i = 0; i < N; i++) tri(base, tipPts[i], tipPts[i + 1], 1, null);
  // small vertical tail keel so the tail has volume from the side
  tri([-0.40, 0.08, 0], [-0.40, -0.06, 0], [-0.46 - P.tl * 0.55, 0.01, 0], 1, null);
  // pectoral fins
  for (const sd of [-1, 1]) {
    tri([0.26, -P.bh * 0.35, sd * P.bw * 0.85], [0.08, -P.bh * 0.5, sd * (P.bw + P.fin)], [0.18, -P.bh * 0.55, sd * (P.bw + P.fin * 0.6)], 2, null);
    tri([0.20, -P.bh * 0.35, sd * P.bw * 0.9], [0.08, -P.bh * 0.5, sd * (P.bw + P.fin)], [0.26, -P.bh * 0.35, sd * P.bw * 0.85], 2, null);
  }
  // dorsal fin
  tri([0.18, P.bh * 0.9, 0], [0.0, P.bh + P.dorsal, 0], [-0.30, P.bh * 0.55, 0], 3, null);
  tri([0.0, P.bh + P.dorsal, 0], [-0.24, P.bh * 0.62 + P.dorsal * 0.5, 0], [-0.30, P.bh * 0.55, 0], 3, null);
  // eyes (octahedra); demekin's bulge out sideways
  for (const sd of [-1, 1]) {
    const c = P.bulge ? [0.33, P.bh * 0.32, sd * (P.bw * 0.78 + P.eye * 0.7)] : [0.37, P.bh * 0.28, sd * P.bw * 0.66];
    const e = P.eye, pts = [[c[0] + e, c[1], c[2]], [c[0] - e, c[1], c[2]], [c[0], c[1] + e, c[2]], [c[0], c[1] - e, c[2]], [c[0], c[1], c[2] + e], [c[0], c[1], c[2] - e]];
    const F = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]];
    for (const f of F) tri(pts[f[0]], pts[f[1]], pts[f[2]], 4, c);
  }
  return new Float32Array(v);
}

function boxGeom(out, x0, y0, z0, x1, y1, z1, col, mat, faces = 'all') {
  const F = [
    ['py', [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]],
    ['ny', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
    ['px', [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]],
    ['nx', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
    ['pz', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
    ['nz', [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1]],
  ];
  for (const [name, q, n] of F) {
    if (faces !== 'all' && !faces.includes(name)) continue;
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(q[i][0], q[i][1], q[i][2], n[0], n[1], n[2], col[0], col[1], col[2], mat);
  }
}

/* ================================ RENDERER ================================ */
class Renderer {
  constructor(cv) {
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl; this.cv = cv; this.W = 0; this.H = 0; this.assets = false;
    this.P = {
      tarp: this.prog(TARP_VS, TARP_FS, 'tarp'), water: this.prog(WATER_VS, WATER_FS, 'water'),
      fish: this.prog(FISH_VS, FISH_FS, 'fish'), mesh: this.prog(MESH_VS, MESH_FS, 'mesh'),
      paper: this.prog(PAPER_VS, PAPER_FS, 'paper'), hose: this.prog(HOSE_VS, HOSE_FS, 'hose'),
      pts: this.prog(PTS_VS, PTS_FS, 'pts'), line: this.prog(LINE_VS, LINE_FS, 'line'), post: this.prog(POST_VS, POST_FS, 'post'),
    };
    this.bulbP = new Float32Array(9); this.bulbC = new Float32Array(9);
    this.pal = new Float32Array(PAL.flat());
    this.ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    // ripple height texture (R16F, filterable)
    this.texRipple = this.tex2D(RIP_NX, RIP_NZ, gl.R16F, gl.RED, gl.FLOAT, null, gl.LINEAR);
    this.texTarp = this.tex2D(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 204]), gl.LINEAR);
    this.texCaus = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texCaus);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, 1, 1, 2, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0, 0]));
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.causLayers = 2;
    this.vaoEmpty = gl.createVertexArray();
    this.buildStatic();
    gl.disable(gl.DITHER);
  }
  prog(vs, fs, name) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        const lines = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n');
        console.error('[' + name + '] shader compile failed\n' + log + '\n' + lines);
        throw new Error('shader ' + name + ': ' + log);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p); console.error('[' + name + '] link failed: ' + log); throw new Error('link ' + name); }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const nm = info.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, info.name); }
    return { p, u, name };
  }
  tex2D(w, h, ifmt, fmt, type, data, filter) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  vao(buffers) {
    // buffers: [{data|buf, attrs:[[loc,size,offset]], stride, divisor, usage}]
    const gl = this.gl, v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const out = [];
    for (const b of buffers) {
      const buf = b.buf || gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      if (b.data) gl.bufferData(gl.ARRAY_BUFFER, b.data, b.usage || gl.STATIC_DRAW);
      for (const [loc, size, off] of b.attrs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, b.stride * 4, off * 4);
        if (b.divisor) gl.vertexAttribDivisor(loc, b.divisor);
      }
      out.push(buf);
    }
    gl.bindVertexArray(null);
    return { vao: v, bufs: out };
  }
  resize(W, H) {
    const gl = this.gl;
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.cv.width = W; this.cv.height = H;
    const mk = (depthTex) => {
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const col = this.tex2D(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0);
      let dep;
      if (depthTex) { dep = this.tex2D(W, H, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); }
      else { dep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, dep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep); }
      const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('FBO incomplete ' + st);
      return { fb, col, dep, depthTex };
    };
    for (const k of ['fbU', 'fbS']) {
      const f = this[k];
      if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.col); if (f.depthTex) gl.deleteTexture(f.dep); else gl.deleteRenderbuffer(f.dep); }
    }
    this.fbU = mk(true); this.fbS = mk(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  setAssets(a) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texTarp);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a.tw, a.th, 0, gl.RGBA, gl.UNSIGNED_BYTE, a.tarp);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texCaus);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, a.causN, a.causN, a.causF, 0, gl.RED, gl.UNSIGNED_BYTE, a.caus);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.causLayers = a.causF;
    this.assets = true;
  }

  /* ---------------- static meshes ---------------- */
  buildStatic() {
    const gl = this.gl;
    // tarp: floor grid + 4 walls + lip strip over the rim top
    const t = [];
    const push = (p, n, uv, k) => t.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], k);
    const NX = 40, NZ = 78, y0 = -POOL.D;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const xa = POOL.x0 + POOL.W * i / NX, xb = POOL.x0 + POOL.W * (i + 1) / NX, za = POOL.z0 + POOL.L * j / NZ, zb = POOL.z0 + POOL.L * (j + 1) / NZ;
      const q = [[xa, za, i / NX, j / NZ], [xb, za, (i + 1) / NX, j / NZ], [xb, zb, (i + 1) / NX, (j + 1) / NZ], [xa, zb, i / NX, (j + 1) / NZ]];
      for (const k of [0, 2, 1, 0, 3, 2]) push([q[k][0], y0, q[k][1]], [0, 1, 0], [q[k][2], q[k][3]], 0);
    }
    const wall = (ax, az, bx, bz, n) => {
      const len = Math.hypot(bx - ax, bz - az), seg = Math.ceil(len / 0.02), top = POOL.RH + 0.004;
      for (let s = 0; s < seg; s++) {
        const t0 = s / seg, t1 = (s + 1) / seg;
        const p0 = [lerp(ax, bx, t0), lerp(az, bz, t0)], p1 = [lerp(ax, bx, t1), lerp(az, bz, t1)];
        const q = [[p0[0], y0 - 0.01, p0[1], t0 * len], [p1[0], y0 - 0.01, p1[1], t1 * len], [p1[0], top, p1[1], t1 * len], [p0[0], top, p0[1], t0 * len]];
        for (const k of [0, 1, 2, 0, 2, 3]) push([q[k][0], q[k][1], q[k][2]], n, [q[k][3] + ax * 3 + az * 5, q[k][1]], 1);
      }
    };
    wall(POOL.x0, POOL.z0, POOL.x1, POOL.z0, [0, 0, 1]); wall(POOL.x1, POOL.z1, POOL.x0, POOL.z1, [0, 0, -1]);
    wall(POOL.x0, POOL.z1, POOL.x0, POOL.z0, [1, 0, 0]); wall(POOL.x1, POOL.z0, POOL.x1, POOL.z1, [-1, 0, 0]);
    const lipW = 0.032, ly = POOL.RH + 0.004;
    const lip = (xa, za, xb, zb) => { const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]]; for (const k of [0, 2, 1, 0, 3, 2]) push([q[k][0], ly, q[k][1]], [0, 1, 0], [q[k][0] * 3 + q[k][1] * 2, 0], 2); };
    lip(POOL.x0 - lipW, POOL.z0 - lipW, POOL.x1 + lipW, POOL.z0); lip(POOL.x0 - lipW, POOL.z1, POOL.x1 + lipW, POOL.z1 + lipW);
    lip(POOL.x0 - lipW, POOL.z0, POOL.x0, POOL.z1); lip(POOL.x1, POOL.z0, POOL.x1 + lipW, POOL.z1);
    this.tarpN = t.length / 9;
    this.vTarp = this.vao([{ data: new Float32Array(t), stride: 9, attrs: [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 1, 8]] }]);
    // water surface quad
    const wq = [POOL.x0 - 0.003, -0.004, POOL.z0 - 0.003, POOL.x1 + 0.003, -0.004, POOL.z0 - 0.003, POOL.x1 + 0.003, -0.004, POOL.z1 + 0.003,
      POOL.x0 - 0.003, -0.004, POOL.z0 - 0.003, POOL.x1 + 0.003, -0.004, POOL.z1 + 0.003, POOL.x0 - 0.003, -0.004, POOL.z1 + 0.003];
    this.vWater = this.vao([{ data: new Float32Array(wq), stride: 3, attrs: [[0, 3, 0]] }]);
    // environment: rim boxes, ground, tarp clips
    const e = [], RW = POOL.RW, RH = POOL.RH, GY = -0.42;
    boxGeom(e, POOL.x0 - RW, GY, POOL.z0 - RW, POOL.x0, RH, POOL.z1 + RW, [1, 0, 0], 1, ['py', 'nx', 'pz', 'nz']);
    boxGeom(e, POOL.x1, GY, POOL.z0 - RW, POOL.x1 + RW, RH, POOL.z1 + RW, [1, 0, 0], 1, ['py', 'px', 'pz', 'nz']);
    boxGeom(e, POOL.x0, GY, POOL.z0 - RW, POOL.x1, RH, POOL.z0, [0, 0, 0], 1, ['py', 'nz']);
    boxGeom(e, POOL.x0, GY, POOL.z1, POOL.x1, RH, POOL.z1 + RW, [0, 0, 0], 1, ['py', 'pz']);
    const G0 = 3.5;
    e.push(...[-G0, GY, -G0, 0, 1, 0, 0, 0, 0, 2, -G0, GY, G0, 0, 1, 0, 0, 0, 0, 2, G0, GY, G0, 0, 1, 0, 0, 0, 0, 2,
      -G0, GY, -G0, 0, 1, 0, 0, 0, 0, 2, G0, GY, G0, 0, 1, 0, 0, 0, 0, 2, G0, GY, -G0, 0, 1, 0, 0, 0, 0, 2]);
    const clip = (x, z, alongX) => { const a = alongX ? 0.012 : 0.006, b = alongX ? 0.006 : 0.012; boxGeom(e, x - a, RH, z - b, x + a, RH + 0.012, z + b, [0.6, 0.6, 0.65], 5); };
    for (let x = POOL.x0 + 0.12; x < POOL.x1 - 0.05; x += 0.2) { clip(x, POOL.z0 - 0.016, true); clip(x, POOL.z1 + 0.016, true); }
    for (let z = POOL.z0 + 0.18; z < POOL.z1 - 0.05; z += 0.24) { clip(POOL.x0 - 0.016, z, false); clip(POOL.x1 + 0.016, z, false); }
    // a little stool + bucket beyond the rim for night-market flavour
    boxGeom(e, 0.56, GY, 0.30, 0.78, -0.12, 0.52, [0.85, 0.20, 0.18], 0);
    boxGeom(e, -0.80, GY, -0.30, -0.58, -0.20, -0.08, [0.20, 0.45, 0.85], 0);
    this.envN = e.length / 10;
    this.vEnv = this.vao([{ data: new Float32Array(e), stride: 10, attrs: [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]] }]);
    // bulbs (icosahedron) + sockets
    const ico = this.icoGeom(0.026, [1, 1, 1], 3);
    boxGeom(ico, -0.011, 0.020, -0.011, 0.011, 0.048, 0.011, [0.16, 0.14, 0.18], 0);
    this.bulbN = ico.length / 10;
    this.vBulb = this.vao([{ data: new Float32Array(ico), stride: 10, attrs: [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]] }]);
    this.vLines = this.vao([{ data: new Float32Array(6 * 6 * 2), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]], usage: gl.DYNAMIC_DRAW }]);
    // poi frame: torus ring + flat handle
    const pf = [], RS = 22, SS = 4, rr = 0.10;
    const tor = (a, b) => [Math.cos(a) * (1 + rr * Math.cos(b)), rr * Math.sin(b) * 0.8, Math.sin(a) * (1 + rr * Math.cos(b))];
    const pushTri = (A, B, C, col, mat) => {
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
      for (const q of [A, B, C]) pf.push(q[0], q[1], q[2], nx / l, ny / l, nz / l, col[0], col[1], col[2], mat);
    };
    for (let i = 0; i < RS; i++) for (let j = 0; j < SS; j++) {
      const a0 = i / RS * TAU, a1 = (i + 1) / RS * TAU, b0 = j / SS * TAU + TAU / 8, b1 = (j + 1) / SS * TAU + TAU / 8;
      const A = tor(a0, b0), B = tor(a1, b0), C = tor(a1, b1), D = tor(a0, b1);
      pushTri(A, C, B, [1, 1, 1], 4); pushTri(A, D, C, [1, 1, 1], 4);
    }
    boxGeom(pf, -0.13, -0.05, 1.0, 0.13, 0.06, 2.35, [1, 1, 1], 4);   // flat handle toward the player's hand
    this.poiFrameN = pf.length / 10;
    this.vPoiFrame = this.vao([{ data: new Float32Array(pf), stride: 10, attrs: [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]] }]);
    // unit-length grip extension: in the AR close-up the handle keeps going off the screen corner (held in hand)
    const pg = []; boxGeom(pg, -0.13, -0.05, 0, 0.13, 0.06, 1, [1, 1, 1], 4, ['py', 'ny', 'px', 'nx']);
    this.poiGripN = pg.length / 10;
    this.vPoiGrip = this.vao([{ data: new Float32Array(pg), stride: 10, attrs: [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]] }]);
    // poi paper
    const pp = [];
    for (const tr of PAPER.tris) for (const q of [tr.a, tr.b, tr.c]) pp.push(q[0], q[1], q[2], tr.thr);
    this.paperN = pp.length / 4;
    this.vPaper = this.vao([{ data: new Float32Array(pp), stride: 4, attrs: [[0, 4, 0]] }]);
    // hose tube
    const hz = [], HS = 6, pts = HOSE_PTS;
    const frame = (i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      let ux = 0, uy = 1, uz = 0; if (Math.abs(ty) > 0.9) { ux = 1; uy = 0; }
      let nx = uy * tz - uz * ty, ny = uz * tx - ux * tz, nz = ux * ty - uy * tx; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      return [[nx, ny, nz], [bx, by, bz]];
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const f0 = frame(i), f1 = frame(i + 1);
      for (let s = 0; s < HS; s++) {
        const ring = (p, f, k) => { const a = k / HS * TAU, c = Math.cos(a), sn = Math.sin(a); const n = [f[0][0] * c + f[1][0] * sn, f[0][1] * c + f[1][1] * sn, f[0][2] * c + f[1][2] * sn]; return [p[0] + n[0] * HOSE_R, p[1] + n[1] * HOSE_R, p[2] + n[2] * HOSE_R, n[0], n[1], n[2]]; };
        const A = ring(pts[i], f0, s), B = ring(pts[i + 1], f1, s), C = ring(pts[i + 1], f1, s + 1), D = ring(pts[i], f0, s + 1);
        for (const q of [A, B, C, A, C, D]) hz.push(...q);
      }
    }
    this.hoseN = hz.length / 6;
    this.vHose = this.vao([{ data: new Float32Array(hz), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]] }]);
    // fish: per species mesh + instance buffer
    this.fishV = [];
    for (let sp = 0; sp < 4; sp++) {
      const geo = fishGeom(sp);
      const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, 96 * 12 * 4, gl.DYNAMIC_DRAW);
      const v = this.vao([
        { data: geo, stride: 8, attrs: [[0, 3, 0], [1, 3, 3], [2, 2, 6]] },
        { buf: inst, stride: 12, divisor: 1, attrs: [[3, 4, 0], [4, 4, 4], [5, 4, 8]] },
      ]);
      this.fishV.push({ vao: v.vao, inst, n: geo.length / 8, data: new Float32Array(96 * 12), count: 0 });
    }
    // dynamic point buffers
    this.ptsData = new Float32Array(1600 * 8);
    this.vPts = this.vao([{ data: this.ptsData.byteLength, stride: 8, attrs: [[0, 4, 0], [1, 4, 4]], usage: gl.DYNAMIC_DRAW }]);
    this.fsh = new Float32Array(48 * 4); this.fdir = new Float32Array(48 * 2);
  }
  icoGeom(r, col, mat) {
    const t = (1 + Math.sqrt(5)) / 2;
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l * r); });
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const out = [];
    for (const f of F) {
      const a = V[f[0]], b = V[f[1]], c = V[f[2]];
      const n = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]; const l = Math.hypot(...n);
      for (const q of [a, b, c]) out.push(q[0], q[1] - r * 0.15, q[2], n[0] / l, n[1] / l, n[2] / l, col[0], col[1], col[2], mat);
    }
    return out;
  }

  /* ---------------- per-frame ---------------- */
  common(p, clip) {
    const gl = this.gl, u = p.u;
    gl.uniformMatrix4fv(u.u_vp || null, false, G.vp);
    gl.uniform3fv(u.u_cam || null, G.camPos);
    gl.uniform1f(u.u_time || null, G.t);
    gl.uniform4f(u.u_pool || null, POOL.x0, POOL.z0, POOL.W, POOL.L);
    gl.uniform1f(u.u_poolD || null, POOL.D);
    gl.uniform1i(u.u_ripple || null, 0);
    gl.uniform3fv(u.u_bulbP || null, this.bulbP);
    gl.uniform3fv(u.u_bulbC || null, this.bulbC);
    gl.uniform3f(u.u_amb || null, 0.20, 0.25, 0.42);
    gl.uniform1f(u.u_clip || null, clip);
  }
  use(p, clip) { this.gl.useProgram(p.p); this.common(p, clip); return p.u; }
  causUniform(u) {
    const n = this.causLayers, f = (G.t * 4.2) % n, f0 = Math.floor(f);
    this.gl.uniform3f(u.u_causF || null, f0, f - f0, (f0 + 1) % n);
  }
  prepare() {
    const gl = this.gl;
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { this.bulbP[i * 3 + k] = BULBS[i].p[k]; this.bulbC[i * 3 + k] = BULBS[i].c[k]; }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texRipple);
    if (G.ripples.dirty) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RIP_NX, RIP_NZ, gl.RED, gl.FLOAT, G.ripples.h); G.ripples.dirty = false; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texTarp);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texCaus);
    // fish instances + shadow casters
    for (const f of this.fishV) f.count = 0;
    let ns = 0;
    for (const f of G.fish) {
      const fv = this.fishV[f.sp]; if (fv.count >= 96) continue;
      const o = fv.count * 12, d = fv.data;
      d[o] = f.x; d[o + 1] = f.y; d[o + 2] = f.z; d[o + 3] = f.len;
      d[o + 4] = f.yaw; d[o + 5] = f.pitch; d[o + 6] = f.phase; d[o + 7] = f.bend;
      d[o + 8] = f.sp; d[o + 9] = f.seed; d[o + 10] = f.flop; d[o + 11] = f.roll;
      fv.count++;
      if (ns < 48 && f.y < 0.2) {
        this.fsh[ns * 4] = f.x; this.fsh[ns * 4 + 1] = f.z; this.fsh[ns * 4 + 2] = f.len; this.fsh[ns * 4 + 3] = f.y;
        this.fdir[ns * 2] = Math.cos(f.yaw); this.fdir[ns * 2 + 1] = Math.sin(f.yaw); ns++;
      }
    }
    this.fshN = ns;
    for (const f of this.fishV) if (f.count) { gl.bindBuffer(gl.ARRAY_BUFFER, f.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.data, 0, f.count * 12); }
    // points: [under list][above list][glow list]
    const d = this.ptsData; let n = 0;
    const put = (x, y, z, s, r, g, b, st) => { if (n >= 1600) return; const o = n * 8; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = s; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = st; n++; };
    for (const q of G.bubbles.b) put(q.x, q.y, q.z, q.r * 4.4, 0.92, 0.98, 1.0, 1);
    for (const p of G.parts.a) if (p.k === 2 && p.fl && p.sink > 0.004) put(p.x, p.y, p.z, p.s, 0.86, 0.90, 0.92, 2);
    this.ptsUnder = n;
    for (const p of G.parts.a) {
      if (p.k === 0) put(p.x, p.y, p.z, p.s * 2.6, p.s > 0.004 ? 1.0 : 0.80, p.s > 0.004 ? 1.0 : 0.94, 1.0, 0);
      else if (p.k === 2 && !(p.fl && p.sink > 0.004)) put(p.x, p.y + 0.002, p.z, p.s, 0.98, 0.98, 0.96, 2);
      else if (p.k === 4 && p.t >= 0) { const k = p.t / p.life; put(p.x, G.ripples.sample(p.x, p.z) + 0.002, p.z, p.s0 * (1 + k * (p.grow || 2.5)), 0.85, 0.95, 1.0, 4); }
    }
    for (const f of G.bubbles.foam) put(f.x, G.ripples.sample(f.x, f.z) + 0.003, f.z, f.r * 3.6, 0.95, 0.99, 1.0, 1);
    this.ptsAbove = n - this.ptsUnder;
    const g0 = n;
    // bulbs that end up right next to the (low, AR close-up) camera fade out instead of blooming over the screen
    for (const b of BULBS) b.nf = clamp((Math.hypot(b.p[0] - G.camPos[0], b.p[1] - G.camPos[1], b.p[2] - G.camPos[2]) - 0.22) / 0.22, 0, 1);
    for (const b of BULBS) if (b.vis && b.nf > 0.02) { const f = b.nf; put(b.p[0], b.p[1], b.p[2], 0.42, f, 0.70 * f, 0.32 * f, 3); put(b.p[0], b.p[1], b.p[2], 0.13, f, 0.92 * f, 0.62 * f, 3); }
    this.ptsGlow = n - g0;
    this.ptsTotal = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vPts.bufs[0]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 8);
    // cables
    const L = new Float32Array(36); let li = 0;
    for (const b of BULBS) if (b.vis && b.nf > 0.5) { L.set([b.p[0], b.p[1] + 0.045, b.p[2], 0.05, 0.04, 0.06, b.p[0] + 0.02, 3.0, b.p[2] - 0.15, 0.05, 0.04, 0.06], li); li += 12; }
    this.lineN = li / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vLines.bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L, 0, li);
  }
  blendOn(additive) {
    const gl = this.gl; gl.enable(gl.BLEND); gl.depthMask(false);
    if (additive) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);   // keep the id/mask in dst alpha
  }
  blendOff() { const gl = this.gl; gl.disable(gl.BLEND); gl.depthMask(true); }
  drawTarp(clip) {
    const gl = this.gl, u = this.use(this.P.tarp, clip);
    gl.uniform1i(u.u_tarp || null, 1); gl.uniform1i(u.u_caus || null, 2); this.causUniform(u);
    gl.uniform4fv(u.u_fsh || null, this.fsh); gl.uniform2fv(u.u_fdir || null, this.fdir); gl.uniform1i(u.u_fn || null, this.fshN);
    const P = G.poi;
    if (P && P.state !== 'leave' && P.state !== 'enter') gl.uniform4f(u.u_poiS || null, P.x, P.y, P.z, POI_R);
    else gl.uniform4f(u.u_poiS || null, 0, 0, 0, 0);
    gl.uniform1f(u.u_poiPaper || null, P ? clamp(1 - P.tear * 1.1, 0, 1) * (1 - P.wet * 0.4) : 0);
    gl.bindVertexArray(this.vTarp.vao); gl.drawArrays(gl.TRIANGLES, 0, this.tarpN);
  }
  drawFish(clip, mask) {
    const gl = this.gl, u = this.use(this.P.fish, clip);
    gl.uniform1i(u.u_caus || null, 2); this.causUniform(u); gl.uniform1f(u.u_mask || null, mask);
    for (const f of this.fishV) if (f.count) { gl.bindVertexArray(f.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, f.n, f.count); }
  }
  drawPoi(clip, mask) {
    const P = G.poi; if (!P) return;
    const gl = this.gl, M = poiMatrix(P);
    let u = this.use(this.P.mesh, clip);
    gl.uniformMatrix4fv(u.u_model || null, false, M); gl.uniform1f(u.u_mask || null, mask);
    const pink = P.idx % 2 === 1, tc = (i) => PAL[i];
    gl.uniform3fv(u.u_tintL || null, tc(pink ? 31 : 29)); gl.uniform3fv(u.u_tint || null, tc(pink ? 30 : 28)); gl.uniform3fv(u.u_tintD || null, tc(pink ? 22 : 27));
    gl.bindVertexArray(this.vPoiFrame.vao); gl.drawArrays(gl.TRIANGLES, 0, this.poiFrameN);
    if (G.cu > 0.01) {
      const len = 1.6 * G.cu, ez = poiDir(P, 0, 0, 1), o = 2.3 * POI_R, Mg = new Float32Array(M);
      Mg[8] *= len; Mg[9] *= len; Mg[10] *= len;
      Mg[12] = P.x + ez[0] * o; Mg[13] = P.y + ez[1] * o; Mg[14] = P.z + ez[2] * o;
      gl.uniformMatrix4fv(u.u_model || null, false, Mg);
      gl.bindVertexArray(this.vPoiGrip.vao); gl.drawArrays(gl.TRIANGLES, 0, this.poiGripN);
    }
    u = this.use(this.P.paper, clip);
    gl.uniformMatrix4fv(u.u_model || null, false, M);
    gl.uniform1f(u.u_sag || null, P.sag); gl.uniform1f(u.u_flut || null, P.inWater ? P.strain : 0);
    gl.uniform1f(u.u_tear || null, P.tear); gl.uniform1f(u.u_wet || null, P.wet); gl.uniform1f(u.u_see || null, G.cu);
    this.blendOn(false);
    gl.bindVertexArray(this.vPaper.vao); gl.drawArrays(gl.TRIANGLES, 0, this.paperN);
    this.blendOff();
  }
  drawHose(clip) {
    const gl = this.gl; this.use(this.P.hose, clip);
    this.blendOn(false); gl.depthMask(true);
    gl.bindVertexArray(this.vHose.vao); gl.drawArrays(gl.TRIANGLES, 0, this.hoseN);
    this.blendOff();
  }
  drawPoints(first, count, clip, additive) {
    if (!count) return;
    const gl = this.gl, u = this.use(this.P.pts, clip);
    gl.uniform1f(u.u_focal || null, G.focal);
    this.blendOn(additive);
    gl.bindVertexArray(this.vPts.vao); gl.drawArrays(gl.POINTS, first, count);
    this.blendOff();
  }
  render() {
    const gl = this.gl, W = this.W, H = this.H;
    if (!W || !G.vp) return;
    this.prepare();
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    // ---------------- pass 1: underwater ----------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbU.fb); gl.viewport(0, 0, W, H);
    gl.clearColor(0.10, 0.42, 0.80, 0.0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.blendOff();
    this.drawTarp(1);
    this.drawFish(1, 0.2);      // mask < 0.3: no dark edge around fish (it read as a black frame on deep ones)
    this.drawPoi(1, 0.6);
    this.drawHose(1);
    this.drawPoints(0, this.ptsUnder, 1, false);
    // ---------------- pass 2: scene ----------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbS.fb); gl.viewport(0, 0, W, H);
    gl.clearColor(0.035, 0.03, 0.06, 0.0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let u = this.use(this.P.mesh, 0);
    gl.uniformMatrix4fv(u.u_model || null, false, this.ident); gl.uniform1f(u.u_mask || null, 0); gl.uniform3f(u.u_tint || null, 1, 1, 1);
    gl.bindVertexArray(this.vEnv.vao); gl.drawArrays(gl.TRIANGLES, 0, this.envN);
    this.drawTarp(-1);
    u = this.use(this.P.water, 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.fbU.col);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.fbU.dep);
    gl.uniform1i(u.u_under || null, 3); gl.uniform1i(u.u_underD || null, 4);
    gl.uniformMatrix4fv(u.u_ivp || null, false, G.ivp); gl.uniform2f(u.u_res || null, W, H);
    gl.uniform1f(u.u_cell || null, POOL.W / RIP_NX); gl.uniform1f(u.u_slope || null, 2.6);
    gl.bindVertexArray(this.vWater.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.drawHose(-1);
    this.drawFish(-1, 0.0);     // fish out of the water (in the net) get no ink outline either
    this.drawPoi(-1, 0.5);
    // bulbs + cables
    u = this.use(this.P.mesh, 0);
    gl.uniform1f(u.u_mask || null, 0.75); gl.uniform3f(u.u_tint || null, 1, 1, 1);
    gl.bindVertexArray(this.vBulb.vao);
    for (const b of BULBS) if (b.vis && b.nf > 0.5) { const m = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, b.p[0], b.p[1], b.p[2], 1]); gl.uniformMatrix4fv(u.u_model || null, false, m); gl.drawArrays(gl.TRIANGLES, 0, this.bulbN); }
    this.use(this.P.line, 0); gl.bindVertexArray(this.vLines.vao); gl.drawArrays(gl.LINES, 0, this.lineN);
    this.drawPoints(this.ptsUnder, this.ptsAbove, 0, false);
    gl.disable(gl.DEPTH_TEST);
    this.drawPoints(this.ptsUnder + this.ptsAbove, this.ptsGlow, 0, true);
    // ---------------- pass 3: post ----------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(this.P.post.p); u = this.P.post.u;
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.fbS.col);
    gl.uniform1i(u.u_scene || null, 5); gl.uniform3fv(u.u_pal || null, this.pal); gl.uniform2f(u.u_res || null, W, H);
    const sh = G.shake > 0 ? Math.round(G.shake * 7) : 0;
    gl.uniform2f(u.u_shake || null, sh ? rndi(-sh, sh) * 0.5 | 0 : 0, sh ? rndi(-sh, sh) * 0.5 | 0 : 0);
    gl.uniform1f(u.u_dither || null, 0.115); gl.uniform1f(u.u_fade || null, G.fade); gl.uniform1f(u.u_vig || null, 0.55);
    // impact flash (Sakurai #221): a bright frame, a darker one, then a soft fade - so it reads on a bright pool too
    const fl = G.flash; let fa = 0;
    if (fl) fa = fl.t < 0.045 ? fl.s : fl.t < 0.09 ? -0.35 * fl.s : fl.s * 0.35 * Math.max(0, 1 - (fl.t - 0.09) / 0.13);
    gl.uniform4f(u.u_flash || null, fl ? fl.col[0] : 0, fl ? fl.col[1] : 0, fl ? fl.col[2] : 0, fa);
    gl.bindVertexArray(this.vaoEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
  }
}

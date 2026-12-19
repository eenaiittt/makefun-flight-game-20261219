// Sky Lantern Run — procedural archipelago, course and geometry builders.
// Everything is generated from a fixed seed: the same islands, rings and
// lanterns greet every pilot, and screenshots are reproducible.

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Island peaks: [x, z, radius, height]. The home island sits south of centre
// with the runway on its flat western shelf; the course tours the rest.
export const PEAKS = [
  [-350, 950, 1050, 150], [650, 500, 700, 210], [-1250, 250, 800, 260],
  [350, -350, 950, 330], [-950, -850, 850, 300], [1250, -750, 900, 360],
  [-250, -1550, 1000, 390], [1450, 350, 650, 180], [-1850, -350, 700, 230],
  [850, -1650, 800, 300], [-1650, 1150, 650, 170], [1750, 1250, 700, 150],
  [150, 1650, 800, 120], [-650, -2250, 900, 340], [1250, -2250, 850, 280],
];

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
export function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.1, z * 2.1) * 0.3
    + valueNoise(x * 4.3, z * 4.3) * 0.15;
}

// Runway: a northbound strip on the home island. Heading 0 faces -z.
export const RUNWAY = { x: -350, z: 1050, length: 620, width: 46, y: 26 };

export function terrainHeight(x, z) {
  let h = -14;
  for (const [px, pz, r, ph] of PEAKS) {
    const d = Math.hypot(x - px, z - pz) / r;
    if (d < 1.6) h += ph * Math.pow(Math.max(0, 1 - d * d), 1.7);
  }
  const ridge = (fbm(x / 420 + 9, z / 420 + 3) - 0.5) * 90;
  h += ridge * smooth(-5, 90, h);
  h += (fbm(x / 90, z / 90) - 0.5) * 9 * smooth(0, 60, h);
  // Flatten the airfield shelf so take-off and landing have honest ground.
  const dx = Math.abs(x - RUNWAY.x) / 250;
  const dz = Math.abs(z - RUNWAY.z) / 820;
  const shelf = smooth(1.15, 0.55, Math.max(dx, dz));
  return lerp(h, RUNWAY.y, shelf);
}

// Twelve rings: a grand tour — climb out, weave the peaks, skim the harbour,
// then a descending final that lines up with the runway.
export const RINGS = [
  { x: -350, y: 150, z: 250, r: 52 }, { x: -150, y: 235, z: -250, r: 50 },
  { x: 420, y: 320, z: -620, r: 48 }, { x: 1050, y: 275, z: -980, r: 48 },
  { x: 620, y: 430, z: -1500, r: 46 }, { x: -80, y: 500, z: -1780, r: 46 },
  { x: -820, y: 420, z: -1350, r: 48 }, { x: -1180, y: 330, z: -650, r: 50 },
  { x: -1350, y: 250, z: 80, r: 52 }, { x: -1050, y: 190, z: 700, r: 54 },
  { x: -700, y: 150, z: 1250, r: 56 }, { x: -430, y: 105, z: 1620, r: 58 },
];
for (let i = 0; i < RINGS.length; i++) {
  const a = RINGS[Math.max(0, i - 1)], b = RINGS[Math.min(RINGS.length - 1, i + 1)];
  RINGS[i].yaw = Math.atan2(b.x - a.x, -(b.z - a.z));
  RINGS[i].pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
}

// Sky lanterns drifting near the course: bonus points for a close pass.
export function makeLanterns() {
  const rng = makeRng(20261219);
  const out = [];
  for (let i = 0; i < 46; i++) {
    const ring = RINGS[Math.floor(rng() * RINGS.length)];
    out.push({
      x: ring.x + (rng() - 0.5) * 560,
      y: ring.y + (rng() - 0.5) * 150,
      z: ring.z + (rng() - 0.5) * 560,
      phase: rng() * Math.PI * 2, taken: false,
    });
  }
  return out;
}

// ---- tiny geometry kit: vertices are [x,y,z, nx,ny,nz, r,g,b, emissive] ----
export class Mesh {
  constructor() { this.v = []; }
  tri(a, b, c, color, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c])
      this.v.push(p[0], p[1], p[2], nx, ny, nz, color[0], color[1], color[2], emissive);
  }
  quad(a, b, c, d, color, emissive = 0) {
    this.tri(a, b, c, color, emissive); this.tri(a, c, d, color, emissive);
  }
  // Axis-aligned box, optionally yawed about its centre.
  box(cx, cy, cz, sx, sy, sz, color, yaw = 0, emissive = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const x = sx / 2, y = sy / 2, z = sz / 2;
    this.quad(P(-x, y, -z), P(x, y, -z), P(x, y, z), P(-x, y, z), color, emissive);
    this.quad(P(-x, -y, z), P(x, -y, z), P(x, -y, -z), P(-x, -y, -z), color, emissive);
    this.quad(P(-x, -y, -z), P(x, -y, -z), P(x, y, -z), P(-x, y, -z), color, emissive);
    this.quad(P(x, -y, z), P(-x, -y, z), P(-x, y, z), P(x, y, z), color, emissive);
    this.quad(P(-x, -y, z), P(-x, -y, -z), P(-x, y, -z), P(-x, y, z), color, emissive);
    this.quad(P(x, -y, -z), P(x, -y, z), P(x, y, z), P(x, y, -z), color, emissive);
  }
  cone(cx, cy, cz, r, h, color, seg = 7, emissive = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.tri([cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r],
        [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        [cx, cy + h, cz], color, emissive);
    }
  }
  cylinder(cx, cy, cz, r, h, color, seg = 10, emissive = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p = (a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      this.quad(p(a0, cy), p(a1, cy), p(a1, cy + h), p(a0, cy + h), color, emissive);
      this.tri([cx, cy + h, cz], p(a0, cy + h), p(a1, cy + h), color, emissive);
    }
  }
  sphere(cx, cy, cz, r, color, emissive = 0, squash = 1) {
    const seg = 9, rings = 6;
    const P = (i, j) => {
      const th = i / seg * Math.PI * 2, ph = j / rings * Math.PI;
      return [cx + Math.cos(th) * Math.sin(ph) * r,
        cy + Math.cos(ph) * r * squash, cz + Math.sin(th) * Math.sin(ph) * r];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < rings; j++)
      this.quad(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), color, emissive);
  }
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const SAND = [0.93, 0.78, 0.52], GRASS = [0.32, 0.58, 0.30], FOREST = [0.16, 0.42, 0.26];
const ROCK = [0.52, 0.44, 0.42], SNOW = [0.97, 0.95, 0.92], MEADOW = [0.55, 0.70, 0.32];

export function terrainColor(h, slope, x, z) {
  let c = h < 4 ? SAND : h < 55 ? mix(GRASS, MEADOW, fbm(x / 160, z / 160))
    : h < 250 ? mix(FOREST, GRASS, fbm(x / 200 + 4, z / 200))
    : h < 350 ? mix(ROCK, FOREST, 0.55) : mix(ROCK, SNOW, smooth(330, 430, h));
  if (slope > 0.55) c = mix(c, ROCK, smooth(0.55, 1.1, slope));
  const warm = 0.92 + fbm(x / 55, z / 55) * 0.16;
  return [c[0] * warm, c[1] * warm, c[2] * warm];
}

export function buildTerrain() {
  const mesh = new Mesh(), N = 150, SIZE = 6800;
  const H = [];
  for (let j = 0; j <= N; j++) {
    H.push([]);
    for (let i = 0; i <= N; i++)
      H[j].push(terrainHeight(-SIZE / 2 + i / N * SIZE, -SIZE / 2 + j / N * SIZE));
  }
  const P = (i, j) => [-SIZE / 2 + i / N * SIZE, H[j][i], -SIZE / 2 + j / N * SIZE];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const [x, , z] = P(i, j);
    const slope = Math.abs(H[j][i + 1] - H[j][i]) / (SIZE / N)
      + Math.abs(H[j + 1][i] - H[j][i]) / (SIZE / N);
    const c = terrainColor((H[j][i] + H[j + 1][i + 1]) / 2, slope, x, z);
    mesh.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), c);
  }
  return mesh;
}

export function buildProps() {
  const m = new Mesh(), rng = makeRng(77123);
  const { x: rx, z: rz, length: L, width: W, y: ry } = RUNWAY;
  // Runway slab, threshold bars, centreline dashes and glowing edge lights.
  m.box(rx, ry + 0.4, rz, W + 10, 0.8, L + 30, [0.23, 0.24, 0.30]);
  m.box(rx, ry + 0.9, rz, W, 0.3, L, [0.16, 0.17, 0.22]);
  for (let i = 0; i < 14; i++)
    m.box(rx, ry + 1.15, rz - L / 2 + 34 + i * 42, 2.2, 0.25, 22, [0.96, 0.95, 0.9], 0, 0.25);
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++)
    m.box(rx + i * 8, ry + 1.15, rz + end * (L / 2 - 16), 4.5, 0.25, 26, [0.96, 0.95, 0.9], 0, 0.25);
  for (let i = 0; i <= 16; i++) for (const side of [-1, 1])
    m.sphere(rx + side * (W / 2 + 4), ry + 2.2, rz - L / 2 + i * (L / 16),
      1.5, [1, 0.72, 0.25], 1);
  // Apron, hangar, control tower and windsock beside the strip.
  m.box(rx + 95, ry + 0.5, rz + 120, 130, 1, 180, [0.36, 0.36, 0.40]);
  m.box(rx + 110, ry + 13, rz + 60, 74, 26, 54, [0.72, 0.34, 0.22]);
  m.box(rx + 110, ry + 28, rz + 60, 80, 5, 60, [0.42, 0.20, 0.16]);
  m.box(rx + 72, ry + 12, rz + 60, 3, 20, 40, [0.15, 0.20, 0.30], 0, 0.4);
  m.cylinder(rx + 88, ry, rz + 210, 9, 52, [0.92, 0.88, 0.80], 10);
  m.cylinder(rx + 88, ry + 52, rz + 210, 13, 11, [0.16, 0.34, 0.48], 10, 0.55);
  m.cone(rx + 88, ry + 63, rz + 210, 15, 8, [0.75, 0.30, 0.20], 10);
  m.cylinder(rx - 62, ry, rz - 190, 0.8, 24, [0.9, 0.9, 0.9], 6);
  m.cone(rx - 62, ry + 19, rz - 190, 4.5, 6, [1, 0.45, 0.15], 8, 0.3);

  // Pine forest wherever the ground is kind, thinning with altitude.
  let planted = 0;
  for (let tries = 0; tries < 9000 && planted < 1500; tries++) {
    const x = (rng() - 0.5) * 6000, z = (rng() - 0.5) * 6000;
    const h = terrainHeight(x, z);
    if (h < 7 || h > 260) continue;
    if (Math.abs(x - rx) < 150 && Math.abs(z - rz) < 480) continue;
    if (rng() < h / 340) continue;
    const s = 0.8 + rng() * 0.9;
    m.cylinder(x, h - 1, z, 1.1 * s, 7 * s, [0.36, 0.24, 0.16], 5);
    m.cone(x, h + 4 * s, z, 7.5 * s, 20 * s, mix(FOREST, [0.10, 0.34, 0.22], rng()), 7);
    m.cone(x, h + 13 * s, z, 5 * s, 15 * s, mix(FOREST, MEADOW, rng() * 0.5), 7);
    planted++;
  }

  // Harbour village: white walls, terracotta roofs, lit windows at dusk.
  const village = (cx, cz, n, spread) => {
    for (let i = 0; i < n; i++) {
      const x = cx + (rng() - 0.5) * spread, z = cz + (rng() - 0.5) * spread;
      const h = terrainHeight(x, z);
      if (h < 5 || h > 120) continue;
      const w = 16 + rng() * 16, d = 14 + rng() * 14, tall = 11 + rng() * 13;
      const yaw = rng() * Math.PI;
      m.box(x, h + tall / 2, z, w, tall, d, mix([0.95, 0.90, 0.80], [0.88, 0.72, 0.55], rng()), yaw);
      m.box(x, h + tall + 2.5, z, w + 3, 5, d + 3, mix([0.78, 0.36, 0.22], [0.62, 0.26, 0.18], rng()), yaw);
      m.box(x, h + tall * 0.55, z, w * 0.5, 4, d + 0.6, [1, 0.78, 0.38], yaw, 0.9);
    }
  };
  village(-80, 1250, 34, 420); village(880, 620, 22, 340);
  village(-1420, 420, 20, 330); village(1180, -420, 18, 320);

  // Lighthouse on the north-west point, beam housing glowing.
  const lx = -1720, lz = -520, lh = Math.max(10, terrainHeight(lx, lz));
  for (let i = 0; i < 5; i++)
    m.cylinder(lx, lh + i * 17, lz, 13 - i * 1.4, 17,
      i % 2 ? [0.94, 0.92, 0.88] : [0.82, 0.28, 0.20], 12);
  m.cylinder(lx, lh + 85, lz, 9, 12, [1, 0.85, 0.45], 10, 1);
  m.cone(lx, lh + 97, lz, 12, 11, [0.25, 0.25, 0.32], 10);

  // Hot-air balloons drifting over the harbour — pure sunset theatre.
  const balloonCols = [[0.90, 0.35, 0.25], [0.20, 0.55, 0.75], [0.95, 0.70, 0.20]];
  [[-700, 420, 300], [500, 520, -100], [-1500, 480, -900]].forEach(([x, y, z], i) => {
    m.sphere(x, y, z, 34, balloonCols[i], 0.08, 1.12);
    m.sphere(x, y + 4, z, 34.5, [0.96, 0.92, 0.85], 0.05, 0.45);
    m.box(x, y - 46, z, 13, 11, 13, [0.45, 0.30, 0.18]);
  });
  return m;
}

export function buildClouds() {
  const m = new Mesh(), rng = makeRng(4451);
  for (let i = 0; i < 64; i++) {
    const cx = (rng() - 0.5) * 6400, cz = (rng() - 0.5) * 6400;
    const cy = 700 + rng() * 360, base = 70 + rng() * 130;
    const tint = mix([1, 0.82, 0.72], [0.98, 0.94, 0.95], rng());
    for (let j = 0; j < 5; j++)
      m.sphere(cx + (rng() - 0.5) * base * 1.7, cy + (rng() - 0.5) * 26,
        cz + (rng() - 0.5) * base * 0.8, base * (0.45 + rng() * 0.4), tint, 0.18, 0.58);
  }
  return m;
}

// The little tourer you fly. Forward is -z, wings span x, up is +y.
// Cream and teal with a sunset-orange cheatline; nav lights glow.
export function buildPlane(gearDown = true) {
  const m = new Mesh();
  const cream = [0.97, 0.93, 0.84], teal = [0.08, 0.48, 0.52];
  const orange = [0.96, 0.45, 0.16], dark = [0.16, 0.18, 0.24];
  // Fuselage: tapered boxes from spinner to tail.
  m.box(0, 0, -4.6, 2.5, 2.7, 4.4, teal);
  m.box(0, 0.15, -1.2, 3.1, 3.3, 3.6, cream);
  m.box(0, 0.35, 2.2, 2.5, 2.7, 3.6, cream);
  m.box(0, 0.8, 5.6, 1.5, 1.9, 3.6, cream);
  m.box(0, 1.1, 8.6, 0.8, 1.2, 2.6, teal);
  m.box(0, -0.7, 0.6, 3.2, 0.8, 8.6, orange);           // cheatline belly
  m.box(0, 1.85, -0.9, 2.4, 1.5, 3.4, [0.35, 0.72, 0.85], 0, 0.45); // canopy glass
  m.box(0, 2.65, -0.9, 2.0, 0.35, 3.0, teal);            // canopy frame
  // High wing with orange tips and glowing nav lights.
  m.box(0, 2.35, -0.6, 17.5, 0.42, 3.1, cream);
  m.box(-8.1, 2.35, -0.6, 1.6, 0.5, 3.2, orange);
  m.box(8.1, 2.35, -0.6, 1.6, 0.5, 3.2, orange);
  m.sphere(-8.9, 2.35, -0.6, 0.42, [1, 0.15, 0.12], 1);
  m.sphere(8.9, 2.35, -0.6, 0.42, [0.2, 1, 0.4], 1);
  m.box(-3.4, 1.1, -0.6, 0.35, 2.6, 0.35, teal);         // wing struts
  m.box(3.4, 1.1, -0.6, 0.35, 2.6, 0.35, teal);
  // Tail feathers.
  m.box(0, 1.9, 9.4, 6.4, 0.35, 2.0, teal);
  m.box(0, 3.4, 9.5, 0.4, 3.6, 2.2, orange);
  m.sphere(0, 1.6, 10.6, 0.35, [1, 1, 1], 1);
  // Spinner; the propeller itself is drawn spinning, separately.
  m.cone(0, 0, -6.8, 0.85, 1.6, orange, 10);
  if (gearDown) {
    for (const side of [-1, 1]) {
      m.box(side * 1.9, -2.5, -1.4, 0.4, 2.6, 0.4, dark);
      m.cylinder(side * 1.9, -4.1, -1.4, 1.05, 0.7, dark, 10);
      m.box(side * 1.9, -3.75, -1.4, 0.8, 0.8, 0.8, cream);
    }
    m.box(0, -2.3, -5.2, 0.35, 2.2, 0.35, dark);
    m.cylinder(0, -3.7, -5.2, 0.8, 0.55, dark, 10);
  }
  return m;
}

export function buildPropeller(angle, throttle) {
  const m = new Mesh();
  const blur = throttle > 0.25;
  if (blur) {
    // Translucent-looking disc: pale segments the eye reads as motion.
    for (let i = 0; i < 12; i++) {
      const a = angle + i / 12 * Math.PI * 2;
      m.tri([0, 0, -7.05],
        [Math.cos(a) * 4.6, Math.sin(a) * 4.6, -7.05],
        [Math.cos(a + 0.42) * 4.6, Math.sin(a + 0.42) * 4.6, -7.05],
        [0.75, 0.78, 0.85], 0.12);
    }
  }
  for (const flip of [0, Math.PI]) {
    const a = angle + flip, dx = Math.cos(a), dy = Math.sin(a);
    m.quad([-dy * 0.42, dx * 0.42, -7.1], [dy * 0.42, -dx * 0.42, -7.1],
      [dx * 4.6 + dy * 0.3, dy * 4.6 - dx * 0.3, -7.1],
      [dx * 4.6 - dy * 0.3, dy * 4.6 + dx * 0.3, -7.1], [0.20, 0.16, 0.14]);
    m.sphere(dx * 4.55, dy * 4.55, -7.1, 0.34, [0.96, 0.75, 0.2], 0.3);
  }
  return m;
}

// A glowing course ring: tube segments in its own local frame (facing -z),
// plus four lantern pods so it reads from any angle.
export function buildRing(radius, color, emissive) {
  const m = new Mesh(), seg = 36, tube = 2.6;
  const P = (i, j) => {
    const a = i / seg * Math.PI * 2, b = j / 6 * Math.PI * 2;
    const rr = radius + Math.cos(b) * tube;
    return [Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(b) * tube];
  };
  for (let i = 0; i < seg; i++) for (let j = 0; j < 6; j++)
    m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), color, emissive);
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + Math.PI / 4;
    m.sphere(Math.cos(a) * radius, Math.sin(a) * radius, 0, 4.2,
      [1, 0.80, 0.35], 1);
  }
  return m;
}

export function buildLantern(glow) {
  const m = new Mesh();
  m.sphere(0, 0, 0, 3.4, [1, 0.62, 0.22], glow, 1.18);
  m.box(0, 4.1, 0, 2.4, 0.7, 2.4, [0.55, 0.30, 0.16]);
  m.box(0, -4.1, 0, 2.4, 0.7, 2.4, [0.55, 0.30, 0.16]);
  return m;
}

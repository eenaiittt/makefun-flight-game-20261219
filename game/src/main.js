// Sky Lantern Run — take off at golden hour, thread twelve glowing rings
// over the archipelago, gather sky lanterns, and land before dark.
// Keyboard and mouse; C swaps chase and cockpit views.

import { Mesh, RINGS, RUNWAY, buildClouds, buildLantern, buildPlane,
  buildProps, buildPropeller, buildRing, buildTerrain, makeLanterns,
  terrainHeight } from './world.js';
import { Renderer, mat } from './render.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = 180 / Math.PI;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let renderer;
try {
  renderer = new Renderer($('gl'));
} catch {
  $('fallback').style.display = 'grid';
  throw new Error('WebGL unavailable');
}
const hud = $('hud'), hctx = hud.getContext('2d');

// ---- static scene buffers -------------------------------------------------
function buildSea() {
  const m = new Mesh(), N = 42, S = 12000;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -S / 2 + i / N * S, x1 = -S / 2 + (i + 1) / N * S;
    const z0 = -S / 2 + j / N * S, z1 = -S / 2 + (j + 1) / N * S;
    const sparkle = ((i * 7 + j * 13) % 9) / 9;
    const c = [0.10 + sparkle * 0.10, 0.34 + sparkle * 0.12, 0.52 + sparkle * 0.10];
    m.quad([x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], c, 0.10);
  }
  return m;
}
const seaBuf = renderer.buffer(buildSea());
const terrainBuf = renderer.buffer(buildTerrain());
const propsBuf = renderer.buffer(buildProps());
const cloudBuf = renderer.buffer(buildClouds());
const planeGearBuf = renderer.buffer(buildPlane(true));
const planeCleanBuf = renderer.buffer(buildPlane(false));
const ringBufs = RINGS.map(r => renderer.buffer(buildRing(r.r, [1, 0.55, 0.18], 0.85)));
const ringDoneBuf = renderer.buffer(buildRing(50, [0.25, 0.95, 0.80], 0.55));
const ringNextBuf = renderer.buffer(buildRing(50, [1, 0.78, 0.22], 1.25));
const lanternBuf = renderer.buffer(buildLantern(1));
const propSlot = renderer.dynamicBuffer(4000);

// ---- game state ------------------------------------------------------------
const freshState = () => ({
  mode: 'title',           // title | flying | paused | done | crashed
  x: RUNWAY.x, y: RUNWAY.y + 4.2, z: RUNWAY.z + 235,
  yaw: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, vy: 0,
  gear: true, airborne: false, ring: 0, score: 0, lanternsGot: 0,
  time: 0, message: '', messageT: 0, cockpit: false, propAngle: 0,
  stall: false, best: Number(localStorage.getItem('sky-lantern-best') || 0),
});
let S = freshState();
let lanterns = makeLanterns();

function reset(toTitle = false) {
  const best = S.best;
  S = freshState();
  S.best = best;
  S.mode = toTitle ? 'title' : 'flying';
  lanterns = makeLanterns();
  say(toTitle ? '' : 'Throttle up with W — rotate at 75 kt', 4);
}
function say(text, seconds = 2.6) { S.message = text; S.messageT = seconds; }

// ---- input -----------------------------------------------------------------
const keys = new Set();
let mouseSteer = null;   // {x,y} in -1..1 while the pointer is held / moved
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key))
    e.preventDefault();
  keys.add(e.key.toLowerCase());
  audio.unlock();
  if (S.mode === 'title' && (e.key === 'Enter' || e.key === ' ')) reset();
  else if ((S.mode === 'done' || S.mode === 'crashed') && e.key.toLowerCase() === 'r') reset();
  else if (e.key.toLowerCase() === 'p' && (S.mode === 'flying' || S.mode === 'paused'))
    S.mode = S.mode === 'flying' ? 'paused' : 'flying';
  else if (e.key.toLowerCase() === 'c') { S.cockpit = !S.cockpit; say(S.cockpit ? 'Cockpit view' : 'Chase view', 1.4); }
  else if (e.key.toLowerCase() === 'g' && S.mode === 'flying') {
    S.gear = !S.gear; say(S.gear ? 'Gear down' : 'Gear up', 1.4); audio.clunk();
  } else if (e.key.toLowerCase() === 'm') audio.toggleMute();
  else if (e.key.toLowerCase() === 'r' && S.mode === 'flying') reset();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
$('gl').addEventListener('pointermove', e => {
  if (e.buttons || SHOT) mouseSteer = {
    x: (e.clientX / innerWidth - 0.5) * 2,
    y: (e.clientY / innerHeight - 0.5) * 2,
  };
});
$('gl').addEventListener('pointerdown', e => {
  audio.unlock();
  if (S.mode === 'title') reset();
  else if (S.mode === 'done' || S.mode === 'crashed') reset();
  mouseSteer = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
});
addEventListener('pointerup', () => { mouseSteer = null; });
addEventListener('wheel', e => {
  if (S.mode === 'flying')
    S.throttle = clamp(S.throttle - Math.sign(e.deltaY) * 0.08, 0, 1);
}, { passive: true });

// ---- procedural audio: engine, wind and chimes, no assets -----------------
const audio = {
  ctx: null, muted: false,
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    try {
      const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = ctx.createGain(); this.master.gain.value = 0.5;
      this.master.connect(ctx.destination);
      this.engine = ctx.createOscillator(); this.engine.type = 'sawtooth';
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 420;
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      this.engine.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
      this.engine.start();
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.wind = ctx.createBufferSource(); this.wind.buffer = noise; this.wind.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      this.wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
      this.wind.start();
    } catch { /* silent skies are fine */ }
  },
  update(speed, throttle, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engine.frequency.setTargetAtTime(52 + throttle * 95 + speed * 0.35, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.075 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(flying ? clamp(speed / 900, 0, 0.13) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 5, t, 0.2);
  },
  tone(freq, dur = 0.35, gain = 0.16, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  },
  chime(perfect) {
    this.tone(perfect ? 1180 : 880, 0.5, 0.18);
    this.tone(perfect ? 1770 : 1320, 0.65, 0.14, 0.09);
    if (perfect) this.tone(2360, 0.8, 0.10, 0.18);
  },
  clunk() { this.tone(120, 0.18, 0.20); },
  thud() { this.tone(64, 0.7, 0.30); this.tone(48, 0.9, 0.24, 0.05); },
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    say(this.muted ? 'Sound off' : 'Sound on', 1.2);
  },
};

// ---- flight model -----------------------------------------------------------
function step(dt) {
  if (S.mode !== 'flying') { audio.update(0, 0, false); return; }
  S.time += dt;
  S.messageT = Math.max(0, S.messageT - dt);

  const up = keys.has('w') || keys.has('shift');
  const down = keys.has('s') || keys.has('control');
  if (up) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (down) S.throttle = clamp(S.throttle - dt * 0.7, 0, 1);
  if (keys.has('x')) S.throttle = 0;

  let pitchIn = 0, rollIn = 0;
  if (keys.has('arrowup')) pitchIn -= 1;    // push: nose down
  if (keys.has('arrowdown')) pitchIn += 1;  // pull: nose up
  if (keys.has('a') || keys.has('arrowleft')) rollIn -= 1;
  if (keys.has('d') || keys.has('arrowright')) rollIn += 1;
  if (mouseSteer) {
    rollIn += clamp(mouseSteer.x * 1.6, -1, 1);
    pitchIn += clamp(-mouseSteer.y * 1.3, -1, 1);
  }
  const rudder = (keys.has('q') ? -1 : 0) + (keys.has('e') ? 1 : 0);
  const braking = keys.has('b') || keys.has(' ');

  const authority = clamp(S.speed / 46, 0.12, 1);
  S.roll = clamp(S.roll + rollIn * dt * 1.9 * authority, -1.25, 1.25);
  if (!rollIn) S.roll = lerp(S.roll, 0, dt * 1.1);
  S.pitch = clamp(S.pitch + pitchIn * dt * 0.85 * authority, -0.72, 0.78);
  if (!pitchIn && S.airborne) S.pitch = lerp(S.pitch, clamp(S.pitch, -0.2, 0.25), dt * 0.35);
  S.yaw = wrapAngle(S.yaw + (Math.sin(S.roll) * 0.62 * authority
    + rudder * 0.28 * authority) * dt * clamp(52 / Math.max(S.speed, 20), 0.45, 1.4));

  // Energy: thrust, drag, gravity along the flight path, stall mush.
  const target = S.throttle * 96;
  S.speed += ((target - S.speed) * 0.16 - Math.sin(S.pitch) * 21
    - (braking ? 16 : 0) - (S.gear && S.airborne ? 2.2 : 0)) * dt;
  S.speed = clamp(S.speed, 0, 132);
  S.stall = S.airborne && S.speed < 34;
  if (S.stall) S.pitch = lerp(S.pitch, -0.34, dt * 1.6);

  const ground = Math.max(terrainHeight(S.x, S.z), 0);
  const wasAirborne = S.airborne;
  if (!S.airborne) {
    S.pitch = clamp(S.pitch, -0.02, S.speed > 40 ? 0.42 : 0.06);
    S.roll = lerp(S.roll, 0, dt * 4);
    S.y = ground + 4.2;
    if (braking) S.speed = Math.max(0, S.speed - 26 * dt);
    if (S.speed > 38 && S.pitch > 0.08) {
      S.airborne = true;
      say('Airborne — follow the glowing ring', 2.6);
    }
  }
  const climb = Math.sin(S.pitch) * S.speed * (S.stall ? 0.35 : 1);
  S.vy = S.airborne ? climb : 0;
  const flat = Math.cos(S.pitch) * S.speed;
  S.x += Math.sin(S.yaw) * flat * dt;
  S.z += -Math.cos(S.yaw) * flat * dt;
  if (S.airborne) S.y += S.vy * dt;
  S.propAngle += dt * (4 + S.throttle * 55);

  if (S.airborne && S.y <= ground + 4.2) touchDown(ground, wasAirborne);
  if (Math.abs(S.x) > 3300 || Math.abs(S.z) > 3300)
    say('Turn back — the lanterns only shine over the islands', 1.6);
  checkRings();
  checkLanterns(dt);
  audio.update(S.speed, S.throttle, true);
}

function touchDown(ground, wasAirborne) {
  const onRunway = Math.abs(S.x - RUNWAY.x) < RUNWAY.width / 2 + 6
    && Math.abs(S.z - RUNWAY.z) < RUNWAY.length / 2 + 30;
  const gentle = S.vy > -7.5 && Math.abs(S.roll) < 0.42 && S.speed < 78;
  S.y = ground + 4.2;
  if (onRunway && gentle && S.gear) {
    S.airborne = false;
    S.pitch = 0;
    if (S.ring >= RINGS.length && wasAirborne) finishFlight();
    else if (wasAirborne) say('Touchdown. Throttle up to fly again', 2.6);
    audio.clunk();
  } else {
    S.mode = 'crashed';
    S.throttle = 0;
    audio.thud();
    const why = !S.gear ? 'Belly landing — the gear was up'
      : !onRunway ? 'That was not the runway'
      : S.vy <= -7.5 ? 'Too steep a descent'
      : 'Too fast or too banked to land';
    say(`${why}. Press R to try again`, 6);
    $('status').textContent = `Crashed. ${why}. Score ${S.score}.`;
  }
}

function finishFlight() {
  const timeBonus = Math.max(0, Math.round(3600 - S.time * 9));
  const landingBonus = S.speed < 52 ? 600 : 300;
  S.score += timeBonus + landingBonus;
  S.mode = 'done';
  if (S.score > S.best) {
    S.best = S.score;
    localStorage.setItem('sky-lantern-best', String(S.best));
  }
  audio.chime(true);
  say('Home before dark — lantern run complete', 6);
  $('status').textContent =
    `Finished. Score ${S.score}, time ${Math.round(S.time)} seconds.`;
}

let prevRingSide = null;
function checkRings() {
  if (S.ring >= RINGS.length || !S.airborne) return;
  const r = RINGS[S.ring];
  const nx = Math.sin(r.yaw) * Math.cos(r.pitch);
  const ny = Math.sin(r.pitch);
  const nz = -Math.cos(r.yaw) * Math.cos(r.pitch);
  const dx = S.x - r.x, dy = S.y - r.y, dz = S.z - r.z;
  const side = dx * nx + dy * ny + dz * nz;
  if (prevRingSide !== null && prevRingSide < 0 && side >= 0) {
    const radial = Math.hypot(dx - side * nx, dy - side * ny, dz - side * nz);
    if (radial < r.r) {
      const perfect = radial < r.r * 0.34;
      const gained = perfect ? 1000 : radial < r.r * 0.7 ? 650 : 400;
      S.score += gained;
      S.ring++;
      prevRingSide = null;
      audio.chime(perfect);
      say(S.ring >= RINGS.length
        ? 'All twelve rings — bring her home to the runway'
        : `${perfect ? 'Perfect centre' : 'Ring'} ${S.ring} of 12 · +${gained}`, 2.8);
      $('status').textContent = `Ring ${S.ring} of 12. Score ${S.score}.`;
      return;
    }
    say('Missed the ring — circle back through the glow', 2.2);
  }
  prevRingSide = side;
}

function checkLanterns(dt) {
  if (!S.airborne) return;
  for (const l of lanterns) {
    if (l.taken) continue;
    l.y += Math.sin(S.time * 0.7 + l.phase) * dt * 2.2;
    const d = Math.hypot(S.x - l.x, S.y - l.y, S.z - l.z);
    if (d < 26) {
      l.taken = true;
      S.lanternsGot++;
      S.score += 150;
      audio.tone(1560, 0.4, 0.12);
      say(`Sky lantern gathered · +150 (${S.lanternsGot})`, 1.8);
    }
  }
}

// ---- camera and scene -------------------------------------------------------
function cameraFor(now) {
  if (S.mode === 'title') {
    const a = now * 0.07;
    return {
      x: S.x + Math.sin(a) * 95, y: S.y + 26, z: S.z + Math.cos(a) * 95,
      yaw: Math.atan2(S.x - (S.x + Math.sin(a) * 95), -((S.z - 40) - (S.z + Math.cos(a) * 95))),
      pitch: -0.16, roll: 0,
    };
  }
  if (S.cockpit) {
    const fx = Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    return {
      x: S.x + fx * 1.5, y: S.y + 3.1, z: S.z + fz * 1.5,
      yaw: S.yaw, pitch: S.pitch - 0.03, roll: S.roll * 0.92,
    };
  }
  const back = 40 + S.speed * 0.13, up = 11 + Math.sin(S.pitch) * -8;
  const bx = S.x - Math.sin(S.yaw) * Math.cos(S.pitch) * back;
  const bz = S.z + Math.cos(S.yaw) * Math.cos(S.pitch) * back;
  const by = Math.max(S.y + up - Math.sin(S.pitch) * back * 0.55,
    terrainHeight(bx, bz) + 7);
  return { x: bx, y: by, z: bz, yaw: S.yaw, pitch: S.pitch * 0.72 - 0.10, roll: S.roll * 0.55 };
}

function drawScene(now) {
  const cam = cameraFor(now);
  renderer.begin(cam, now);
  const I = mat.identity();
  renderer.draw(seaBuf, I);
  renderer.draw(terrainBuf, I);
  renderer.draw(propsBuf, I);
  renderer.draw(cloudBuf, mat.translate(Math.sin(now * 0.004) * 130, 0, 0));
  RINGS.forEach((r, i) => {
    const pulse = i === S.ring ? 1 + Math.sin(now * 4) * 0.035 : 1;
    const buf = i < S.ring ? ringDoneBuf : i === S.ring ? ringNextBuf : ringBufs[i];
    const scale = (i === S.ring || i < S.ring) ? r.r / 50 * pulse : pulse;
    renderer.draw(buf, mat.model(r.x, r.y, r.z, r.yaw, r.pitch, 0, scale));
  });
  for (const l of lanterns) {
    if (l.taken) continue;
    const bob = Math.sin(now * 0.8 + l.phase) * 3;
    renderer.draw(lanternBuf, mat.model(l.x, l.y + bob, l.z, now * 0.3 + l.phase, 0, 0, 0.85));
  }
  const planeModel = mat.model(S.x, S.y, S.z, S.yaw, S.pitch, -S.roll);
  renderer.draw(S.gear ? planeGearBuf : planeCleanBuf, planeModel);
  renderer.upload(propSlot, buildPropeller(S.propAngle, S.throttle));
  renderer.draw(propSlot, planeModel);
}

// ---- HUD: lit instruments over the sunset -----------------------------------
function fmtTime(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
function panel(x, y, w, h, r = 14) {
  hctx.beginPath();
  hctx.roundRect(x, y, w, h, r);
  hctx.fillStyle = 'rgba(16,20,38,0.62)';
  hctx.fill();
  hctx.strokeStyle = 'rgba(255,196,110,0.45)';
  hctx.lineWidth = 1.4;
  hctx.stroke();
}
function text(str, x, y, size, color = '#ffe9c9', align = 'center', weight = 600) {
  hctx.font = `${weight} ${size}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
  hctx.textAlign = align;
  hctx.textBaseline = 'middle';
  hctx.fillStyle = color;
  hctx.fillText(str, x, y);
}

function drawDial(cx, cy, r, label, value, min, max, unit) {
  hctx.beginPath(); hctx.arc(cx, cy, r, 0, Math.PI * 2);
  hctx.fillStyle = 'rgba(10,14,28,0.88)'; hctx.fill();
  hctx.strokeStyle = 'rgba(255,196,110,0.85)'; hctx.lineWidth = 2.4; hctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r * 0.72 : r * 0.82;
    hctx.beginPath();
    hctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    hctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    hctx.strokeStyle = 'rgba(255,233,201,0.8)'; hctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    hctx.stroke();
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const a = Math.PI * 0.75 + t * Math.PI * 1.5;
  hctx.beginPath();
  hctx.moveTo(cx, cy);
  hctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
  hctx.strokeStyle = '#ffb347'; hctx.lineWidth = 3.4; hctx.lineCap = 'round'; hctx.stroke();
  hctx.beginPath(); hctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
  hctx.fillStyle = '#ffe9c9'; hctx.fill();
  text(label, cx, cy + r * 0.52, Math.max(10, r * 0.24), '#ffc46e');
  text(`${Math.round(value)}${unit}`, cx, cy - r * 0.42, Math.max(11, r * 0.30), '#fff6e3');
}

function drawHud(now) {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  hud.width = Math.floor(innerWidth * dpr);
  hud.height = Math.floor(innerHeight * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = innerWidth, H = innerHeight;
  const altFt = Math.max(0, (S.y - 4) * 3.2);
  const knots = S.speed * 1.94;
  const heading = ((S.yaw * DEG) % 360 + 360) % 360;

  // Top bar: score, rings, lanterns, clock.
  panel(W / 2 - 300, 14, 600, 52);
  text(`SCORE ${S.score.toLocaleString()}`, W / 2 - 205, 40, 21, '#fff6e3');
  text(`RING ${Math.min(S.ring + (S.mode === 'title' ? 0 : 1), 12)}/12`, W / 2 - 40, 40, 21, '#ffc46e');
  text(`LANTERNS ${S.lanternsGot}`, W / 2 + 105, 40, 19, '#ffb37a');
  text(fmtTime(S.time), W / 2 + 235, 40, 21, '#bfe8ff');

  // Compass strip with the next ring marked.
  const cw = Math.min(520, W * 0.44);
  panel(W / 2 - cw / 2, 76, cw, 40, 12);
  for (let d = -60; d <= 60; d += 15) {
    const hd = ((Math.round(heading / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (wrapAngle((hd - heading) / DEG) * DEG) * (cw / 130);
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[hd];
    if (label) text(label, x, 96, 16, hd === 0 ? '#ffc46e' : '#dfe9ff');
    else { hctx.fillStyle = 'rgba(255,233,201,0.7)'; hctx.fillRect(x - 1, 88, 2, 14); }
  }
  hctx.beginPath();
  hctx.moveTo(W / 2, 80); hctx.lineTo(W / 2 - 7, 70); hctx.lineTo(W / 2 + 7, 70);
  hctx.closePath(); hctx.fillStyle = '#ffb347'; hctx.fill();
  const target = S.ring < RINGS.length ? RINGS[S.ring] : { x: RUNWAY.x, z: RUNWAY.z };
  const bearing = Math.atan2(target.x - S.x, -(target.z - S.z));
  const rel = wrapAngle(bearing - S.yaw) * DEG;
  if (Math.abs(rel) < 62) {
    const x = W / 2 + rel * (cw / 130);
    hctx.beginPath(); hctx.arc(x, 96, 8, 0, Math.PI * 2);
    hctx.strokeStyle = '#ffd166'; hctx.lineWidth = 3; hctx.stroke();
  }
  panel(W / 2 + cw / 2 + 10, 76, 104, 40, 12);
  text(`HDG ${String(Math.round(heading)).padStart(3, '0')}°`, W / 2 + cw / 2 + 62, 96, 17, '#bfe8ff');

  // Altitude and speed tapes.
  const tape = (x, value, label, step, fmt, cy = H / 2) => {
    panel(x, cy - 150, 86, 300, 14);
    text(label, x + 43, cy - 128, 13, '#ffc46e');
    for (let i = -4; i <= 4; i++) {
      const v = Math.round(value / step) * step + i * step;
      if (v < 0) continue;
      const y = cy - (v - value) / step * 34;
      if (y < cy - 108 || y > cy + 132) continue;
      text(fmt(v), x + 43, y, i === 0 ? 19 : 14, i === 0 ? '#fff6e3' : 'rgba(223,233,255,0.75)');
    }
    hctx.beginPath();
    hctx.moveTo(x + 4, cy); hctx.lineTo(x + 16, cy - 8); hctx.lineTo(x + 16, cy + 8);
    hctx.closePath(); hctx.fillStyle = '#ffb347'; hctx.fill();
  };
  tape(18, knots, 'KT', 20, v => String(v));
  tape(W - 104, altFt, 'ALT FT', 200, v => v.toLocaleString(), H / 2 + 92);

  // Artificial horizon, centre-low.
  const hx = W / 2, hy = H - 148, hr = 62;
  hctx.save();
  hctx.beginPath(); hctx.arc(hx, hy, hr, 0, Math.PI * 2); hctx.clip();
  hctx.translate(hx, hy); hctx.rotate(-S.roll);
  const pitchPx = clamp(S.pitch * DEG, -40, 40) * 1.7;
  hctx.fillStyle = '#3d6fb8'; hctx.fillRect(-hr * 1.6, -hr * 1.6 + pitchPx, hr * 3.2, hr * 1.6);
  hctx.fillStyle = '#8a5a33'; hctx.fillRect(-hr * 1.6, pitchPx, hr * 3.2, hr * 1.6);
  hctx.fillStyle = '#ffe9c9'; hctx.fillRect(-hr * 1.6, pitchPx - 1.5, hr * 3.2, 3);
  hctx.restore();
  hctx.beginPath(); hctx.arc(hx, hy, hr, 0, Math.PI * 2);
  hctx.strokeStyle = 'rgba(255,196,110,0.9)'; hctx.lineWidth = 2.6; hctx.stroke();
  hctx.strokeStyle = '#ffd166'; hctx.lineWidth = 4; hctx.lineCap = 'round';
  hctx.beginPath();
  hctx.moveTo(hx - 42, hy); hctx.lineTo(hx - 14, hy); hctx.lineTo(hx, hy + 10);
  hctx.lineTo(hx + 14, hy); hctx.lineTo(hx + 42, hy); hctx.stroke();

  // Lit dial cluster: airspeed, altimeter, vertical speed, throttle.
  drawDial(hx - 252, H - 92, 56, 'KNOTS', knots, 0, 240, '');
  drawDial(hx - 128, H - 92, 56, 'ALT ×100', altFt / 100, 0, 40, '');
  drawDial(hx + 128, H - 92, 56, 'CLIMB', S.vy * 3.2, -40, 40, '');
  drawDial(hx + 252, H - 92, 56, 'THROTTLE', S.throttle * 100, 0, 100, '%');

  // Gear / stall / target distance readouts.
  const dist = Math.hypot(target.x - S.x, target.z - S.z);
  panel(18, H - 74, 252, 56);
  text(S.gear ? '● GEAR DOWN' : '○ GEAR UP', 36, H - 46, 17,
    S.gear ? '#8dff9a' : '#ffb37a', 'left');
  text(S.ring < RINGS.length ? `NEXT RING ${(dist / 1000).toFixed(1)} km` : `RUNWAY ${(dist / 1000).toFixed(1)} km`,
    W - 36, H - 46, 17, '#ffd166', 'right');
  if (S.stall && Math.sin(now * 9) > -0.2)
    text('⚠ STALL — nose down, add power', W / 2, H / 2 - 120, 26, '#ff7a5c');

  drawMinimap(W, H);
  if (S.message && S.messageT > 0) {
    const w = Math.min(760, 40 + S.message.length * 11);
    panel(W / 2 - w / 2, 132, w, 46, 23);
    text(S.message, W / 2, 155, 20, '#fff6e3');
  }
}

function drawMinimap(W, H) {
  const size = 168, x0 = W - size - 18, y0 = 128;
  panel(x0, y0, size, size, 16);
  const map = (x, z) => [x0 + (x / 6800 + 0.5) * size, y0 + (z / 6800 + 0.5) * size];
  hctx.save();
  hctx.beginPath(); hctx.roundRect(x0, y0, size, size, 16); hctx.clip();
  hctx.fillStyle = 'rgba(24,58,96,0.85)'; hctx.fillRect(x0, y0, size, size);
  // Islands as soft blobs, course as a dotted trail.
  for (const [px, pz, r] of [[-350,950,1050],[650,500,700],[-1250,250,800],
    [350,-350,950],[-950,-850,850],[1250,-750,900],[-250,-1550,1000],
    [1450,350,650],[-1850,-350,700],[850,-1650,800]]) {
    const [mx, my] = map(px, pz);
    hctx.beginPath(); hctx.arc(mx, my, r / 6800 * size * 0.62, 0, Math.PI * 2);
    hctx.fillStyle = 'rgba(74,140,84,0.75)'; hctx.fill();
  }
  hctx.setLineDash([4, 5]);
  hctx.beginPath();
  RINGS.forEach((r, i) => {
    const [mx, my] = map(r.x, r.z);
    if (i === 0) hctx.moveTo(mx, my); else hctx.lineTo(mx, my);
  });
  hctx.strokeStyle = 'rgba(255,209,102,0.8)'; hctx.lineWidth = 2; hctx.stroke();
  hctx.setLineDash([]);
  RINGS.forEach((r, i) => {
    const [mx, my] = map(r.x, r.z);
    hctx.beginPath(); hctx.arc(mx, my, i === S.ring ? 6 : 3.6, 0, Math.PI * 2);
    hctx.fillStyle = i < S.ring ? '#3ee6c4' : i === S.ring ? '#ffd166' : 'rgba(255,233,201,0.65)';
    hctx.fill();
  });
  const [rx, ry] = map(RUNWAY.x, RUNWAY.z);
  hctx.fillStyle = '#fff6e3'; hctx.fillRect(rx - 2, ry - 9, 4, 18);
  const [px, py] = map(S.x, S.z);
  hctx.save(); hctx.translate(px, py); hctx.rotate(S.yaw);
  hctx.beginPath();
  hctx.moveTo(0, -10); hctx.lineTo(6, 8); hctx.lineTo(0, 4); hctx.lineTo(-6, 8);
  hctx.closePath(); hctx.fillStyle = '#ffb347'; hctx.fill();
  hctx.restore();
  hctx.restore();
  text('N', x0 + size - 16, y0 + 16, 14, '#ffe9c9');
}

function drawTitle(W, H, now) {
  const w = Math.min(680, W * 0.86), h = 430;
  const x = W / 2 - w / 2, y = H / 2 - h / 2 - 30;
  panel(x, y, w, h, 26);
  text('🏮 SKY LANTERN RUN', W / 2, y + 62, 46, '#ffd166', 'center', 800);
  text('Twelve rings over a sunset archipelago. Home before dark.', W / 2, y + 108, 19, '#ffe9c9');
  const lines = [
    'W / S or mouse wheel — throttle        ↑ ↓ — pitch (pull to climb)',
    'A / D or ← → — bank        Q / E — rudder        hold mouse — steer',
    'G — landing gear        B / Space — brake        C — cockpit view',
    'P — pause        M — sound        R — restart',
  ];
  lines.forEach((line, i) => text(line, W / 2, y + 158 + i * 34, 17.5, '#dfe9ff'));
  text('Centre a ring for 1,000 · gather lanterns for 150 · land gently for the bonus',
    W / 2, y + 312, 16.5, '#ffc46e');
  if (S.best) text(`Best score ${S.best.toLocaleString()}`, W / 2, y + 346, 17, '#bfe8ff');
  const pulse = 0.75 + Math.sin(now * 3.2) * 0.25;
  hctx.globalAlpha = pulse;
  text('Press Enter or click to take off', W / 2, y + 388, 23, '#fff6e3', 'center', 800);
  hctx.globalAlpha = 1;
}

function drawEnd(W, H) {
  const done = S.mode === 'done';
  const w = Math.min(620, W * 0.86), h = 330;
  const x = W / 2 - w / 2, y = H / 2 - h / 2 - 40;
  panel(x, y, w, h, 26);
  text(done ? '🌅 Home before dark' : '💥 Down in the dusk', W / 2, y + 58, 38,
    done ? '#ffd166' : '#ff9a7a', 'center', 800);
  text(done ? 'Every ring lit, every lantern counted, wheels on the strip.'
    : S.message, W / 2, y + 104, 17.5, '#ffe9c9');
  const rows = [
    ['Rings', `${S.ring} / 12`], ['Lanterns', String(S.lanternsGot)],
    ['Time', fmtTime(S.time)], ['Score', S.score.toLocaleString()],
    ['Best', Math.max(S.best, S.score).toLocaleString()],
  ];
  rows.forEach(([k, v], i) => {
    text(k, W / 2 - 130, y + 150 + i * 32, 19, '#dfe9ff', 'left');
    text(v, W / 2 + 130, y + 150 + i * 32, 19, '#fff6e3', 'right', 800);
  });
  text('Press R or click to fly again', W / 2, y + h - 28, 20, '#ffd166', 'center', 800);
}

// Screenshot poses: real states of the same simulation, posed for the camera.
function applyShot(name) {
  const poses = {
    takeoff: { x: RUNWAY.x, y: RUNWAY.y + 30, z: RUNWAY.z - 60, yaw: 0.06,
      pitch: 0.16, roll: -0.05, speed: 62, throttle: 1, gear: true, ring: 0 },
    rings: { x: -210, y: 205, z: -40, yaw: 0.42, pitch: 0.08, roll: 0.34,
      speed: 74, throttle: 0.82, gear: false, ring: 1 },
    coast: { x: -880, y: 315, z: -120, yaw: -0.51, pitch: -0.01, roll: -0.34,
      speed: 80, throttle: 0.7, gear: false, ring: 7 },
    landing: { x: RUNWAY.x + 8, y: RUNWAY.y + 132, z: RUNWAY.z + 660, yaw: -0.02,
      pitch: -0.10, roll: 0.06, speed: 52, throttle: 0.34, gear: true, ring: 12 },
  };
  const pose = poses[name] || poses.rings;
  Object.assign(S, pose, { mode: 'flying', airborne: true, time: 96,
    score: 4250, lanternsGot: 6, message: '', messageT: 0 });
  say(name === 'landing' ? 'Final approach — gear down, gentle now'
    : name === 'takeoff' ? 'Rotate — Lantern Island falls away'
    : 'Thread the glowing ring', 99);
}
if (SHOT) applyShot(SHOT);

let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = clamp((nowMs - last) / 1000, 0, 0.05);
  last = nowMs;
  if (!SHOT) step(dt);
  else { S.propAngle += dt * 40; S.messageT = 99; }
  drawScene(now);
  drawHud(now);
  if (S.mode === 'title') drawTitle(innerWidth, innerHeight, now);
  if (S.mode === 'done' || S.mode === 'crashed') drawEnd(innerWidth, innerHeight);
  if (S.mode === 'paused') {
    panel(innerWidth / 2 - 170, innerHeight / 2 - 70, 340, 110, 22);
    text('Paused', innerWidth / 2, innerHeight / 2 - 28, 34, '#ffd166', 'center', 800);
    text('Press P to keep flying', innerWidth / 2, innerHeight / 2 + 18, 18, '#ffe9c9');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

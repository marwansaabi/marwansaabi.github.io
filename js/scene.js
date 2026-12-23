import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { MOLECULE, LESION, REASONS } from './data.js';
import { decodeLesion } from './lesion-tool.js';

// One set of pieces is rearranged into every formation. The count comes from the
// trials chart, where each piece stands for 10 trials (39,043 with a stated reason).
const TRIALS_PER_PIECE = 10;
const stated = REASONS.filter(r => r.reason !== 'Not reported');
const totalStated = stated.reduce((sum, r) => sum + Number(r.trials), 0);
const bars = [...stated.filter(r => r.reason !== 'Other'), ...stated.filter(r => r.reason === 'Other')]
  .map(r => ({ name: r.reason, pieces: Math.round(r.trials / TRIALS_PER_PIECE), pct: 100 * r.trials / totalStated }));
const COUNT = bars.reduce((sum, b) => sum + b.pieces, 0);

const color = hex => new THREE.Color(hex);
const GRAPHITE = color('#2b2d33');
const SILVER = color('#b9c0ca');
const BLUE = color('#1f62cc');
const PALE = color('#d9dce2');

// Seeded so the layout is identical on every visit.
let seed = 11;
const random = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* ---------- Formations: lists of { p: Vector3, s: size, c: Color } ---------- */

function tube(from, to, radius, along, around, size, c, out) {
  const axis = new THREE.Vector3().subVectors(to, from);
  const u = new THREE.Vector3(0, 1, 0);
  if (Math.abs(axis.clone().normalize().y) > 0.9) u.set(1, 0, 0);
  u.cross(axis).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u).normalize();
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const a = (j + (i % 2) / 2) / around * Math.PI * 2;
      const p = from.clone().addScaledVector(axis, (i + 0.5) / along)
        .addScaledVector(u, Math.cos(a) * radius).addScaledVector(v, Math.sin(a) * radius);
      out.push({ p, s: size, c });
    }
  }
}

function helix() {
  const out = [];
  const pairs = 32, perTurn = 10.5, rise = 0.37, radius = 1.7;
  const groove = 2.45; // strand offset under 180 degrees gives the major and minor grooves
  const mid = (pairs - 1) / 2;
  // Negative z makes it right-handed, as B-DNA is.
  const at = (k, offset, r = radius) => {
    const a = k / perTurn * Math.PI * 2 + offset;
    return new THREE.Vector3(Math.cos(a) * r, (k - mid) * rise, -Math.sin(a) * r);
  };
  // One strand of spheres (health) and one of cubes (technology), joined by the rungs.
  const steps = 149;
  for (let i = 0; i < steps; i++) {
    const k = -0.5 + i / (steps - 1) * pairs;
    const center = at(k, 0);
    const tangent = at(k + 0.05, 0).sub(center).normalize();
    const u = new THREE.Vector3(center.x, 0, center.z).normalize();
    const v = new THREE.Vector3().crossVectors(tangent, u).normalize();
    for (let j = 0; j < 6; j++) {
      const a = (j + (i % 2) / 2) / 6 * Math.PI * 2;
      out.push({ p: center.clone().addScaledVector(u, Math.cos(a) * 0.17).addScaledVector(v, Math.sin(a) * 0.17), s: 0.2, c: GRAPHITE });
    }
  }
  const beam = (center, yaw, half, size, c) => {
    for (const side of [-1, 1]) for (const up of [-1, 1]) {
      out.push({ p: new THREE.Vector3(center.x + Math.cos(yaw) * side * half, center.y + up * half, center.z - Math.sin(yaw) * side * half), s: size, c, round: 0, yaw });
    }
  };
  const slices = 223;
  for (let i = 0; i < slices; i++) {
    const k = -0.5 + i / (slices - 1) * pairs;
    beam(at(k, groove), k / perTurn * Math.PI * 2 + groove, 0.115, 0.215, BLUE);
  }
  for (let k = 0; k < pairs; k++) {
    const a = at(k, 0, radius - 0.2), b = at(k, groove, radius - 0.2);
    const m = a.clone().lerp(b, 0.5);
    tube(a, m, 0.075, 11, 3, 0.15, SILVER, out);
    for (let i = 0; i < 8; i++) beam(m.clone().lerp(b, (i + 0.5) / 8), k / perTurn * Math.PI * 2 + groove / 2, 0.075, 0.145, SILVER);
  }
  return out.sort((a, b) => b.p.y - a.p.y);
}

function molecule() {
  const out = [];
  const scale = 0.62;
  const palette = { C: GRAPHITE, N: BLUE, O: color('#d23a32') };
  const atoms = MOLECULE.atoms.map(([el, x, y, z]) => ({ el, p: new THREE.Vector3(x, y, z).multiplyScalar(scale) }));
  const perAtom = 100;
  for (const { el, p } of atoms) {
    const r = el === 'C' ? 0.3 : 0.36;
    for (let i = 0; i < perAtom; i++) {
      const y = 1 - 2 * (i + 0.5) / perAtom;
      const a = i * Math.PI * (3 - Math.sqrt(5));
      const q = Math.sqrt(1 - y * y);
      out.push({ p: new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q).multiplyScalar(r).add(p), s: r * 0.42, c: palette[el] });
    }
  }
  for (const [i, j] of MOLECULE.bonds) tube(atoms[i].p, atoms[j].p, 0.075, 7, 5, 0.12, SILVER, out);
  return out.sort((a, b) => a.p.x - b.p.x);
}

const RED = color('#d23a32');
const CELL = 9 / LESION.w;
// Pieces are numbered left to right, so the lesion flows in and out like the other formations.
const cellOrder = Array.from({ length: LESION.w * LESION.h }, (_, i) => i).sort((a, b) => a % LESION.w - b % LESION.w);

function cellColor(rgb, i, target) {
  return target.setRGB(rgb[i * 3] / 255, rgb[i * 3 + 1] / 255, rgb[i * 3 + 2] / 255, THREE.SRGBColorSpace);
}

// How one cell looks once outlined. With the expert's outline, mistakes are colored.
function cellState(own, i, outline, expert) {
  const mine = outline[i], theirs = expert ? expert[i] : mine;
  if (mine && !theirs) return { z: 1.5, s: CELL * 0.94, c: RED };
  if (!mine && theirs) return { z: 0.6, s: CELL * 0.94, c: BLUE };
  return mine ? { z: 1.5, s: CELL * 0.94, c: own } : { z: -0.35, s: CELL * 0.6, c: PALE };
}

function lesion() {
  const { w, h } = LESION, { rgb, algorithm } = decodeLesion(LESION);
  const photo = [], mask = [];
  for (const i of cellOrder) {
    const c = cellColor(rgb, i, new THREE.Color());
    const x = (i % w - (w - 1) / 2) * CELL, y = ((h - 1) / 2 - Math.floor(i / w)) * CELL;
    const state = cellState(c, i, algorithm);
    photo.push({ p: new THREE.Vector3(x, y, 0), s: CELL * 0.94, c });
    mask.push({ p: new THREE.Vector3(x, y, state.z), s: state.s, c: state.c });
  }
  return [photo, mask];
}

const BAR = { high: 4, deep: 5, cell: 0.108, pitch: 0.7 };

function chart() {
  const out = [];
  const longest = bars[0].pieces / (BAR.high * BAR.deep) * BAR.cell;
  bars.forEach((bar, row) => {
    bar.x0 = -longest / 2;
    bar.y = ((bars.length - 1) / 2 - row) * BAR.pitch;
    bar.x1 = bar.x0 + Math.ceil(bar.pieces / (BAR.high * BAR.deep)) * BAR.cell;
    for (let i = 0; i < bar.pieces; i++) {
      const layer = Math.floor(i / (BAR.high * BAR.deep));
      const inLayer = i % (BAR.high * BAR.deep);
      out.push({
        p: new THREE.Vector3(
          bar.x0 + (layer + 0.5) * BAR.cell,
          bar.y + (inLayer % BAR.high - (BAR.high - 1) / 2) * BAR.cell,
          ((BAR.deep - 1) / 2 - Math.floor(inLayer / BAR.high)) * BAR.cell),
        s: BAR.cell * 0.94, c: row === 0 ? BLUE : SILVER
      });
    }
  });
  return out.sort((a, b) => a.p.x - b.p.x);
}

const [photo, mask] = lesion();
// `tilt` orients the whole formation; `round` is 1 for spheres, 0 for cubes, unless a piece sets its own.
const FORMATIONS = [
  { items: helix(), round: 1, tilt: [0.12, 0, -0.42] },
  { items: photo, round: 0, tilt: [-0.12, -0.3, 0] },
  { items: mask, round: 0, tilt: [-0.62, -0.42, -0.12] },
  { items: molecule(), round: 1, tilt: [0.35, -0.35, 0.28] },
  { items: chart(), round: 0, tilt: [0.14, -0.24, 0] }
].map(({ items, round, tilt }) => {
  const pos = new Float32Array(COUNT * 3), size = new Float32Array(COUNT), rgb = new Float32Array(COUNT * 3);
  const rounds = new Float32Array(COUNT), yaw = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    // Formations with fewer pieces hide the spare ones inside an existing one.
    const item = items[i] || items[Math.floor(random() * items.length)];
    item.p.toArray(pos, i * 3);
    item.c.toArray(rgb, i * 3);
    size[i] = i < items.length ? item.s : 0;
    rounds[i] = item.round ?? round;
    yaw[i] = item.yaw ?? 0;
  }
  return { pos, size, rgb, rounds, yaw, tilt };
});

/* ---------- Scroll position to formation ---------- */

const clamp01 = v => Math.min(1, Math.max(0, v));
const ease = t => t * t * (3 - 2 * t);

// Each story section is pinned for the first half of its scroll and leaves in the second.
const KEYS = [[0, 0], [0.4, 0], [1, 1], [1.1, 1], [1.4, 2], [1.55, 2], [2, 3], [2.45, 3], [3, 4]];
function formationAt(section) {
  for (let i = 1; i < KEYS.length; i++) {
    const [s0, f0] = KEYS[i - 1], [s1, f1] = KEYS[i];
    if (section <= s1) return f0 + (f1 - f0) * clamp01((section - s0) / (s1 - s0));
  }
  return FORMATIONS.length - 1;
}

/* ---------- Geometry that blends between a sphere and a bevelled cube ---------- */

function pieceGeometry(segments) {
  const g = new THREE.BoxGeometry(1, 1, 1, segments, segments, segments);
  const p = g.attributes.position, n = g.attributes.normal;
  const ball = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), core = new THREE.Vector3();
  const inner = 0.42;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.clone().normalize().toArray(ball, i * 3);
    // Pull the inner grid lines to the edges so few segments still give a crisp bevel.
    v.set(...v.toArray().map(c => Math.abs(c) > 0.49 ? c : Math.abs(c) < 0.01 ? 0 : Math.sign(c) * inner));
    core.copy(v).clampScalar(-inner, inner);
    const normal = v.clone().sub(core).normalize();
    core.addScaledVector(normal, 0.5 - inner);
    p.setXYZ(i, core.x, core.y, core.z);
    n.setXYZ(i, normal.x, normal.y, normal.z);
  }
  g.setAttribute('aBall', new THREE.BufferAttribute(ball, 3));
  return g;
}

function pieceMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 });
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aBall;\nattribute float aRound;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mix(normal, aBall, aRound));')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, aBall * 0.5, aRound);');
  };
  return m;
}

/* ---------- Scene ---------- */

export function startScene({ canvas, story, sections, labels }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 834px)');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(-5, 8, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(compact.matches ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  scene.add(sun);

  const FOV = 28;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

  const geometry = pieceGeometry(4);
  const roundness = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1);
  geometry.setAttribute('aRound', roundness);
  const mesh = new THREE.InstancedMesh(geometry, pieceMaterial(), COUNT);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);

  const delay = new Float32Array(COUNT), drift = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    delay[i] = 0.3 * i / COUNT + 0.15 * random();
    for (let k = 0; k < 3; k++) drift[i * 3 + k] = (random() - 0.5) * (k === 2 ? 5 : 3);
  }

  const matrices = mesh.instanceMatrix.array, colors = mesh.instanceColor.array, rounds = roundness.array;
  matrices.fill(0);
  for (let i = 0; i < COUNT; i++) matrices[i * 16 + 15] = 1;

  // Cubes look the same every quarter turn, so they only ever need to unwind the remainder.
  const QUARTER = Math.PI / 2, quarters = new Float32Array(COUNT);

  function place(f, spin) {
    const from = Math.min(Math.floor(f), FORMATIONS.length - 2);
    const A = FORMATIONS[from], B = FORMATIONS[from + 1], t = f - from;
    const loose = from === 1 ? 0 : 1; // the segmentation step lifts pieces straight up, without scatter
    const cos = Math.cos(spin), sin = Math.sin(spin);
    for (let i = 0; i < COUNT; i++) {
      const k = ease(clamp01((t - delay[i]) / 0.55)), i3 = i * 3, m = i * 16;
      let ax = A.pos[i3], az = A.pos[i3 + 2];
      if (from === 0) [ax, az] = [ax * cos + az * sin, az * cos - ax * sin];
      const wander = Math.sin(k * Math.PI) * loose;
      matrices[m + 12] = ax + (B.pos[i3] - ax) * k + drift[i3] * wander;
      matrices[m + 13] = A.pos[i3 + 1] + (B.pos[i3 + 1] - A.pos[i3 + 1]) * k + drift[i3 + 1] * wander;
      matrices[m + 14] = az + (B.pos[i3 + 2] - az) * k + drift[i3 + 2] * wander;
      const size = A.size[i] + (B.size[i] - A.size[i]) * k;
      let turn = 0;
      if (from === 0) {
        const angle = A.yaw[i] + spin;
        if (k === 0) quarters[i] = Math.round(angle / QUARTER);
        turn = (angle - quarters[i] * QUARTER) * (1 - k);
      }
      matrices[m] = matrices[m + 10] = Math.cos(turn) * size;
      matrices[m + 8] = Math.sin(turn) * size;
      matrices[m + 2] = -matrices[m + 8];
      matrices[m + 5] = size;
      for (let c = 0; c < 3; c++) colors[i3 + c] = A.rgb[i3 + c] + (B.rgb[i3 + c] - A.rgb[i3 + c]) * k;
      rounds[i] = A.rounds[i] + (B.rounds[i] - A.rounds[i]) * k;
    }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = roundness.needsUpdate = true;
    const e = ease(t);
    // Phones need room beside the bars for their names.
    const chartShare = compact.matches ? clamp01(f - 3) : 0;
    group.scale.setScalar(1 - 0.27 * ease(chartShare));
    group.position.x = 0.75 * ease(chartShare);
    group.rotation.set(...A.tilt.map((v, i) => v + (B.tilt[i] - v) * e));
  }

  /* Chart labels are HTML so they stay sharp, selectable and translated. */
  const tags = bars.map(bar => {
    const name = document.createElement('span'), value = document.createElement('span');
    name.className = 'bar-name';
    name.dataset.reason = bar.name;
    value.className = 'bar-value num';
    value.textContent = `${bar.pct.toFixed(1)}%`;
    labels.append(name, value);
    return { bar, name, value };
  });
  const point = new THREE.Vector3(), halfDepth = BAR.deep / 2 * BAR.cell;
  let width = 1, height = 1, maxRatio = compact.matches ? 1.5 : 1.75, slowFrames = 0;
  function pin(el, x, y, z, anchorRight) {
    point.set(x, y, z).applyMatrix4(group.matrixWorld).project(camera);
    const px = (point.x + 1) / 2 * width, py = (1 - point.y) / 2 * height;
    el.style.transform = `translate(${px}px, ${py}px) translate(${anchorRight ? '-100%' : '0'}, -50%)`;
  }

  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio));
    renderer.setSize(width, height, false);
    // Text takes the left column on desktop and the lower part on phones; the object gets the rest.
    const area = compact.matches ? { w: width, h: height * 0.52, x: 0, y: height * 0.19 }
      : { w: width * 0.56, h: height * 0.86, x: -width * 0.21, y: -14 };
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const spanW = compact.matches ? 11.4 : 12, spanH = 8.4;
    camera.aspect = width / height;
    camera.position.z = Math.max(spanH / 2 / half * height / area.h, spanW / 2 / half * height / area.w);
    camera.setViewOffset(width, height, area.x, area.y, width, height);
    camera.updateProjectionMatrix();
    dirty = true;
  }

  // The visitor's own outline: rewrites the lesion formations, easing towards the new state.
  const [, PHOTO, MASK] = FORMATIONS;
  const goal = { z: new Float32Array(cellOrder.length), size: new Float32Array(cellOrder.length), own: new Float32Array(cellOrder.length * 3), rgb: new Float32Array(cellOrder.length * 3) };
  let settling = false, outlined = false, outlineShare = 0;
  function showLesion(lesion, outline, expert) {
    const own = new THREE.Color();
    cellOrder.forEach((cell, i) => {
      cellColor(lesion.rgb, cell, own).toArray(goal.own, i * 3);
      const state = cellState(own, cell, outline, expert);
      goal.z[i] = state.z;
      goal.size[i] = state.s;
      state.c.toArray(goal.rgb, i * 3);
    });
    settling = outlined = true;
    request();
  }
  function settle(dt) {
    const k = still.matches ? 1 : 1 - Math.exp(-dt * 12);
    let left = 0;
    const move = (array, i, to) => { const d = to - array[i]; array[i] += d * k; left = Math.max(left, Math.abs(d)); };
    for (let i = 0; i < cellOrder.length; i++) {
      move(MASK.pos, i * 3 + 2, goal.z[i]);
      move(MASK.size, i, goal.size[i]);
      for (let c = i * 3; c < i * 3 + 3; c++) { move(PHOTO.rgb, c, goal.own[c]); move(MASK.rgb, c, goal.rgb[c]); }
    }
    settling = left > 0.002;
    dirty = true;
  }

  const sectionPosition = () => clamp01(-story.getBoundingClientRect().top / (sections[0].offsetHeight * (sections.length - 0.5))) * (sections.length - 0.5);

  let current = null, spin = 0, last = 0, visible = true, dirty = true, frame = 0;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let lastF = -1;

  function tick(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    const gap = now - last;
    const dt = Math.min(gap / 1000, 0.05);
    // Sustained slow frames mean a weak GPU: trade sharpness for smoothness, once.
    if (gap > 26 && gap < 200) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 2);
    if (slowFrames > 60 && maxRatio > 1.25) { maxRatio = 1.25; resize(); }
    last = now;
    const target = sectionPosition();
    if (current === null || still.matches) current = target;
    current += (target - current) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - current) < 0.0004) current = target;

    let f = formationAt(current);
    // Once the visitor starts outlining, the outline shows from the start of the section.
    const wanted = outlined && current >= 0.99 && current < 1.6 ? 1 : 0;
    outlineShare += (wanted - outlineShare) * (still.matches ? 1 : 1 - Math.exp(-dt * 6));
    if (Math.abs(wanted - outlineShare) < 0.001) outlineShare = wanted;
    if (f < 2) f += (2 - f) * outlineShare;
    if (settling) settle(dt);
    if (still.matches) f = Math.round(f);
    else {
      if (f < 1) spin += dt * 0.35;
      pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 4));
      pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 4));
    }
    const pointerMoving = Math.abs(pointer.x - pointer.sx) + Math.abs(pointer.y - pointer.sy) > 0.001;
    const moved = f !== lastF || (f < 1 && !still.matches);
    if (moved || dirty || pointerMoving) {
      if (moved || dirty) place(f, spin);
      scene.rotation.set(pointer.sy * 0.1, pointer.sx * 0.16, 0);
      renderer.render(scene, camera);
      canvas.classList.add('ready');
      const shown = clamp01((f - 3.85) / 0.15);
      labels.style.opacity = shown;
      if (shown > 0) for (const { bar, name, value } of tags) {
        pin(name, bar.x0 - 0.14, bar.y, halfDepth, true);
        pin(value, bar.x1 + 0.16, bar.y, -halfDepth, false); // clears the visible end face
      }
      lastF = f;
      dirty = false;
    }
    request();
  }
  const request = () => { frame ||= requestAnimationFrame(tick); };

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) request(); }).observe(story);
  document.addEventListener('visibilitychange', request);
  still.addEventListener('change', () => { dirty = true; });
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', e => {
      if (still.matches) return;
      pointer.x = e.clientX / innerWidth * 2 - 1;
      pointer.y = e.clientY / innerHeight * 2 - 1;
    }, { passive: true });
  }
  canvas.addEventListener('webglcontextlost', () => document.documentElement.classList.add('no-3d'));
  resize();
  request();
  return { showLesion };
}

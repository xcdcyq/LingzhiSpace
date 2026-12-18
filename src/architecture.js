import * as THREE from 'three';
import {
  TAU,
  mulberry32,
  clamp,
  lerp,
  createTaperedTube,
  createFoliageGeometry,
  beamBetween,
  makeCanvasTexture,
} from './utils.js';

// Shared layout constants. Keeping the door axis, pavilion and lower platform
// tied to the same numbers makes the stair route read as one continuous path.
const HALL_GROUP_X = -0.35;
const HALL_GROUP_Z = -1.25;
const DOOR_LOCAL_X = 1.27;
const DOOR_WORLD_X = HALL_GROUP_X + DOOR_LOCAL_X;
const TEA_GROUP_X = DOOR_WORLD_X;
const TEA_GROUP_Z = 3.86;
const TEA_HALF_W = 1.42;
const TEA_HALF_D = 0.9;
const TEA_OUTER_W = 1.54;
const TEA_OUTER_D = 1.02;
const DECK_BOUNDS = { xMin: -0.62, xMax: 4.1, zMin: 1.66, zMax: 5.16 };
// The lowest flight projects straight out from the platform's front edge,
// through the pavilion's open front bay, so it is the foremost piece of the
// stair route in the opening composition.
const LOW_STAIR_CX = 0.54;
const LOW_STAIR_W = 1.08;
const LOW_STAIR_ZTOP = 5.19;
const LOW_STAIR_RUN = 0.24;
const LOW_STAIR_STEPS = 5;
const LOW_LANDING_Y = 0.56;

// ---------------------------------------------------------------------------
// Small modelling helpers
// ---------------------------------------------------------------------------

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (opts.rotation) mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radiusTop, radiusBottom, height, segments, material, x = 0, y = 0, z = 0, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments, 1, opts.open ?? false), material);
  mesh.position.set(x, y, z);
  if (opts.rotation) mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  parent.add(mesh);
  return mesh;
}

function addTorus(parent, radius, tube, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, opts.radial ?? 8, opts.tubular ?? 24, opts.arc ?? TAU), material);
  mesh.position.set(x, y, z);
  if (opts.rotation) mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  parent.add(mesh);
  return mesh;
}

function v3(x, y, z) {
  return new THREE.Vector3(x, y, z);
}

// A wooden lattice window: paper plane + rails/mullions + a little sill.
function makeWindow(M, { w, h, cols = 2, rows = 3, material = M.shojiSoft, frame = M.woodBlack, sill = true, thickness = 0.055 }) {
  const group = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  paper.position.z = 0.004;
  paper.castShadow = false;
  paper.receiveShadow = true;
  group.add(paper);

  const rail = 0.068;
  addBox(group, w + rail * 1.6, rail, thickness, frame, 0, h / 2 + rail * 0.35, 0.012);
  addBox(group, w + rail * 1.6, rail, thickness, frame, 0, -h / 2 - rail * 0.35, 0.012);
  addBox(group, rail, h + rail * 0.5, thickness, frame, -w / 2 - rail * 0.3, 0, 0.012);
  addBox(group, rail, h + rail * 0.5, thickness, frame, w / 2 + rail * 0.3, 0, 0.012);

  const mullion = Math.min(0.042, Math.max(0.028, w / 28));
  for (let i = 1; i < cols; i++) {
    addBox(group, mullion, h, 0.048, frame, -w / 2 + (i / cols) * w, 0, 0.02, { cast: false });
  }
  for (let j = 1; j < rows; j++) {
    addBox(group, w, mullion, 0.048, frame, 0, -h / 2 + (j / rows) * h, 0.02, { cast: false });
  }
  if (sill) {
    addBox(group, w + 0.24, 0.075, 0.17, M.woodDark, 0, -h / 2 - 0.095, 0.06);
  }
  return group;
}

function placeWindow(parent, M, spec) {
  const win = makeWindow(M, spec);
  win.position.set(spec.x, spec.y, spec.z);
  if (spec.rotY) win.rotation.y = spec.rotY;
  parent.add(win);
  return win;
}

function addRailing(parent, M, a, b, opts = {}) {
  const height = opts.height ?? 0.68;
  const spacing = opts.spacing ?? 0.32;
  const postEvery = opts.postEvery ?? 1.1;
  const railMat = opts.mat ?? M.woodDark;
  const postMat = opts.postMat ?? M.woodDark;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.04) return;
  const ux = dx / len;
  const uz = dz / len;
  const at = (dist, lift = 0) => v3(a.x + ux * dist, a.y + lift, a.z + uz * dist);

  beamBetween(at(0, height), at(len, height), 0.072, 0.068, railMat, parent, true);
  beamBetween(at(0, height * 0.52), at(len, height * 0.52), 0.038, 0.042, railMat, parent, false);

  const postDistances = [0];
  for (let d = postEvery; d < len - 0.08; d += postEvery) postDistances.push(d);
  if (len > 0.1) postDistances.push(len);
  for (const d of postDistances) {
    const p = at(d);
    addBox(parent, 0.105, height + 0.09, 0.105, postMat, p.x, p.y + (height + 0.09) / 2, p.z);
    addBox(parent, 0.135, 0.035, 0.135, M.woodLight, p.x, p.y + height + 0.105, p.z);
  }

  for (let d = spacing * 0.7; d < len - 0.12; d += spacing) {
    let nearPost = false;
    for (const pd of postDistances) if (Math.abs(pd - d) < 0.075) nearPost = true;
    if (nearPost) continue;
    const p = at(d);
    addBox(parent, 0.032, height * 0.9, 0.032, railMat, p.x, p.y + height * 0.47, p.z, { cast: false });
  }
}

function addSteps(parent, M, { cx, zTop, yTop, yBottom, steps = 4, run = 0.25, width = 1.65 }) {
  const bottomY = Math.min(yTop, yBottom) - 0.16;
  const mats = [M.woodLight, M.deckAlt, M.deckDark];
  for (let i = 0; i < steps; i++) {
    const top = lerp(yTop, yBottom, (i + 1) / steps);
    const zc = zTop + (i + 0.5) * run;
    const height = top - bottomY;
    addBox(parent, width, height, run * 1.015, mats[i % mats.length], cx, bottomY + height / 2, zc);
    addBox(parent, width + 0.02, 0.032, 0.04, M.woodDark, cx, top - 0.016, zc + run / 2 - 0.018, { cast: false });
  }
}

function addStairRail(parent, M, { x, zTop, yTop, zBottom, yBottom, railH = 0.72 }) {
  const upperZ = zTop + 0.07;
  const lowerZ = zBottom - 0.045;
  beamBetween(v3(x, yTop + railH, upperZ), v3(x, yBottom + railH, lowerZ), 0.064, 0.06, M.woodDark, parent, true);
  const upperH = railH + 0.14;
  const lowerH = railH + 0.14;
  addBox(parent, 0.082, upperH, 0.082, M.woodDark, x, yTop + upperH / 2, upperZ);
  addBox(parent, 0.082, lowerH, 0.082, M.woodDark, x, yBottom + lowerH / 2 - 0.08, lowerZ);
  addBox(parent, 0.11, 0.035, 0.11, M.woodLight, x, yTop + upperH + 0.015, upperZ);
  addBox(parent, 0.11, 0.035, 0.11, M.woodLight, x, yBottom + lowerH - 0.065, lowerZ);
  const zM = lerp(upperZ, lowerZ, 0.52);
  const yM = lerp(yTop, yBottom, 0.52);
  const hM = railH * 0.83;
  addBox(parent, 0.052, hM, 0.052, M.woodDark, x, yM + hM / 2, zM, { cast: false });
}

function makePlaqueTexture() {
  return makeCanvasTexture(768, 256, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1e3336');
    bg.addColorStop(0.5, '#16282c');
    bg.addColorStop(1, '#0f1d20');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(99);
    for (let i = 0; i < 46; i++) {
      ctx.strokeStyle = `rgba(${rng() > 0.5 ? '120,150,140' : '0,0,0'},${0.04 + rng() * 0.08})`;
      ctx.lineWidth = 1 + rng() * 2;
      const y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + rng() * 10 - 5, w * 0.65, y + rng() * 12 - 6, w, y + rng() * 8 - 4);
      ctx.stroke();
    }
    const border = ctx.createLinearGradient(0, 0, w, h);
    border.addColorStop(0, '#d5b16b');
    border.addColorStop(0.45, '#a27c42');
    border.addColorStop(1, '#e2c17e');
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(31, 31, w - 62, h - 62);

    ctx.fillStyle = '#e2bd77';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 132px "STKaiti", "KaiTi", "Noto Serif SC", "Songti SC", serif';
    const text = '灵质空间';
    const spacing = 12;
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
    let cursor = (w - total) / 2;
    [...text].forEach((ch, i) => {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(ch, cursor + widths[i] / 2 + 3, h / 2 + 6);
      ctx.fillStyle = '#e5c27d';
      ctx.fillText(ch, cursor + widths[i] / 2, h / 2 + 2);
      cursor += widths[i] + spacing;
    });
  });
}

function makeClothTexture() {
  return makeCanvasTexture(300, 620, (ctx, w, h) => {
    ctx.fillStyle = '#e7d7b5';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(88,56,31,0.18)');
    g.addColorStop(0.15, 'rgba(88,56,31,0)');
    g.addColorStop(0.85, 'rgba(88,56,31,0)');
    g.addColorStop(1, 'rgba(88,56,31,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a94c33';
    ctx.lineWidth = 18;
    ctx.strokeRect(13, 13, w - 26, h - 26);
    ctx.strokeStyle = 'rgba(78,97,80,0.75)';
    ctx.lineWidth = 5;
    ctx.strokeRect(31, 31, w - 62, h - 62);
    ctx.beginPath();
    ctx.arc(w / 2, 300, 108, 0, TAU);
    ctx.fillStyle = '#f1e5c8';
    ctx.fill();
    ctx.strokeStyle = '#b24f33';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = '#25312f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 182px "STKaiti", "KaiTi", "Noto Serif SC", serif';
    ctx.fillText('茶', w / 2, 303);
    ctx.fillStyle = '#a94c33';
    ctx.fillRect(w / 2 - 24, 505, 48, 48);
    ctx.fillStyle = '#efe1c5';
    ctx.font = '700 34px "STKaiti", "KaiTi", serif';
    ctx.fillText('清', w / 2, 531);
  });
}

// ---------------------------------------------------------------------------
// Main deck, stilts, railings and the shimenawa rope under the right eave.
// ---------------------------------------------------------------------------

function createMainDeck(M) {
  const g = new THREE.Group();
  g.name = 'stair-pavilion-terrace';
  const rng = mulberry32(188);
  const topY = 1.42;
  const { xMin, xMax, zMin, zMax } = DECK_BOUNDS;
  const deckW = xMax - xMin;
  const deckD = zMax - zMin;
  const deckCx = (xMin + xMax) / 2;
  const deckCz = (zMin + zMax) / 2;

  // One shared timber floor: the long tea pavilion stands on its left end
  // directly opposite the hall flight, and the open terrace spreads to the right.
  // Boards run left-to-right in staggered lengths, like hand-laid waterside decking.
  addBox(g, deckW + 0.04, 0.27, deckD - 0.02, M.woodDark, deckCx, topY - 0.2, deckCz);
  const rows = 9;
  const rowD = deckD / rows;
  for (let r = 0; r < rows; r++) {
    const count = r % 2 === 0 ? 3 : 4;
    const weights = Array.from({ length: count }, () => 0.7 + rng() * 0.75);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let cursor = xMin;
    for (let i = 0; i < count; i++) {
      const segW = (deckW * weights[i]) / totalWeight;
      const mat = [M.deck, M.deck, M.deckAlt, M.deck, M.deckDark][(r * 3 + i * 2) % 5];
      addBox(g, segW - 0.018, 0.085, rowD - 0.016, mat, cursor + segW / 2, topY - 0.043 + (rng() - 0.5) * 0.008, zMin + (r + 0.5) * rowD, {
        rotation: [0, (rng() - 0.5) * 0.006, 0],
      });
      cursor += segW;
    }
  }

  // Nosing, fascia and cross joists keep the platform's edge legible from below.
  addBox(g, deckW + 0.08, 0.14, 0.085, M.woodDark, deckCx, topY - 0.082, zMax + 0.012);
  addBox(g, 0.085, 0.14, deckD + 0.05, M.woodDark, xMax + 0.012, topY - 0.082, deckCz);
  addBox(g, 0.09, 0.15, deckD, M.deckDark, xMin - 0.014, topY - 0.14, deckCz);
  for (const x of [xMin + 0.2, -0.2, 0.68, 1.58, 2.5, 3.38, xMax - 0.2]) {
    addBox(g, 0.14, 0.2, deckD - 0.1, M.woodBlack, x, topY - 0.275, deckCz);
  }

  // Stilts and stone footings over the pool.
  const stiltXs = [xMin + 0.18, -0.08, 0.92, 2.05, 3.08, xMax - 0.17];
  const stiltZs = [zMin + 0.2, 2.65, 3.74, zMax - 0.17];
  for (const x of stiltXs) {
    for (const z of stiltZs) {
      const h = 1.36;
      addBox(g, 0.16, h, 0.16, M.woodDark, x, topY - 0.24 - h / 2, z);
      addBox(g, 0.29, 0.2, 0.29, M.stoneDark, x, -0.28, z);
      addBox(g, 0.2, 0.07, 0.2, M.woodBlack, x, topY - 0.25, z);
    }
  }
  for (let i = 0; i < stiltXs.length - 1; i++) {
    const xa = stiltXs[i];
    const xb = stiltXs[i + 1];
    beamBetween(v3(xa, -0.05, zMax - 0.17), v3(xb, 1.02, zMax - 0.17), 0.085, 0.075, M.woodDark, g, true);
    beamBetween(v3(xb, -0.05, zMax - 0.17), v3(xa, 1.02, zMax - 0.17), 0.075, 0.07, M.woodDark, g, false);
  }
  beamBetween(v3(xMin + 0.18, -0.05, stiltZs[1]), v3(xMin + 0.18, 1.02, stiltZs[2]), 0.08, 0.07, M.woodDark, g, true);

  // Main hall flight. Its axis runs straight into the pavilion doorway, while
  // the shared floor opens out to the right into the waterside terrace.
  const hallCx = DOOR_WORLD_X;
  const hallZTop = 0.42;
  const hallYTop = 2.25;
  const hallW = 1.36;
  const hallSteps = 9;
  const hallRun = 0.23;
  const hallBottomZ = hallZTop + hallSteps * hallRun;
  addSteps(g, M, { cx: hallCx, zTop: hallZTop, yTop: hallYTop, yBottom: topY, steps: hallSteps, run: hallRun, width: hallW });
  addBox(g, hallW + 0.14, 0.075, 0.28, M.deckAlt, hallCx, hallYTop - 0.0375, hallZTop + 0.12);
  for (const side of [-1, 1]) {
    const sx = hallCx + side * (hallW / 2 + 0.055);
    beamBetween(v3(sx, topY - 0.06, hallBottomZ + 0.03), v3(sx, hallYTop - 0.16, hallZTop + 0.02), 0.14, 0.22, M.woodDark, g, true);
    addStairRail(g, M, {
      x: hallCx + side * (hallW / 2 + 0.105),
      zTop: hallZTop,
      yTop: hallYTop,
      zBottom: hallBottomZ,
      yBottom: topY,
      railH: 0.74,
    });
  }

  // The lowest flight starts on the platform's front edge, directly beneath
  // the pavilion's open front bay. It faces out toward the viewer (diagonally
  // down-left in the opening camera) instead of running sideways off the deck.
  const lowTopZ = LOW_STAIR_ZTOP;
  const lowW = LOW_STAIR_W;
  const lowSteps = LOW_STAIR_STEPS;
  const lowRun = LOW_STAIR_RUN;
  const lowYBottom = LOW_LANDING_Y;
  const lowBottomZ = lowTopZ + lowSteps * lowRun;
  addSteps(g, M, {
    cx: LOW_STAIR_CX,
    zTop: lowTopZ,
    yTop: topY,
    yBottom: lowYBottom,
    steps: lowSteps,
    run: lowRun,
    width: lowW,
  });
  addBox(g, lowW + 0.12, 0.075, 0.23, M.deckAlt, LOW_STAIR_CX, topY - 0.0375, lowTopZ + 0.115);
  for (const side of [-1, 1]) {
    const sx = LOW_STAIR_CX + side * (lowW / 2 + 0.055);
    beamBetween(v3(sx, lowYBottom - 0.06, lowBottomZ + 0.025), v3(sx, topY - 0.08, lowTopZ + 0.02), 0.12, 0.19, M.woodDark, g, true);
    addStairRail(g, M, {
      x: LOW_STAIR_CX + side * (lowW / 2 + 0.105),
      zTop: lowTopZ,
      yTop: topY,
      zBottom: lowBottomZ,
      yBottom: lowYBottom,
      railH: 0.7,
    });
  }
  // Foremost lower quay, its four piles and the crossing brace facing the water.
  const landingW = 1.36;
  const landingD = 0.88;
  const landingCz = lowBottomZ + 0.035 + landingD / 2;
  addBox(g, landingW, 0.085, landingD, M.deck, LOW_STAIR_CX, lowYBottom - 0.0425, landingCz);
  addBox(g, landingW + 0.035, 0.07, 0.08, M.woodDark, LOW_STAIR_CX, lowYBottom - 0.14, landingCz - landingD / 2 + 0.035);
  addBox(g, landingW + 0.035, 0.07, 0.08, M.woodDark, LOW_STAIR_CX, lowYBottom - 0.14, landingCz + landingD / 2 - 0.035);
  const landingPileXs = [LOW_STAIR_CX - 0.52, LOW_STAIR_CX + 0.52];
  const landingPileZs = [landingCz - 0.28, landingCz + 0.28];
  for (const x of landingPileXs) {
    for (const z of landingPileZs) {
      const h = 0.98;
      addBox(g, 0.14, h, 0.14, M.woodDark, x, lowYBottom - 0.07 - h / 2, z);
      addBox(g, 0.27, 0.16, 0.27, M.stoneDark, x, -0.36, z);
      addBox(g, 0.19, 0.06, 0.19, M.woodBlack, x, lowYBottom - 0.085, z);
    }
  }
  const braceZ = landingPileZs[1];
  beamBetween(v3(landingPileXs[0], -0.34, braceZ), v3(landingPileXs[1], lowYBottom - 0.28, braceZ), 0.075, 0.07, M.woodDark, g, true);
  beamBetween(v3(landingPileXs[1], -0.34, braceZ), v3(landingPileXs[0], lowYBottom - 0.28, braceZ), 0.07, 0.065, M.woodDark, g, false);
  addBox(g, 1.12, 0.12, 0.115, M.woodDark, LOW_STAIR_CX, lowYBottom - 0.19, braceZ);
  // A small stone lamp marks the landing at the very front of the route.
  {
    const lx = LOW_STAIR_CX - 0.44;
    const lz = landingCz + 0.25;
    addCylinder(g, 0.085, 0.12, 0.17, 8, M.stoneWarm, lx, lowYBottom + 0.085, lz);
    addBox(g, 0.2, 0.045, 0.2, M.stoneLight, lx, lowYBottom + 0.195, lz);
    addCylinder(g, 0.075, 0.06, 0.1, 8, M.stoneLampGlow, lx, lowYBottom + 0.265, lz);
    addBox(g, 0.22, 0.045, 0.22, M.stoneDark, lx, lowYBottom + 0.34, lz);
  }

  // The waterside terrace is deliberately rail-free on every outer edge, just
  // like the open platform in the setting sheet. Only the stair flights and the
  // pavilion's low seating rail and the two stair balustrades keep their timber
  // guards.

  // Two small stone step lanterns sit on the terrace: one at the pavilion's
  // front corner, one at the open terrace's water-side corner.
  for (const [x, z] of [[0.16, 2.06], [3.78, 4.82]]) {
    addCylinder(g, 0.085, 0.12, 0.17, 8, M.stoneWarm, x, topY + 0.085, z);
    addBox(g, 0.2, 0.045, 0.2, M.stoneLight, x, topY + 0.195, z);
    addCylinder(g, 0.075, 0.06, 0.1, 8, M.stoneLampGlow, x, topY + 0.265, z);
    addBox(g, 0.22, 0.045, 0.22, M.stoneDark, x, topY + 0.34, z);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Main hall
// ---------------------------------------------------------------------------

function addSideVeranda(group, M) {
  // The low veranda under the right eave: water vat, bamboo ladle and a drying cloth.
  const floorY = 2.25;
  const x0 = 2.02;
  const x1 = 3.02;
  const z0 = -1.12;
  const z1 = 1.62;
  const midZ = (z0 + z1) / 2;
  for (let i = 0; i < 8; i++) {
    const x = lerp(x0 + 0.07, x1 - 0.07, i / 7);
    addBox(group, 0.108, 0.07, z1 - z0, i % 3 === 1 ? M.deckAlt : M.deck, x, floorY - 0.035, midZ, {
      rotation: [0, 0, (i - 3.5) * 0.0012],
    });
  }
  addBox(group, 1.08, 0.19, 0.14, M.woodDark, (x0 + x1) / 2, floorY - 0.145, z0 + 0.02);
  addBox(group, 0.14, 0.19, 2.86, M.woodDark, x0 + 0.04, floorY - 0.145, midZ);
  for (const z of [z0, z0 + 0.85, 0.25, 1.08, z1]) {
    addBox(group, 0.99, 0.14, 0.12, M.woodBlack, (x0 + x1) / 2, floorY - 0.225, z);
  }

  // Supporting posts rising into the deep eave.
  for (const z of [z0 + 0.15, z1 - 0.15]) {
    addBox(group, 0.15, 3.32, 0.15, M.woodBlack, x1 - 0.08, floorY + 1.64, z);
    addBox(group, 0.23, 0.12, 0.23, M.stoneLight, x1 - 0.08, floorY + 0.06, z);
    addBox(group, 0.2, 0.06, 0.2, M.woodBlack, x1 - 0.08, floorY + 3.28, z);
    beamBetween(v3(x1 - 0.08, floorY + 2.5, z), v3(x0 + 0.12, floorY + 2.86, z), 0.075, 0.075, M.woodDark, group, true);
  }
  addBox(group, 0.13, 0.15, z1 - z0, M.woodDark, x1 - 0.08, floorY + 2.63, midZ);

  // Enclosing rail, open on the hall side.
  addRailing(group, M, v3(x1 - 0.05, floorY, z0 + 0.08), v3(x1 - 0.05, floorY, z1 - 0.05), { height: 0.6, spacing: 0.28, postEvery: 0.9 });
  addRailing(group, M, v3(x0 + 0.04, floorY, z1 - 0.04), v3(x1 - 0.05, floorY, z1 - 0.04), { height: 0.6, spacing: 0.28, postEvery: 0.52 });
  addRailing(group, M, v3(x0 + 0.04, floorY, z0 + 0.06), v3(x1 - 0.05, floorY, z0 + 0.06), { height: 0.6, spacing: 0.28, postEvery: 0.52 });

  // A broad dark water vat with a bamboo ladle across its rim.
  const vatProfile = [
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.31, 0.06),
    new THREE.Vector2(0.34, 0.25),
    new THREE.Vector2(0.32, 0.43),
    new THREE.Vector2(0.275, 0.52),
    new THREE.Vector2(0.3, 0.56),
  ];
  const vat = new THREE.Mesh(new THREE.LatheGeometry(vatProfile, 20), M.stoneDark);
  vat.position.set(x1 - 0.45, floorY, -0.35);
  vat.castShadow = true;
  vat.receiveShadow = true;
  group.add(vat);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#5b9fa8', roughness: 0.2, metalness: 0.08, emissive: '#123e48', emissiveIntensity: 0.22 });
  const vatWater = new THREE.Mesh(new THREE.CircleGeometry(0.275, 24), waterMat);
  vatWater.rotation.x = -Math.PI / 2;
  vatWater.position.set(x1 - 0.45, floorY + 0.555, -0.35);
  group.add(vatWater);
  addTorus(group, 0.295, 0.024, M.stoneWarm, x1 - 0.45, floorY + 0.56, -0.35, { rotation: [Math.PI / 2, 0, 0], tubular: 24, radial: 6 });
  const ladle = addCylinder(group, 0.018, 0.018, 0.84, 7, M.bamboo, x1 - 0.42, floorY + 0.62, -0.33, {
    rotation: [0.2, 0.3, Math.PI / 2 - 0.16],
  });
  ladle.castShadow = true;

  // A small storage jar and a folded towel hanging over the front rail.
  const jarProfile = [
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.16, 0.08),
    new THREE.Vector2(0.18, 0.23),
    new THREE.Vector2(0.13, 0.36),
    new THREE.Vector2(0.09, 0.39),
  ];
  const jar = new THREE.Mesh(new THREE.LatheGeometry(jarProfile, 16), M.trimTeal);
  jar.position.set(x1 - 0.35, floorY, 0.84);
  jar.castShadow = true;
  group.add(jar);
  addCylinder(group, 0.1, 0.1, 0.035, 14, M.woodDark, x1 - 0.35, floorY + 0.405, 0.84);

  const clothGeo = new THREE.PlaneGeometry(0.68, 0.58, 4, 5);
  const cloth = new THREE.Mesh(clothGeo, M.trimCream);
  cloth.material = M.trimCream.clone();
  cloth.material.side = THREE.DoubleSide;
  cloth.position.set((x0 + x1) / 2 + 0.08, floorY + 0.35, z1 + 0.075);
  cloth.rotation.x = 0.05;
  cloth.castShadow = true;
  group.add(cloth);
  addBox(group, 0.68, 0.065, 0.035, M.vermilion, (x0 + x1) / 2 + 0.08, floorY + 0.095, z1 + 0.086);
}

// Heavy timber piles carry the hall down into the rock and water. The front
// bay behind the stair is left open, so the nine wooden treads read cleanly.
function addHallPiles(group, M) {
  const pileTop = 1.93;
  const pileBottom = -0.2;
  const pileH = pileTop - pileBottom;
  const pileMap = new Map();
  const addPile = (x, z) => pileMap.set(`${x.toFixed(2)},${z.toFixed(2)}`, [x, z]);

  for (const x of [-2.08, 2.08]) {
    for (const z of [-1.56, -0.52, 0.52, 1.5]) addPile(x, z);
  }
  for (const x of [-2.08, -1.02, 0.02, 1.02, 2.08]) addPile(x, -1.56);
  for (const x of [-2.08, -1.02, -0.06, 2.08]) addPile(x, 1.5);

  for (const [x, z] of pileMap.values()) {
    addBox(group, 0.16, pileH, 0.16, M.woodDark, x, pileBottom + pileH / 2, z);
    addBox(group, 0.29, 0.18, 0.29, M.stoneDark, x, -0.32, z);
    addBox(group, 0.2, 0.065, 0.2, M.woodBlack, x, 1.62, z);
    addBox(group, 0.2, 0.07, 0.2, M.woodLight, x, 0.72, z);
  }

  // Tie beams run around the pile ring at mid-height and under the stone plinth.
  for (const y of [0.72, 1.66]) {
    for (const z of [-1.56, 1.5]) {
      addBox(group, 4.34, 0.115, 0.12, M.woodDark, 0, y, z);
    }
    for (const x of [-2.08, 2.08]) {
      addBox(group, 0.12, 0.115, 3.18, M.woodDark, x, y, -0.03);
    }
  }

  const addBracePair = (a, b, fixedAxis, fixedValue) => {
    const p = (along, y) => (fixedAxis === 'z' ? v3(along, y, fixedValue) : v3(fixedValue, y, along));
    beamBetween(p(a, -0.02), p(b, 1.56), 0.078, 0.072, M.woodDark, group, true);
    beamBetween(p(b, -0.02), p(a, 1.56), 0.074, 0.068, M.woodDark, group, false);
  };
  // Front bay (clear of the stair opening), back and both sides.
  for (const [a, b] of [[-2.08, -1.02], [-1.02, 0.02]]) addBracePair(a, b, 'z', 1.5);
  for (const [a, b] of [[-2.08, -1.02], [-1.02, 0.02], [0.02, 1.02], [1.02, 2.08]]) addBracePair(a, b, 'z', -1.56);
  for (const x of [-2.08, 2.08]) {
    for (const [a, b] of [[-1.56, -0.52], [-0.52, 0.52], [0.52, 1.5]]) addBracePair(a, b, 'x', x);
  }
}

function createMainHall(M, scene, lights) {
  const group = new THREE.Group();
  group.name = 'lingzhi-pavilion';
  group.position.set(HALL_GROUP_X, 0, HALL_GROUP_Z);
  scene.add(group);

  const baseY = 2.25;
  const frontZ = 1.48;
  const bodyW = 4.0;

  // Stone plinth, floor and front veranda lip.
  addBox(group, 4.42, 0.38, 3.58, M.stoneDark, 0, 2.06, 0);
  addBox(group, 4.5, 0.09, 3.66, M.stone, 0, 1.9, 0);
  addBox(group, 4.12, 0.08, 3.24, M.woodDark, 0, 2.26, 0);
  addBox(group, 4.04, 0.11, 0.13, M.stoneLight, 0, 2.31, 1.77);
  addBox(group, 4.04, 0.11, 0.13, M.stoneLight, 0, 2.31, -1.77);
  addBox(group, 0.13, 0.11, 3.44, M.stoneLight, 2.0, 2.31, 0);
  addBox(group, 0.13, 0.11, 3.44, M.stoneLight, -2.0, 2.31, 0);
  addBox(group, 1.78, 0.06, 0.22, M.woodDark, 0, 2.325, 1.64);
  addSideVeranda(group, M);
  addHallPiles(group, M);

  // Front facade: two wooden-grid windows side by side on the left, with one
  // tall double-leaf doorway to their right. The door axis is the same line
  // followed by the nine-step stair and the tea pavilion.
  const wallT = 0.13;
  const doorX = DOOR_LOCAL_X;
  const win1X = -0.04;
  const win2X = -1.23;
  // Timber casings make both left-hand windows read clearly as joinery.
  for (const [x, w, cols, material] of [
    [win1X, 0.88, 3, M.shojiWarm],
    [win2X, 1.1, 4, M.shojiWarm],
  ]) {
    const bayW = w + 0.28;
    addBox(group, bayW, 1.1, wallT, M.plasterAccent, x, 2.82, frontZ);
    addBox(group, bayW, 0.17, wallT, M.plaster, x, 4.96, frontZ);
    placeWindow(group, M, {
      x,
      y: 4.12,
      z: frontZ + 0.071,
      w,
      h: 1.5,
      cols,
      rows: 5,
      material,
      frame: M.woodDark,
    });
    addBox(group, w + 0.16, 0.095, 0.16, M.woodDark, x, 4.935, frontZ + 0.095);
    addBox(group, w + 0.07, 0.085, 0.25, M.woodDark, x, 3.315, frontZ + 0.105);
    for (const side of [-1, 1]) {
      addBox(group, 0.09, 1.64, 0.16, M.woodDark, x + side * (w / 2 + 0.075), 4.12, frontZ + 0.095);
    }
  }
  // Shelf for a ceramic jar and a small potted twig beneath the left window.
  addBox(group, 1.36, 0.07, 0.25, M.woodDark, win2X, 3.215, frontZ + 0.19);
  addBox(group, 0.1, 0.14, 0.12, M.woodBlack, win2X - 0.57, 3.1, frontZ + 0.16, { cast: false });
  addBox(group, 0.1, 0.14, 0.12, M.woodBlack, win2X + 0.58, 3.1, frontZ + 0.16, { cast: false });
  const jarProfile = [
    new THREE.Vector2(0.075, 0),
    new THREE.Vector2(0.12, 0.06),
    new THREE.Vector2(0.14, 0.2),
    new THREE.Vector2(0.11, 0.31),
    new THREE.Vector2(0.06, 0.36),
    new THREE.Vector2(0.065, 0.4),
  ];
  const jar = new THREE.Mesh(new THREE.LatheGeometry(jarProfile, 16), M.trimTeal);
  const jarX = win2X + 0.35;
  jar.position.set(jarX, 3.255, frontZ + 0.2);
  jar.castShadow = true;
  group.add(jar);
  const twigBaseX = win2X - 0.29;
  addCylinder(group, 0.085, 0.075, 0.13, 14, M.bronzeDark, twigBaseX, 3.315, frontZ + 0.2);
  // Tiny branch in the second pot.
  const twigCurve = new THREE.CatmullRomCurve3([
    v3(twigBaseX, 3.4, 1.67),
    v3(twigBaseX - 0.08, 3.7, 1.67),
    v3(twigBaseX - 0.22, 3.92, 1.68),
    v3(twigBaseX - 0.14, 4.14, 1.67),
  ]);
  const twig = new THREE.Mesh(createTaperedTube(twigCurve, 0.022, 0.008, 10, 5, 5), M.woodDark);
  twig.castShadow = true;
  group.add(twig);
  const miniLeafGeo = new THREE.IcosahedronGeometry(0.11, 0);
  for (const [x, y, s] of [
    [twigBaseX - 0.2, 3.91, 1.0],
    [twigBaseX - 0.1, 4.05, 0.8],
    [twigBaseX - 0.25, 3.78, 0.75],
  ]) {
    const leaf = new THREE.Mesh(miniLeafGeo, M.trimTeal);
    leaf.position.set(x, y, 1.69);
    leaf.scale.set(s * 1.2, s * 0.65, s * 0.9);
    leaf.rotation.z = x * 2;
    group.add(leaf);
  }

  // Door bay: heavy lintel, transom, and two panelled doors.
  addBox(group, 1.27, 0.17, wallT, M.plaster, doorX, 4.96, frontZ);
  addBox(group, 1.5, 0.14, 0.2, M.woodBlack, doorX, 4.73, frontZ + 0.035);
  placeWindow(group, M, { x: doorX, y: 4.92, z: frontZ + 0.085, w: 1.2, h: 0.22, cols: 4, rows: 1, material: M.shojiSoft, frame: M.woodDark, sill: false });
  addBox(group, 1.48, 0.07, 0.28, M.woodDark, doorX, 2.28, frontZ + 0.055);
  addBox(group, 0.07, 2.41, 0.11, M.woodBlack, doorX, 3.47, frontZ + 0.075);
  for (const side of [-1, 1]) {
    addBox(group, 0.075, 2.44, 0.14, M.woodDark, doorX + side * 0.65, 3.47, frontZ + 0.08);
  }

  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    const leafW = 0.58;
    const leafH = 2.38;
    leaf.position.set(doorX + side * 0.3, 3.47, frontZ + 0.1);
    group.add(leaf);
    addBox(leaf, leafW, leafH, 0.05, M.woodDark, 0, 0, 0);
    addBox(leaf, 0.075, leafH, 0.075, M.woodBlack, -leafW / 2 + 0.04, 0, 0.015);
    addBox(leaf, 0.075, leafH, 0.075, M.woodBlack, leafW / 2 - 0.04, 0, 0.015);
    addBox(leaf, leafW, 0.08, 0.075, M.woodBlack, 0, leafH / 2 - 0.04, 0.015);
    addBox(leaf, leafW, 0.09, 0.075, M.woodBlack, 0, -leafH / 2 + 0.045, 0.015);
    const win = makeWindow(M, { w: 0.37, h: 0.72, cols: 2, rows: 3, material: M.shojiWarm, frame: M.woodBlack, sill: false, thickness: 0.045 });
    win.position.set(0, 0.46, 0.042);
    leaf.add(win);
    addBox(leaf, 0.4, 0.7, 0.026, M.woodRed, 0, -0.48, 0.038);
    addBox(leaf, 0.4, 0.03, 0.055, M.woodBlack, 0, -0.24, 0.048, { cast: false });
    addBox(leaf, 0.4, 0.03, 0.055, M.woodBlack, 0, -0.73, 0.048, { cast: false });
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 18), M.bronze);
    handle.position.set(-side * (leafW / 2 - 0.11), -0.06, 0.075);
    handle.rotation.y = 0.26;
    handle.castShadow = true;
    leaf.add(handle);
    addBox(leaf, 0.1, 0.06, 0.03, M.bronzeDark, -side * (leafW / 2 - 0.11), 0.01, 0.055, { cast: false });
  }

  // Skirting boards along the two left-hand window bays.
  addBox(group, 0.91, 0.2, 0.07, M.woodDark, win1X, 2.34, frontZ + 0.075);
  addBox(group, 1.13, 0.2, 0.07, M.woodDark, win2X, 2.34, frontZ + 0.075);

  // Back wall and side walls.
  addBox(group, bodyW, 2.75, 0.11, M.plaster, 0, 3.625, -frontZ);
  addBox(group, 0.11, 2.75, 2.96, M.plaster, -1.93, 3.625, 0);
  addBox(group, 0.11, 2.75, 2.96, M.plaster, 1.93, 3.625, 0);
  // Side windows, most visible on the long right side in the panoramic camera.
  for (const z of [-0.45, 0.55]) {
    placeWindow(group, M, {
      x: 1.988,
      y: 4.02,
      z,
      w: 0.7,
      h: 1.22,
      cols: 2,
      rows: 4,
      material: M.shojiDim,
      rotY: Math.PI / 2,
    });
  }
  placeWindow(group, M, {
    x: -1.988,
    y: 4.05,
    z: 0.15,
    w: 0.72,
    h: 1.2,
    cols: 2,
    rows: 4,
    material: M.shojiDim,
    rotY: -Math.PI / 2,
  });
  placeWindow(group, M, {
    x: 1.988,
    y: 4.15,
    z: -1.04,
    w: 0.36,
    h: 1.0,
    cols: 1,
    rows: 4,
    material: M.shojiSoft,
    rotY: Math.PI / 2,
    sill: false,
  });

  // Upper plaster band with dark timber frame.
  addBox(group, bodyW, 0.74, 0.12, M.plasterWarm, 0, 5.37, frontZ);
  addBox(group, bodyW, 0.74, 0.12, M.plasterWarm, 0, 5.37, -frontZ);
  addBox(group, 0.12, 0.74, 2.96, M.plasterWarm, -1.93, 5.37, 0);
  addBox(group, 0.12, 0.74, 2.96, M.plasterWarm, 1.93, 5.37, 0);
  addBox(group, 4.16, 0.14, 0.16, M.woodBlack, 0, 5.03, frontZ + 0.02);
  addBox(group, 4.16, 0.14, 0.16, M.woodBlack, 0, 5.71, frontZ + 0.02);
  addBox(group, 4.16, 0.14, 0.16, M.woodBlack, 0, 5.03, -frontZ - 0.02);
  addBox(group, 4.16, 0.14, 0.16, M.woodBlack, 0, 5.71, -frontZ - 0.02);
  for (const x of [-1.93, 1.93]) {
    addBox(group, 0.16, 0.14, 3.08, M.woodBlack, x, 5.03, 0);
    addBox(group, 0.16, 0.14, 3.08, M.woodBlack, x, 5.71, 0);
  }
  for (const x of [-1.27, -0.04, 1.23]) {
    addBox(group, 0.055, 0.56, 0.06, M.woodDark, x, 5.37, frontZ + 0.065, { cast: false });
  }
  for (const z of [-0.75, 0.82]) {
    addBox(group, 0.06, 0.56, 0.055, M.woodDark, 1.99, 5.37, z, { cast: false });
    addBox(group, 0.06, 0.56, 0.055, M.woodDark, -1.99, 5.37, z, { cast: false });
  }

  // Full-height timber posts with stone bases.
  const postXs = [-1.92, -0.62, 0.54, 1.92];
  for (const z of [frontZ, -frontZ]) {
    for (const x of postXs) {
      addBox(group, 0.16, 3.52, 0.16, M.woodBlack, x, 4.01, z);
      addBox(group, 0.23, 0.13, 0.23, M.stoneLight, x, 2.34, z);
      addBox(group, 0.2, 0.06, 0.2, M.woodDark, x, 5.77, z);
    }
  }
  for (const side of [-1, 1]) {
    for (const z of [-0.55, 0.55]) {
      addBox(group, 0.15, 3.52, 0.15, M.woodBlack, side * 1.92, 4.01, z);
      addBox(group, 0.22, 0.13, 0.22, M.stoneLight, side * 1.92, 2.34, z);
    }
  }

  // Layered dougong bracket clusters carry the upturned eave on all four
  // sides. Each set has a bearing block, two cross-arms, stepped small blocks
  // and a sloping cantilever that reaches out under the purlin.
  for (const x of [-1.64, -0.82, 0, 0.82, 1.64]) {
    addDougongSet(group, M, x, 5.4, frontZ + 0.065, 0);
    addDougongSet(group, M, x, 5.4, -frontZ - 0.065, Math.PI);
  }
  for (const z of [-0.78, 0, 0.78]) {
    addDougongSet(group, M, 1.93, 5.4, z, Math.PI / 2);
    addDougongSet(group, M, -1.93, 5.4, z, -Math.PI / 2);
  }
  // Diagonal corner clusters fan outward beneath the four flying eaves.
  for (const [x, z, rot] of [
    [1.83, frontZ + 0.05, Math.PI / 4],
    [-1.83, frontZ + 0.05, -Math.PI / 4],
    [1.83, -frontZ - 0.05, (Math.PI * 3) / 4],
    [-1.83, -frontZ - 0.05, (-Math.PI * 3) / 4],
  ]) {
    addDougongSet(group, M, x, 5.42, z, rot, 1.08);
  }
  // Eave purlins tie the clusters into one continuous ring beneath the roof.
  for (const z of [frontZ + 0.42, -frontZ - 0.42]) {
    addBox(group, 4.38, 0.13, 0.13, M.woodBlack, 0, 5.77, z);
    addBox(group, 4.12, 0.07, 0.08, M.woodLight, 0, 5.63, z - Math.sign(z) * 0.17);
  }
  for (const x of [1.96, -1.96]) {
    addBox(group, 0.13, 0.13, 3.8, M.woodBlack, x + Math.sign(x) * 0.42, 5.77, 0);
    addBox(group, 0.08, 0.07, 3.62, M.woodLight, x + Math.sign(x) * 0.25, 5.63, 0);
  }

  // Inscribed name plaque under the main eave.
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: makePlaqueTexture(),
    roughness: 0.52,
    metalness: 0.1,
    emissive: new THREE.Color('#f0b65f'),
    emissiveIntensity: 0.08,
  });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.46), plaqueMat);
  const plaqueX = 1.2;
  plaque.position.set(plaqueX, 5.39, frontZ + 0.085);
  group.add(plaque);
  addBox(group, 1.56, 0.06, 0.1, M.woodBlack, plaqueX, 5.65, frontZ + 0.06);
  addBox(group, 1.56, 0.06, 0.1, M.woodBlack, plaqueX, 5.13, frontZ + 0.06);
  lights.plaqueMat = plaqueMat;

  // Main roof.
  const roof = buildPyramidRoof(M);
  roof.position.set(0, 7.58, 0);
  group.add(roof);

  return group;
}

// A compact timber bracket cluster (斗拱): bearing block, cross arms, stepped
// small blocks and two projecting cantilevers. The local +Z points out from the
// wall so the same set can be turned to face all four sides of the pavilion.
function addDougongSet(parent, M, x, y, z, rotY = 0, scale = 1) {
  const g = new THREE.Group();
  g.name = 'dougong-bracket-cluster';
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);
  parent.add(g);

  const B = (w, h, d, mat, ox, oy, oz, rz = 0, rx = 0) => addBox(
    g, w, h, d, mat, ox, oy, oz, { rotation: [rx, 0, rz] },
  );

  // 栌斗: broad bearing block seated on the column head.
  B(0.29, 0.115, 0.27, M.woodBlack, 0, 0.045, 0.02);
  B(0.2, 0.06, 0.19, M.woodLight, 0, 0.125, 0.035);

  // First tier: 泥道拱 and 华拱, with four small 升 blocks on the arm ends.
  B(0.68, 0.105, 0.12, M.woodDark, 0, 0.185, 0.06);
  for (const dx of [-0.29, -0.145, 0.145, 0.29]) {
    B(0.105, 0.072, 0.135, M.woodLight, dx, 0.27, 0.06);
  }
  B(0.125, 0.105, 0.35, M.woodBlack, 0, 0.19, 0.19);

  // Second tier: the longer 瓜子拱 carries the next course of blocks.
  B(0.86, 0.1, 0.125, M.woodDark, 0, 0.325, 0.075);
  for (const dx of [-0.37, -0.2, 0, 0.2, 0.37]) {
    B(0.11, 0.075, 0.145, M.woodLight, dx, 0.41, 0.08);
  }
  B(0.135, 0.105, 0.54, M.woodBlack, 0, 0.315, 0.27);
  B(0.17, 0.08, 0.17, M.woodLight, 0, 0.405, 0.5);

  // Top course: 令拱 and the long sloping 昂 that reaches out under the eave.
  B(0.42, 0.085, 0.11, M.woodDark, 0, 0.455, 0.08);
  for (const dx of [-0.145, 0.145]) {
    B(0.1, 0.065, 0.13, M.woodLight, dx, 0.53, 0.085);
  }
  B(0.1, 0.1, 0.72, M.woodBlack, 0, 0.385, 0.31, 0, 0.27);
  B(0.16, 0.12, 0.19, M.woodDark, 0, 0.285, 0.655, 0, 0.27);
  B(0.105, 0.065, 0.22, M.woodLight, 0, 0.225, 0.66, 0, 0.27);
}

// ---------------------------------------------------------------------------
// Hip roof with upturned corners, curved tile ribs, finials and moss patches.
// ---------------------------------------------------------------------------

function buildPyramidRoof(M) {
  const g = new THREE.Group();
  g.name = 'square-pyramidal-roof';
  // A square, four-sided hipped roof gathered to one high point (攒尖顶), with
  // a bronze-tiled treasure finial. Four uplifted corners keep the daege-an
  // silhouette while the plan reads as a square tent rather than a long ridge.
  const half = 3.26;
  const eaveY = -1.86;
  const apexY = 0.82;

  function surfaceY(s, v) {
    const abs = Math.abs(s);
    const corner = Math.pow(abs, 5);
    const profile = Math.pow(v, 0.72);
    const lift = 0.68 * corner * Math.pow(v, 2.55) + 0.12 * corner * v;
    const arch = 0.085 * Math.sin(v * Math.PI) * (1 - corner);
    return lerp(apexY, eaveY, profile) + lift + arch;
  }

  function facePoint(face, s, v) {
    const reach = half * v;
    const y = surfaceY(s, v);
    if (face === 0) return v3(s * reach, y, reach);
    if (face === 1) return v3(reach, y, s * reach);
    if (face === 2) return v3(-s * reach, y, -reach);
    return v3(-reach, y, s * reach);
  }

  const normalHints = [
    v3(0, 0.45, 1),
    v3(1, 0.45, 0),
    v3(0, 0.45, -1),
    v3(-1, 0.45, 0),
  ];

  function faceNormal(face, s, v) {
    const sc = clamp(s, -0.992, 0.992);
    const eps = 0.008;
    const ds = facePoint(face, clamp(sc + eps, -0.998, 0.998), v)
      .sub(facePoint(face, clamp(sc - eps, -0.998, 0.998), v));
    const dv = facePoint(face, sc, clamp(v + eps, 0.012, 1))
      .sub(facePoint(face, sc, clamp(v - eps, 0.012, 1)));
    const n = ds.cross(dv);
    if (n.lengthSq() < 1e-12) return v3(0, 1, 0);
    n.normalize();
    if (n.dot(normalHints[face]) < 0) n.negate();
    return n;
  }

  function gridSurface(pointFn, nu, nv) {
    const positions = [];
    const indices = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const p = pointFn(i / nu, j / nv);
        positions.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  for (let face = 0; face < 4; face++) {
    const geo = gridSurface((u, v) => facePoint(face, lerp(-1, 1, u), lerp(0.008, 1, v)), 20, 10);
    const mesh = new THREE.Mesh(geo, M.roof);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  function addRoofTube(points, radius, mat, tubular = 10, radial = 4, r0 = radius, r1 = radius) {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = createTaperedTube(curve, r0, r1, tubular, radial, 8);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  }

  // Radial tile ribs fan down from the single peak to every eave edge.
  const ribCount = 15;
  for (let face = 0; face < 4; face++) {
    for (let i = 0; i < ribCount; i++) {
      const s = lerp(-0.86, 0.86, i / (ribCount - 1));
      const pts = [];
      for (let k = 0; k <= 7; k++) {
        const v = lerp(0.06, 0.985, k / 7);
        pts.push(facePoint(face, s, v).addScaledVector(faceNormal(face, s, v), 0.03));
      }
      addRoofTube(pts, 0.03, i % 4 === 0 ? M.roofRibOld : M.roofRib, 8, 4);
    }
  }

  // Overlapping tile courses wrap around the pyramid as concentric squares.
  for (let face = 0; face < 4; face++) {
    for (const v of [0.28, 0.44, 0.6, 0.75, 0.88]) {
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const s = lerp(-0.965, 0.965, k / 14);
        pts.push(facePoint(face, s, v).addScaledVector(faceNormal(face, s, v), 0.026));
      }
      addRoofTube(pts, 0.02, M.roofRibOld, 28, 4);
    }
  }

  // Heavy eave fascia: four scalloped edges lifting at the corners.
  for (let face = 0; face < 4; face++) {
    const pts = [];
    for (let k = 0; k <= 24; k++) {
      const p = facePoint(face, lerp(-1, 1, k / 24), 1.008);
      p.y -= 0.052;
      pts.push(p);
    }
    addRoofTube(pts, 0.075, M.woodDark, 40, 5);

    // A raised outer tile lip gives the eave a second, sharper silhouette.
    const trimPts = [];
    for (let k = 0; k <= 28; k++) {
      const p = facePoint(face, lerp(-1, 1, k / 28), 1.03);
      p.y -= 0.024;
      trimPts.push(p);
    }
    addRoofTube(trimPts, 0.033, M.roofOld, 44, 5);

    // Row of tile-end medallions (瓦当) punctuating every flying eave.
    const capRotation = [
      [Math.PI / 2, 0, 0],
      [0, 0, -Math.PI / 2],
      [-Math.PI / 2, 0, 0],
      [0, 0, Math.PI / 2],
    ][face];
    for (let i = 0; i < 17; i++) {
      const s = lerp(-0.94, 0.94, i / 16);
      const p = facePoint(face, s, 1.002);
      p.y -= 0.015;
      if (face === 0) p.z += 0.035;
      if (face === 1) p.x += 0.035;
      if (face === 2) p.z -= 0.035;
      if (face === 3) p.x -= 0.035;
      addCylinder(g, 0.036, 0.036, 0.055, 8, i % 4 === 0 ? M.bronzeDark : M.roofRibOld, p.x, p.y, p.z, {
        rotation: capRotation,
        cast: i % 3 === 0,
      });
    }
  }

  // Four hip ridges meet at the peak; each corner finishes in a slender,
  // upward-curling horn of dark tile.
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const v = lerp(0.025, 1, k / 10);
      pts.push(v3(sx * half * v, surfaceY(1, v) + 0.07, sz * half * v));
    }
    addRoofTube(pts, 0.073, M.roofOld, 20, 6, 0.088, 0.064);
    const c = pts[pts.length - 1];
    const curl = [
      c,
      c.clone().add(v3(sx * 0.12, 0.16, sz * 0.12)),
      c.clone().add(v3(sx * 0.28, 0.37, sz * 0.28)),
      c.clone().add(v3(sx * 0.42, 0.64, sz * 0.42)),
    ];
    addRoofTube(curl, 0.05, M.roofRib, 14, 6, 0.075, 0.021);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), M.bronze);
    tip.position.copy(curl[curl.length - 1]);
    tip.castShadow = true;
    g.add(tip);
    // A small gilded hoof ornament just below the horn.
    const horn = curl[2].clone().lerp(curl[3], 0.36);
    addCylinder(g, 0.03, 0.045, 0.12, 6, M.bronzeDark, horn.x, horn.y - 0.09, horn.z, {
      rotation: [sx * 0.55, 0, -sz * 0.45],
      cast: false,
    });
  }

  // Central treasure finial (宝顶): octagonal tile foot, gourd-shaped body and
  // a bronze needle point. It is the apex of the square roof.
  addCylinder(g, 0.34, 0.44, 0.12, 8, M.roofOld, 0, apexY + 0.055, 0);
  addCylinder(g, 0.25, 0.30, 0.10, 8, M.woodBlack, 0, apexY + 0.155, 0);
  const lowerBud = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), M.roofOld);
  lowerBud.scale.set(1.04, 1.12, 1.04);
  lowerBud.position.set(0, apexY + 0.335, 0);
  lowerBud.castShadow = true;
  g.add(lowerBud);
  addTorus(g, 0.105, 0.026, M.bronzeDark, 0, apexY + 0.485, 0, { rotation: [Math.PI / 2, 0, 0] });
  const upperBud = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), M.bronzeDark);
  upperBud.scale.set(1, 1.15, 1);
  upperBud.position.set(0, apexY + 0.595, 0);
  upperBud.castShadow = true;
  g.add(upperBud);
  addCylinder(g, 0.018, 0.062, 0.27, 8, M.bronze, 0, apexY + 0.80, 0);
  const crownTip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), M.bronze);
  crownTip.position.set(0, apexY + 0.955, 0);
  crownTip.castShadow = true;
  g.add(crownTip);

  // Under-eave structure: a square purlin ring and individually fanning rafters.
  for (let face = 0; face < 4; face++) {
    const ringPts = [];
    for (let k = 0; k <= 16; k++) {
      const p = facePoint(face, lerp(-1, 1, k / 16), 0.765);
      p.y -= 0.205;
      ringPts.push(p);
    }
    addRoofTube(ringPts, 0.062, M.woodDark, 28, 5);
    for (let i = 0; i < 15; i++) {
      const s = lerp(-0.9, 0.9, i / 14);
      const p0 = facePoint(face, s, 0.79);
      const p1 = facePoint(face, s, 0.992);
      p0.y -= 0.108;
      p1.y -= 0.108;
      const dir = p1.clone().sub(p0);
      const len = dir.length();
      const center = p0.clone().add(p1).multiplyScalar(0.5);
      const rafter = addBox(g, 0.075, 0.085, len, i % 3 === 0 ? M.woodLight : M.woodDark, center.x, center.y, center.z);
      rafter.rotation.order = 'YXZ';
      rafter.rotation.y = Math.atan2(dir.x, dir.z);
      rafter.rotation.x = -Math.asin(clamp(dir.y / len, -1, 1));
    }
  }

  // Moss cushions settle between the tiles, laid onto the sloping roof normal.
  const mossRng = mulberry32(6203);
  const mossSpots = [
    [0, -0.56, 0.7, 0.58, 0.14, 0.44, 1],
    [0, -0.17, 0.84, 0.36, 0.11, 0.3, 2],
    [0, 0.22, 0.62, 0.46, 0.14, 0.36, 2],
    [0, 0.6, 0.5, 0.24, 0.09, 0.22, 1],
    [1, -0.32, 0.68, 0.5, 0.14, 0.38, 3],
    [1, 0.28, 0.82, 0.32, 0.1, 0.27, 1],
    [2, -0.2, 0.72, 0.46, 0.14, 0.36, 2],
    [3, 0.25, 0.7, 0.52, 0.15, 0.4, 1],
    [3, -0.36, 0.84, 0.3, 0.1, 0.26, 3],
  ];
  for (const [face, s, v, sx, sy, sz, pal] of mossSpots) {
    const normal = faceNormal(face, s, v);
    const geo = createFoliageGeometry(Math.floor(mossRng() * 9000) + 13, pal, 1);
    const mesh = new THREE.Mesh(geo, M.foliage);
    mesh.position.copy(facePoint(face, s, v)).addScaledVector(normal, 0.065);
    mesh.quaternion.setFromUnitVectors(v3(0, 1, 0), normal);
    mesh.rotateY(mossRng() * TAU);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Open tea pavilion on the left of the deck.
// ---------------------------------------------------------------------------

function buildTeaRoof(M, halfW, halfL, ridgeRise) {
  const g = new THREE.Group();
  const eaveY = 0;
  const ridgeY = ridgeRise;

  function gp(side, z, v) {
    const corner = Math.pow(Math.abs(z) / halfL, 4);
    const lift = 0.3 * corner * Math.pow(v, 2.1) + 0.07 * corner * Math.pow(v, 1.5);
    const arch = 0.09 * Math.sin(v * Math.PI) * (1 - 0.25 * corner);
    return v3(side * halfW * v, lerp(ridgeY, eaveY, v) + lift + arch, z);
  }
  function gridSurface(pointFn, nu, nv) {
    const positions = [];
    const indices = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const p = pointFn(i / nu, j / nv);
        positions.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  function addTube(pts, radius, mat, tubular = 10, radial = 4, r0 = radius, r1 = radius) {
    const geo = createTaperedTube(new THREE.CatmullRomCurve3(pts), r0, r1, tubular, radial, 7);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  }

  for (const side of [-1, 1]) {
    const geo = gridSurface((u, v) => gp(side, lerp(-halfL, halfL, u), v), 14, 7);
    const mesh = new THREE.Mesh(geo, M.roofOld);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  // Ribs down the gabled slopes.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = lerp(-halfL + 0.08, halfL - 0.08, i / 10);
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const v = 0.035 + (k / 5) * 0.955;
        const p = gp(side, z, v);
        p.y += 0.042;
        pts.push(p);
      }
      addTube(pts, 0.03, i % 3 === 0 ? M.roofRibOld : M.roofRib, 6, 4);
    }
    for (const v of [0.32, 0.58, 0.82]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const z = lerp(-halfL + 0.08, halfL - 0.08, k / 8);
        const p = gp(side, z, v);
        p.y += 0.03;
        pts.push(p);
      }
      addTube(pts, 0.02, M.roofRibOld, 20, 4);
    }
  }

  // Gable bargeboards and corner lifts.
  for (const zSign of [-1, 1]) {
    for (const side of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 7; k++) {
        const v = k / 7;
        const p = gp(side, zSign * (halfL + 0.015), v);
        p.y -= 0.02;
        pts.push(p);
      }
      addTube(pts, 0.062, M.woodDark, 16, 5);
      const endP = pts[pts.length - 1];
      const curl = [
        v3(endP.x, endP.y, endP.z),
        v3(endP.x + side * 0.12, endP.y + 0.05, endP.z + zSign * 0.1),
        v3(endP.x + side * 0.19, endP.y + 0.18, endP.z + zSign * 0.17),
      ];
      addTube(curl, 0.045, M.roofRib, 8, 5, 0.055, 0.016);
    }
  }

  // Ridge along z.
  addCylinder(g, 0.082, 0.082, halfL * 2 + 0.28, 10, M.woodBlack, 0, ridgeY + 0.06, 0, { rotation: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 9; i++) {
    addBox(g, 0.24, 0.13, 0.11, i % 2 ? M.roofOld : M.roof, 0, ridgeY + 0.145, lerp(-halfL, halfL, i / 8));
  }
  for (const zSign of [-1, 1]) {
    const fpts = [
      v3(0, ridgeY + 0.08, zSign * (halfL + 0.08)),
      v3(0, ridgeY + 0.18, zSign * (halfL + 0.46)),
      v3(0, ridgeY + 0.38, zSign * (halfL + 0.62)),
      v3(0, ridgeY + 0.55, zSign * (halfL + 0.6)),
    ];
    addTube(fpts, 0.062, M.roofRib, 12, 6, 0.075, 0.02);
  }

  // Gable infill, cross beam and upright timber slats on the front.
  const tri = new THREE.Shape();
  tri.moveTo(-halfW + 0.08, 0.07);
  tri.lineTo(halfW - 0.08, 0.07);
  tri.lineTo(0, ridgeY - 0.08);
  tri.closePath();
  const infillGeo = new THREE.ShapeGeometry(tri);
  for (const zSign of [-1, 1]) {
    const infill = new THREE.Mesh(infillGeo, M.plasterWarm);
    infill.position.set(0, 0, zSign * (halfL - 0.05));
    if (zSign < 0) infill.rotation.y = Math.PI;
    infill.castShadow = true;
    g.add(infill);
    addBox(g, halfW * 2 - 0.08, 0.12, 0.12, M.woodDark, 0, 0.16, zSign * (halfL - 0.02));
    for (const x of [-0.57, -0.29, 0, 0.29, 0.57]) {
      const topY = 0.16 + (ridgeY - 0.24) * (1 - Math.abs(x) / (halfW - 0.08));
      const h = Math.max(0.1, topY - 0.16);
      addBox(g, x === 0 ? 0.075 : 0.045, h, 0.055, M.woodDark, x, 0.16 + h / 2, zSign * (halfL + 0.005), { cast: sBias(zSign) });
    }
  }
  function sBias(zSign) {
    return zSign > 0;
  }

  return g;
}

function createTeaPavilion(M, scene, lights) {
  const group = new THREE.Group();
  group.name = 'tea-pavilion';
  // Centred on the hall door axis and turned to face the main stair. The longer
  // pavilion keeps the open terrace on its right, while its front bay opens
  // directly onto the lowest stair projecting from the platform edge.
  group.position.set(TEA_GROUP_X, 0, TEA_GROUP_Z);
  group.rotation.y = Math.PI;
  scene.add(group);

  const floorY = 1.46;
  const eaveBase = 3.69;
  const postX = TEA_HALF_W;
  const postZ = TEA_HALF_D;
  addBox(group, (TEA_OUTER_W - 0.1) * 2, 0.06, (TEA_OUTER_D - 0.1) * 2, M.woodLight, 0, floorY - 0.03, 0);
  addBox(group, TEA_OUTER_W * 2, 0.18, TEA_OUTER_D * 2, M.woodDark, 0, floorY - 0.15, 0);

  // Slender timber stilts and footings continue through the shared deck into
  // the pool, so the pavilion reads as a built part of the waterside terrace.
  const stiltXs = [-1.22, 0, 1.22];
  for (const x of stiltXs) {
    for (const z of [-0.75, 0.75]) {
      const h = 1.55;
      addBox(group, 0.145, h, 0.145, M.woodDark, x, floorY - 0.1 - h / 2, z);
      addBox(group, 0.28, 0.18, 0.28, M.stoneDark, x, -0.29, z);
      addBox(group, 0.2, 0.075, 0.2, M.woodBlack, x, floorY - 0.12, z);
    }
  }
  for (const z of [-0.75, 0.75]) {
    for (const [xa, xb] of [[-1.22, 0], [0, 1.22]]) {
      beamBetween(v3(xa, -0.02, z), v3(xb, 1.22, z), 0.075, 0.07, M.woodDark, group, true);
      beamBetween(v3(xb, -0.02, z), v3(xa, 1.22, z), 0.07, 0.065, M.woodDark, group, false);
    }
  }
  for (const x of [-1.22, 1.22]) {
    beamBetween(v3(x, -0.02, -0.75), v3(x, 1.22, 0.75), 0.07, 0.065, M.woodDark, group, false);
  }

  // Corner posts and plinths.
  for (const x of [-postX, postX]) {
    for (const z of [-postZ, postZ]) {
      addBox(group, 0.13, 2.22, 0.13, M.woodDark, x, floorY + 1.11, z);
      addBox(group, 0.21, 0.11, 0.21, M.stoneLight, x, floorY + 0.055, z);
      addBox(group, 0.18, 0.065, 0.18, M.woodBlack, x, eaveBase - 0.035, z);
    }
  }
  // Top ring beams and corner braces.
  for (const z of [-postZ, postZ]) {
    addBox(group, postX * 2 + 0.26, 0.125, 0.14, M.woodDark, 0, eaveBase - 0.045, z);
  }
  for (const x of [-postX, postX]) {
    addBox(group, 0.14, 0.125, postZ * 2 + 0.21, M.woodDark, x, eaveBase - 0.045, 0);
  }
  for (const [x, z, sx, sz] of [
    [-postX, postZ, 1, -1],
    [postX, postZ, -1, -1],
    [-postX, -postZ, 1, 1],
    [postX, -postZ, -1, 1],
  ]) {
    beamBetween(v3(x, eaveBase - 0.42, z), v3(x + sx * 0.42, eaveBase - 0.08, z + sz * 0.42), 0.075, 0.075, M.woodDark, group, true);
  }
  // Low balustrades wrap the three quiet sides. The front side (local -Z,
  // world +Z after the half-turn) is split around the width of the low stair,
  // so the descending flight can be read right through the pavilion's front bay.
  const openingCenter = TEA_GROUP_X - LOW_STAIR_CX;
  const openingHalf = LOW_STAIR_W / 2 + 0.12;
  const openingMin = openingCenter - openingHalf;
  const openingMax = openingCenter + openingHalf;
  addRailing(group, M, v3(-postX + 0.01, floorY, -postZ), v3(openingMin - 0.04, floorY, -postZ), { height: 0.5, spacing: 0.24, postEvery: 0.9 });
  addRailing(group, M, v3(openingMax + 0.04, floorY, -postZ), v3(postX - 0.01, floorY, -postZ), { height: 0.5, spacing: 0.24, postEvery: 0.9 });
  addRailing(group, M, v3(-postX, floorY, -postZ + 0.01), v3(-postX, floorY, postZ - 0.01), { height: 0.5, spacing: 0.24, postEvery: 0.95 });
  addRailing(group, M, v3(postX, floorY, -postZ + 0.01), v3(postX, floorY, postZ - 0.01), { height: 0.5, spacing: 0.24, postEvery: 0.95 });

  // A low cushioned bench sits at the sheltered end of the back wall, leaving
  // the centre bay clear for the stair arrival.
  const benchX0 = -postX + 0.32;
  const benchX1 = openingMin - 0.05;
  const benchCx = (benchX0 + benchX1) / 2;
  const benchLen = benchX1 - benchX0;
  addBox(group, benchLen, 0.07, 0.33, M.woodLight, benchCx, floorY + 0.46, -0.64);
  addBox(group, 0.09, 0.43, 0.27, M.woodDark, benchX0 + 0.1, floorY + 0.215, -0.64);
  addBox(group, 0.09, 0.43, 0.27, M.woodDark, benchX1 - 0.1, floorY + 0.215, -0.64);
  addBox(group, benchLen - 0.1, 0.075, 0.27, M.woodRed, benchCx, floorY + 0.525, -0.65);

  // Low table, tucked toward the cushioned bench so the right half of the
  // open front bay stays a clear path from the lowest stair into the pavilion.
  const tableY = floorY + 0.57;
  const tableShiftX = -0.28;
  const tableCx = -0.02 + tableShiftX;
  addBox(group, 0.78, 0.065, 0.52, M.woodLight, tableCx, tableY, -0.03);
  addBox(group, 0.86, 0.035, 0.6, M.woodDark, tableCx, tableY - 0.048, -0.03);
  for (const x of [-0.34 + tableShiftX, 0.3 + tableShiftX]) {
    for (const z of [-0.2, 0.14]) {
      addBox(group, 0.065, 0.55, 0.065, M.woodDark, x, floorY + 0.275, z);
    }
  }
  // Lacquer tray, iron teapot and cups.
  addBox(group, 0.5, 0.022, 0.32, M.woodRed, -0.05 + tableShiftX, tableY + 0.044, -0.03);
  const potX = -0.11 + tableShiftX;
  const potZ = -0.03;
  const potY = tableY + 0.056;
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 10), M.iron);
  pot.scale.set(1.05, 0.82, 1);
  pot.position.set(potX, potY + 0.075, potZ);
  pot.castShadow = true;
  group.add(pot);
  addCylinder(group, 0.055, 0.063, 0.025, 14, M.bronze, potX, potY + 0.151, potZ);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), M.bronze);
  knob.position.set(potX, potY + 0.18, potZ);
  knob.castShadow = true;
  group.add(knob);
  const spoutCurve = new THREE.CatmullRomCurve3([
    v3(potX + 0.072, potY + 0.08, potZ + 0.01),
    v3(potX + 0.13, potY + 0.105, potZ + 0.02),
    v3(potX + 0.17, potY + 0.15, potZ + 0.025),
  ]);
  const spout = new THREE.Mesh(createTaperedTube(spoutCurve, 0.03, 0.016, 8, 7, 6), M.iron);
  spout.castShadow = true;
  group.add(spout);
  addTorus(group, 0.068, 0.012, M.iron, potX, potY + 0.09, potZ, { arc: Math.PI, rotation: [0, 0, 0], tubular: 16, radial: 6 });
  for (const [cx, cz] of [
    [0.15 + tableShiftX, 0.08],
    [0.23 + tableShiftX, 0.02],
    [0.07 + tableShiftX, 0.1],
  ]) {
    addCylinder(group, 0.036, 0.03, 0.058, 10, M.trimCream, cx, tableY + 0.078, cz, { open: true });
  }
  addCylinder(group, 0.085, 0.075, 0.12, 12, M.trimTeal, -0.52 + tableShiftX, tableY + 0.1, -0.05);

  // Vase with a branch by the left post.
  const vasePts = [
    new THREE.Vector2(0.065, 0),
    new THREE.Vector2(0.1, 0.08),
    new THREE.Vector2(0.11, 0.2),
    new THREE.Vector2(0.06, 0.29),
    new THREE.Vector2(0.068, 0.34),
  ];
  const vase = new THREE.Mesh(new THREE.LatheGeometry(vasePts, 16), M.trimTeal);
  const vaseX = -TEA_HALF_W + 0.24;
  vase.position.set(vaseX, floorY, -0.55);
  vase.castShadow = true;
  group.add(vase);
  const branchCurve = new THREE.CatmullRomCurve3([
    v3(vaseX, floorY + 0.33, -0.55),
    v3(vaseX + 0.05, floorY + 0.63, -0.55),
    v3(vaseX + 0.17, floorY + 0.87, -0.6),
    v3(vaseX + 0.1, floorY + 1.02, -0.58),
  ]);
  const branch = new THREE.Mesh(createTaperedTube(branchCurve, 0.02, 0.007, 10, 5, 5), M.woodDark);
  branch.castShadow = true;
  group.add(branch);
  for (const [x, y, z, s] of [
    [vaseX + 0.09, floorY + 0.77, -0.56, 0.9],
    [vaseX + 0.17, floorY + 0.89, -0.6, 1.0],
    [vaseX + 0.08, floorY + 1.0, -0.57, 0.75],
  ]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 0), M.foliage);
    leaf.position.set(x, y, z);
    leaf.scale.set(s, s * 0.55, s * 0.85);
    leaf.rotation.z = x * 3;
    leaf.castShadow = true;
    group.add(leaf);
  }

  // Exterior tea banner hanging from the front-left post.
  const clothMat = new THREE.MeshStandardMaterial({
    map: makeClothTexture(),
    roughness: 0.95,
    side: THREE.DoubleSide,
    emissiveMap: makeClothTexture(),
    emissive: new THREE.Color('#e7be86'),
    emissiveIntensity: 0.08,
  });
  const bannerPivot = new THREE.Group();
  const bannerX = -TEA_HALF_W + 0.17;
  bannerPivot.position.set(bannerX, eaveBase - 0.03, postZ + 0.07);
  group.add(bannerPivot);
  addBox(bannerPivot, 0.52, 0.045, 0.045, M.woodDark, 0, 0, 0);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.86, 4, 6), clothMat);
  banner.position.set(0, -0.45, 0.028);
  banner.castShadow = true;
  bannerPivot.add(banner);
  addBox(bannerPivot, 0.46, 0.035, 0.035, M.woodDark, 0, -0.89, 0.028);
  lights.banners.push({ node: bannerPivot, phase: 1.2, amp: 0.055, baseX: bannerX });

  // Gabled roof, with old moss clumps settled between the grey tiles.
  const roofHalfW = 1.8;
  const roofHalfL = 1.22;
  const roofRise = 0.72;
  const roof = buildTeaRoof(M, roofHalfW, roofHalfL, roofRise);
  roof.position.set(0, eaveBase, 0);
  group.add(roof);
  const mossRng = mulberry32(441);
  for (const [side, z, v, size, seed] of [
    [-1, 0.48, 0.28, 0.34, 31],
    [1, -0.32, 0.34, 0.29, 37],
    [1, 0.52, 0.62, 0.27, 41],
    [-1, -0.55, 0.56, 0.3, 43],
    [-1, 0.02, 0.78, 0.25, 47],
    [1, 0.1, 0.82, 0.25, 53],
    [-1, 0.86, 0.36, 0.26, 59],
    [1, -0.86, 0.42, 0.25, 61],
  ]) {
    const lift = 0.035 + Math.pow(Math.abs(z) / roofHalfL, 2.2) * 0.16;
    const rise = roofRise + 0.1;
    const eave = -0.02;
    const y = lerp(rise, eave, v) + lift;
    const moss = new THREE.Mesh(createFoliageGeometry(seed, 1, 1), M.foliage);
    moss.position.set(side * roofHalfW * v, y + 0.035, z);
    moss.scale.set(size, 0.2 + mossRng() * 0.06, size * 0.82);
    moss.rotation.y = seed * 0.31;
    moss.castShadow = true;
    roof.add(moss);
  }

  // Hanging lantern at the pavilion gable.
  const teaLantern = createSwingLantern(group, M, lights, {
    anchor: v3(0, eaveBase - 0.04, TEA_HALF_D + 0.22),
    scale: 0.7,
    intensity: 8.5,
    phase: 2.1,
    glowSize: 2.1,
    stringLength: 0.42,
  });

  return { group, lantern: teaLantern };
}

// ---------------------------------------------------------------------------
// Large spirit lantern with the vermilion leaf emblem.
// ---------------------------------------------------------------------------

function createBigLantern(M, scene, lights) {
  const group = new THREE.Group();
  group.name = 'spirit-lantern';
  group.position.set(3.22, 0.96, 0.7);
  group.scale.setScalar(0.92);
  scene.add(group);

  addRockFooting(group, M);

  // Stone podium.
  addCylinder(group, 0.44, 0.5, 0.14, 18, M.stoneWarm, 0, 0.07, 0);
  addCylinder(group, 0.35, 0.41, 0.14, 18, M.stone, 0, 0.21, 0);
  addCylinder(group, 0.2, 0.25, 0.43, 13, M.stoneWarm, 0, 0.495, 0);
  addTorus(group, 0.22, 0.03, M.bronzeDark, 0, 0.685, 0, { rotation: [Math.PI / 2, 0, 0] });
  addCylinder(group, 0.38, 0.25, 0.18, 20, M.stoneLight, 0, 0.79, 0);
  addTorus(group, 0.365, 0.025, M.bronzeDark, 0, 0.875, 0, { rotation: [Math.PI / 2, 0, 0] });

  // Paper body from a lathe so it bulges gently at the shoulder.
  const profile = [
    [0.23, 0.0],
    [0.29, 0.06],
    [0.355, 0.19],
    [0.4, 0.39],
    [0.41, 0.56],
    [0.39, 0.76],
    [0.335, 0.94],
    [0.25, 1.08],
    [0.22, 1.12],
  ];
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const bodyGeo = new THREE.LatheGeometry(pts, 40);
  const body = new THREE.Mesh(bodyGeo, M.lanternPaper);
  body.position.y = 0.93;
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);
  addTorus(group, 0.238, 0.03, M.bronze, 0, 0.94, 0, { rotation: [Math.PI / 2, 0, 0] });
  addTorus(group, 0.235, 0.028, M.bronze, 0, 2.05, 0, { rotation: [Math.PI / 2, 0, 0] });

  // Curved decal with the vermilion leaf mark on the front.
  const decalCols = 16;
  const decalRows = 6;
  const decalWidth = 0.6;
  const decalHeight = 0.62;
  const decalRadius = 0.418;
  const halfArc = decalWidth / decalRadius / 2;
  const dpos = [];
  const duv = [];
  const didx = [];
  for (let j = 0; j <= decalRows; j++) {
    for (let i = 0; i <= decalCols; i++) {
      const u = i / decalCols;
      const v = j / decalRows;
      const a = lerp(-halfArc, halfArc, u);
      dpos.push(Math.sin(a) * decalRadius, (v - 0.5) * decalHeight, Math.cos(a) * decalRadius);
      duv.push(u, v);
    }
  }
  for (let j = 0; j < decalRows; j++) {
    for (let i = 0; i < decalCols; i++) {
      const a = j * (decalCols + 1) + i;
      const b = a + 1;
      const c = a + decalCols + 1;
      const d = c + 1;
      didx.push(a, b, c, b, d, c);
    }
  }
  const decalGeo = new THREE.BufferGeometry();
  decalGeo.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3));
  decalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(duv, 2));
  decalGeo.setIndex(didx);
  decalGeo.computeVertexNormals();
  const decal = new THREE.Mesh(decalGeo, M.emblem);
  decal.position.y = 1.52;
  decal.renderOrder = 5;
  group.add(decal);

  // Gilded double-eave pagoda cap. The broad lower canopy flares far beyond
  // the paper body and the smaller upper tier echoes it, with twelve + eight
  // upturned bronze lip ribs that read clearly from the waterside deck.
  addCylinder(group, 0.36, 0.46, 0.13, 22, M.bronze, 0, 2.115, 0);
  addTorus(group, 0.37, 0.035, M.bronzeDark, 0, 2.05, 0, { rotation: [Math.PI / 2, 0, 0] });
  const canopyMat = M.bronze.clone();
  canopyMat.side = THREE.DoubleSide;
  canopyMat.roughness = 0.46;
  canopyMat.metalness = 0.62;
  const makeCanopyTier = (rimY, rimR, topY, topR) => {
    const tierProfile = [
      [topR, topY],
      [rimR * 0.34, lerp(topY, rimY, 0.35)],
      [rimR * 0.72, lerp(topY, rimY, 0.76)],
      [rimR * 0.96, rimY + 0.075],
      [rimR, rimY + 0.035],
      [rimR * 0.97, rimY - 0.025],
      [rimR * 0.62, rimY - 0.055],
      [topR * 1.25, rimY + 0.03],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const canopy = new THREE.Mesh(new THREE.LatheGeometry(tierProfile, 36), canopyMat);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);
    addTorus(group, rimR * 0.985, 0.026, M.bronzeDark, 0, rimY + 0.02, 0, { rotation: [Math.PI / 2, 0, 0] });
    return canopy;
  };
  addCylinder(group, 0.2, 0.29, 0.16, 18, M.bronzeDark, 0, 2.2, 0);
  makeCanopyTier(2.31, 0.86, 2.55, 0.21);
  makeCanopyTier(2.545, 0.53, 2.79, 0.105);
  // Upturned lip ribs fan around both canopy tiers.
  for (const [count, baseR, tipR, baseY, tipY, tube] of [
    [12, 0.76, 0.99, 2.325, 2.46, 0.029],
    [8, 0.46, 0.62, 2.555, 2.67, 0.022],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (count === 12 ? 0 : Math.PI / 8);
      const curve = new THREE.CatmullRomCurve3([
        v3(Math.cos(a) * baseR, baseY, Math.sin(a) * baseR),
        v3(Math.cos(a) * lerp(baseR, tipR, 0.45), baseY + 0.012, Math.sin(a) * lerp(baseR, tipR, 0.45)),
        v3(Math.cos(a) * lerp(baseR, tipR, 0.78), baseY + 0.055, Math.sin(a) * lerp(baseR, tipR, 0.78)),
        v3(Math.cos(a) * tipR, tipY, Math.sin(a) * tipR),
      ]);
      const rib = new THREE.Mesh(createTaperedTube(curve, tube, 0.008, 10, 5, 6), M.bronzeDark);
      rib.castShadow = true;
      group.add(rib);
    }
  }
  addCylinder(group, 0.085, 0.14, 0.1, 14, M.bronzeDark, 0, 2.81, 0);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 10), M.bronze);
  finial.position.y = 2.89;
  finial.castShadow = true;
  group.add(finial);
  addCylinder(group, 0.012, 0.08, 0.18, 12, M.bronze, 0, 3.02, 0);
  addCylinder(group, 0.0, 0.008, 0.11, 6, M.bronze, 0, 3.16, 0, { cast: false });

  // Red cords and tassels tucked behind the emblem.
  for (const side of [-1, 1]) {
    const x = side * 0.335;
    const z = 0.235;
    addCylinder(group, 0.013, 0.013, 0.33, 6, M.vermilionDark, x, 1.82, z, { cast: false });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.043, 10, 8), M.vermilion);
    knot.position.set(x, 1.64, z);
    knot.castShadow = true;
    group.add(knot);
    addCylinder(group, 0.03, 0.012, 0.16, 8, M.vermilion, x, 1.53, z, { cast: false });
  }

  // A gentle dark base ring where the lantern meets the rock.
  addTorus(group, 0.43, 0.035, M.bronzeDark, 0, 0.02, 0, { rotation: [Math.PI / 2, 0, 0] });

  // Warm light, halo sprite and a soft pool on the pedestal.
  const light = new THREE.PointLight('#ffb65e', 26, 8.5, 2);
  light.position.set(0, 1.48, 0.06);
  group.add(light);
  const haloMat = new THREE.SpriteMaterial({
    map: M.textures.glow,
    color: '#ffc16d',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 1.48, 0.16);
  halo.scale.set(3.5, 3.5, 1);
  group.add(halo);
  const poolMat = new THREE.MeshBasicMaterial({
    map: M.textures.glow,
    color: '#ffb861',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.012, 0.1);
  pool.renderOrder = 3;
  group.add(pool);

  lights.points.push({ light, base: 26, kind: 'bigLantern' });
  lights.glows.push({ material: haloMat, day: 0.3, dusk: 0.62, night: 0.92 });
  lights.glows.push({ material: poolMat, day: 0.16, dusk: 0.38, night: 0.5 });

  return { group, light, haloMat, poolMat, decal };
}

function addRockFooting(group, M) {
  // Small dark cradle so the round pedestal reads cleanly against the mossy boulder.
  addCylinder(group, 0.53, 0.58, 0.07, 18, M.stoneDark, 0, 0.015, 0);
}

// ---------------------------------------------------------------------------
// Small hanging lanterns, wind chime and banners.
// ---------------------------------------------------------------------------

function createSwingLantern(parent, M, lights, opts) {
  const { anchor, scale = 0.8, intensity = 7, phase = 0, glowSize = 1.9, stringLength = 0.56 } = opts;
  const pivot = new THREE.Group();
  pivot.position.copy(anchor);
  parent.add(pivot);

  const drop = stringLength * scale;
  addBox(pivot, 0.016, drop, 0.016, M.iron, 0, -drop / 2, 0, { cast: false });
  const bodyY = -drop - 0.21 * scale;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.135 * scale, 0.42 * scale, 18, 1, true), M.lanternSmall);
  body.position.y = bodyY;
  body.castShadow = false;
  pivot.add(body);
  addCylinder(pivot, 0.15 * scale, 0.15 * scale, 0.035 * scale, 16, M.woodDark, 0, bodyY + 0.215 * scale, 0);
  addCylinder(pivot, 0.15 * scale, 0.15 * scale, 0.035 * scale, 16, M.woodDark, 0, bodyY - 0.215 * scale, 0);
  addCylinder(pivot, 0.055 * scale, 0.045 * scale, 0.04 * scale, 12, M.bronzeDark, 0, bodyY - 0.25 * scale, 0);
  addBox(pivot, 0.016, 0.16 * scale, 0.016, M.vermilionDark, 0, bodyY - 0.35 * scale, 0, { cast: false });
  addCylinder(pivot, 0.03 * scale, 0.012 * scale, 0.11 * scale, 8, M.vermilion, 0, bodyY - 0.46 * scale, 0, { cast: false });

  const light = new THREE.PointLight('#ffb96d', intensity, 4.6, 2);
  light.position.set(0, bodyY, 0.06);
  pivot.add(light);

  const haloMat = new THREE.SpriteMaterial({
    map: M.textures.glow,
    color: '#ffc176',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, bodyY, 0.02);
  halo.scale.set(glowSize * scale, glowSize * scale, 1);
  pivot.add(halo);

  lights.points.push({ light, base: intensity, kind: 'swing' });
  lights.glows.push({ material: haloMat, day: 0.22, dusk: 0.5, night: 0.84 });
  lights.swingers.push({ node: pivot, phase, speed: 0.72 + (phase % 1) * 0.3, ampZ: 0.055, ampX: 0.032 });
  return { pivot, light, haloMat };
}

function createWindChime(M, scene, lights) {
  const pivot = new THREE.Group();
  pivot.name = 'wind-chime';
  pivot.position.set(2.18, 6.04, 1.58);
  scene.add(pivot);

  addBox(pivot, 0.018, 0.56, 0.018, M.iron, 0, -0.28, 0, { cast: false });
  addCylinder(pivot, 0.125, 0.15, 0.045, 16, M.woodDark, 0, -0.56, 0);
  addTorus(pivot, 0.13, 0.018, M.bronzeDark, 0, -0.585, 0, { rotation: [Math.PI / 2, 0, 0] });
  addBox(pivot, 0.018, 0.46, 0.018, M.iron, 0, -0.8, 0, { cast: false });
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), M.bronzeDark);
  clapper.position.y = -1.0;
  clapper.castShadow = true;
  pivot.add(clapper);

  const tubeHeights = [0.3, 0.4, 0.35, 0.44, 0.32];
  const radii = [0.085, 0.11, 0.122, 0.106, 0.092];
  tubeHeights.forEach((h, i) => {
    const ang = (i / tubeHeights.length) * TAU;
    const x = Math.cos(ang) * radii[i];
    const z = Math.sin(ang) * radii[i];
    addCylinder(pivot, 0.027, 0.027, h, 8, i % 2 ? M.bronze : M.bronzeDark, x, -0.62 - h / 2, z);
    addBox(pivot, 0.01, 0.08, 0.01, M.iron, x, -0.6, z, { cast: false });
  });

  const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.32, 1, 4), M.paper);
  strip.position.set(0, -1.32, 0);
  strip.material = M.paper;
  strip.castShadow = true;
  pivot.add(strip);
  addBox(pivot, 0.11, 0.032, 0.032, M.woodDark, 0, -1.16, 0, { cast: false });
  lights.swingers.push({ node: pivot, phase: 0.4, speed: 0.92, ampZ: 0.075, ampX: 0.042 });
  return pivot;
}

// ---------------------------------------------------------------------------
// Public assembly
// ---------------------------------------------------------------------------

export function createArchitecture(scene, M) {
  const root = new THREE.Group();
  root.name = 'spirit-architecture';
  scene.add(root);

  const lights = {
    points: [],
    glows: [],
    swingers: [],
    banners: [],
    plaqueMat: null,
  };

  const deck = createMainDeck(M);
  root.add(deck);

  const hall = createMainHall(M, scene, lights);
  scene.remove(hall);
  root.add(hall);

  const tea = createTeaPavilion(M, scene, lights);
  scene.remove(tea.group);
  root.add(tea.group);

  const bigLantern = createBigLantern(M, scene, lights);
  scene.remove(bigLantern.group);
  root.add(bigLantern.group);

  // Two small lanterns hanging beneath the main roof's front edge.
  createSwingLantern(root, M, lights, {
    anchor: v3(-3.58, 6.82, 2.06),
    scale: 0.86,
    intensity: 9.5,
    phase: 0.7,
    glowSize: 2.05,
    stringLength: 0.58,
  });
  createSwingLantern(root, M, lights, {
    anchor: v3(2.86, 6.82, 2.06),
    scale: 0.82,
    intensity: 9,
    phase: 2.8,
    glowSize: 1.95,
    stringLength: 0.54,
  });

  const chime = createWindChime(M, scene, lights);
  scene.remove(chime);
  root.add(chime);

  // A warm light spilling out over the deck from the illuminated main hall.
  const spill = new THREE.PointLight('#ffbf78', 12, 8.5, 2);
  spill.position.set(0.82, 3.65, 1.15);
  root.add(spill);
  lights.points.push({ light: spill, base: 12, kind: 'spill' });

  // Invisible-ish helper sprite behind the roof to keep warm rim light readable.
  lights.glowSpill = spill;

  function update(elapsed) {
    for (const s of lights.swingers) {
      s.node.rotation.z = Math.sin(elapsed * s.speed + s.phase) * s.ampZ;
      s.node.rotation.x = Math.cos(elapsed * s.speed * 0.73 + s.phase) * s.ampX;
    }
    for (const b of lights.banners) {
      b.node.rotation.z = Math.sin(elapsed * 0.9 + b.phase) * b.amp + 0.02;
      b.node.rotation.x = Math.sin(elapsed * 0.53 + b.phase) * 0.025;
    }
  }

  const anchors = {
    hall: v3(0.92, 4.15, -0.45),
    hallWindow: v3(-0.92, 4.05, -0.55),
    hallSteps: v3(DOOR_WORLD_X, 1.92, 1.45),
    stairFoot: v3(DOOR_WORLD_X, 1.72, 2.67),
    terrace: v3(3.15, 1.92, 3.55),
    sideVeranda: v3(2.5, 3.05, 0.15),
    plaque: v3(0.85, 5.39, 0.31),
    chime: v3(2.38, 4.6, 1.54),
    lantern: v3(3.22, 2.55, 1.1),
    tea: v3(TEA_GROUP_X, 3.1, 3.5),
    teaSign: v3(-0.25, 3.1, 2.9),
    lowQuay: v3(LOW_STAIR_CX, 1.12, 6.86),
  };

  return {
    group: root,
    update,
    lights,
    anchors,
    bigLantern,
  };
}

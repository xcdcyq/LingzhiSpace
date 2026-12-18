import * as THREE from 'three';
import {
  TAU,
  mulberry32,
  clamp,
  lerp,
  pick,
  createTaperedTube,
  createRockGeometry,
  createFoliageGeometry,
  FOLIAGE_PALETTES,
  setShadows,
} from './utils.js';

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying float vWave;
  void main() {
    vec3 p = position;
    float w = sin(p.x * 3.4 + uTime * 0.9) * 0.5
            + sin(p.y * 5.2 - uTime * 1.15 + p.x * 1.7) * 0.34
            + sin((p.x + p.y) * 8.5 + uTime * 1.6) * 0.16;
    p.z += w * 0.052;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    vWave = w;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec2 uCenter;
  uniform vec2 uRadius;
  varying vec3 vWorld;
  varying float vWave;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vec2 p = vWorld.xz;
    vec2 q = (p - uCenter) / uRadius;
    float d = length(q);
    float n = vnoise(p * 1.55 + vec2(uTime * 0.06, uTime * 0.035));
    float n2 = vnoise(p * 3.4 - vec2(uTime * 0.075, -uTime * 0.045));
    float ripple = sin(p.x * 3.1 + p.y * 1.8 + uTime * 0.62 + n * 4.6) * 0.5 + 0.5;
    float streak = smoothstep(0.61, 0.94, ripple * 0.55 + n * 0.45);
    float band = exp(-pow((d - 0.8) / 0.1, 2.0));
    float foamBand = band * smoothstep(0.34, 0.82, n2 + ripple * 0.22);
    float alpha = (1.0 - smoothstep(0.8, 1.02, d)) * 0.74;
    alpha += streak * 0.14 + foamBand * 0.2;
    vec3 col = mix(uDeep, uShallow, smoothstep(0.0, 1.0, d * 0.9 + ripple * 0.18));
    col = mix(col, uFoam, clamp(streak * 0.4 + foamBand * 0.64, 0.0, 0.86));
    float dist = distance(cameraPosition, vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.8));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.93));
  }
`;

const FALL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWater;
  uniform vec3 uFoam;
  varying vec2 vUv;
  void main() {
    float flow = sin(vUv.x * 44.0 + sin(vUv.y * 18.0 - uTime * 2.6) * 1.8 + uTime * 1.4) * 0.5 + 0.5;
    float strand = sin(vUv.x * 17.0 + vUv.y * 9.0 - uTime * 2.1) * 0.5 + 0.5;
    float sparkle = sin(vUv.x * 86.0 + vUv.y * 44.0 - uTime * 6.2) * 0.5 + 0.5;
    float white = smoothstep(0.43, 0.86, flow * 0.5 + strand * 0.32 + sparkle * 0.18);
    float ends = smoothstep(0.0, 0.035, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
    vec3 col = mix(uWater, uFoam, white * 0.8);
    gl_FragColor = vec4(col, mix(0.42, 0.94, white) * ends);
  }
`;

function makeWater() {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#2c7781') },
      uShallow: { value: new THREE.Color('#77c6ba') },
      uFoam: { value: new THREE.Color('#edfbf2') },
      uFogColor: { value: new THREE.Color('#d9ece5') },
      uFogDensity: { value: 0.004 },
      uCenter: { value: new THREE.Vector2(0.1, 0.6) },
      uRadius: { value: new THREE.Vector2(4.95, 2.75) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function makeFallMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uWater: { value: new THREE.Color('#78d4d2') },
      uFoam: { value: new THREE.Color('#f3fffb') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function addMesh(parent, geometry, material, cast = true, receive = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function addRock(parent, M, seed, position, scale, opts = {}) {
  const detail = opts.detail ?? (Math.max(scale[0], scale[1], scale[2]) > 1.45 ? 3 : 2);
  const geometry = createRockGeometry(1, detail, seed, {
    roughness: opts.roughness ?? 0.24,
    flatten: opts.flatten ?? 0.08,
    mossCoverage: opts.moss ?? 0.76,
    rockColor: opts.rockColor ?? '#6f8077',
    rockDark: opts.rockDark ?? '#40534f',
    rockLight: opts.rockLight ?? '#9aa391',
    mossColor: opts.mossColor ?? '#678a47',
    mossLight: opts.mossLight ?? '#9bb35e',
  });
  const mesh = addMesh(parent, geometry, opts.material ?? M.rock);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.rotation.y = opts.rotation ?? seed * 1.37;
  return mesh;
}

function addFoliageCluster(parent, M, windItems, canopyCenters, center, radius, rng, palette, detail = 2) {
  const group = new THREE.Group();
  group.position.copy(center);
  parent.add(group);

  const makeLobe = (seed, px, py, pz, sx, sy, sz, rot, mat) => {
    const geometry = createFoliageGeometry(seed, palette, detail);
    const mesh = addMesh(group, geometry, mat);
    mesh.position.set(px, py, pz);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(0, rot, (rng() - 0.5) * 0.2);
    return mesh;
  };

  const seed = Math.floor(rng() * 90000) + 11;
  makeLobe(seed, 0, 0, 0, radius * 1.16, radius * 0.8, radius * 1.0, rng() * TAU, M.foliage);

  const lobeCount = radius > 0.85 ? 3 : 2;
  for (let i = 0; i < lobeCount; i++) {
    const angle = (i / lobeCount) * TAU + rng() * 1.3;
    const dist = radius * (0.62 + rng() * 0.2);
    const s = radius * (0.58 + rng() * 0.19);
    makeLobe(
      seed + 31 * (i + 1),
      Math.cos(angle) * dist,
      (rng() - 0.35) * radius * 0.42,
      Math.sin(angle) * dist * 0.82,
      s * 1.05,
      s * 0.74,
      s * 0.9,
      rng() * TAU,
      i % 2 === 0 ? M.foliageDeep : M.foliage,
    );
  }

  // A lighter sun-catching tuft rides on the crown.
  const tuft = createFoliageGeometry(seed + 77, Math.min(FOLIAGE_PALETTES.length - 1, palette + 2), 1);
  const tuftMesh = addMesh(group, tuft, M.foliage);
  tuftMesh.position.set(radius * 0.16, radius * 0.52, radius * 0.08);
  tuftMesh.scale.set(radius * 0.58, radius * 0.42, radius * 0.52);
  tuftMesh.rotation.y = rng() * TAU;

  windItems.push({
    node: group,
    basePosition: center.clone(),
    phase: rng() * TAU,
    amplitude: 0.02 + radius * 0.012,
    amplitudeX: 0.004 + radius * 0.002,
  });
  if (canopyCenters) canopyCenters.push({ center: center.clone(), radius });
}

function addTree(parent, M, windItems, canopyCenters, opts) {
  const {
    anchor,
    height,
    radius,
    levels = 4,
    branches = 6,
    lean = new THREE.Vector3(0.4, 0.7, 0.5),
    seed = 1,
    palette = 1,
    clusterScale = 1,
    minCanopyY = -Infinity,
  } = opts;
  const rng = mulberry32(seed * 131 + 17);
  const trunkRoot = new THREE.Group();
  parent.add(trunkRoot);

  const a = anchor.clone();
  const curve = new THREE.CatmullRomCurve3([
    a.clone(),
    a.clone().add(new THREE.Vector3(lean.x * 0.1 + (rng() - 0.5) * 0.18, height * 0.28, lean.z * 0.08 + (rng() - 0.5) * 0.16)),
    a.clone().add(new THREE.Vector3(lean.x * 0.55 + (rng() - 0.5) * 0.22, height * 0.62, lean.z * 0.56 + (rng() - 0.5) * 0.18)),
    a.clone().add(new THREE.Vector3(lean.x, height, lean.z)),
  ]);

  for (let i = 0; i < levels; i++) {
    const t0 = i / levels;
    const t1 = (i + 1) / levels;
    const segCurve = new THREE.LineCurve3(curve.getPointAt(t0), curve.getPointAt(t1));
    const r0 = lerp(radius, radius * 0.36, t0);
    const r1 = lerp(radius, radius * 0.36, t1);
    const geometry = createTaperedTube(segCurve, r0, r1, 3, 9, 7, (t) => {
      return 1 + 0.075 * Math.sin(t * 10 + seed * 2.1) + 0.035 * Math.sin(t * 23 + seed);
    });
    addMesh(trunkRoot, geometry, M.woodDark);
  }

  // Roots flare out from the base and visibly grip the mossy crown.
  const rootCount = opts.roots ?? 5;
  for (let i = 0; i < rootCount; i++) {
    const ang = (i / rootCount) * TAU + rng() * 0.6;
    const len = radius * (2.0 + rng() * 1.1);
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const p0 = a.clone().add(new THREE.Vector3(dir.x * radius * 0.25, radius * 0.7, dir.z * radius * 0.25));
    const p1 = a.clone().add(new THREE.Vector3(dir.x * len * 0.42, radius * 0.25, dir.z * len * 0.42));
    const p2 = a.clone().add(new THREE.Vector3(dir.x * len * 0.8, -radius * 0.45 + (rng() - 0.5) * 0.15, dir.z * len * 0.8));
    const p3 = a.clone().add(new THREE.Vector3(dir.x * len, -radius * 1.15, dir.z * len));
    const rootCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    const geometry = createTaperedTube(rootCurve, radius * 0.3, radius * 0.06, 12, 6, 5, (t) => 1 + 0.12 * Math.sin(t * 9 + i));
    addMesh(trunkRoot, geometry, M.woodDark);
  }

  for (let b = 0; b < branches; b++) {
    const t = clamp(0.63 + (b / Math.max(1, branches - 1)) * 0.3 + (rng() - 0.5) * 0.05, 0, 0.98);
    const start = curve.getPointAt(t);
    const az = (b / branches) * TAU + rng() * 0.75 + seed * 0.41;
    const reach = height * (0.26 + rng() * 0.18);
    const lift = height * (0.1 + rng() * 0.14);
    const end = start.clone().add(new THREE.Vector3(Math.cos(az) * reach, lift, Math.sin(az) * reach * 0.85));
    if (end.y < minCanopyY) end.y = minCanopyY + rng() * 0.55;
    const mid = start.clone().lerp(end, 0.52);
    mid.add(new THREE.Vector3((rng() - 0.5) * 0.38, 0.25 + rng() * 0.3, (rng() - 0.5) * 0.32));
    const branchCurve = new THREE.CatmullRomCurve3([start, mid, end]);
    const bgeo = createTaperedTube(branchCurve, radius * lerp(0.36, 0.21, t), radius * 0.055 + 0.025, 12, 6, 5, (u) => 1 + 0.08 * Math.sin(u * 11 + seed));
    addMesh(trunkRoot, bgeo, M.woodDark);

    const cr = height * (0.185 + rng() * 0.045) * clusterScale;
    addFoliageCluster(parent, M, windItems, canopyCenters, end, cr * 1.08, rng, palette, cr > 0.75 ? 2 : 1);

    if (b % 2 === 0) {
      const twigStart = mid.clone().lerp(end, 0.35);
      const twigEnd = mid.clone().lerp(end, 0.72).add(new THREE.Vector3(Math.cos(az + 1.1) * reach * 0.34, height * 0.09, Math.sin(az + 1.1) * reach * 0.28));
      const twigCurve = new THREE.CatmullRomCurve3([twigStart, twigStart.clone().lerp(twigEnd, 0.5).add(new THREE.Vector3(0, 0.15, 0)), twigEnd]);
      const tgeo = createTaperedTube(twigCurve, radius * 0.13, 0.028, 8, 5, 4, (u) => 1 + 0.08 * Math.sin(u * 9 + b));
      addMesh(trunkRoot, tgeo, M.woodDark);
      addFoliageCluster(parent, M, windItems, canopyCenters, twigEnd, cr * (0.74 + rng() * 0.12), rng, palette + (b % 2), 2);
    }
  }

  const top = curve.getPointAt(1);
  addFoliageCluster(parent, M, windItems, canopyCenters, top.clone().add(new THREE.Vector3(0, height * 0.04, 0)), height * 0.23 * clusterScale, rng, palette + 1, 2);
  addFoliageCluster(parent, M, windItems, canopyCenters, top.clone().add(new THREE.Vector3(lean.x * 0.22 + 0.55, -height * 0.025, lean.z * 0.12 + 0.28)), height * 0.18 * clusterScale, rng, palette, 2);

  return { curve, top };
}

function buildFoliage(parent, M, windItems) {
  const canopyCenters = [];
  // Extra crowns planted explicitly so the canopy spreads over the hall roof and out to both sides.
  const extraClusters = [
    { pos: [-2.38, 11.78, -3.8], r: 0.94, pal: 2 },
    { pos: [-1.3, 11.16, -3.1], r: 0.84, pal: 1 },
    { pos: [1.15, 11.96, -3.3], r: 0.99, pal: 1 },
    { pos: [-0.95, 10.98, -3.5], r: 1.2, pal: 2 },
    { pos: [0.35, 11.58, -3.4], r: 1.35, pal: 2 },
    { pos: [1.75, 10.88, -2.42], r: 1.23, pal: 1 },
    { pos: [3.15, 9.92, -1.6], r: 1.06, pal: 3 },
    { pos: [1.65, 9.72, -0.92], r: 0.93, pal: 2 },
    { pos: [2.84, 8.95, 0.08], r: 0.76, pal: 1 },
    { pos: [-0.18, 12.32, -3.72], r: 0.94, pal: 3 },
    { pos: [1.02, 10.62, 0.12], r: 0.8, pal: 1 },
    { pos: [2.95, 10.62, -2.14], r: 0.94, pal: 2 },
  ];
  const extraRng = mulberry32(8483);
  for (const c of extraClusters) {
    addFoliageCluster(parent, M, windItems, canopyCenters, new THREE.Vector3(...c.pos), c.r, extraRng, c.pal, 2);
  }

  addTree(parent, M, windItems, canopyCenters, {
    anchor: new THREE.Vector3(0.55, 7.95, -4.95),
    height: 4.1,
    radius: 0.62,
    levels: 5,
    branches: 6,
    lean: new THREE.Vector3(-0.8, 0.5, 0.6),
    seed: 11,
    palette: 1,
    clusterScale: 1.05,
    minCanopyY: 9.05,
    roots: 6,
  });
  addTree(parent, M, windItems, canopyCenters, {
    anchor: new THREE.Vector3(-4.48, 4.3, -3.35),
    height: 2.45,
    radius: 0.24,
    levels: 3,
    branches: 4,
    lean: new THREE.Vector3(-0.35, 0.55, 0.35),
    seed: 25,
    palette: 2,
    clusterScale: 0.84,
    minCanopyY: 6.15,
    roots: 4,
  });
  addTree(parent, M, windItems, canopyCenters, {
    anchor: new THREE.Vector3(3.6, 2.25, -1.95),
    height: 2.9,
    radius: 0.24,
    levels: 3,
    branches: 3,
    lean: new THREE.Vector3(0.42, 0.75, 0.48),
    seed: 40,
    palette: 3,
    clusterScale: 0.83,
    minCanopyY: 4.65,
    roots: 4,
  });
  addTree(parent, M, windItems, canopyCenters, {
    anchor: new THREE.Vector3(-4.25, 0.82, 1.25),
    height: 1.6,
    radius: 0.13,
    levels: 2,
    branches: 3,
    lean: new THREE.Vector3(0.28, 0.5, 0.15),
    seed: 52,
    palette: 1,
    clusterScale: 0.9,
    roots: 4,
  });

  // Low understory puffs that tuck behind the deck and mossy boulders.
  const understory = [
    [-4.92, 2.85, -2.15, 0.66, 2],
    [-4.32, 3.4, -2.2, 0.62, 1],
    [-4.58, 4.05, -2.45, 0.6, 2],
    [-4.65, 1.55, 0.55, 0.58, 1],
    [-4.8, 2.35, -0.25, 0.6, 2],
    [3.65, 3.2, -0.45, 0.78, 1],
    [4.48, 2.35, -0.25, 0.62, 2],
    [4.22, 1.3, 2.55, 0.47, 1],
    [4.5, 1.0, 1.45, 0.46, 3],
    [-5.05, 1.45, 0.35, 0.5, 2],
    [-5.15, 2.15, -0.15, 0.56, 1],
    [2.95, 4.25, -2.45, 0.66, 1],
    [-4.5, 5.6, -3.1, 0.64, 2],
  ];
  for (const [x, y, z, r, pal] of understory) {
    addFoliageCluster(parent, M, windItems, canopyCenters, new THREE.Vector3(x, y, z), r, extraRng, pal, 2);
  }

  return canopyCenters;
}

function makeLeafGeometry(length = 1, width = 0.22) {
  const geometry = new THREE.BufferGeometry();
  const w = width;
  const h = length;
  const vertices = new Float32Array([
    0, 0, 0,
    -w, h * 0.34, w * 0.22,
    0, h * 0.46, w * 0.5,
    w, h * 0.34, w * 0.22,
    0, h, 0,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3];
  const uvs = new Float32Array([
    0.5, 0, 0, 0.35, 0.5, 0.48, 1, 0.35, 0.5, 1,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addDriftingLeaves(parent, M, canopyCenters) {
  const count = 168;
  const rng = mulberry32(419);
  const geometry = makeLeafGeometry(1, 0.22);
  const leafMaterial = M.leaf.clone();
  leafMaterial.emissive = new THREE.Color('#152a16');
  leafMaterial.emissiveIntensity = 0.12;
  const mesh = new THREE.InstancedMesh(geometry, leafMaterial, count);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  parent.add(mesh);
  const palette = ['#7ca655', '#9ab867', '#b9c675', '#4e844b', '#c7c37a', '#6e9c57'].map((h) => new THREE.Color(h));
  const dummy = new THREE.Object3D();
  const items = [];
  for (let i = 0; i < count; i++) {
    const c = canopyCenters[Math.floor(rng() * canopyCenters.length)];
    const theta = rng() * TAU;
    const phi = Math.acos(2 * rng() - 1);
    const rr = c.radius * (0.72 + rng() * 0.62);
    const offset = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta) * rr * 1.15,
      Math.cos(phi) * rr * 0.8,
      Math.sin(phi) * Math.sin(theta) * rr * 0.95,
    );
    const base = c.center.clone().add(offset);
    base.y = Math.max(base.y, 1.6);
    const scale = 0.55 + rng() * 0.75;
    items.push({
      base,
      rx: rng() * 0.9,
      ry: rng() * TAU,
      rz: rng() * 0.9,
      scale,
      phase: rng() * TAU,
      speed: 0.22 + rng() * 0.33,
      orbit: 0.12 + rng() * 0.25,
      tilt: rng() * TAU,
    });
    mesh.setColorAt(i, palette[Math.floor(rng() * palette.length)]);
  }
  mesh.instanceColor.needsUpdate = true;
  return { mesh, items, dummy, material: leafMaterial };
}

function makeGrassGeometry(seed = 1, bladeCount = 14) {
  const rng = mulberry32(seed * 97 + 3);
  const positions = [];
  const colors = [];
  const cLow = new THREE.Color('#315d3c');
  const cHigh = new THREE.Color('#a5bd6c');
  const color = new THREE.Color();
  for (let b = 0; b < bladeCount; b++) {
    const angle = rng() * TAU;
    const radius = rng() * 0.26;
    const bx = Math.cos(angle) * radius;
    const bz = Math.sin(angle) * radius;
    const height = 0.32 + rng() * 0.38;
    const width = 0.028 + rng() * 0.026;
    const bend = (rng() - 0.5) * 0.32;
    const bendZ = (rng() - 0.5) * 0.25;
    const rot = rng() * TAU;
    const dx = Math.cos(angle + rot) * width;
    const dz = Math.sin(angle + rot) * width;
    const midX = bx + bend * 0.4;
    const midZ = bz + bendZ * 0.4;
    const tipX = bx + bend;
    const tipZ = bz + bendZ;
    const baseL = [bx - dx, 0, bz - dz];
    const baseR = [bx + dx, 0, bz + dz];
    const midL = [midX - dx * 0.6, height * 0.55, midZ - dz * 0.6];
    const midR = [midX + dx * 0.6, height * 0.55, midZ + dz * 0.6];
    const tip = [tipX, height, tipZ];
    positions.push(...baseL, ...baseR, ...midR, ...baseL, ...midR, ...midL, ...midL, ...midR, ...tip);
    color.copy(cLow);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.55);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.58);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.58);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.62);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.62);
    colors.push(color.r, color.g, color.b);
    color.copy(cLow).lerp(cHigh, 0.74);
    colors.push(color.r, color.g, color.b);
    color.copy(cHigh);
    colors.push(color.r, color.g, color.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addGrassTufts(parent, M) {
  const spots = [
    [-3.42, 0.65, 1.78, 1.15],
    [-2.95, 0.55, 1.88, 0.95],
    [-2.52, 0.53, 1.98, 0.82],
    [-4.26, 0.85, 1.92, 1.2],
    [-4.48, 0.83, 1.55, 0.95],
    [-4.58, 0.66, 2.3, 0.84],
    [-0.65, 0.64, 6.22, 1.0],
    [-0.96, 0.54, 6.42, 0.72],
    [3.92, 0.78, 5.5, 1.15],
    [4.15, 0.68, 5.65, 0.88],
    [-1.55, 0.48, 5.55, 0.75],
    [-3.24, 0.4, 5.08, 0.8],
    [3.8, 1.18, 0.82, 1.0],
    [3.56, 1.15, 0.28, 0.85],
    [4.24, 0.84, 1.58, 1.0],
    [4.54, 0.79, 1.28, 0.88],
    [-4.12, 3.31, -2.38, 0.82],
  ];
  const grassMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  spots.forEach(([x, y, z, scale], i) => {
    const geo = makeGrassGeometry(i + 5, 14 + (i % 3) * 2);
    const mesh = addMesh(parent, geo, grassMaterial, true, true);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.y = i * 1.81;
  });

  // Cattails and slender reeds at the right-hand shallows.
  const reedMat = new THREE.MeshStandardMaterial({ color: '#6d9658', roughness: 0.85 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#8c5f3c', roughness: 0.95 });
  const reedRng = mulberry32(55);
  for (let i = 0; i < 7; i++) {
    const baseX = 4.03 + (reedRng() - 0.5) * 0.26;
    const baseZ = 2.55 + (reedRng() - 0.5) * 0.28;
    const h = 0.65 + reedRng() * 0.52;
    const lean = (reedRng() - 0.5) * 0.22;
    const stemGeo = new THREE.CylinderGeometry(0.012, 0.018, h, 5);
    const stem = addMesh(parent, stemGeo, reedMat, false, false);
    stem.position.set(baseX, 0.06 + h / 2, baseZ);
    stem.rotation.z = lean;
    if (i % 2 === 0) {
      const headGeo = new THREE.CapsuleGeometry(0.035, 0.17, 3, 6);
      const head = addMesh(parent, headGeo, headMat, false, false);
      head.position.set(baseX - Math.sin(lean) * (h / 2 + 0.06), 0.06 + h + 0.02, baseZ);
      head.rotation.z = lean;
    }
  }
}

function addWaterfallMist(parent, M, drifters, material, spriteList) {
  const data = [
    [-3.72, 0.68, -0.98, 3.2, 1.25, 0.24, 0.0, 0.18],
    [-3.35, 0.4, -0.75, 2.1, 0.84, 0.18, 1.9, 0.12],
    [-4.28, 0.92, -1.22, 1.9, 0.8, 0.17, 4.3, 0.1],
    [-4.12, 4.42, -1.62, 1.55, 0.54, 0.13, 2.7, 0.07],
    [-3.72, 7.82, -2.3, 1.28, 0.46, 0.12, 0.8, 0.05],
  ];
  data.forEach(([x, y, z, sx, sy, _o, phase, amp]) => {
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    parent.add(sprite);
    spriteList.push({ sprite, baseX: x, baseY: y, phase, ampX: amp, ampY: amp * 0.25, opacity: _o });
    drifters.push(sprite);
  });
}

// A weathered stone spring tower crowns the high pool. It rises just above the
// canopy shoulder and gives the waterfall a clear, recognisable source.
function addSpringTower(parent, M) {
  const g = new THREE.Group();
  g.name = 'spring-tower';
  g.position.set(-4.18, 7.99, -3.68);
  parent.add(g);
  const addPart = (geometry, material, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // Mossy octagonal plinth and a square chamber with a softly glowing doorway.
  addPart(new THREE.CylinderGeometry(0.36, 0.48, 0.22, 8), M.stoneDark, 0, 0.08, 0, Math.PI / 8);
  addPart(new THREE.CylinderGeometry(0.3, 0.38, 0.14, 8), M.stoneWarm, 0, 0.25, 0, Math.PI / 8);
  addPart(new THREE.BoxGeometry(0.42, 0.37, 0.4), M.stoneWarm, 0, 0.5, 0);
  addPart(new THREE.BoxGeometry(0.43, 0.06, 0.43), M.stoneDark, 0, 0.7, 0);
  addPart(new THREE.BoxGeometry(0.2, 0.26, 0.035), M.stoneDark, 0, 0.5, 0.2);
  addPart(new THREE.BoxGeometry(0.1, 0.17, 0.025), M.stoneLampGlow, 0, 0.5, 0.225);
  for (const [x, z] of [[-0.24, 0], [0.24, 0], [0, -0.23]]) {
    addPart(new THREE.BoxGeometry(0.07, 0.43, 0.07), M.stoneWarm, x, 0.52, z, Math.PI / 4);
  }

  // Two stacked pagoda roofs, a finial and a small blue ornament set in the gable.
  addPart(new THREE.CylinderGeometry(0.2, 0.6, 0.19, 8), M.roofOld, 0, 0.82, 0, Math.PI / 8);
  addPart(new THREE.CylinderGeometry(0.12, 0.3, 0.08, 8), M.roof, 0, 0.95, 0, Math.PI / 8);
  addPart(new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), M.stoneLight, 0, 1.08, 0, Math.PI / 8);
  addPart(new THREE.BoxGeometry(0.09, 0.13, 0.025), M.stoneLampGlow, 0, 1.1, 0.19);
  addPart(new THREE.CylinderGeometry(0.065, 0.34, 0.19, 8), M.roofOld, 0, 1.28, 0, Math.PI / 8);
  addPart(new THREE.CylinderGeometry(0.016, 0.065, 0.22, 6), M.stoneDark, 0, 1.46, 0);
  addPart(new THREE.CylinderGeometry(0.02, 0.06, 0.055, 8), M.roof, 0, 1.58, 0);
  addPart(new THREE.SphereGeometry(0.05, 8, 6), M.stoneLight, 0, 1.67, 0);

  // Little moss cushions settling around the plinth.
  for (const [seed, x, y, z, s] of [[91, -0.31, 0.25, 0.14, 0.28], [92, 0.31, 0.23, -0.12, 0.24], [93, 0.12, 0.95, -0.16, 0.2]]) {
    const moss = new THREE.Mesh(createFoliageGeometry(seed, 1, 1), M.foliage);
    moss.position.set(x, y, z);
    moss.scale.set(s, s * 0.42, s * 0.85);
    moss.rotation.y = seed * 0.6;
    g.add(moss);
  }
}

function buildPond(parent, M) {
  const waterMaterial = makeWater();
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 72), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  // The pool reaches a little further toward the viewer to cradle the front quay.
  water.position.set(-0.15, 0.075, 2.5);
  water.scale.set(5.15, 4.92, 1);
  water.renderOrder = 2;
  parent.add(water);

  // A soft, slightly smaller under-layer gives the water depth against the pale sky.
  const deepMat = new THREE.MeshBasicMaterial({
    color: '#4f9f9e',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const deep = new THREE.Mesh(new THREE.CircleGeometry(1, 48), deepMat);
  deep.rotation.x = -Math.PI / 2;
  deep.position.set(-0.1, 0.02, 2.48);
  deep.scale.set(4.65, 4.36, 1);
  deep.renderOrder = 1;
  parent.add(deep);

  const padShape = new THREE.Shape();
  padShape.moveTo(0, 0);
  padShape.absarc(0, 0, 0.34, 0.34, TAU - 0.34, false);
  padShape.lineTo(0, 0);
  const padGeometry = new THREE.ShapeGeometry(padShape, 20);
  const pads = [
    [-0.72, 6.98, 1.0, 0.36, 1],
    [2.85, 5.58, 1.0, 0.33, 0],
    [3.95, 2.9, 1.0, 0.26, 0],
    [-4.25, 0.45, 1.0, 0.29, 1],
    [-4.5, 2.55, 1.0, 0.24, 0],
    [3.98, 1.75, 1.0, 0.26, 1],
    [-3.92, 3.44, 1.0, 0.22, 0],
    [4.3, 0.75, 1.0, 0.24, 1],
    [-2.72, 5.65, 1.0, 0.25, 1],
    [1.92, 6.98, 1.0, 0.25, 1],
  ];
  for (const [x, z, s, r, light] of pads) {
    const pad = new THREE.Mesh(padGeometry, light ? M.lilyLight : M.lily);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = r * 8.1;
    pad.position.set(x, 0.115 + r * 0.006, z);
    pad.scale.setScalar(r / 0.34);
    pad.receiveShadow = true;
    parent.add(pad);
  }

  const makeLotus = (x, y, z, size, white) => {
    const flower = new THREE.Group();
    flower.position.set(x, y, z);
    flower.scale.setScalar(size);
    parent.add(flower);
    const petalGeo = new THREE.ConeGeometry(0.11, 0.42, 5, 1, true);
    const material = white ? M.petalWhite : M.petal;

    for (let ring = 0; ring < 3; ring++) {
      const count = 8 - ring * 2;
      const tilt = 1.02 - ring * 0.25;
      const len = 1 - ring * 0.1;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU + ring * 0.35;
        const holder = new THREE.Group();
        holder.rotation.y = angle;
        const petal = new THREE.Mesh(petalGeo, material);
        petal.scale.set(1, len, 1);
        petal.position.set(0, Math.cos(tilt) * 0.17, Math.sin(tilt) * 0.17);
        petal.rotation.x = tilt;
        petal.castShadow = true;
        holder.add(petal);
        flower.add(holder);
      }
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), M.flowerCenter);
    center.position.y = 0.14;
    flower.add(center);
  };

  makeLotus(-0.72, 0.145, 6.98, 0.7, false);
  makeLotus(2.95, 0.145, 5.6, 0.58, true);
  makeLotus(-4.32, 0.145, 0.55, 0.5, false);
  makeLotus(4.0, 0.145, 2.55, 0.48, true);

  // A handful of river stones break the water's edge and make stepping points.
  const pebbleMaterial = M.stoneLight;
  const pebbles = [
    [-2.15, 0.13, 5.9, 0.3, 0.15, 0.23, 71],
    [-2.92, 0.13, 3.42, 0.34, 0.19, 0.28, 73],
    [3.38, 0.14, 5.1, 0.34, 0.19, 0.27, 75],
    [4.34, 0.14, 2.1, 0.28, 0.16, 0.23, 77],
    [-4.76, 0.13, 1.12, 0.29, 0.18, 0.24, 79],
    [-4.26, 0.12, 3.38, 0.26, 0.16, 0.22, 81],
    [-1.28, 0.13, 7.02, 0.26, 0.15, 0.21, 83],
    [-3.4, 0.11, 3.62, 0.31, 0.17, 0.26, 85],
  ];
  for (const [x, y, z, sx, sy, sz, seed] of pebbles) {
    addRock(parent, M, seed, [x, y, z], [sx, sy, sz], {
      detail: 1,
      moss: 0.5,
      rockColor: '#88958b',
      rockDark: '#53635e',
      rockLight: '#b5bba9',
      material: pebbleMaterial,
    });
  }

  return { waterMaterial, water, deepMat };
}

function buildBamboo(parent, M) {
  const rng = mulberry32(771);
  const leafGeo = makeLeafGeometry(0.62, 0.095);
  const stems = [
    [-5.12, 0.6, -0.65, 4.1],
    [-4.83, 0.78, -0.82, 3.6],
    [-5.36, 0.64, -0.38, 3.3],
    [-4.66, 0.82, -0.52, 2.9],
  ];
  stems.forEach(([x, y, z, h], s) => {
    let cursor = new THREE.Vector3(x, y, z);
    const segs = 6;
    const lean = new THREE.Vector3((rng() - 0.5) * 0.1, 1, (rng() - 0.5) * 0.08);
    for (let i = 0; i < segs; i++) {
      const len = h / segs;
      const end = cursor.clone().addScaledVector(lean, len);
      const curve = new THREE.LineCurve3(cursor.clone(), end);
      const radius = lerp(0.056, 0.025, (i + s * 0.1) / segs);
      const geo = createTaperedTube(curve, radius, radius * 0.93, 2, 7, 6);
      addMesh(parent, geo, M.bamboo, true, true);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.16, radius * 1.16, 0.028, 8), M.bambooNode);
      ring.position.copy(end);
      ring.castShadow = true;
      parent.add(ring);
      cursor = end;
    }
    for (let k = 0; k < 9; k++) {
      const leaf = new THREE.Mesh(leafGeo, M.leaf);
      const c = new THREE.Color().setHSL(0.26 + rng() * 0.05, 0.36 + rng() * 0.14, 0.3 + rng() * 0.16);
      leaf.material = M.leaf.clone();
      leaf.material.color.copy(c);
      leaf.position.copy(cursor).add(new THREE.Vector3((rng() - 0.5) * 0.7, -0.2 - rng() * h * 0.38, (rng() - 0.5) * 0.5));
      leaf.rotation.set(0.6 + rng() * 0.7, rng() * TAU, 0.7 + rng() * 0.7);
      leaf.scale.setScalar(0.7 + rng() * 0.55);
      leaf.castShadow = true;
      parent.add(leaf);
    }
  });
}

/**
 * Builds the floating land, water system, trees, lotus pond and waterfall.
 * Returns mutable animation handles for the main loop and HUD.
 */
export function createScenery(scene, M) {
  const group = new THREE.Group();
  group.name = 'spirit-island-nature';
  scene.add(group);

  const windItems = [];
  const mistSprites = [];
  const drifters = [];

  // ---------------------------------------------------------------------------
  // Floating rock mass, with the lily pool running forward beneath the
  // pavilion, terrace and garden steps. The boulder behind the hall is built
  // as full-height volumes; the stepping stones keep their flattened profile.
  // ---------------------------------------------------------------------------
  const darkRock = {
    moss: 0.22,
    detail: 2,
    rockColor: '#495d59',
    rockDark: '#273b3c',
    rockLight: '#72847b',
  };
  addRock(group, M, 1, [0.0, -0.72, -0.1], [4.55, 0.56, 2.85], { ...darkRock, moss: 0.22 });
  addRock(group, M, 2, [0.1, -0.56, 1.32], [3.9, 0.5, 2.0], { ...darkRock, moss: 0.3, rockColor: '#526762', rockLight: '#7e8e82' });
  addRock(group, M, 3, [0.0, -1.02, 4.08], [3.45, 0.45, 2.88], { ...darkRock, moss: 0.35, rockColor: '#526762', rockLight: '#7e8e82' });
  addRock(group, M, 4, [1.95, -0.6, 5.93], [1.05, 0.42, 1.05], { ...darkRock, moss: 0.25, rockColor: '#526762', rockLight: '#7e8e82' });

  // Hall foundation: a broad stone plinth hidden under the floor, with knees at
  // either side so the pavilion sits on a cliff instead of floating on pilings.
  addRock(group, M, 8, [-0.35, 1.05, -2.18], [2.9, 1.03, 1.55], {
    moss: 0.14,
    rockColor: '#70787c',
    rockDark: '#3e474c',
    rockLight: '#aab0b1',
  });
  addRock(group, M, 9, [1.75, 0.82, -0.55], [0.82, 0.7, 0.85], { moss: 0.74 });
  addRock(group, M, 10, [-2.65, 0.62, -0.15], [1.02, 0.72, 0.92], { moss: 0.78 });
  addRock(group, M, 11, [-1.82, 1.3, -0.55], [1.02, 0.93, 1.02], { moss: 0.76 });
  addRock(group, M, 12, [1.86, 1.38, -0.38], [0.87, 0.8, 0.82], { moss: 0.78 });

  // The tea pavilion has its own mossy rock foot in the water.
  addRock(group, M, 14, [-3.35, 0.14, 1.55], [0.64, 0.48, 0.64], { moss: 0.82 });
  addRock(group, M, 15, [-2.45, 0.08, 1.72], [0.58, 0.42, 0.65], { moss: 0.78 });
  addRock(group, M, 16, [-1.58, 0.2, 1.45], [0.44, 0.34, 0.52], { moss: 0.76 });

  // A compact cool-grey boulder backs the hall. It is intentionally lower and
  // narrower than before (top shelf y≈8.3): the great canopy can tower above it
  // while the left shelf still cradles the spring pool and its small tower.
  const rearBoulder = {
    rockColor: '#7b8388',
    rockDark: '#414b52',
    rockLight: '#b1b7b8',
    // Almost no moss on the hero stone: the few upward facets that catch this
    // neutral lichen tint stay grey-green, never a green painted surface.
    mossColor: '#727c78',
    mossLight: '#9aa29e',
    // Most garden rocks are flattened stepping stones; the rear mass is a true
    // tall volume so it can stand behind the roof and carry the spring shelf.
    flatten: 1,
  };
  addRock(group, M, 30, [-0.7, 4.15, -5.85], [3.0, 3.2, 1.9], { ...rearBoulder, moss: 0.1 });
  addRock(group, M, 31, [-1.15, 6.9, -5.4], [2.4, 1.2, 1.5], { ...rearBoulder, moss: 0.14 });
  addRock(group, M, 32, [-3.55, 4.45, -4.05], [1.35, 2.35, 1.4], { ...rearBoulder, moss: 0.12 });
  addRock(group, M, 33, [-4.2, 2.85, -3.55], [1.05, 1.55, 1.1], { ...rearBoulder, moss: 0.12 });
  addRock(group, M, 34, [-3.85, 1.05, -2.9], [0.95, 1.05, 1.0], { ...rearBoulder, moss: 0.1 });
  addRock(group, M, 35, [1.45, 3.75, -4.3], [1.15, 1.8, 1.25], { ...rearBoulder, moss: 0.14 });
  addRock(group, M, 36, [2.1, 1.55, -2.95], [1.0, 1.1, 1.05], { ...rearBoulder, moss: 0.1 });
  // Lower, narrower shelf, waterfall lip and rear crown.
  addRock(group, M, 37, [-3.45, 7.72, -3.25], [1.32, 0.58, 1.17], { ...rearBoulder, moss: 0.16 });
  addRock(group, M, 38, [-3.25, 7.92, -2.95], [0.68, 0.36, 0.55], { ...rearBoulder, moss: 0.12 });
  addRock(group, M, 39, [-2.0, 7.7, -4.65], [0.95, 0.58, 0.85], { ...rearBoulder, moss: 0.14 });
  addRock(group, M, 40, [-4.2, 6.0, -4.3], [0.8, 0.85, 0.8], { ...rearBoulder, moss: 0.12 });

  // Right-hand garden mound, tree roots, and the mossy throne of the big lantern.
  addRock(group, M, 50, [3.68, 1.08, -1.66], [1.32, 0.95, 1.31], { moss: 0.76 });
  addRock(group, M, 51, [3.82, 2.2, -1.92], [0.86, 0.72, 0.82], { moss: 0.83 });
  addRock(group, M, 52, [4.56, 0.64, -0.46], [0.9, 0.68, 1.04], { moss: 0.84 });
  addRock(group, M, 53, [4.2, 1.56, 0.38], [0.55, 0.52, 0.6], { moss: 0.88 });
  addRock(group, M, 54, [3.25, 0.48, 0.56], [0.94, 0.74, 0.84], { moss: 0.82 });
  addRock(group, M, 55, [4.28, 0.23, 1.48], [0.72, 0.56, 0.76], { moss: 0.84 });

  // Foreground boulders frame the view instead of crowding the open terrace.
  addRock(group, M, 60, [3.92, 0.2, 5.45], [0.86, 0.54, 0.72], { moss: 0.88 });
  addRock(group, M, 61, [-1.28, 0.04, 5.45], [0.56, 0.36, 0.46], { moss: 0.72 });
  addRock(group, M, 62, [-3.22, 0.02, 5.08], [0.5, 0.34, 0.42], { moss: 0.7 });
  addRock(group, M, 63, [-0.92, 0.23, 6.18], [0.64, 0.36, 0.46], { moss: 0.82 });
  addRock(group, M, 64, [1.72, 0.13, 6.62], [0.46, 0.3, 0.4], { moss: 0.7 });
  addRock(group, M, 65, [2.42, 0.04, 6.58], [0.48, 0.26, 0.38], { moss: 0.68 });
  addRock(group, M, 66, [-4.32, 0.24, 1.72], [0.72, 0.57, 0.67], { moss: 0.86 });
  addRock(group, M, 67, [-3.58, -0.05, 2.62], [0.55, 0.37, 0.52], { moss: 0.8 });
  addRock(group, M, 68, [-4.92, -0.14, 2.1], [0.46, 0.28, 0.4], { moss: 0.74 });
  addRock(group, M, 69, [-2.85, -0.12, 2.7], [0.4, 0.24, 0.34], { moss: 0.64 });
  addRock(group, M, 70, [-5.36, 0.32, 1.08], [0.6, 0.52, 0.66], { moss: 0.84 });
  addRock(group, M, 71, [-5.62, 1.22, 0.0], [0.86, 0.8, 0.86], { moss: 0.83 });
  addRock(group, M, 72, [-5.85, 0.44, 1.68], [0.52, 0.38, 0.46], { moss: 0.82 });
  // A low mossy shoulder carries the foremost landing and its piles at the water edge.
  addRock(group, M, 74, [0.48, -0.1, 6.98], [1.15, 0.42, 0.74], { moss: 0.66 });

  // Rock teeth under the mass give the silhouette a more sculpted underside.
  for (const [seed, pos, scale] of [
    [80, [-2.45, -1.15, 0.25], [0.72, 0.6, 0.62]],
    [81, [2.75, -1.1, -0.52], [0.7, 0.65, 0.62]],
    [82, [0.42, -1.28, 0.28], [0.85, 0.7, 0.7]],
    [83, [-4.4, -0.82, -0.8], [0.65, 0.4, 0.6]],
  ]) {
    addRock(group, M, seed, pos, scale, { ...darkRock, moss: 0.05, rockColor: '#4c5f5b', rockLight: '#72837a' });
  }

  // Velvet moss cushions sitting on the hero boulders.
  const mossPads = [
    [3.78, 0.78, 0.45, 0.6, 0.24, 0.56, 205, 3],
    [3.92, 0.82, 5.45, 0.7, 0.27, 0.6, 206, 2],
    [-4.32, 0.79, 1.64, 0.58, 0.24, 0.54, 207, 3],
    [3.82, 2.72, -1.86, 0.48, 0.23, 0.44, 208, 2],
    [-0.78, 0.56, 6.2, 0.55, 0.2, 0.4, 210, 2],
    [0.42, 0.23, 7.42, 0.74, 0.16, 0.26, 211, 2],
  ];
  for (const [x, y, z, sx, sy, sz, seed, palette] of mossPads) {
    const geo = createFoliageGeometry(seed, palette, 2);
    const mesh = addMesh(group, geo, M.foliage);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.y = seed * 0.57;
  }

  // ---------------------------------------------------------------------------
  // Pond, lilies and water.
  // ---------------------------------------------------------------------------
  const pond = buildPond(group, M);

  // ---------------------------------------------------------------------------
  // Waterfall: a ribbon of pearl-blue water falling from the highest cliff shelf.
  // ---------------------------------------------------------------------------
  const fallMaterial = makeFallMaterial();
  const fallCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.52, 8.28, -3.02),
    new THREE.Vector3(-3.45, 8.12, -2.5),
    new THREE.Vector3(-3.5, 7.7, -2.18),
    new THREE.Vector3(-3.62, 6.72, -2.03),
    new THREE.Vector3(-3.76, 5.52, -1.88),
    new THREE.Vector3(-3.86, 3.95, -1.6),
    new THREE.Vector3(-3.9, 2.35, -1.43),
    new THREE.Vector3(-3.82, 1.12, -1.25),
    new THREE.Vector3(-3.66, 0.18, -1.05),
  ]);
  const fallGeo = createTaperedTube(fallCurve, 1, 1, 64, 10, 8, (t) => {
    return (0.3 + Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5) * 0.2) * (1 + Math.sin(t * 19 + 0.7) * 0.08);
  });
  const waterfall = new THREE.Mesh(fallGeo, fallMaterial);
  waterfall.renderOrder = 4;
  group.add(waterfall);

  // A second, thinner strand gives the fall depth.
  const fallCurveB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.88, 8.24, -3.07),
    new THREE.Vector3(-3.82, 8.05, -2.64),
    new THREE.Vector3(-3.84, 7.62, -2.36),
    new THREE.Vector3(-3.98, 6.65, -2.12),
    new THREE.Vector3(-4.12, 5.42, -1.88),
    new THREE.Vector3(-4.2, 3.45, -1.28),
    new THREE.Vector3(-4.16, 1.72, -1.08),
    new THREE.Vector3(-4.06, 0.26, -0.92),
  ]);
  const fallGeoB = createTaperedTube(fallCurveB, 1, 1, 44, 8, 6, (t) => 0.11 + Math.sin(t * Math.PI) * 0.08 + Math.sin(t * 13) * 0.022);
  const waterfallB = new THREE.Mesh(fallGeoB, fallMaterial);
  waterfallB.renderOrder = 4;
  group.add(waterfallB);

  // A third, finer thread steps over the outer cliff shoulder.
  const fallCurveC = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.52, 8.22, -3.55),
    new THREE.Vector3(-4.42, 7.95, -3.25),
    new THREE.Vector3(-4.55, 7.2, -3.05),
    new THREE.Vector3(-4.95, 6.3, -2.86),
    new THREE.Vector3(-4.94, 5.25, -2.58),
    new THREE.Vector3(-4.72, 3.6, -1.95),
    new THREE.Vector3(-4.45, 2.05, -1.44),
    new THREE.Vector3(-4.2, 0.38, -1.08),
  ]);
  const fallGeoC = createTaperedTube(fallCurveC, 1, 1, 40, 8, 6, (t) => 0.07 + Math.sin(t * Math.PI) * 0.06 + Math.sin(t * 11) * 0.014);
  const waterfallC = new THREE.Mesh(fallGeoC, fallMaterial);
  waterfallC.renderOrder = 4;
  group.add(waterfallC);

  // Top pool glimpsed on the cliff shelf.
  const topPool = new THREE.Mesh(new THREE.CircleGeometry(0.74, 36), fallMaterial);
  topPool.rotation.x = -Math.PI / 2;
  topPool.position.set(-3.48, 8.31, -3.24);
  topPool.scale.set(1.0, 0.75, 1);
  topPool.renderOrder = 3;
  group.add(topPool);

  // Foam gathered at the foot and lip of the fall.
  const foamMaterial = new THREE.MeshBasicMaterial({
    color: '#f6fff8',
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const foamGeo = new THREE.SphereGeometry(0.36, 12, 7);
  const foamA = new THREE.Mesh(foamGeo, foamMaterial);
  foamA.scale.set(1.65, 0.26, 0.82);
  foamA.position.set(-3.68, 0.155, -1.05);
  foamA.renderOrder = 5;
  group.add(foamA);
  const foamB = new THREE.Mesh(foamGeo, foamMaterial);
  foamB.scale.set(0.86, 0.2, 0.45);
  foamB.position.set(-4.12, 0.135, -0.92);
  foamB.rotation.y = 0.7;
  foamB.renderOrder = 5;
  group.add(foamB);
  const foamC = new THREE.Mesh(foamGeo, foamMaterial);
  foamC.scale.set(0.7, 0.18, 0.36);
  foamC.position.set(-4.38, 0.13, -1.04);
  foamC.rotation.y = -0.4;
  foamC.renderOrder = 5;
  group.add(foamC);

  // Mist, layered from splash cloud to a light veil mid-fall.
  const mistMaterial = new THREE.SpriteMaterial({
    map: M.textures.cloud,
    color: '#f6fcff',
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  addWaterfallMist(group, M, drifters, mistMaterial, mistSprites);

  const groundMistMaterial = new THREE.SpriteMaterial({
    map: M.textures.cloud,
    color: '#f4fcfa',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const groundMist = [
    [-3.6, 0.52, 3.15, 2.8, 0.72, 0.1, 0.2, 0.18],
    [2.7, 0.5, 5.78, 2.7, 0.68, 3.4, 0.15, 0.14],
    [0.25, 0.48, 6.18, 2.3, 0.6, 1.3, 0.12, 0.1],
    [4.35, 0.85, 2.4, 2.0, 0.56, 4.7, 0.08, 0.1],
    [-4.35, 1.65, -0.8, 2.0, 0.6, 2.2, 0.1, 0.08],
  ];
  for (const [x, y, z, sx, sy, phase, ampX, ampY] of groundMist) {
    const sprite = new THREE.Sprite(groundMistMaterial);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    group.add(sprite);
    mistSprites.push({ sprite, baseX: x, baseY: y, phase, ampX, ampY, ground: true, opacity: 0.22 });
  }

  // ---------------------------------------------------------------------------
  // Trees, understory, grass, bamboo and the small things that make it feel alive.
  // ---------------------------------------------------------------------------
  const canopyCenters = buildFoliage(group, M, windItems);
  const leaves = addDriftingLeaves(group, M, canopyCenters);
  addGrassTufts(group, M);
  addSpringTower(group, M);
  buildBamboo(group, M);

  // ---------------------------------------------------------------------------
  // Fireflies: a single points cloud that only wakes at dusk and night.
  // ---------------------------------------------------------------------------
  const fireflyCount = 84;
  const fRng = mulberry32(315);
  const fPositions = new Float32Array(fireflyCount * 3);
  const fSeeds = [];
  for (let i = 0; i < fireflyCount; i++) {
    const x = -6.6 + fRng() * 12.2;
    const y = 0.5 + fRng() * 9.2;
    const z = -3.8 + fRng() * 8.35;
    fPositions[i * 3] = x;
    fPositions[i * 3 + 1] = y;
    fPositions[i * 3 + 2] = z;
    fSeeds.push({
      x,
      y,
      z,
      phase: fRng() * TAU,
      speed: 0.25 + fRng() * 0.45,
      amp: 0.25 + fRng() * 0.5,
      rise: 0.08 + fRng() * 0.14,
    });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({
    map: M.textures.glow,
    color: '#ffd58b',
    size: 0.24,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflies.frustumCulled = false;
  fireflies.renderOrder = 6;
  group.add(fireflies);

  // A second, smaller blue-white swarm adds a little spirit-light near the water.
  const spiritCount = 28;
  const sRng = mulberry32(712);
  const sPositions = new Float32Array(spiritCount * 3);
  const sSeeds = [];
  for (let i = 0; i < spiritCount; i++) {
    const x = -4.3 + sRng() * 8.4;
    const y = 0.35 + sRng() * 3.2;
    const z = -2.8 + sRng() * 6.2;
    sPositions[i * 3] = x;
    sPositions[i * 3 + 1] = y;
    sPositions[i * 3 + 2] = z;
    sSeeds.push({ x, y, z, phase: sRng() * TAU, speed: 0.2 + sRng() * 0.3, amp: 0.22 + sRng() * 0.25 });
  }
  const spiritGeo = new THREE.BufferGeometry();
  spiritGeo.setAttribute('position', new THREE.BufferAttribute(sPositions, 3));
  const spiritMaterial = new THREE.PointsMaterial({
    map: M.textures.glow,
    color: '#b6f5e3',
    size: 0.16,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const spiritMotes = new THREE.Points(spiritGeo, spiritMaterial);
  spiritMotes.frustumCulled = false;
  spiritMotes.renderOrder = 6;
  group.add(spiritMotes);

  function update(elapsed, dt) {
    pond.waterMaterial.uniforms.uTime.value = elapsed;
    fallMaterial.uniforms.uTime.value = elapsed;
    pond.water.position.y = 0.075 + Math.sin(elapsed * 0.55) * 0.008;
    pond.deepMat.opacity = 0.24 + Math.sin(elapsed * 0.3) * 0.025;
    foamMaterial.opacity = 0.62 + Math.sin(elapsed * 2.3) * 0.08;
    foamA.scale.x = 1.65 + Math.sin(elapsed * 1.7) * 0.08;
    foamA.scale.z = 0.82 + Math.sin(elapsed * 1.3 + 1.0) * 0.05;
    foamB.scale.x = 0.86 + Math.sin(elapsed * 1.9 + 0.4) * 0.06;
    foamC.scale.x = 0.7 + Math.sin(elapsed * 1.6 + 2.2) * 0.05;
    foamC.scale.z = 0.36 + Math.sin(elapsed * 1.2 + 0.4) * 0.025;

    for (const item of windItems) {
      const p = item.basePosition;
      item.node.position.set(
        p.x + Math.sin(elapsed * 0.29 + item.phase * 1.5) * item.amplitude * 0.36,
        p.y + Math.sin(elapsed * 0.58 + item.phase) * item.amplitude,
        p.z + Math.cos(elapsed * 0.22 + item.phase) * item.amplitude * 0.25,
      );
      item.node.rotation.z = Math.sin(elapsed * 0.42 + item.phase * 0.7) * item.amplitudeX;
      item.node.rotation.x = Math.cos(elapsed * 0.36 + item.phase) * item.amplitudeX * 0.55;
    }

    for (const item of mistSprites) {
      item.sprite.position.x = item.baseX + Math.sin(elapsed * 0.17 + item.phase) * item.ampX;
      item.sprite.position.y = item.baseY + Math.sin(elapsed * 0.36 + item.phase) * item.ampY;
      item.sprite.material.rotation = 0;
      if (item.ground) item.sprite.material.opacity = item.opacity;
    }
    mistMaterial.opacity = 0.38 + Math.sin(elapsed * 0.31) * 0.025;

    // Leaf flecks circle the canopy and drift on a soft upward current.
    const dummy = leaves.dummy;
    for (let i = 0; i < leaves.items.length; i++) {
      const it = leaves.items[i];
      const t = elapsed * it.speed + it.phase;
      dummy.position.set(
        it.base.x + Math.cos(t) * it.orbit + Math.sin(t * 0.6 + it.tilt) * 0.08,
        it.base.y + Math.sin(t * 0.75 + it.tilt) * 0.32,
        it.base.z + Math.sin(t) * it.orbit * 0.7 + Math.cos(t * 0.5 + it.tilt) * 0.07,
      );
      dummy.rotation.set(
        it.rx + Math.sin(t * 1.2 + it.tilt) * 0.55,
        it.ry + t * 0.26,
        it.rz + Math.cos(t * 0.9 + it.tilt) * 0.45,
      );
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      leaves.mesh.setMatrixAt(i, dummy.matrix);
    }
    leaves.mesh.instanceMatrix.needsUpdate = true;

    // Drifting fireflies and spirit motes.
    const pos = fireflyGeometry.attributes.position;
    for (let i = 0; i < fireflyCount; i++) {
      const f = fSeeds[i];
      const t = elapsed * f.speed + f.phase;
      pos.setXYZ(
        i,
        f.x + Math.sin(t) * f.amp + Math.sin(t * 2.1 + f.phase) * 0.08,
        f.y + Math.sin(t * 0.7 + f.phase * 2.0) * 0.35 + Math.sin(t * 0.23) * f.rise * 2.0,
        f.z + Math.cos(t * 0.86 + f.phase) * f.amp * 0.72,
      );
    }
    pos.needsUpdate = true;

    const spos = spiritGeo.attributes.position;
    for (let i = 0; i < spiritCount; i++) {
      const s = sSeeds[i];
      const t = elapsed * s.speed + s.phase;
      spos.setXYZ(
        i,
        s.x + Math.sin(t * 0.8 + s.phase) * s.amp,
        s.y + Math.sin(t * 0.63 + s.phase) * 0.32 + Math.sin(elapsed * 0.2 + i) * 0.05,
        s.z + Math.cos(t * 0.7) * s.amp * 0.8,
      );
    }
    spos.needsUpdate = true;
  }

  return {
    group,
    update,
    waterMaterial: pond.waterMaterial,
    deepMat: pond.deepMat,
    fallMaterial,
    mistMaterial,
    groundMistMaterial,
    fireflyMaterial,
    spiritMaterial,
    fireflyCount,
    spiritCount,
    bloomTargets: {
      fireflies,
      spiritMotes,
    },
  };
}

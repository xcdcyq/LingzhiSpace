import * as THREE from 'three';

export const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function randRange(rng, min, max) {
  return min + (max - min) * rng();
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function rgbString(color) {
  return `#${color.getHexString()}`;
}

export function setShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

/**
 * Tapered tube following a Catmull-Rom curve. The radius and optional shape
 * function are evaluated along the curve, which makes organic trunks and roots
 * much more convincing than straight cylinders.
 */
export function createTaperedTube(
  curve,
  radiusStart,
  radiusEnd,
  tubularSegments = 24,
  radialSegments = 7,
  shapeFn = null,
  legacyShapeFn = null,
) {
  // Several scenery builders pass a small numeric seed before the radius
  // profile callback. Treat that seed as optional so both call styles work.
  if (typeof shapeFn === 'number') shapeFn = legacyShapeFn;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const uvs = [];
  const indices = [];
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, point);
    normal.copy(frames.normals[i]);
    binormal.copy(frames.binormals[i]);
    const baseRadius = lerp(radiusStart, radiusEnd, Math.pow(t, 0.9));
    const wobble = shapeFn ? shapeFn(t, i) : 1;
    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * TAU;
      const cos = Math.cos(angle) * baseRadius * wobble;
      const sin = Math.sin(angle) * baseRadius * wobble;
      positions.push(
        point.x + normal.x * cos + binormal.x * sin,
        point.y + normal.y * cos + binormal.y * sin,
        point.z + normal.z * cos + binormal.z * sin,
      );
      uvs.push(j / radialSegments, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = a + radialSegments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Deterministic 3D value-ish noise made from a few incommensurate sines. */
export function organicNoise(x, y, z) {
  return (
    Math.sin(x * 3.71 + y * 1.37 + z * 0.91) * 0.46 +
    Math.sin(x * 1.63 - y * 4.13 + z * 2.29 + 1.7) * 0.3 +
    Math.sin(x * 6.17 + y * 2.31 - z * 5.07 + 0.4) * 0.24
  );
}

/**
 * Irregular river-stone / cliff geometry with hand-painted vertex colours:
 * slate base with moss settling on upward facing facets.
 */
export function createRockGeometry(
  radius = 1,
  detail = 1,
  seed = 1,
  options = {},
) {
  const {
    rockColor = '#64756d',
    rockDark = '#3f514f',
    rockLight = '#8e998b',
    mossColor = '#608848',
    mossLight = '#8ba953',
    mossCoverage = 0.7,
    roughness = 0.2,
    flatten = 1,
    scale = [1, 1, 1],
  } = options;

  const base = new THREE.IcosahedronGeometry(radius, detail);
  const pos = base.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = organicNoise(v.x + seed * 3.1, v.y - seed * 1.7, v.z + seed * 0.9);
    const n2 = Math.sin(v.x * 5.3 + seed) * Math.sin(v.y * 4.9 + seed * 0.3) * Math.cos(v.z * 4.4);
    const factor = 1 + n * roughness + n2 * roughness * 0.45;
    pos.setXYZ(i, v.x * factor * scale[0], v.y * factor * scale[1] * flatten, v.z * factor * scale[2]);
  }

  const geometry = base.toNonIndexed();
  base.dispose();
  geometry.computeVertexNormals();

  const colors = [];
  const color = new THREE.Color();
  const cRock = new THREE.Color(rockColor);
  const cDark = new THREE.Color(rockDark);
  const cLight = new THREE.Color(rockLight);
  const cMoss = new THREE.Color(mossColor);
  const cMossLight = new THREE.Color(mossLight);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();
    const cy = (a.y + b.y + c.y) / 3;
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const tone =
      clamp(cy / Math.max(0.001, radius * flatten) * 0.28 + 0.5 + organicNoise(cx * 2.1 + seed, cy * 2.4, cz * 2.3) * 0.2);
    color.copy(cDark).lerp(cRock, clamp(tone * 1.2));
    color.lerp(cLight, clamp((tone - 0.52) * 1.25));
    const mossNoise = organicNoise(cx * 2.7 + seed * 2.2, cy * 2.9, cz * 2.5 + 4.2) * 0.38;
    const mossFactor = smoothstep(0.18, 0.68, normal.y + mossNoise) * mossCoverage;
    if (mossFactor > 0.01) {
      const mc = cMoss.clone().lerp(cMossLight, clamp(0.45 + mossNoise * 0.9 + normal.y * 0.2));
      color.lerp(mc, mossFactor);
    }
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Shared palette for foliage clusters. Upward faces catch the warm glow. */
export const FOLIAGE_PALETTES = [
  ['#10392f', '#1b5140', '#2e6f4c', '#51915a', '#8ab360'],
  ['#164739', '#23614a', '#3b8357', '#68a560', '#acc777'],
  ['#1d4935', '#326e48', '#559254', '#82ad60', '#c1d17d'],
  ['#123b37', '#1e5445', '#327454', '#5b955d', '#91b56d'],
  ['#2a513f', '#43794d', '#659550', '#91b15b', '#c8d083'],
];

export function createFoliageGeometry(seed = 1, paletteIndex = 0, detail = 2) {
  const palette = FOLIAGE_PALETTES[paletteIndex % FOLIAGE_PALETTES.length].map((hex) => new THREE.Color(hex));
  const rng = mulberry32(seed * 7919 + 13);
  const base = new THREE.IcosahedronGeometry(1, detail);
  const pos = base.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = organicNoise(v.x * 2.1 + seed * 2.3, v.y * 2.4 - seed, v.z * 2.2 + 1.1);
    const n2 = Math.sin(v.x * 5.1 + seed) * Math.cos(v.z * 4.6 + seed * 1.4) * Math.sin(v.y * 4.1);
    const factor = 1 + n * 0.2 + n2 * 0.11;
    pos.setXYZ(i, v.x * factor, v.y * factor * (0.86 + rng() * 0.03), v.z * factor);
  }
  const geometry = base.toNonIndexed();
  base.dispose();
  geometry.computeVertexNormals();

  const colors = [];
  const color = new THREE.Color();
  const p = geometry.attributes.position;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    const cy = (a.y + b.y + c.y) / 3;
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const pat = organicNoise(cx * 2.4 + seed, cy * 2.2 + seed * 2.0, cz * 2.1) * 0.22;
    const t = clamp(0.46 + n.y * 0.38 + cy * 0.12 + pat, 0, 0.999);
    const f = t * (palette.length - 1);
    const i0 = Math.floor(f);
    color.copy(palette[i0]).lerp(palette[Math.min(palette.length - 1, i0 + 1)], f - i0);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** A square beam between two points (Y axis as the beam's long axis). */
export function beamBetween(start, end, width, height, material, parent, cast = true) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();
  if (length < 1e-5) return null;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, length, height), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeCanvasTexture(width, height, draw, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy ?? 4;
  if (options.wrap) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  if (options.repeat) texture.repeat.set(options.repeat[0], options.repeat[1]);
  texture.needsUpdate = true;
  return texture;
}

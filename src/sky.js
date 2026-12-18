import * as THREE from 'three';
import { mulberry32, TAU, lerp } from './utils.js';

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDir = world.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const DOME_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uBottom;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uGlowColor;
  uniform float uSunGlow;
  uniform float uTime;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.62, h));
    col = mix(col, uBottom, smoothstep(0.02, -0.38, h));

    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    col += uGlowColor * pow(sd, 7.0) * 0.16 * uSunGlow;
    col += uGlowColor * pow(sd, 38.0) * 0.2 * uSunGlow;

    // Long, barely-there cirrus streaks to keep the sky from reading as a flat gradient.
    float angle = atan(d.x, -d.z);
    float band = 0.5 + 0.5 * sin(angle * 4.0 + sin(angle * 9.0 + uTime * 0.015) * 0.8);
    float wisp = smoothstep(0.52, 0.88, band) * smoothstep(0.08, 0.25, h) * (1.0 - smoothstep(0.48, 0.78, h));
    col += uGlowColor * wisp * 0.045;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const MOUNTAIN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MOUNTAIN_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uHeightBias;
  uniform float uSeed;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float a = vUv.x * 6.28318530718;
    float h = uHeightBias
      + 0.085 * sin(a * 3.0 + uSeed)
      + 0.055 * sin(a * 7.0 + uSeed * 1.8)
      + 0.035 * sin(a * 13.0 + uSeed * 0.7)
      + 0.02 * sin(a * 23.0 + uSeed * 2.3);
    float peak = h + 0.018 * sin(a * 61.0 + uSeed * 4.0) * smoothstep(0.015, 0.0, abs(vUv.y - h));
    float alpha = (1.0 - smoothstep(peak - 0.008, peak + 0.008, vUv.y)) * uOpacity;
    // Misty foot: fade the bottom into the ambient cloud sea.
    alpha *= smoothstep(0.0, 0.3, vUv.y) * 0.82 + 0.18;
    alpha *= smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    vec3 col = uColor * (0.9 + 0.1 * smoothstep(0.2, peak, vUv.y));
    gl_FragColor = vec4(col, alpha);
  }
`;

const VIEW_SUN = {
  panorama: new THREE.Vector3(-0.62, 0.34, -0.7).normalize(),
  house: new THREE.Vector3(0.34, 0.33, -0.88).normalize(),
  tea: new THREE.Vector3(-0.5, 0.35, -0.8).normalize(),
  waterfall: new THREE.Vector3(-0.42, 0.36, -0.83).normalize(),
  lantern: new THREE.Vector3(0.55, 0.36, -0.75).normalize(),
  tree: new THREE.Vector3(-0.2, 0.44, -0.88).normalize(),
};

function makeWingGeometry() {
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    0, 0, 0,
    0.06, 0.09, 0.02,
    0.62, 0.02, 0.0,
    0, 0, 0,
    0.62, 0.02, 0.0,
    0.54, -0.08, 0.06,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function createBirds(parent) {
  const birdMat = new THREE.MeshBasicMaterial({ color: '#3d5663', side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
  const wingGeo = makeWingGeometry();
  const birds = [];
  const rng = mulberry32(7123);
  for (let i = 0; i < 7; i++) {
    const bird = new THREE.Group();
    const left = new THREE.Mesh(wingGeo, birdMat);
    left.rotation.y = Math.PI;
    const right = new THREE.Mesh(wingGeo, birdMat);
    bird.add(left, right);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), birdMat);
    body.scale.set(0.8, 0.8, 2);
    bird.add(body);
    bird.scale.setScalar(0.55 + rng() * 0.45);
    parent.add(bird);
    birds.push({
      bird,
      left,
      right,
      phase: rng() * TAU,
      radius: 6 + rng() * 4.6,
      height: 11.6 + rng() * 3.4,
      speed: 0.07 + rng() * 0.035,
      depth: -6.5 + rng() * 3.5,
      wingPhase: rng() * TAU,
    });
  }
  return { birds, birdMat };
}

export function createSky(scene, M) {
  const group = new THREE.Group();
  group.name = 'spirit-sky';
  scene.add(group);

  // Gradient sky dome with a soft solar halo. It does not write depth so all
  // other geometry paints cleanly on top of it.
  const domeMat = new THREE.ShaderMaterial({
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    uniforms: {
      uTop: { value: new THREE.Color('#a8d4d1') },
      uHorizon: { value: new THREE.Color('#eef2df') },
      uBottom: { value: new THREE.Color('#e4f4ec') },
      uSunColor: { value: new THREE.Color('#ffe6b8') },
      uSunDir: { value: VIEW_SUN.panorama.clone() },
      uGlowColor: { value: new THREE.Color('#ffe3b0') },
      uSunGlow: { value: 0.4 },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(155, 40, 24), domeMat);
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  group.add(dome);

  // Two distant ink-wash mountain rings.
  function makeMountainRing(radius, yCenter, height, color, bias, seed, order, opacity) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: MOUNTAIN_VERT,
      fragmentShader: MOUNTAIN_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uHeightBias: { value: bias },
        uSeed: { value: seed },
        uOpacity: { value: opacity },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 128, 1, true), mat);
    mesh.position.y = yCenter;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mat;
  }
  const mountainFarMat = makeMountainRing(98, 7, 50, '#b8cfcb', 0.615, 2.3, -18, 0.52);
  const mountainNearMat = makeMountainRing(76, 3, 38, '#a3bfb7', 0.6, 5.4, -17, 0.64);

  // Stars.
  const starCount = 560;
  const starRng = mulberry32(8723);
  const starPositions = [];
  const starColors = [];
  const starPalette = ['#e7eeff', '#fff0cf', '#c6defc', '#f6f7ff'];
  for (let i = 0; i < starCount; i++) {
    const az = starRng() * TAU;
    const el = Math.asin(0.04 + starRng() * 0.94);
    const r = 135;
    starPositions.push(Math.cos(el) * Math.cos(az) * r, Math.sin(el) * r, Math.cos(el) * Math.sin(az) * r);
    const c = new THREE.Color(starPalette[Math.floor(starRng() * starPalette.length)]);
    const b = 0.5 + starRng() * 0.5;
    starColors.push(c.r * b, c.g * b, c.b * b);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.72,
    vertexColors: true,
    map: M.textures.glow,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: false,
    toneMapped: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -14;
  stars.frustumCulled = false;
  group.add(stars);

  // Sun / moon: broad glow behind a crisp luminous disc.
  const glowMat = new THREE.SpriteMaterial({
    map: M.textures.glow,
    color: '#ffdda0',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });
  const sunGlow = new THREE.Sprite(glowMat);
  sunGlow.scale.set(38, 38, 1);
  sunGlow.renderOrder = -12;
  group.add(sunGlow);

  const sunMat = new THREE.SpriteMaterial({
    map: M.textures.sun,
    color: '#fff4d8',
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });
  const sun = new THREE.Sprite(sunMat);
  sun.scale.set(11.5, 11.5, 1);
  sun.renderOrder = -11;
  group.add(sun);

  // Painterly cloud layers.
  const cloudMat = new THREE.SpriteMaterial({
    map: M.textures.cloud,
    color: '#ffffff',
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    fog: false,
  });
  const cloudMatLow = cloudMat.clone();
  cloudMatLow.opacity = 0.54;
  const cloudSpecs = [
    [-14, 11.6, -18, 16, 5.4, 0.28, 0.2, cloudMat],
    [-4, 14.3, -23, 20, 6.2, 1.9, 0.16, cloudMat],
    [8, 12.3, -21, 17, 5.8, 3.1, 0.24, cloudMat],
    [16, 9.2, -17, 13, 4.8, 4.4, 0.19, cloudMat],
    [-11, 6.8, -15, 12, 4.2, 1.2, 0.2, cloudMat],
    [2, 9.1, -26, 23, 6.0, 5.2, 0.14, cloudMat],
    [-21, 4.8, -9, 12, 4.0, 2.8, 0.2, cloudMat],
    [20, 5.0, -10, 13, 4.4, 0.2, 0.16, cloudMat],
    [-9.5, 0.7, -10, 11, 3.4, 0.9, 0.24, cloudMatLow],
    [11.5, 0.2, -9, 12.5, 3.8, 3.7, 0.2, cloudMatLow],
    [0, -1.0, -15, 16, 4.2, 2.3, 0.17, cloudMatLow],
    [-17, -0.9, -12, 13, 3.6, 5.1, 0.18, cloudMatLow],
    [18, -0.7, -13, 14, 3.8, 1.4, 0.16, cloudMatLow],
  ];
  const clouds = [];
  for (const [x, y, z, sx, sy, phase, amp, material] of cloudSpecs) {
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    sprite.renderOrder = -8;
    group.add(sprite);
    clouds.push({ sprite, baseX: x, baseY: y, phase, amp });
  }

  const flock = createBirds(group);

  const state = { view: 'panorama', time: 0 };

  function applyPalette(p) {
    domeMat.uniforms.uTop.value.copy(p.skyTop);
    domeMat.uniforms.uHorizon.value.copy(p.skyHorizon);
    domeMat.uniforms.uBottom.value.copy(p.skyBottom);
    domeMat.uniforms.uGlowColor.value.copy(p.sunGlow);
    domeMat.uniforms.uSunGlow.value = p.sunGlowStrength;
    mountainFarMat.uniforms.uColor.value.copy(p.mountainFar);
    mountainNearMat.uniforms.uColor.value.copy(p.mountainNear);
    mountainFarMat.uniforms.uOpacity.value = p.mountainOpacity;
    mountainNearMat.uniforms.uOpacity.value = p.mountainOpacity * 1.08;
    starMat.opacity = p.stars;
    sunMat.color.copy(p.sunCore);
    sunMat.opacity = p.sunOpacity;
    glowMat.color.copy(p.sunGlow);
    glowMat.opacity = p.sunOpacity * 0.62;
    sun.scale.setScalar(lerp(11.5, 9.2, p.nightness));
    glowMat.opacity *= lerp(1.0, 0.7, p.nightness);
    cloudMat.color.copy(p.cloudTint);
    cloudMat.opacity = p.cloudOpacity;
    cloudMatLow.color.copy(p.cloudTint);
    cloudMatLow.opacity = p.cloudOpacity * 0.85;
    flock.birdMat.color.copy(p.birdColor);
    flock.birdMat.opacity = lerp(0.78, 0.24, p.nightness);
  }

  function setView(viewName) {
    state.view = VIEW_SUN[viewName] ? viewName : 'panorama';
    domeMat.uniforms.uSunDir.value.copy(VIEW_SUN[state.view]);
  }

  function update(elapsed, dt) {
    state.time = elapsed;
    domeMat.uniforms.uTime.value = elapsed;
    const dir = VIEW_SUN[state.view] || VIEW_SUN.panorama;
    sun.position.copy(dir).multiplyScalar(100);
    sunGlow.position.copy(dir).multiplyScalar(99.4);
    for (const c of clouds) {
      c.sprite.position.x = c.baseX + Math.sin(elapsed * 0.026 + c.phase) * 1.7 + (elapsed * 0.02 + c.phase) % 2.6 - 1.3;
      c.sprite.position.y = c.baseY + Math.sin(elapsed * 0.05 + c.phase * 1.4) * 0.22;
    }
    for (const b of flock.birds) {
      const t = elapsed * b.speed + b.phase;
      const x = Math.cos(t) * b.radius - 1.5;
      const z = b.depth + Math.sin(t) * b.radius * 0.42;
      const y = b.height + Math.sin(t * 1.4 + b.phase) * 0.65;
      b.bird.position.set(x, y, z);
      b.bird.rotation.y = -t + Math.PI * 0.25;
      b.bird.rotation.z = Math.sin(t * 0.6 + b.phase) * 0.14;
      const flap = Math.sin(elapsed * 4.2 + b.wingPhase) * 0.42;
      b.left.rotation.z = 0.08 + flap;
      b.right.rotation.z = -0.08 - flap;
    }
  }

  return {
    group,
    applyPalette,
    setView,
    update,
    domeMat,
    sun,
    sunGlow,
    clouds,
    flock,
  };
}

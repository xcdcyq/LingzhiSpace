import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TAU, mulberry32, clamp, lerp, createTaperedTube } from './utils.js';

// The user-provided GLB is kept as the sculptural blueprint, then re-painted
// for the site (no source texture is shipped). Its authored front faces +X, so
// the whole model is turned a quarter turn to face the site camera (+Z) before
// it is centred over the cloud sea.
export const MODEL_URL = `${import.meta.env.BASE_URL}models/spirit-realm.glb`;
export const MODEL_HEIGHT = 11.2;
export const MODEL_BASE_Y = 0.35;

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
    float flow = sin(vUv.x * 42.0 + sin(vUv.y * 17.0 - uTime * 2.5) * 1.8 + uTime * 1.5) * 0.5 + 0.5;
    float strand = sin(vUv.x * 16.0 + vUv.y * 8.0 - uTime * 2.05) * 0.5 + 0.5;
    float sparkle = sin(vUv.x * 82.0 + vUv.y * 42.0 - uTime * 5.8) * 0.5 + 0.5;
    float white = smoothstep(0.42, 0.86, flow * 0.5 + strand * 0.32 + sparkle * 0.18);
    float ends = smoothstep(0.0, 0.045, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y));
    vec3 col = mix(uWater, uFoam, white * 0.82);
    gl_FragColor = vec4(col, mix(0.4, 0.94, white) * ends);
  }
`;

function makeFallMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uWater: { value: new THREE.Color('#72d5df') },
      uFoam: { value: new THREE.Color('#f3fffd') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function makeGlowSprite(M, color, opacity = 0) {
  const material = new THREE.SpriteMaterial({
    map: M.textures.glow,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  return material;
}

function addFall(group, material, pts, radiusStart, radiusEnd, wobble = 0.12) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = createTaperedTube(curve, radiusStart, radiusEnd, 64, 9, (t) => 1 + Math.sin(t * 19 + 0.7) * wobble);
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  group.add(mesh);
  return mesh;
}

export async function createDiorama(scene, M, options = {}) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(MODEL_URL, (event) => {
    if (!options.onProgress) return;
    const total = event.total || 44784344;
    options.onProgress(clamp(event.loaded / Math.max(1, total), 0, 1));
  });

  const group = new THREE.Group();
  group.name = 'spirit-realm-diorama';
  scene.add(group);

  const model = gltf.scene;
  model.name = 'volcengine-spirit-realm';
  model.rotation.y = -Math.PI / 2;
  model.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const k = MODEL_HEIGHT / rawSize.y;
  model.scale.multiplyScalar(k);
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y += MODEL_BASE_Y - scaledBox.min.y;
  model.updateMatrixWorld(true);
  group.add(model);

  // The rebuilt mesh carries its own painted atlas or vertex palette. A soft
  // satin finish lets the indigo/teal/jade hues sit in the ink-wash world
  // without looking like wet plastic.
  const materials = [];
  const seen = new Set();
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = false;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of list) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (mat.name === 'Spirit_Repainted_Atlas') {
        mat.metalness = 0.28;
        mat.roughness = 0.84;
        mat.envMapIntensity = 0.52;
        mat.color.set('#ebe5dd');
      } else if (mat.map) {
        mat.metalness = 0.3;
        mat.roughness = 0.84;
        mat.envMapIntensity = 0.5;
        mat.color.set('#ebe5dd');
      } else {
        // vertex-colour painted mesh
        mat.metalness = 0.05;
        mat.roughness = 0.8;
        mat.envMapIntensity = 0.44;
        mat.color.set('#ffffff');
      }
      mat.side = THREE.DoubleSide;
      if (mat.map) {
        mat.map.anisotropy = 8;
        mat.map.needsUpdate = true;
      }
      mat.needsUpdate = true;
      materials.push(mat);
    }
  });

  // The scan's lollipop figure used to cover this spot on the main deck. Its
  // islands are removed; this little inlaid disc closes the remaining seam.
  const deckInlay = new THREE.Mesh(
    new THREE.CircleGeometry(0.148, 28),
    new THREE.MeshStandardMaterial({ color: '#b9a26d', roughness: 0.88, metalness: 0.0 }),
  );
  deckInlay.name = 'deck-repaint-inlay';
  deckInlay.rotation.x = -Math.PI / 2;
  deckInlay.position.set(0.565, 1.482, 1.94);
  deckInlay.receiveShadow = true;
  group.add(deckInlay);

  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());

  // -------------------------------------------------------------------------
  // 01 · Three-strand spirit fall over the left shoulder of the giant boulder.
  // The source GLB carries no animated water, so this small living layer is
  // composed to emerge from the stone shelf and dissolve into the base pool.
  // -------------------------------------------------------------------------
  const fallMaterial = makeFallMaterial();
  const fallGroup = new THREE.Group();
  fallGroup.name = 'spirit-fall';
  group.add(fallGroup);

  addFall(fallGroup, fallMaterial, [
    [-3.06, 6.55, 0.2],
    [-3.35, 6.42, 0.34],
    [-3.58, 5.9, 0.38],
    [-3.66, 4.9, 0.44],
    [-3.64, 3.7, 0.62],
    [-3.54, 2.4, 0.76],
    [-3.34, 1.15, 0.8],
    [-3.16, 0.58, 0.72],
  ], 0.22, 0.31, 0.1);
  addFall(fallGroup, fallMaterial, [
    [-3.24, 6.44, 0.08],
    [-3.56, 6.34, 0.24],
    [-3.82, 5.85, 0.3],
    [-3.94, 4.85, 0.32],
    [-3.98, 3.5, 0.5],
    [-3.93, 2.1, 0.68],
    [-3.84, 1.0, 0.8],
    [-3.7, 0.55, 0.82],
  ], 0.09, 0.125, 0.14);
  addFall(fallGroup, fallMaterial, [
    [-2.74, 6.53, 0.36],
    [-3.08, 6.36, 0.5],
    [-3.32, 5.72, 0.54],
    [-3.4, 4.55, 0.5],
    [-3.42, 3.05, 0.64],
    [-3.28, 1.55, 0.8],
    [-3.12, 0.58, 0.78],
  ], 0.07, 0.1, 0.14);

  const foamMaterial = new THREE.MeshBasicMaterial({
    color: '#f5fffd',
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const foamGeo = new THREE.SphereGeometry(0.36, 12, 7);
  const foams = [
    { scale: [1.35, 0.2, 0.72], pos: [-3.3, 0.85, 0.78] },
    { scale: [0.7, 0.16, 0.42], pos: [-3.83, 0.86, 0.86] },
    { scale: [0.6, 0.14, 0.34], pos: [-3.06, 0.76, 0.92] },
  ].map((spec, i) => {
    const mesh = new THREE.Mesh(foamGeo, foamMaterial);
    mesh.scale.set(...spec.scale);
    mesh.position.set(...spec.pos);
    mesh.rotation.y = i * 0.9;
    mesh.renderOrder = 5;
    fallGroup.add(mesh);
    return { mesh, base: spec.scale };
  });

  // A pair of soft glow pools make the lip read as a spring of spirit water.
  const sourceGlowMat = makeGlowSprite(M, '#bfefff', 0.12);
  const sourceGlow = new THREE.Sprite(sourceGlowMat);
  sourceGlow.position.set(-3.08, 6.52, 0.36);
  sourceGlow.scale.set(1.25, 0.55, 1);
  fallGroup.add(sourceGlow);

  // -------------------------------------------------------------------------
  // 02 · Mist, cloud skirt, hung lanterns and their warm practical lights.
  // -------------------------------------------------------------------------
  const mistMaterial = new THREE.SpriteMaterial({
    map: M.textures.cloud,
    color: '#f4fbff',
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const mistSpecs = [
    [-3.3, 1.16, 0.98, 3.1, 1.18, 0.2, 0.2, 0.0],
    [-2.86, 0.95, 0.98, 2.0, 0.82, 0.17, 1.9, 0.09],
    [-3.8, 1.42, 0.98, 1.8, 0.74, 0.16, 4.1, 0.08],
    [-3.78, 4.05, 0.56, 1.25, 0.46, 0.14, 2.7, 0.05],
    [-3.12, 6.28, 0.56, 1.05, 0.4, 0.14, 0.7, 0.04],
  ];
  const mistSprites = mistSpecs.map(([x, y, z, sx, sy, opacity, phase, amp]) => {
    const sprite = new THREE.Sprite(mistMaterial);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    group.add(sprite);
    return { sprite, baseX: x, baseY: y, phase, ampX: amp, ampY: amp * 0.25 };
  });

  // Low cloud bank that carries the sculpture instead of leaving it on a bare
  // horizon. The far puffs sit behind the diorama, the closer ones under it.
  const cloudSpecs = [
    [-4.9, 0.5, -1.8, 6.2, 1.55, 0.2, 0.2],
    [4.7, 0.72, -2.2, 6.0, 1.55, 0.18, 1.7],
    [0.2, 0.32, -4.4, 7.4, 1.45, 0.17, 3.1],
    [4.6, 0.38, 2.2, 4.8, 1.15, 0.16, 4.4],
    [-4.5, 0.36, 2.6, 4.8, 1.2, 0.16, 2.8],
    [0.2, 0.18, 4.25, 5.2, 1.15, 0.14, 5.3],
  ];
  const clouds = cloudSpecs.map(([x, y, z, sx, sy, opacity, phase]) => {
    const material = new THREE.SpriteMaterial({
      map: M.textures.cloud,
      color: '#f8fdf7',
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    sprite.userData = { baseX: x, baseY: y, phase, baseOpacity: opacity };
    group.add(sprite);
    return sprite;
  });

  const lights = { points: [], glows: [] };
  function addGlow(position, scale, color, day, dusk, night, rotation = 0) {
    const mat = makeGlowSprite(M, color, 0.2);
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(...position);
    sprite.scale.set(scale[0], scale[1], 1);
    sprite.material.rotation = rotation;
    group.add(sprite);
    const entry = { material: mat, day, dusk, night };
    lights.glows.push(entry);
    return sprite;
  }
  function addPoint(position, color, base, distance, glowSpec) {
    const light = new THREE.PointLight(color, base * 0.15, distance, 2);
    light.position.set(...position);
    group.add(light);
    const entry = { light, base };
    lights.points.push(entry);
    if (glowSpec) {
      const [gpos, gscale, gcolor, day, dusk, night] = glowSpec;
      addGlow(gpos, gscale, gcolor, day, dusk, night);
    }
    return light;
  }

  // Tall paper lantern at the right edge of the platform.
  addPoint([2.35, 3.65, 2.6], '#ffb45c', 4.6, 7.0, [[1.93, 3.42, 1.56], [2.6, 2.8], '#ffd08a', 0.04, 0.22, 0.38]);
  addGlow([1.78, 3.48, 1.88], [0.95, 1.15], '#fff0c8', 0.03, 0.14, 0.25);
  // Warm spill from the main hall's door and the small paper lamps on the deck.
  addPoint([0.22, 5.1, 2.7], '#ffc175', 3.8, 7.5, [[0.22, 5.0, 1.75], [1.65, 1.7], '#ffd395', 0.02, 0.11, 0.21]);
  addPoint([-1.1, 3.9, 2.75], '#ffc987', 2.8, 5.0, [[-1.15, 3.1, 2.28], [1.1, 1.05], '#ffe1ac', 0.02, 0.1, 0.18]);
  addPoint([0.9, 3.05, 2.65], '#ffd08a', 1.8, 4.0, [[0.9, 2.56, 2.16], [0.72, 0.72], '#ffe3b4', 0.02, 0.08, 0.14]);

  // -------------------------------------------------------------------------
  // 03 · Fireflies, blue-white spirit motes and wind-blown leaf flecks.
  // -------------------------------------------------------------------------
  const fireflyCount = 82;
  const fRng = mulberry32(806);
  const fPositions = new Float32Array(fireflyCount * 3);
  const fSeeds = [];
  for (let i = 0; i < fireflyCount; i++) {
    const x = -5.1 + fRng() * 10.2;
    const y = 1.1 + fRng() * 8.4;
    const z = -3.9 + fRng() * 8.2;
    fPositions.set([x, y, z], i * 3);
    fSeeds.push({ x, y, z, phase: fRng() * TAU, speed: 0.24 + fRng() * 0.42, amp: 0.22 + fRng() * 0.42, rise: 0.08 + fRng() * 0.13 });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({
    map: M.textures.glow,
    color: '#ffda91',
    size: 0.24,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflies.frustumCulled = false;
  fireflies.renderOrder = 6;
  group.add(fireflies);

  const spiritCount = 36;
  const sRng = mulberry32(412);
  const sPositions = new Float32Array(spiritCount * 3);
  const sSeeds = [];
  for (let i = 0; i < spiritCount; i++) {
    const a = sRng() * TAU;
    const r = 2.1 + sRng() * 3.1;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 0.86 - 0.2;
    const y = 0.65 + sRng() * 3.2;
    sPositions.set([x, y, z], i * 3);
    sSeeds.push({ x, y, z, phase: sRng() * TAU, speed: 0.2 + sRng() * 0.3, amp: 0.22 + sRng() * 0.26 });
  }
  const spiritGeo = new THREE.BufferGeometry();
  spiritGeo.setAttribute('position', new THREE.BufferAttribute(sPositions, 3));
  const spiritMaterial = new THREE.PointsMaterial({
    map: M.textures.glow,
    color: '#a9f5ec',
    size: 0.17,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const spiritMotes = new THREE.Points(spiritGeo, spiritMaterial);
  spiritMotes.frustumCulled = false;
  spiritMotes.renderOrder = 6;
  group.add(spiritMotes);

  const leafCount = 16;
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: '#b8d778',
    emissive: new THREE.Color('#5a7a36'),
    emissiveIntensity: 0.08,
    roughness: 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const leafGeometry = new THREE.CircleGeometry(0.105, 4);
  leafGeometry.rotateZ(Math.PI / 4);
  const leaves = new THREE.InstancedMesh(leafGeometry, leafMaterial, leafCount);
  leaves.frustumCulled = false;
  leaves.castShadow = false;
  group.add(leaves);
  const lRng = mulberry32(1337);
  const leafItems = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < leafCount; i++) {
    leafItems.push({
      cx: -0.2 + (lRng() - 0.5) * 2.4,
      cy: 6.2 + lRng() * 3.7,
      cz: -1.1 + (lRng() - 0.5) * 1.9,
      orbit: 1.35 + lRng() * 2.4,
      speed: 0.16 + lRng() * 0.16,
      phase: lRng() * TAU,
      tilt: lRng() * TAU,
      rx: lRng() * TAU,
      ry: lRng() * TAU,
      rz: lRng() * TAU,
      scale: 0.72 + lRng() * 0.9,
    });
  }

  const anchors = {
    tree: new THREE.Vector3(0.05, 9.15, -0.72),
    waterfall: new THREE.Vector3(-3.34, 4.25, -1.02),
    lantern: new THREE.Vector3(1.92, 3.5, 1.55),
    tea: new THREE.Vector3(-2.22, 3.38, 2.26),
  };

  function applyPalette(palette) {
    const lit = palette.lantern;
    fallMaterial.uniforms.uWater.value.copy(palette.fallWater);
    fallMaterial.uniforms.uFoam.value.copy(palette.fallFoam);
    mistMaterial.color.copy(palette.mistTint);
    sourceGlowMat.color.copy(palette.fallFoam);
    fireflyMaterial.opacity = lerp(0.04, 0.95, palette.firefly);
    spiritMaterial.opacity = lerp(0.2, 0.86, palette.spirit);
    foamMaterial.color.copy(palette.fallFoam);

    for (const cloud of clouds) {
      cloud.material.color.copy(palette.mistTint);
      cloud.material.opacity = cloud.userData.baseOpacity * lerp(0.9, 0.72, palette.nightness);
    }

    for (const g of lights.glows) {
      const dm = clamp(lit * 2, 0, 1);
      const nm = clamp((lit - 0.5) * 2, 0, 1);
      g.material.opacity = lit < 0.5 ? lerp(g.day, g.dusk, dm) : lerp(g.dusk, g.night, nm);
    }
    for (const p of lights.points) p.light.intensity = p.base * lerp(0.1, 0.96, lit);
    sourceGlowMat.opacity = lerp(0.08, 0.2, lit);
  }

  function update(elapsed, dt) {
    fallMaterial.uniforms.uTime.value = elapsed;
    foamMaterial.opacity = 0.58 + Math.sin(elapsed * 2.15) * 0.09;
    foams[0].mesh.scale.x = foams[0].base[0] + Math.sin(elapsed * 1.7) * 0.1;
    foams[0].mesh.scale.z = foams[0].base[2] + Math.sin(elapsed * 1.3 + 1) * 0.06;
    foams[1].mesh.scale.x = foams[1].base[0] + Math.sin(elapsed * 1.8 + 0.4) * 0.07;
    foams[2].mesh.scale.x = foams[2].base[0] + Math.sin(elapsed * 1.6 + 2.2) * 0.06;

    for (const item of mistSprites) {
      item.sprite.position.x = item.baseX + Math.sin(elapsed * 0.17 + item.phase) * item.ampX;
      item.sprite.position.y = item.baseY + Math.sin(elapsed * 0.36 + item.phase) * item.ampY;
    }
    mistMaterial.opacity = 0.25 + Math.sin(elapsed * 0.31) * 0.02;
    for (const cloud of clouds) {
      const u = cloud.userData;
      cloud.position.x = u.baseX + Math.sin(elapsed * 0.055 + u.phase) * 0.42;
      cloud.position.y = u.baseY + Math.sin(elapsed * 0.14 + u.phase) * 0.06;
    }
    sourceGlow.scale.x = 1.25 + Math.sin(elapsed * 1.2) * 0.08;

    const pos = fireflyGeometry.attributes.position;
    for (let i = 0; i < fireflyCount; i++) {
      const f = fSeeds[i];
      const t = elapsed * f.speed + f.phase;
      pos.setXYZ(
        i,
        f.x + Math.sin(t) * f.amp + Math.sin(t * 2.1 + f.phase) * 0.08,
        f.y + Math.sin(t * 0.7 + f.phase * 2) * 0.32 + Math.sin(t * 0.23) * f.rise * 1.8,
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
        s.y + Math.sin(t * 0.63 + s.phase) * 0.3,
        s.z + Math.cos(t * 0.7) * s.amp * 0.8,
      );
    }
    spos.needsUpdate = true;

    for (let i = 0; i < leafCount; i++) {
      const it = leafItems[i];
      const t = elapsed * it.speed + it.phase;
      dummy.position.set(
        it.cx + Math.cos(t) * it.orbit,
        it.cy + Math.sin(t * 0.8 + it.tilt) * 0.36,
        it.cz + Math.sin(t) * it.orbit * 0.66,
      );
      dummy.rotation.set(it.rx + Math.sin(t * 1.3) * 0.6, it.ry + t * 0.4, it.rz + Math.cos(t * 0.9) * 0.5);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
    void dt;
  }

  return {
    group,
    model,
    gltf,
    materials,
    bounds,
    size,
    center,
    anchors,
    update,
    applyPalette,
    fallMaterial,
    mistMaterial,
    fireflyMaterial,
    spiritMaterial,
    lights,
  };
}

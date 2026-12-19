import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createMaterials } from './materials.js';
import { createDiorama, MODEL_URL } from './diorama.js';
import { createSky } from './sky.js';
import { createAudio } from './audio.js';
import { clamp, lerp, smoothstep } from './utils.js';
import './style.css';

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

const LORE = {
  house: {
    no: '01',
    en: 'THE LISTENING PAVILION',
    title: '听松阁',
    desc: '玄瓦歇山顶的主阁，背靠一块受灵质浸润的冷青巨石。青蓝瓦垄起伏如山脊，紫檀色门窗藏在檐下；木阶自门前折向平台，与茶亭、长桥相接。檐角的纸灯总在暮色里先亮，替晚归的飞鸟留一线门路。',
  },
  waterfall: {
    no: '02',
    en: 'THE FALLING STAR',
    title: '落星瀑',
    desc: '灵泉从巨石肩头溢出，化作三缕银练，沿苔石落入脚下的碧水。这里没有源头，也不见归处；每一滴落下的水都折着一点星辉，把天光、云影与灯色一并带进浮岛的梦。',
  },
  lantern: {
    no: '03',
    en: 'THE EVERLIGHT',
    title: '长明灯',
    desc: '白玉灯身托着双层金檐，像一座缩小的塔。它不在屋中，也不为照路，只为替此间守着晨昏；当暮色褪尽，灯腹的暖光便与灵质微尘一起浮起，照亮游人未说完的心愿。',
  },
  tree: {
    no: '05',
    en: 'THE SPIRIT TREE',
    title: '栖灵木',
    desc: '栖灵木拔地而起，团簇的新叶层层叠叠，像把风揉成了青玉色的云。枝干从巨石背后斜伸出来，把整座主阁罩在浓荫里；几片叶子被灵质托着，从不急着落地。',
  },
  tea: {
    no: '04',
    en: 'THE HALFWAY PAVILION',
    title: '半山亭',
    desc: '半山亭探身为方台，青瓦小亭只由四柱撑起，檐下足够两三人围案而坐。台上木阶一上一下，连起主阁与云水；这里四面无墙，晨雾、暮风和过路的鸟声都可以随意入座。',
  },
};

const HOTSPOT_ANCHORS = {
  tree: new THREE.Vector3(0.05, 9.15, -0.72),
  waterfall: new THREE.Vector3(-3.34, 4.25, -1.02),
  lantern: new THREE.Vector3(1.92, 3.5, 1.55),
  tea: new THREE.Vector3(-2.22, 3.38, 2.26),
};

// The panorama target deliberately sits left of the sculpture so the
// composition leaves a calm column for the title, as in the reference painting.
const DESKTOP_PRESETS = {
  panorama: { pos: [-1.2, 8.5, 25.2], target: [-3.0, 5.45, 0.2], fov: 36 },
  house: { pos: [-7.0, 11.2, 21.2], target: [0.2, 5.65, 0.4], fov: 35 },
  tea: { pos: [-9.9, 9.6, 21.0], target: [-0.9, 4.5, 0.8], fov: 35 },
  waterfall: { pos: [-12.5, 7.6, 17.5], target: [-1.6, 5.0, -0.3], fov: 35 },
  lantern: { pos: [7.8, 5.9, 15.7], target: [1.0, 4.3, 1.0], fov: 35 },
  tree: { pos: [5.2, 11.4, 20.8], target: [0.0, 8.9, -0.4], fov: 35 },
};

const MOBILE_PRESETS = {
  panorama: { pos: [0.3, 9.2, 47.5], target: [-0.2, 5.3, 0.0], fov: 36 },
  house: { pos: [9.6, 9.0, 40.5], target: [0.3, 2.4, 1.0], fov: 35 },
  tea: { pos: [-5.8, 9.0, 39.5], target: [-0.4, 2.35, 1.0], fov: 35 },
  waterfall: { pos: [-11.5, 8.1, 33.8], target: [-1.2, 2.5, 0.2], fov: 35 },
  lantern: { pos: [8.5, 8.5, 36.5], target: [0.8, 2.5, 1.2], fov: 35 },
  tree: { pos: [6.0, 9.6, 28.0], target: [0.0, 7.2, -0.6], fov: 36 },
};

// ---------------------------------------------------------------------------
// Time-of-day palettes: every keyframe is complete, values are interpolated.
// ---------------------------------------------------------------------------

const BASE = {
  skyTop: '#76bccf',
  skyHorizon: '#e6f2e9',
  skyBottom: '#c5e0d8',
  sunGlow: '#ffe5b2',
  sunCore: '#fff7e4',
  sunOpacity: 0.95,
  sunGlowStrength: 0.66,
  nightness: 0,
  stars: 0,
  cloudTint: '#fffdf5',
  cloudOpacity: 0.58,
  mountainFar: '#aacaca',
  mountainNear: '#89b2a8',
  mountainOpacity: 0.6,
  birdColor: '#3d606c',
  fogColor: '#d7ebe6',
  fogDensity: 0.0058,
  hemiSky: '#dceff0',
  hemiGround: '#829c7a',
  hemiIntensity: 1.15,
  keyColor: '#fff2d6',
  keyIntensity: 3.4,
  keyPos: [-11, 19, 12],
  fillColor: '#b3dbee',
  fillIntensity: 0.8,
  fillPos: [10, 7, 12],
  exposure: 1.03,
  bloomStrength: 0.14,
  bloomThreshold: 0.86,
  bloomRadius: 0.5,
  lantern: 0.02,
  firefly: 0.02,
  spirit: 0.28,
  waterDeep: '#2d7a8d',
  waterShallow: '#70c9c3',
  waterFoam: '#f2fffd',
  fallWater: '#76d8df',
  fallFoam: '#f5fffe',
  mistTint: '#f3fffc',
};

const KEYFRAMES = [
  {
    t: 0.0,
    ...BASE,
    skyTop: '#8fc5c8',
    skyHorizon: '#eef3e7',
    skyBottom: '#cbdcd4',
    sunGlow: '#ffe1ad',
    sunCore: '#fff3d6',
    sunOpacity: 0.9,
    sunGlowStrength: 0.78,
    cloudTint: '#fffaf0',
    cloudOpacity: 0.64,
    mountainFar: '#b5cfca',
    mountainNear: '#98b9b0',
    mountainOpacity: 0.56,
    fogColor: '#d7e9e2',
    fogDensity: 0.0072,
    hemiSky: '#e8f4ef',
    hemiGround: '#7f977b',
    hemiIntensity: 1.2,
    keyColor: '#ffe9c4',
    keyIntensity: 3.0,
    keyPos: [-14, 18, 12],
    fillColor: '#b9deea',
    fillIntensity: 0.75,
    exposure: 1.02,
    bloomStrength: 0.16,
    bloomThreshold: 0.82,
    bloomRadius: 0.55,
    lantern: 0.05,
    firefly: 0.08,
    spirit: 0.32,
    waterDeep: '#2e7a84',
    waterShallow: '#7ccbbf',
    waterFoam: '#f1fff8',
    fallWater: '#7bd5d4',
    fallFoam: '#f4fffb',
    mistTint: '#f7fff9',
  },
  { t: 0.24, ...BASE },
  {
    t: 0.5,
    ...BASE,
    skyTop: '#5c7896',
    skyHorizon: '#fac08c',
    skyBottom: '#c88c80',
    sunGlow: '#ffae6e',
    sunCore: '#ffe2a8',
    sunOpacity: 0.96,
    sunGlowStrength: 1.0,
    nightness: 0.22,
    stars: 0.12,
    cloudTint: '#ffe2cc',
    cloudOpacity: 0.68,
    mountainFar: '#8e8fae',
    mountainNear: '#696f8f',
    mountainOpacity: 0.58,
    birdColor: '#524d68',
    fogColor: '#ddb7a4',
    fogDensity: 0.0068,
    hemiSky: '#b6b9d6',
    hemiGround: '#6f7068',
    hemiIntensity: 0.85,
    keyColor: '#ffb675',
    keyIntensity: 2.3,
    keyPos: [15, 10, 6],
    fillColor: '#7d9bc5',
    fillIntensity: 0.5,
    fillPos: [-10, 8, 10],
    exposure: 0.98,
    bloomStrength: 0.34,
    bloomThreshold: 0.78,
    bloomRadius: 0.62,
    lantern: 0.66,
    firefly: 0.72,
    spirit: 0.62,
    waterDeep: '#345a75',
    waterShallow: '#d69a8e',
    waterFoam: '#ffe9d2',
    fallWater: '#e7b7a3',
    fallFoam: '#fff1dc',
    mistTint: '#ffe8d7',
  },
  {
    t: 0.74,
    ...BASE,
    skyTop: '#1e3357',
    skyHorizon: '#6f5d86',
    skyBottom: '#353b62',
    sunGlow: '#ffb084',
    sunCore: '#ffd3a1',
    sunOpacity: 0.45,
    sunGlowStrength: 0.45,
    nightness: 0.65,
    stars: 0.5,
    cloudTint: '#a69abf',
    cloudOpacity: 0.42,
    mountainFar: '#3d4f78',
    mountainNear: '#293d63',
    mountainOpacity: 0.5,
    birdColor: '#6d759b',
    fogColor: '#3b4769',
    fogDensity: 0.0068,
    hemiSky: '#6b7db6',
    hemiGround: '#2d3a4e',
    hemiIntensity: 0.64,
    keyColor: '#ffbf95',
    keyIntensity: 1.3,
    keyPos: [14, 9, 1],
    fillColor: '#7292c8',
    fillIntensity: 0.42,
    fillPos: [-10, 8, 10],
    exposure: 1.0,
    bloomStrength: 0.42,
    bloomThreshold: 0.74,
    bloomRadius: 0.7,
    lantern: 1.0,
    firefly: 0.92,
    spirit: 0.8,
    waterDeep: '#243e62',
    waterShallow: '#806c8e',
    waterFoam: '#d9c8df',
    fallWater: '#95b7d3',
    fallFoam: '#e0eef8',
    mistTint: '#b6bdd8',
  },
  {
    t: 1.0,
    ...BASE,
    skyTop: '#071225',
    skyHorizon: '#1d3651',
    skyBottom: '#102538',
    sunGlow: '#a7c3ff',
    sunCore: '#e6f0ff',
    sunOpacity: 0.88,
    sunGlowStrength: 0.35,
    nightness: 1.0,
    stars: 1,
    cloudTint: '#8ea4c7',
    cloudOpacity: 0.34,
    mountainFar: '#213b5a',
    mountainNear: '#112b45',
    mountainOpacity: 0.58,
    birdColor: '#8da3c0',
    fogColor: '#152c44',
    fogDensity: 0.0068,
    hemiSky: '#6288bd',
    hemiGround: '#1c3146',
    hemiIntensity: 0.52,
    keyColor: '#a7c4ff',
    keyIntensity: 1.65,
    keyPos: [9, 18, 10],
    fillColor: '#4e78aa',
    fillIntensity: 0.45,
    fillPos: [-10, 8, 10],
    exposure: 1.05,
    bloomStrength: 0.46,
    bloomThreshold: 0.72,
    bloomRadius: 0.7,
    lantern: 1.0,
    firefly: 1.0,
    spirit: 0.95,
    waterDeep: '#0f2e4a',
    waterShallow: '#2c5f7e',
    waterFoam: '#a7d7e4',
    fallWater: '#78b6db',
    fallFoam: '#e1f3ff',
    mistTint: '#8caac7',
  },
];

const COLOR_KEYS = new Set([
  'skyTop', 'skyHorizon', 'skyBottom', 'sunGlow', 'sunCore', 'cloudTint', 'mountainFar', 'mountainNear',
  'birdColor', 'fogColor', 'hemiSky', 'hemiGround', 'keyColor', 'fillColor', 'waterDeep', 'waterShallow',
  'waterFoam', 'fallWater', 'fallFoam', 'mistTint',
]);
const VECTOR_KEYS = new Set(['keyPos', 'fillPos']);

function samplePalette(t) {
  let a = KEYFRAMES[0];
  let b = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (t >= KEYFRAMES[i].t && t <= KEYFRAMES[i + 1].t) {
      a = KEYFRAMES[i];
      b = KEYFRAMES[i + 1];
      break;
    }
  }
  const raw = (t - a.t) / Math.max(0.0001, b.t - a.t);
  const u = smoothstep(0, 1, raw);
  const out = {};
  for (const key of Object.keys(BASE)) {
    if (COLOR_KEYS.has(key)) {
      out[key] = new THREE.Color(a[key]).lerp(new THREE.Color(b[key]), u);
    } else if (VECTOR_KEYS.has(key)) {
      out[key] = [lerp(a[key][0], b[key][0], u), lerp(a[key][1], b[key][1], u), lerp(a[key][2], b[key][2], u)];
    } else {
      out[key] = lerp(a[key], b[key], u);
    }
  }
  return out;
}

function timeMeta(t) {
  const phase = t < 0.36 ? 'morning' : t < 0.78 ? 'dusk' : 'night';
  let name = '晨雾';
  let en = 'MORNING MIST';
  if (t >= 0.11 && t < 0.38) {
    name = '晴昼';
    en = 'CLEAR MORNING';
  } else if (t >= 0.38 && t < 0.63) {
    name = '暮色';
    en = 'GOLDEN DUSK';
  } else if (t >= 0.63 && t < 0.86) {
    name = '浮灯';
    en = 'BLUE HOUR';
  } else if (t >= 0.86) {
    name = '长夜';
    en = 'SPIRIT NIGHT';
  }
  return { phase, name, en };
}

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const canvas = $('world');
const app = $('app');
const loader = $('loader');
const loaderProgress = $('loader-progress');
const loaderNote = $('loader-note');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function setLoader(progress, note) {
  if (loaderProgress) loaderProgress.style.width = `${progress}%`;
  if (note && loaderNote) loaderNote.textContent = note;
}

function fmtHotspotLabel(view) {
  return view;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
  } catch (error) {
    showFallback(error);
    return;
  }

  if (!renderer.capabilities.isWebGL2) {
    showFallback(new Error('WebGL 2 is required'));
    return;
  }

  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;

    const wrap = $('scene-wrap');
    const scene = new THREE.Scene();
    scene.name = 'infinite-spirit-realm';
    scene.fog = new THREE.FogExp2('#d7ebe6', 0.0058);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.9;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 360);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.52;
    controls.zoomSpeed = 0.68;
    controls.panSpeed = 0.62;
    controls.screenSpacePanning = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 64;
    controls.minPolarAngle = 0.28;
    controls.maxPolarAngle = 1.58;
    controls.autoRotateSpeed = 0.34;
    controls.target.set(-3.0, 5.4, 0.2);

    // --- lights -------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight('#dceff0', '#829c7a', 0.64);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff2d6', 1.75);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0007;
    keyLight.shadow.normalBias = 0.035;
    keyLight.target.position.set(-0.3, 3.6, 0.0);
    scene.add(keyLight, keyLight.target);

    const fillLight = new THREE.DirectionalLight('#b3dbee', 0.46);
    fillLight.position.set(10, 7, 12);
    fillLight.target.position.set(0, 3.2, 0);
    scene.add(fillLight, fillLight.target);

    // --- build the world -----------------------------------------------------
    setLoader(18, '一树 · 一阁 · 一灯 · 一世界');
    await nextFrame();

    setLoader(32, '研墨敷彩，铺开天光…');
    await nextFrame();
    const M = createMaterials();

    setLoader(42, '读取灵质模型，唤醒山石草木…');
    await nextFrame();
    const diorama = await createDiorama(scene, M, {
      onProgress: (progress) => {
        setLoader(42 + progress * 36, '读取灵质模型，唤醒山石草木…');
      },
    });

    setLoader(84, '铺开云海与天光…');
    await nextFrame();
    const sky = createSky(scene, M);

    // --- post processing -----------------------------------------------------
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(wrap.clientWidth, wrap.clientHeight), 0.16, 0.55, 0.84);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // --- state ---------------------------------------------------------------
    const state = {
      time: 0.06,
      timeAnim: null,
      activeView: 'panorama',
      tourEnabled: !prefersReducedMotion,
      sound: false,
      showLabels: false,
      userMoved: false,
      tween: null,
      elapsed: 0,
      fps: 0,
      ready: false,
    };
    let palette = samplePalette(state.time);
    let hotspotRaf = 0;
    const audio = createAudio();

    function isPhoneLayout() {
      const w = wrap.clientWidth || window.innerWidth;
      const h = wrap.clientHeight || window.innerHeight;
      return w / Math.max(1, h) < 0.9;
    }

    function presetFor(name) {
      const w = wrap.clientWidth || window.innerWidth;
      const h = wrap.clientHeight || window.innerHeight;
      const aspect = w / Math.max(1, h);
      let base;
      let scale = 1;
      if (isPhoneLayout()) {
        base = MOBILE_PRESETS[name] || MOBILE_PRESETS.panorama;
        // Portrait tablets have spare horizontal room: bring the island closer
        // while leaving the stacked title area clear.
        if (aspect > 0.58 && aspect <= 0.82) scale = clamp(0.62 / aspect, 0.76, 1);
      } else {
        base = DESKTOP_PRESETS[name] || DESKTOP_PRESETS.panorama;
        scale = aspect < 1.35 ? clamp(1.35 / aspect, 1, 1.24) : 1;
      }
      if (scale === 1) return base;
      return {
        pos: [
          base.target[0] + (base.pos[0] - base.target[0]) * scale,
          base.target[1] + (base.pos[1] - base.target[1]) * scale,
          base.target[2] + (base.pos[2] - base.target[2]) * scale,
        ],
        target: [...base.target],
        fov: base.fov,
      };
    }

    function applyPresetInstant(name) {
      const p = presetFor(name);
      camera.position.set(...p.pos);
      controls.target.set(...p.target);
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(controls.target);
    }

    function resize() {
      const w = Math.max(1, wrap.clientWidth || window.innerWidth);
      const h = Math.max(1, wrap.clientHeight || window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      updateHotspots();
    }

    // --- atmosphere application ---------------------------------------------
    function applyTime(t) {
      palette = samplePalette(t);
      sky.applyPalette(palette);

      scene.fog.color.copy(palette.fogColor);
      scene.fog.density = palette.fogDensity;

      hemiLight.color.copy(palette.hemiSky);
      hemiLight.groundColor.copy(palette.hemiGround);
      hemiLight.intensity = palette.hemiIntensity * 0.56;

      keyLight.color.copy(palette.keyColor);
      keyLight.intensity = palette.keyIntensity * 0.56;
      keyLight.position.set(...palette.keyPos);
      fillLight.color.copy(palette.fillColor);
      fillLight.intensity = palette.fillIntensity * 0.58;
      fillLight.position.set(...palette.fillPos);

      renderer.toneMappingExposure = palette.exposure;
      bloomPass.strength = palette.bloomStrength * 0.54;
      bloomPass.threshold = clamp(palette.bloomThreshold + 0.06, 0, 1);
      bloomPass.radius = palette.bloomRadius;

      // the GLB sculpture: spirit fall, mist, night lanterns and drifting motes
      diorama.applyPalette(palette);

      // keep the canvas backdrop in step for overscroll / slow frames
      app.dataset.phase = timeMeta(t).phase;
    }

    // --- time UI --------------------------------------------------------------
    const timeRange = $('time-range');
    const timeFill = $('time-fill');
    const timeName = $('time-name');
    const timeEn = $('time-en');
    const timeChips = Array.from(document.querySelectorAll('.time-chip'));

    function syncTimeUI() {
      const meta = timeMeta(state.time);
      if (timeRange && document.activeElement !== timeRange) timeRange.value = String(state.time);
      if (timeFill) timeFill.style.width = `${state.time * 100}%`;
      if (timeName) timeName.textContent = meta.name;
      if (timeEn) timeEn.textContent = meta.en;
      if (timeRange) timeRange.setAttribute('aria-valuetext', `${meta.name} ${meta.en}`);
      const nearest = state.time < 0.25 ? 0 : state.time < 0.75 ? 0.5 : 1;
      for (const chip of timeChips) {
        const value = parseFloat(chip.dataset.time);
        chip.classList.toggle('is-active', Math.abs(value - nearest) < 0.001 && Math.abs(state.time - value) < 0.075);
      }
    }

    function setTime(t, animate = false) {
      const target = clamp(t, 0, 1);
      if (animate) {
        state.timeAnim = { from: state.time, to: target, t: 0, duration: 1.55 };
      } else {
        state.timeAnim = null;
        state.time = target;
        applyTime(state.time);
        syncTimeUI();
      }
    }

    // --- view / lore / hotspot UI ---------------------------------------------
    const viewButtons = Array.from(document.querySelectorAll('.view-btn'));
    const hotspotButtons = Array.from(document.querySelectorAll('.hotspot'));
    const loreCard = $('lore-card');
    const loreIndex = $('lore-index');
    const loreEn = $('lore-en');
    const loreTitle = $('lore-title');
    const loreDesc = $('lore-desc');
    const tourBtn = $('tour-btn');
    const soundBtn = $('sound-btn');
    const labelsBtn = $('labels-btn');
    const heroPanel = document.querySelector('.hero');
    const tmpV = new THREE.Vector3();

    function syncTourUI() {
      if (!tourBtn) return;
      tourBtn.classList.toggle('is-on', state.tourEnabled);
      tourBtn.setAttribute('aria-pressed', String(state.tourEnabled));
      const label = tourBtn.querySelector('span');
      if (label) label.textContent = state.tourEnabled ? '自动巡游' : '开始巡游';
      tourBtn.title = state.tourEnabled ? '暂停自动慢速环绕 (T)' : '开始自动慢游 (T)';
    }

    function syncSoundUI() {
      if (!soundBtn) return;
      soundBtn.classList.toggle('is-on', state.sound);
      soundBtn.setAttribute('aria-pressed', String(state.sound));
      soundBtn.title = state.sound ? '关闭山间声景' : '开启山间声景';
    }

    function syncLabelsUI() {
      app.classList.toggle('show-labels', state.showLabels);
      if (!labelsBtn) return;
      labelsBtn.classList.toggle('is-on', state.showLabels);
      labelsBtn.setAttribute('aria-pressed', String(state.showLabels));
      labelsBtn.setAttribute('aria-label', state.showLabels ? '隐藏场景标注' : '显示场景标注');
      labelsBtn.title = state.showLabels ? '隐藏场景标注 (L)' : '显示场景标注 (L)';
    }

    function toggleLabels() {
      state.showLabels = !state.showLabels;
      syncLabelsUI();
    }

    function syncLore(view) {
      const entry = LORE[view];
      if (!entry) {
        loreCard.classList.remove('is-visible');
        loreCard.setAttribute('aria-hidden', 'true');
        return;
      }
      loreIndex.textContent = entry.no;
      loreEn.textContent = entry.en;
      loreTitle.textContent = entry.title;
      loreDesc.textContent = entry.desc;
      loreCard.classList.add('is-visible');
      loreCard.setAttribute('aria-hidden', 'false');
    }

    function syncViewUI() {
      app.dataset.view = state.activeView;
      if (heroPanel) heroPanel.setAttribute('aria-hidden', String(state.activeView !== 'panorama'));
      for (const btn of viewButtons) {
        const on = btn.dataset.view === state.activeView;
        btn.classList.toggle('is-active', on);
        if (on) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
      }
      syncLore(state.activeView);
      updateHotspots();
    }

    function updateHotspots() {
      const w = wrap.clientWidth || window.innerWidth;
      const h = wrap.clientHeight || window.innerHeight;
      const mobile = isPhoneLayout();
      const minX = mobile ? -0.82 : -0.92;
      const maxX = mobile ? 0.7 : 0.9;
      const minY = mobile ? -0.6 : -0.7;
      const maxY = mobile ? 0.68 : 0.75;
      for (const btn of hotspotButtons) {
        const view = btn.dataset.view;
        const anchor = HOTSPOT_ANCHORS[view];
        if (!anchor) continue;
        tmpV.copy(anchor).project(camera);
        const visible = tmpV.z > -1 && tmpV.z < 1 && tmpV.x > minX && tmpV.x < maxX && tmpV.y > minY && tmpV.y < maxY;
        btn.classList.toggle('is-offscreen', !visible);
        const active = state.activeView === view;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-expanded', String(active && Boolean(LORE[view])));
        if (visible) {
          btn.style.setProperty('--x', `${(tmpV.x * 0.5 + 0.5) * w}px`);
          btn.style.setProperty('--y', `${(-tmpV.y * 0.5 + 0.5) * h}px`);
        }
      }
    }
    void fmtHotspotLabel;

    // Apply the opening composition once every const used by the UI helpers
    // has been initialized.
    applyPresetInstant('panorama');
    resize();
    sky.setView('panorama');

    function startTween(name, instant = false) {
      const p = presetFor(name);
      if (instant || prefersReducedMotion) {
        state.tween = null;
        applyPresetInstant(name);
        return;
      }
      state.tween = {
        name,
        t: 0,
        duration: 1.65,
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(...p.pos),
        fromTarget: controls.target.clone(),
        toTarget: new THREE.Vector3(...p.target),
        fromFov: camera.fov,
        toFov: p.fov,
      };
    }

    function goToView(name, opts = {}) {
      if (!DESKTOP_PRESETS[name]) return;
      const { instant = false, keepTour = false, origin = 'button' } = opts;
      state.activeView = name;
      state.userMoved = false;
      if (!keepTour) {
        state.tourEnabled = false;
        controls.autoRotate = false;
        syncTourUI();
      }
      sky.setView(name);
      syncViewUI();
      startTween(name, instant);
      void origin;
    }

    function toggleTour() {
      if (!state.tourEnabled) {
        state.tourEnabled = true;
        if (state.activeView !== 'panorama') {
          goToView('panorama', { keepTour: true, origin: 'tour' });
        }
        controls.autoRotate = true;
        syncTourUI();
      } else {
        state.tourEnabled = false;
        controls.autoRotate = false;
        syncTourUI();
      }
    }

    function cancelTweenForUser() {
      if (state.tween) state.tween = null;
      state.userMoved = true;
      if (state.tourEnabled) {
        state.tourEnabled = false;
        controls.autoRotate = false;
        syncTourUI();
      }
    }

    controls.addEventListener('start', cancelTweenForUser);

    for (const btn of viewButtons) {
      btn.addEventListener('click', () => goToView(btn.dataset.view, { instant: false, origin: 'dock' }));
    }
    for (const btn of hotspotButtons) {
      btn.addEventListener('click', () => goToView(btn.dataset.view, { instant: false, origin: 'hotspot' }));
    }
    const loreClose = $('lore-close');
    if (loreClose) loreClose.addEventListener('click', () => goToView('panorama', { instant: false, origin: 'lore' }));
    if (tourBtn) tourBtn.addEventListener('click', toggleTour);
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        const on = audio.toggle();
        state.sound = on;
        syncSoundUI();
      });
    }
    if (labelsBtn) labelsBtn.addEventListener('click', toggleLabels);
    if (timeRange) {
      timeRange.addEventListener('input', () => {
        setTime(parseFloat(timeRange.value), false);
      });
    }
    for (const chip of timeChips) {
      chip.addEventListener('click', () => setTime(parseFloat(chip.dataset.time), true));
    }

    window.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (isTyping) return;
      if (event.key === 't' || event.key === 'T') {
        toggleTour();
      } else if (event.key === 'l' || event.key === 'L') {
        toggleLabels();
      } else if (event.key === 'Escape') {
        if (state.activeView !== 'panorama') goToView('panorama', { origin: 'key' });
      } else if (/^[1-6]$/.test(event.key)) {
        const names = ['panorama', 'house', 'tea', 'waterfall', 'lantern', 'tree'];
        goToView(names[Number(event.key) - 1], { origin: 'key' });
      }
    });

    window.addEventListener('resize', () => {
      const prevPhone = resize.prevPhone;
      const nowPhone = isPhoneLayout();
      resize();
      if (prevPhone !== undefined && prevPhone !== nowPhone) {
        state.userMoved = false;
        startTween(state.activeView, true);
        sky.setView(state.activeView);
      } else if (!state.userMoved && !state.tween) {
        applyPresetInstant(state.activeView);
      }
      resize.prevPhone = nowPhone;
    });
    resize.prevPhone = isPhoneLayout();

    document.addEventListener('visibilitychange', () => {
      lastFrame = performance.now();
    });

    // --- compile + initial frame ---------------------------------------------
    setLoader(92, '引灵入画，凝形中…');
    await nextFrame();
    applyTime(state.time);
    syncTimeUI();
    syncTourUI();
    syncSoundUI();
    syncLabelsUI();
    syncViewUI();
    controls.update();

    try {
      if (typeof renderer.compileAsync === 'function') {
        await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 4000))]);
      } else {
        renderer.compile(scene, camera);
      }
    } catch (compileError) {
      console.warn('[spirit-realm] compileAsync skipped:', compileError);
    }
    composer.render();
    setLoader(100, '灵质已成');
    await nextFrame();
    await nextFrame();
    await new Promise((r) => setTimeout(r, 260));

    loader.classList.add('is-done');
    app.classList.remove('is-loading');
    state.ready = true;
    window.__spiritReady = true;

    // --- main loop ------------------------------------------------------------
    let lastFrame = performance.now();
    const clock = new THREE.Clock();
    let hotspotTick = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      const elapsed = clock.getElapsedTime();
      state.elapsed = elapsed;

      // time-of-day tween
      if (state.timeAnim) {
        const a = state.timeAnim;
        a.t += dt;
        const u = clamp(a.t / a.duration, 0, 1);
        state.time = lerp(a.from, a.to, smoothstep(0, 1, u));
        if (u >= 1) {
          state.time = a.to;
          state.timeAnim = null;
        }
        if (timeRange) timeRange.value = String(state.time);
        applyTime(state.time);
        syncTimeUI();
      }

      // camera tween
      if (state.tween) {
        const tw = state.tween;
        tw.t = Math.min(1, tw.t + dt / tw.duration);
        const u = tw.t < 0.5 ? 4 * tw.t * tw.t * tw.t : 1 - Math.pow(-2 * tw.t + 2, 3) / 2;
        camera.position.lerpVectors(tw.fromPos, tw.toPos, u);
        controls.target.lerpVectors(tw.fromTarget, tw.toTarget, u);
        camera.fov = lerp(tw.fromFov, tw.toFov, u);
        camera.updateProjectionMatrix();
        camera.lookAt(controls.target);
        if (tw.t >= 1) {
          state.tween = null;
        }
      } else {
        controls.autoRotate = state.tourEnabled;
        controls.update(dt);
        controls.target.x = clamp(controls.target.x, -8, 8);
        controls.target.y = clamp(controls.target.y, 1, 11.5);
        controls.target.z = clamp(controls.target.z, -8, 8);
      }
      camera.updateMatrixWorld();

      diorama.update(elapsed, dt);
      sky.update(elapsed, dt);
      audio.update(dt, palette.nightness);

      hotspotTick += dt;
      if (hotspotTick > 1 / 30) {
        hotspotTick = 0;
        updateHotspots();
      }

      composer.render(dt);

      fpsAccum += dt;
      fpsFrames += 1;
      if (fpsAccum >= 0.75) {
        state.fps = fpsFrames / fpsAccum;
        fpsAccum = 0;
        fpsFrames = 0;
      }

      requestAnimationFrame(frame);
    }

    // Debug / automation handle kept intentionally small and documented.
    window.__spiritRealm = {
      scene,
      camera,
      renderer,
      composer,
      bloomPass,
      controls,
      sky,
      diorama,
      envTexture,
      modelUrl: MODEL_URL,
      materials: M,
      audio,
      state,
      get palette() {
        return palette;
      },
      presets: DESKTOP_PRESETS,
      goToView,
      setTime,
      toggleTour,
      updateHotspots,
      projectPoint(point) {
        const rect = canvas.getBoundingClientRect();
        const v = new THREE.Vector3(...point).project(camera);
        return { x: (v.x * 0.5 + 0.5) * rect.width, y: (-v.y * 0.5 + 0.5) * rect.height, ndc: v.toArray() };
      },
      raycast(x, y) {
        const rect = canvas.getBoundingClientRect();
        tmpV.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1, 0.5).unproject(camera);
        const ray = new THREE.Raycaster(camera.position, tmpV.clone().sub(camera.position).normalize());
        const hits = ray.intersectObject(diorama.model, true);
        return hits.length ? { point: hits[0].point.toArray(), distance: hits[0].distance } : null;
      },
      setTourEnabled(value) {
        state.tourEnabled = Boolean(value);
        controls.autoRotate = state.tourEnabled;
        syncTourUI();
      },
    };

    requestAnimationFrame((now) => {
      lastFrame = now;
      requestAnimationFrame(frame);
    });
  } catch (error) {
    console.error('[spirit-realm] boot failed', error);
    showFallback(error);
  }
}

function showFallback(error) {
  console.error('[spirit-realm]', error);
  window.__spiritError = String(error && error.message ? error.message : error);
  window.__spiritReady = false;
  const fb = $('fallback');
  const msg = $('fallback-msg');
  if (msg) msg.textContent = '场景未能顺利凝形。请刷新重试，或使用已开启硬件加速的 Chrome / Edge / Firefox。';
  if (fb) fb.hidden = false;
  const ld = $('loader');
  if (ld) ld.classList.add('is-done');
  const root = $('app');
  if (root) root.classList.remove('is-loading');
}

boot();

import * as THREE from 'three';
import { makeCanvasTexture, mulberry32 } from './utils.js';

function makeWoodTexture(base, grain, dark, seed = 1, repeat = true) {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rng = mulberry32(seed);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      const wash = ctx.createLinearGradient(0, 0, w, h);
      wash.addColorStop(0, 'rgba(255,255,255,0.08)');
      wash.addColorStop(0.5, 'rgba(0,0,0,0)');
      wash.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 86; i++) {
        const y = rng() * h;
        const amp = 1.2 + rng() * 3.4;
        const phase = rng() * Math.PI * 2;
        ctx.beginPath();
        for (let x = -10; x <= w + 10; x += 9) {
          const yy = y + Math.sin(x * 0.034 + phase) * amp + Math.sin(x * 0.013 + phase * 2) * amp * 0.7;
          if (x === -10) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        const alpha = 0.07 + rng() * 0.17;
        ctx.strokeStyle = rng() > 0.35 ? hexToRgba(grain, alpha) : hexToRgba(dark, alpha * 0.8);
        ctx.lineWidth = 0.6 + rng() * 1.8;
        ctx.stroke();
      }

      for (let k = 0; k < 3; k++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.save();
        ctx.translate(x, y);
        ctx.strokeStyle = hexToRgba(dark, 0.26);
        ctx.lineWidth = 1.3;
        for (let r = 2; r < 11; r += 3) {
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.9, r, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      const edge = ctx.createLinearGradient(0, 0, 0, h);
      edge.addColorStop(0, 'rgba(0,0,0,0.1)');
      edge.addColorStop(0.5, 'rgba(0,0,0,0)');
      edge.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, w, h);
    },
    { wrap: repeat, repeat: [1, 1] },
  );
}

function hexToRgba(hex, alpha) {
  const c = new THREE.Color(hex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Legacy-style hex → rgba in sRGB space for canvas drawing. */
function rgba(hex, alpha) {
  const value = hex.replace('#', '');
  const num = parseInt(value, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function makeShojiTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(9182);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f4dda7');
    bg.addColorStop(0.55, '#f7e7be');
    bg.addColorStop(1, '#e9cc95');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,250,225,0.24)' : 'rgba(140,100,55,0.1)';
      ctx.lineWidth = 0.5 + rng();
      const x = rng() * w;
      const y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng() * 25 - 8, y + rng() * 12 - 6);
      ctx.stroke();
    }
    // Fiber clouds from mulberry paper.
    for (let i = 0; i < 18; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 22 + rng() * 42;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,247,220,0.13)');
      g.addColorStop(1, 'rgba(255,247,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(95,58,25,0.18)');
    shade.addColorStop(0.15, 'rgba(95,58,25,0)');
    shade.addColorStop(0.84, 'rgba(95,58,25,0)');
    shade.addColorStop(1, 'rgba(95,58,25,0.17)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeLanternTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#e8ba7d');
    bg.addColorStop(0.16, '#f9e3bb');
    bg.addColorStop(0.5, '#fff3d5');
    bg.addColorStop(0.84, '#f9e3bb');
    bg.addColorStop(1, '#dfae72');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical paper ribs.
    for (let i = 0; i < 28; i++) {
      const x = (i / 28) * w + 3;
      ctx.strokeStyle = i % 2 ? 'rgba(141,90,41,0.18)' : 'rgba(255,250,231,0.22)';
      ctx.lineWidth = i % 2 ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, h - 18);
      ctx.stroke();
    }
    // Soft mottled paper stains.
    const rng = mulberry32(4521);
    for (let i = 0; i < 42; i++) {
      const x = rng() * w;
      const y = 30 + rng() * (h - 60);
      const r = 18 + rng() * 62;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(255,252,240,0.16)' : 'rgba(139,84,35,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Horizontal warm bands give the cylinder a hand-made volume.
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(76,38,12,0.28)');
    side.addColorStop(0.14, 'rgba(76,38,12,0.02)');
    side.addColorStop(0.45, 'rgba(255,252,230,0.12)');
    side.addColorStop(0.8, 'rgba(76,38,12,0.02)');
    side.addColorStop(1, 'rgba(76,38,12,0.26)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeEmblemTexture() {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2 + 6);
      ctx.rotate(-0.06);

      // An incomplete vermilion brush halo.
      for (let pass = 0; pass < 7; pass++) {
        const radius = 208 + Math.sin(pass * 1.7) * 5;
        ctx.beginPath();
        ctx.strokeStyle = rgba('#be4d30', 0.13 + pass * 0.015);
        ctx.lineCap = 'round';
        ctx.lineWidth = 9 + (pass % 3) * 5;
        ctx.arc(0, 0, radius, -1.05 + pass * 0.012, 3.45 - pass * 0.028);
        ctx.stroke();
      }

      // Main stylised spirit leaf.
      const leaf = new Path2D();
      leaf.moveTo(0, 154);
      leaf.bezierCurveTo(-92, 102, -139, 8, -77, -90);
      leaf.bezierCurveTo(-32, -140, 44, -153, 86, -116);
      leaf.bezierCurveTo(137, -59, 104, 68, 0, 154);
      const grad = ctx.createLinearGradient(-100, -120, 80, 140);
      grad.addColorStop(0, '#d86b3e');
      grad.addColorStop(0.55, '#cb5735');
      grad.addColorStop(1, '#a83e2b');
      ctx.fillStyle = grad;
      ctx.fill(leaf);

      // Negative-space veins painted in paper cream.
      ctx.strokeStyle = 'rgba(255,238,206,0.94)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(0, 121);
      ctx.bezierCurveTo(20, 64, 36, 10, 52, -64);
      ctx.stroke();
      ctx.lineWidth = 8;
      const branches = [
        [10, 58, -58, 16],
        [4, 54, 78, 4],
        [19, 22, -52, -32],
        [15, 18, 86, -42],
        [29, -14, -32, -68],
        [32, -18, 80, -72],
        [42, -48, -4, -98],
      ];
      for (const [x0, y0, x1, y1] of branches) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x1) / 2 + 8, (y0 + y1) / 2 - 10, x1, y1);
        ctx.stroke();
      }

      // Two small falling embers.
      ctx.fillStyle = '#c65a37';
      ctx.beginPath();
      ctx.ellipse(115, 100, 14, 26, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(151, 48, 8, 15, 0.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Dry-brush flecks at the edge, kept subtle.
      const rng = mulberry32(8);
      for (let i = 0; i < 46; i++) {
        const a = rng() * Math.PI * 2;
        const r = 207 + rng() * 10;
        ctx.fillStyle = rgba('#c25a38', 0.12 + rng() * 0.15);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r + w / 2, Math.sin(a) * r + h / 2, 2 + rng() * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { anisotropy: 8 },
  );
}

function makeCloudTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(42425);
    const puffs = [];
    for (let i = 0; i < 27; i++) {
      const x = 72 + rng() * (w - 144);
      const spread = 1 - Math.pow(Math.abs(x - w / 2) / (w / 2), 2);
      const y = h * 0.58 + (rng() - 0.5) * h * 0.32 * spread;
      const r = (26 + rng() * 70) * (0.55 + spread * 0.66);
      puffs.push({ x, y, r });
    }
    puffs.sort((a, b) => b.r - a.r);
    for (const puff of puffs) {
      const g = ctx.createRadialGradient(puff.x, puff.y, 0, puff.x, puff.y, puff.r);
      g.addColorStop(0, 'rgba(255,255,255,0.24)');
      g.addColorStop(0.46, 'rgba(255,255,255,0.15)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.035)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(puff.x - puff.r, puff.y - puff.r, puff.r * 2, puff.r * 2);
    }
    // Flatten the lower edge into a drifting mist bank.
    ctx.globalCompositeOperation = 'destination-out';
    const bottom = ctx.createLinearGradient(0, h * 0.64, 0, h);
    bottom.addColorStop(0, 'rgba(0,0,0,0)');
    bottom.addColorStop(0.7, 'rgba(0,0,0,0.55)');
    bottom.addColorStop(1, 'rgba(0,0,0,0.96)');
    ctx.fillStyle = bottom;
    ctx.fillRect(0, h * 0.64, w, h * 0.36);
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.26);
    top.addColorStop(0, 'rgba(0,0,0,1)');
    top.addColorStop(0.55, 'rgba(0,0,0,0.7)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h * 0.26);
    const left = ctx.createLinearGradient(0, 0, w * 0.18, 0);
    left.addColorStop(0, 'rgba(0,0,0,1)');
    left.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = left;
    ctx.fillRect(0, 0, w * 0.18, h);
    const right = ctx.createLinearGradient(w, 0, w * 0.82, 0);
    right.addColorStop(0, 'rgba(0,0,0,1)');
    right.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = right;
    ctx.fillRect(w * 0.82, 0, w * 0.18, h);
    ctx.globalCompositeOperation = 'source-over';
  });
}

function makeGlowTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.32, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.11)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeSunTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.99)');
    g.addColorStop(0.52, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.64, 'rgba(255,255,255,0.28)');
    g.addColorStop(0.82, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeMistTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(555);
    for (let i = 0; i < 12; i++) {
      const x = w * (0.25 + rng() * 0.5);
      const y = h * (0.3 + rng() * 0.4);
      const r = 34 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.2)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

export function createMaterials() {
  const deckTexture = makeWoodTexture('#8f6847', '#4d3222', '#2c1b13', 3);
  const darkTexture = makeWoodTexture('#4c372d', '#261813', '#160f0c', 17);
  const lightTexture = makeWoodTexture('#ab8058', '#6b4a32', '#3b2b20', 29);

  const deck = new THREE.MeshStandardMaterial({ map: deckTexture, roughness: 0.88, metalness: 0.0 });
  const deckAlt = new THREE.MeshStandardMaterial({
    map: deckTexture,
    color: '#e6d2b8',
    roughness: 0.9,
    metalness: 0.0,
  });
  const deckDark = new THREE.MeshStandardMaterial({
    map: deckTexture,
    color: '#bda48c',
    roughness: 0.92,
    metalness: 0.0,
  });
  const woodDark = new THREE.MeshStandardMaterial({ map: darkTexture, roughness: 0.86, metalness: 0.0 });
  const woodLight = new THREE.MeshStandardMaterial({ map: lightTexture, roughness: 0.86, metalness: 0.0 });
  const woodRed = new THREE.MeshStandardMaterial({ map: darkTexture, color: '#be806d', roughness: 0.84 });
  const woodBlack = new THREE.MeshStandardMaterial({ color: '#261e1d', roughness: 0.88 });

  const plaster = new THREE.MeshStandardMaterial({ color: '#d7c7a4', roughness: 0.95 });
  const plasterWarm = new THREE.MeshStandardMaterial({ color: '#e4d2ad', roughness: 0.95 });
  const plasterAccent = new THREE.MeshStandardMaterial({ color: '#9aae9c', roughness: 0.95 });

  const stone = new THREE.MeshStandardMaterial({ color: '#6b7970', roughness: 0.97, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: '#455651', roughness: 0.98, flatShading: true });
  const stoneLight = new THREE.MeshStandardMaterial({ color: '#8b9584', roughness: 0.96, flatShading: true });
  const stoneWarm = new THREE.MeshStandardMaterial({ color: '#877d66', roughness: 0.97, flatShading: true });

  const roof = new THREE.MeshStandardMaterial({
    color: '#263e48',
    roughness: 0.52,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  const roofOld = new THREE.MeshStandardMaterial({
    color: '#314a50',
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const roofRib = new THREE.MeshStandardMaterial({
    color: '#51717a',
    roughness: 0.42,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const roofRibOld = new THREE.MeshStandardMaterial({
    color: '#5c7775',
    roughness: 0.56,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const bronze = new THREE.MeshStandardMaterial({
    color: '#b48c50',
    roughness: 0.4,
    metalness: 0.55,
    flatShading: true,
  });
  const bronzeDark = new THREE.MeshStandardMaterial({
    color: '#6e5634',
    roughness: 0.5,
    metalness: 0.45,
    flatShading: true,
  });
  const iron = new THREE.MeshStandardMaterial({ color: '#2f2d2c', roughness: 0.76, metalness: 0.08 });
  const trimTeal = new THREE.MeshStandardMaterial({ color: '#336259', roughness: 0.82 });
  const trimCream = new THREE.MeshStandardMaterial({ color: '#cdbd93', roughness: 0.86 });
  const vermilion = new THREE.MeshStandardMaterial({ color: '#a84c34', roughness: 0.84 });
  const vermilionDark = new THREE.MeshStandardMaterial({ color: '#76352a', roughness: 0.88 });
  const rope = new THREE.MeshStandardMaterial({ color: '#b99b6b', roughness: 0.98 });
  const paper = new THREE.MeshStandardMaterial({ color: '#f1e5c9', roughness: 0.96, side: THREE.DoubleSide });

  const shojiTexture = makeShojiTexture();
  const shojiWarm = new THREE.MeshStandardMaterial({
    map: shojiTexture,
    emissiveMap: shojiTexture,
    emissive: new THREE.Color('#ffbb6d'),
    emissiveIntensity: 0.65,
    color: '#fff1d2',
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const shojiSoft = new THREE.MeshStandardMaterial({
    map: shojiTexture,
    emissiveMap: shojiTexture,
    emissive: new THREE.Color('#ffc47e'),
    emissiveIntensity: 0.42,
    color: '#f7ecd3',
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const shojiDim = new THREE.MeshStandardMaterial({
    map: shojiTexture,
    emissiveMap: shojiTexture,
    emissive: new THREE.Color('#f4aa5c'),
    emissiveIntensity: 0.26,
    color: '#e3d8bf',
    roughness: 0.94,
    side: THREE.DoubleSide,
  });

  const lanternTexture = makeLanternTexture();
  const lanternPaper = new THREE.MeshStandardMaterial({
    map: lanternTexture,
    emissiveMap: lanternTexture,
    emissive: new THREE.Color('#ffb256'),
    emissiveIntensity: 0.85,
    color: '#fff6e4',
    roughness: 0.86,
    metalness: 0.0,
  });
  const lanternSmall = new THREE.MeshStandardMaterial({
    map: lanternTexture,
    emissiveMap: lanternTexture,
    emissive: new THREE.Color('#ffae5d'),
    emissiveIntensity: 0.9,
    color: '#fff3df',
    roughness: 0.86,
  });
  const stoneLampGlow = new THREE.MeshStandardMaterial({
    color: '#ffe3ab',
    emissive: new THREE.Color('#ffb45c'),
    emissiveIntensity: 0.8,
    roughness: 0.8,
  });

  const emblemTexture = makeEmblemTexture();
  const emblem = new THREE.MeshBasicMaterial({
    map: emblemTexture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const foliage = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    flatShading: true,
  });
  const foliageDeep = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    flatShading: true,
    color: '#c5d4c0',
  });
  const rock = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
  });
  const bamboo = new THREE.MeshStandardMaterial({ color: '#5b8355', roughness: 0.8 });
  const bambooNode = new THREE.MeshStandardMaterial({ color: '#a4b47d', roughness: 0.8 });
  const grass = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, side: THREE.DoubleSide });
  const leaf = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const lily = new THREE.MeshStandardMaterial({
    color: '#5a8f58',
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const lilyLight = new THREE.MeshStandardMaterial({
    color: '#82a966',
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const petal = new THREE.MeshStandardMaterial({
    color: '#f4c2bf',
    roughness: 0.8,
    emissive: new THREE.Color('#ff9a9a'),
    emissiveIntensity: 0.12,
    side: THREE.DoubleSide,
  });
  const petalWhite = new THREE.MeshStandardMaterial({
    color: '#fff3e2',
    roughness: 0.82,
    emissive: new THREE.Color('#ffe0bd'),
    emissiveIntensity: 0.08,
    side: THREE.DoubleSide,
  });
  const flowerCenter = new THREE.MeshStandardMaterial({
    color: '#e6b34f',
    roughness: 0.7,
    emissive: new THREE.Color('#d7993a'),
    emissiveIntensity: 0.16,
  });

  const textures = {
    cloud: makeCloudTexture(),
    glow: makeGlowTexture(),
    sun: makeSunTexture(),
    mist: makeMistTexture(),
  };

  return {
    deck,
    deckAlt,
    deckDark,
    woodDark,
    woodLight,
    woodRed,
    woodBlack,
    plaster,
    plasterWarm,
    plasterAccent,
    stone,
    stoneDark,
    stoneLight,
    stoneWarm,
    roof,
    roofOld,
    roofRib,
    roofRibOld,
    bronze,
    bronzeDark,
    iron,
    trimTeal,
    trimCream,
    vermilion,
    vermilionDark,
    rope,
    paper,
    shojiWarm,
    shojiSoft,
    shojiDim,
    lanternPaper,
    lanternSmall,
    stoneLampGlow,
    emblem,
    foliage,
    foliageDeep,
    rock,
    bamboo,
    bambooNode,
    grass,
    leaf,
    lily,
    lilyLight,
    petal,
    petalWhite,
    flowerCenter,
    textures,
  };
}

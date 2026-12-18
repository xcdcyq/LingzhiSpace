import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('screenshots');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (msg) => { if (msg.type() === 'error') logs.push(`[error] ${msg.text()}`); });
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.stack || err.message}`));
page.on('requestfailed', (req) => logs.push(`[requestfailed] ${req.url()} :: ${req.failure()?.errorText}`));

await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 30000 });
let ready = false;
try {
  await page.waitForFunction(() => window.__spiritReady === true, null, { timeout: 25000 });
  ready = true;
} catch (err) {
  logs.push(`[ready-timeout] ${err.message}`);
}
await page.waitForTimeout(1200);

const state = await page.evaluate(() => {
  const r = window.__spiritRealm;
  const canvas = document.querySelector('#realm-canvas');
  const visible = el => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; };
  return {
    ready: window.__spiritReady,
    title: document.title,
    bodyClass: document.body.className,
    loading: document.querySelector('#loader') ? getComputedStyle(document.querySelector('#loader')).opacity : null,
    canvas: canvas ? { width: canvas.width, height: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight } : null,
    renderer: r ? { calls: r.renderer.info.render.calls, triangles: r.renderer.info.render.triangles, geometries: r.renderer.info.memory.geometries, textures: r.renderer.info.memory.textures, dpr: r.renderer.getPixelRatio(), size: r.renderer.getSize({set(x,y){this.x=x;this.y=y;return this;}}), aspect: r.camera.aspect, cam: r.camera.position.toArray(), target: r.controls.target.toArray() } : null,
    objects: r ? (() => { let n=0; r.scene.traverse(()=>n++); return n; })() : null,
    hotspots: [...document.querySelectorAll('.hotspot')].map(x => ({ label: x.querySelector('span')?.textContent, pos: x.style.transform })),
    labels: {
      defaultShown: [...document.querySelectorAll('.hotspot-label')].filter(visible).length,
      dotsDefaultShown: [...document.querySelectorAll('.hotspot')].filter(visible).length,
      buttonPressed: document.querySelector('#labels-btn')?.getAttribute('aria-pressed'),
    },
    navActive: document.querySelector('.nav-item.is-active')?.textContent?.trim(),
    bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 2400),
  };
});
await page.screenshot({ path: path.join(outDir, 'desktop-panorama.png'), fullPage: false });
await page.locator('#labels-btn').click();
await page.waitForTimeout(450);
const labelsOn = await page.evaluate(() => {
  const visible = el => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; };
  return {
    labelsShown: [...document.querySelectorAll('.hotspot-label')].filter(visible).length,
    dotsShown: [...document.querySelectorAll('.hotspot')].filter(visible).length,
    buttonPressed: document.querySelector('#labels-btn')?.getAttribute('aria-pressed'),
  };
});
await page.screenshot({ path: path.join(outDir, 'desktop-panorama-labels.png'), fullPage: false });
await page.locator('#labels-btn').click();
await page.waitForTimeout(450);
await page.locator('.view-btn[data-view="house"]').click();
await page.waitForFunction(() => !window.__spiritRealm.state.tween, null, { timeout: 8000 });
await page.waitForTimeout(350);
await page.screenshot({ path: path.join(outDir, 'desktop-house.png'), fullPage: false });
await page.locator('.view-btn[data-view="tea"]').click();
await page.waitForFunction(() => !window.__spiritRealm.state.tween, null, { timeout: 8000 });
await page.waitForTimeout(350);
await page.screenshot({ path: path.join(outDir, 'desktop-tea.png'), fullPage: false });
console.log(JSON.stringify({ ready, state, labelsOn, logs }, null, 2));
await browser.close();

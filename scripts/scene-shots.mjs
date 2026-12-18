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
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__spiritReady === true, null, { timeout: 30000 });
await page.waitForTimeout(1200);

const shots = [
  { name: 'panorama-morning', view: 'panorama', time: 0.06, hideUI: false },
  { name: 'panorama-noon', view: 'panorama', time: 0.24, hideUI: true },
  { name: 'panorama-dusk', view: 'panorama', time: 0.5, hideUI: true },
  { name: 'panorama-night', view: 'panorama', time: 0.95, hideUI: true },
  { name: 'house-day', view: 'house', time: 0.24, hideUI: true },
  { name: 'tea-day', view: 'tea', time: 0.24, hideUI: true },
  { name: 'waterfall-day', view: 'waterfall', time: 0.24, hideUI: true },
  { name: 'lantern-dusk', view: 'lantern', time: 0.5, hideUI: true },
  { name: 'tree-day', view: 'tree', time: 0.24, hideUI: true },
];
for (const s of shots) {
  await page.evaluate(({ view, time, hideUI }) => {
    const r = window.__spiritRealm;
    r.setTourEnabled(false);
    r.state.tourEnabled = false;
    r.controls.autoRotate = false;
    r.setTime(time, false);
    r.goToView(view, { instant: true });
    document.body.classList.toggle('qa-no-ui', hideUI);
    if (!document.querySelector('#qa-hide-ui')) {
      const st = document.createElement('style');
      st.id = 'qa-hide-ui';
      st.textContent = '.qa-no-ui .topbar,.qa-no-ui .hero,.qa-no-ui .bottombar,.qa-no-ui .side-caption,.qa-no-ui .hotspots,.qa-no-ui .lore-card,.qa-no-ui .frame,.qa-no-ui .grain,.qa-no-ui .scene-hint{display:none!important}';
      document.head.appendChild(st);
    }
    r.updateHotspots();
  }, s);
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outDir, `${s.name}.png`) });
}
const diag = await page.evaluate(() => {
  const r = window.__spiritRealm;
  return {
    fps: r.state.fps,
    info: { calls: r.renderer.info.render.calls, tris: r.renderer.info.render.triangles },
    camera: r.camera.position.toArray(),
    fogDensity: r.scene.fog.density,
    sceneChildren: r.scene.children.map(x => x.name || x.type).slice(0, 20),
  };
});
console.log(JSON.stringify({ diag, errors }, null, 2));
await browser.close();

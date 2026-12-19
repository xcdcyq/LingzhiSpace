import { chromium } from 'playwright-core';
import path from 'node:path';
const outDir = path.resolve('screenshots');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
for (const [name, width, height, dpr] of [['mobile', 390, 844, 2], ['tablet', 820, 1080, 1], ['wide', 1920, 1080, 1], ['compact', 1024, 768, 1], ['short', 900, 700, 1]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: name === 'mobile', hasTouch: name === 'mobile' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__spiritReady === true, null, { timeout: 30000 });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(outDir, `${name}-morning.png`) });
  const metrics = await page.evaluate(() => {
    const box = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(e).display }; };
    const isVisible = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > .3; };
    const visibleHotspots = [...document.querySelectorAll('.hotspot')].filter(isVisible).map(e => ({ name: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 12), x: +getComputedStyle(e).getPropertyValue('--x'), y: +getComputedStyle(e).getPropertyValue('--y'), r: (() => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })() }));
    return { vw: innerWidth, vh: innerHeight, canvas: box('#world'), hero: box('.hero'), title: box('.hero-title'), bottom: box('.bottombar'), viewDock: box('.view-dock'), timePanel: box('.time-panel'), topbar: box('.topbar'), brand: box('.brand'), actions: box('.top-actions'), labelsBtn: box('#labels-btn'), labelsDefaultShown: [...document.querySelectorAll('.hotspot-label')].filter(isVisible).length, dotsDefaultShown: visibleHotspots.length, hotspots: visibleHotspots, camera: window.__spiritRealm.camera.position.toArray().map(v => +v.toFixed(2)) };
  });
  console.log(name, JSON.stringify({ errors, metrics }));
  if (name === 'mobile') {
    await page.locator('#labels-btn').click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(outDir, 'mobile-labels.png') });
    const labels = await page.evaluate(() => {
      const isVisible = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > .3; };
      const rects = [...document.querySelectorAll('.hotspot')].filter(isVisible).map(e => {
        const r = e.querySelector('.hotspot-label').getBoundingClientRect();
        return { name: e.getAttribute('aria-label'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
      const overlaps = [];
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps.push([a.name, b.name]);
      }
      return { dotsShown: rects.length, rects, overlaps, inViewport: rects.every(r => r.x >= 0 && r.y >= 0 && r.x + r.w <= innerWidth && r.y + r.h <= innerHeight) };
    });
    console.log('mobile-labels', JSON.stringify(labels));
    await page.locator('#labels-btn').click();
    await page.waitForTimeout(450);
    console.log('mobile-labels-hidden', await page.evaluate(() => {
      const isVisible = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; };
      return { dotsShown: [...document.querySelectorAll('.hotspot')].filter(isVisible).length, labelsShown: [...document.querySelectorAll('.hotspot-label')].filter(isVisible).length };
    }));
    await page.locator('.view-btn[data-view="house"]').click();
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(outDir, 'mobile-house.png') });
    console.log('mobile-house-open', await page.evaluate(() => ({
      title: document.querySelector('#lore-title')?.textContent,
      dotsShown: [...document.querySelectorAll('.hotspot')].filter(e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; }).length,
    })));
    await page.locator('.view-btn[data-view="waterfall"]').click();
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(outDir, 'mobile-lore.png') });
    console.log('mobile-lore-open', await page.evaluate(() => {
      const isVisible = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; };
      return { cls: document.querySelector('.lore-card')?.className, hidden: document.querySelector('.lore-card')?.getAttribute('aria-hidden'), dotsShown: [...document.querySelectorAll('.hotspot')].filter(isVisible).length };
    }));
    await page.locator('.view-btn[data-view="tea"]').click();
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(outDir, 'mobile-tea.png') });
  }
  await page.close();
}
await browser.close();

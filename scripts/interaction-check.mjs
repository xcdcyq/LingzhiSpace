import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__spiritReady === true, null, { timeout: 30000 });
await page.waitForFunction(() => window.__spiritRealm.state.fps > 0, null, { timeout: 20000 });
await page.waitForTimeout(1200);
const waitIdle = async () => {
  await page.waitForFunction(() => { const r = window.__spiritRealm; return !r.state.tween && !r.state.timeAnim; }, null, { timeout: 8000 });
  await page.waitForTimeout(150);
};
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const snap = () => page.evaluate(() => {
  const r = window.__spiritRealm;
  return { view: r.state.activeView, tour: r.state.tourEnabled, time: +r.state.time.toFixed(3), sound: r.state.sound, showLabels: r.state.showLabels, tween: Boolean(r.state.tween), camera: r.camera.position.toArray().map(v => +v.toFixed(2)), target: r.controls.target.toArray().map(v => +v.toFixed(2)), phase: document.querySelector('#app').dataset.phase, timeName: document.querySelector('#time-name').textContent, lore: document.querySelector('#lore-card').classList.contains('is-visible'), loreTitle: document.querySelector('#lore-title').textContent, activeView: document.querySelector('.view-btn.is-active')?.dataset.view, loaderOpacity: getComputedStyle(document.querySelector('#loader')).opacity, audioState: r.audio.context?.state ?? 'none' };
});
let s0 = await snap();
check('initial view is panorama', s0.view === 'panorama', JSON.stringify(s0));
check('loader fully dismissed', +s0.loaderOpacity < 0.02, `opacity=${s0.loaderOpacity}`);
check('initial tour is active', s0.tour === true);
const annotationState = () => page.evaluate(() => {
  const visible = el => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01; };
  return {
    pressed: document.querySelector('#labels-btn')?.getAttribute('aria-pressed'),
    appClass: document.querySelector('#app').classList.contains('show-labels'),
    shown: [...document.querySelectorAll('.hotspot-label')].filter(visible).length,
    dots: [...document.querySelectorAll('.hotspot')].filter(visible).length,
  };
});
let labels0 = await annotationState();
check('scene annotations and hotspot dots start hidden', s0.showLabels === false && labels0.pressed === 'false' && !labels0.appClass && labels0.shown === 0 && labels0.dots === 0, JSON.stringify(labels0));
await page.locator('#labels-btn').click();
await page.waitForTimeout(300);
let labels1 = await annotationState();
check('labels button reveals all annotations with their dots', labels1.pressed === 'true' && labels1.shown === 4 && labels1.dots === 4, JSON.stringify(labels1));
await page.keyboard.press('l');
await page.waitForTimeout(200);
let labels2 = await annotationState();
check('L key hides annotations and their dots again', labels2.pressed === 'false' && labels2.shown === 0 && labels2.dots === 0, JSON.stringify(labels2));
await page.keyboard.press('l');
await page.waitForTimeout(300);
let labels3 = await annotationState();
check('L key can reveal annotations again', labels3.pressed === 'true' && labels3.shown === 4 && labels3.dots === 4, JSON.stringify(labels3));
await page.waitForTimeout(900);
let s1 = await snap();
check('tour moves the camera', Math.hypot(s1.camera[0] - s0.camera[0], s1.camera[2] - s0.camera[2]) > 0.02, `${s0.camera} -> ${s1.camera}`);

await page.locator('.hotspot[data-view="tree"]').click({ force: true });
await waitIdle();
let s2 = await snap();
check('hotspot enters tree view', s2.view === 'tree' && !s2.tween, JSON.stringify(s2));
check('hotspot opens lore card', s2.lore && s2.loreTitle.includes('木'), s2.loreTitle);
check('hotspot disables auto-tour', s2.tour === false);
await page.keyboard.press('Escape');
await waitIdle();
let s3 = await snap();
check('Escape returns to panorama', s3.view === 'panorama' && !s3.tween, JSON.stringify(s3));

await page.locator('.view-btn[data-view="house"]').click();
await waitIdle();
let s4 = await snap();
check('view dock switches to house', s4.view === 'house' && s4.activeView === 'house' && !s4.tween, JSON.stringify(s4));
await page.locator('.view-btn[data-view="tea"]').click();
await waitIdle();
let s4a = await snap();
check('view dock switches to tea pavilion', s4a.view === 'tea' && s4a.activeView === 'tea' && !s4a.tween, JSON.stringify(s4a));
await page.locator('.hotspot[data-view="tea"]').click({ force: true });
await waitIdle();
let s4c = await snap();
check('tea hotspot opens half-mountain pavilion lore', s4c.lore && s4c.loreTitle.includes('半山亭'), s4c.loreTitle);
await page.keyboard.press('Escape');
await waitIdle();
await page.locator('.view-btn[data-view="waterfall"]').click();
await waitIdle();
let s4b = await snap();
check('view dock switches to waterfall', s4b.view === 'waterfall' && s4b.activeView === 'waterfall' && !s4b.tween, JSON.stringify(s4b));

await page.locator('.time-chip[data-time="1"]').click();
await waitIdle();
let s5 = await snap();
check('night chip reaches night', Math.abs(s5.time - 1) < 0.01 && s5.phase === 'night', JSON.stringify(s5));
await page.locator('#time-range').evaluate((el) => { el.value = '0.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(500);
let s6 = await snap();
check('slider reaches dusk', Math.abs(s6.time - 0.5) < 0.01, JSON.stringify(s6));

await page.locator('#sound-btn').click();
await page.waitForTimeout(650);
let s7 = await snap();
const soundUi = await page.locator('#sound-btn').getAttribute('aria-pressed');
check('sound button enables ambience', s7.sound === true && soundUi === 'true' && s7.audioState === 'running', JSON.stringify({ state: s7.audioState, pressed: soundUi }));
await page.locator('#sound-btn').click();
await page.waitForTimeout(200);
let s7b = await snap();
check('sound button can mute again', s7b.sound === false);

await page.locator('.view-btn[data-view="panorama"]').click();
await waitIdle();
await page.locator('#tour-btn').click();
await page.waitForTimeout(200);
let s8 = await snap();
const camA = s8.camera;
await page.waitForTimeout(1100);
let s8b = await snap();
check('tour toggle resumes orbiting', s8.tour === true && Math.hypot(s8b.camera[0] - camA[0], s8b.camera[2] - camA[2]) > 0.02, `${camA} -> ${s8b.camera}`);
await page.locator('#tour-btn').click();
let s8c = await snap();
check('tour toggle pauses orbiting', s8c.tour === false);

await page.keyboard.press('2');
await waitIdle();
let s9 = await snap();
check('number key switches view', s9.view === 'house' && !s9.tween, JSON.stringify(s9));
await page.keyboard.press('3');
await waitIdle();
let s9b = await snap();
check('number key 3 opens tea pavilion', s9b.view === 'tea' && !s9b.tween, JSON.stringify(s9b));
await page.keyboard.press('2');
await waitIdle();
let s9c = await snap();

await page.mouse.move(860, 500);
await page.mouse.down();
await page.mouse.move(740, 470, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(350);
let s10 = await snap();
check('pointer drag orbits the scene', s10.view === 'house' && Math.hypot(s10.camera[0] - s9c.camera[0], s10.camera[1] - s9c.camera[1], s10.camera[2] - s9c.camera[2]) > 0.25, `${s9c.camera} -> ${s10.camera}`);

const layoutAfter = await page.evaluate(() => ({ overflowX: document.documentElement.scrollWidth > innerWidth + 1, bodyOverflowX: document.body.scrollWidth > innerWidth + 1 }));
check('no horizontal overflow at 1440', !layoutAfter.overflowX && !layoutAfter.bodyOverflowX, JSON.stringify(layoutAfter));
check('no page or console errors', errors.length === 0, errors.join(' | '));
const failed = checks.filter(c => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed; errors=${JSON.stringify(errors)}`);
await browser.close();
if (failed.length) process.exitCode = 1;

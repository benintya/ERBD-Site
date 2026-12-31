// v1.52: the Makara loading animation (page loader, tab loaders, refresh buttons) and its year setting.
// node tools/e2e-v152.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const wait = (ms) => new Promise((z) => setTimeout(z, ms));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1290, height: 860 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
const yearOf = (sel) => page.evaluate((s) => { const r = document.querySelector(s)?.shadowRoot; if (!r) return null; const t = r.querySelector('.yr'); const p = r.querySelector('.yp'); return { text: t.textContent, traced: p.style.display !== 'none' }; }, sel);

await page.route('**/api/auth/mode', async (r) => { await wait(1200); r.continue().catch(() => {}); });
await page.goto(BASE + '/', { waitUntil: 'commit' }); await page.waitForSelector('#pageLoader', { timeout: 5000 }); await wait(700);
ok('opening the site: the Makara page loader covers the screen', await page.evaluate(() => { const e = document.querySelector('#pageLoader'); return e.hasAttribute('loading') && e.dataset.s === 'loop'; }));
ok('…with the logo built from the 2026 lettering by default', (await yearOf('#pageLoader'))?.traced === true);
ok('…and a status line under it', /Opening ERBD Site/.test(await page.textContent('#pageLoader')));
await page.screenshot({ path: `${OUT}/v152_page_loader.png` });
await page.unroute('**/api/auth/mode');
await page.waitForSelector('#sitePassword', { state: 'visible', timeout: 15000 });
await page.waitForFunction(() => document.querySelector('#pageLoader').dataset.s === 'gone', null, { timeout: 8000 });
ok('…then it tears open and goes away, showing the sign-in', await page.locator('#sitePassword').isVisible());
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben'); await page.click('.overlay button[type=submit]');
await page.waitForSelector('#termsDialog'); await page.check('#termsStatement'); await page.click('#termsAccept');
await page.waitForSelector('#profileOverlay', { timeout: 20000 }); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
/* tab loader: the Makara logo in the panel */
await page.route('**/api/infoblast**', async (r) => { await wait(1500); r.continue().catch(() => {}); });
await page.click('nav button[data-tab="bc"]'); await page.waitForSelector('#tabLoader makara-page[loading]', { timeout: 3000 }).catch(() => {});
ok('a tab loading: the panel shows the Makara animation beside what it loads', !!(await page.$('#tabLoader makara-page[contained][loading]')) && /Loading the Infoblasting tracker/.test(await page.textContent('#tabLoader')));
await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/v152_tab_loader.png` });
await page.unroute('**/api/infoblast**'); await page.waitForSelector('#tabLoader', { state: 'detached', timeout: 10000 });
/* refresh buttons */
await page.route('**/api/infoblast**', async (r) => { await wait(1500); r.continue().catch(() => {}); });
await page.click('#bcRefresh'); await wait(300);
ok('Infoblasting Refresh is the round Makara icon, busy while loading', await page.evaluate(() => { const e = document.querySelector('#bcRefresh'); return e.tagName === 'MAKARA-REFRESH' && e.hasAttribute('icon') && e.hasAttribute('loading') && e.shadowRoot.querySelector('button').classList.contains('busy'); }));
await page.locator('#bcRefresh').screenshot({ path: `${OUT}/v152_refresh_pill.png` }).catch(() => {});
await page.unroute('**/api/infoblast**');
await page.waitForFunction(() => !document.querySelector('#bcRefresh').hasAttribute('loading'), null, { timeout: 10000 });
ok('…then a tick (“Updated”)', await page.evaluate(() => document.querySelector('#bcRefresh').shadowRoot.querySelector('button').classList.contains('done')));
await page.click('nav button[data-tab="exrep"]'); await page.waitForSelector('#exrepView makara-refresh.tr-refresh', { timeout: 10000 });
ok('tracker refresh is the round Makara logo button', await page.evaluate(() => !!document.querySelector('#exrepView makara-refresh[icon].tr-refresh')?.shadowRoot.querySelector('button.round')));
/* the year setting, under Site logo */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter');
await page.waitForSelector('#siteLogoCard #loaderYearInput');
await page.fill('#loaderYearInput', '20x7'); ok('a year must be 4 digits', await page.locator('#loaderYearSet').isDisabled());
await page.fill('#loaderYearInput', '2027'); await page.click('#loaderYearSet');
ok('the change waits in the panel, the preview already shows 2027', /Not applied yet \(2027\)/.test(await page.textContent('#siteLogoCard')) && (await yearOf('#siteLogoCard makara-page'))?.text === '2027');
await page.locator('#siteLogoCard').screenshot({ path: `${OUT}/v152_year_setting.png` });
await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached', timeout: 15000 }); await wait(500);
ok('after Apply: the year is 2027', (await page.textContent('#loaderYearNow')).trim() === '2027');
/* a new device sees it on the very first loader (from the sign-in mode) */
const c2 = await browser.newContext(); const p2 = await c2.newPage();
await p2.route('**/api/auth/mode', async (r) => { await wait(1500); r.continue().catch(() => {}); });
await p2.goto(BASE + '/'); await wait(2200);
const y2 = await p2.evaluate(() => { const r = document.querySelector('#pageLoader').shadowRoot; return { t: r.querySelector('.yr').textContent, traced: r.querySelector('.yp').style.display !== 'none' }; });
await p2.reload(); await wait(300);
const y3 = await p2.evaluate(() => document.querySelector('#pageLoader').shadowRoot.querySelector('.yr').textContent);
ok('another device: 2027 on its loader (from the server, then remembered for the first frame)', y3 === '2027', JSON.stringify(y2) + ' ' + y3);
await p2.screenshot({ path: `${OUT}/v152_page_loader_2027.png` });
const bad = await page.evaluate(() => fetch('/api/loader-year', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ year: '27' }) }).then((r) => r.status));
ok('the server refuses a year that isn’t 4 digits', bad === 400);
ok('no console errors', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close(); console.log(`== e2e-v152: ${fails ? 'some fail' : 'all pass'}`); process.exit(fails ? 1 : 0);

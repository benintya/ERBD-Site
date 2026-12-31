// v1.50 checks: every tab draws on its own (no setup crash leaving other tabs' content behind), the connection
// notice (offline / poor), and the "didn't load" notice.  node tools/e2e-v150.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1290, height: 860 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const vueErrors = []; page.on('pageerror', (e) => vueErrors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) vueErrors.push(m.text().slice(0, 200)); });
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav'); await page.waitForTimeout(800);
ok('no errors while the site draws its tabs', !vueErrors.length, vueErrors.join(' | '));
const shown = () => page.evaluate(() => [...document.querySelectorAll('#app > main > *')].filter((e) => !e.classList.contains('welcome') && !e.classList.contains('lede') && getComputedStyle(e).display !== 'none' && e.offsetHeight > 0).length);
const tabs = await page.$$eval('nav button[data-tab]', (b) => b.map((x) => x.dataset.tab));
const bad = [];
for (const t of tabs) { await page.click(`nav button[data-tab="${t}"]`); await page.waitForTimeout(350); const n = await shown(); if (n !== 1) bad.push(`${t}:${n}`); }
ok('each tab shows only its own page (visitor)', !bad.length, bad.join(', '));
await page.click('nav button[data-tab="settings"]'); await page.fill('#devKey', 'makaradevelop').catch(() => page.fill('input[type=password]:visible', 'makaradevelop')); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
const bad2 = [];
for (const t of ['partners', 'snd', 'settings', 'partners', 'bc', 'mkt']) { await page.click(`nav button[data-tab="${t}"]`); await page.waitForTimeout(400); const n = await shown(); if (n !== 1) bad2.push(`${t}:${n}`); }
ok('…and as a developer: the Database never shows Settings underneath', !bad2.length, bad2.join(', '));
await page.click('nav button[data-tab="partners"]'); await page.screenshot({ path: `${OUT}/v150_database.png` });
ok('no errors after switching tabs', !vueErrors.length, vueErrors.join(' | '));

/* connection notice */
await ctx.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.waitForTimeout(200);
ok('offline: a notice says some functions won’t work', /offline/i.test(await page.textContent('#connBanner').catch(() => '')));
await page.screenshot({ path: `${OUT}/v150_offline.png` });
await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(200);
ok('back online: the offline notice goes away', !/offline/i.test(await page.textContent('#connBanner').catch(() => '')));
await page.route('**/api/**', (r) => r.abort('internetdisconnected'));
await page.click('#refreshPartners').catch(() => {}); await page.waitForSelector('#connBanner', { timeout: 6000 }).catch(() => {});
ok('a request failing on the network (and the checks after it) shows “Poor connection: some functions may not work”', /Poor connection/.test(await page.textContent('#connBanner').catch(() => '')) && /may not work/.test(await page.textContent('#connBanner').catch(() => '')));
await page.screenshot({ path: `${OUT}/v150_poor.png` });
await page.unroute('**/api/**');
ok('no “didn’t load” notice in normal use', await page.locator('#brokeBanner').count() === 0);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

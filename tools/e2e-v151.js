// v1.51: loading screens that say what they load (after signing in, and each tab's first load), the T&C after the
// key/password, and a sign-in that never guesses the wrong form.   node tools/e2e-v151.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const wait = (ms) => new Promise((z) => setTimeout(z, ms));

/* the server can't be reached for the sign-in type: say so, never show the password form by guessing */
{
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.route('**/api/auth/mode', (r) => r.abort('connectionrefused'));
  await p.goto(BASE + '/'); await p.waitForSelector('#gateFail', { timeout: 15000 }).catch(() => {});
  ok('sign-in type unknown: "Can’t reach the server" with Try again, not the password form', !!(await p.$('#gateRetry')) && !(await p.$('#sitePassword')));
  await p.unroute('**/api/auth/mode'); await p.click('#gateRetry'); await p.waitForSelector('#sitePassword', { timeout: 6000 }).catch(() => {});
  ok('…Try again then shows the right form', !!(await p.$('#sitePassword')));
  await ctx.close();
}
/* slow server using member keys: a Loading card, never the password form */
{
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.route('**/api/auth/mode', async (r) => { await wait(2000); r.fulfill({ json: { keys: true } }).catch(() => {}); });
  let sawPw = false, sawLoad = false; await p.goto(BASE + '/', { waitUntil: 'commit' });
  for (let i = 0; i < 25; i++) { if (await p.$('#sitePassword')) sawPw = true; if (await p.$('#pageLoader[loading]')) sawLoad = true; await wait(100); }
  await p.waitForSelector('#loginKey', { timeout: 5000 }).catch(() => {});
  ok('slow server: "Loading…" first, then the key form, never the password form', sawLoad && !sawPw && !!(await p.$('#loginKey')));
  await ctx.close();
}
/* sign in: password first, then T&C, then the "Signing you in" screen listing what loads */
const ctx = await browser.newContext({ viewport: { width: 1290, height: 860 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
await page.route('**/api/config', async (r) => { await wait(1500); r.continue().catch(() => {}); });
await page.goto(BASE + '/'); await page.waitForSelector('#sitePassword');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
ok('first screen: the button says Next (the terms come after)', /Next/.test(await page.textContent('.overlay button[type=submit]')));
await page.click('.overlay button[type=submit]'); await page.waitForSelector('#termsDialog');
const txt = await page.textContent('#termsDialog');
ok('T&C open after the password, greeting and signed with the nickname', /Hi Ben, the password is right/.test(txt) && /I, Ben, hereby agree/.test(txt));
ok('T&C are commitments only ("I will…"), no "I understand that…" explanations', /I will keep my key/.test(txt) && !/I understand that/.test(txt) && !/What this site is/.test(txt));
await page.screenshot({ path: `${OUT}/v151_terms.png` });
await page.check('#termsStatement'); await page.click('#termsAccept');
await page.waitForSelector('#pageLoader[loading] .mk-say', { timeout: 3000 }).catch(() => {});
const sl = await page.textContent('#pageLoader').catch(() => '');
ok('after agreeing: the Makara loader, saying what it loads', /site settings|partner database/.test(sl), sl.slice(0, 120));
await page.screenshot({ path: `${OUT}/v151_signing_in.png` });
await page.unroute('**/api/config');
await page.waitForSelector('#profileOverlay', { timeout: 15000 }); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
/* a tab's first load: a loading panel naming what it loads */
await page.route('**/api/infoblast**', async (r) => { await wait(1800); r.continue().catch(() => {}); });
await page.click('nav button[data-tab="bc"]');
await page.waitForSelector('#tabLoader', { timeout: 2000 }).catch(() => {});
const tl = await page.textContent('#tabLoader').catch(() => '');
ok('Infoblasting first opens with "Loading Infoblasting" and "Loading the Infoblasting tracker, <month>…"', /Loading Infoblasting/.test(tl) && /Loading the Infoblasting tracker, \w+ \d{4}…/.test(tl), tl.slice(0, 140));
await page.screenshot({ path: `${OUT}/v151_tab_loading.png` });
await page.waitForSelector('#tabLoader', { state: 'detached', timeout: 10000 }).catch(() => {});
ok('…then the tab shows (loader gone)', !(await page.$('#tabLoader')));
await page.unroute('**/api/infoblast**');
await page.route('**/api/trackers/exrep**', async (r) => { await wait(1500); r.continue().catch(() => {}); });
await page.click('nav button[data-tab="exrep"]'); await page.waitForSelector('#tabLoader', { timeout: 2000 }).catch(() => {});
ok('ExRep says it loads AIESEC in UI’s ExRep tracker for the month', /AIESEC in UI’s ExRep tracker, \w+ \d{4}/.test(await page.textContent('#tabLoader').catch(() => '')));
await page.unroute('**/api/trackers/exrep**');
await page.waitForSelector('#tabLoader', { state: 'detached', timeout: 10000 }).catch(() => {});
/* same device, signed out: straight in, no terms again */
await ctx.clearCookies(); await page.goto(BASE + '/'); await page.waitForSelector('#sitePassword');
ok('signed out on the same device: the button says Enter (already agreed here)', /Enter/.test(await page.textContent('.overlay button[type=submit]')));
await page.fill('#sitePassword', 'makaraerbd26'); await page.click('.overlay button[type=submit]');
await page.waitForSelector('nav', { timeout: 15000 }); await wait(400);
ok('…and it signs straight in without the terms', !(await page.$('#termsDialog')) && !(await page.$('.overlay form #termsNext')));
await browser.close(); console.log(`== e2e-v151: ${fails ? 'some fail' : 'all pass'}`); process.exit(fails ? 1 : 0);

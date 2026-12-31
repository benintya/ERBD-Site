// Draft tabs (v1.16): several LoA / MoM / MKT request drafts per visitor, like browser tabs.
// node tools/e2e-tabs.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

// sign in: site password, nickname, and the Terms & Conditions (opened, statement ticked, agreed)
async function signIn(pg, name = 'Ben', password = 'makaraerbd26') {
  await pg.fill('#sitePassword', password);
  if (!(await pg.getAttribute('#loginName', 'readonly'))) await pg.fill('#loginName', name);
  await pg.click('.overlay button[type=submit]'); await pg.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await pg.locator('#termsDialog').count()) { if (await pg.locator('#termsName').count()) await pg.fill('#termsName', name); await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
}

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());
await page.goto(BASE + '/');
await signIn(page, 'Ben'); await page.waitForSelector('#profileOverlay');
await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
const loaTabs = page.locator('.dtabs[data-kind="loa"] .dtab');
await page.waitForSelector('.dtabs[data-kind="loa"] .dtab');
ok('LoA starts with one draft tab', await loaTabs.count() === 1 && /New LoA/.test(await loaTabs.first().textContent()));
const name = page.locator('.dtabs[data-kind="loa"] [data-k="partnerName"]');
await name.fill('PT Satu Jaya');
await page.waitForTimeout(200);
ok('the tab is named after the partner', /PT Satu Jaya/.test(await loaTabs.first().textContent()));
await page.click('.dtabs[data-kind="loa"] .dtab-add');
ok('“+” opens a new, empty LoA tab', await loaTabs.count() === 2 && (await name.inputValue()) === '' && await page.locator('.dtabs[data-kind="loa"] .dtab.on').count() === 1);
await name.fill('CV Dua Kreasi');
await loaTabs.first().click();
ok('switching back shows the first draft', (await name.inputValue()) === 'PT Satu Jaya');
await page.waitForFunction(() => document.querySelector('.dtabs[data-kind="loa"] .split-preview')?.innerText.includes('PT Satu Jaya'), null, { timeout: 15000 }).catch(() => {});
ok('…with its own preview', (await page.locator('.dtabs[data-kind="loa"] .split-preview').innerText()).includes('PT Satu Jaya'));
await page.screenshot({ path: `${OUT}/v1160_tabs_loa.png` });
await page.reload(); await page.waitForSelector('.dtabs[data-kind="loa"] .dtab');
ok('drafts and tabs survive a reload', await loaTabs.count() === 2 && (await name.inputValue()) === 'PT Satu Jaya' && /CV Dua Kreasi/.test(await loaTabs.nth(1).textContent()));
await loaTabs.nth(1).locator('.dtab-x').click();
ok('closing a tab deletes that draft', await loaTabs.count() === 1 && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('erbd.loaDraft.') && localStorage.getItem(k)?.includes('CV Dua')))));
// MoM and MKT have their own tabs
await page.click('nav button[title="Minutes of Meeting"]'); await page.waitForSelector('.dtabs[data-kind="mom"] .dtab');
await page.click('.dtabs[data-kind="mom"] .dtab-add');
ok('MoM has its own tabs', await page.locator('.dtabs[data-kind="mom"] .dtab').count() === 2 && await loaTabs.count() === 1);
await page.click('nav button[title="MKT Request"]'); await page.waitForSelector('.dtabs[data-kind="mkt"] .dtab');
await page.fill('#crPartner', 'PT Satu Jaya'); await page.waitForTimeout(200);
await page.click('.dtabs[data-kind="mkt"] .dtab-add');
ok('MKT request tabs: a new one starts empty, on IG Story', (await page.inputValue('#crPartner')) === '' && await page.locator('#crKindStory.on').count() === 1
  && /PT Satu Jaya \(Story\)/.test(await page.locator('.dtabs[data-kind="mkt"] .dtab').first().textContent()));
await page.click('#crKindFeed'); await page.waitForTimeout(200);
ok('…the page widens for that tab’s Feed preview', (await page.locator('main').boundingBox()).width > 1200);
await page.locator('.dtabs[data-kind="mkt"] .dtab').first().click(); await page.waitForTimeout(200);
ok('…and narrows again on a Story tab', (await page.locator('main').boundingBox()).width <= 1000 && (await page.inputValue('#crPartner')) === 'PT Satu Jaya');
const panel = await page.locator('.dtabs[data-kind="mkt"] .dtab-panel').boundingBox(), card = await page.locator('#contentRequest .card').first().boundingBox();
ok('the forms sit on the tab’s panel', card.x > panel.x && card.y > panel.y);
await page.screenshot({ path: `${OUT}/v1160_tabs_mkt.png` });
// v1.17
await page.click('.dtabs[data-kind="mkt"] .dtab-add'); await page.fill('#cr_story_count', '2');
const yl = await page.locator('.cr_story_link').first().boundingBox(), yd = await page.locator('.cr_story_details').first().boundingBox();
ok('IG Story: details on the same line as the content link and sticker', Math.abs(yl.y - yd.y) < 2);
await page.click('#crKindFeed'); await page.fill('#cr_feed_count', '3'); await page.waitForTimeout(200);
ok('IG Feed: “How many posts” adds pages', await page.locator('.cr-page').count() === 3);
await page.locator('.cr-page .x-btn').nth(1).click(); await page.waitForTimeout(200);
ok('…and removing a page lowers it', (await page.inputValue('#cr_feed_count')) === '2' && await page.locator('.cr-page').count() === 2);
await page.click('#crKindStory');
const bgs = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.dtab-panel')).backgroundColor]);
ok('the tab panel is a touch darker than the page', bgs[0] !== bgs[1], bgs.join(' vs '));
await page.click('nav button[data-tab="partners"]'); await page.click('#newPartner'); await page.waitForSelector('#pSupport');
const oGV = await page.locator('#pSupport .chip-pick', { hasText: 'oGV' }).first();
await oGV.click();
ok('project support buttons use the ESSM colours', (await oGV.evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(230, 101, 75)');
await page.click('text=Cancel');
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#infoCard');
await page.click('#infoCard summary:has-text("developer key")');
ok('Settings → Information: who has the developer key, who can delete partners, when things update',
  /VP of External Relations, VP of Business Development, Stakeholder Manager and LCP/.test(await page.textContent('#infoCard')) && /Who can delete a partner/.test(await page.textContent('#infoCard')) && /08:00 WIB/.test(await page.textContent('#infoCard')));
await page.locator('#infoCard').screenshot({ path: `${OUT}/v1170_info.png` });
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll draft tab checks passed');
process.exit(fails ? 1 : 0);

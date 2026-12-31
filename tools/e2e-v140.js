// v1.40 browser checks: research canvas (subtitle, fold, tabs), logo wall (no black & white, see-through checkerboard,
// drag to reorder), blog A4 pages, LoA number, terms read once, “back to what I sent”, leaderboard ties.
// node tools/e2e-v140.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { leaderboard } from '../server/src/trackers.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* ---------- leaderboard ties (no browser) ---------- */
{
  const rows = [{ pic: 'Ana', status: 'valid' }, { pic: 'Budi', status: 'valid' }, { pic: 'Budi', status: 'valid' }, { pic: 'Ana', status: 'valid' }, { pic: 'Cici', status: 'valid' }];
  const lb = leaderboard('medapp', rows);
  ok('a tie goes to whoever got there first (Budi reached 2 before Ana)', lb.top[0].name === 'Budi' && lb.top[1].name === 'Ana' && lb.top[0].tie && lb.top[1].tie && !lb.top[2].tie, JSON.stringify(lb.top));
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));

/* ---------- terms: opened once per version, then the checkbox is enough ---------- */
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]');
ok('first time: after the password, the terms open', !!(await page.waitForSelector('#termsDialog', { timeout: 8000 }).catch(() => null)));
await page.check('#termsStatement'); await page.click('#termsAccept');
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await ctx.clearCookies(); // signed out, same device
await page.goto(BASE + '/'); await page.waitForSelector('#sitePassword');
await page.fill('#sitePassword', 'makaraerbd26'); // the nickname is remembered on this device
await page.click('.overlay button[type=submit]');
await page.waitForSelector('nav', { timeout: 15000 }).catch(() => {});
ok('…after that, on this device, it signs straight in until the terms change', !(await page.locator('.terms-overlay').count()));
await page.waitForSelector('nav'); await page.waitForTimeout(300);
if (await page.locator('#profileOverlay').count()) { await page.selectOption('#pfFunc', 'Partnership').catch(() => {}); await page.click('#saveProfile').catch(() => {}); }

/* ---------- LoA number ---------- */
await page.click('nav button[title="Letter of Agreement"]'); await page.waitForSelector('input[data-k="number"]');
const numIn = page.locator('input[data-k="number"]');
ok('LoA number: empty until FGL gives it (no example number in the box)', (await numIn.inputValue()) === '' && !/\d{3}\/UI/.test(await numIn.getAttribute('placeholder')));
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#setDept'); await page.selectOption('#setDept', 'FGL'); await page.waitForTimeout(200);
await page.click('nav button[title="Letter of Agreement"]'); await page.waitForSelector('input[data-k="number"]');
const hint = await numIn.locator('xpath=following-sibling::div[contains(@class,"hint")]').textContent();
ok('…the format hint follows your department (FGL), not always ER', /000\/UI\/FGL\/LOA\//.test(hint), hint);
await page.click('nav button[title="Settings"]'); await page.selectOption('#setDept', 'ER');

/* ---------- blog preview as A4 pages ---------- */
await page.click('nav button[title="Media Appearance"]'); await page.click('#maPartBlog'); await page.waitForSelector('#blogPages .a4-page');
await page.fill('#blogTitle', 'Volunteering abroad builds leadership');
const blocks = page.locator('#blogBlocks .blog-block');
const long = Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1}. ${'Volunteering abroad changes how young people lead, listen and plan. '.repeat(5)}`).join('\n\n');
await blocks.nth(1).locator('textarea').fill(long); await page.waitForTimeout(500);
const pg = await page.locator('#blogPages .a4-page').evaluateAll((ps) => ps.map((p) => { const r = p.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
ok('blog preview: real A4 pages (210 × 297 shape), more than one when the article is long', pg.length >= 2 && pg.every(([w, h]) => Math.abs(h / w - 1.4142) < 0.01), JSON.stringify(pg));
await page.locator('#blogPreview').screenshot({ path: `${OUT}/v1400_blog_a4.png` });

/* ---------- research canvas ---------- */
await page.click('nav button[title="Market Research"]'); await page.click('#mrNew'); await page.fill('#mrNewName', 'The Jakarta Post'); await page.click('#mrNewSave');
await page.waitForSelector('#mrOverlay'); await page.waitForSelector('.mrc-el');
ok('a header bar with the partner name (v1.40.2; no “Research Canvas” since v1.40.3)', await page.inputValue('#mrHead #mrName') === 'The Jakarta Post' && await page.locator('.mr-kind').count() === 0 && await page.locator('#mrPanel #mrName').count() === 0);
await page.click('#mrPanelToggle');
ok('the side panel button (like Claude’s) hides the panel and brings it back', await page.locator('#mrPanel').count() === 0 && await (async () => { await page.click('#mrPanelToggle'); return page.locator('#mrPanel').isVisible(); })());
ok('no more tabs', await page.locator('#mrTabs').count() === 0);
await page.locator('#mrCard').screenshot({ path: `${OUT}/v1402_header.png` });

/* ---------- logo wall ---------- */
await page.click('#mrClose'); await page.waitForTimeout(300);
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#logoWall');
async function addPartner(name) {
  await page.click('#newPartner'); await page.click('#pCategory button:has(span:text-is("Media partner"))');
  await page.fill('#pName', name); await page.selectOption('#pGroup', 'media'); await page.fill('#pResearch', '2026-11-30');
  await page.setInputFiles('.logo-slot[data-variant=color] input[type=file]', 'client/public/logo.png'); await page.waitForSelector('.logo-slot[data-variant=color] .ls-stage img');
  await page.check('#p_contractSigned').catch(() => {}); // a signed LoA, so it counts as an active partner (v1.53)
  await page.click('#savePartner'); await page.waitForSelector('#partnerGrid');
}
await addPartner('Alpha Media'); await addPartner('Beta Media');
await page.waitForSelector('#logoWall img[alt="Beta Media"]');
ok('logo wall: “Black & white” is gone', !(await page.textContent('.wall-export')).includes('Black & white'));
await page.click('.wall-export .seg button:text-is("Transparent")');
ok('…“Transparent” shows a checkerboard behind the logos', /linear-gradient/.test(await page.locator('#wallBoard').evaluate((e) => getComputedStyle(e).backgroundImage)));
await page.locator('#logoWall').screenshot({ path: `${OUT}/v1400_wall_transparent.png` });
await page.click('.wall-export .seg button:text-is("White")');
const order = () => page.locator('#wallBoard .col-media img').evaluateAll((is) => is.map((i) => i.alt));
const before = await order();
await page.click('#wallMode'); await page.waitForSelector('#wallTools');
await page.dragAndDrop(`#wallBoard img[alt="${before[1]}"]`, `#wallBoard img[alt="${before[0]}"]`, { targetPosition: { x: 3, y: 10 } });
await page.waitForTimeout(300);
const after = await order();
ok('…in Edit wall a logo can be dragged next to another', after[0] === before[1] && after[1] === before[0], `${before} → ${after}`);
await page.click('#wallMode');
ok('…and the new order stays on the wall', (await order())[0] === before[1]);

/* ---------- back to what I sent (MKT request) ---------- */
const mktSrc = fs.readFileSync('client/src/views/MktView.vue', 'utf8'), secSrc = fs.readFileSync('client/src/components/SectionForm.vue', 'utf8');
ok('“Back to my request / what I sent” on MKT requests, custom sections, trackers and support', /id="crBack"/.test(mktSrc) && /id="secBack"/.test(secSrc)
  && ['ExrepView', 'MedappView', 'CollabView'].every((v) => /Back to what I sent/.test(fs.readFileSync(`client/src/views/${v}.vue`, 'utf8'))) && /id="supBack"/.test(fs.readFileSync('client/src/views/SupportView.vue', 'utf8')));

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'All v1.40 checks passed');
process.exit(fails ? 1 : 0);

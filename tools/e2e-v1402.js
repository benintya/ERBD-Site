// v1.40.2 browser checks: LoA yes/no card size, blog keywords row, spacing above the request lists, Market Research sort,
// members added one box at a time, support teams filled from the member list, LeadSeries logos, week numbers.
// node tools/e2e-v1402.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { GV_PORTFOLIO } from '../shared/gvPortfolio.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* week numbers (no browser) */
for (const id of ['heartbeat', 'equify', 'explorer']) {
  const t = GV_PORTFOLIO.find((p) => p.id === id).plans.find((p) => p.weeks === 8).plan.map((w) => w.title.match(/^weeks?\s*([\d]+)/i)?.[1]);
  ok(`${id} 8 weeks: no week number twice`, new Set(t).size === t.length, t.join(','));
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');

/* LoA */
await page.click('nav button[title="Letter of Agreement"]'); await page.waitForSelector('#fglRequest', { timeout: 8000 }).catch(() => {});
const yn = await page.evaluate(() => { const i = document.querySelector('#fglRequest .req-item[data-req^="Do you need"]'); const g = document.querySelector('#fglRequest'); return i ? { wide: i.classList.contains('wide'), w: i.getBoundingClientRect().width, gw: g.getBoundingClientRect().width, seg: document.querySelector('#reqConsult').getBoundingClientRect().width } : null; });
ok('LoA: the Yes/No card takes half the row and its buttons only their own width', yn && !yn.wide && yn.w < yn.gw * 0.6 && yn.seg < yn.w * 0.6, JSON.stringify(yn));

/* blog request */
await page.click('nav button[title="Media Appearance"]'); await page.waitForSelector('#medappView'); await page.click('#maPartBlog'); await page.waitForSelector('#blogKeywords');
const row = await page.evaluate(() => [document.querySelector('#blogKeywords'), document.querySelector('#blogSlug')].map((e) => Math.round(e.getBoundingClientRect().top)));
ok('blog: Keywords and URL boxes on the same line', Math.abs(row[0] - row[1]) <= 1, row.join(' vs '));
const gap = await page.evaluate(() => { const c = document.querySelector('.card[data-sec="blog-requests"]'); const prev = c.previousElementSibling; return Math.round(c.getBoundingClientRect().top - prev.getBoundingClientRect().bottom); });
ok('…“Our blog requests” has room above it', gap >= 18, `${gap}px`);
await page.click('#maPartPr'); await page.waitForSelector('.card[data-sec="pr-requests"]');
const gap2 = await page.evaluate(() => { const c = document.querySelector('.card[data-sec="pr-requests"]'); const prev = c.previousElementSibling; return Math.round(c.getBoundingClientRect().top - prev.getBoundingClientRect().bottom); });
ok('…and so does “Our requests at national”', gap2 >= 18, `${gap2}px`);

/* Market Research sort */
await page.click('nav button[title="Market Research"]');
for (const n of ['Bravo Media', 'Alpha Bank', 'Charlie Corp']) {
  await page.click('#mrNew'); await page.fill('#mrNewName', n); await page.check('#mrNewBlank').catch(() => {}); await page.click('#mrNewSave');
  await page.waitForSelector('#mrOverlay'); await page.click('#mrClose'); await page.waitForSelector('#mrOverlay', { state: 'detached' }); await page.waitForTimeout(150);
}
const names = () => page.locator('.mr-item b, .mr-item .mr-iname, .mr-card-item b').allTextContents();
const listNames = async () => page.evaluate(() => [...document.querySelectorAll('.mr-tile')].map((e) => e.dataset.name));
await page.click('#mrFilterBtn'); await page.waitForSelector('#mrFilterPanel');
ok('Market Research: one filter icon with the sort (A–Z, Z–A, Latest added) and nothing else', (await page.locator('#mrSort button').allTextContents()).join('|') === 'A–Z|Z–A|Latest added' && await page.locator('#mrFilterPanel .seg').count() === 1);
await page.click('#mrSort button[data-sort="az"]'); const az = await listNames();
await page.click('#mrSort button[data-sort="za"]'); const za = await listNames();
await page.click('#mrSort button[data-sort="latest"]'); const latest = await listNames();
ok('…A–Z, Z–A and latest added order the list', az.join('|') === 'Alpha Bank|Bravo Media|Charlie Corp' && za.join('|') === 'Charlie Corp|Bravo Media|Alpha Bank' && latest[0] === 'Charlie Corp', JSON.stringify({ az, za, latest }));
void names;

/* members: one box per detail; support teams fill in from the list */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#membersCard');
ok('Members: nickname, full name, Gmail, department and functional each have their own box', await page.locator('#addNick').count() === 1 && await page.locator('#addFull').count() === 1 && await page.locator('#addEmail').count() === 1 && await page.locator('#addDept').count() === 1 && await page.locator('#addFunc').count() === 1);
await page.fill('#addNick', 'Nadia'); await page.fill('#addFull', 'Nadia Putri'); await page.fill('#addEmail', 'nadia@gmail.com'); await page.selectOption('#addDept', 'ER'); await page.selectOption('#addFunc', 'Network Maintenance');
await page.click('#memberAddBtn'); await page.waitForSelector('#membersMsg');
ok('…Add puts them on the list and empties the boxes', /Nadia/.test(await page.textContent('#membersCard')) && await page.inputValue('#addNick') === '');
await page.locator('#membersCard').screenshot({ path: `${OUT}/v1402_members.png` });
const st = page.locator('#supportTeam');
await page.reload(); await page.fill('#devKey', 'makaradevelop').catch(() => {}); await page.click('#devEnter').catch(() => {}); await page.waitForSelector('#supportTeam');
ok('Support requests: Nadia (Network Maintenance) is on that team by herself', await st.locator('.st-listed[data-k="NM"]', { hasText: 'Nadia' }).count() === 1);

/* screenshots: LeadSeries logos, the filter panel */
await page.click('nav button[title="Market Research"]'); await page.click('.mr-tile[data-name="Alpha Bank"]'); await page.waitForSelector('#mrOverlay');
await page.click('#mrEdit'); await page.waitForSelector('#mrTools');
await page.click('#mrTools [data-tool="program"]'); const vb = await page.locator('#mrViewport').boundingBox(); await page.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 2);
await page.waitForSelector('.mrc-el.t-program.editing #mrConnectBtn'); await page.click('#mrConnectBtn'); await page.waitForSelector('#mrConnect'); await page.click('.cn-tab[data-id="ls"]'); await page.waitForTimeout(400);
const ls = await page.evaluate(() => [...document.querySelectorAll('#cnProjects .cn-plogo.wide')].map((i) => { const r = i.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }));
ok('LeadSeries logos: every box the same height (v1.41: the width follows the logo, so the letters match)', ls.length >= 5 && new Set(ls.map((x) => x.split('x')[1])).size === 1, ls.join(' '));
await page.locator('#mrConnect').screenshot({ path: `${OUT}/v1402_ls_logos.png` });
await page.keyboard.press('Escape'); await page.locator('#mrConnect .icon-btn').first().click().catch(() => {});
await page.click('#mrDone').catch(() => {}); await page.click('#mrClose');
await page.click('nav button[data-tab="partners"]'); await page.click('#pFilterBtn'); await page.waitForSelector('#pFilterPanel');
await page.locator('.card:has(#partnerGrid), .card:has(#pFilterBtn)').first().screenshot({ path: `${OUT}/v1402_filter.png` }).catch(() => {});

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n== e2e-v1402: ${fails ? 'FAILURES' : 'all passed'}`);
process.exit(fails ? 1 : 0);

// v1.41.2 checks (the trackers are mocked, so no Google is needed): exchange / non-exchange (and speaking for ExRep)
// counts under the valid count, the LC comparison ranked by them, the MedApp cards ending level, the certificate's
// download icon clear of the text, and the MR "Archived" line with the rejection counts.
// node tools/e2e-v1412.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { leaderboard } from '../server/src/trackers.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const ex = [
  { row: 5, no: 1, event: 'Career Fair', attendees: 'Nadya', rep: 'Speaking Engagement', adv: 'Exchange Advocacy', status: 'valid', link: 'https://x.id/1' },
  { row: 6, no: 2, event: 'Seminar', attendees: 'Nadya', rep: 'Non Speaking Engagement', adv: 'Exchange Advocacy', status: 'valid', link: 'https://x.id/2' },
  { row: 7, no: 3, event: 'Expo', attendees: 'Darryl', rep: 'Speaking Engagement', adv: 'Non Exchange Advocacy', status: 'valid', link: 'https://x.id/3' },
  { row: 8, no: 4, event: 'Talk', attendees: 'Darryl', rep: 'Speaking Engagement', adv: 'Exchange Advocacy', status: 'invalid', link: 'https://x.id/4' },
];
const ma = [
  { row: 5, no: 1, pic: 'Yesha', focus: 'Exchange-Based', type: 'Press Release', partner: 'Girls Beyond', status: 'valid', link: 'https://girlsbeyond.com' },
  { row: 6, no: 2, pic: 'Yesha', focus: 'Non Exchange-Based', type: 'Article', partner: 'Good News', status: 'valid', link: 'https://goodnews.id' },
  { row: 7, no: 3, pic: 'Yesha', focus: 'Exchange-Based', type: 'Press Release', partner: 'Girls Beyond', status: 'invalid', link: 'https://girlsbeyond.com' },
];
const month = (kind, entries) => ({ ok: true, ym: now, months: [now], entries, comments: [], sheetUrl: 'https://docs.google.com/x', hasBlock: true, target: 10, board: leaderboard(kind, entries) });
const lcs = [
  { lc: 'AIESEC in UIN Jakarta', short: 'UIN Jakarta', us: false, valid: 9, invalid: 1, total: 10, split: { exchange: 2, nonExchange: 7, speaking: 1, nonSpeaking: 8 } },
  { lc: 'AIESEC in UI', short: 'UI', us: true, valid: 3, invalid: 1, total: 4, split: { exchange: 2, nonExchange: 1, speaking: 2, nonSpeaking: 1 } },
  { lc: 'AIESEC in UNEJ', short: 'UNEJ', us: false, valid: 5, invalid: 0, total: 5, split: { exchange: 5, nonExchange: 0, speaking: 4, nonSpeaking: 1 } },
  { lc: 'AIESEC in Surabaya', short: 'Surabaya', us: false, valid: 4, invalid: 0, total: 4, split: { exchange: 1, nonExchange: 3, speaking: 0, nonSpeaking: 4 } },
];

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
await page.route(/\/api\/trackers\/exrep\?/, (r) => json(r, month('exrep', ex)));
await page.route(/\/api\/trackers\/medapp\?/, (r) => json(r, month('medapp', ma)));
await page.route(/\/api\/trackers\/exrep\/compare\/tabs/, (r) => json(r, { ok: true, names: lcs.map((x) => x.lc), cached: true }));
await page.route(/\/api\/trackers\/exrep\/compare\?/, (r) => json(r, { ok: true, ym: now, lcs }));
await page.route(/\/api\/trackers\/exrep\/compare\/lc/, (r) => json(r, { ok: true, lc: lcs.find((x) => x.lc === new URL(r.request().url()).searchParams.get('tab')) })); // v1.55: one LC at a time

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');

/* ExRep */
await page.click('nav button[title="External Representation"]'); await page.waitForSelector('#lb_exrep #lbSplit');
const sp = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#lb_exrep .lb-splitc')].map((e) => [e.dataset.k, e.textContent.trim()])));
ok('ExRep: exchange / non-exchange and speaking / non-speaking counts (of the valid ones)', /^2 exchange$/.test(sp.exchange) && /^1 non-exchange$/.test(sp.nonExchange) && /^2 speaking$/.test(sp.speaking) && /^1 non-speaking$/.test(sp.nonSpeaking), JSON.stringify(sp));
await page.locator('#lb_exrep').screenshot({ path: `${OUT}/v1412_exrep.png` });
const cert = await page.evaluate(() => { const c = document.querySelector('#lb_exrep .cert'); if (!c) return null; const t = c.querySelector('.cert-text').getBoundingClientRect(), b = c.querySelector('.cert-dl').getBoundingClientRect(); const spans = [...c.querySelectorAll('.cert-text > *')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; }); return { textRight: Math.round(Math.max(...spans)), btnLeft: Math.round(b.left) }; });
ok('certificate: the download icon sits clear of the text (the card is longer)', cert && cert.btnLeft >= cert.textRight + 4, JSON.stringify(cert));
await page.locator('#lb_exrep .cert').screenshot({ path: `${OUT}/v1412_cert.png` });
await page.click('#compare_exrep'); await page.waitForSelector('#cmpMetric'); await page.waitForSelector('#compareDialog .cmp-pod', { timeout: 10000 });
ok('LC comparison: rank by Valid, Exchange, Non-exchange, Speaking or Non-speaking', (await page.locator('#cmpMetric button').allTextContents()).join('|') === 'Valid|Exchange|Non-exchange|Speaking|Non-speaking');
const firstName = async () => (await page.locator('#compareDialog .pod-name, #compareDialog .podium .p1 .pd-name, #compareDialog [class*="pod"] b').first().textContent().catch(() => '')).trim();
const order = async () => page.evaluate(() => [...document.querySelectorAll('#compareDialog .cmp-row')].filter((r) => r.offsetParent).map((r) => r.dataset.lc));
const pod = async () => page.evaluate(() => document.querySelector('#compareDialog .cmp-pod').textContent.replace(/\s+/g, ' '));
ok('…by Valid, UIN Jakarta leads', /UIN Jakarta\s*9 valid\s*10 sent[★\s]*1/.test(await pod()), await pod());
await page.click('#cmpMetric [data-m="exchange"]'); await page.waitForTimeout(200);
ok('…by Exchange, UNEJ leads (5 exchange of 5 valid)', /UNEJ\s*5 exchange\s*of 5 valid[★\s]*1/.test(await pod()), await pod());
await page.click('#cmpMetric [data-m="speaking"]'); await page.waitForTimeout(200);
ok('…by Speaking, the list re-ranks (UI, Surabaya after the podium)', /UNEJ\s*4 speaking\s*of 5 valid[★\s]*1/.test(await pod()) && JSON.stringify(await order()) === JSON.stringify(['Surabaya']), `${await pod()} ${JSON.stringify(await order())}`);
await page.locator('#compareDialog').screenshot({ path: `${OUT}/v1412_compare.png` });
await page.click('#compareDialog .cmp-x');

/* MedApp */
await page.click('nav button[title="Media Appearance"]'); await page.waitForSelector('#lb_medapp #lbSplit');
const ms = await page.evaluate(() => [...document.querySelectorAll('#lb_medapp .lb-splitc')].map((e) => e.textContent.trim()));
ok('MedApp: exchange-based / non-exchange-based counts', JSON.stringify(ms) === JSON.stringify(['1 exchange-based', '1 non-exchange-based']), JSON.stringify(ms));
await page.waitForTimeout(300);
const lvl = await page.evaluate(() => { const a = document.querySelector('#lb_medapp').getBoundingClientRect(), b = document.querySelector('#medappView .tr-list').getBoundingClientRect(); return [Math.round(a.top), Math.round(b.top), Math.round(a.bottom), Math.round(b.bottom)]; });
ok('MedApp: the leaderboard and Submissions cards start and end level', Math.abs(lvl[0] - lvl[1]) <= 1 && Math.abs(lvl[2] - lvl[3]) <= 1, JSON.stringify(lvl));
await page.locator('#medappView .tr-split').screenshot({ path: `${OUT}/v1412_medapp.png` });

/* MR line */
const mk = await page.evaluate(async () => { const r = await fetch('/api/mr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Kementrian UMKM', force: true }) }); return r.json(); });
const id = mk.id || mk.item?.id;
await page.evaluate(async (i) => fetch(`/api/mr/${i}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'dna', note: 'Asked us to stop contacting them' }) }), id);
await page.click('nav button[title="Market Research"]'); await page.waitForSelector('#mrRejectStats');
const line = await page.evaluate(() => { const c = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.round(r.top + r.height / 2); }; return [c('#mrShowArchived'), c('.mr-filters > label.check'), c('#mrRejectStats .mr-rejstat')]; });
ok('MR: “Archived” and “Do not approach 1” sit on one even line', Math.max(...line) - Math.min(...line) <= 1, JSON.stringify(line));
await page.locator('.mr-filters').screenshot({ path: `${OUT}/v1412_mrline.png` });

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

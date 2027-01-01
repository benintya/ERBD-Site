// v1.46 checks: NPS reveal on hover, card score row, filter layout, SnD polish, popups keep the top bar.
// (based on the v1.45 checks:) segmented overall NPS (avg | ER | BD), panes fading at the bottom, the download icon, speaker row
// (italic role, PIC before the date), SnD&FIN column widths, and Infoblasting weeks side by side.
// (setup copied from the v1.43 checks:) "Database" tab (partners | speakers, same height, each scrolling with a back-to-top button), the speaker
// row (skinny number, PIC icon, contact, LinkedIn logo, a score on every row, edit), the speaker tools on one line,
// overall NPS always shown, and SnD & Finished as its own tab (table on the left, survey due on the right).
// node tools/e2e-v143.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* ---------- the page (ESSM mocked) ---------- */
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const ym = today.slice(0, 7);
const term = (() => { const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)); const s = m >= 2 ? y : y - 1; return { from: `${s}-02-01`, to: `${s + 1}-01-31`, year: s + 1 }; })();
const partnersMock = [
  { id: 'p1', name: 'Puan Bisa', stakeholderGroup: '', contractStart: `${term.from}`, contractEnd: today, contacts: [{ role: 'coordinator', name: 'Zahara', gender: 'f', phone: '081234567890', email: 'z@puanbisa.id' }], logos: {}, updatedAt: '2026-12-01' },
  { id: 'p2', name: 'Indonesia Model ASEAN Meeting', contacts: [], logos: {}, updatedAt: '2026-12-01' },
  { id: 'p3', name: 'Girl Up UI', outreach: 'active', picAiesec: 'Tata', createdAt: '2026-12-20T00:00:00Z', contractStart: '', contractEnd: '', contacts: [{ role: 'representative', name: 'Dina', gender: 'x', phone: '0811111111' }], logos: {}, updatedAt: '2026-12-01' },
];
const scoresMock = (ask = true) => ({ ok: true, partners: { p1: { score: 10, n: 1, items: [{ name: 'Zahara', role: 'Head of Public Relations', at: '3/12/2026 13:49:15', rec: 10, sat: 10, why: 'Respon cepat dan sangat fleksibel', more: 'Kami merasa terbantu akan publikasi', survey: 'er' }] } },
  speakers: { sp1: { score: 7, n: 1, items: [{ name: 'Mutiara', role: 'Engineer', rec: 7, why: 'Briefing agak mendadak', more: 'Kirim TOR lebih awal' }] } },
  ask: ask ? [{ key: 'partner:indonesia model asean meeting 2026', kind: 'partner', survey: 'Indonesia Model ASEAN Meeting 2026', guess: { id: 'p2', name: 'Indonesia Model ASEAN Meeting' } }] : [],
  overall: { partner: 9.25, partnerN: 48, partnerEr: 9.33, partnerBd: 9.23, speaker: 8.5, speakerN: 12 }, unmatched: {}, errors: [] });
const speakersMock = { ok: true, term, speakers: [
  { id: 'sp1', name: 'Mutiara Prahastuti', role: 'ASEAN Digital Solution Engineer', event: 'LC Initiatives', institution: 'Microsoft', date: `${term.from.slice(0, 4)}-06-27`, pic: 'Nirwana', no: 13, site: true, whatsapp: '0812999', email: 'm@ms.com' },
  { id: 'essm:5', name: 'Anita Michiko Tamala', role: 'Professional Skill Mentor', event: 'AIESEC Future Leaders', institution: 'Apple Developer Academy', date: `${term.from.slice(0, 4)}-05-10`, pic: 'Lunar', no: 5, profile: 'https://www.linkedin.com/in/anita' },
  { id: 'essm:9', name: 'Old Speaker', role: 'Mentor', event: 'Old event', institution: '', date: '2020-01-01', pic: 'X', no: 1 }] };
const sndMock = { ok: true, ym, items: [
  { tab: 'er', row: 204, no: 1, name: 'Girl Up UI', pic: 'Tata', status: '', start: 'JUN 26', end: 'AUG 26', endMonth: ym, total: 1, supplies: [{ text: 'Instagram Story', proof: 'https://drive.google.com/x' }], checks: { newsletter: false, visit: false, invite: false, greeting: false, pps: false } },
  { tab: 'bd', row: 144, no: 1, name: 'Bank Jago', pic: 'Dea', status: 'Finish', start: 'JUN 26', end: 'AUG 26', endMonth: '2026-08', snd: true, finished: true, proof: '', checks: { newsletter: false, visit: false, invite: false, greeting: false, pps: true } }], errors: [] };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1290, height: 860 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
let asked = true; const posts = {};
await page.route(/\/api\/partners(\?|$)/, (r) => (r.request().method() === 'GET' ? json(r, partnersMock) : r.continue()));
await page.route(/\/api\/postexp\/scores/, (r) => json(r, scoresMock(asked)));
await page.route(/\/api\/postexp\/link/, (r) => { posts.link = r.request().postDataJSON(); asked = false; return json(r, { ok: true }); });
await page.route(/\/api\/speakers(\?|$)/, (r) => { if (r.request().method() === 'POST') { posts.speaker = r.request().postDataJSON(); return json(r, { ok: true, row: 37, no: 34, speaker: { id: 'spX', ...posts.speaker } }); } return json(r, speakersMock); });
await page.route(/\/api\/speakers\/[^/?]+$/, (r) => { posts.edit = { url: r.request().url(), method: r.request().method(), body: r.request().postDataJSON() }; return json(r, { ok: true, row: 5, speaker: { id: 'spE', ...posts.edit.body } }); });
const ibDays = []; for (let d = 1; d <= 31; d++) ibDays.push(`${ym}-${String(d).padStart(2, '0')}`);
const ibSlots = ibDays.flatMap((date) => ['08:00', '09:00', '10:00'].map((time) => ({ date, time, text: '', dept: '' })));
ibSlots.find((x) => x.date === `${ym}-02` && x.time === '09:00').text = 'ER - Partner Day (Ben)'; ibSlots.find((x) => x.date === `${ym}-02` && x.time === '09:00').dept = 'ER';
ibSlots.find((x) => x.date === `${ym}-03` && x.time === '10:00').text = 'TM - HR Tools (Ana)'; ibSlots.find((x) => x.date === `${ym}-03` && x.time === '10:00').dept = 'TM';
ibSlots.find((x) => x.date === `${ym}-04` && x.time === '08:00').text = 'EwA - Fair (Ika)'; ibSlots.find((x) => x.date === `${ym}-04` && x.time === '08:00').dept = 'EwA';
await page.route(/\/api\/infoblast(\?|$)/, (r) => json(r, { ok: true, slots: ibSlots, sheetUrl: 'https://docs.google.com/x' }));
let sndDelay = 0;
await page.route(/\/api\/snd(\?|$)/, async (r) => { if (r.request().method() === 'POST') { posts.snd = r.request().postDataJSON(); return json(r, { ok: true, partnered: posts.snd.checks.newsletter && posts.snd.checks.pps ? ['Girl Up UI'] : [] }); }
  if (sndDelay) await new Promise((res) => setTimeout(res, sndDelay)); return json(r, sndMock); });

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#speakersCard .sp-row');




/* overall NPS: ER and BD only on hover, right by Edit wall */
await page.waitForSelector('#partnerOverall:not(.none)');
const box0 = await page.evaluate(() => { const r = document.querySelector('#partnerOverall').getBoundingClientRect(); return [Math.round(r.width), getComputedStyle(document.querySelector('#partnerOverall .onps-tip')).opacity]; });
ok('ER and BD scores are hidden until you point at the average', box0[1] === '0', JSON.stringify(box0));
await page.hover('#partnerOverall .onps-avg'); await page.waitForTimeout(400);
const box1 = await page.evaluate(() => { const r = document.querySelector('#partnerOverall').getBoundingClientRect(); return [Math.round(r.width), getComputedStyle(document.querySelector('#partnerOverall .onps-tip')).opacity, document.querySelector('#editWall, #wallMode').getBoundingClientRect().top]; });
const box1b = await page.evaluate(() => document.querySelector('#editWall, #wallMode').getBoundingClientRect().top);
ok('…pointing at it shows the ER | BD bubble, and nothing around it moves', box1[1] === '1' && box1[0] === box0[0], JSON.stringify([box0, box1, box1b]));
await page.mouse.move(5, 500); await page.waitForTimeout(400);
const gap = await page.evaluate(() => Math.round(document.querySelector('#wallMode').getBoundingClientRect().left - document.querySelector('#partnerOverall').getBoundingClientRect().right));
ok('…the score sits right by Edit wall', gap >= 0 && gap <= 20, String(gap));

/* partner card: score and approach on one line, grey pill */
const gu = page.locator('.pcard[data-name="Girl Up UI"]');
const row = await gu.evaluate((c) => { const n = c.querySelector('.pcard-nps'), r = c.querySelector('.pf-pic'); const a = n.getBoundingClientRect(), b = r.getBoundingClientRect(); return { same: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 6, right: b.left > a.right, text: r.textContent.trim() }; });
ok('partner card: the PIC right next to the score', row.same && row.right && row.text.length > 0 && !/approach/i.test(row.text), JSON.stringify(row));
const pb = page.locator('.pcard[data-name="Puan Bisa"] .pcard-nps');
const grey = await pb.evaluate((e) => { const c = getComputedStyle(e).backgroundColor.match(/\d+(\.\d+)?/g).map(Number); return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); });
ok('…the score pill is grey (even a 10)', grey <= 12 && /10/.test(await pb.textContent()), String(grey));

/* filter */
await page.click('#pFilterBtn'); await page.waitForSelector('#pFilterPanel');
ok('partner sort starts on “Latest added”', await page.getAttribute('#pSort button.on', 'data-sort') === 'latest');
const fl = await page.evaluate(() => { const c = document.querySelector('#statusFilter').getBoundingClientRect(), o = document.querySelector('#reachFilter').getBoundingClientRect(), cat = document.querySelector('#pFilterPanel .cat-filter'); const btns = [...cat.children].map((b) => Math.round(b.getBoundingClientRect().top));
  return { sameLine: Math.abs(c.top - o.top) < 4 && o.left > c.right, catOneLine: btns.every((t) => t === btns[0]) }; });
ok('…contract and outreach on one line; categories on one line', fl.sameLine && fl.catOneLine, JSON.stringify(fl));
await page.locator('#pFilterPanel').screenshot({ path: `${OUT}/v146_filter.png` });
await page.keyboard.press('Escape'); await page.click('#pFilterBtn').catch(() => {}); await page.waitForTimeout(100);
if (await page.locator('#pFilterPanel').count()) await page.click('#pFilterBtn');
await page.screenshot({ path: `${OUT}/v146_database.png` });

/* SnD & Finished */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row');
sndDelay = 1500; await page.click('#sndCard .snd-month button[aria-label="Next month"]'); await page.waitForTimeout(300);
const spin = await page.evaluate(() => document.querySelector('#sndRefresh').hasAttribute('loading'));
ok('changing month: the refresh icon (Makara logo) animates while ESSM is read', spin);
await page.waitForTimeout(1600); sndDelay = 0;
await page.click('#sndCard .snd-month button[aria-label="Previous month"]'); await page.waitForSelector('#sndCard .snd-row[data-name="Girl Up UI"]'); await page.waitForTimeout(300);
const g = page.locator('#sndCard .snd-row[data-name="Girl Up UI"]');
ok('…and stops once read', await page.evaluate(() => !document.querySelector('#sndRefresh').hasAttribute('loading')));
ok('SnD chips are yellow (Makara)', await g.locator('.snd-chip.on').first().evaluate((e) => getComputedStyle(e).color) === 'rgb(122, 86, 0)');
ok('partner names in Montserrat bold, the rest in Lato', /montserrat/i.test(await g.locator('.snd-name b').evaluate((e) => getComputedStyle(e).fontFamily)) && Number(await g.locator('.snd-name b').evaluate((e) => getComputedStyle(e).fontWeight)) >= 700
  && /lato/i.test(await g.locator('.snd-pic').evaluate((e) => getComputedStyle(e).fontFamily)));
ok('the supplies button is a pencil', /Edit supply/.test(await g.locator('.snd-plus').getAttribute('aria-label')) && /M4 20h4/.test(await g.locator('.snd-plus path').getAttribute('d')));
await g.locator('.snd-plus').click(); await page.waitForSelector('#sndOverlay');
const rm = await page.evaluate(() => { const b = document.querySelector('#sndOverlay .snd-rm'), x = document.querySelector('#sndOverlay .form-card-head .icon-btn'); return { col: getComputedStyle(b).color, w: Math.round(b.getBoundingClientRect().width), xw: Math.round(x.getBoundingClientRect().width) }; });
ok('…removing an SnD is a small red bin, unlike the × that closes', rm.col === 'rgb(192, 57, 43)' && rm.w < rm.xw, JSON.stringify(rm));
const open = page.locator('#sndOverlay .fdrop-open').first();
ok('…an “open” button beside the proof link opens it', (await open.getAttribute('href')) === 'https://drive.google.com/x' && (await open.getAttribute('target')) === '_blank');
await page.locator('#sndOverlay').screenshot({ path: `${OUT}/v146_snd_edit.png` });
await page.click('#sndDone');
await g.locator('.snd-post').nth(0).locator('.gcheck').click(); await g.locator('.snd-post').nth(1).locator('.gcheck').click();
await g.locator('.snd-essm').click(); await page.waitForTimeout(700);
ok('Send to ESSM passes the Database partner; MR moves to Partnered when newsletter + survey are done', posts.snd?.partnerId === 'p3' && /MR → Partnered/.test(await g.locator('.snd-c-essm').textContent()), JSON.stringify(posts.snd));
await page.screenshot({ path: `${OUT}/v146_snd.png` });

/* popups keep the top bar (page scrolled down) */
await page.setViewportSize({ width: 1290, height: 560 });
await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(150);
await g.locator('.snd-post').nth(1).locator('.btn').click(); await page.waitForSelector('#msgOverlay');
const head = await page.evaluate(() => { const h = document.querySelector('#app > header').getBoundingClientRect(); const el = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2); const o = document.querySelector('#msgOverlay').getBoundingClientRect();
  return { top: Math.round(h.top), inHead: !!el?.closest('#app > header'), overlayTop: Math.round(o.top), headBottom: Math.round(h.bottom) }; });
ok('survey message popup: the top bar stays, the popup starts under it', head.top === 0 && head.inHead && Math.abs(head.overlayTop - head.headBottom) <= 2, JSON.stringify(head));
await page.screenshot({ path: `${OUT}/v146_msg.png` });
await page.click('#msgClose');
await page.setViewportSize({ width: 1290, height: 860 });
await page.click('nav button[data-tab="bc"]'); await page.waitForSelector('#bcWeeks .bc-wtab');
await page.click('#bcWeeks .bc-wtab[data-week="5"]').catch(() => {});
const free = page.locator('.bc-slot.open').first();
if (await free.count()) {
  await free.click(); await page.waitForSelector('.bc-overlay');
  const bh = await page.evaluate(() => { const h = document.querySelector('#app > header').getBoundingClientRect(), o = document.querySelector('.bc-overlay').getBoundingClientRect(); const el = document.elementFromPoint(h.left + 200, h.top + h.height / 2); return { overlayTop: Math.round(o.top), headBottom: Math.round(h.bottom), inHead: !!el?.closest('#app > header'), locked: getComputedStyle(document.documentElement).overflow }; });
  ok('Infoblasting booking popup: the top bar isn’t blurred, the page behind doesn’t scroll', Math.abs(bh.overlayTop - bh.headBottom) <= 2 && bh.inHead && bh.locked === 'hidden', JSON.stringify(bh));
  await page.screenshot({ path: `${OUT}/v146_bc_book.png` });
} else ok('Infoblasting booking popup (no free hour to test)', false);

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

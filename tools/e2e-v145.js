// v1.45 checks: segmented overall NPS (avg | ER | BD), panes fading at the bottom, the download icon, speaker row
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
  { id: 'p3', name: 'Girl Up UI', contractStart: '', contractEnd: '', contacts: [{ role: 'representative', name: 'Dina', gender: 'x', phone: '0811111111' }], logos: {}, updatedAt: '2026-12-01' },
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
await page.route(/\/api\/snd(\?|$)/, (r) => { if (r.request().method() === 'POST') { posts.snd = r.request().postDataJSON(); return json(r, { ok: true }); } return json(r, sndMock); });

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#speakersCard .sp-row');



/* overall NPS: avg | ER | BD, no answer count */
const ov = await page.evaluate(() => ({ segs: document.querySelectorAll('#partnerOverall .onps-seg').length, txt: document.querySelector('#partnerOverall .onps-avg').textContent, tip: document.querySelector('#partnerOverall .onps-tip')?.textContent.replace(/\s+/g, ' ').trim() }));
ok('partners’ overall: one Avg. NPS capsule; the bubble holds “ER 9.33 | BD 9.23”', ov.segs === 1 && /Avg\. NPS\s*9\.25/.test(ov.txt) && /^ER 9\.33\s*\|\s*BD 9\.23$/.test(ov.tip) && !/answers/.test(await page.textContent('#partnerOverall')), JSON.stringify(ov));
ok('speakers’ overall: just the average', await page.locator('#speakerOverall .onps-seg').count() === 1 && /Avg\. NPS\s*8\.5/.test(await page.textContent('#speakerOverall')) && !(await page.$('#speakerOverall .onps-tip')));

/* panes fade while there's more below */
const fade = await page.evaluate(() => { const m = getComputedStyle(document.querySelector('#pdMain')); return (m.maskImage || m.webkitMaskImage) || ''; });
ok('the partner pane fades at the bottom while there’s more to scroll', /linear-gradient/.test(fade), fade);
await page.evaluate(() => { const m = document.querySelector('#pdMain'); m.scrollTop = m.scrollHeight; m.dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(150);
ok('…and stops fading at the very end', !/linear-gradient/.test(await page.evaluate(() => { const m = getComputedStyle(document.querySelector('#pdMain')); return (m.maskImage || m.webkitMaskImage) || ''; })));
await page.evaluate(() => { const m = document.querySelector('#pdMain'); m.scrollTop = 0; m.dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(150);

/* download icon: one line with Titles (at a 1630px-wide window, like Ben's) */
await page.setViewportSize({ width: 1630, height: 900 }); await page.waitForTimeout(300);
const dl = await page.evaluate(() => { const b = document.querySelector('#downloadWall'), t = [...document.querySelectorAll('.wall-export .check')].find((x) => /Titles/.test(x.textContent)); const rb = b.getBoundingClientRect(), rt = t.getBoundingClientRect();
  return { text: b.textContent.trim(), svg: !!b.querySelector('svg'), w: Math.round(rb.width), same: Math.abs((rb.top + rb.bottom) / 2 - (rt.top + rt.bottom) / 2) < 12, label: b.getAttribute('aria-label') }; });
ok('download: an icon (no “Download PNG” words), on the same line as Titles', dl.text === '' && dl.svg && dl.w <= 60 && dl.same && dl.label === 'Download PNG', JSON.stringify(dl));
await page.screenshot({ path: `${OUT}/v145_database_wide.png` });
await page.setViewportSize({ width: 1290, height: 860 }); await page.waitForTimeout(300);

/* speaker row */
const mut = page.locator('#spList .sp-row[data-name="Mutiara Prahastuti"]');
ok('speaker role in italic', await mut.locator('.sp-role').evaluate((e) => getComputedStyle(e).fontStyle) === 'italic');
ok('…PIC first, then the event and the date', /^\s*Nirwana\s*LC Initiatives\s*27 Jun 2026/.test(await mut.locator('.sp-what').textContent()), await mut.locator('.sp-what').textContent());
await page.locator('#speakersCard').screenshot({ path: `${OUT}/v145_speakers.png` });
await page.screenshot({ path: `${OUT}/v145_database.png` });

/* SnD&FIN */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row');
const w = await page.$$eval('#sndCard .snd-th > span', (s) => s.map((x) => Math.round(x.getBoundingClientRect().width)));
ok('SnD&FIN: no separate PIC column since v1.48 (it sits under the partner)', w.length === 5 && w[0] >= 150, JSON.stringify(w));
const due = await page.$$eval('#sndDueList .snd-due-row .btn', (b) => b.map((x) => Math.round(x.getBoundingClientRect().height)));
ok('…“Send now” stays on one line in the survey list', due.every((h) => h <= 40), JSON.stringify(due));
ok('…the survey list is wider (≥ 300px)', await page.evaluate(() => document.querySelector('#sndDue').getBoundingClientRect().width) >= 300);
await page.screenshot({ path: `${OUT}/v145_snd.png` });

/* Infoblasting: weeks side by side */
await page.click('nav button[data-tab="bc"]'); await page.waitForSelector('#bcWeeks .bc-wtab');
const tabs = await page.$$eval('#bcWeeks .bc-wtab', (b) => b.map((x) => { const r = x.getBoundingClientRect(); return { top: Math.round(r.top), left: Math.round(r.left), on: x.classList.contains('on'), t: x.textContent.replace(/\s+/g, ' ').trim() }; }));
ok('Infoblasting: weeks in one row, side by side', tabs.length >= 5 && tabs.every((t) => t.top === tabs[0].top) && tabs.every((t, i) => !i || t.left > tabs[i - 1].left), JSON.stringify(tabs.map((t) => [t.top, t.left])));
ok('…each says just the week and its dates (v1.49: no departments, no count)', /Week 1/.test(tabs[0].t) && /1–5|1-5/.test(tabs[0].t) && !/booked|ER|TM/.test(tabs[0].t), tabs[0].t);
ok('…the week cards are skinny (≤ 160px)', await page.evaluate(() => [...document.querySelectorAll('.bc-wtab')].every((b) => b.getBoundingClientRect().width <= 160)));
ok('…one week shown at a time, the legend row is gone', await page.locator('.bc-week').count() === 1 && tabs.filter((t) => t.on).length === 1 && await page.locator('#bcLegend').count() === 0);
await page.click('#bcWeeks .bc-wtab[data-week="1"]'); await page.waitForTimeout(150);
ok('…clicking a week shows its hours', await page.getAttribute('.bc-week', 'data-week') === '1' && await page.locator(`.bc-slot[data-slot="${ym}-02 09:00"]`).count() === 1);
await page.screenshot({ path: `${OUT}/v145_infoblast.png` });

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

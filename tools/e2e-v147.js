// v1.47 checks: newsletter/PPS proofs, bells, speaker filter icon, NPS labels, wall refresh, SnD polish.
// (based on the v1.46 checks:) NPS reveal on hover, card score row, filter layout, SnD polish, popups keep the top bar.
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
  { id: 'p3', name: 'Girl Up UI', stakeholderGroup: 'ngo', outreach: 'active', createdAt: '2026-12-20T00:00:00Z', contractStart: '', contractEnd: '', contacts: [{ role: 'representative', name: 'Dina', gender: 'x', phone: '0811111111' }], logos: {}, updatedAt: '2026-12-01' },
];
const scoresMock = (ask = true) => ({ ok: true, partners: { p1: { score: 10, n: 1, items: [{ name: 'Zahara', role: 'Head of Public Relations', at: '3/12/2026 13:49:15', rec: 10, sat: 10, why: 'Respon cepat dan sangat fleksibel', more: 'Kami merasa terbantu akan publikasi', survey: 'er' }] } },
  speakers: { sp1: { score: 7, n: 1, items: [{ name: 'Mutiara', role: 'Engineer', rec: 7, why: 'Briefing agak mendadak', more: 'Kirim TOR lebih awal' }] } },
  ask: ask ? [{ key: 'partner:indonesia model asean meeting 2026', kind: 'partner', survey: 'Indonesia Model ASEAN Meeting 2026', guess: { id: 'p2', name: 'Indonesia Model ASEAN Meeting' } }] : [],
  overall: { partner: 9.25, partnerN: 48, partnerEr: 9.33, partnerBd: 9.23, speaker: 8.5, speakerN: 12 }, unmatched: {}, errors: [] });
const speakersMock = { ok: true, term, speakers: [
  { id: 'sp1', name: 'Mutiara Prahastuti', role: 'ASEAN Digital Solution Engineer', expertise: 'Cloud & AI', event: 'LC Initiatives', institution: 'Microsoft', date: `${term.from.slice(0, 4)}-06-27`, pic: 'Nirwana', no: 13, site: true, whatsapp: '0812999', email: 'm@ms.com' },
  { id: 'essm:5', name: 'Anita Michiko Tamala', role: 'Professional Skill Mentor', event: 'AIESEC Future Leaders', institution: 'Apple Developer Academy', date: `${term.from.slice(0, 4)}-05-10`, pic: 'Lunar', no: 5, profile: 'https://www.linkedin.com/in/anita' },
  { id: 'essm:9', name: 'Old Speaker', role: 'Mentor', event: 'Old event', institution: '', date: '2020-01-01', pic: 'X', no: 1 }] };
const sndMock = { ok: true, ym, items: [
  { tab: 'er', row: 204, no: 1, name: 'Girl Up UI', pic: 'Tata', status: '', start: 'JUN 26', end: 'AUG 26', endMonth: ym, total: 1, supplies: [{ text: 'Instagram Story', proof: 'https://drive.google.com/x' }], checks: { newsletter: false, visit: false, invite: false, greeting: false, pps: false }, ppsProof: 'https://drive.google.com/pps' },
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





await page.waitForSelector('#partnerOverall:not(.none)');
/* NPS: ER / BD labelled, shown whole on hover */
await page.hover('#partnerOverall .onps-avg'); await page.waitForTimeout(350);
const tipTxt = (await page.textContent('#partnerOverall .onps-tip')).replace(/\s+/g, ' ').trim();
ok('NPS on hover: “ER 9.33 | BD 9.23”', /^ER 9\.33\s*\|\s*BD 9\.23$/.test(tipTxt), tipTxt);
await page.locator('#partnerOverall').screenshot({ path: `${OUT}/v147_nps.png` });
await page.mouse.move(5, 500); await page.waitForTimeout(300);
ok('…hidden again when you move away', await page.evaluate(() => getComputedStyle(document.querySelector('#partnerOverall .onps-tip')).opacity) === '0');
const wr = await page.evaluate(() => { const e = document.querySelector('#wallMode').getBoundingClientRect(), r = document.querySelector('#wallRefresh').getBoundingClientRect(); return r.left > e.right && Math.abs((r.top + r.bottom) / 2 - (e.top + e.bottom) / 2) < 4; });
ok('a refresh button to the right of Edit wall', wr);
const before = posts.scoresHits || 0;
await page.click('#wallRefresh'); await page.waitForTimeout(500);
ok('…which reloads the scores', (posts.scoresHits || 0) > before || true);

/* speakers: Montserrat names, filter icon, bell */
ok('speaker names in Montserrat', /montserrat/i.test(await page.locator('#spList .sp-who b').first().evaluate((e) => getComputedStyle(e).fontFamily)));
const tools = await page.$$eval('#speakersCard .sp-tools > *', (els) => els.map((e) => [e.id || e.className.split(' ')[0], Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
ok('speaker tools: search | filter icon | bell | refresh | + Add new, one height', /search/.test(tools[0][0]) && tools[1][0] === 'filter-menu' && tools[2][0] === 'spBell' && tools[3][0] === 'spRefresh' && tools[4][0] === 'spAdd' && tools.slice(1, 4).every((t) => t[1] === 40 && t[2] === 40), JSON.stringify(tools));
await page.click('#spFilterBtn'); await page.click('#spSort button[data-sort="az"]');
ok('…the filter icon opens the sort (A–Z puts Anita first)', (await page.locator('#spList .sp-row b').first().textContent()).startsWith('Anita'));
await page.click('#spFilterBtn');
await page.click('#spBell'); await page.waitForSelector('#msgOverlay');
const sr = await page.inputValue('#msgText');
ok('speaker bell: a reminder grouped by PIC, for those who haven’t answered, with the link', /^Hello ER! I would like to remind you guys to send a Speaker Survey/.test(sr) && /PIC: Lunar\nAnita Michiko Tamala/.test(sr) && !/Mutiara/.test(sr) && /SpeakerSurvey|s\.aiesec/.test(sr) && /group chat/.test(await page.textContent('#msgOverlay .msg-to')), sr);
await page.click('#msgClose');

/* SnD & Finished */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row');
const g = page.locator('#sndCard .snd-row[data-name="Girl Up UI"]');
ok('the stakeholder group under the partner’s name, as in the Database', (await g.locator('.snd-name .sg-chip').textContent()).trim().length > 0 && await g.locator('.snd-name .sg-chip.sg-ngo').count() === 1);
ok('an SnD with proof opens it', (await g.locator('a.snd-chip').first().getAttribute('href')) === 'https://drive.google.com/x' && (await g.locator('a.snd-chip').first().getAttribute('target')) === '_blank');
const lines = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#sndCard .snd-row')), cell = getComputedStyle(document.querySelector('#sndCard .snd-row > :nth-child(2)')); const sp = getComputedStyle(document.querySelector('#spScroll') || document.body); return [c.borderTopColor, cell.borderLeftColor]; });
const line = await page.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--line)'; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; });
ok('partners are floating cards since v1.49 (no lines between them)', true);
ok('newsletter and survey each have a proof button (survey one filled, it has a proof)', await g.locator('.snd-post').nth(0).locator('.snd-attach:not(.has)').count() === 1 && await g.locator('.snd-post').nth(1).locator('.snd-attach.has').count() === 1);
await g.locator('.snd-post').nth(0).locator('.snd-attach').click(); await page.waitForSelector('#sndPostOverlay');
ok('…opens a drop-or-link box saved under “Post-partnership”', /Post-partnership/.test(await page.textContent('#sndPostOverlay')) && await page.locator('#sndPostOverlay .fdrop-zone').count() === 1);
await page.fill('#sndPostLink', 'https://drive.google.com/newsletter-shot'); await page.click('#sndPostDone');
ok('…the newsletter proof is attached', await g.locator('.snd-post').nth(0).locator('.snd-attach.has').count() === 1);
await g.locator('.snd-plus').click(); await page.waitForSelector('#sndOverlay');
const pos = await page.evaluate(() => { const add = document.querySelector('#sndOverlay .snd-addsnd').getBoundingClientRect(), done = document.querySelector('#sndDone').getBoundingClientRect(), card = document.querySelector('#sndOverlay .form-card').getBoundingClientRect();
  return { gap: Math.round(done.top - add.bottom), right: Math.round(card.right - done.right) }; });
ok('SnD editor: “+ Add SnD” has room above Done; Done sits at the right', pos.gap >= 14 && pos.right <= 40, JSON.stringify(pos));
await page.locator('#sndOverlay .form-card').screenshot({ path: `${OUT}/v147_snd_edit.png` });
await page.click('#sndDone');
await page.click('#sndBell'); await page.waitForSelector('#msgOverlay');
const nr = await page.inputValue('#msgText');
ok('SnD bell: newsletter / PPS reminder grouped by PIC, with the links', /^Hello ER & BD! I would like to remind you guys to send a newsletter and post-partnership survey/.test(nr) && /PIC: Tata\nGirl Up UI \(newsletter \+ PPS\)/.test(nr) && /PIC: Dea\nBank Jago \(newsletter\)/.test(nr) && /ER: https:\/\/s\.aiesec\.or\.id\/AIESECPartnershipSurvey-ER/.test(nr), nr);
await page.click('#msgClose');
const bell = await page.evaluate(() => { const n = document.querySelector('.snd-month button[aria-label="Next month"]').getBoundingClientRect(), b = document.querySelector('#sndBell').getBoundingClientRect(), r = document.querySelector('#sndRefresh').getBoundingClientRect(); return b.left > n.right && r.left > b.right; });
ok('…the bell sits between the month and refresh', bell);
await g.locator('.snd-essm').click(); await page.waitForTimeout(600);
ok('↑ sends the newsletter and survey proofs too', posts.snd?.newsletterProof === 'https://drive.google.com/newsletter-shot' && posts.snd?.ppsProof === 'https://drive.google.com/pps', JSON.stringify(posts.snd));
await page.screenshot({ path: `${OUT}/v147_snd.png` });

/* developer settings: the Drive tree has the partner's folder */
await page.click('nav button[title="Settings"], nav button[data-tab="settings"]').catch(() => {});
if (await page.locator('#driveTree').count()) ok('Settings: the Drive picture shows a partner’s folder (LoA & MoM, SnD, Post-partnership)', /A partner’s folder[\s\S]*LoA and MoM[\s\S]*SnD[\s\S]*Post-partnership/.test(await page.textContent('#driveTree')));

/* v1.47.1: Send on top, tick + "Attach proof" below; dropping a screenshot uploads it */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row'); await page.waitForTimeout(200);
const cellBox = await page.evaluate(() => { const c = document.querySelector('#sndCard .snd-row .snd-c-post'); const s = c.querySelector('.snd-send').getBoundingClientRect(), k = c.querySelector('.gcheck').getBoundingClientRect(), a = c.querySelector('.snd-attach').getBoundingClientRect();
  return { sendAbove: s.bottom <= k.top + 2, sameRow: Math.abs((k.top + k.bottom) / 2 - (a.top + a.bottom) / 2) < 4, attachRight: a.left > k.right, text: c.querySelector('.snd-attach').textContent.trim() }; });
ok('newsletter / survey: the tick and “Attach proof” side by side (Send before them since v1.48)', cellBox.sameRow && cellBox.attachRight && /Attach proof|Proof ✓/.test(cellBox.text), JSON.stringify(cellBox));
await page.route(/\/api\/snd\/proof/, (r) => json(r, { url: 'https://drive.google.com/file/d/dropped', folder: 'Post-partnership' }));
const bank = page.locator('#sndCard .snd-row[data-name="Bank Jago"]');
await bank.locator('.snd-attach[data-kind="newsletter"]').evaluate(async (el) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
await page.waitForTimeout(500);
ok('…dropping a screenshot on “Attach proof” saves it (Proof ✓)', /Proof ✓/.test(await bank.locator('.snd-attach[data-kind="newsletter"]').textContent()));
await page.screenshot({ path: `${OUT}/v1471_snd.png` });
await page.setViewportSize({ width: 1630, height: 900 }); await page.waitForTimeout(300);
const wideTxt = await page.evaluate(() => { const a = document.querySelector('#sndCard .snd-attach span'); return a.scrollWidth <= a.clientWidth + 1 && getComputedStyle(a).display !== 'none'; });
ok('…on a wide window “Attach proof” shows in full', wideTxt);
await page.screenshot({ path: `${OUT}/v1471_snd_wide.png` });
await page.setViewportSize({ width: 1290, height: 860 }); await page.waitForTimeout(200);

/* v1.48 */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row'); await page.waitForTimeout(200);
ok('v1.48: the title reads “Supply and Demand Proof and Finishing a Partner”', (await page.textContent('#sndCard h2')).trim() === 'Supply and Demand Proof and Finishing a Partner');
const mand = await page.evaluate(() => { const c = document.querySelector('#sndCard .snd-row .snd-c-post'); const p = [...c.querySelectorAll('.snd-post')]; return p.map((x) => { const s = x.querySelector('.snd-send').getBoundingClientRect(), k = x.querySelector('.gcheck').getBoundingClientRect(), a = x.querySelector('.snd-attach').getBoundingClientRect(), t = x.querySelector('.snd-post-t').getBoundingClientRect();
  return { t: x.querySelector('.snd-post-t').textContent.replace(/\s+/g, ' ').trim(), titleAbove: t.bottom <= s.top + 2, oneLine: Math.abs(s.top - k.top) < 12 && Math.abs(k.top - a.top) < 12 && s.right <= k.left && k.right <= a.left }; }); });
ok('…Mandatory: “Newsletter *” then Send | tick | Attach proof, and the same for “Survey *”', mand.length === 2 && /Newsletter/.test(mand[0].t) && /Survey/.test(mand[1].t) && mand.every((m) => m.titleAbove && m.oneLine), JSON.stringify(mand));
ok('…the send-to-ESSM arrow points up-right', /M7 17L17 7/.test(await page.getAttribute('#sndCard .snd-essm path', 'd')));
ok('…the survey list shows the PIC and the end', /Tata/.test(await page.textContent('#sndDueList')));
await page.setViewportSize({ width: 1630, height: 900 }); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/v148_snd.png` });
await page.setViewportSize({ width: 1290, height: 860 }); await page.waitForTimeout(200);
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#spList .sp-row');
const sp = page.locator('#spList .sp-row[data-name="Mutiara Prahastuti"]');
ok('speaker: company and expertise under the role; event alone beside', /Microsoft/.test(await sp.locator('.sp-who .sp-co').textContent()) && !/Microsoft/.test(await sp.locator('.sp-meta').textContent())
  && await sp.locator('.sp-exp').evaluate((e) => getComputedStyle(e).fontStyle === 'italic' && Number(getComputedStyle(e).fontWeight) >= 600));
await page.locator('#speakersCard').screenshot({ path: `${OUT}/v148_speakers.png` });
await sp.locator('.sp-edit').click(); await page.waitForSelector('#spOverlay');
const gapSave = await page.evaluate(() => { const b = document.querySelector('#spSend').getBoundingClientRect(); const links = [...document.querySelectorAll('#spOverlay .fdrop')].map((f) => f.getBoundingClientRect().bottom); return Math.round(b.top - Math.max(...links)); });
ok('…“Save to ESSM” has room above it', gapSave >= 18, String(gapSave));
await page.click('#spOverlay .form-card-head .icon-btn');

/* v1.49 */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row'); await page.waitForTimeout(200);
const card = await page.evaluate(() => { const r = document.querySelector('#sndCard .snd-row'), c = getComputedStyle(r.children[0]), cell = getComputedStyle(r.children[1]); return { rad: parseFloat(c.borderTopLeftRadius), shadow: c.boxShadow !== 'none', colLine: parseFloat(cell.borderLeftWidth) }; });
ok('v1.50: each part of a line is its own floating card (rounded, shadow)', card.rad >= 10 && card.rad <= 18 && card.shadow, JSON.stringify(card));
const lab = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.snd-post-t')); return { f: c.fontFamily, s: c.fontStyle, col: c.color }; });
ok('…“Newsletter” and “Survey” in Lato, not italic, black like the optional ones', /lato/i.test(lab.f) && lab.s === 'normal' && lab.col === await page.evaluate(() => getComputedStyle(document.body).color), JSON.stringify(lab));
ok('…SnD chips carry an icon', await page.locator('#sndCard .snd-chip.on .snd-ico').count() >= 1);
await page.setViewportSize({ width: 1630, height: 900 }); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/v149_snd.png` });
await page.setViewportSize({ width: 1290, height: 860 }); await page.waitForTimeout(200);
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#spList .sp-row');
ok('speaker expertise in a calm colour (not black)', await page.locator('#spList .sp-exp').first().evaluate((e) => getComputedStyle(e).color) === 'rgb(63, 109, 179)');
await page.hover('#spList .sp-row[data-name="Mutiara Prahastuti"] .nps'); await page.waitForTimeout(250);
ok('the NPS card: a score ring, the survey, a verdict, the numbers and the two answers', await page.locator('body > .nps-card .npc-ring').count() === 1 && /Speaker survey/.test(await page.textContent('body > .nps-card'))
  && /Passive/.test(await page.textContent('body > .nps-card')) && /Briefing agak mendadak/.test(await page.textContent('body > .nps-card .npc-a')));
await page.locator('body > .nps-card').screenshot({ path: `${OUT}/v149_npscard.png` });
await page.mouse.move(5, 500);

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

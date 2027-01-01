// v1.42 checks: speakers next to the Partner Database, survey scores (cards, overall, reasons on hover, "is this the
// same?"), SnD & finished partners (send to ESSM, survey due, ready messages), and the developer settings.
// ESSM is mocked (no Google needed); the parsers are checked on ESSM-shaped rows.
// node tools/e2e-v142.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { parseSurvey, parseSpeakers, parseXp, xpCols, joinScores, quarterOf, parseDay, monthOfText } from '../server/src/postexp.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* ---------- parsers (ESSM-shaped rows) ---------- */
const survey = [['AIESEC in UI'], ['Timestamp', 'What is your name?', 'What is the institution/company that you represent?', 'What is your role?', 'What AIESEC Chapter are you working with?', 'Overall, how satisfied are you with our partnership?', 'Why did you give that score?', 'From range 1-10, how would you recommend partnering with AIESEC to your friends, colleagues or family?', 'During the partnership, are all of the agreements between the two parties implemented?', 'Could you explain the option you choose?'],
  ['48', '', '', '', '', '9.23', '', '9.25'], [], [],
  ['3/12/2026 13:49:15', 'Zahara', 'Puan Bisa', 'Head of Public Relations', 'AIESEC in UI', '10', 'Respon cepat dan sangat fleksibel', '10', 'Yes (Ya)', 'Kami merasa terbantu akan publikasi'],
  ['3/16/2026 8:33:45', 'Indra', 'Indonesia Model ASEAN Meeting 2026', 'Second Secretary', 'AIESEC in UI', '7', 'Berjalan lancar tapi intensitas kerja di bawah ekspektasi', '8', 'Some of it (Beberapa)', 'Dijalankan sesuai, tapi tidak sering']];
const ans = parseSurvey(survey, 'er');
ok('surveys: answers read from under the “Timestamp” header (summary rows skipped)', ans.length === 2 && ans[0].rec === 10 && ans[0].why.startsWith('Respon') && ans[0].more.startsWith('Kami'));
{ const live = [['AIESEC in UI'], survey[1], ['1', '', '', '', '', '10', '', '10'], [], ['#N/A', '180dc ub', '', '', '', '10', 'jelek', '10', 'ya iya']];
  const a2 = parseSurvey(live, 'er');
  ok('…ESSM rows with #N/A or no timestamp still count (the summary row doesn’t); institution falls back to the name', a2.length === 1 && a2[0].name === '180dc ub' && joinScores(a2, [{ id: 'x', name: '180DC UB' }], {}, 'partner').byId.x?.score === 10); }
const j = joinScores(ans, [{ id: 'p1', name: 'Puan Bisa' }, { id: 'p2', name: 'Indonesia Model ASEAN Meeting' }], {}, 'partner');
ok('…a sure match joins by itself; a likely one is asked', j.byId.p1?.score === 10 && j.ask.length === 1 && j.ask[0].guess.id === 'p2');
ok('…the overall score is the plain average', j.overall === 9);
ok('…once someone answers “yes”, it joins', joinScores(ans, [{ id: 'p2', name: 'Indonesia Model ASEAN Meeting' }], { 'partner:indonesia model asean meeting 2026': { to: 'p2' } }, 'partner').byId.p2?.score === 8);
const spk = parseSpeakers([['SPEAKERS DATABASE'], ['NO', 'NAME', 'EVENT/PROJECT', 'DATE OF EVENT/PROJECT', 'INSTITUTION', 'ROLE', 'EXPERTISE', 'LINKEDIN/INSTAGRAM', 'WHATSAPP', 'EMAIL', 'PIC FROM AIESEC'].map((x, i) => (i === 0 ? x : x)), ['', '33'],
  ['1', 'Carmelia', 'Incoming Global Volunteer', '21 June 2026', 'Rumah Dandelion', 'CMO', 'Childhood Educator', 'https://www.linkedin.com/in/x', '62 812', 'a@b.c', 'Anra']].map((r) => ['', ...r]));
ok('speakers: read from ESSM without WhatsApp / e-mail (contacts only go site → ESSM)', spk.length === 1 && spk[0].date === '2026-06-21' && !('whatsapp' in spk[0]) && !('email' in spk[0]));
ok('…dates: “21 June 2026”, “6/12/2026” (month/day)', parseDay('6/12/2026') === '2026-06-12' && parseDay('21 June 2026') === '2026-06-21');
const er12 = [['', 'NO', "PARTNER'S NAME", ...Array(17).fill(''), 'PIC FROM AIESEC'], ['', '', '', ...Array(24).fill(''), 'Start', 'End', '', 'Supply & Demand Implementation'],
  ['', '', '', ...Array(27).fill(''), 'TOTAL SnD', 'Supply 1', 'Proof', 'Supply 2', 'Proof', ...Array(12).fill(''), 'Newsletter', 'Partner Visit', 'Invitation to AIESEC Event', 'Greeting Cards', 'Post-Partnership Scorecard'],
  [], ['', '👇August'], ['', '1', 'Girl Up UI', ...Array(17).fill(''), 'Tata', ...Array(6).fill(''), 'JUN 26', 'AUG 26', '', '2', 'Instagram Story', 'Here', 'Broadcast', 'Here', ...Array(12).fill(''), 'TRUE', 'FALSE', 'FALSE', 'FALSE', 'FALSE']];
const xp = parseXp(er12, 'er', 'August', { '6,33': 'https://drive.google.com/x' });
ok('SnD: ER 1.2 columns found by their headers; a month’s partners with supplies, proofs and checks', xpCols(er12, 'er').supplies.length === 2 && xp.length === 1 && xp[0].supplies[0].proof === 'https://drive.google.com/x' && xp[0].checks.newsletter && !xp[0].checks.pps && xp[0].endMonth === '2026-08', JSON.stringify(xp[0]));
ok('…quarters run Feb–Apr, May–Jul, Aug–Oct, Nov–Jan', quarterOf('2026-12-27').key === '2026-Q4' && quarterOf('2027-01-15').key === '2026-Q4' && quarterOf('2026-02-01').key === '2026-Q1' && quarterOf('2026-08-01').key === '2026-Q3');
ok('…“Sept 26” and “AUG 26” are months', monthOfText('Sept 26') === '2026-09' && monthOfText('AUG 26') === '2026-08');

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
  overall: { partner: 9.25, partnerN: 48, speaker: 8.5, speakerN: 12 }, unmatched: {}, errors: [] });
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
const ctx = await browser.newContext({ viewport: { width: 1520, height: 950 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
let asked = true; const posts = {};
await page.route(/\/api\/partners(\?|$)/, (r) => (r.request().method() === 'GET' ? json(r, partnersMock) : r.continue()));
await page.route(/\/api\/postexp\/scores/, (r) => json(r, scoresMock(asked)));
await page.route(/\/api\/postexp\/link/, (r) => { posts.link = r.request().postDataJSON(); asked = false; return json(r, { ok: true }); });
await page.route(/\/api\/speakers(\?|$)/, (r) => { if (r.request().method() === 'POST') { posts.speaker = r.request().postDataJSON(); return json(r, { ok: true, row: 37, no: 34, speaker: { id: 'spX', ...posts.speaker } }); } return json(r, speakersMock); });
await page.route(/\/api\/snd(\?|$)/, (r) => { if (r.request().method() === 'POST') { posts.snd = r.request().postDataJSON(); return json(r, { ok: true }); } return json(r, sndMock); });

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#speakersCard .sp-row');

const lay = await page.evaluate(() => { const a = document.querySelector('#pardatCard').getBoundingClientRect(), b = document.querySelector('#speakersCard').getBoundingClientRect(), w = document.querySelector('#logoWall').getBoundingClientRect(); return { pardatRight: Math.round(a.right), spLeft: Math.round(b.left), spTop: Math.round(b.top), wallTop: Math.round(w.top) }; });
ok('speakers sit right next to the Partner Database', lay.spLeft > lay.pardatRight && Math.abs(lay.spTop - lay.wallTop) < 6, JSON.stringify(lay));
ok(`…headed “Our ${term.year} Speakers” with the overall speaker score`, (await page.textContent('#speakersCard h2')).trim() === `Our ${term.year} Speakers` && /8\.5/.test(await page.textContent('#speakerOverall')));
ok('…only this term’s speakers (earlier ones behind a tick)', await page.locator('#spList .sp-row').count() === 2 && !(await page.textContent('#spList')).includes('Old Speaker'));
await page.check('#spAll'); ok('…“Show earlier terms too” shows them', await page.locator('#spList .sp-row').count() === 3); await page.uncheck('#spAll');
await page.click('#spFilterBtn'); await page.click('#spSort button[data-sort="az"]'); await page.click('#spFilterBtn'); ok('…sort A–Z', (await page.locator('#spList .sp-row b').first().textContent()).startsWith('Anita'));
await page.fill('#spSearch', 'microsoft'); ok('…search by institution', await page.locator('#spList .sp-row').count() === 1); await page.fill('#spSearch', '');
const row = page.locator('#spList .sp-row[data-name="Mutiara Prahastuti"]');
ok("…a row: name & role, event & institution, date & PIC, contact, score", /ASEAN Digital Solution Engineer/.test(await row.textContent()) && /Microsoft/.test(await row.textContent()) && /Nirwana/.test(await row.textContent()) && await row.locator('.sp-pic svg').count() === 1 && await row.locator(".nps").count() === 1);
await row.locator('.nps').hover(); await page.waitForTimeout(150);
ok('…pointing at the score shows the two reasons', await page.locator('body > .nps-pop').isVisible() && /Briefing agak mendadak/.test(await page.textContent('body > .nps-pop')) && /Kirim TOR lebih awal/.test(await page.textContent('body > .nps-pop')));
await page.locator('#speakersCard').screenshot({ path: `${OUT}/v142_speakers.png` });
await row.locator('.sp-cview').click(); ok('…contacts kept on the site open from the contact icon', /WhatsApp · 0812999/.test(await page.locator('.sp-cpop').textContent()));
{ const bx = await page.locator('.sp-cpop').boundingBox(); const vw = page.viewportSize(); const btn = await row.locator('.sp-cview').boundingBox();
  const hit = await page.evaluate(() => { const el = document.querySelector('.sp-cpop'); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el.contains(top); });
  ok('…the contact pop-up is whole on screen, under its button, on top of everything', bx && bx.x >= 0 && bx.x + bx.width <= vw.width && bx.y >= 0 && bx.y + bx.height <= vw.height && Math.abs(bx.x - btn.x) < 20 && hit, JSON.stringify({ bx, btn })); } await row.locator('.sp-cview').click();

/* partner scores */
ok('Our partners: the overall partner score in the heading', /9\.3|9\.2/.test(await page.textContent('#partnerOverall')) && !/answers/.test(await page.textContent('#partnerOverall')));
const card = page.locator('#partnerGrid .pcard[data-name="Puan Bisa"]');
ok('partner card: its score up front', /NPS\s*10/.test(await card.locator('.nps').textContent()));
await card.locator('.nps').hover(); await page.waitForTimeout(150);
ok('…with the reasons on hover', /Respon cepat/.test(await page.textContent('body > .nps-pop')) && /terbantu/.test(await page.textContent('body > .nps-pop')));
{ const b = await card.boundingBox(); await page.screenshot({ path: `${OUT}/v142_cards.png`, clip: { x: Math.max(0, b.x - 120), y: b.y - 10, width: 560, height: b.height + 220 } }); }
ok('“Is this the same?”: a likely match is asked', /Indonesia Model ASEAN Meeting 2026/.test(await page.textContent('#npsAsk')));
await page.locator('#npsAsk').screenshot({ path: `${OUT}/v142_ask.png` });
await page.click('#npsAsk .btn:has-text("Yes, same")'); await page.waitForTimeout(400);
ok('…“Yes, same” joins it (once) and the question goes away', posts.link?.to === 'p2' && await page.locator('#npsAsk').count() === 0);

/* add a speaker */
await page.click('#spAdd'); await page.waitForSelector('#spOverlay');
const ov = await page.evaluate(() => getComputedStyle(document.querySelector('#spOverlay')).position);
ok('+ Add new: a small popup over a darkened page', ov === 'fixed' && await page.locator('#spOverlay #spMomFile[accept="application/pdf"]').count() === 1 && await page.locator('#spOverlay #spLoaFile[accept="application/pdf"]').count() === 1);
await page.click('#spSend'); ok('…the required fields are marked', /Fill in/.test(await page.textContent('#spErr')) && await page.locator('#spName.bad').count() === 1);
await page.fill('#spName', 'Charlene Li'); await page.fill('#spEvent', 'LC Initiatives'); await page.fill('#spDate', `${term.from.slice(0, 4)}-08-06`); await page.fill('#spRole', 'Fortune 500 Advisor');
await page.fill('#spWa', '0812 1111 2222'); await page.fill('#spMom', 'https://drive.google.com/file/d/abc/view');
await page.locator('#spOverlay .form-card').screenshot({ path: `${OUT}/v142_add_speaker.png` });
await page.click('#spSend'); await page.waitForSelector('#spDone');
ok('…“Send to ESSM” sends the row (no one to confirm with)', posts.speaker?.name === 'Charlene Li' && posts.speaker.pic === 'Ben' && posts.speaker.momUrl.includes('drive.google.com') && /row 37/.test(await page.textContent('#spDone')));
await page.click('#spOverlay .btn:has-text("Done")');

/* SnD & Finished (its own tab since v1.43) */
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row');
ok('…this month’s ER and BD partners from ESSM', await page.locator('#sndCard .snd-row').count() === 2 && await page.locator('#sndCard .snd-row[data-name="Girl Up UI"][data-tab="er"]').count() === 1 && await page.locator('#sndCard .snd-row[data-name="Bank Jago"][data-tab="bd"]').count() === 1);
const dueTxt = await page.textContent('#sndDue');
ok('…the survey is due: on the contract’s end day (Puan Bisa) or, without a date, in the end month (Girl Up UI)', /Puan Bisa\s*contract ends today/.test(dueTxt) && /Girl Up UI\s*(Tata)?\s*(contract ends this month|ends AUG 26)/.test(dueTxt), dueTxt.replace(/\s+/g, ' '));
const gu = page.locator('#sndCard .snd-row[data-name="Girl Up UI"]');
await gu.locator('.snd-input').click(); await page.waitForSelector('#sndOverlay');
await page.click('#sndOverlay .snd-addsnd');
await page.locator('#sndOverlay .snd-type').nth(1).fill('Group Broadcast');
await page.locator('#sndOverlay .fdrop-link').nth(1).fill('https://drive.google.com/broadcast');
await page.click('#sndDone');
await gu.locator('.snd-post').first().locator('.gcheck').click();
await page.screenshot({ path: `${OUT}/v142_snd.png` });
await gu.locator('.snd-essm').click(); await page.waitForTimeout(500);
ok('…“Send to ESSM” sends the supplies with proofs and the checklist', posts.snd?.row === 204 && posts.snd.supplies.length === 2 && posts.snd.supplies[1].text === 'Group Broadcast' && posts.snd.checks.newsletter === true && posts.snd.checks.pps === false, JSON.stringify(posts.snd));
await page.click('#sndDue .snd-due-row:has-text("Puan Bisa") .btn'); await page.waitForSelector('#msgOverlay');
const m = await page.inputValue('#msgText');
ok('Send now: a ready message with the greeting, partner and the ER survey link', /^Selamat (pagi|siang|sore|malam) Ibu Zahara!/.test(m) && /Puan Bisa/.test(m) && /s\.aiesec\.or\.id\/AIESECPartnershipSurvey-ER/.test(m), m.slice(0, 120));
ok('…opens WhatsApp to the partner’s coordinator', /wa\.me\/6281234567890\?text=/.test(await page.getAttribute('#msgWa', 'href')));
await page.locator('#msgOverlay .form-card').screenshot({ path: `${OUT}/v142_message.png` });
await page.click('#msgClose');

/* developer settings */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#postexpCard #pxLinkEr');
ok('Settings: survey links, ready messages, newsletters, folders and ESSM tabs (developers)', /AIESECPartnershipSurvey-ER/.test(await page.inputValue('#pxLinkEr')) && await page.locator('#pxTplSurvey').count() === 1 && await page.locator('#pxNlQuarter option').count() === 12);
await page.fill('#pxLinkSp', 's.aiesec.or.id/SpeakerSurvey-2027'); await page.click('#pxSave'); await page.waitForSelector('#pxMsg');
ok('…a link can be changed (https:// added)', (await page.evaluate(() => fetch('/api/postexp/config').then((r) => r.json()))).links.speaker === 'https://s.aiesec.or.id/SpeakerSurvey-2027');
await page.fill('#pxNl', 'https://drive.google.com/file/d/newsletterQ/view'); await page.click('#pxNlLink'); await page.waitForTimeout(400);
ok('…this quarter’s newsletter (Feb–Apr, May–Jul, Aug–Oct, Nov–Jan) by link', (await page.evaluate(() => fetch('/api/postexp/config').then((r) => r.json()))).newsletter?.url === 'https://drive.google.com/file/d/newsletterQ/view');
await page.locator('#postexpCard').screenshot({ path: `${OUT}/v142_settings.png` });

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

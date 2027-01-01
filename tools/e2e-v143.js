// v1.43 checks: "Database" tab (partners | speakers, same height, each scrolling with a back-to-top button), the speaker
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
await page.route(/\/api\/snd(\?|$)/, (r) => { if (r.request().method() === 'POST') { posts.snd = r.request().postDataJSON(); return json(r, { ok: true }); } return json(r, sndMock); });

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#speakersCard .sp-row');


/* the tabs */
const navs = await page.$$eval('nav button[data-tab]', (bs) => bs.map((b) => [b.dataset.tab, b.textContent.trim()]));
const ip = navs.findIndex((x) => x[0] === 'partners');
ok('nav: “Database” then “SnD&FIN”, right before Infoblasting', navs[ip][1].startsWith('Database') && navs[ip + 1][1].includes('SnD&FIN') && navs[ip + 1][0] === 'snd' && navs[ip + 2][0] === 'bc', JSON.stringify(navs.slice(ip, ip + 3)));
ok('…SnD&FIN has its own icon (two hands with a checklist)', await page.locator('nav button[data-tab="snd"] svg path').count() >= 1);

/* panes */
const panes = await page.evaluate(() => { const m = document.querySelector('#pdMain').getBoundingClientRect(), a = document.querySelector('.pd-side').getBoundingClientRect(), sc = document.querySelector('#spScroll');
  return { mh: Math.round(m.height), ah: Math.round(a.height), mt: Math.round(m.top), at: Math.round(a.top), aw: Math.round(a.width), mainScroll: getComputedStyle(document.querySelector('#pdMain')).overflowY, spScroll: getComputedStyle(sc).overflowY, page: document.documentElement.scrollHeight - innerHeight }; });
ok('partners and speakers: the same height, side by side, each scrolling on its own', Math.abs(panes.mh - panes.ah) <= 2 && Math.abs(panes.mt - panes.at) <= 6 && panes.mainScroll === 'auto' && panes.spScroll === 'auto', JSON.stringify(panes));
ok('…the speaker side is at least 420px (partners take the larger share since v1.53)', panes.aw >= 420, String(panes.aw));
await page.evaluate(() => { document.querySelector('#pdMain').scrollTop = 900; document.querySelector('#pdMain').dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(150);
ok('…scrolling partners shows a back-to-top button', await page.locator('#pdTop').isVisible());
await page.click('#pdTop'); await page.waitForTimeout(700);
ok('…which goes back up', await page.evaluate(() => document.querySelector('#pdMain').scrollTop) < 20);

/* speaker tools on one line */
const tools = await page.$$eval('#speakersCard .sp-tools > *', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }));
ok('speaker search, sort, refresh and “+ Add new”: one line, one height', tools.length >= 4 && tools.every((t) => Math.abs(t[0] - tools[0][0]) <= 1 && Math.abs(t[1] - 40) <= 1), JSON.stringify(tools));

/* overall NPS */
ok('overall NPS in both headings', /Avg\. NPS/.test(await page.textContent('#partnerOverall')) && /9\.3|9\.2/.test(await page.textContent('#partnerOverall')) && /Avg\. NPS/.test(await page.textContent('#speakerOverall')) && /8\.5/.test(await page.textContent('#speakerOverall')));

/* a speaker row */
const mut = page.locator('#spList .sp-row[data-name="Mutiara Prahastuti"]'), ani = page.locator('#spList .sp-row[data-name="Anita Michiko Tamala"]');
const no = await page.evaluate(() => { const n = document.querySelector('#spList .sp-no'), b = document.querySelector('#spList .sp-who b'); const r = n.getBoundingClientRect(), rr = n.closest('.sp-row').getBoundingClientRect();
  return { w: Math.round(r.width), gap: Math.round(r.left - rr.left), fs: getComputedStyle(n).fontSize, font: getComputedStyle(n).fontFamily === getComputedStyle(b).fontFamily }; });
ok('number: “1.”, skinny, close to the edge, in the speakers’ font, on the name’s line', /^1\.$/.test(await page.textContent('#spList .sp-no')) && await page.evaluate(() => Math.abs(document.querySelector('#spList .sp-no').getBoundingClientRect().top - document.querySelector('#spList .sp-who b').getBoundingClientRect().top) <= 2) && no.w <= 30 && no.gap <= 14 && no.font, JSON.stringify(no));
ok('PIC shown with a person icon (no “PIC” word)', !/PIC Nirwana/.test(await mut.textContent()) && await mut.locator('.sp-pic svg').count() === 1);
ok('every speaker has a score pill (– until they answer) and a contact button', await ani.locator('.nps.none').count() === 1 && /–/.test(await ani.locator('.nps').textContent()) && await ani.locator('.sp-cview').count() === 1 && await mut.locator('.nps.fair').count() === 1);
ok('LinkedIn profiles get the LinkedIn logo', await ani.locator('a.sp-prof.linkedin svg.logo').count() === 1 && (await ani.locator('a.sp-prof').getAttribute('href')).includes('linkedin.com/in/anita'));
await ani.locator('.sp-cview').click();
ok('…contact for an ESSM speaker: no copied numbers, LinkedIn link and how to add', /LinkedIn/.test(await page.locator('.sp-cpop').textContent()) && /Edit/.test(await page.locator('.sp-cpop').textContent()) && !/WhatsApp ·/.test(await page.locator('.sp-cpop').textContent()));
await page.mouse.click(10, 300); ok('…closes when you click elsewhere', await page.locator('.sp-cpop').count() === 0);
const fits = await page.$$eval('#spList .sp-row', (rs) => rs.every((r) => { const a = r.querySelector('.sp-acts').getBoundingClientRect(), c = r.closest('#speakersCard').getBoundingClientRect(); return a.right <= c.right - 4; }));
ok('…the row’s buttons fit inside the card', fits);
await page.locator('#speakersCard').screenshot({ path: `${OUT}/v144_speakers.png` });

/* edit a speaker */
await ani.locator('.sp-edit').click(); await page.waitForSelector('#spOverlay');
ok('edit: the popup opens with their details', await page.inputValue('#spName') === 'Anita Michiko Tamala' && /Edit Anita/.test(await page.textContent('#spOverlay h2')) && /Save to ESSM/.test(await page.textContent('#spSend')));
await page.fill('#spRole', 'Senior Mentor'); await page.fill('#spEmail', 'anita@apple.com');
await page.locator('#spOverlay .form-card').screenshot({ path: `${OUT}/v143_edit.png` });
await page.click('#spSend'); await page.waitForSelector('#spDone');
ok('…“Save to ESSM” updates their row', posts.edit?.method === 'PUT' && /\/api\/speakers\/essm%3A5$/.test(posts.edit.url) && posts.edit.body.role === 'Senior Mentor' && posts.edit.body.oldName === 'Anita Michiko Tamala' && /updated/.test(await page.textContent('#spDone')), JSON.stringify(posts.edit));
await page.click('#spOverlay .btn:has-text("Done")');
await page.screenshot({ path: `${OUT}/v143_database.png` });

/* SnD & Finished */
ok('the Database page no longer holds SnD', await page.locator('#partnersView #sndCard, .pd-layout #sndCard').count() === 0);
await page.click('nav button[data-tab="snd"]'); await page.waitForSelector('#sndCard .snd-row');
const sl = await page.evaluate(() => { const l = document.querySelector('#sndCard').getBoundingClientRect(), r = document.querySelector('#sndDue').getBoundingClientRect();
  return { lh: Math.round(l.height), rh: Math.round(r.height), lw: Math.round(l.width), rw: Math.round(r.width), side: r.left > l.right, top: Math.abs(l.top - r.top) }; });
ok('SnD&FIN: the table left, survey due right — same height, left wider', sl.side && sl.top <= 2 && Math.abs(sl.lh - sl.rh) <= 2 && sl.lw > sl.rw * 1.8, JSON.stringify(sl));
const heads = (await page.$$eval('#sndCard .snd-th > span', (s) => s.map((x) => x.textContent.trim().replace(/\s*\*$/, ''))));
ok('…columns: partner | supply & demand | mandatory | optional | ESSM (v1.48)', JSON.stringify(heads) === JSON.stringify(['Partner', 'Supply & demand', 'Mandatory', 'Optional', 'ESSM']), JSON.stringify(heads));
const thStyle = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#sndCard .snd-th')); return { tt: c.textTransform, fs: c.fontStyle, ff: c.fontFamily }; });
ok('…headings: not all caps, Montserrat, italic', thStyle.tt === 'none' && thStyle.fs === 'italic' && /montserrat/i.test(thStyle.ff), JSON.stringify(thStyle));
const th = await page.$$eval('#sndCard .snd-th > span', (s) => s.map((x) => [x.textContent.trim(), x.scrollWidth, x.clientWidth]));
ok('…headings fit their columns (no overlap)', th.every((x) => x[1] <= x[2] + 1), JSON.stringify(th));
const colsLine = await page.evaluate(() => { const h = [...document.querySelector('#sndCard .snd-th').children].map((x) => Math.round(x.getBoundingClientRect().left)), r = [...document.querySelector('#sndCard .snd-row').children].map((x) => Math.round(x.getBoundingClientRect().left)); return h.every((x, i) => Math.abs(x - r[i]) <= 4); });
ok('…each heading sits right above its column', colsLine);
const gu = page.locator('#sndCard .snd-row[data-name="Girl Up UI"]');
ok('…no ER / BD tag; the PIC with a person icon under the partner, beside the end date', await page.locator('#sndCard .snd-tab').count() === 0 && /Tata/.test(await gu.locator('.snd-c-name .snd-pic').textContent()) && await gu.locator('.snd-c-name .snd-pic svg').count() === 1 && /ends/.test(await gu.locator('.snd-meta').textContent()));
ok('…supplies with a “+” button, Google-Forms-style ticks, an up-arrow to send', /Instagram Story/.test(await gu.locator('.snd-c-supply').textContent()) && await gu.locator('.snd-plus svg').count() === 1
  && await gu.locator('.snd-c-opt .gcheck i').count() === 3 && await gu.locator('.snd-c-post .snd-send').count() === 2 && await gu.locator('button.snd-essm svg').count() === 1 && (await gu.locator('.snd-essm').textContent()).trim() === '');
const lines = await page.evaluate(() => { const c = document.querySelectorAll('#sndCard .snd-row')[0].children; return [...c].slice(1).every((x) => parseFloat(getComputedStyle(x).borderLeftWidth) >= 1); });
ok('…no grid lines between columns since v1.49 (rows are floating cards)', !lines);
ok('…the due list fades at the bottom and scrolls', /mask|linear-gradient/.test(await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#sndDueList')); return c.maskImage || c.webkitMaskImage; })) && await page.evaluate(() => getComputedStyle(document.querySelector('#sndDueList')).overflowY) === 'auto');
await gu.locator('.snd-c-opt .gcheck').first().click(); await page.waitForTimeout(250);
ok('…a ticked box turns purple with a tick', await gu.locator('.snd-c-opt .gcheck input').first().isChecked() && await page.evaluate(() => getComputedStyle(document.querySelector('.snd-c-opt .gcheck input:checked + i')).backgroundColor) === 'rgb(103, 58, 183)');
ok('…a changed line says “Not sent”', /Not sent/.test(await gu.locator('.snd-c-essm').textContent()));
await gu.locator('.snd-plus').click(); await page.waitForSelector('#sndOverlay'); ok('…“+” opens the supplies', await page.locator('#sndOverlay .snd-type').count() >= 1); await page.click('#sndDone');
await gu.locator('.snd-post').nth(1).locator('.btn').click(); await page.waitForSelector('#msgOverlay');
ok('…survey “Send” still drafts to the partner’s contact in the Database', /wa\.me\/62811111111/.test(await page.getAttribute('#msgWa', 'href')));
await page.click('#msgClose');
await page.screenshot({ path: `${OUT}/v144_snd.png` });
await gu.locator('.snd-essm').click(); await page.waitForTimeout(500);
ok('…↑ sends the line to ESSM', posts.snd?.row === 204 && posts.snd.checks.visit === true && !('dirty' in posts.snd), JSON.stringify(posts.snd));

/* many lines: the heading stays on top, nothing peeks around it, shadows aren't cut */
for (let i = 0; i < 12; i++) sndMock.items.push({ tab: 'er', row: 300 + i, no: 3 + i, name: `Extra Partner ${i + 1}`, pic: 'Biyan', status: '', start: '', end: '', endMonth: '', total: 0, supplies: [], checks: { newsletter: false, visit: false, invite: false, greeting: false, pps: false } });
await page.click('#sndRefresh'); await page.waitForSelector('#sndCard .snd-row[data-name="Extra Partner 12"]');
await page.evaluate(() => { document.querySelector('#sndScroll').scrollTop = 230; }); await page.waitForTimeout(200);
const cover = await page.evaluate(() => { const h = document.querySelector('#sndCard .snd-th'), r = h.getBoundingClientRect(), sc = document.querySelector('#sndScroll').getBoundingClientRect();
  const pts = [[r.left + 20, r.top + 4], [r.right - 10, r.bottom - 3], [sc.left + 4, r.top + r.height / 2], [sc.right - 14, r.top + r.height / 2]];
  return pts.map(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el && (el === h || h.contains(el) || el.id === 'sndScroll') ? true : (el ? `${el.tagName}.${el.className}` : 'none'); }); });
ok('…scrolled: the heading row stays on top and covers the lines under it, edge to edge', cover.every((x) => x === true), JSON.stringify(cover));
const pad = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#sndScroll')); return parseFloat(c.paddingLeft) >= 14 && parseFloat(c.paddingRight) >= 14; });
ok('…room around the table so button shadows aren’t cut', pad);
await page.screenshot({ path: `${OUT}/v1441_snd_scrolled.png` });
const cb = await page.evaluate(() => { const i = document.querySelector('#sndCard .snd-c-opt .gcheck i'); return getComputedStyle(i).borderTopWidth; });
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#spAll');
const native = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#spAll')); return { ap: c.appearance, w: c.width, r: c.borderRadius, b: c.borderTopWidth }; });
await page.check('#spAll'); await page.waitForTimeout(200);
const on = await page.evaluate(() => getComputedStyle(document.querySelector('#spAll')).backgroundColor);
ok('every tick box in the site looks like Google Forms (outlined, purple when ticked)', native.ap === 'none' && native.w === '18px' && native.r === '3px' && native.b === '2px' && cb === '2px' && on === 'rgb(103, 58, 183)', JSON.stringify({ native, on }));
await page.uncheck('#spAll');
const icon = await page.getAttribute('nav button[data-tab="snd"] svg path', 'd');
ok('SnD&FIN icon: the hands with a tick, no box', !/M9 2\.5h6v5H9z/.test(icon) && /l2 2 3\.8-4\.2/.test(icon));

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

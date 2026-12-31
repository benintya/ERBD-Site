// v1.41 browser checks: member keys (made by a developer, shown once; key-only sign-in, Chrome can save it; 3 wrong keys
// lock the device; turning a key off signs that person out), maintenance (members can't sign in, developers can),
// themes off for everyone, popups below the top bar, LoA department shown once, project editor (subtitle, Others,
// logo upload, room above Save), LeadSeries logos at one letter height, event line with "|", IG Story content link.
// node tools/e2e-v141.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { cleanProject, LS_PROJECTS } from '../shared/mr.js';
import { checkContentRequest, emptyContentRequest } from '../shared/content.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* data checks */
ok('event line: parts split with “|”', LS_PROJECTS.filter((p) => p.facts).every((p) => !p.facts.includes(' · ') && p.facts.includes(' | ')), LS_PROJECTS.find((p) => p.facts)?.facts);
ok('project plans: another length (“Others”) is kept when it has weeks', cleanProject({ id: 'x', name: 'X', plans: [{ weeks: 3, plan: [{ title: 'w1', activities: [{ text: 'a' }] }] }] }).plans.some((p) => p.weeks === 3));
const q = { ...emptyContentRequest(), kind: 'story', partner: 'PT A' };
q.story = { ...q.story, count: 1, posts: [{ date: '2099-01-10', time: '', contentLink: '', sticker: '', details: '' }] };
ok('IG Story: the link to the content is required', checkContentRequest(q, '2098-12-01').errors.some((e) => /link to the content/.test(e)));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const errors = [];
async function fresh(w = 1440) { const c = await browser.newContext({ viewport: { width: w, height: 950 } }); await c.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} }); const p = await c.newPage(); p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(e.message)); return [c, p]; }
// press Enter/Next; if the Terms & Conditions open (the step after a right key), agree to them
async function enter(p) {
  await p.click('.overlay button[type=submit]');
  await p.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 });
  if (await p.locator('#termsDialog').count()) { p.__hello = await p.textContent('#termsDialog'); if (await p.locator('#termsName').count()) await p.fill('#termsName', p.__nick || 'Ben'); await p.check('#termsStatement'); await p.click('#termsAccept'); }
}
async function agree(p, nick) {
  p.__nick = nick; // the terms now come after the key (see enter())
}
async function profile(p) { if (await p.locator('#profileOverlay').count() || await p.waitForSelector('#profileOverlay', { timeout: 3000 }).catch(() => null)) { if (await p.locator('#pfFunc').count()) { await p.selectOption('#pfFunc', 'Partnership'); await p.fill('#pfLine', 'benfarrel'); await p.fill('#pfWa', '081234567890'); await p.click('#saveProfile'); } } }
const api = (p, path, body, method) => p.evaluate(async ([pa, b, m]) => { const r = await fetch(`/api${pa}`, { method: m || (b ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; }, [path, body, method]);

/* ---------- a developer, with the site password (keys off) ---------- */
const [ctx, page] = await fresh();
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben'); await agree(page, 'Ben'); await enter(page);
await profile(page); await page.waitForSelector('nav');
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#membersCard');
// developer mode off, so things happen for real
await api(page, '/auth/devmode', { on: false }, 'PUT');

/* members & keys */
for (const [nick, full, email] of [['Ben', 'Benintya Farrel Armaya', 'ben@gmail.com'], ['Tata', 'Tata Lestari', 'tata@gmail.com']]) await api(page, '/members', { nickname: nick, fullName: full, email, dept: 'ER', func: 'Partnership' });
await page.reload(); await page.waitForSelector('#membersCard .mem-row');
ok('members: each has a “Make key” button (no PINs any more)', await page.locator('#memList .mem-key').count() === 2 && !/PIN/.test(await page.textContent('#membersCard')));
const rowLine = await page.evaluate(() => { const r = document.querySelector('#memList .mem-row .mem-actions'); const kids = [...r.children].map((e) => e.getBoundingClientRect()); const mids = kids.map((k) => Math.round(k.top + k.height / 2)); return { mids, hs: kids.filter((_, i) => i > 0).map((k) => Math.round(k.height)) }; });
ok('…status and buttons on one even line, buttons the same height', Math.max(...rowLine.mids) - Math.min(...rowLine.mids) <= 1 && new Set(rowLine.hs).size === 1, JSON.stringify(rowLine));
await page.click('#memList .mem-row[data-nick="Tata"] .mem-key'); await page.click('.mem-key-go'); await page.waitForSelector('#memNewKey');
const tataKey = (await page.textContent('#memKeyValue')).trim();
ok('Make key: a 16-character key, shown once (no look-alike letters)', /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/.test(tataKey), tataKey);
await page.locator('#membersCard').screenshot({ path: `${OUT}/v141_members.png` });
ok('…the server never sends keys back (only “has a key”)', !JSON.stringify((await api(page, '/members')).body).includes(tataKey.replace(/-/g, '')) && !JSON.stringify((await api(page, '/members')).body).includes('keyHash')
  && (await api(page, '/members')).body.list.find((m) => m.nickname === 'Tata').hasKey === true);
await page.click('#memKeyClose');
ok('turning keys on needs your own key first', (await api(page, '/members/switch', { on: true, me: 'Ben' }, 'PUT')).status === 400);
await page.click('#memList .mem-row[data-nick="Ben"] .mem-key'); await page.click('.mem-key-go'); await page.waitForSelector('#memNewKey');
const benKey = (await page.textContent('#memKeyValue')).trim(); await page.click('#memKeyClose');
ok('…then member keys turn on', (await api(page, '/members/switch', { on: true, me: 'Ben' }, 'PUT')).body.on === true);

/* ---------- a member signs in with their key ---------- */
const [c2, p2] = await fresh();
await p2.goto(BASE + '/'); await p2.waitForSelector('#loginKey');
ok('sign-in asks for your key only (no site password, no nickname, no PIN)', await p2.locator('#sitePassword').count() === 0 && await p2.locator('#loginName').count() === 0 && await p2.locator('#loginPin').count() === 0);
ok('…a password manager can save it (a username + a password field)', await p2.getAttribute('#loginKey', 'autocomplete') === 'current-password' && await p2.locator('.overlay input[autocomplete="username"]').count() === 1);
const [c3, p3] = await fresh();
await p3.goto(BASE + '/'); await p3.waitForSelector('#loginKey'); await agree(p3, 'Tata');
await p3.fill('#loginKey', tataKey.toLowerCase().replace(/-/g, ' ')); await enter(p3);
ok('right key: the Terms & Conditions open already signed with her nickname', /Hi Tata/.test(p3.__hello || '') && /I, Tata, hereby agree/.test(p3.__hello || ''));
const signedIn = await p3.waitForSelector('#loginKey', { state: 'detached', timeout: 8000 }).then(() => true).catch(() => false);
ok('the right key signs Tata in (dashes, spaces and small letters don’t matter)', signedIn);
let me3 = signedIn ? (await api(p3, '/auth/me')).body : null;
ok('…and the site knows it’s Tata (from the list)', !signedIn || me3?.member?.nickname === 'Tata');
if (signedIn) {
  ok('…for 3 months', await p3.evaluate(() => true) && (await c3.cookies()).some((k) => k.name === 'erbd_session' && k.expires - Date.now() / 1000 > 85 * 86400));
  await page.click('#memList .mem-row[data-nick="Tata"] .mem-reset'); await page.waitForTimeout(500);
  ok('turning Tata’s key off signs her out at once', (await api(p3, '/auth/me')).status === 401);
}

/* ---------- maintenance ---------- */
ok('maintenance: a developer switches it on (with an end time)', (await api(page, '/maintenance', { on: true, until: '2026-12-28T03:00:00.000Z' }, 'PUT')).body.on === true);
const [c4, p4] = await fresh();
await p4.goto(BASE + '/'); await p4.waitForSelector('#maintBanner');
ok('…the sign-in page says “Sorry! For your better experience, ERBD Site is under maintenance until …”', /Sorry! For your better experience, ERBD Site is under maintenance until 28 Dec 2026, 10:00 WIB/.test(await p4.textContent('#maintBanner')), await p4.textContent('#maintBanner'));
await p4.locator('.overlay form').screenshot({ path: `${OUT}/v141_maintenance.png` });
const termsV = (await import('../shared/terms.js')).TERMS_VERSION;
ok('…(even with the terms agreed)', (await api(p4, '/auth/login', { key: benKey, terms: termsV })).status === 503);
ok('…but the developer key still gets in', (await api(p4, '/auth/login', { key: 'makaradevelop', terms: termsV, name: 'Ben' })).body.role === 'developer');
await page.reload(); await page.waitForSelector('nav');
ok('…and developers stay signed in', (await api(page, '/auth/me')).status === 200);
await api(page, '/maintenance', { on: false }, 'PUT');
await page.click('nav button[title="Settings"]').catch(() => {});
if (await page.locator('#devKey').count()) { await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); }
await page.waitForSelector('#maintCard', { timeout: 8000 }).catch(() => {});
await page.locator('#maintCard').screenshot({ path: `${OUT}/v141_maintcard.png` }).catch(() => {});

/* wrong keys (on another page) */
await agree(p2, 'Tata');
for (let i = 0; i < 2; i++) { await p2.fill('#loginKey', `WRNG-KEY${i}-AAAA-BBBB`); await p2.click('.overlay button[type=submit]'); await p2.waitForSelector('#loginError'); }
ok('a wrong key says how many tries are left (3 per device)', /1 try left/.test(await p2.textContent('#loginError')), await p2.textContent('#loginError'));
await p2.locator('.overlay form').screenshot({ path: `${OUT}/v141_signin.png` });
await p2.fill('#loginKey', 'WRNG-KEY9-AAAA-BBBB'); await p2.click('.overlay button[type=submit]'); await p2.waitForTimeout(400);
await p2.fill('#loginKey', tataKey); await p2.click('.overlay button[type=submit]'); await p2.waitForTimeout(600);
ok('…the 3rd wrong key locks this device for 15 minutes (even the right key waits)', /Too many wrong tries/.test(await p2.textContent('#loginError')));

/* ---------- themes off for everyone ---------- */
ok('themes: a developer turns occasion themes off for everyone', (await api(page, '/themes-off', { off: true }, 'PUT')).body.off === true);
await api(page, '/members/switch', { on: false }, 'PUT'); // back to the site password for the rest
const [c5, p5] = await fresh();
await p5.goto(BASE + '/'); await p5.fill('#sitePassword', 'makaraerbd26'); await p5.fill('#loginName', 'Nadya'); await agree(p5, 'Nadya'); await enter(p5);
await profile(p5); await p5.waitForSelector('nav');
const cfg5 = (await api(p5, '/config')).body;
ok('…someone who never chose sees no occasion theme', cfg5.themesOff === true && !/\bocc\b/.test(await p5.getAttribute('#app > header', 'class')));
await p5.click('nav button[title="Settings"]'); await p5.waitForSelector('#occasionSwitch');
ok('…their own switch shows Off, and they can turn it back on', !(await p5.isChecked('#occasionSwitch')));
await p5.click('#occasionSwitch'); await p5.waitForTimeout(200);
ok('…which is remembered for them', await p5.evaluate(() => JSON.parse(localStorage.getItem('erbd.occasionChoice'))) === 'on');
await api(page, '/themes-off', { off: false }, 'PUT');

/* ---------- popups below the top bar ---------- */
await p5.click('nav button[title="Product Support"]'); await p5.click('#supNew'); await p5.waitForSelector('#supportOverlay');
const pos = await p5.evaluate(() => ({ top: Math.round(document.querySelector('#supportOverlay').getBoundingClientRect().top), head: Math.round(document.querySelector('#app > header').getBoundingClientRect().bottom) }));
ok('new support request: the darkened page starts below the top bar', Math.abs(pos.top - pos.head) <= 2, JSON.stringify(pos));
await p5.click('nav button[title="Market Research"]'); await p5.waitForTimeout(300);
ok('…so you can switch tabs while it’s open (it waits for you)', await p5.locator('#supportOverlay').count() === 0 && await p5.locator('#mrView, #mrList').count() > 0);
await p5.click('nav button[title="Product Support"]'); await p5.waitForSelector('#supportOverlay');
ok('…and it’s still there when you come back', await p5.locator('#supportOverlay').count() === 1);
await p5.screenshot({ path: `${OUT}/v141_popup.png` });
await p5.click('#supClose');

/* ---------- LoA department shown once ---------- */
await p5.click('nav button[title="Letter of Agreement"]'); await p5.waitForSelector('#fglRequest [data-req="Department"]');
ok('LoA: the department shows once (no second “ER” under the box)', await p5.locator('#fglRequest [data-req="Department"] .req-v').count() === 0 && await p5.locator('#fglRequest [data-req="Department"] #reqDept').count() === 1);
await p5.locator('#fglRequest [data-req="Department"]').screenshot({ path: `${OUT}/v141_loa_dept.png` });

/* ---------- MKT IG Story: content link ---------- */
await p5.click('nav button[title="MKT Request"]'); await p5.waitForSelector('.cr_story_link');
ok('IG Story: “Link to the content” is marked required, with a note to make it accessible', /\*/.test(await p5.textContent('.cr-linkcell label')) && /accessible/.test(await p5.textContent('.cr-linknote')));
const al = await p5.evaluate(() => ['.cr_story_link', '.cr_story_sticker', '.cr_story_details'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
ok('…lined up with the boxes beside it', new Set(al).size === 1, JSON.stringify(al));
await p5.locator('.cr-post-card').first().screenshot({ path: `${OUT}/v141_story.png` });

/* ---------- project editor and Connect ---------- */
await p5.click('nav button[title="Market Research"]'); await p5.click('#mrNew'); await p5.waitForSelector('#mrNewOverlay .mrc-el');
await p5.keyboard.type('Antam'); await p5.click('#mrNewSave'); await p5.waitForSelector('#mrEdit');
await p5.click('#mrEdit'); await p5.waitForSelector('#mrTools');
await p5.locator('.mrc-el.t-program').first().hover(); await p5.waitForTimeout(200);
const conn = p5.locator('.mrc-offer').first(); if (await conn.count()) { await conn.click(); await p5.mouse.click(1200, 820); }
await p5.waitForSelector('#mrOfferConnect', { timeout: 5000 }).then(() => p5.click('#mrOfferConnect')).catch(() => {});
await p5.waitForSelector('#cnProjects, .cn-card', { timeout: 8000 }).catch(() => {});
const ls = p5.locator('#cnTabs .cn-tab[data-id="ls"]').first(); if (await ls.count()) { await ls.click(); await p5.waitForTimeout(300); }
const logoH = await p5.evaluate(() => [...document.querySelectorAll('#cnProjects .cn-plogo.wide')].map((i) => Math.round(i.getBoundingClientRect().height)));
ok('LeadSeries cards: every logo at the same height (the pill fits the logo)', logoH.length >= 4 && new Set(logoH).size === 1, JSON.stringify(logoH));
if (logoH.length) await p5.locator('#cnProjects').screenshot({ path: `${OUT}/v141_ls_cards.png` });
const igv = p5.locator('#cnTabs .cn-tab[data-id="igv"]').first(); if (await igv.count()) { await igv.click(); await p5.waitForTimeout(300); }
const proj = p5.locator('#cnProjects .cn-proj').first();
if (await proj.count()) {
  await proj.click(); await p5.waitForTimeout(300);
  const ed = p5.locator('button:has-text("Edit project details")').first(); if (await ed.count()) await ed.click();
  await p5.waitForSelector('#mrProjectEditor', { timeout: 5000 }).catch(() => {});
}
if (await p5.locator('#mrProjectEditor').count()) {
  const sub = await p5.evaluate(() => { const s = document.querySelector('#peSub'); const cs = getComputedStyle(s); const t = document.querySelector('#mrProjectEditor .pe-head b').getBoundingClientRect(); return { italic: cs.fontStyle, weight: cs.fontWeight, size: parseFloat(cs.fontSize), below: s.getBoundingClientRect().top >= t.bottom - 1 }; });
  ok('project editor: “Changes show on every board” is small, italic, not bold, under the title', sub.italic === 'italic' && Number(sub.weight) <= 400 && sub.size <= 13.5 && sub.below, JSON.stringify(sub));
  ok('…a logo can be uploaded (PNG)', await p5.locator('#peLogoFile[accept*="image/png"]').count() === 1);
  await p5.click('#peOthers'); await p5.fill('#peOtherN', '3'); await p5.click('#peOtherAdd');
  ok('…“Others…” adds a plan of another length (3 weeks)', await p5.locator('#mrProjectEditor .pe-tabs button[data-weeks="3"].on').count() === 1 && await p5.locator('#peWeeks .pe-week').count() === 3);
  const gap = await p5.evaluate(() => Math.round(document.querySelector('#peSave').getBoundingClientRect().top - document.querySelector('#peAddWeek').getBoundingClientRect().bottom));
  ok('…more room above Save', gap >= 16, String(gap));
  await p5.locator('#mrProjectEditor').screenshot({ path: `${OUT}/v141_project_editor.png` });
} else ok('project editor opened from Connect', false, 'could not reach it');

ok('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

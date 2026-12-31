// v1.53: NPS bubble, week dot, MR toolbar & Do-not-approach chip, loader exits, Database layout, long speaker names,
// Inactive without a signed LoA, commitments-only T&C, developer switches in the panel and developer settings tabs.
// node tools/e2e-v153.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const wait = (ms) => new Promise((z) => setTimeout(z, ms));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const term = (() => { const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)); const s = m >= 2 ? y : y - 1; return { from: `${s}-02-01`, to: `${s + 1}-01-31`, year: s + 1 }; })();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errs = []; page.on('pageerror', (e) => errs.push(e.message));

/* loader: opening to the sign-in fades (no curtain); signing in ends with the curtain */
const states = []; await page.exposeFunction('__st', (s) => states.push(s));
await page.addInitScript(() => { new MutationObserver(() => { const e = document.querySelector('#pageLoader'); if (e && e.dataset.s !== window.__last) { window.__last = e.dataset.s; window.__st(e.dataset.s); } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-s'] }); });
await page.goto(BASE + '/'); await page.waitForSelector('#sitePassword', { state: 'visible' }); await wait(800);
ok('opening the site: the loader fades out to the sign-in (no yellow curtain)', states.includes('fade') && !states.includes('out'), states.join(','));
const lift = await page.evaluate(() => getComputedStyle(document.querySelector('#pageLoader').shadowRoot.querySelector('.logo')).top);
ok('the logo sits a little above the middle (room for the status lines)', /calc\(50% - \d+px\)/.test(lift), lift);
states.length = 0;
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben'); await page.click('.overlay button[type=submit]');
await page.waitForSelector('#termsDialog');
const tc = await page.textContent('#termsDialog');
ok('T&C: commitments only (no “I understand that…”, no “What this site is”)', !/I understand that/.test(tc) && !/What this site is/.test(tc) && /I will use ERBD Site only while/.test(tc));
await page.check('#termsStatement'); await page.click('#termsAccept');
await page.waitForSelector('#profileOverlay', { timeout: 20000 }); await wait(2000);
ok('after agreeing: the curtain opens once', states.filter((x) => x === 'out').length === 1 && !states.includes('fade'), states.join(','));
await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');

/* Database: wider partners, narrower speakers; PIC · event · date above the buttons; long names */
const speakers = { ok: true, term, speakers: [
  { id: 'sp1', name: 'Muhammad Hasnan Rizky Pratama Wicaksono Putra Adiwijaya Kusumanegara Hadiningrat', role: 'Strategy & Consulting', institution: 'Accenture', expertise: 'Consulting', event: 'LC Initiatives', date: `${term.from.slice(0, 4)}-06-27`, pic: 'Nirwana', no: 13, site: true },
  { id: 'sp2', name: 'Ana', role: 'Mentor', event: 'AIESEC Future Leaders', date: `${term.from.slice(0, 4)}-05-10`, pic: 'Lunar', no: 5, profile: 'https://www.linkedin.com/in/ana' }] };
await page.route(/\/api\/speakers(\?|$)/, (r) => json(r, speakers));
await page.route(/\/api\/postexp\/scores/, (r) => json(r, { ok: true, partners: {}, speakers: {}, ask: [], overall: { partner: 9.25, partnerEr: 9.33, partnerBd: 9.2, speaker: 8.5 }, unmatched: {}, errors: [] }));
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#speakersCard .sp-row');
const lay = await page.evaluate(() => { const m = document.querySelector('.pd-main').getBoundingClientRect(), s = document.querySelector('.pd-side').getBoundingClientRect(); return [Math.round(m.width), Math.round(s.width)]; });
ok('partners get the larger share, speakers narrower (about a third)', lay[1] / (lay[0] + lay[1]) < 0.36 && lay[1] >= 420, JSON.stringify(lay));
const row = await page.evaluate(() => { const r = document.querySelector('#spList .sp-row'); const w = r.querySelector('.sp-what').getBoundingClientRect(), a = r.querySelector('.sp-acts').getBoundingClientRect(); return { above: w.bottom <= a.top + 2, txt: r.querySelector('.sp-what').textContent.replace(/\s+/g, ' ').trim() }; });
ok('speaker row: “PIC · event · date” sits above the buttons', row.above && /Nirwana\s*LC Initiatives\s*27 Jun/.test(row.txt), JSON.stringify(row));
await page.hover('#spList .sp-row:first-child .sp-name'); await wait(200);
const bubble = await page.evaluate(() => { const b = document.querySelector('#spList .sp-row:first-child .sp-name'); return [b.classList.contains('cut'), getComputedStyle(b, '::after').content]; });
ok('a cut-off name shows in full on hover', bubble[0] && /Hadiningrat/.test(bubble[1]), JSON.stringify(bubble));
await page.locator('#speakersCard').screenshot({ path: `${OUT}/v153_speakers.png` });
await page.mouse.move(5, 600);
/* NPS: one capsule, bubble on hover, nothing moves */
await page.waitForSelector('#partnerOverall:not(.none)');
const before = await page.evaluate(() => [document.querySelector('#partnerOverall').getBoundingClientRect().width, document.querySelector('#wallMode').getBoundingClientRect().top]);
await page.hover('#partnerOverall'); await wait(300);
const after = await page.evaluate(() => [document.querySelector('#partnerOverall').getBoundingClientRect().width, document.querySelector('#wallMode').getBoundingClientRect().top, document.querySelector('#partnerOverall .onps-tip').textContent.replace(/\s+/g, ' ').trim(), getComputedStyle(document.querySelector('#partnerOverall .onps-tip')).opacity]);
ok('overall NPS: hovering shows “ER 9.33 | BD 9.2” and the buttons beside it don’t move', /^ER 9\.33\s*\|\s*BD 9\.2$/.test(after[2]) && after[3] === '1' && after[0] === before[0] && after[1] === before[1], JSON.stringify([before, after]));
await page.locator('.wall-head').screenshot({ path: `${OUT}/v153_nps.png` }).catch(() => {});
await page.mouse.move(5, 600);
/* Inactive without a signed LoA */
await page.click('#newPartner').catch(async () => page.click('button:has-text("+ New partner")'));
await page.waitForSelector('#p_contractSigned', { timeout: 8000 }).catch(() => {});
ok('partner form: an “LoA signed” tick next to the contract link', !!(await page.$('#p_contractSigned')));
await page.keyboard.press('Escape');
const shared = await import('../shared/partners.js');
const base = { contractStart: `${term.from}`, contractEnd: `${term.to}` };
ok('no LoA link and no tick → Inactive', shared.contractStatus({ ...base }) === 'unsigned' && shared.isInactive({ ...base }));
ok('LoA link → Active until the end date', shared.contractStatus({ ...base, contractLink: 'https://x' }) === 'active' && shared.contractStatus({ ...base, contractLink: 'https://x', contractEnd: '2020-01-01', contractStart: '2019-01-01' }) === 'ended');
ok('tick “LoA signed” → Active too', shared.contractStatus({ ...base, contractSigned: true }) === 'active');
/* Infoblasting: the current week has a dot, not a “This week” pill */
await page.route(/\/api\/infoblast(\?|$)/, (r) => json(r, { ok: true, slots: [{ date: today, hour: 23, dept: 'ER', event: 'x', by: 'Ben' }], sheetUrl: 'https://docs.google.com/x' }));
await page.click('nav button[data-tab="bc"]'); await page.click('#bcRefresh').catch(() => {}); await page.waitForSelector('#bcWeeks .bc-wtab', { timeout: 8000 }).catch(async () => { await page.screenshot({ path: `${OUT}/v153_bc_fail.png` }); });
ok('Infoblasting: this week is marked with a small dot', !!(await page.$('#bcWeeks .bc-now')) && !/This week/.test(await page.textContent('#bcWeeks')));
/* Market Research toolbar and Do not approach chip */
await page.route(/\/api\/mr(\?|$)/, (r) => (r.request().method() === 'GET' ? json(r, { items: [
  { id: 'm1', name: 'Bad Co', status: 'dna', updatedAt: '2026-12-01T00:00:00Z', programs: [] }, { id: 'm2', name: 'Nope Inc', status: 'rejected', updatedAt: '2026-12-01T00:00:00Z', programs: [] }, { id: 'm3', name: 'Good', status: 'researching', updatedAt: '2026-12-01T00:00:00Z', programs: [] }], archived: 0 }) : r.continue()));
await page.click('nav button[title="Market Research"]'); await page.waitForSelector('#mrRejectStats').catch(() => {});
const bar = await page.evaluate(() => ['#mrSearch', '#mrFilterBtn', '#mrListRefresh', '#mrNew'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.height), Math.round(r.top + r.height / 2)]; }));
ok('MR toolbar: search, filter, refresh and New research share one height and centre line', bar.every((b) => Math.abs(b[0] - 48) <= 2 && Math.abs(b[1] - bar[0][1]) <= 2), JSON.stringify(bar));
const chip = await page.evaluate(() => { const c = document.querySelector('.mr-rejstat.dna'); return c ? [!!c.querySelector('svg'), getComputedStyle(c.querySelector('b')).backgroundColor, c.textContent.replace(/\s+/g, ' ').trim()] : null; });
ok('“Do not approach”: a dark outlined chip (apart from Rejected’s red) with a no-entry icon and a count bubble', chip && chip[0] && chip[1] === 'rgb(42, 46, 53)' && /Do not approach 1/.test(chip[2]), JSON.stringify(chip));
await page.locator('.mr-bar').screenshot({ path: `${OUT}/v153_mr_bar.png` }); await page.locator('#mrRejectStats').screenshot({ path: `${OUT}/v153_dna.png` });
/* developer: switches in the floating panel, settings in tabs */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter');
await page.waitForSelector('#devDock #devModes');
const dock = await page.evaluate(() => { const m = document.querySelector('#devModes').getBoundingClientRect(), x = document.querySelector('#devExitDock').getBoundingClientRect(); return { above: m.bottom <= x.top, dev: !!document.querySelector('#devDock #devSwitch'), maint: !!document.querySelector('#devDock #maintSwitch') }; });
ok('Development mode and Maintenance float in the panel, above Exit developer mode', dock.above && dock.dev && dock.maint, JSON.stringify(dock));
ok('…and are no longer cards in Settings', !(await page.$('#settingsView #maintCard, .card #devSwitch')));
await page.locator('#devDock').screenshot({ path: `${OUT}/v153_dock.png` });
await page.waitForSelector('#devTabs');
const tabs = await page.$$eval('#devTabs button', (b) => b.map((x) => x.textContent.trim()));
ok('developer settings in tabs', tabs.join('|') === 'Google & ESSM|Members & access|Partners & messages|Documents|Look|Activity log|All', tabs.join('|'));
ok('…one tab at a time (Google & ESSM first)', await page.locator('#sheetSync').first().isVisible() && !(await page.locator('#siteLogoCard').isVisible()));
await page.click('#devTabs [data-devtab="look"]');
ok('…Look shows the logo and theme, not ESSM', await page.locator('#siteLogoCard').isVisible() && !(await page.locator('#essmCard').isVisible().catch(() => false)));
await page.screenshot({ path: `${OUT}/v153_dev_tabs.png` });
await page.reload(); await page.waitForSelector('#devTabs', { timeout: 20000 });
ok('…the tab is remembered', await page.locator('#devTabs [data-devtab="look"].on').count() === 1);
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close(); console.log(`== e2e-v153: ${fails ? 'some fail' : 'all pass'}`); process.exit(fails ? 1 : 0);

// v1.55: loader year in Lato like the logo, the chosen newsletter quarter, developer tab icons, speaker rows,
// ERBD / Non-ERBD members (no contact details for Non-ERBD).   node tools/e2e-v155.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const wait = (ms) => new Promise((z) => setTimeout(z, ms));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const fresh = async () => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await c.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} }); const p = await c.newPage(); p.on('dialog', (d) => d.accept()); return [c, p]; };
const api = (p, path, body, method) => p.evaluate(async ([pa, b, m]) => { const r = await fetch(`/api${pa}`, { method: m || (b ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; }, [path, body, method]);
async function enter(p, { pw, key, name } = {}) {
  await p.goto(BASE + '/'); await p.waitForSelector(key ? '#loginKey' : '#sitePassword', { state: 'visible' });
  if (key) await p.fill('#loginKey', key); else { await p.fill('#sitePassword', pw); await p.fill('#loginName', name); }
  await p.click('.overlay button[type=submit]');
  if (await p.waitForSelector('#termsDialog', { timeout: 6000 }).catch(() => null)) { if (await p.locator('#termsName').count()) await p.fill('#termsName', name || 'Ben'); await p.check('#termsStatement'); await p.click('#termsAccept'); }
  if (await p.waitForSelector('#profileOverlay', { timeout: 15000 }).catch(() => null)) { if (await p.locator('#pfFunc').count()) await p.selectOption('#pfFunc', 'Partnership'); if (await p.locator('#pfLine').count()) await p.fill('#pfLine', 'someline'); if (await p.locator('#pfWa').count()) await p.fill('#pfWa', '081234567890'); await p.click('#saveProfile'); }
  await p.waitForSelector('nav');
}
const [ctx, page] = await fresh();
await enter(page, { pw: 'makaraerbd26', name: 'Ben' });
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devTabs');
await api(page, '/auth/devmode', { on: false }, 'PUT');
/* developer tabs have icons */
ok('every developer settings tab has an icon', await page.$$eval('#devTabs button', (bs) => bs.every((b) => b.querySelector('svg path')?.getAttribute('d'))));
await page.locator('#devTabs').screenshot({ path: `${OUT}/v155_dev_tabs.png` });
/* loader year: Lato Bold in the traced year's box */
await api(page, '/loader-year', { year: '2027' }, 'PUT');
const yr = await page.evaluate(() => { const e = document.createElement('makara-page'); e.setAttribute('year', '2027'); e.setAttribute('contained', ''); e.setAttribute('loading', ''); document.body.append(e); const t = e.shadowRoot.querySelector('.yr'); const cs = getComputedStyle(t); const out = [t.textContent, cs.fontFamily, cs.fontWeight, t.getAttribute('textLength'), t.getAttribute('x')]; e.remove(); return out; });
ok('another year is set in Lato Bold, in the same box as the logo’s 2026', yr[0] === '2027' && /Lato/.test(yr[1]) && yr[2] === '700' && yr[3] === '201.4' && yr[4] === '94.8', JSON.stringify(yr));
await api(page, '/loader-year', { year: '2026' }, 'PUT');
/* newsletter quarter */
await page.click('#devTabs [data-devtab="partners"]'); await page.waitForSelector('#pxNlQuarter');
const q3 = await page.$eval('#pxNlQuarter', (s) => [...s.options].map((o) => o.value).filter((v) => v.endsWith('-Q3'))[1]);
await page.selectOption('#pxNlQuarter', q3); await page.waitForSelector('#pxNlCalendar', { timeout: 8000 }).catch(() => {});
ok('picking Q3 makes it the newsletter everyone uses', /everyone uses: Q3/.test(await page.textContent('#pxNlNow')) && (await api(page, '/postexp/config')).body.quarter.key === q3, (await page.textContent('#pxNlNow')));
await page.click('#pxNlCalendar'); await wait(800);
ok('…“Follow the calendar” goes back to the current quarter', (await api(page, '/postexp/config')).body.quarter.key !== q3 || q3 === (await api(page, '/postexp/settings')).body.calendarQuarter.key);
/* members: ERBD and Non-ERBD */
for (const [nick, full, email] of [['Ben', 'Benintya Farrel Armaya', 'ben@gmail.com'], ['Tata', 'Tata Lestari', 'tata@gmail.com'], ['Rio', 'Rio Pratama', 'rio@gmail.com']]) await api(page, '/members', { nickname: nick, fullName: full, email, dept: 'ER', func: 'Partnership' });
await page.click('#devTabs [data-devtab="people"]'); await page.reload(); await page.waitForSelector('#memList .mem-row');
const keyFor = async (nick, access) => {
  await page.click(`#memList .mem-row[data-nick="${nick}"] .mem-key`); await page.waitForSelector(`#memAccess_${nick}`);
  await page.click(`#memAccess_${nick} [data-access="${access}"]`); await page.click(`#memAccess_${nick} .mem-key-go`);
  await page.waitForSelector('#memNewKey'); const k = (await page.textContent('#memKeyValue')).trim(); await page.click('#memKeyClose'); return k;
};
await page.click('#memList .mem-row[data-nick="Tata"] .mem-key'); await page.waitForSelector('#memAccess_Tata');
ok('Make key first asks what they can see: ERBD member or Non-ERBD member', (await page.textContent('#memAccess_Tata')).includes('ERBD member') && (await page.textContent('#memAccess_Tata')).includes('Non-ERBD member'));
await page.locator('#memAccess_Tata').screenshot({ path: `${OUT}/v155_access.png` });
await page.click('#memAccess_Tata .btn.ghost');
const benKey = await keyFor('Ben', 'erbd'); const tataKey = await keyFor('Tata', 'other'); const rioKey = await keyFor('Rio', 'erbd');
ok('the list says who is ERBD and who is Non-ERBD', (await page.textContent('#memList .mem-row[data-nick="Tata"] .mem-access')).trim() === 'Non-ERBD' && (await page.textContent('#memList .mem-row[data-nick="Rio"] .mem-access')).trim() === 'ERBD');
await api(page, '/members/switch', { on: true, me: 'Ben' }, 'PUT');
// a partner with contacts, a speaker on the site, and a document by Rio
const pr = await api(page, '/partners', { partner: { name: 'Contact Co', stakeholderGroup: 'fmcg', marketResearchDate: '2026-10-01', contacts: [{ role: 'representative', name: 'Rina Pratiwi', phone: '+62 812 1111 2222', email: 'rina@contact.co', gender: 'f' }] } });
ok('setup: a partner with a contact', pr.status === 201, JSON.stringify(pr.body).slice(0, 200));
/* Non-ERBD member */
const [c2, p2] = await fresh(); await enter(p2, { key: tataKey, name: 'Tata' });
ok('Non-ERBD member: the site says no contact details', (await api(p2, '/auth/me')).body.contacts === false);
const plist = (await api(p2, '/partners')).body; const cc = plist.find((p) => p.name === 'Contact Co');
ok('…the server sends partners without any contact (no names, phones or e-mails)', cc && cc.contacts.length === 0 && cc.contactsHidden === true && !JSON.stringify(plist).includes('812 1111') && !JSON.stringify(plist).includes('rina@contact.co'));
await p2.click('nav button[data-tab="partners"]'); await p2.waitForSelector('#partnerGrid .pcard[data-name="Contact Co"]'); await p2.click('#partnerGrid .pcard[data-name="Contact Co"]');
await p2.waitForSelector('#pNoContacts', { timeout: 8000 }).catch(async () => { await p2.screenshot({ path: `${OUT}/v155_fail_form.png` }); });
ok('…the partner form shows “You don’t have access to contact details” instead of the contacts', /You don’t have access to contact details/.test(await p2.textContent('#pNoContacts').catch(() => '')) && !(await p2.$('#addContact')));
await wait(2500); await p2.locator('#pNoContacts').scrollIntoViewIfNeeded(); await p2.locator('#pNoContacts').screenshot({ path: `${OUT}/v155_no_contacts.png` }).catch(() => {});
// saving the partner doesn't wipe its contacts
const cur = (await api(p2, `/partners/${cc.id}`)).body;
const put = await api(p2, `/partners/${cc.id}`, { partner: { ...cur, address: 'Jl. Baru 1' }, version: cur.version }, 'PUT');
const after = (await api(page, `/partners/${cc.id}`)).body;
ok('…and when they save the partner, its contacts stay as they were', put.status === 200 && after.contacts.length === 1 && after.contacts[0].phone === '+62 812 1111 2222', JSON.stringify(after.contacts));
const ermb = (await api(p2, '/documents')).body;
ok('…document history: no phone or e-mail values', !/812 1111|rina@contact/.test(JSON.stringify(ermb)));
/* ERBD member */
const [c3, p3] = await fresh(); await enter(p3, { key: rioKey, name: 'Rio' });
const rl = (await api(p3, '/partners')).body.find((p) => p.name === 'Contact Co');
ok('ERBD member: sees the contacts', (await api(p3, '/auth/me')).body.contacts === true && rl.contacts[0].phone === '+62 812 1111 2222');
/* switching Tata to ERBD gives her the contacts */
await page.reload(); await page.waitForSelector('#memList .mem-row[data-nick="Tata"] .mem-access'); await page.click('#memList .mem-row[data-nick="Tata"] .mem-access'); await wait(1200);
ok('a developer can change it later: Tata sees contacts after being made an ERBD member', (await api(p2, '/partners')).body.find((p) => p.name === 'Contact Co').contacts.length === 1);
await api(page, '/members/switch', { on: false }, 'PUT');
await browser.close(); console.log(`== e2e-v155: ${fails ? 'some fail' : 'all pass'}`); process.exit(fails ? 1 : 0);

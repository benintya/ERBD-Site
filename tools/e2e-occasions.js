// Browser checks for v1.9.0: welcome greetings, special occasions (top bar colours + images, developer editor, preview),
// and the Google Sheet backup (against a pretend Apps Script web app).
// Run against a fresh server started with SHEET_SYNC_ALLOW_ANY=1: node tools/e2e-occasions.js http://localhost:3061 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import http from 'node:http';

// sign in: site password, nickname, and the Terms & Conditions (opened, statement ticked, agreed)
async function signIn(pg, name = 'Ben', password = 'makaraerbd26') {
  await pg.fill('#sitePassword', password);
  if (!(await pg.getAttribute('#loginName', 'readonly'))) await pg.fill('#loginName', name);
  await pg.click('.overlay button[type=submit]'); await pg.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await pg.locator('#termsDialog').count()) { if (await pg.locator('#termsName').count()) await pg.fill('#termsName', name); await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
}


const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

// a pretend Apps Script web app: records what the site sends
const got = []; let answer = { ok: true };
const gas = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => { if (req.method === 'POST') got.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(answer)); });
}).listen(0);
const GAS = `http://127.0.0.1:${gas.address().port}/macros/s/test/exec`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} }); // no surprise pop-up mid-test
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const rgb = (sel) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
const applyAll = async () => { await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached' }); await page.waitForTimeout(400); };

await page.goto(BASE + '/');
await signIn(page, 'Ben'); await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'tester'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('#welcome .w-name');

/* ---------- greeting ---------- */
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(5, 10);
const christmas = today >= '12-18' && today <= '12-26';
const g1 = (await page.textContent('#welcome')).trim();
ok('greeting has the nickname in bold, the rest not bold', await page.locator('#welcome b.w-name').textContent() === 'Ben'
  && Number(await page.locator('#welcome').evaluate((e) => getComputedStyle(e).fontWeight)) <= 400
  && Number(await page.locator('#welcome .w-name').evaluate((e) => getComputedStyle(e).fontWeight)) >= 700, g1);
await page.reload(); await page.waitForSelector('#welcome .w-name');
ok('the greeting stays the same for this visit', (await page.textContent('#welcome')).trim() === g1);

/* ---------- occasion (Christmas, if today is in it) ---------- */
if (christmas) {
  ok('Christmas greeting', g1 === 'Merry Christmas, Ben!', g1);
  ok('top bar turns Christmas green', await page.locator('header[data-occasion=christmas]').count() === 1 && (await rgb('#app > header')) === 'rgb(31, 81, 54)');
  ok('images scattered across the bar, in the corners, beside the greeting and in the background',
    await page.locator('.occ-s').count() === 12 && await page.locator('.occ-corner').count() === 2 && await page.locator('.occ-beside').count() === 1 && await page.locator('.occ-bg-tile').count() === 1);
  await page.screenshot({ path: `${OUT}/v190_christmas.png`, clip: { x: 0, y: 0, width: 1440, height: 260 } });
}

if (christmas) {
  const p3 = await ctx.newPage(); await p3.goto(BASE + '/#loa'); await p3.waitForSelector('#welcome .w-name');
  const g3 = (await p3.textContent('#welcome')).trim();
  ok('the next visit gets an everyday greeting (Christmas colours stay)', g3 !== 'Merry Christmas, Ben!' && await p3.locator('header[data-occasion=christmas]').count() === 1, g3);
  await p3.click('nav button[title="Settings"]'); await p3.locator('label.switch:has(#occasionSwitch)').click();
  ok('a visitor can turn occasion themes off for themselves', await p3.locator('header.occ').count() === 0 && await p3.locator('.occ-bg').count() === 0);
  await p3.locator('label.switch:has(#occasionSwitch)').click();
  ok('…and back on', await p3.locator('header[data-occasion=christmas]').count() === 1);
  await p3.close();
}

/* ---------- visitors can't change any of it ---------- */
const vis = await page.evaluate(async () => ({
  sync: (await fetch('/api/sheet-sync')).status,
  theme: (await fetch('/api/theme', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"reset":true}' })).status,
}));
ok('visitors can’t see the sheet setup or edit occasions', vis.sync === 403 && vis.theme === 403, JSON.stringify(vis));

/* ---------- developer: occasions editor ---------- */
await page.click('nav button[title="Settings"]');
await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#themeEditor');
await page.click('#themeEditor .occ-item[data-occ=christmas] .occ-head');
await page.locator('#themeEditor .occ-item[data-occ=christmas] label.check:has-text("Turned on") input').uncheck();
await page.waitForSelector('#devCount');
ok('turning an occasion off waits in the panel', /1 change made/.test(await page.textContent('#devCount')));
await page.click('#addGreeting');
await page.locator('#themeEditor .greet-row').last().locator('input').fill('Gas terus, {name}!');
await page.locator('#themeEditor .greet-row').last().locator('select').selectOption('any');
await applyAll();
ok('after Apply, Christmas is off for everyone', await page.locator('header.occ').count() === 0
  && (await page.evaluate(async () => (await (await fetch('/api/config')).json()).theme.occasions.find((o) => o.id === 'christmas').enabled)) === false);
const theme = await page.evaluate(async () => (await (await fetch('/api/config')).json()).theme);
ok('the new greeting is saved', theme.greetings.some((g) => g.text === 'Gas terus, {name}!'));
// a new visit gets a greeting for the time of day
const p2 = await ctx.newPage(); await p2.goto(BASE + '/#loa'); await p2.waitForSelector('#welcome .w-name');
const slot = ((h) => (h >= 4 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'late'))(new Date(Date.now() + 7 * 3600e3).getUTCHours());
const fits = theme.greetings.filter((g) => g.slot === slot || g.slot === 'any').map((g) => g.text.replace('{name}', 'Ben'));
const g2 = (await p2.textContent('#welcome')).trim();
ok('a new visit gets a greeting that fits the time of day', fits.includes(g2), `${g2} (${slot})`);
await p2.close();

// Halloween: upload an image for the scattered spot, preview it on the site, then apply
await page.click('#themeEditor .occ-item[data-occ=halloween] .occ-head');
const hw = page.locator('#themeEditor .occ-item[data-occ=halloween]');
await hw.locator('.placement[data-place=scatter] .upload-img input').setInputFiles('client/public/logo.png');
ok('uploaded image shows in the editor', await hw.locator('.placement[data-place=scatter] .img-chip').count() === 7);
await hw.locator('input[data-color=bar]').fill('#3b0a57');
await hw.locator('button:text("Preview on the site")').click();
await page.waitForSelector('header[data-occasion=halloween]');
ok('preview puts Halloween on the top bar (with the new colour, before Apply)', (await rgb('#app > header')) === 'rgb(59, 10, 87)'
  && await page.locator('.occ-s[src^="blob:"]').count() >= 1);
await page.screenshot({ path: `${OUT}/v190_halloween_preview.png`, clip: { x: 0, y: 0, width: 1440, height: 260 } });
await hw.screenshot({ path: `${OUT}/v190_editor.png` });
await applyAll();
const hwSaved = await page.evaluate(async () => (await (await fetch('/api/config')).json()).theme.occasions.find((o) => o.id === 'halloween'));
const asset = hwSaved.placements.scatter.images.find((x) => x.startsWith('asset:'));
ok('after Apply, the image is uploaded and the occasion points to it', !!asset && hwSaved.colors.bar === '#3b0a57', JSON.stringify(hwSaved.placements.scatter.images));
const served = await page.evaluate(async (n) => { const r = await fetch(`/api/assets/${n}`); return { s: r.status, t: r.headers.get('content-type') }; }, asset.slice(6));
ok('…and served to everyone', served.s === 200 && served.t === 'image/png', JSON.stringify(served));
const bad = await page.evaluate(async (th) => {
  const t = JSON.parse(JSON.stringify(th)); t.occasions[0].colors.bar = 'red;background:url(https://x)';
  return (await (await fetch('/api/theme', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: t }) })).json()).occasions[0].colors.bar;
}, { ...theme, occasions: [hwSaved] });
ok('colour codes can’t smuggle in CSS', bad === '#222222', bad);

/* ---------- Google Sheet backup ---------- */
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#sheetSync #syncScriptUrl'); await page.waitForTimeout(400);
ok('sheet backup starts with your spreadsheet link and isn’t set up', (await page.inputValue('#syncSheetUrl')).includes('1F7PzOsanw4NZpgHcldZJv5L8hqBYdA676lDN8HjHxYA')
  && /Not set up/.test(await page.textContent('#syncStatus')));
const script = await page.evaluate(async () => (await (await fetch('/api/sheet-sync')).json()).script);
const secret = script.match(/const SECRET = '([^']+)'/)[1];
await page.fill('#syncScriptUrl', 'script.google.com/macros/abc');
await page.click('#devApply'); await page.waitForSelector('#devApplyError', { timeout: 5000 }).catch(() => {});
const wrongMsg = await page.textContent('#devApplyError').catch(() => '');
ok('a wrong web app URL is refused', /Apps Script web app URL/.test(wrongMsg), wrongMsg + ' | ' + await page.textContent('#devDock'));
page.once('dialog', (d) => d.accept()); await page.click('#devCancelAll'); await page.waitForTimeout(300);
await page.fill('#syncScriptUrl', GAS);
await applyAll();
await page.waitForFunction(() => /Last synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
ok('setting it up syncs right away', /Last synced/.test(await page.textContent('#syncStatus')) && got.length >= 1 && got.at(-1).secret === secret, await page.textContent('#syncStatus'));
got.length = 0;
await page.evaluate(async () => {
  await fetch('/api/partners', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: JSON.stringify({ partner: {
    name: 'Sheet Co', stakeholderGroup: 'media', marketResearchDate: '2026-12-01', outreach: 'active', contractStart: '2026-12-01', contractEnd: '2027-11-30', contractSigned: true,
    bankAccount: '0012345678', contacts: [{ role: 'representative', name: 'Rina', gender: 'f', phone: '+62 812 1111 2222', email: 'rina@sheet.co' }] } }) });
});
for (let i = 0; i < 40 && !got.some((b) => b.partners.rows.some((r) => r[0] === 'Sheet Co')); i++) await page.waitForTimeout(150);
const last = got.at(-1);
const row = last?.partners.rows.find((r) => r[0] === 'Sheet Co');
const head = last?.partners.header || [];
ok('a partner saved by anyone is copied to the sheet', !!row && row[head.indexOf('Status')] === 'Active' && row[head.indexOf('Stakeholder group')] === 'Media'
  && row[head.indexOf('Account number')] === '0012345678', JSON.stringify(row));
const crow = last?.contacts.rows.find((r) => r[0] === 'Sheet Co');
ok('…with its contacts in the Contacts tab (phone kept as text)', !!crow && crow[2] === 'Rina' && crow[5] === "'+62 812 1111 2222" && crow[8] === 'Ibu', JSON.stringify(crow));
answer = { ok: false, error: 'Wrong secret: copy the script from ERBD Site again.' };
await page.click('#syncNow'); await page.waitForTimeout(500);
ok('a failed sync shows why', /failed.*Wrong secret/.test(await page.textContent('#syncStatus')), await page.textContent('#syncStatus'));
await page.locator('#sheetSync').screenshot({ path: `${OUT}/v190_sheet.png` });

/* ---------- feedback ---------- */
answer = { ok: true }; got.length = 0;
await page.click('#openFeedback'); await page.waitForSelector('#feedbackTab');
ok('the feedback box opens (bottom right) and asks for a 1–10 rating', /How satisfied are you with ERBD Site services\?/.test(await page.textContent('#feedbackTab')) && await page.locator('#feedbackStars button').count() === 10);
await page.fill('#feedbackText', 'The MoM preview could zoom.'); await page.click('#feedbackSend');
await page.waitForSelector('#feedbackDone');
for (let i = 0; i < 40 && !got.some((b) => b.action === 'feedback'); i++) await page.waitForTimeout(150);
const mail = got.find((b) => b.action === 'feedback');
ok('feedback is emailed to the developers through the Apps Script', !!mail && mail.to.join() === 'benintyaa@gmail.com' && mail.subject === 'New ERBD Site feedback!'
  && mail.body.includes('New ERBD Site feedback!\nBy Ben (Partnership).') && mail.body.includes('Feedback: The MoM preview could zoom.') && mail.secret === secret, JSON.stringify(mail));
await page.reload(); await page.click('nav button[title="Settings"]'); await page.waitForSelector('#feedbackCard .fb-item');
ok('…and kept for developers in Settings', (await page.textContent('#feedbackCard')).includes('The MoM preview could zoom.') && /Emailed/.test(await page.textContent('#feedbackCard .fb-item')));
await page.fill('#feedbackEmails', 'benintyaa@gmail.com\nsecond@aiesec.net'); await page.waitForSelector('#devCount');
await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached' });
ok('developers can set several feedback emails', (await page.evaluate(async () => (await (await fetch('/api/feedback')).json()).emails)).join() === 'benintyaa@gmail.com,second@aiesec.net');
await page.click('#openFeedback'); await page.click('#feedbackLater');
ok('the box can be closed', await page.locator('#feedbackTab').count() === 0);
ok('the updated Apps Script knows about feedback', script.includes("case 'feedback'") && script.includes('MailApp.sendEmail'));

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close(); gas.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll v1.9.0 checks passed');
process.exit(fails ? 1 : 0);

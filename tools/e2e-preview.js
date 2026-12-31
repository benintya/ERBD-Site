// Browser checks for v1.6: packages, blanks, live preview, logo, 3-hour developer access.
// Run against a server with a fresh DATA_DIR: node tools/e2e-preview.js http://localhost:3011 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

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

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const card = (h) => page.locator('.card', { has: page.locator(`h2:text-is("${h}")`) });

await page.goto(BASE + '/');
await page.waitForSelector('#sitePassword');
ok('logo on the sign-in screen', await page.locator('.login-logo').count() === 1);
await signIn(page, 'Ben'); await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'tester'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
ok('header shows the Makara logo instead of the text', await page.locator('header .brand img.logo').count() === 1 && !(await page.textContent('header .brand')).includes('ERBD'));

// live preview
await page.waitForSelector('.pv-page section', { timeout: 20000 });
ok('LoA preview renders the real template beside the form', await page.locator('.split.on .split-preview:visible').count() === 1);
ok('empty fields show as grey placeholders', await page.locator('.pv-page .pv-ph').count() > 3);
await card('Second Party').locator('input:not([type=checkbox])').nth(0).fill('PT Media Nusantara');
await page.waitForTimeout(900);
ok('typing updates the preview and highlights that field', (await page.locator('.pv-page .pv-active').allTextContents()).some((t) => t.includes('PT Media Nusantara')));
const ff = await page.locator('.split-preview:visible .pv-page p:has-text("PIHAK PERTAMA")').first().evaluate((el) => getComputedStyle(el.querySelector('span') || el).fontFamily);
ok('preview uses the template font (Times New Roman)', /Times New Roman/i.test(ff), ff);

// packages
await page.click('.pkg-gold');
const id0 = await page.locator('#packages ~ .plist textarea.id, .plist textarea.id').first().inputValue();
ok('Gold fills the package points (2 IG Stories, 3 broadcasts)', id0.includes('maksimal 2 (dua) kali per bulan'), id0);
ok('…with the gold colour on just the number', (await page.locator('.plist .hl-back mark.tier-gold').first().textContent()) === '2 (dua)');
ok('Gold chip selected', await page.locator('.pkg-gold.on').count() === 1);
await page.click('.pkg-silver');
const ids = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('switching to Silver replaces the numbers, no duplicates', ids.length === 3 && ids[1].includes('2 (dua)') && ids[0].includes('1 (satu)'), ids.join(' | '));
await page.waitForSelector('.split-preview:visible .pv-page .pv-silver', { timeout: 10000 }).catch(() => {});
ok('preview colours the silver numbers', await page.locator('.split-preview:visible .pv-page .pv-silver').count() >= 4);
// add another point -> Personalized, package points kept
await page.locator('.examples .ex-toggle').nth(0).click();
await page.locator('.examples').nth(0).locator('.ex-add').nth(0).click();
await page.waitForTimeout(200);
ok('adding a point switches to Personalized and keeps the package points',
  await page.locator('.pkg-personal.on').count() === 1 && (await page.locator('.plist').first().locator('textarea.id').count()) === 4);
ok('silver colour stays on the unchanged package numbers', await page.locator('.plist .hl-back mark.tier-silver').count() >= 2);
ok('the example arrives with a highlighted blank', (await page.locator('.plist .hl-back mark.blank').allTextContents()).includes('# (angka)'));

// textareas are never cut off
const clipped = await page.locator('.plist textarea').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 2).length);
ok('long points are not cut off', clipped === 0, `${clipped} clipped`);

// fill the rest and try to download with a blank left
const sp = card('Second Party').locator('input:not([type=checkbox])');
await sp.nth(1).fill('Jl. Uji No. 2, Jakarta 10110'); await sp.nth(2).fill('bidang media'); await sp.nth(3).fill('the media industry');
await sp.nth(4).fill('Dedi Uji'); await sp.nth(5).fill('Direktur'); await sp.nth(6).fill('Director');
const co = card('Partner coordinator (Pasal Koordinator)').locator('input:not([type=checkbox])');
await co.nth(0).fill('0811'); await co.nth(1).fill('dedi@uji.id');
const l2 = page.locator('.plist').nth(1);
await l2.locator('textarea.id').first().fill('PIHAK KEDUA mengunggah 2 (dua) Instagram Story.'); await l2.locator('textarea.en').first().fill('The SECOND PARTY posts 2 (two) Instagram Stories.');
await card('Agreement period').locator('input').nth(0).fill('2026-12-01'); await page.waitForTimeout(200);
ok('start date fills the package month', (await page.locator('.plist').first().locator('textarea.id').first().inputValue()).includes('dimulai dari Desember 2026') && await page.locator('.pkg-personal.on').count() === 1);
 await card('Agreement period').locator('input').nth(1).fill('2027-02-28');
await page.click('text=Download draft (.docx)'); await page.waitForTimeout(400);
const err = await page.locator('.msg.err').first().textContent().catch(() => '');
ok('download is blocked while a blank is left', /point 4: replace the blank “# \(angka\)”/.test(err), err);

// v1.7: Same as package (Second Party mirrors the numbers, not the logo) and stays in sync
await page.click('#sameAsPackage');
let ids2 = await page.locator('.plist').nth(1).locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('Same as package adds the mirrored Story + broadcast + logo points (silver numbers)', ids2.length === 4 && ids2[0].startsWith('PIHAK KEDUA mengunggah Instagram Story') && ids2[0].includes('1 (satu)')
  && ids2[1].includes('kanal komunikasi internal PIHAK KEDUA') && ids2[1].includes('2 (dua)') && /PIHAK KEDUA mencantumkan logo PIHAK PERTAMA/.test(ids2[2]), ids2.join(' | '));
ok('mirrored numbers carry the tier colour', await page.locator('.plist').nth(1).locator('.hl-back mark.tier-silver').count() >= 2);
await page.click('.pkg-gold'); await page.waitForTimeout(200);
ids2 = await page.locator('.plist').nth(1).locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('switching to Gold updates the Second Party too', ids2[0].includes('2 (dua)') && ids2[1].includes('3 (tiga)') && ids2.length === 4, ids2.join(' | '));
await page.locator('.plist').nth(1).locator('textarea.id').nth(0).fill(ids2[0].replace('2 (dua)', '4 (empat)'));
await page.waitForTimeout(150);
await page.click('.pkg-bronze'); await page.waitForTimeout(200);
ids2 = await page.locator('.plist').nth(1).locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('after a hand edit the Second Party stops following', ids2[0].includes('4 (empat)') && await page.locator('#sameAsPackage.on').count() === 0, ids2[0]);

// fill the blank and download: the package form must save (Postgres NUL bug)
const r4 = page.locator('.plist').first().locator('textarea');
const firstIds = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
const bi = firstIds.findIndex((x) => x.includes('# (angka)'));
await page.locator('.plist').first().locator('textarea.id').nth(bi).fill(firstIds[bi].replace('# (angka)', '75 (tujuh puluh lima)'));
const enNow = await page.locator('.plist').first().locator('textarea.en').nth(bi).inputValue();
await page.locator('.plist').first().locator('textarea.en').nth(bi).fill(enNow.replace('# (number)', '75 (seventy-five)'));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.click('text=Download draft (.docx)')]);
const after = await page.locator('.card[data-sec=number] .msg').first().textContent().catch(() => '');
ok('LoA made with a package downloads (no "unsupported Unicode escape sequence")', !!dl, after);

// stroke highlights: field being typed vs the rest of the section
await card('Second Party').locator('input:not([type=checkbox])').nth(2).click();
await card('Second Party').locator('input:not([type=checkbox])').nth(2).fill('bidang media digital');
await page.waitForTimeout(1200);
const act = await page.locator('.split-preview:visible .pv-active').allTextContents();
ok('the field being typed in gets its own outline colour', act.some((x) => x.includes('bidang media digital')) && await page.locator('.split-preview:visible .pv-focus').count() > 0, act.join('|'));
const shadow = await page.locator('.split-preview:visible .pv-active').first().evaluate((el) => getComputedStyle(el).boxShadow + ' r=' + getComputedStyle(el).borderRadius);
ok('outlines are rounded strokes, not fills', /47, 124, 246/.test(shadow) && /6px/.test(shadow), shadow);
await page.locator('.split-preview:visible').screenshot({ path: `${OUT}/v17_preview_strokes.png` });

// helper texts moved out of the forms
ok('no helper paragraphs left in the LoA and MoM forms', await page.locator('.dtabs .card[data-sec] p.sub').count() === 0 && await page.locator('p.lede:visible').count() === 0);
ok('premium tier cards', await page.locator('.tier-card .tc-name').count() === 4);
await page.locator('#packages').screenshot({ path: `${OUT}/v17_packages.png` });
await page.locator('.card[data-sec=obl1]').screenshot({ path: `${OUT}/v17_obligations.png` });
await page.screenshot({ path: `${OUT}/v16_loa.png` });
await page.locator('.split-preview:visible').screenshot({ path: `${OUT}/v16_loa_preview.png` });
await page.locator('.card[data-sec=obl1]').screenshot({ path: `${OUT}/v16_obligations.png` });

// MoM preview
await page.click('nav button[title="Minutes of Meeting"]');
await page.waitForFunction(() => document.querySelectorAll('.pv-page section').length > 1 || [...document.querySelectorAll('.split-preview')].some((x) => x.offsetParent && x.querySelector('section')), null, { timeout: 20000 });
await card('Meeting').locator('[data-k="meetingName"]').fill('AIESEC in UI x PT Media Nusantara');
await page.waitForTimeout(1200);
ok('MoM preview shows the meeting name', (await page.locator('.split-preview:visible .pv-page').textContent()).includes('AIESEC in UI x PT Media Nusantara Meeting'));
await page.locator('.split-preview:visible').screenshot({ path: `${OUT}/v16_mom_preview.png` });

// hide / show
await page.click('.split-preview:visible >> text=Hide');
ok('preview can be hidden', await page.locator('.split-preview:visible').count() === 0 && await page.locator('#showPreview:visible').count() === 1);
await page.click('#showPreview:visible');
ok('…and shown again', await page.locator('.split-preview:visible').count() === 1);

// phone width
await page.setViewportSize({ width: 420, height: 860 });
await page.waitForTimeout(300);
ok('on a phone the preview is behind a button', await page.locator('.split-preview:visible').count() === 0 && await page.locator('.pv-fab.mobile:visible').count() === 1);
await page.locator('.pv-fab.mobile:visible').click(); await page.waitForTimeout(1500);
ok('…which opens it full screen', await page.locator('.split-preview:visible').count() === 1);
await page.screenshot({ path: `${OUT}/v16_mobile_preview.png` });
await page.setViewportSize({ width: 1600, height: 1000 });

// developer access is 3 hours
await page.click('nav button[title="Settings"]');
await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devBadge');
const me = await page.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
const hrs = (new Date(me.developerUntil) - Date.now()) / 3600e3;
ok('developer access lasts 3 hours', hrs > 2.9 && hrs <= 3.01, hrs.toFixed(2));
await page.click('.icon-btn[aria-label]'); await page.click('nav button[title="Letter of Agreement"]'); await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/v16_loa_dark.png` });

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll v1.6 checks passed');
process.exit(fails ? 1 : 0);

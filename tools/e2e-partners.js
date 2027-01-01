// Browser checks for v1.7.1: Partner Database (categories, logos, wall PNG), ER/BD package sets,
// MoM photos, developer deletes and package editing.
// Run against a fresh server started with LOGO_FETCH_ALLOW_PRIVATE=1: node tools/e2e-partners.js http://localhost:3011 /tmp/e2e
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

// a little "website" serving a logo, for the paste-a-link path
const LOGO = fs.readFileSync(new URL('../client/public/logo.png', import.meta.url));
const site = http.createServer((req, res) => {
  if (req.url === '/brand/logo.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(LOGO); } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html></html>'); }
}).listen(0);
const SITE = `http://127.0.0.1:${site.address().port}`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const card = (h) => page.locator('.card', { has: page.locator(`h2:text-is("${h}")`) });

await page.goto(BASE + '/');
await signIn(page, 'Ben'); await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'tester'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');

/* ---------- Partner Database ---------- */
await page.click('nav button[data-tab="partners"]');
await page.waitForSelector('#logoWall');
ok('logo wall heading with the year', (await page.textContent('#logoWall .wall-title')).trim() === `Our ${new Date().getFullYear() + 1} Partners`);
ok('visitors can’t edit the heading', await page.locator('#editWall').count() === 0);

async function addPartner({ name, category, exclusive, noObligation, logo, darkLink, dropMono, group, outreach, contract }) {
  await page.click('#newPartner');
  await page.click(`#pCategory button:has(span:text-is("${category}"))`);
  if (exclusive !== undefined) await page.fill('#pExclusive', exclusive);
  if (noObligation) await page.check('#pNoObligation');
  await page.fill('#pName', name);
  await page.selectOption('#pGroup', group || 'media'); await page.fill('#pResearch', '2026-11-30');
  if (outreach) await page.click(`#pOutreach button:has-text("${outreach}")`);
  if (contract) { await page.fill('#pStart', contract[0]); await page.fill('#pEnd', contract[1]); }
  if (logo) await page.setInputFiles('.logo-slot[data-variant=color] input[type=file]', 'client/public/logo.png');
  if (darkLink) { await page.fill('.logo-slot[data-variant=dark] .ls-link input', darkLink); await page.click('.logo-slot[data-variant=dark] .ls-link button'); await page.waitForSelector('.logo-slot[data-variant=dark] .ls-stage img'); }
  if (dropMono) {
    await page.evaluate(async () => {
      const blob = await (await fetch('/logo.png')).blob();
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'mono.png', { type: 'image/png' }));
      document.querySelector('.logo-slot[data-variant=color]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('.logo-slot[data-variant=color] .ls-stage img');
  }
  if (logo) await page.waitForSelector('.logo-slot[data-variant=color] .ls-stage img');
  await page.check('#p_contractSigned').catch(() => {}); // signed LoA: an active partner (v1.53)
  await page.click('#savePartner');
}
await addPartner({ name: 'The Jakarta Post', category: 'Media partner', darkLink: `${SITE}/brand/logo.png`, dropMono: true });
await page.waitForSelector('#partnerGrid');
ok('partner card shows its logo', await page.locator('#partnerGrid .pcard[data-name="The Jakarta Post"] .pcard-logo img').count() === 1);
ok('…and is on the wall under Media Partners', (await page.textContent('#logoWall')).includes('Media Partners') && await page.locator('#logoWall .wall-logos img[alt="The Jakarta Post"]').count() === 1);

await page.click('#newPartner'); await page.click('#pCategory button:has(span:text-is("Exclusive partner"))'); await page.fill('#pName', 'Kopi Makara');
await page.click('#savePartner'); await page.waitForSelector('#partnerMsg');
ok('stakeholder group is required', /stakeholder group/.test(await page.textContent('#partnerMsg')) && await page.locator('#pGroup.bad').count() === 1);
await page.selectOption('#pGroup', 'other'); await page.click('#savePartner'); await page.waitForTimeout(150);
ok('market research date is required', /market research/.test(await page.textContent('#partnerMsg')));
await page.fill('#pResearch', '2026-11-30');
await page.click('#savePartner'); await page.waitForSelector('#partnerMsg');
ok('exclusive partner needs its type', /what kind of exclusive partner/.test(await page.textContent('#partnerMsg')));
await page.click('text=Cancel');
await addPartner({ name: 'Kopi Makara', category: 'Exclusive partner', exclusive: 'Exclusive Booth Partner', logo: true });
await page.waitForSelector('#partnerGrid');
await addPartner({ name: 'Bank Sponsor', category: 'Sponsor', noObligation: true, logo: true });
await page.waitForSelector('#partnerGrid');
await addPartner({ name: 'Old Media Co', category: 'Media partner', logo: true, group: 'ngo', outreach: 'Passive', contract: ['2025-01-01', '2025-12-31'] });
await page.waitForSelector('#partnerGrid');
ok('ended partner is greyed out with an "Ended" chip and a Re-raise button', await page.locator('.pcard.ended[data-name="Old Media Co"] .st-ended').count() === 1
  && await page.locator('.pcard[data-name="Old Media Co"] .reraise-inline').count() === 1);
ok('…shows its PIC (person icon, no approach) and stakeholder group', (await page.locator('.pcard[data-name="Old Media Co"] .pf-pic svg').count()) === 1 && (await page.textContent('.pcard[data-name="Old Media Co"] .pf-pic')).trim().length > 0 && await page.locator('.pcard[data-name="Old Media Co"] .pf-reach').count() === 0
  && (await page.textContent('.pcard[data-name="Old Media Co"] .sg-chip')).includes('NGO / Communities'));
ok('card dates read like 31 Dec 2025, no type chip', (await page.textContent('.pcard[data-name="Old Media Co"] .pcard-status')).includes('Ended 31 Dec 2025')
  && await page.locator('.pcard[data-name="Old Media Co"] .chip').count() === 0);
ok('…and is not on the logo wall', await page.locator('#logoWall img[alt="Old Media Co"]').count() === 0);
const openFilter = async () => { if (!(await page.locator('#pFilterPanel').count())) await page.click('#pFilterBtn'); await page.waitForSelector('#pFilterPanel'); };
ok('the filters sit behind one icon button next to Refresh (Refresh last)', await page.evaluate(() => { const b = document.querySelector('#pFilterBtn'), r = document.querySelector('#refreshPartners'); return !!b && !b.textContent.trim() && b.getBoundingClientRect().right <= r.getBoundingClientRect().left && r.parentElement.lastElementChild === r; }));
await openFilter();
await page.click('#statusFilter button:has-text("Inactive")');
ok('Inactive filter shows only ended partners', (await page.locator('#partnerGrid .pcard[data-name]').count()) === 1);
await page.click('#statusFilter button:has-text("Active")');
ok('Active filter hides them', await page.locator('#partnerGrid .pcard[data-name="Old Media Co"]').count() === 0);
await page.click('#statusFilter button:text-is("All")');
await page.click('#reachFilter button:has-text("Passive")');
ok('outreach filter', (await page.locator('#partnerGrid .pcard[data-name]').count()) === 1);
await page.click('#reachFilter button:has-text("Any")');
const order = await page.locator('#partnerGrid .pcard[data-name]').evaluateAll((els) => els.map((e) => [e.dataset.name, e.classList.contains('ended')]));
ok('ended partners are listed last', order.length > 1 && order.at(-1)[1] && order.findIndex((x) => x[1]) === order.length - order.filter((x) => x[1]).length, JSON.stringify(order));
const endedBg = await page.locator('#partnerGrid .pcard.ended').first().evaluate((e) => getComputedStyle(e).backgroundColor);
const liveBg = await page.locator('#partnerGrid .pcard[data-name]:not(.ended)').first().evaluate((e) => getComputedStyle(e).backgroundColor);
const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return r + g + b; };
ok('ended cards are a darker grey', lum(endedBg) < lum(liveBg) - 20, `${endedBg} vs ${liveBg}`);
const bgImg = await page.locator('#partnerGrid .pcard-logo').first().evaluate((e) => getComputedStyle(e).backgroundImage);
const wallBg2 = await page.locator('#logoWall .wall-panel').first().evaluate((e) => getComputedStyle(e).backgroundImage);
ok('partner cards show logos on a checkerboard (the wall stays plain)', bgImg.includes('conic-gradient') && !wallBg2.includes('conic'), bgImg.slice(0, 60));
await page.click('#openReraise');
await page.waitForSelector('#reraisePage .rr-row[data-name="Old Media Co"]');
ok('re-raise opens its own page (the database is hidden)', await page.locator('#partnerGrid').count() === 0 && await page.locator('#logoWall').count() === 0);
ok('new dates start empty', (await page.locator('.rr-row[data-name="Old Media Co"] .rr-start').inputValue()) === '');
await page.locator('.rr-row[data-name="Old Media Co"] .rr-go').click();
ok('re-raise needs the new dates', /fill in the new start and end dates/.test(await page.textContent('#reraiseMsg')));
await page.locator('.rr-row[data-name="Old Media Co"] .rr-start').fill('2026-12-01');
await page.locator('.rr-row[data-name="Old Media Co"] .rr-end').fill('2027-11-30');
await page.locator('.rr-row[data-name="Old Media Co"] .rr-go').click();
await page.waitForSelector('#reraiseMsg.ok');
await page.locator('#reraisePage').screenshot({ path: `${OUT}/v184_reraise_page.png` });
await page.goBack(); await page.waitForSelector('#partnerGrid');
ok('the browser back button returns to the database', await page.locator('#reraisePage').count() === 0);
ok('re-raise makes the partner active again', await page.locator('.pcard[data-name="Old Media Co"] .st-active').count() === 1);
ok('…and puts it back on the wall', await page.locator('#logoWall img[alt="Old Media Co"]').count() === 1);
await page.click('#openReraise'); await page.click('#reraiseBack'); await page.waitForSelector('#partnerGrid');
ok('the back link returns to the database', await page.locator('#reraisePage').count() === 0);
const wallText = await page.textContent('#logoWall');
ok('exclusive type gets its own wall section', wallText.includes('Exclusive Booth Partner'));
ok('"No obligation in LoA" partners stay off the wall', await page.locator('#logoWall img[alt="Bank Sponsor"]').count() === 0
  && await page.locator('#partnerGrid .pcard[data-name="Bank Sponsor"] .pf-off').count() === 1);
await openFilter();
await page.click('#pSort button[data-sort="za"]');
const za = await page.locator('#partnerGrid .pcard[data-name]:not(.ended)').evaluateAll((els) => els.map((e) => e.dataset.name));
ok('sort Z–A', za.length > 1 && za.join('|') === [...za].sort((a, b) => b.localeCompare(a, 'en', { sensitivity: 'base' })).join('|'), za.join(', '));
await page.click('#pSort button[data-sort="az"]');
ok('category filter', await (async () => { await page.click('.cat-filter button:has-text("Sponsors")'); const n = await page.locator('#partnerGrid .pcard[data-name]').count(); await page.click('.cat-filter button:has-text("All")'); return n === 1; })());

// logo versions are kept, and a visitor can replace but not remove
if (await page.locator('#pFilterPanel').count()) await page.click('#pFilterBtn'); // close the filter panel first
await page.click('#partnerGrid .pcard[data-name="The Jakarta Post"]');
ok('both logo versions saved (drag & drop, link): main + all white', await page.locator('.logo-slot .ls-stage img').count() === 2
  && /Main logo/.test(await page.textContent('#logoCard')) && /All white version/.test(await page.textContent('#logoCard')) && !/Black & white/i.test(await page.textContent('#logoCard')));
const lcBox = await page.locator('#logoCard').boundingBox(), typeBox = await page.locator('#pCategory').boundingBox();
ok('…the logo section sits inside “Edit {partner}”, above partner type', lcBox.y < typeBox.y && await page.locator('#partnerEditor #logoCard').count() === 1);
ok('visitors see no "Remove logo" / "Remove partner"', await page.locator('text=Remove logo').count() === 0 && await page.locator('text=Remove partner').count() === 0);
await page.locator('#partnerEditor').screenshot({ path: `${OUT}/v171_editor_top.png` });
await page.locator('#logoCard').screenshot({ path: `${OUT}/v171_logos.png` });
await page.click('text=Cancel');

// wall PNG
await page.click('.wall-export .seg button:text-is("Transparent")');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#downloadWall')]);
await dl.saveAs(`${OUT}/wall.png`);
const png = fs.readFileSync(`${OUT}/wall.png`);
ok('wall downloads as a 2400 px PNG', png.slice(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 2400, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
await page.click('.wall-export .seg button:text-is("White")');
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#downloadWall')]);
await dl2.saveAs(`${OUT}/wall_white.png`);
const opts = await page.locator('#wallTarget option').allTextContents();
ok('download menu: all, each category, each exclusive type', opts[0] === 'Download all' && opts.includes('Media partners only') && opts.includes('Exclusive Booth Partner only'), opts.join(' | '));
await page.selectOption('#wallTarget', 'ex-Exclusive Booth Partner');
const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('#downloadWall')]);
await dl3.saveAs(`${OUT}/wall_exclusive.png`);
const png3 = fs.readFileSync(`${OUT}/wall_exclusive.png`);
ok('"… only" downloads just that panel', dl3.suggestedFilename().includes('Exclusive Booth Partner') && png3.readUInt32BE(16) === 1600, dl3.suggestedFilename());
await page.selectOption('#wallTarget', 'all');
ok('wall board: media | sponsors | exclusive panels', await page.locator('#wallBoard .wall-panel').count() === 2 && await page.locator('#wallBoard .col-media').count() === 1 && await page.locator('#wallBoard .col-exclusive').count() === 1);
// v1.17: Edit wall (filters, hidden logos, spacing) and the logo tools
await page.click('#wallMode'); await page.waitForSelector('#wallTools');
await page.click('#wallTools .chip-pick[data-kind="exclusive"]');
ok('Edit wall: show only some kinds (exclusive off)', await page.locator('#wallBoard .col-exclusive').count() === 0 && await page.locator('#wallBoard .col-media').count() === 1);
await page.click('#wallTools .chip-pick[data-kind="exclusive"]');
await page.click('#wallBoard img[alt="The Jakarta Post"]');
ok('…click a logo to hide it (faded while editing)', await page.locator('#wallBoard img[alt="The Jakarta Post"].wl-hidden').count() === 1);
await page.fill('#wallGapXn', '300');
const gapPx = await page.locator('#wallBoard .wall-logos').first().evaluate((e) => parseFloat(getComputedStyle(e).columnGap));
const boardPx = (await page.locator('#wallBoard').boundingBox()).width;
ok('…spacing beside logos set in px (of the 2400 px wall), not capped small', Math.abs(gapPx - 300 * boardPx / 2400) < 8 && await page.inputValue('#wallGapX') === '300' && await page.getAttribute('#wallGapX', 'max') === '400', `${gapPx}px board ${boardPx} range ${await page.inputValue('#wallGapX')}`);
await page.fill('#wallGapXn', '-120');
const ov = await page.locator('#wallBoard .wall-logos').first().evaluate((e) => { const k = [...e.children]; return k.length > 1 ? [parseFloat(getComputedStyle(k[0]).marginRight), getComputedStyle(e).columnGap] : [-1, '0px']; });
ok('…below 0 the logos overlap (negative margins, no gap)', ov[1] === '0px' && ov[0] < 0 && await page.getAttribute('#wallGapX', 'min') === '-200', JSON.stringify(ov));
await page.fill('#wallGapXn', '300');
const wbBox = await page.locator('#wallBoard').boundingBox(), wtBox = await page.locator('#wallTools').boundingBox();
ok('…the edit tools sit below the wall, without the background remover', wtBox.y > wbBox.y + wbBox.height - 2 && await page.locator('#logoWall #ltFile').count() === 0);
await page.screenshot({ path: `${OUT}/v1200_walledit.png`, fullPage: false, clip: await page.locator('#logoWall').boundingBox() });
await page.click('#wallMode');
ok('done editing: the hidden logo is off the wall, with a note', !(await page.locator('#wallBoard img[alt="The Jakarta Post"]').isVisible()) && await page.locator('#wallFilteredNote').count() === 1);
await page.click('#wallFilteredNote button');
ok('“Show everything” resets the view', await page.locator('#wallFilteredNote').count() === 0 && await page.locator('#wallBoard img[alt="The Jakarta Post"]').isVisible());
await page.locator('#logoWall').screenshot({ path: `${OUT}/v172_wall.png` });
await page.click('#partnerGrid .pcard[data-name="The Jakarta Post"]'); await page.click('#bgRemover summary');
ok('background remover lives in the partner editor', await page.locator('#partnerEditor #bgRemover #ltFile').count() === 1 && /Background remover/.test(await page.textContent('#bgRemover summary')));
await page.setInputFiles('#ltFile', 'tools/logo-test.png');
await page.waitForSelector('#ltResult');
const px = async () => page.locator('#ltResult').evaluate(async (img) => { await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); const at = (a, b) => [...x.getImageData(a, b, 1, 1).data]; return { w: c.width, corner: at(0, 0), ring: at(Math.round(c.width / 2), 8), hole: at(Math.round(c.width / 2), Math.round(c.height / 2)) }; });
const r1 = await px();
ok('logo tools: the background comes off (letters’ insides kept), edges trimmed', r1.corner[3] === 0 && r1.ring[3] === 255 && r1.ring[0] > 180 && r1.hole[3] === 255 && r1.w < 140, JSON.stringify(r1));
await page.check('#ltInside'); await page.waitForTimeout(300);
ok('…“also inside letters” clears enclosed background too', (await px()).hole[3] === 0);
await page.check('#ltWhite'); await page.waitForTimeout(300);
const r3 = await px();
ok('…“make it all white” turns the logo white', r3.ring[0] === 255 && r3.ring[1] === 255 && r3.ring[3] === 255, JSON.stringify(r3));
const [ltDl] = await Promise.all([page.waitForEvent('download'), page.click('#ltDownload')]);
ok('…and downloads as a PNG', /logo-test \(no background, white\)\.png$/.test(ltDl.suggestedFilename()), ltDl.suggestedFilename());
await page.click('#bgRemover [data-use="color"]');
ok('…“Use as main logo” puts the result in the partner’s main logo slot', await page.locator('.logo-slot[data-variant=color] .ls-stage img[src^="blob:"]').count() === 1);
await page.locator('#logoCard').screenshot({ path: `${OUT}/v1200_bgremover.png` });
await page.click('text=Cancel');
await page.locator('#partnerGrid').screenshot({ path: `${OUT}/v172_cards.png` });
await page.screenshot({ path: `${OUT}/v171_partners.png`, fullPage: true });

/* ---------- obligations start empty ---------- */
await page.click('nav button[title="Letter of Agreement"]');
const o1 = page.locator('.plist').first().locator('textarea.id').first();
ok('First Party obligations start empty (no example text)', (await o1.inputValue()) === '' && (await o1.getAttribute('placeholder')) === 'Tulis kewajiban PIHAK PERTAMA…');
ok('Second Party obligations start empty', (await page.locator('.plist').nth(1).locator('textarea.id').first().inputValue()) === ''
  && !(await page.locator('.plist').nth(1).locator('textarea.id').first().getAttribute('placeholder')).includes('2 (dua)'));
await page.click('text=Download draft (.docx)'); await page.waitForTimeout(300);
ok('download is blocked and both empty lists turn red', await page.locator('.plist').nth(0).locator('textarea.bad').count() === 2 && await page.locator('.plist').nth(1).locator('textarea.bad').count() === 2);

ok('package items are folded away until "Show supply"', !(await page.locator('.pkg-gold .tc-meta').isVisible()));
await page.click('#showSupply');
ok('…which shows them', await page.locator('.pkg-gold .tc-meta').isVisible());
ok('ER package tiles list each item on its own line, Logo included', (await page.locator('.pkg-gold .tc-line').allTextContents()).join('|') === '2× Story|3× Broadcast|Logo',
  (await page.locator('.pkg-gold .tc-line').allTextContents()).join('|'));
// hidden preview: a full-height rail
await page.click('.split-preview:visible .pv-hide');
const rail = await page.locator('#showPreview:visible').boundingBox();
ok('hidden preview leaves a full-height rail on the right', rail && rail.height > 600 && rail.width < 60, JSON.stringify(rail));
await page.screenshot({ path: `${OUT}/v182_rail.png` });
await page.click('#showPreview:visible');

/* ---------- ER / BD package sets ---------- */
ok('three package sets in an ER group and a BD group, ER first for an ER signer', await page.locator('.pkg-groups .pkg-sets button').count() === 3
  && await page.locator('.pkg-group.dept-er .pkg-sets button.on').count() === 1 && await page.locator('.pkg-group.dept-bd .pkg-sets button').count() === 2);
await page.click('.dept-bd .pkg-sets button:has-text("Annual")');
await page.click('.pkg-platinum');
await page.waitForTimeout(200);
const ids = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('Platinum fills the 9 annual-partnership points', ids.length >= 9 && ids[0].includes('berukuran besar') && ids.some((x) => x.includes('speaking session')), `${ids.length}`);
ok('BD tiles show the fee', (await page.locator('.pkg-platinum .tc-fee').textContent()) === 'Rp42.500.000');
ok('…switches to Monetary and fills Rp42.500.000', await page.locator('.seg button.on:text-is("Monetary")').count() === 1
  && (await card('Transaction (Pasal 5)').locator('input').first().inputValue()) === '42500000');
ok('platinum colour on the sizes and counts', await page.locator('.plist').first().locator('mark.tier-platinum').count() >= 6);
await page.waitForSelector('.split-preview:visible .pv-platinum', { timeout: 10000 }).catch(() => {});
ok('…and in the preview', await page.locator('.split-preview:visible .pv-platinum').count() >= 6);
await page.locator('.card[data-sec=obl1]').screenshot({ path: `${OUT}/v171_bd_packages.png` });
/* ---------- proker: no logo placement ---------- */
await page.check('#prokerCheck input'); await page.waitForTimeout(150);
const idsP = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('"Proker" removes every logo point from the obligations', idsP.length === ids.length - ids.filter((x) => /logo/i.test(x)).length && !idsP.some((x) => /logo/i.test(x)), `${idsP.length} of ${ids.length}`);
ok('…keeps the package picked', await page.locator('.pkg-platinum.on').count() === 1);
ok('…and drops the logo from the package supply', !/logo/i.test(await page.locator('.pkg-platinum .tc-meta').textContent()) && /logo/i.test(await page.locator('.pkg-bronze .tc-meta').textContent()) === false);
await page.locator('.card[data-sec=obl1]').screenshot({ path: `${OUT}/v186_proker.png` });
await page.uncheck('#prokerCheck input'); await page.waitForTimeout(150);
const idsU = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('unticking brings the logo points back', idsU.length === ids.length && idsU[0].includes('berukuran besar'), `${idsU.length}`);
const prokerRes = await page.evaluate(async () => {
  const form = { kind: 'non', signerDept: 'ER', signDate: '2026-12-19', partnerName: 'Proker Co', partnerAddress: 'Jl. A 1, Depok 16424', proker: true,
    partnerSectorId: 'media', partnerSectorEn: 'media', partnerRep: 'X', partnerRepTitleId: 'D', partnerRepTitleEn: 'D', coordSame: true,
    coordPhone: '1', coordEmail: 'x@y.id', obl1Id: 'Menempatkan logo PIHAK KEDUA', obl1En: 'Place the SECOND PARTY logo', obl2Id: 'B', obl2En: 'B', startDate: '2026-12-20', endDate: '2027-01-20' };
  const r = await fetch('/api/loa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: JSON.stringify({ form }) });
  return { status: r.status, body: await r.text() };
});
ok('a proker LoA with a logo point is refused', prokerRes.status === 400 && /proker/.test(prokerRes.body), prokerRes.body.slice(0, 120));

/* ---------- step 4: Sign.com + stamp ---------- */
ok('step 4 opens Sign.com', await page.locator('#openSignCom').count() === 1 && await page.locator('[data-sec="number"] ol.steps > li').count() === 4);
ok('visitors can download the stamp but not replace it', await page.locator('#downloadStamp').count() === 1 && await page.locator('#replaceStamp').count() === 0);
const stamp0 = await page.evaluate(async () => { const r = await fetch('/api/stamp'); return { type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength }; });
ok('the default stamp is a PNG', stamp0.type === 'image/png' && stamp0.size > 5000, JSON.stringify(stamp0));
const visitorPut = await page.evaluate(async () => { const fd = new FormData(); fd.append('file', new Blob(['x']), 's.png'); return (await fetch('/api/stamp', { method: 'PUT', body: fd })).status; });
ok('visitors can’t upload a stamp', visitorPut === 403, String(visitorPut));
await page.locator('#stampCard').screenshot({ path: `${OUT}/v186_stamp.png` });
await page.click('.dept-bd .pkg-sets button:has-text("Media")'); await page.click('.pkg-bronze');
const ids2 = await page.locator('.plist').first().locator('textarea.id').evaluateAll((els) => els.map((e) => e.value));
ok('BD media Bronze replaces the annual points (Story 1× + network)', ids2.length === 2 && ids2[0].includes('1 (satu) kali') && (await card('Transaction (Pasal 5)').locator('input').first().inputValue()) === '2000000', ids2.join(' | '));
ok('BD media has no "Same as package" points', await page.locator('#sameAsPackage:disabled').count() === 1);

/* ---------- MoM photos + preview fonts ---------- */
await page.click('nav button[title="Minutes of Meeting"]');
await page.setInputFiles('#proof', ['tools/proof.png', 'client/public/logo.png']);
await page.waitForFunction(() => document.querySelectorAll('.photo').length === 2);
await page.setInputFiles('#proof', ['tools/proof.png']);
await page.waitForFunction(() => document.querySelectorAll('.photo').length === 3);
ok('photos add up instead of replacing', await page.locator('.photo').count() === 3);
await page.locator('.photo-x').nth(1).click();
ok('a photo can be removed', await page.locator('.photo').count() === 2);
await page.waitForTimeout(1500);
const font = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.split-preview .pv-page span')].find((s) => s.offsetParent && s.textContent.trim() === 'AIESEC in Universitas Indonesia');
  return el ? { family: getComputedStyle(el).fontFamily, has: document.fonts.check(`16px ${getComputedStyle(el).fontFamily.split(',')[0]}`) } : null;
});
ok('MoM preview text uses Calibri (or Carlito standing in), not Times New Roman', font && /Calibri/i.test(font.family) && font.has, JSON.stringify(font));
const logoPos = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('.split-preview .pv-page section')].find((s) => s.offsetParent);
  const img = sec?.querySelector('img'); if (!img) return null;
  const a = sec.getBoundingClientRect(), b = img.getBoundingClientRect();
  return { top: (b.top - a.top) / a.height, left: (b.left - a.left) / a.width };
});
ok('cover logo sits in the top-left corner', logoPos && logoPos.top < 0.08 && logoPos.left < 0.15, JSON.stringify(logoPos));
await page.locator('.split-preview:visible').screenshot({ path: `${OUT}/v171_mom_cover.png` });

/* ---------- developer: deletes, wall heading, package editing ---------- */
await page.click('nav button[title="Settings"]');
await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devBadge');
await page.waitForSelector('#packagesEditor');
ok('floating panel offers "Exit developer mode" even with no changes', await page.locator('#devDock #devExitDock').count() === 1 && await page.locator('#devApply').count() === 0);
await page.locator('#functionalsText').fill((await page.inputValue('#functionalsText')) + '\nTest Functional');
await page.waitForSelector('#devCount');
ok('functional list edit waits in the panel', /1 change made/.test(await page.textContent('#devCount')));
await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached' });
ok('…and is live after Apply', (await page.evaluate(async () => (await (await fetch('/api/config')).json()).functionals)).includes('Test Functional'));
const applyAll = async () => { await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached' }); await page.waitForTimeout(300); };
// ER set: Gold story 2 -> 3
await page.click('#packagesEditor .pkg-sets button:has-text("ER")');
const storyPoint = page.locator('#packagesEditor .pe-point').first();
const tiers = await page.locator('#packagesEditor .pe-tiers tbody tr input').evaluateAll((els) => els.map((e) => e.value));
await storyPoint.locator('.pe-val').nth(tiers.indexOf('Gold')).locator('input').fill('3');
await page.waitForSelector('#devCount');
ok('the edit waits in the floating panel ("1 change made.")', /^1 change made\.$/.test(await page.textContent('#devCount')), await page.textContent('#devCount'));
await page.click('nav button[title="Letter of Agreement"]');
await page.click('.dept-er .pkg-sets button'); await page.click('#showSupply');
ok('…and isn’t live before Apply', (await page.locator('.pkg-gold .tc-meta').textContent()).includes('2× Story'));
await page.click('nav button[title="Settings"]');
await page.locator('#packagesEditor .pe-point').first().locator('.pe-val').nth(tiers.indexOf('Gold')).locator('input').fill('2');
await page.waitForTimeout(100);
ok('changing it back clears the panel', await page.locator('#devCount').count() === 0);
await page.locator('#packagesEditor .pe-point').first().locator('.pe-val').nth(tiers.indexOf('Gold')).locator('input').fill('3');
await page.waitForSelector('#devCount');
page.once('dialog', (d) => d.accept());
await page.click('#devCancelAll'); await page.waitForTimeout(200);
ok('"Cancel all" throws the edits away', await page.locator('#devCount').count() === 0
  && (await page.locator('#packagesEditor .pe-point').first().locator('.pe-val').nth(tiers.indexOf('Gold')).locator('input').inputValue()) === '2');
await page.locator('#packagesEditor .pe-point').first().locator('.pe-val').nth(tiers.indexOf('Gold')).locator('input').fill('3');
await page.waitForSelector('#devCount');
await page.screenshot({ path: `${OUT}/v184_dock.png` });
await applyAll();
ok('"Apply" makes the package edit live', await page.locator('#devCount').count() === 0);

await page.locator('#packagesEditor').screenshot({ path: `${OUT}/v171_packages_editor.png` });
await page.click('nav button[title="Letter of Agreement"]');
await page.click('.dept-er .pkg-sets button');
ok('…and the LoA form uses it', (await page.locator('.pkg-gold .tc-meta').textContent()).includes('3× Story'));

await page.click('nav button[data-tab="partners"]');
await page.click('#editWall'); await page.fill('#wallYear', '2030'); await page.click('.wall-edit button[type=submit]');
ok('wall heading edit waits ("Not applied")', await page.locator('#logoWall .waiting-pill').count() === 1);
await applyAll();
ok('developer sets the wall year (2027 partners leave the wall)', (await page.textContent('#logoWall .wall-title')).includes('2030') && (await page.textContent('#logoWall')).includes('No 2030 partners'));
await page.click('#editWall'); await page.fill('#wallYear', String(new Date().getFullYear() + 1)); await page.click('.wall-edit button[type=submit]');
await applyAll();
// a developer's partner edit waits too
await page.click('#partnerGrid .pcard[data-name="Bank Sponsor"]');
await page.fill('#pNotes', 'Dev edit'); await page.fill('#pPostal', '10110'); await page.click('#savePartner');
await page.waitForSelector('#devCount');
ok('developer partner edit counts each field ("2 changes made.")', /^2 changes made\.$/.test(await page.textContent('#devCount')), await page.textContent('#devCount'));
ok('…and the card shows it as not applied', await page.locator('#partnerGrid .pcard.unapplied[data-name="Bank Sponsor"]').count() === 1);
ok('…while others still get the old version', !(await page.evaluate(async () => JSON.stringify(await (await fetch('/api/partners')).json()))).includes('Dev edit'));
await applyAll();
ok('…until Apply', (await page.evaluate(async () => JSON.stringify(await (await fetch('/api/partners')).json()))).includes('Dev edit'));
await page.click('#partnerGrid .pcard[data-name="The Jakarta Post"]');
ok('developer sees year, Remove logo and Remove partner', await page.locator('#pYear').count() === 1 && await page.locator('text=Remove logo').count() === 2 && await page.locator('text=Remove partner').count() === 1);
await page.locator('.logo-slot[data-variant=dark] button:text("Remove logo")').click();
await page.waitForFunction(() => !document.querySelector('.logo-slot[data-variant=dark] .ls-stage img'));
ok('developer removes one logo version (waiting)', await page.locator('.logo-slot .ls-stage img').count() === 1 && await page.locator('.pending-note').count() === 1);
await page.click('text=Remove partner'); await page.waitForSelector('#partnerGrid');
ok('removed partner is marked "Will be removed"', (await page.textContent('#partnerGrid .pcard[data-name="The Jakarta Post"] .pending-tag')).includes('Will be removed'));
ok('panel counts both', /^2 changes made\.$/.test(await page.textContent('#devCount')));
await applyAll();
await page.check('text=Show removed partners');
await page.waitForSelector('#partnerGrid .pcard[data-name="The Jakarta Post"]');
await page.locator('#partnerGrid .pcard[data-name="The Jakarta Post"] button:text("Delete permanently")').click();
await applyAll();
ok('developer deletes a partner permanently', await page.locator('#partnerGrid .pcard[data-name="The Jakarta Post"]').count() === 0);
await page.uncheck('text=Show removed partners');

// history delete (make a document first)
await page.evaluate(async () => {
  const form = { kind: 'non', signerDept: 'ER', signDate: '2026-12-19', partnerName: 'Delete Me', partnerAddress: 'Jl. A 1, Depok 16424',
    partnerSectorId: 'media', partnerSectorEn: 'media', partnerRep: 'X', partnerRepTitleId: 'D', partnerRepTitleEn: 'D', coordSame: true,
    coordPhone: '1', coordEmail: 'x@y.id', obl1Id: 'A', obl1En: 'A', obl2Id: 'B', obl2En: 'B', startDate: '2026-12-20', endDate: '2027-01-20' };
  await fetch('/api/loa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: JSON.stringify({ form }) });
});
await page.click('nav button[title="History"]'); await page.waitForSelector('#historyTable');
const before = await page.locator('#historyTable tbody tr').count();
await page.locator('#historyTable tbody tr').first().locator('button.del').click();
ok('History delete waits (row struck through)', await page.locator('#historyTable tr.removing').count() === 1);
await applyAll();
ok('developer deletes a document from History', before >= 1 && (await page.locator('#historyTable tbody tr').count()) === before - 1, `${before}`);
const gone = await page.evaluate(async () => (await (await fetch('/api/documents')).json()).length);
ok('…for good (not in the API either)', gone === before - 1);

// developer replaces the stamp (PNG only), waiting for Apply
await page.click('nav button[title="History"]');
ok('History has no explanation line', await page.locator('.lede').count() === 0);
await page.click('nav button[title="Letter of Agreement"]');
await page.setInputFiles('#stampFile', 'tools/proof.png');
await page.waitForSelector('#stampCard .pending-tag');
ok('new stamp waits in the panel', /1 change made/.test(await page.textContent('#devCount')));
await applyAll();
const stamp1 = await page.evaluate(async () => (await (await fetch('/api/stamp')).arrayBuffer()).byteLength);
ok('…and is live after Apply', stamp1 === (await import('node:fs')).statSync('tools/proof.png').size, `${stamp1}`);
const jpgPut = await page.evaluate(async () => { const fd = new FormData(); fd.append('file', await (await fetch('/api/stamp')).blob(), 's.png');
  const bad = new FormData(); bad.append('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70])]), 's.jpg');
  return (await fetch('/api/stamp', { method: 'PUT', body: bad })).status; });
ok('a non-PNG stamp is refused', jpgPut === 400, String(jpgPut));

// exit from the floating panel
await page.click('#devExitDock'); await page.waitForSelector('#devBadge', { state: 'detached' });
ok('"Exit developer mode" in the panel ends developer access', await page.locator('#devDock').count() === 0);
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close(); site.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll v1.7.1 checks passed');
process.exit(fails ? 1 : 0);

// v1.40.3 browser checks: New research opens straight into a canvas, "also known as", no department filter, even tiles,
// a "+" line that follows the pointer, handles on every part of a line, AIESEC cards that fit when narrow or tall,
// connections through an idea, the section builder and support form as popups, team cards as the buttons.
// node tools/e2e-v1403.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');

/* Market Research list */
await page.click('nav button[title="Market Research"]'); await page.waitForSelector('#mrNew');
ok('no “Every department” dropdown', await page.locator('#mrDeptFilter').count() === 0);
await page.click('#mrNew'); await page.waitForSelector('#mrNewOverlay');
ok('“+ New research” opens a canvas with the name box at the top, ready to type', await page.locator('#mrNewForm').count() === 0 && await page.evaluate(() => document.activeElement?.id === 'mrNewName'));
await page.keyboard.type('PT Kopi Kenangan Mantan Terindah Sejahtera Abadi'); await page.keyboard.press('Enter');
await page.waitForSelector('#mrOverlay'); await page.waitForSelector('.mrc-el');
ok('…Enter creates it and opens its board', await page.inputValue('#mrName') === 'PT Kopi Kenangan Mantan Terindah Sejahtera Abadi');
ok('no “Research Canvas” text anywhere', !/research canvas/i.test(await page.textContent('#mrCard')));

/* also known as */
await page.fill('#mrAkaInput', 'Kopi Kenangan'); await page.keyboard.press('Enter');
await page.waitForFunction(() => /Kopi Kenangan/.test(document.querySelector('.mr-akalist')?.textContent || ''));
await page.fill('#mrAkaInput', 'KK'); await page.keyboard.press('Enter'); await page.waitForFunction(() => /KK/.test(document.querySelector('.mr-akalist')?.textContent || ''));
ok('also known as: Enter adds a name, the box empties, and only developers get a remove button', await page.inputValue('#mrAkaInput') === '' && await page.locator('.mr-akax').count() === 0 && /Kopi Kenangan,\s*KK/.test(await page.textContent('.mr-akalist')));
await page.locator('#mrHead').screenshot({ path: `${OUT}/v1403_aka.png` });

/* board */
await page.click('#mrEdit'); await page.waitForSelector('#mrTools');
await page.click('#mrAddProgram'); await page.waitForSelector('.mrc-el.t-program.editing .prog-name:focus'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.click('#mrFit'); await page.waitForTimeout(300);
const progs = page.locator('.mrc-el.t-program');
const p1 = await progs.nth(0).boundingBox(), p2 = await progs.nth(1).boundingBox();
const arrows = () => page.locator('.mrc-arrow').count();
const n0 = await arrows();
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2); await page.waitForTimeout(200);
const pr = await page.locator('.mrc-offer.o-r').boundingBox();
await page.mouse.click(pr.x + pr.width / 2, pr.y + pr.height / 2);
await page.mouse.move(p2.x + p2.width / 2, p2.y + p2.height / 2, { steps: 8 }); await page.waitForTimeout(150);
const following = await page.evaluate(() => { const last = [...document.querySelectorAll('.mrc-arrow')].pop(); return last?.querySelector('path.hit')?.getAttribute('d') || ''; });
ok('clicking a “+” starts a line that follows the pointer (no button held)', await arrows() === n0 + 1 && following.length > 0 && await page.locator('#mrEndIdea').count() === 0);
await page.mouse.click(p2.x + p2.width / 2, p2.y + p2.height / 2); await page.waitForTimeout(150);
ok('…the next click on another program joins them (no menu)', await arrows() === n0 + 1 && await page.locator('#mrEndIdea').count() === 0);
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2); await page.waitForTimeout(200);
const pb = await page.locator('.mrc-offer.o-b').boundingBox();
await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.move(pb.x + 40, pb.y + 120, { steps: 4 }); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
ok('…Escape takes a following line away', await arrows() === n0 + 1);
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2); await page.waitForTimeout(200);
await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.move(pb.x - 60, pb.y + 160, { steps: 6 }); await page.mouse.click(pb.x - 60, pb.y + 160);
await page.waitForSelector('#mrEndIdea');
ok('…a click on empty board leaves the line there with + New idea / + Connect to AIESEC program', await page.locator('#mrOfferConnect').isVisible());
const lineId = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].pop().dataset.id);
await page.click('#mrEndIdea'); await page.waitForSelector('.mrc-el.editing textarea:focus'); await page.keyboard.type('bu tika can open a seminar'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);

/* an AIESEC card hung off the idea: the side panel names the program it leads back to */
const idea = page.locator('.mrc-el.t-shape').last(); const ib = await idea.boundingBox();
await page.mouse.move(ib.x - 200, ib.y + 300); await page.waitForTimeout(350);
await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 4 }); await page.waitForTimeout(200);
const ibb = await page.locator('.mrc-offer.o-b').boundingBox();
await page.mouse.click(ibb.x + ibb.width / 2, ibb.y + ibb.height / 2); await page.mouse.click(ibb.x + ibb.width / 2, ibb.y + ibb.height / 2);
await page.waitForSelector('#mrOfferConnect'); await page.click('#mrOfferConnect'); await page.waitForSelector('#mrConnect');
await page.click('.cn-tab[data-id="ls"]'); await page.click('.cn-proj[data-id="ls-competition"]'); await page.waitForSelector('#cnPlan .cn-act');
await page.locator('#cnPlan .cn-act').first().click(); await page.click('#cnAdd'); await page.waitForSelector('.mrc-el.t-project');
await page.waitForTimeout(400);
const panel = await page.textContent('#mrPanel');
ok('side panel: a card joined through an idea names the program it leads back to, “via” the idea (no “Not joined”)', !/Not joined/.test(panel) && /Untitled program\s*→\s*LS: LeadCompetition/.test(panel) && /via “bu tika can open a seminar”/.test(panel), panel.replace(/\s+/g, ' ').match(/Connected to AIESEC.{0,200}/)?.[0]);

/* the AIESEC card: logo above the title when narrow, coloured edge all the way down when taller */
await page.click('#mrFit'); await page.waitForTimeout(300);
const card = page.locator('.mrc-el.t-project').first();
await card.click({ position: { x: 40, y: 14 } }); await page.waitForTimeout(150);
let br = await page.locator('.mrc-el.t-project.sel .mrc-handle.h-br').boundingBox();
await page.mouse.move(br.x + 6, br.y + 6); await page.mouse.down(); await page.mouse.move(br.x - 200, br.y + 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
const fit = await card.evaluate((el) => { const t = el.querySelector('.ac-title').getBoundingClientRect(), l = el.querySelector('.ac-logos').getBoundingClientRect(), a = el.querySelector('.ac').getBoundingClientRect(), r = el.getBoundingClientRect(); return { logoAbove: l.bottom <= t.top + 2, inside: l.right <= r.right + 1, edge: Math.abs(a.height - r.height) < 2, w: r.width }; });
ok('…a narrow AIESEC card puts its logo above the title, inside the card', fit.logoAbove && fit.inside, JSON.stringify(fit));
ok('…and a taller card keeps its coloured edge all the way down', fit.edge, JSON.stringify(fit));
await card.screenshot({ path: `${OUT}/v1403_narrow_card.png` });

/* handles on every part of a line */
const clickLine = async (id) => {
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const pt = await page.evaluate(([i, f]) => { const pth = document.querySelector(`.mrc-arrow[data-id="${i}"] .hit`); const L = pth.getTotalLength(); const q = pth.getPointAtLength(L * f); const m = pth.getScreenCTM(); return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f }; }, [id, f]);
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(120);
    if (await page.locator(`.mrc-arrow.sel[data-id="${id}"]`).count()) return true;
  }
  return false;
};
await page.mouse.click(10 + (await page.locator('#mrViewport').boundingBox()).x, (await page.locator('#mrViewport').boundingBox()).y + 500);
await clickLine(lineId);
const segs0 = await page.locator(`.arrow-seg[data-arrow="${lineId}"]`).count();
const sg = await page.locator(`.arrow-seg[data-arrow="${lineId}"]`).first().boundingBox(); const dirV = await page.locator(`.arrow-seg[data-arrow="${lineId}"]`).first().evaluate((e) => e.classList.contains('v'));
await page.mouse.move(sg.x + sg.width / 2, sg.y + sg.height / 2); await page.mouse.down();
await page.mouse.move(sg.x + sg.width / 2 + (dirV ? 50 : 0), sg.y + sg.height / 2 + (dirV ? 0 : 50), { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
await clickLine(lineId);
const segs1 = await page.locator(`.arrow-seg[data-arrow="${lineId}"]`).count();
ok('a line has a handle on every part; moving the part next to a card bends it (more parts, more handles), ends stay on the cards', segs1 > segs0 && segs1 >= 3, `${segs0} → ${segs1}`);
await page.screenshot({ path: `${OUT}/v1403_handles.png` });
await page.click('#mrDone'); await page.waitForSelector('#mrEdit'); await page.click('#mrRefresh'); await page.waitForTimeout(600);
await page.click('#mrEdit'); await page.waitForSelector('#mrTools'); await clickLine(lineId);
ok('…the bends are saved', await page.locator(`.arrow-seg[data-arrow="${lineId}"]`).count() === segs1);
await page.click('#mrDone'); await page.click('#mrClose'); await page.waitForSelector('#mrOverlay', { state: 'detached' });

/* tiles in one row line up */
await page.click('#mrNew'); await page.waitForSelector('#mrNewOverlay'); await page.keyboard.type('TJP'); await page.click('#mrNewSave'); await page.waitForSelector('#mrOverlay'); await page.click('#mrClose'); await page.waitForSelector('#mrOverlay', { state: 'detached' });
const tiles = await page.evaluate(() => [...document.querySelectorAll('.mr-tile')].map((t) => { const r = t.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }));
ok('tiles on the same row are the same height', tiles.length === 2 && tiles[0][0] === tiles[1][0] && tiles[0][1] === tiles[1][1], JSON.stringify(tiles));

/* MKT: new section popup covers the page */
await page.click('nav button[title="MKT Request"]'); await page.click('#crNewSection'); await page.waitForSelector('#sectionBuilder');
const cover = await page.evaluate(() => { const b = document.querySelector('#sectionBuilder').parentElement; const r = b.getBoundingClientRect(); return { body: b.parentElement === document.body, w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight }; });
ok('MKT: the new-section popup darkens the whole page', cover.body && cover.w >= cover.vw - 20 && cover.h >= cover.vh - 2, JSON.stringify(cover));
await page.locator('#sectionBuilder .icon-btn').first().click();

/* support request popup */
await page.click('nav button[title="Product Support"]'); await page.waitForSelector('#supportView'); await page.click('#supNew'); await page.waitForSelector('#supportForm');
ok('Product Support: “New request” opens as a popup over a darkened page', await page.evaluate(() => document.querySelector('#supportOverlay')?.parentElement === document.body));
await page.click('#supTypes [data-type="speaker"]').catch(() => {});
await page.click('#supAssign [data-as="NM"]');
ok('…the whole team card is the button (it shows as picked)', await page.locator('#supAssign .sup-stk.on[data-as="NM"]').count() === 1 && await page.locator('#supAssign .chip-pick').count() === 0);
await page.locator('#supportForm').screenshot({ path: `${OUT}/v1403_support.png` });
await page.click('#supClose'); await page.waitForSelector('#supportOverlay', { state: 'detached' });
ok('…× closes it', true);

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n== e2e-v1403: ${fails ? 'FAILURES' : 'all passed'}`);
process.exit(fails ? 1 : 0);

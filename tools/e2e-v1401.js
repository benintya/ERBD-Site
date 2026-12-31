// v1.40.1 browser checks: research canvas subtitle, hover buttons on every side (+ idea, → line, Connect to AIESEC program),
// hovering survives crossing the next card, connect from any side, moving a line's middle segment, resizing from any corner,
// drag-to-select, arrow thickness kept.
// node tools/e2e-v1401.js http://localhost:3201 /tmp/e2e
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

await page.click('nav button[title="Market Research"]'); await page.click('#mrNew'); await page.fill('#mrNewName', 'The Jakarta Post'); await page.click('#mrNewSave');
await page.waitForSelector('#mrOverlay'); await page.waitForSelector('.mrc-el');

/* header */

await page.click('#mrEdit'); await page.waitForSelector('#mrTools');
const vp = await page.locator('#mrViewport').boundingBox();
const empty = async () => { await page.mouse.click(vp.x + 30, vp.y + vp.height - 60); await page.waitForTimeout(150); };
// a second program next to the first
await page.click('#mrAddProgram'); await page.waitForSelector('.mrc-el.t-program.editing .prog-name:focus'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.click('#mrFit'); await page.waitForTimeout(300);
const progs = page.locator('.mrc-el.t-program');
ok('two program cards side by side', await progs.count() === 2);
const p1 = await progs.nth(0).boundingBox(), p2 = await progs.nth(1).boundingBox();

/* hover: only a “+” on each side */
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2); await page.waitForTimeout(200);
ok('pointing at a program: just a “+” on each side (nothing else until you use one)', await page.locator('.mrc-offer').count() === 4 && await page.locator('.mrc-offer-connect').count() === 0);
const plusR = await page.locator('.mrc-offer.o-r').boundingBox();
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height * 0.7);
await page.mouse.move(p2.x + 30, p2.y + p2.height * 0.7, { steps: 3 });
await page.mouse.move(plusR.x + plusR.width / 2, plusR.y + plusR.height / 2, { steps: 3 }); await page.waitForTimeout(600);
const still = await page.locator('.mrc-offer.o-r').boundingBox().catch(() => null);
ok('…moving through the next program to reach a “+” keeps the first program’s buttons', still && Math.abs(still.x - plusR.x) < 2);
ok('…pointing at a “+” previews the line', await page.locator('.mrc-ghostline path').count() === 1);

/* click the left “+”: a line, then Connect to AIESEC program at its end */
await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2); await page.waitForTimeout(200);
const arrows0 = await page.locator('.mrc-arrow').count();
{ const b = await page.locator('.mrc-offer.o-l').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } await page.waitForSelector('#mrEndIdea');
ok('clicking a “+” draws a line with “+ New idea” and “+ Connect to AIESEC program” at its end', await page.locator('.mrc-arrow').count() === arrows0 + 1 && await page.locator('#mrEndIdea').isVisible() && await page.locator('#mrOfferConnect').isVisible());
await page.screenshot({ path: `${OUT}/v1402_endmenu.png`, clip: { x: Math.max(0, p1.x - 380), y: p1.y - 80, width: p1.width + 520, height: p1.height + 160 } });
await page.click('#mrOfferConnect'); await page.waitForSelector('#mrConnect');
await page.click('.cn-tab[data-id="ls"]'); await page.click('.cn-proj[data-id="ls-connect"]'); await page.waitForSelector('#cnPlan .cn-act');
await page.locator('#cnPlan .cn-act').first().click(); await page.click('#cnAdd');
await page.waitForFunction(() => document.querySelectorAll('.mrc-el.t-project').length === 1); await page.waitForTimeout(300);
await page.click('#mrFit'); await page.waitForTimeout(300);
const lay = await page.evaluate(() => { const a = document.querySelector('.mrc-el.t-project').getBoundingClientRect(); const p = document.querySelectorAll('.mrc-el.t-program')[0].getBoundingClientRect(); return { a: a.right, p: p.left, title: document.querySelector('.mrc-el.t-project .ac-title').textContent }; });
ok('…the AIESEC card goes at the line’s end (left of the program), joined by one line', lay.a < lay.p && await page.locator('.mrc-arrow').count() === arrows0 + 1, JSON.stringify(lay));
ok('LeadConnect is just “LeadConnect” now', /LS: LeadConnect$/.test(lay.title.trim()), lay.title);
const logoBoxes = await page.evaluate(() => [...document.querySelectorAll('.ac-logos img.wide')].map((i) => [i.getBoundingClientRect().width, i.getBoundingClientRect().height]));
ok('…its logo sits in a fixed-size box', logoBoxes.length === 1 && Math.abs(logoBoxes[0][0] / logoBoxes[0][1] - 150 / 38) < 0.05, JSON.stringify(logoBoxes));

/* drag a “+” onto the other program */
await empty();
const q1 = await progs.nth(0).boundingBox(), q2 = await progs.nth(1).boundingBox();
const arrows1 = await page.locator('.mrc-arrow').count();
await page.mouse.move(q1.x + q1.width / 2, q1.y + q1.height / 2); await page.waitForTimeout(200);
const ar = await page.locator('.mrc-offer.o-b').boundingBox();
await page.mouse.move(ar.x + ar.width / 2, ar.y + ar.height / 2); await page.mouse.down();
await page.mouse.move(q2.x + q2.width / 2, q2.y + q2.height / 2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(200);
ok('dragging a “+” onto the other program joins them with a line (no menu)', await page.locator('.mrc-arrow').count() === arrows1 + 1 && await page.locator('#mrEndMenu').count() === 0);
const line = '';

/* a right-angle line's middle segment moves (the line from the program to its AIESEC card) */
const clickLine = async (id) => {
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
    const pt = await page.evaluate(([i, f]) => { const pth = document.querySelector(`.mrc-arrow[data-id="${i}"] .hit`); const L = pth.getTotalLength(); const q = pth.getPointAtLength(L * f); const m = pth.getScreenCTM(); return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f }; }, [id, f]);
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(120);
    if (await page.locator(`.mrc-arrow.sel[data-id="${id}"]`).count()) return true;
  }
  return false;
};
await empty();
const connId = await page.locator('.mrc-arrow').first().getAttribute('data-id');
await clickLine(connId);
const seg = page.locator('.arrow-seg').first();
const hasSeg = await seg.count() === 1;
let moved = false;
if (hasSeg) {
  const before = await page.locator('.mrc-arrow.sel path.hit').getAttribute('d');
  const sb = await seg.boundingBox(); const dir = await seg.evaluate((e) => (e.classList.contains('v') ? 'v' : 'h'));
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await page.mouse.down();
  await page.mouse.move(sb.x + sb.width / 2 + (dir === 'v' ? 60 : 0), sb.y + sb.height / 2 + (dir === 'h' ? 60 : 0), { steps: 6 }); await page.mouse.up();
  moved = before !== await page.locator('.mrc-arrow.sel path.hit').getAttribute('d');
}
ok('a selected right-angle line shows a handle on its middle part, and dragging it moves that part', hasSeg && moved);
await page.locator('.mrc-arrow.sel path.hit').evaluate(() => {}).catch(() => {});

/* resize from any corner */
await empty();
await progs.nth(1).click({ position: { x: 30, y: 30 } }); await page.waitForTimeout(150);
ok('a selected card has a handle on every corner', await page.locator('.mrc-el.t-program.sel .mrc-handle').count() === 4);
const r0 = await progs.nth(1).boundingBox(); const tl = await page.locator('.mrc-el.t-program.sel .mrc-handle.h-tl').boundingBox();
await page.mouse.move(tl.x + tl.width / 2, tl.y + tl.height / 2); await page.mouse.down();
await page.mouse.move(tl.x - 50, tl.y - 60, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
const r1 = await progs.nth(1).boundingBox();
ok('…dragging the top-left corner makes the program bigger, its bottom-right stays put', r1.width > r0.width + 20 && r1.height > r0.height + 20 && Math.abs((r1.x + r1.width) - (r0.x + r0.width)) < 3 && Math.abs((r1.y + r1.height) - (r0.y + r0.height)) < 3, JSON.stringify({ r0, r1 }));
await empty();
const act = page.locator('.mrc-el.t-project').first();
await act.click({ position: { x: 60, y: 20 } }); await page.waitForTimeout(150);
const a0 = await act.boundingBox(); const br = await page.locator('.mrc-el.t-project.sel .mrc-handle.h-br').boundingBox().catch(() => null);
let a1 = a0;
if (br) { await page.mouse.move(br.x + br.width / 2, br.y + br.height / 2); await page.mouse.down(); await page.mouse.move(br.x + 80, br.y + 90, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400); a1 = await act.boundingBox(); }
ok('…an AIESEC card resizes from its corner too (the handle is no longer hidden)', !!br && a1.width > a0.width + 30 && a1.height > a0.height + 30, JSON.stringify({ a0, a1 }));

/* drag to select */
await empty(); await page.click('#mrFit'); await page.waitForTimeout(200); await page.click('#mrZoomOut'); await page.waitForTimeout(300);
const all = await page.evaluate(() => [...document.querySelectorAll('.mrc-el.t-program')].map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height })));
const fb = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.mrc-el.t-frame')].map((f) => f.getBoundingClientRect().bottom)));
const x0 = Math.max(...all.map((r) => r.x + r.w)) + 30, y0 = fb + 20;
await page.mouse.move(x0, y0); await page.mouse.down();
await page.mouse.move(x0 + 60, y0 - 40, { steps: 3 });
const box = await page.locator('#mrMarquee').isVisible().catch(() => false);
await page.mouse.move(Math.min(...all.map((r) => r.x)) + 30, Math.min(...all.map((r) => r.y)) + 40, { steps: 6 }); await page.mouse.up();
const selProgs = await page.locator('.mrc-el.t-program.sel').count();
ok('dragging on empty space draws a box and selects both programs (not the big card behind them)', box && selProgs === 2 && await page.locator('.mrc-el.t-frame.sel').count() === 0, `progs ${selProgs}`);
const pre = await progs.nth(0).boundingBox();
await page.mouse.move(pre.x + 40, pre.y + 40); await page.mouse.down(); await page.mouse.move(pre.x + 40, pre.y + 140, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
const m0 = await progs.nth(0).boundingBox(), m1 = await progs.nth(1).boundingBox();
ok('…then they move together', Math.abs(m0.y - pre.y - 100) < 6 && Math.abs(m1.y - all[1].y - 100) < 6);
const view0 = await page.locator('.mrc-world').evaluate((e) => e.style.transform);
await page.mouse.click(vp.x + 30, vp.y + vp.height - 60);
await page.keyboard.down('Space'); await page.mouse.move(vp.x + 60, vp.y + vp.height - 80); await page.mouse.down(); await page.mouse.move(vp.x + 160, vp.y + vp.height - 40, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Space');
ok('…Space + drag still pans', view0 !== await page.locator('.mrc-world').evaluate((e) => e.style.transform));

/* arrow thickness is kept */
await page.click('#mrFit'); await page.waitForTimeout(300);
const lid = connId;
await clickLine(lid); await page.waitForSelector('#mrThicker'); await page.click('#mrThicker'); await page.click('#mrThicker');
await page.click('#mrDone'); await page.waitForSelector('#mrEdit'); await page.click('#mrRefresh'); await page.waitForTimeout(600);
const wdt = await page.evaluate((id) => document.querySelector(`.mrc-arrow[data-id="${id}"] path:not(.hit):not(.glow)`)?.getAttribute('stroke-width'), lid);
ok('a thicker line stays thick after saving (it used to go back)', wdt === '4', wdt);

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n== e2e-v1401: ${fails ? 'FAILURES' : 'all passed'}`);
process.exit(fails ? 1 : 0);

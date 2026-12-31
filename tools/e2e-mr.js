// Market Research (v1.35): dashboard, partner page, board, editing lock, versions, contacts, menu bar.
// node tools/e2e-mr.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';

async function signIn(pg, name = 'Ben', password = 'makaraerbd26') {
  await pg.fill('#sitePassword', password);
  if (!(await pg.getAttribute('#loginName', 'readonly'))) await pg.fill('#loginName', name);
  await pg.click('.overlay button[type=submit]'); await pg.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await pg.locator('#termsDialog').count()) { if (await pg.locator('#termsName').count()) await pg.fill('#termsName', name); await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
}
async function profile(pg, dept = 'ER', func = 'Partnership') {
  await pg.waitForSelector('#profileOverlay');
  if (await pg.locator('#pfDept').count()) await pg.selectOption('#pfDept', dept).catch(() => {});
  await pg.selectOption('#pfFunc', func).catch(() => {}); await pg.fill('#pfLine', 'someline'); await pg.fill('#pfWa', '081234567890'); await pg.click('#saveProfile');
  await pg.waitForSelector('#profileOverlay', { state: 'detached' });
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
const mk = async (name, w = 1440) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
  const pg = await ctx.newPage(); pg.on('dialog', (d) => d.accept());
  const errors = []; pg.on('pageerror', (e) => errors.push(e.message)); pg.errors = errors;
  await pg.goto(BASE + '/'); await signIn(pg, name); await profile(pg);
  return pg;
};
const page = await mk('Ben');
const api = (path, body, method) => page.evaluate(async ([p, b, m]) => {
  const r = await fetch('/api' + p, { method: m || (b ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, body, method]);

/* ---------- menu bar ---------- */
const navTitles = await page.locator('#app > header nav button').evaluateAll((bs) => bs.map((b) => b.title));
ok('menu: LoA · MoM · Market Research · Partner Database · Infoblasting · MKT Request · Product Support · ExRep · MedApp · Collabs',
  navTitles.slice(0, 11).join('|') === 'Letter of Agreement|Minutes of Meeting|Market Research|Database|SnD & Finished|Infoblasting|MKT Request|Product Support|External Representation|Media Appearance|Collabs', navTitles.join('|'));
ok('…MKT Request and Product Support share one light blue pill', await page.locator('#app > header nav .nav-group[data-group="blue"] button').evaluateAll((bs) => bs.map((b) => b.dataset.tab).join(',')) === 'mkt,support');
ok('…External Representation, Media Appearance and Collabs share one light purple pill', await page.locator('#app > header nav .nav-group[data-group="purple"] button').evaluateAll((bs) => bs.map((b) => b.dataset.tab).join(',')) === 'exrep,medapp,collab');
ok('…History is a clock', await page.locator('#app > header nav button[data-tab="history"] svg circle').count() === 1);
ok('…every tab shows its icon next to its name', await page.locator('#app > header nav button[data-tab="loa"] .t-ico').isVisible() && ((await page.locator('#app > header nav button[data-tab="loa"] .t-full').isVisible()) || (await page.locator('#app > header nav button[data-tab="loa"] .t-short').isVisible())));
ok('…the blue and purple pills meet edge to edge', await page.evaluate(() => { const [b, p] = [...document.querySelectorAll('#app > header nav .nav-group')].map((g) => g.getBoundingClientRect()); return Math.abs(p.left - b.right) <= 1; }));
ok('…labels are never cut off with “…”', await page.locator('#app > header nav button').evaluateAll((bs) => bs.every((b) => b.scrollWidth <= b.clientWidth + 1 && getComputedStyle(b).textOverflow !== 'ellipsis')));
await page.locator('#app > header').screenshot({ path: `${OUT}/v1352_nav_wide.png` });
await page.setViewportSize({ width: 1180, height: 950 }); await page.waitForTimeout(400);
ok('tighter: short names (LoA, MoM, MR, Pardat…)', await page.locator('#app > header.compact').count() === 1 && (await page.locator('#app > header nav button[data-tab="mr"] .t-short').isVisible()));
await page.locator('#app > header').screenshot({ path: `${OUT}/v1350_nav_short.png` });
await page.setViewportSize({ width: 760, height: 950 }); await page.waitForTimeout(400);
const nv = await page.evaluate(() => { const n = document.querySelector('#app > header nav'); return { over: n.scrollWidth > n.clientWidth + 1, fade: n.classList.contains('fade-r') }; });
ok('tightest: still named (with icons), scrolling sideways with a faded edge', await page.locator('#app > header.icons-only').count() === 0 && (await page.locator('#app > header nav button[data-tab="mr"] .t-short').isVisible()) && nv.over && nv.fade, JSON.stringify(nv));
await page.locator('#app > header').screenshot({ path: `${OUT}/v1352_nav_narrow.png` });
ok('…Product Support is the AIESEC blue man (filled), MKT Request Instagram', await page.locator('#app > header nav button[data-tab="support"] svg[fill="currentColor"]').count() === 1);
await page.setViewportSize({ width: 1440, height: 950 }); await page.waitForTimeout(400);
await page.click('nav button[title="Product Support"]'); await page.waitForSelector('#supportView');
ok('FO/OC Support is now Product Support', /Product Support requests/.test(await page.textContent('#supportView')));
ok('the Market Research page shows only on its own tab', !(await page.locator('#mrDash').isVisible()));

/* ---------- dashboard ---------- */
await page.click('nav button[title="Market Research"]'); await page.waitForSelector('#mrDash');
await page.waitForFunction(() => /No partners yet/.test(document.querySelector('#mrDash')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
ok('Market Research starts empty', /No partners yet/.test(await page.textContent('#mrDash')));
ok('search first, with refresh and “+ New research” next to it; the form stays folded', await page.locator('#mrNewForm').count() === 0 && /New research/.test(await page.textContent('#mrNew'))
  && await (async () => { const a = await page.locator('#mrSearch').boundingBox(), r = await page.locator('#mrListRefresh').boundingBox(), n = await page.locator('#mrNew').boundingBox(); return Math.abs(a.y - r.y) < 20 && r.x > a.x && n.x > r.x; })());
ok('no status or department filter', await page.locator('#mrStatusFilter').count() === 0 && await page.locator('#mrDeptFilter').count() === 0);
await page.click('#mrNew'); await page.fill('#mrNewName', 'PT Bank Mandiri'); await page.click('#mrNewSave');
await page.waitForSelector('#mrOverlay');
ok('a new partner opens its page: a floating card over the blurred site', await page.locator('#mrCard').isVisible()
  && /blur/.test(await page.locator('#mrOverlay').evaluate((e) => getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter)));
await page.waitForSelector('.mrc-el');
ok('…its board starts from the template: title, background & values beside programs (no Notes / Alignment), a program card', await page.locator('.mrc-el.t-frame').count() === 2 && await page.locator('.mrc-el.t-program').count() === 1
  && /PT Bank Mandiri/.test(await page.textContent('#mrViewport')) && /background & values/i.test(await page.textContent('#mrViewport')) && !/Alignment with AIESEC in UI|Notes/.test(await page.textContent('#mrViewport')));
ok('…prompts as bullet points', await page.locator('.mrc-el ul.mrc-list li').count() >= 4);
ok('…undo / redo sit at the bottom right of the canvas', await (async () => { const vb = await page.locator('#mrViewport').boundingBox(), ub = await page.locator('#mrUndo').boundingBox(); return ub.x > vb.x + vb.width - 200 && ub.y > vb.y + vb.height - 80; })());
ok('…× and refresh at the top right; editing tools only after “Edit”', await page.locator('#mrClose').isVisible() && await page.locator('#mrRefresh').isVisible() && await page.locator('#mrTools').count() === 0);
await page.screenshot({ path: `${OUT}/v1351_mr_view.png` });

// editing
await page.click('#mrEdit'); await page.waitForSelector('#mrTools');
ok('Edit takes the lock: the tools appear and the status says you’re editing', /You’re editing|Saved/.test(await page.textContent('#mrStatus')));
for (const w of [1100, 900]) {
  await page.setViewportSize({ width: w, height: 760 }); await page.waitForTimeout(350);
  const hit = await page.evaluate(() => { const t = document.querySelector('#mrTools').getBoundingClientRect(); const over = (b) => b && !(t.right <= b.left || t.left >= b.right || t.bottom <= b.top || t.top >= b.bottom);
    return ['#mrDone', '#mrRefresh', '#mrClose'].filter((q) => over(document.querySelector(q)?.getBoundingClientRect())); });
  ok(`tight screen (${w}px): the editing bar never covers Done / refresh / ×`, !hit.length, hit.join(','));
  if (w === 900) await page.screenshot({ path: `${OUT}/v1380_tight_toolbar.png` });
}
await page.setViewportSize({ width: 1440, height: 950 }); await page.waitForTimeout(350);
const vp = await page.locator('#mrViewport').boundingBox();
const n0 = await page.locator('.mrc-el').count();
await page.click('#mrTools [data-tool="sticky"]'); await page.mouse.click(vp.x + vp.width * 0.72, vp.y + vp.height * 0.86);
await page.waitForSelector('.mrc-el.editing textarea:focus');
await page.keyboard.type('CSR: financial literacy for students');
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); // click empty space: done writing
ok('a sticky note, placed with a click and typed into', await page.locator('.mrc-el').count() === n0 + 1 && /financial literacy/.test(await page.textContent('#mrViewport')));
const sticky = page.locator('.mrc-el.t-sticky', { hasText: 'financial literacy' });
await sticky.click();
await page.selectOption('#mrFont', 'caveat'); await page.fill('#mrSize', '17'); await page.locator('#mrSize').press('Enter'); await page.click('#mrBigger'); await page.click('#mrBold');
await page.click('#mrSpacing'); await page.locator('#mrLine').evaluate((r) => { r.value = '2'; r.dispatchEvent(new Event('change', { bubbles: true })); });
await page.click('#mrUnderline');
await page.click('#mrListMenu'); await page.click('.mrc-menu [data-list="number"]');
await page.locator('#mrStyleBar').screenshot({ path: `${OUT}/v1351_stylebar.png` });
const clash = await page.locator('#mrStyleBar > *').evaluateAll((els) => { const r = els.map((e) => e.getBoundingClientRect()).filter((b) => b.width); for (let i = 1; i < r.length; i++) if (r[i].left < r[i - 1].right - 1 && Math.abs(r[i].top - r[i - 1].top) < 5) return true; return false; });
ok('the editing bar: nothing overlaps', !clash);
const ts = await sticky.locator('.mrc-text').evaluate((e) => ({ f: e.style.fontFamily, s: e.style.fontSize, w: e.style.fontWeight, l: e.style.lineHeight, u: e.style.textDecoration }));
ok('font, typed size (+1), bold, underline and line spacing change', /Caveat/.test(ts.f) && ts.s === '18px' && ts.w === '700' && ts.l === '2' && /underline/.test(ts.u), JSON.stringify(ts));
ok('…and numbered lists', await sticky.locator('ol.mrc-list li').count() === 1);
await page.click('#mrFill'); await page.click('.mrc-pop [data-color="#c5e1a5"]');
ok('…and the note’s colour', /197, 225, 165/.test(await sticky.evaluate((e) => getComputedStyle(e).backgroundColor)));
const b0 = await sticky.boundingBox();
await page.mouse.move(b0.x + 30, b0.y + 20); await page.mouse.down(); await page.mouse.move(b0.x + 130, b0.y + 80, { steps: 5 }); await page.mouse.up();
const b1 = await sticky.boundingBox();
ok('drag to move', b1.x > b0.x + 60 && b1.y > b0.y + 30);
await page.click('#mrUndo'); await page.waitForTimeout(100);
const b2 = await sticky.boundingBox();
ok('undo puts it back', Math.abs(b2.x - b0.x) < 3 && Math.abs(b2.y - b0.y) < 3);
await page.click('#mrRedo'); await page.waitForTimeout(100);
ok('redo moves it again', Math.abs((await sticky.boundingBox()).x - b1.x) < 3);
// programs: "+ Add new program" next to the last one, and its card grows to fit
const prFrame = page.locator('.mrc-el.t-frame', { hasText: 'Programs / products' });
const fw0 = (await prFrame.boundingBox()).width;
await page.click('#mrAddProgram'); await page.waitForTimeout(200);
ok('“+ Add new program” adds a program card next to the last one', await page.locator('.mrc-el.t-program').count() === 2);
await page.locator('.mrc-el.t-program.editing .prog-name').fill('Mandiri Edukasi Keuangan');
await page.locator('.mrc-el.t-program.editing .prog-field textarea').first().fill('Financial literacy workshops for university students');
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
ok('…with its name, description, date, agenda and possible alignment', /Mandiri Edukasi Keuangan/.test(await page.textContent('#mrViewport')) && /Financial literacy workshops/.test(await page.textContent('#mrViewport')));
await page.click('#mrAddProgram'); await page.waitForTimeout(200); await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
ok('…and the Programs card grows when they no longer fit', await page.locator('.mrc-el.t-program').count() === 3 && (await prFrame.boundingBox()).width > fw0);
// a long description: the card grows to show it all
const lastProg = page.locator('.mrc-el.t-program').last();
const h0 = (await lastProg.boundingBox()).height;
await lastProg.dblclick(); await page.waitForSelector('.mrc-el.t-program.editing');
await page.locator('.mrc-el.t-program.editing .prog-field textarea').first().fill('A long description. '.repeat(30) + 'qjygsdvckJSHDvcbpshebflheBFLHBEFLhbwqjygsdvckJSHDvcbpshebflheBFLHBEFLhbw');
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(300);
const h1 = (await lastProg.boundingBox()).height;
ok('a long description: the program card grows taller and shows it all', h1 > h0 * 1.3 && await lastProg.evaluate((e) => { const p = e.querySelector('.prog'); return p.scrollHeight <= p.clientHeight + 2; }), `${h0} → ${h1}`);
// "+ Add new program" can be dragged somewhere else, then clicked
await page.click('#mrZoomOut'); await page.click('#mrZoomOut'); await page.waitForTimeout(100);
const g0 = await page.locator('#mrAddProgram').boundingBox();
await page.mouse.move(g0.x + g0.width / 2, g0.y + g0.height / 2); await page.mouse.down(); await page.mouse.move(g0.x + g0.width / 2 - 120, g0.y + g0.height / 2 + 160, { steps: 6 }); await page.mouse.up();
const g1 = await page.locator('#mrAddProgram').boundingBox();
ok('“+ Add new program” can be dragged to another spot', g1.y > g0.y + 100 && g1.x < g0.x - 80, JSON.stringify([g0, g1]));
const nProg = await page.locator('.mrc-el.t-program').count();
await page.click('#mrAddProgram'); await page.waitForTimeout(200);
const newest = await page.locator('.mrc-el.t-program.editing').boundingBox();
ok('…and clicking it adds the program there', await page.locator('.mrc-el.t-program').count() === nProg + 1 && Math.abs(newest.y - g1.y) < 8);
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
await page.click('#mrFit');
// arrows: from one thing to another, and they follow
const stickyB = await sticky.boundingBox(); const linkB = await page.locator('.mrc-el.t-program').first().boundingBox();
await page.click('#mrTools [data-tool="arrow"]');
await page.mouse.move(stickyB.x + stickyB.width / 2, stickyB.y + stickyB.height / 2); await page.mouse.down();
await page.mouse.move(linkB.x + linkB.width / 2, linkB.y + linkB.height / 2, { steps: 8 }); await page.mouse.up();
const arrowEl = await page.evaluate(() => { const g = document.querySelector('.mrc-arrow'); return g ? g.dataset.id : ''; });
const arrowData = () => page.evaluate((id) => { const p = document.querySelector(`.mrc-arrow[data-id="${id}"] path:nth-of-type(1)`); return p ? p.getAttribute('d') : ''; }, arrowEl);
const d0 = await arrowData();
ok('an arrow drawn from one thing to another', !!arrowEl && /^M/.test(d0));
await page.click('#mrHead'); await page.click('#mrCurve'); await page.click('#mrDashed'); await page.click('#mrThicker');
ok('…its arrowheads, curve, dashes and thickness change', await page.locator(`.mrc-arrow[data-id="${arrowEl}"] path[stroke-dasharray]`).count() === 1 && / C/.test(await arrowData()) && await page.locator(`.mrc-arrow[data-id="${arrowEl}"] path[fill]:not(.hit):not(.glow)`).count() >= 1);
const sb = await sticky.boundingBox();
await page.mouse.move(sb.x + 20, sb.y + 12); await page.mouse.down(); await page.mouse.move(sb.x + 20, sb.y + 132, { steps: 5 }); await page.mouse.up();
ok('…and it follows when the note moves', (await arrowData()) !== d0);
await page.screenshot({ path: `${OUT}/v1360_arrows.png` });
// mind map
await page.click('#mrTools [data-tool="mind"]'); await page.mouse.click(vp.x + vp.width * 0.3, vp.y + vp.height * 0.88);
await page.waitForSelector('.mrc-el.t-shape.editing textarea:focus');
await page.keyboard.type('Collab ideas'); await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
const mainIdea = page.locator('.mrc-el.t-shape', { hasText: 'Collab ideas' });
await mainIdea.click(); await page.keyboard.press('Tab'); await page.waitForSelector('.mrc-el.t-shape.editing textarea:focus'); await page.keyboard.type('Speaker session'); await page.keyboard.press('Escape');
await mainIdea.click(); await page.click('#mrAddIdea'); await page.waitForSelector('.mrc-el.t-shape.editing textarea:focus'); await page.keyboard.type('Booth at their event'); await page.keyboard.press('Escape');
const branches = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].length);
ok('mind map: a main idea, and Tab / “+ Idea” branch out with curved lines', /Speaker session/.test(await page.textContent('#mrViewport')) && /Booth at their event/.test(await page.textContent('#mrViewport')) && branches === 3, `${branches} lines; ${(await page.textContent('#mrViewport')).slice(-160)}`);
await page.screenshot({ path: `${OUT}/v1360_mindmap.png` });
// connection dots (like Lucidchart): hovering with the arrow tool shows 8 dots; the arrow snaps to the one you drop on
const geo = (loc) => loc.evaluate((e) => { const m = e.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/); return { x: +m[1], y: +m[2], w: parseFloat(e.style.width), h: parseFloat(e.style.height || e.style.minHeight) }; });
const startOf = (id) => page.evaluate((i) => { const d = document.querySelector(`.mrc-arrow[data-id="${i}"] path:nth-of-type(1)`).getAttribute('d'); const m = d.match(/^M([-\d.]+),([-\d.]+)/); return { x: +m[1], y: +m[2], d }; }, id);
const speaker = page.locator('.mrc-el.t-shape', { hasText: 'Speaker session' }); const booth = page.locator('.mrc-el.t-shape', { hasText: 'Booth at their event' });
const spB = await speaker.boundingBox(), boB = await booth.boundingBox();
await page.click('#mrTools [data-tool="arrow"]');
await page.mouse.move(spB.x + spB.width - 2, spB.y + spB.height / 2, { steps: 3 });
ok('hovering with the arrow tool shows the 8 connection dots', await page.locator('.mrc-dots circle').count() === 8);
await page.mouse.down(); await page.mouse.move(boB.x + boB.width - 2, boB.y + boB.height / 2, { steps: 8 });
ok('…dragging over another item snaps to its nearest dot', await page.locator('.mrc-dots circle.on').count() === 1);
await page.mouse.up();
const newArrow = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].pop().dataset.id);
const sg = await geo(speaker), st0 = await startOf(newArrow);
ok('…and the line starts exactly on the middle of the side', Math.abs(st0.x - (sg.x + sg.w)) < 1.5 && Math.abs(st0.y - (sg.y + sg.h / 2)) < 1.5, JSON.stringify([sg, st0]));
const main = await geo(mainIdea);
const branch = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].map((g) => g.querySelector('path').getAttribute('d')));
ok('mind map lines leave the main idea from the middle of its right side', branch.some((d) => d.startsWith(`M${main.x + main.w},${main.y + main.h / 2}`)), JSON.stringify(main));
// a click with the arrow tool on an item: a proper short arrow out of its side (no stray arrowhead)
await page.click('#mrTools [data-tool="arrow"]'); const bb = await booth.boundingBox();
await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
await page.waitForTimeout(200);
const clickArrow = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].pop().querySelector('path').getAttribute('d'));
const nums = clickArrow.match(/[-\d.]+/g).map(Number);
ok('a click with the arrow tool draws a short arrow out of the item’s side, never a stray arrowhead', Math.hypot(nums[2] - nums[0], nums[3] - nums[1]) > 100, clickArrow);
await page.keyboard.press('Escape');
// v1.37: connect a program to an AIESEC product (iGV: a portfolio project, a week, an activity)
await page.click('#mrFit');
const prog1 = page.locator('.mrc-el.t-program', { hasText: 'Mandiri Edukasi Keuangan' });
await prog1.click({ position: { x: 30, y: 30 } }); await page.keyboard.press('Enter'); await page.waitForSelector('.mrc-el.t-program.editing #mrConnectBtn');
await page.click('#mrConnectBtn'); await page.waitForSelector('#mrConnect');
ok('“Connect to AIESEC”: product chips, then that product’s projects as small cards (no dropdowns): iGV’s 18 GV projects', await page.locator('#cnTabs .cn-tab[data-id]').count() === 7 && await page.locator('#cnProjects .cn-proj[data-id]').count() === 18 && await page.locator('#mrConnect select').count() === 0);
const hb = page.locator('.cn-proj[data-id="heartbeat"]');
ok('…each with the project’s logo, its SDG icon and one sentence', await hb.locator('img.cn-plogo[src="/gv/heartbeat.png"]').count() === 1 && await hb.locator('img.cn-sdg[src="/sdg/3.png"]').count() === 1 && /non-communicable diseases/.test(await hb.locator('.cn-pshort b').textContent()));
ok('…the logos load', await page.waitForFunction(() => [...document.querySelectorAll('#cnProjects img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).then(() => true).catch(() => false) || await page.evaluate(() => [...document.querySelectorAll('#cnProjects img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0)));
ok('…products are whole coloured chips with their logos (no colour dots)', await page.locator('#mrConnect .cn-dot').count() === 0 && /26, 35, 126/.test(await page.locator('.cn-tab[data-id="igv"]').evaluate((e) => getComputedStyle(e).backgroundColor)) && await page.locator('.cn-tab[data-id="igv"] img').count() === 1);
const tabs = await page.locator('#cnTabs .cn-tab[data-id]').evaluateAll((ts) => Object.fromEntries(ts.map((t) => [t.dataset.id, getComputedStyle(t).backgroundImage !== 'none' ? getComputedStyle(t).backgroundImage : getComputedStyle(t).backgroundColor])));
ok('the brand colours: oGV #f85a40, oGTa #0db9c1, AFL #ffc705, Global Village #aa1e80, AIESEC Member a blue gradient; no Host Family', /248, 90, 64/.test(tabs.ogv) && /13, 185, 193/.test(tabs.ogta) && /255, 199, 5/.test(tabs.afl) && /170, 30, 128/.test(tabs.gvil) && /gradient\(.*2, 131, 255.*69, 72, 219/.test(tabs.ja) && !tabs.hf, JSON.stringify(tabs));
ok('…the words come before the logo (“Incoming” then the GV logo)', await page.locator('.cn-tab[data-id="igv"]').evaluate((t) => t.firstElementChild.tagName === 'SPAN' && t.lastElementChild.tagName === 'IMG'));
await page.click('.cn-tab[data-id="ls"]');
ok('LeadSeries: its agendas (LeadCompetition … LeadSummit / LeadTalk … LeadExpo), in #E64E40', await page.locator('#cnProjects .cn-proj[data-id]').count() === 5 && /230, 78, 64/.test(await page.locator('.cn-tab[data-id="ls"]').evaluate((e) => getComputedStyle(e).backgroundColor)) && /LeadExpo/.test(await page.textContent('#cnProjects')) && /LeadSummit \/ LeadTalk/.test(await page.textContent('#cnProjects')));
await page.click('.cn-proj[data-id="ls-competition"]'); await page.waitForSelector('#cnPlan .cn-act');
ok('…an agenda shows its date, place and theme, and what partners can join (no weeks)', /15 May – 11 Aug 2026/.test(await page.textContent('.cn-phead')) && /Case collaborator/.test(await page.textContent('#cnPlan')) && await page.locator('#cnWeeks').count() === 0);
await page.locator('#mrConnect').screenshot({ path: `${OUT}/v1391_connect_ls.png` });
await page.click('#cnBack'); await page.click('.cn-tab[data-id="igv"]');
await page.locator('#mrConnect').screenshot({ path: `${OUT}/v1391_connect_projects.png` });
await page.click('.cn-proj[data-id="on-the-map"]'); await page.waitForSelector('#cnPlan .cn-act');
ok('clicking a project shows its weeks with the activities to tick', await page.locator('#cnPlan .cn-week').count() === 6 && await page.locator('#cnPlan .cn-act').count() >= 20 && await page.locator('#mrConnect textarea').count() === 0);
await page.click('#cnEditProject'); await page.waitForSelector('#mrProjectEditor');
const firstAct = page.locator('#peWeeks .pe-week').first().locator('.pe-act').nth(1);
await firstAct.locator('input').nth(1).fill('Know the partner and the beneficiaries');
await firstAct.locator('textarea').fill('Meet the partner\nAgree on the outcome');
await page.click('#peSave'); await page.waitForSelector('#mrProjectEditor', { state: 'detached' }); await page.waitForTimeout(200);
await page.click('#cnPlan .cn-act[data-key="0:1"]'); await page.click('#cnPlan .cn-act[data-key="2:0"]');
ok('…several can be picked', /Connect 2/.test(await page.textContent('#cnAdd')));
await page.locator('#mrConnect').screenshot({ path: `${OUT}/v1390_connect_activities.png` });
const arrows0 = await page.locator('.mrc-arrow').count();
await page.click('#cnAdd'); await page.waitForFunction(() => document.querySelectorAll('.mrc-el.t-project').length === 2);
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(400);
const acard = page.locator('.mrc-el.t-project').first();
ok('each picked activity becomes a card: “iGV: On The Map”, the week, the activity', /iGV: On The Map/.test(await acard.locator('.ac-title').textContent()) && /WEEK 1|Week 1/i.test(await acard.locator('.ac-week').textContent()) && (await acard.locator('.ac-name').textContent()).length > 10);
ok('…in On The Map’s colour (SDG 8) with its logo and SDG icon', /162, 25, 66/.test(await acard.locator('.ac').evaluate((e) => getComputedStyle(e).borderLeftColor)) && await acard.locator('.ac-logos img').count() === 2);
ok('…each joined to the program by a right-angle arrow', await page.locator('.mrc-arrow').count() === arrows0 + 2);
const az = await page.evaluate(() => ({ back: +getComputedStyle(document.querySelector('svg.mrc-arrows.back')).zIndex, frames: Math.max(...[...document.querySelectorAll('.mrc-el.t-frame')].map((f) => +getComputedStyle(f).zIndex)) }));
ok('…the arrows draw above the background cards (the “paper”)', az.back >= az.frames, JSON.stringify(az));
const aid = await page.locator('svg.mrc-arrows.back .mrc-arrow').last().getAttribute('data-id');
const apt = await page.evaluate((id) => { const pth = document.querySelector(`.mrc-arrow[data-id="${id}"] .hit`); const L = pth.getTotalLength(); const q = pth.getPointAtLength(L * 0.85); const m = pth.getScreenCTM(); return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f }; }, aid);
await page.mouse.click(apt.x, apt.y);
await page.waitForSelector('#mrForward'); await page.click('#mrForward');
ok('an arrow can be brought Forward, above every card', await page.locator(`svg.mrc-arrows.front .mrc-arrow[data-id="${aid}"]`).count() === 1);
await page.click('#mrBackward');
ok('…and back', await page.locator(`svg.mrc-arrows.back .mrc-arrow[data-id="${aid}"]`).count() === 1);
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(200);
ok('project details edited in the Connect window show on the card (aim, objectives)', /aiming to Know the partner and the beneficiaries/.test(await acard.textContent()) && /Agree on the outcome/.test(await acard.textContent()));
await acard.locator('.ac-edit').click(); await page.waitForSelector('#mrEditConn');
await page.fill('#ecNote', 'Mandiri trainers co-host the onboarding with our volunteers'); await page.click('#ecSave'); await page.waitForTimeout(300);
ok('the card’s button edits the connection: how they’d work together shows on it', /Mandiri trainers co-host the onboarding/.test(await acard.locator('.ac-note').textContent()) && /Edit connection/.test(await acard.locator('.ac-edit').textContent()));
const saved = await api('/mr-projects');
ok('…saved on the site (shared by every board)', saved.body.items.some((p) => p.id === 'on-the-map' && p.plans.find((x) => x.weeks === 6).plan[0].activities[1].aim === 'Know the partner and the beneficiaries'));
await page.click('#mrFit'); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/v1390_activity_cards.png` });
const boxes = await page.locator('.mrc-el.t-project').evaluateAll((es) => es.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
ok('…cards that grow push the next one down (no overlap)', boxes.length < 2 || boxes[1][0] >= boxes[0][1] - 1, JSON.stringify(boxes));
ok('…and the side panel lists them', (await page.textContent('#mrConnections')).match(/Mandiri Edukasi Keuangan → iGV: On The Map ·/g)?.length === 2);
// another product: anyone makes its project
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
await prog1.click({ position: { x: 30, y: 30 } }); await page.keyboard.press('Enter'); await page.click('#mrConnectBtn'); await page.waitForSelector('#mrConnect');
await page.click('.cn-tab[data-id="afl"]'); await page.click('#cnNewProject'); await page.fill('#cnProjects .cn-newname', 'Sociopreneurs'); await page.keyboard.press('Enter');
await page.waitForSelector('#cnPlan');
ok('a project for another product: “AFL: Sociopreneurs”, empty until someone adds its weeks', /AFL: Sociopreneurs/.test(await page.textContent('.cn-phead')) && /No 6-week plan yet/.test(await page.textContent('#cnPlan')));
await page.click('#cnEditProject'); await page.waitForSelector('#mrProjectEditor'); await page.click('#peAddWeek');
await page.locator('#peWeeks .pe-week').first().locator('.pe-addact').click();
await page.locator('#peWeeks .pe-act').first().locator('input').first().fill('Capacity building #1');
await page.click('#peSave'); await page.waitForSelector('#mrProjectEditor', { state: 'detached' });
await page.click('#cnPlan .cn-act[data-key="0:0"]'); await page.click('#cnAdd'); await page.waitForFunction(() => document.querySelectorAll('.mrc-el.t-project').length === 3);
ok('…filled in from the Connect window, then connected in AFL’s colour', /AFL: Sociopreneurs/.test(await page.locator('.mrc-el.t-project').nth(2).textContent()) && /Capacity building #1/.test(await page.locator('.mrc-el.t-project').nth(2).textContent()));
ok('“Connected to AIESEC” folds when it gets long, with “Show all”', await page.locator('#mrConnections .mr-links.folded').count() === 1 && /Show all 3/.test(await page.textContent('#mrLinksMore')));
await page.click('#mrLinksMore');
ok('…and opens', await page.locator('#mrConnections .mr-links.folded').count() === 0);
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(300);
// hover offers
await page.click('#mrFit'); await page.waitForTimeout(300);
await prog1.hover({ position: { x: 40, y: 40 } }); await page.waitForTimeout(200);
ok('pointing at a program offers only a “+” on each side', await page.locator('.mrc-offer').count() === 4 && await page.locator('#mrOfferConnect').count() === 0);
const nEl = await page.locator('.mrc-el').count();
await page.locator('.mrc-offer.o-b').hover(); await page.waitForTimeout(150);
ok('…pointing at a “+” previews the line it will draw', await page.locator('.mrc-ghostline path').count() === 1);
await page.screenshot({ path: `${OUT}/v1380_hover_offer.png` });
{ const b = await page.locator('.mrc-offer.o-b').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } await page.waitForSelector('#mrEndIdea');
ok('…clicking it (and clicking again where you are) draws a line and offers “+ New idea” and “Connect to AIESEC program” at its end', await page.locator('#mrEndIdea').isVisible() && await page.locator('#mrOfferConnect').isVisible());
const pill = await page.locator('#mrOfferConnect').evaluate((e) => ({ f: getComputedStyle(e).fontFamily, i: getComputedStyle(e).fontStyle }));
ok('…in Mont, italic', /Mont/.test(pill.f) && pill.i === 'italic', JSON.stringify(pill));
await page.click('#mrEndIdea'); await page.waitForSelector('.mrc-el.editing textarea:focus');
await page.keyboard.type('Financial literacy class');
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(300);
ok('…clicking it adds a joined idea there, ready to type', await page.locator('.mrc-el').count() === nEl + 1 && /Financial literacy class/.test(await page.textContent('#mrViewport')));
const ideaId = await page.locator('.mrc-el.t-shape', { hasText: 'Financial literacy class' }).getAttribute('data-id'); const idea = page.locator(`.mrc-el[data-id="${ideaId}"]`);
for (let t = 0; t < 4 && !(await idea.evaluate((e) => e.classList.contains('editing'))); t++) { await idea.hover(); await page.waitForTimeout(300); await idea.dblclick(); await page.waitForTimeout(250); }
await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.waitForTimeout(150);
const ph = await idea.evaluate((e) => { const t = e.querySelector('textarea'); const a = e.getBoundingClientRect(), b = t.getBoundingClientRect(); return { mid: Math.abs((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2), outline: getComputedStyle(e).outlineStyle, ta: getComputedStyle(t).boxShadow }; });
ok('a new idea’s “Type…” sits in the middle, with one neat outline', ph.mid < 6 && ph.outline === 'none' && ph.ta === 'none', JSON.stringify(ph));
await page.keyboard.type('Financial literacy class'); await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(200);
await idea.hover({ position: { x: 20, y: 20 } }); await page.waitForTimeout(200);
{ const b = await page.locator('.mrc-offer.o-r').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } await page.waitForSelector('#mrEndIdea');
ok('an idea can connect to AIESEC too (its “+” line offers it)', await page.locator('#mrOfferConnect').isVisible());
await page.locator('.mrc-endmenu-x').click(); await page.waitForTimeout(150);
ok('…or it just stays a line', await page.locator('#mrEndMenu').count() === 0);
const ideaArrow = await page.evaluate((id) => [...document.querySelectorAll('.mrc-arrow')].map((g) => g.querySelector('path')?.getAttribute('d')).filter(Boolean), ideaId);
ok('new ideas join with neat right-angle lines (rounded corners)', ideaArrow.some((d) => / Q/.test(d)));
const zs = await page.evaluate((id) => ({ arrows: +getComputedStyle(document.querySelector('svg.mrc-arrows')).zIndex, idea: +getComputedStyle(document.querySelector(`.mrc-el[data-id="${id}"]`)).zIndex, bg: getComputedStyle(document.querySelector(`.mrc-el[data-id="${id}"]`)).backgroundColor }), ideaId);
ok('arrows run behind ideas, and ideas are solid, so lines never cross their text', zs.arrows < zs.idea && !/rgba\(.*, 0\.\d+\)/.test(zs.bg), JSON.stringify(zs));
const gapPx = await page.evaluate((id) => { const el = document.querySelector(`.mrc-el[data-id="${id}"]`).getBoundingClientRect(); const pr = [...document.querySelectorAll('.mrc-el.t-program')].find((p) => /Mandiri Edukasi/.test(p.textContent)).getBoundingClientRect(); return (el.top - pr.bottom) / (pr.width / 260); }, ideaId);
ok('an idea added with “+” lands close to its card', gapPx > 20 && gapPx < 70, String(gapPx));
// colours: anyone can change a product's colour; a new initiative can be added
await prog1.click({ position: { x: 30, y: 30 } }); await page.keyboard.press('Enter'); await page.click('#mrConnectBtn'); await page.waitForSelector('#mrConnect');
await page.click('.cn-tab[data-id="afl"]'); await page.locator('.cn-sub .cn-recolor input').evaluate((i) => { i.value = '#2e7d32'; i.dispatchEvent(new Event('change', { bubbles: true })); });
await page.click('#cnNewProduct'); await page.fill('#cnNewName', 'Youth Speak Forum'); await page.fill('#cnNewShort', 'YSF'); await page.click('#cnNewSave');
await page.waitForFunction(() => /YSF/.test(document.querySelector('#cnTabs')?.textContent || ''));
ok('anyone adds a product / initiative', /Youth Speak Forum/.test(await page.textContent('.cn-sub')));
await page.locator('.cn-head .icon-btn').click(); await page.mouse.click(vp.x + 30, vp.y + vp.height - 120); await page.waitForTimeout(300);
ok('…and changes a product’s colour (its cards follow)', /46, 125, 50/.test(await page.locator('.mrc-el.t-project').nth(2).locator('.ac').evaluate((e) => getComputedStyle(e).borderLeftColor)));
await page.screenshot({ path: `${OUT}/v1370_board.png` });
// a table pasted from Sheets / Docs
await page.click('#mrFit'); await page.locator('#mrViewport').click({ position: { x: 5, y: 5 } });
await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/html', '<table><tr><td>Program</td><td>Date</td><td>Fit</td></tr><tr><td>Edukasi Keuangan</td><td>March</td><td>oGV</td></tr></table>'); dt.setData('text/plain', 'Program\tDate\tFit'); document.querySelector('#mrViewport').focus(); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); });
await page.waitForSelector('.mrc-el.t-table');
ok('a table pasted from Sheets / Docs becomes a table', await page.locator('.mrc-el.t-table tr').count() === 2 && /Edukasi Keuangan/.test(await page.textContent('.mrc-el.t-table')));
await page.locator('.mrc-el.t-table').click(); await page.click('#mrRowAdd'); await page.click('#mrColAdd');
ok('…with rows and columns to add', await page.locator('.mrc-el.t-table tr').count() === 3 && await page.locator('.mrc-el.t-table tr:first-child td').count() === 4);
// a picture of the board
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#mrExport')]);
const dlPath = await dl.path(); const png0 = fs.readFileSync(dlPath);
ok('the whole board downloads as a PNG', /PT Bank Mandiri board\.png$/.test(dl.suggestedFilename()) && png0.slice(1, 4).toString() === 'PNG' && png0.length > 20000, `${dl.suggestedFilename()} ${png0.length}`);
fs.copyFileSync(dlPath, `${OUT}/v1360_board_export.png`);
await page.click('#mrFit');
// zoom
const z0 = await page.textContent('#mrFit');
await page.click('#mrZoomIn');
ok('zoom in / out', (await page.textContent('#mrFit')) !== z0);
await page.click('#mrFit');
// a picture
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAJklEQVQYV2NkYPj/n4EBCxgYGP4zMDAwMjAw/GdgYGBgZGBgYAAAzQEJ/Y9rOrMAAAAASUVORK5CYII=', 'base64');
await page.setInputFiles('#mrImageFile', { name: 'csr.png', mimeType: 'image/png', buffer: png });
await page.waitForSelector('.mrc-el.t-image', { timeout: 10000 });
const src = await page.getAttribute('.mrc-el.t-image img', 'src');
ok('a picture is uploaded and placed (kept by the site when Google isn’t connected)', /^\/api\/mr\/img\/mrimg-/.test(src), src);
ok('…and loads', await page.locator('.mrc-el.t-image img').evaluate((i) => i.complete && i.naturalWidth > 0));
// paste a picture straight from the clipboard
await page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }));
  document.querySelector('#mrViewport').focus();
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
}, png.toString('base64'));
await page.waitForFunction(() => document.querySelectorAll('.mrc-el.t-image').length === 2, null, { timeout: 10000 }).catch(() => {});
ok('pasting a picture (from Canva, Google, a screenshot…) puts it on the board', await page.locator('.mrc-el.t-image').count() === 2);
// a link card (this site's own page stands in for a website)
await page.click('#mrTools [data-tool="link"]'); await page.fill('#mrLinkUrl', BASE + '/'); await page.fill('#mrLinkSlide', '3'); await page.click('#mrLinkBox button[type=submit]');
await page.waitForFunction(() => /ERBD/.test(document.querySelector('.mrc-el.t-link')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
ok('a link card shows the page’s title, with the slide number', /ERBD/.test(await page.textContent('.mrc-el.t-link')) && /slide 3/.test(await page.textContent('.mrc-el.t-link')));
// paste a link and text
await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Their foundation funded 3 student orgs in 2025'); document.querySelector('#mrViewport').focus(); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); });
await page.waitForTimeout(300);
ok('pasted text becomes a text box', /funded 3 student orgs/.test(await page.textContent('#mrViewport')));
// copy / paste elements
await sticky.click();
await page.keyboard.press('Control+d'); await page.waitForTimeout(150);
ok('Ctrl+D duplicates', await page.locator('.mrc-el.t-sticky', { hasText: 'financial literacy' }).count() === 2);
await page.keyboard.press('Delete'); await page.waitForTimeout(150);
ok('Delete removes the selection', await page.locator('.mrc-el.t-sticky', { hasText: 'financial literacy' }).count() === 1);
// autosave
await page.waitForFunction(() => /Saved/.test(document.querySelector('#mrStatus')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
ok('autosaves a moment after each change', /Saved/.test(await page.textContent('#mrStatus')));
await page.screenshot({ path: `${OUT}/v1351_mr_edit.png` });

// someone else opens it meanwhile
const id = (await api('/mr')).body.items[0].id;
const p2 = await mk('Nadia');
await p2.click('nav button[title="Market Research"]'); await p2.waitForSelector('#mrList .mr-tile');
await p2.click(`#mrList .mr-tile[data-id="${id}"]`); await p2.waitForSelector('.mrc-el');
ok('one person edits at a time: others see “Ben (ER) is editing…” and can’t press Edit', /Ben \(ER\) is editing/.test(await p2.textContent('#mrStatus')) && await p2.locator('#mrEdit').isDisabled());
ok('…but they see the board as it was last saved', /financial literacy/.test(await p2.textContent('#mrViewport')) && await p2.locator('.mrc-el.t-image').count() === 2);
await page.click('#mrTools [data-tool="text"]'); await page.mouse.click(vp.x + vp.width * 0.5, vp.y + vp.height * 0.85); await page.waitForSelector('.mrc-el.editing textarea:focus'); await page.keyboard.type('Met their CSR head at Career Fair');
await page.mouse.click(vp.x + 30, vp.y + vp.height - 120);
await p2.waitForFunction(() => /Career Fair/.test(document.querySelector('#mrViewport')?.textContent || ''), null, { timeout: 12000 }).catch(() => {});
ok('…and see new changes within a few seconds', /Career Fair/.test(await p2.textContent('#mrViewport')));
const steal = await p2.evaluate((i) => fetch(`/api/mr/${i}/board`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'x', board: { elements: [] } }) }).then((r) => r.status), id);
ok('…nobody else can save over it', steal === 423);
await p2.screenshot({ path: `${OUT}/v1351_mr_viewer.png` });
await page.click('#mrDone'); await page.waitForSelector('#mrEdit');
await p2.waitForFunction(() => !document.querySelector('#mrEdit')?.disabled, null, { timeout: 12000 }).catch(() => {});
ok('after Done, others can edit', !(await p2.locator('#mrEdit').isDisabled()));

// versions
await page.waitForSelector('#mrVersions .mr-ver');
ok('version history keeps snapshots', await page.locator('#mrVersions .mr-ver').count() >= 1);

// status, rejection, PIC, contacts
await page.selectOption('#mrStatusSel', 'approached'); await page.waitForFunction(() => /Approaching/.test(document.querySelector('#mrStatusPill')?.textContent || ''));
ok('picking a status saves it straight away (no button)', /Approaching/.test(await page.textContent('#mrStatusPill')) && await page.locator('#mrStatusSave').count() === 0);
await page.selectOption('#mrStatusSel', 'rejected'); await page.waitForSelector('#mrReasonNote');
ok('Rejected asks why first (a note, not a list)', await page.locator('#mrReasonSel').count() === 0 && /timeline clash/.test(await page.getAttribute('#mrReasonNote', 'placeholder')));
await page.fill('#mrReasonNote', 'No budget: 2027 budget already allocated; try again in Q3'); await page.keyboard.press('Enter');
await page.waitForSelector('#mrReason');
ok('…which everyone can see', /No budget/.test(await page.textContent('#mrReason')) && /Q3/.test(await page.textContent('#mrReason')) && /Rejected/.test(await page.textContent('#mrStatusPill')));
ok('…and it goes in the timeline', /No budget/.test(await page.textContent('#mrTimeline')));
await page.click('#mrAddContact'); await page.fill('#mrcName', 'Rina Wulandari'); await page.fill('#mrcRole', 'CSR Officer'); await page.fill('#mrcPhone', '081298765432'); await page.fill('#mrcEmail', 'rina@bankmandiri.co.id'); await page.fill('#mrContactForm input[placeholder="Instagram"]', 'rina.wulandari'); await page.click('#mrcSave');
await page.waitForSelector('#mrContacts .mr-contact');
const masked = await page.textContent('#mrContacts .mr-contact');
ok('contacts: phone, e-mail and Instagram stay hidden until Show', !masked.includes('081298765432') && !masked.includes('rina@bankmandiri') && !masked.includes('rina.wulandari') && /432/.test(masked));
await page.click('#mrContacts .mr-show');
await page.waitForFunction(() => /081298765432/.test(document.querySelector('#mrContacts .mr-contact')?.textContent || ''));
ok('…Show reveals them', /rina@bankmandiri\.co\.id/.test(await page.textContent('#mrContacts .mr-contact')) && /@rina\.wulandari/.test(await page.textContent('#mrContacts .mr-contact')));
ok('…and logs who opened them', /Who opened contacts \(1\)/.test(await page.textContent('#mrContacts')));
await page.fill('#mrPic', 'Nadia'); await page.locator('#mrPic').press('Tab'); await page.waitForTimeout(400);
ok('no “Status” label on the status card', !/^\s*Status/.test(await page.textContent('#mrStatusCard')));
ok('status has its own highlighted card at the top', await page.locator('#mrStatusCard').count() === 1 && /Rejected/.test(await page.textContent('#mrStatusCard')));
ok('contributors are grouped by year (the year of their edit)', (await page.textContent('#mrPanel .mr-year-label')).trim() === String(new Date().getFullYear()));
ok('contributors: just the name, coloured by department', (await page.textContent('#mrPanel .mr-person')).trim() === 'Ben' && /67, 160, 71/.test(await page.locator('#mrPanel .mr-person').evaluate((e) => getComputedStyle(e).backgroundColor)));
ok('the timeline is a flow line', await page.locator('#mrTimeline .mr-step').count() >= 3 && await page.locator('#mrTimeline .mr-flow').count() === 1);
ok('contacts: name, the role under it, then the details', await page.locator('#mrContacts .mr-crole').count() === 1);
ok('Partner Database: choose one from a list; Copy to Partner Database sits apart', await page.locator('#mrPardatPick').count() === 1 && await page.locator('.mr-copywrap #mrCopyPardat').count() === 1);
await page.locator('#mrPanel').screenshot({ path: `${OUT}/v1352_mr_panel.png` });
// contacts with a hierarchy: staff under their head, one click each way
await page.locator('#mrContacts .mr-contact').first().locator('.mr-addstaff').click(); await page.waitForSelector('#mrContactForm .mr-under');
ok('“+ Add staff” under a head', /Staff under Rina Wulandari/.test(await page.textContent('#mrContactForm')));
await page.fill('#mrcName', 'Dimas Pratama'); await page.fill('#mrcRole', 'Staff CSR'); await page.click('#mrcSave');
await page.waitForFunction(() => document.querySelectorAll('#mrContacts .mr-contact').length === 2);
const dim = page.locator('#mrContacts .mr-contact', { hasText: 'Dimas Pratama' });
ok('…the staff member is indented under their head', await dim.getAttribute('data-depth') === '1' && (await dim.boundingBox()).x > (await page.locator('#mrContacts .mr-contact', { hasText: 'Rina Wulandari' }).boundingBox()).x + 10);
await page.locator('#mrContacts .mr-contact', { hasText: 'Rina Wulandari' }).locator('.mr-addhead').click(); await page.waitForSelector('#mrContactForm .mr-under');
await page.fill('#mrcName', 'Sari Head of CSR'); await page.fill('#mrcRole', 'Head of CSR'); await page.click('#mrcSave');
await page.waitForFunction(() => document.querySelectorAll('#mrContacts .mr-contact').length === 3);
const depths = await page.locator('#mrContacts .mr-contact').evaluateAll((cs) => cs.map((c) => `${c.querySelector('b, .mr-cname')?.textContent.trim().split(' ')[0]}:${c.dataset.depth}`).join(','));
ok('“+ Add their head” puts the new head above, everyone one step further in', depths === 'Sari:0,Rina:1,Dimas:2', depths);
await page.locator('#mrContacts').screenshot({ path: `${OUT}/v1380_contacts.png` });
await page.click('#mrClose'); await page.waitForSelector('#mrOverlay', { state: 'detached' });

// dashboard: the row, search, duplicates, PIC notices
await page.waitForSelector('#mrList .mr-tile');
const tileTxt = await page.locator('#mrList .mr-tile').first().evaluate((t) => [...t.children].map((c) => c.textContent.trim()).join(' | '));
ok('dashboard: small cards with just the name and status', tileTxt === 'PT Bank Mandiri | Rejected', tileTxt);
await page.fill('#mrSearch', 'career fair');
ok('search reaches what’s written on the board', await page.locator('#mrList .mr-tile').count() === 1);
await page.fill('#mrSearch', 'telkomsel');
ok('…no match, no rows', await page.locator('#mrList .mr-tile').count() === 0);
await page.fill('#mrSearch', '');
await page.click('#mrNew'); await page.fill('#mrNewName', 'Bank Mandiri'); await page.click('#mrNewSave');
await page.waitForSelector('#mrSimilar');
ok('adding the same partner again warns who has it', /PT Bank Mandiri/.test(await page.textContent('#mrSimilar')) && /PIC Nadia/.test(await page.textContent('#mrSimilar')));
await page.fill('#mrNewName', 'Telkomsel'); await page.check('#mrNewBlank'); await page.selectOption('#mrNewStatus', 'approached'); await page.click('#mrNewSave');
await page.waitForSelector('#mrOverlay'); await page.waitForTimeout(500);
ok('a blank entry (just to mark it approached) has an empty board', await page.locator('.mrc-el').count() === 0);
await page.click('#mrClose'); await page.waitForSelector('#mrOverlay', { state: 'detached' });
ok('rejections are counted', /Rejected 1/.test(await page.textContent('#mrRejectStats')));
await page.screenshot({ path: `${OUT}/v1351_mr_dashboard.png` });
// Nadia is PIC now; Ben changed the status → she sees it on the site
await p2.click('#mrClose'); await p2.click('nav button[title="Market Research"]');
await p2.click('#mrListRefresh'); await p2.waitForSelector('#mrMine');
ok('the PIC sees on the site that someone else changed their partner’s status', /PT Bank Mandiri → Rejected \(Ben\)/.test(await p2.textContent('#mrMine')));

// archive, bring back, delete (developers)
const tel = (await api('/mr')).body.items.find((x) => x.name === 'Telkomsel');
await page.click(`#mrList .mr-tile[data-name="Telkomsel"]`); await page.waitForSelector('#mrArchive');
await page.click('#mrArchive'); await page.waitForSelector('#mrOverlay', { state: 'detached' });
await page.waitForFunction(() => !document.querySelector('#mrList .mr-tile[data-name="Telkomsel"]'), null, { timeout: 5000 }).catch(() => {});
ok('anyone can archive: it leaves the list', await page.locator('#mrList .mr-tile[data-name="Telkomsel"]').count() === 0);
await page.check('#mrShowArchived'); await page.waitForSelector('#mrList .mr-tile[data-name="Telkomsel"]');
ok('…and find it under Archived', true);
ok('only developers delete for good', (await api(`/mr/${tel.id}`, null, 'DELETE')).status === 403);
await page.uncheck('#mrShowArchived');

// Copy to Partner Database (not in Pardat yet)
await page.click('#mrList .mr-tile[data-name="PT Bank Mandiri"]'); await page.waitForSelector('#mrCopyPardat');
await page.click('#mrCopyPardat'); await page.check('#mrCopyBox input[type=checkbox]'); await page.click('#mrCopyGo');
await page.waitForSelector('#pName, [data-k="name"], #partnerForm', { timeout: 8000 }).catch(() => {});
await page.waitForTimeout(500);
const pdName = await page.evaluate(() => [...document.querySelectorAll('input')].map((i) => i.value).filter((v) => /Bank Mandiri|081298765432/.test(v)));
ok('Copy to Partner Database opens a new partner there with the name and the ticked contacts', pdName.includes('PT Bank Mandiri') && pdName.includes('081298765432'), pdName.join(' | '));

// a new term: earlier work stays under its year, new changes go under the new term
await api('/auth/developer', { key: 'makaradevelop' });
const y0 = (await api('/term')).body.year;
ok('developers set the current term', (await api('/term', { year: y0 + 1 }, 'PUT')).body.year === y0 + 1);
const bm = (await api('/mr')).body.items.find((x) => x.name === 'PT Bank Mandiri');
await api(`/mr/${bm.id}/meta`, { pic: 'Ben', user: { name: 'Ben', dept: 'ER' } }, 'PUT');
const yrs = (await api(`/mr/${bm.id}`)).body.item.contributors.filter((c) => c.name === 'Ben').map((c) => c.year).sort();
ok('…Ben’s earlier work stays under the old term, his new change goes under the new one', yrs.join(',') === `${y0},${y0 + 1}`, yrs.join(','));
ok('no page errors', !page.errors.length && !p2.errors.length, [...page.errors, ...p2.errors].join(' | '));
console.log(fails ? `${fails} FAILED` : 'All MR checks passed');
await browser.close();
process.exit(fails ? 1 : 0);

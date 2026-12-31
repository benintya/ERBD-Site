// v1.40.5 browser checks: program picture moves inside its frame (it used to stick to the top), new iGV portfolio
// (4-, 6- and 8-week plans), lighter tabs, ExRep / MedApp / Collabs forms as small popups, potential media
// appearances hidden by default, who's online (centred, blurred, live dots), MR status on one line, ⚠ + heads-up,
// skinnier MR header, panel button at the panel's corner, lighter program cards, filter / story / collabs styles,
// the satisfaction prompt (first 5 minutes, clock = ask again later, never again once rated), nav names.
// node tools/e2e-v1405.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { GV_PORTFOLIO } from '../shared/gvPortfolio.js';
import { cleanBoard, mergeProjects, newProgram } from '../shared/mr.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* the portfolio (no browser needed) */
const hb = GV_PORTFOLIO.find((p) => p.id === 'heartbeat');
ok('iGV portfolio: 18 projects, each with 4-, 6- and 8-week plans', GV_PORTFOLIO.length === 18 && GV_PORTFOLIO.every((p) => [4, 6, 8].every((w) => p.plans.some((x) => x.weeks === w && x.plan.length))));
ok('…from the new sheet (Heartbeat week 6 of 8: access to healthcare; week 7: community campaigns)', /Access to healthcare/.test(hb.plans.find((x) => x.weeks === 8).plan[5].title) && /Community campaigns/.test(hb.plans.find((x) => x.weeks === 8).plan[6].title));
ok('…every week has activities and the week numbers run in order', GV_PORTFOLIO.every((p) => p.plans.every((pl) => pl.plan.every((w) => w.activities.length)))
  && GV_PORTFOLIO.find((p) => p.id === 'equify').plans.find((x) => x.weeks === 8).plan.at(-1).title.startsWith('week 8'));
ok('…resource links kept from the old portfolio where the activity is the same', GV_PORTFOLIO.flatMap((p) => p.plans.flatMap((pl) => pl.plan.flatMap((w) => w.activities))).filter((a) => a.link).length > 300);
const merged = mergeProjects(GV_PORTFOLIO, [{ id: 'heartbeat', product: 'igv', name: 'Heartbeat', plans: [{ weeks: 6, plan: [{ title: 'w1', activities: [{ text: 'edited' }] }] }] }]);
ok('…a project someone edited before still gets the new 4- and 8-week plans', merged.find((p) => p.id === 'heartbeat').plans.map((p) => p.plan.length).join() === '4,1,8');
ok('program cards: a new card is the lighter grey, and old default-grey cards turn lighter too', newProgram(0, 0).color === '#e7e9ed'
  && cleanBoard({ elements: [{ id: 'a', type: 'program', x: 0, y: 0, w: 300, h: 300, color: '#d9d9d9' }] }).elements[0].color === '#e7e9ed');

function png(w, h) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 200; raw[i + 1] = y * 255 / h; raw[i + 2] = 90; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(`${OUT}/tall.png`, png(150, 600));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
async function login(p, name) {
  await p.goto(BASE + '/');
  await p.fill('#sitePassword', 'makaraerbd26'); await p.fill('#loginName', name);
  await p.click('.overlay button[type=submit]'); await p.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await p.locator('#termsDialog').count()) { if (await p.locator('#termsName').count()) await p.fill('#termsName', 'Ben'); await p.check('#termsStatement'); await p.click('#termsAccept'); }
  await p.waitForSelector('#profileOverlay'); await p.selectOption('#pfFunc', 'Partnership'); await p.fill('#pfLine', 'benfarrel'); await p.fill('#pfWa', '081234567890'); await p.click('#saveProfile');
  await p.waitForSelector('nav');
}
await login(page, 'Ben');

/* nav names */
const navFull = async () => page.evaluate(() => ['mr', 'partners', 'loa'].map((t) => { const b = document.querySelector(`nav button[data-tab="${t}"]`); return getComputedStyle(b.querySelector('.t-full')).display !== 'none'; }));
ok('nav: “Market Research” and “Partner Database” in full when there’s room', (await navFull()).slice(0, 2).every(Boolean), JSON.stringify(await navFull()));
await page.setViewportSize({ width: 1180, height: 950 }); await page.waitForTimeout(500);
const mid = await navFull(); const midCls = await page.getAttribute('#app > header', 'class');
ok('…with less room the others shorten first; those two shorten only when even that doesn’t fit', !/compact/.test(midCls) ? mid.every(Boolean) : /compact-all/.test(midCls) ? !mid[0] && !mid[1] : mid[0] && mid[1] && !mid[2], `${midCls} ${JSON.stringify(mid)}`);
await page.setViewportSize({ width: 760, height: 950 }); await page.waitForTimeout(500);
ok('…and on a narrow screen they shorten too (MR, Pardat)', /compact-all/.test(await page.getAttribute('#app > header', 'class')) || !(await navFull())[0]);
await page.setViewportSize({ width: 1440, height: 950 }); await page.waitForTimeout(400);
ok('Infoblasting: a tilted megaphone icon', /^M3\.6 11\.2/.test(await page.getAttribute('nav button[data-tab="bc"] .t-ico path', 'd')));
await page.locator('nav').screenshot({ path: `${OUT}/v1405_nav.png` });

/* who's online */
await page.waitForFunction(() => /\d+\s*online/.test(document.querySelector('#onlineNow')?.textContent || ''));
await page.hover('#onlineNow'); await page.waitForTimeout(300);
const on = await page.evaluate(() => { const p = document.querySelector('#onlineNow .online-pill').getBoundingClientRect(), l = document.querySelector('.online-list'), r = l.getBoundingClientRect(); const cs = getComputedStyle(l);
  const row = document.querySelector('.online-row'), rr = row.getBoundingClientRect();
  return { centre: Math.abs((p.left + p.right) / 2 - (r.left + r.right) / 2), blur: cs.backdropFilter || cs.webkitBackdropFilter, bg: cs.backgroundColor, dot: !!row.querySelector('.online-dot:first-child'), anim: getComputedStyle(row.querySelector('.online-dot')).animationName, sides: [Math.round(rr.left - r.left), Math.round(r.right - rr.right)] }; });
ok('who’s online: the list sits centred under the pill, with even margins on both sides', on.centre <= 2 && Math.abs(on.sides[0] - on.sides[1]) <= 1, JSON.stringify(on));
ok('…a darker see-through, blurred background', /blur/.test(on.blur) && /rgba\(24, 28, 38/.test(on.bg));
ok('…and a pulsing live dot before each name', on.dot && on.anim === 'mrPulse');
await page.screenshot({ path: `${OUT}/v1405_online.png`, clip: { x: 900, y: 0, width: 540, height: 260 } });
await page.mouse.move(10, 600);

/* tabs */
await page.click('nav button[title="MKT Request"]'); await page.waitForSelector('.dtab-add:visible'); await page.click('.dtab-add:visible'); await page.waitForTimeout(200);
const tb = await page.evaluate(() => { const off = [...document.querySelectorAll('.dtab:not(.on)')].find((e) => e.offsetParent); const add = [...document.querySelectorAll('.dtab-add')].find((e) => e.offsetParent); const bg = (e) => getComputedStyle(e).backgroundColor;
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return /^color\(/.test(c) ? (m[0] + m[1] + m[2]) * 255 : m[0] + m[1] + m[2]; }; return { off: bg(off), add: bg(add), page: bg(document.body), lumOff: lum(bg(off)), lumPage: lum(bg(document.body)) }; });
ok('tabs that aren’t open: a lighter grey (only a little darker than the page)', tb.lumOff < tb.lumPage && tb.lumPage - tb.lumOff < 30, JSON.stringify(tb));
ok('…and the “+” circle is the same colour', tb.add === tb.off);
/* IG story box */
const sh = await page.evaluate(() => getComputedStyle(document.querySelector('.cr-post-card')).boxShadow);
ok('MKT IG Story: “The story” box floats (a drop shadow)', sh !== 'none' && !/inset/.test(sh), sh);
await page.locator('.dtabs[data-kind="mkt"] .dtab-strip').screenshot({ path: `${OUT}/v1405_tabs.png` });
await page.locator('.cr-post-card').first().screenshot({ path: `${OUT}/v1405_story.png` });

/* ExRep / MedApp / Collabs popups */
for (const [title, key, label] of [['External Representation', 'ex', 'ExRep'], ['Media Appearance', 'ma', 'MedApp'], ['Collabs', 'co', 'collab']]) {
  await page.click(`nav button[title="${title}"]`); await page.waitForSelector(`#${key}New`);
  const inCorner = await page.evaluate((k) => { const b = document.querySelector(`#${k}New`), list = b.closest('.tr-list'); if (!list) return false; const r = b.getBoundingClientRect(), l = list.getBoundingClientRect(); return l.right - r.right < 40 && r.top - l.top < 50; }, key);
  ok(`${label}: “${(await page.textContent(`#${key}New`)).trim()}” in the corner of the list; no form on the page`, inCorner && new RegExp(`Add new ${label}`, 'i').test(await page.textContent(`#${key}New`)) && await page.locator(`[data-sec$="-form"]:visible`).count() === 0);
  await page.click(`#${key}New`); await page.waitForSelector(`#${key}Overlay`);
  const pop = await page.evaluate((k) => { const o = document.querySelector(`#${k}Overlay`), c = o.querySelector('.form-card'); return { fixed: getComputedStyle(o).position, bg: getComputedStyle(o).backgroundColor, w: c.getBoundingClientRect().width }; }, key);
  ok(`…opens as a small popup over a darkened background`, pop.fixed === 'fixed' && /rgba/.test(pop.bg) && pop.w <= 645, JSON.stringify(pop));
  if (key === 'ex') await page.locator('#exOverlay .form-card').screenshot({ path: `${OUT}/v1405_exrep_popup.png` });
  await page.click(`#${key}Close`); await page.waitForTimeout(150);
  ok('…and closes with ×', await page.locator(`#${key}Overlay`).count() === 0);
}
const coShadow = await page.evaluate(() => getComputedStyle(document.querySelector('.co-stat') || document.body).boxShadow);
ok('Collabs: the Exchange / Non Exchange counts are raised, not pressed in', !/inset/.test(coShadow), coShadow);
await page.click('nav button[title="Media Appearance"]'); await page.waitForSelector('#maNew');
ok('MedApp: potential media appearances are hidden by default (a developer setting shows them)', await page.locator('#igMentions').count() === 0
  && (await page.evaluate(() => fetch('/api/config').then((r) => r.json()))).igMentionsShow === false);
await page.locator('#medappView .tr-split').screenshot({ path: `${OUT}/v1405_medapp.png` });

/* Partner Database filter */
await page.click('nav button[data-tab="partners"]'); await page.click('#pFilterBtn'); await page.waitForSelector('#pFilterPanel');
const fp = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('#pFilterPanel')); return { pad: parseFloat(cs.paddingTop), w: document.querySelector('#pFilterPanel').getBoundingClientRect().width }; });
ok('Partner Database: a compact filter panel (wide enough for categories on one line since v1.46)', fp.pad <= 10 && fp.w <= 640, JSON.stringify(fp));
await page.locator('#pFilterPanel').screenshot({ path: `${OUT}/v1405_filter.png` });
await page.keyboard.press('Escape');

/* MR board */
await page.click('nav button[title="Market Research"]'); await page.click('#mrNew'); await page.waitForSelector('#mrNewOverlay .mrc-el');
await page.keyboard.type('Antam'); await page.click('#mrNewSave'); await page.waitForSelector('#mrEdit');
const hd = await page.evaluate(() => { const n = document.querySelector('#mrName'); n.focus(); const cs = getComputedStyle(n); return { head: document.querySelector('#mrHead').getBoundingClientRect().height, h: n.getBoundingClientRect().height, rad: parseFloat(cs.borderTopLeftRadius) }; });
ok('MR header: skinnier, with a smaller, squarer box around the name', hd.head <= 50 && hd.h <= 33 && hd.rad <= 8, JSON.stringify(hd));
await page.locator('#mrHead').screenshot({ path: `${OUT}/v1405_head.png` });
await page.keyboard.press('Tab');
const st = await page.evaluate(() => { const p = document.querySelector('#mrStatusPill'); const lh = parseFloat(getComputedStyle(p).lineHeight) || 20; return { h: p.getBoundingClientRect().height, lh, text: p.textContent.trim() }; });
ok('MR status: “Never been approached” fits on one line', st.h < st.lh * 1.6, JSON.stringify(st));
ok('heads-up: a ⚠ + button instead of underlined words', /⚠/.test(await page.textContent('#mrWarnAdd')) && /\+/.test(await page.textContent('#mrWarnAdd')) && !/Add a heads-up/.test(await page.textContent('#mrWarnAdd'))
  && await page.evaluate(() => getComputedStyle(document.querySelector('#mrWarnAdd')).textDecorationLine) === 'none');
const tg = await page.evaluate(() => { const p = document.querySelector('#mrPanel').getBoundingClientRect(), r = document.querySelector('#mrPanelToggle').getBoundingClientRect(); return { right: Math.round(p.right - r.right), top: Math.round(r.top - p.top) }; });
ok('panel button: at the panel’s top-right corner while it’s open', tg.right >= 0 && tg.right <= 16 && tg.top <= 16, JSON.stringify(tg));
await page.locator('#mrPanel').screenshot({ path: `${OUT}/v1405_panel.png`, clip: undefined });
await page.click('#mrPanelToggle'); await page.waitForTimeout(200);
const tg2 = await page.evaluate(() => { const m = document.querySelector('.mr-main').getBoundingClientRect(), r = document.querySelector('#mrPanelToggle').getBoundingClientRect(); return { left: Math.round(r.left - m.left), top: Math.round(r.top - m.top) }; });
ok('…and at the board’s top-left when folded', tg2.left <= 16 && tg2.top <= 16, JSON.stringify(tg2));
await page.click('#mrPanelToggle'); await page.waitForTimeout(200);
/* program card colour and picture */
await page.click('#mrEdit'); await page.waitForSelector('#mrTools'); await page.click('#mrFit'); await page.waitForTimeout(200);
const prog = page.locator('.mrc-el.t-program').first();
ok('program card: the lighter default colour', await prog.evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(231, 233, 237)');
const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), prog.locator('.prog-img').dblclick()]); await fc.setFiles(`${OUT}/tall.png`);
await page.waitForSelector('.mrc-el.t-program .prog-img img', { timeout: 15000 }); await page.waitForTimeout(400);
const fit = await prog.locator('.prog-img').evaluate((b) => { const i = b.querySelector('img'); const r = b.getBoundingClientRect(), q = i.getBoundingClientRect(); return Math.abs(r.height - q.height) < 1 && Math.abs(r.top - q.top) < 1; });
ok('program picture: fills its frame exactly (it used to hang off the bottom, so the top always showed)', fit);
await prog.locator('.prog-img').dblclick(); await page.waitForSelector('.prog-adjust');
const ib = await prog.locator('.prog-img').boundingBox();
await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2); await page.mouse.down(); await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2 + 40, { steps: 5 }); await page.mouse.up();
const pos = await prog.locator('.prog-img img').evaluate((i) => getComputedStyle(i).objectPosition);
ok('…dragging it down shows more of the top of a tall picture (it moves)', /^50% (\d+)%/.test(pos) && Number(pos.match(/^50% (\d+)%/)[1]) < 50, pos);
await prog.screenshot({ path: `${OUT}/v1405_program.png` });
await page.locator('.prog-adjust .btn:has-text("Done")').click();
await page.click('#mrDone').catch(() => {});

/* satisfaction prompt (a second person, no "already shown" flag) */
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p2 = await ctx2.newPage(); await login(p2, 'Tata');
await p2.evaluate(() => localStorage.setItem('erbd.usedMs', String(4.9 * 60000)));
await p2.waitForSelector('#feedbackTab', { timeout: 40000 }).catch(() => {});
ok('satisfaction: asked within the first 5 minutes of use', await p2.locator('#feedbackTab').count() === 1);
ok('…with a clock button (ask me later) instead of ×', await p2.locator('#feedbackLater svg circle').count() === 1 && await p2.locator('#feedbackClose').count() === 0);
await p2.locator('#feedbackTab').screenshot({ path: `${OUT}/v1405_feedback.png` });
await p2.click('#feedbackLater');
const next = await p2.evaluate(() => [Number(localStorage.getItem('erbd.fbAskAt')), Number(localStorage.getItem('erbd.usedMs'))]);
ok('…the clock asks again after 20 more minutes', (await p2.locator('#feedbackTab').count()) === 0 && next[0] - next[1] === 20 * 60000, JSON.stringify(next));
await p2.evaluate(() => localStorage.setItem('erbd.usedMs', String(Number(localStorage.getItem('erbd.fbAskAt')) - 5000)));
await p2.waitForSelector('#feedbackTab', { timeout: 40000 }).catch(() => {});
ok('…and does', await p2.locator('#feedbackTab').count() === 1);
await p2.click('#feedbackStars [data-star="8"]'); await p2.fill('#feedbackText', 'MR canvas is handy');
const [rq] = await Promise.all([p2.waitForResponse((r) => r.url().endsWith('/api/feedback') && r.request().method() === 'POST'), p2.click('#feedbackSend')]);
ok('…rating sent', rq.ok());
const rated = await p2.evaluate(() => fetch('/api/feedback/rated?name=Tata').then((r) => r.json()));
ok('…the site remembers that Tata has rated (for every device)', rated.rated === true);
const p3 = await ctx2.newPage(); await p3.goto(BASE + '/'); await p3.waitForSelector('nav');
await p3.evaluate(() => { localStorage.removeItem('erbd.rated'); localStorage.setItem('erbd.usedMs', String(60 * 60000)); localStorage.setItem('erbd.fbAskAt', '0'); sessionStorage.clear(); });
await p3.reload(); await p3.waitForSelector('nav'); await p3.waitForTimeout(17000);
ok('…and never asks again once someone has rated', await p3.locator('#feedbackTab').count() === 0);
const devRows = await page.evaluate(async () => { const r = await fetch('/api/feedback'); return r.status; });
ok('…ratings are kept for the backup spreadsheet’s Ratings tab (nickname, full name, department, rating, reason)', fs.readFileSync('server/src/app.js', 'utf8').includes("tab: 'Ratings', header: ['Nickname', 'Full name', 'Department'") && devRows > 0);

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

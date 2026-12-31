// v1.40.4 browser checks: research canvas header and side panel (name lined up, panel button on the board, also-known-as
// in the panel with a fade, "Choose"), the new statuses (saved straight away; Rejected / Do not approach need a note;
// Partnered asks how it went), heads-up note, New research shows everything at once, program cards (no agenda /
// alignment, italic date, picture zoom & drag), select-all moves bent lines too, who's online, tab contrast, LoA amount.
// node tools/e2e-v1404.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

// a small wide PNG (a picture that isn't the card's shape)
function png(w, h) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = x * 255 / w; raw[i + 1] = 120; raw[i + 2] = y * 255 / h; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(`${OUT}/wide.png`, png(600, 150));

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

/* who's online */
await page.waitForFunction(() => /\d+\s*online/.test(document.querySelector('#onlineNow')?.textContent || ''));
await page.hover('#onlineNow'); await page.waitForTimeout(250);
ok('“N online” in the top bar; pointing at it lists who (nickname and functional)', /1\s*online/.test(await page.textContent('#onlineNow .online-pill')) && await page.locator('.online-list').isVisible() && /Ben/.test(await page.textContent('.online-list')) && /Partnership/.test(await page.textContent('.online-list')));
await page.locator('header').first().screenshot({ path: `${OUT}/v1404_online.png` });

/* LoA amount */
await page.click('nav button[title="Letter of Agreement"]'); await page.click('button:text-is("Monetary")');
await page.waitForSelector('#reqAmount');
ok('LoA, monetary: the amount isn’t filled in for you, only an example', (await page.inputValue('#reqAmount')) === '' && /^e\.g\. Rp/.test(await page.getAttribute('#reqAmount', 'placeholder')));
await page.click('#openPrefilled'); await page.waitForTimeout(200);
ok('…and the request form won’t open until it’s typed', await page.locator('#reqAmountNeed').isVisible());

/* tab contrast */
await page.click('nav button[title="MKT Request"]'); await page.waitForSelector('.dtab-add:visible'); await page.click('.dtab-add:visible'); await page.waitForTimeout(150);
const tabs = await page.evaluate(() => { const off = [...document.querySelectorAll('.dtab:not(.on)')].find((e) => e.offsetParent); const bg = (e) => getComputedStyle(e).backgroundColor; return { off: bg(off), page: bg(document.body) }; });
ok('a tab that isn’t open is a little darker than the page', tabs.off !== 'rgba(0, 0, 0, 0)' && tabs.off !== tabs.page, JSON.stringify(tabs));
await page.locator('.dtab-strip:visible').first().screenshot({ path: `${OUT}/v1404_tabs.png` });

/* New research: everything shows straight away */
await page.click('nav button[title="Market Research"]'); await page.click('#mrNew'); await page.waitForSelector('#mrNewOverlay .mrc-el');
ok('New research shows the side panel and the starting board right away, with the name box to type in', await page.locator('#mrNewOverlay .mr-statuscard').count() === 1 && await page.locator('#mrNewOverlay .mrc-el.t-program').count() >= 1 && await page.evaluate(() => document.activeElement?.id === 'mrNewName'));
await page.keyboard.type('Antam'); await page.waitForTimeout(150);
ok('…the board’s title follows the name as you type', /Antam/.test(await page.textContent('#mrNewOverlay .mr-main')));
await page.locator('#mrNewOverlay .mr-card').screenshot({ path: `${OUT}/v1404_new.png` });
await page.keyboard.press('Enter'); await page.waitForSelector('#mrOverlay .mrc-el');

/* header and panel */
const lay = await page.evaluate(() => {
  const n = document.querySelector('#mrName'); const cs = getComputedStyle(n); const t = n.getBoundingClientRect().left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
  const head = document.querySelector('#mrHead').getBoundingClientRect(); const tog = document.querySelector('#mrPanelToggle'); const main = document.querySelector('.mr-main').getBoundingClientRect();
  return { textX: Math.round(t - head.left), togInMain: true, togTL: (() => { const p = document.querySelector('#mrPanel').getBoundingClientRect(), r = tog.getBoundingClientRect(); return p.right - r.right <= 16 && r.right <= p.right + 1 && r.top - p.top <= 16; })(), akaInPanel: !!document.querySelector('#mrPanel #mrAka'), panelX: Math.round(document.querySelector('#mrAka label').getBoundingClientRect().left - head.left) };
});
ok('header: just the name (lined up with the panel below); the panel button sits at the panel’s top-right (v1.40.5); also known as is in the panel', lay.togInMain && lay.togTL && lay.akaInPanel && Math.abs(lay.textX - lay.panelX) <= 2, JSON.stringify(lay));
ok('Partner Database picker just says “Choose ▾”', /^\s*Choose\s*▾\s*$/.test(await page.textContent('#mrPardatPick')));
for (const n of ['Aneka Tambang', 'PT Antam Tbk', 'Antam Indonesia', 'Aneka Tambang Persero', 'ANTM']) { await page.fill('#mrAkaInput', n); await page.keyboard.press('Enter'); await page.waitForFunction((x) => (document.querySelector('.mr-akalist')?.textContent || '').includes(x), n); }
const fade = await page.evaluate(() => { const l = document.querySelector('.mr-akalist'); const cs = getComputedStyle(l); return { one: l.scrollWidth > l.clientWidth && cs.whiteSpace === 'nowrap', mask: (cs.webkitMaskImage || cs.maskImage || '').includes('gradient') }; });
ok('…a long list of other names stays on one line and fades out at the panel’s edge', fade.one && fade.mask, JSON.stringify(fade));

/* statuses */
const opts = await page.locator('#mrStatusSel option').allTextContents();
ok('statuses: Never been approached, Approaching, No response, Rejected, Drafting contract, Partnered, Do not approach', opts.join('|') === 'Never been approached|Approaching|No response|Rejected|Drafting contract|Partnered|Do not approach', opts.join('|'));
ok('no “Status” label on the card', !/^\s*Status/.test(await page.textContent('#mrStatusCard')));
await page.selectOption('#mrStatusSel', 'securing'); await page.waitForFunction(() => /Drafting contract/.test(document.querySelector('#mrTimeline')?.textContent || ''));
ok('picking a status saves it straight away', /Drafting contract/.test(await page.textContent('#mrStatusPill')));
await page.selectOption('#mrStatusSel', 'rejected'); await page.waitForSelector('#mrReasonNote');
await page.fill('#mrReasonNote', 'x'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
ok('Rejected: the why is required (a note with examples, not a list)', /why they rejected/i.test(await page.textContent('#mrNote')) && /timeline clash/.test(await page.getAttribute('#mrReasonNote', 'placeholder')));
await page.fill('#mrReasonNote', 'Timeline clash with their year-end audit'); await page.keyboard.press('Enter'); await page.waitForSelector('#mrReason');
ok('…saved with the note', /Timeline clash/.test(await page.textContent('#mrReason')) && /Rejected/.test(await page.textContent('#mrStatusPill')));
await page.selectOption('#mrStatusSel', 'dna'); await page.waitForSelector('#mrReasonNote');
await page.fill('#mrReasonNote', 'Cancelled our event two days before, no notice'); await page.keyboard.press('Enter'); await page.waitForSelector('#mrStatusCard.dna');
const dna = await page.evaluate(() => { const c = document.querySelector('#mrStatusCard'); return { bg: getComputedStyle(c).backgroundImage, warn: !!c.querySelector('.mr-status-warn') }; });
ok('Do not approach: a black card with a warning sign and the note', dna.warn && /rgb\(4\d|rgb\(3\d|rgb\(2\d|rgb\(1\d/.test(dna.bg) && /two days before/.test(await page.textContent('#mrReason')), JSON.stringify(dna));
await page.locator('#mrStatusCard').screenshot({ path: `${OUT}/v1404_dna.png` });
await page.selectOption('#mrStatusSel', 'partnered'); await page.waitForSelector('#mrExp');
await page.fill('#mrExpNote', 'Paid on time, great PIC'); await page.locator('#mrExpNote').press('Tab'); await page.waitForTimeout(400);
ok('Partnered: how was the experience? a note (no + / − since v1.48)', await page.locator('#mrExp [data-exp]').count() === 0 && /Paid on time/.test(await page.textContent('#mrTimeline')));

/* heads-up */
await page.click('#mrWarnAdd'); await page.fill('#mrWarnInput', 'Their PR team changes every 3 months: confirm the PIC before every event'); await page.keyboard.press('Enter'); await page.waitForSelector('#mrWarn p');
ok('heads-up: a note about problems we had, shown to everyone at the top of the panel', /confirm the PIC/.test(await page.textContent('#mrWarn')));
await page.locator('#mrPanel').screenshot({ path: `${OUT}/v1404_panel.png` });

/* program card */
await page.click('#mrEdit'); await page.waitForSelector('#mrTools'); await page.click('#mrFit'); await page.waitForTimeout(200);
const prog = page.locator('.mrc-el.t-program').first();
ok('program card: description and date only (no agenda or possible alignment)', (await prog.locator('.prog-line').count()) === 2 && !/agenda|possible alignment/i.test(await prog.textContent()));
await prog.dblclick({ position: { x: 60, y: 200 } }); await page.waitForSelector('.mrc-el.t-program.editing');
await page.locator('.mrc-el.t-program.editing textarea').nth(1).fill('12 Sept 2026'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
ok('…the date is in italics', await prog.locator('.prog-line.f-date').evaluate((e) => getComputedStyle(e).fontStyle) === 'italic');
// a picture
const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), prog.locator('.prog-img').dblclick()]); await fc.setFiles(`${OUT}/wide.png`);
await page.waitForSelector('.mrc-el.t-program .prog-img img', { timeout: 15000 });
await prog.locator('.prog-img').dblclick(); await page.waitForSelector('.prog-adjust');
ok('double-click the picture: zoom, drag it into place, or choose another', await page.locator('.prog-adjust input[type=range]').count() === 1 && /Choose another picture/.test(await page.textContent('.prog-adjust')));
await page.locator('.prog-adjust input[type=range]').fill('2');
const ib = await prog.locator('.prog-img').boundingBox();
await page.mouse.move(ib.x + ib.width / 2, ib.y + 20); await page.mouse.down(); await page.mouse.move(ib.x + ib.width / 2 - 60, ib.y + 20, { steps: 5 }); await page.mouse.up();
const st = await prog.locator('.prog-img img').evaluate((i) => ({ t: i.style.transform, p: i.style.objectPosition }));
ok('…zoom and position change the picture', /scale\(2\)/.test(st.t) && !/^50% 50%$/.test(st.p), JSON.stringify(st));
await page.locator('.prog-adjust .btn:has-text("Done")').click();

/* select all + move: bent lines go along */
await page.mouse.move(10, 10);
const pb = await prog.boundingBox();
await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.waitForTimeout(200);
const plus = await page.locator('.mrc-offer.o-b').boundingBox();
await page.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2); await page.mouse.move(plus.x - 160, plus.y + 160, { steps: 5 }); await page.mouse.click(plus.x - 160, plus.y + 160);
await page.waitForSelector('#mrEndIdea'); await page.click('#mrEndIdea'); await page.waitForSelector('.mrc-el.editing textarea:focus'); await page.keyboard.type('idea'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
const aid = await page.evaluate(() => [...document.querySelectorAll('.mrc-arrow')].pop().dataset.id);
// bend it: select the line and drag a part
const pt = await page.evaluate((i) => { const p = document.querySelector(`.mrc-arrow[data-id="${i}"] .hit`); const q = p.getPointAtLength(p.getTotalLength() * 0.5); const m = p.getScreenCTM(); return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f }; }, aid);
await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(120);
const sg = await page.locator(`.arrow-seg[data-arrow="${aid}"]`).first().boundingBox(); const v = await page.locator(`.arrow-seg[data-arrow="${aid}"]`).first().evaluate((e) => e.classList.contains('v'));
await page.mouse.move(sg.x + sg.width / 2, sg.y + sg.height / 2); await page.mouse.down(); await page.mouse.move(sg.x + sg.width / 2 + (v ? 40 : 0), sg.y + sg.height / 2 + (v ? 0 : 40), { steps: 4 }); await page.mouse.up();
const before = await page.locator(`.mrc-arrow[data-id="${aid}"] .hit`).getAttribute('d');
await page.locator('#mrViewport').focus(); await page.keyboard.press('Control+a'); await page.waitForTimeout(100);
const pb2 = await prog.boundingBox();
await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height * 0.8); await page.mouse.down(); await page.mouse.move(pb2.x + pb2.width / 2 + 120, pb2.y + pb2.height * 0.8 + 90, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
const after = await page.locator(`.mrc-arrow[data-id="${aid}"] .hit`).getAttribute('d');
const nums = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
const a0 = nums(before), a1 = nums(after); const dxs = a0.map((n, i) => a1[i] - n);
const evenly = a0.length === a1.length && dxs.length > 4 && dxs.every((d, i) => Math.abs(d - dxs[i % 2]) < 1.5) && Math.abs(dxs[0]) > 20;
ok('select all and drag: a line with hand-made bends moves with everything (none left behind)', evenly, `${before} → ${after}`);

await page.click('#mrPanelToggle'); await page.waitForTimeout(200); await page.locator('#mrCard').screenshot({ path: `${OUT}/v1404_folded.png` });
ok('the panel button folds the panel and stays at the board’s top-left', await page.locator('#mrPanel').count() === 0 && await page.evaluate(() => { const m = document.querySelector('.mr-main').getBoundingClientRect(), r = document.querySelector('#mrPanelToggle').getBoundingClientRect(); return r.left - m.left <= 16 && r.top - m.top <= 16; }));
await page.click('#mrPanelToggle');
await page.click('#mrDone'); await page.waitForSelector('#mrEdit');
await page.locator('#mrCard').screenshot({ path: `${OUT}/v1404_board.png` });
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n== e2e-v1404: ${fails ? 'FAILURES' : 'all passed'}`);
process.exit(fails ? 1 : 0);

// v1.41.1 checks: popups stop the page behind from scrolling, the physmar form fits below the top bar with room under its buttons, and a program picture can be made taller or shorter.
// node tools/e2e-v1411.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

/* the portfolio (no browser needed) */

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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 820 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('.overlay button[type=submit]'); await page.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await page.locator('#termsDialog').count()) { if (await page.locator('#termsName').count()) await page.fill('#termsName', 'Ben'); await page.check('#termsStatement'); await page.click('#termsAccept'); }
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');
await page.waitForSelector('nav');

/* support popup: the page behind stays put */
await page.click('nav button[title="Product Support"]'); await page.click('#supNew'); await page.waitForSelector('#supportOverlay');
const before = await page.evaluate(() => window.scrollY);
await page.mouse.move(1300, 700); await page.mouse.wheel(0, 900); await page.waitForTimeout(300);
ok('support popup: scrolling doesn’t move the page behind it', await page.evaluate(() => getComputedStyle(document.documentElement).overflow) === 'hidden' && await page.evaluate(() => window.scrollY) === before);
await page.click('#supClose'); await page.waitForTimeout(200);
ok('…and the page scrolls again once it’s closed', await page.evaluate(() => getComputedStyle(document.documentElement).overflow) !== 'hidden');

/* physmar new opportunity */
await page.click('#pmAdd'); await page.waitForSelector('#pmAddForm');
const pm = await page.evaluate(() => { const f = document.querySelector('#pmAddForm').getBoundingClientRect(), h = document.querySelector('#app > header').getBoundingClientRect(), b = document.querySelector('#pmSave').getBoundingClientRect(); return { formTop: Math.round(f.top), headBottom: Math.round(h.bottom), formBottom: Math.round(f.bottom), vh: innerHeight, btnGap: Math.round(f.bottom - b.bottom) }; });
ok('new physmar opportunity: the form starts below the top bar', pm.formTop >= pm.headBottom + 8, JSON.stringify(pm));
ok('…ends above the bottom of the screen, with room under “Add the opportunity”', pm.formBottom <= pm.vh - 16 && pm.btnGap >= 20, JSON.stringify(pm));
await page.screenshot({ path: `${OUT}/v1411_physmar.png` });
await page.keyboard.press('Escape'); await page.locator('#pmAddForm .sd-close').click().catch(() => {});

/* program picture height */
await page.click('nav button[title="Market Research"]'); await page.click('#mrNew'); await page.waitForSelector('#mrNewOverlay .mrc-el');
await page.keyboard.type('Antam'); await page.click('#mrNewSave'); await page.waitForSelector('#mrEdit');
await page.click('#mrEdit'); await page.waitForSelector('#mrTools'); await page.click('#mrFit'); await page.waitForTimeout(200);
const prog = page.locator('.mrc-el.t-program').first();
const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), prog.locator('.prog-img').dblclick()]); await fc.setFiles(`${OUT}/tall.png`);
await page.waitForSelector('.mrc-el.t-program .prog-img img', { timeout: 15000 }); await page.waitForTimeout(300);
await prog.locator('.prog-img').dblclick(); await page.waitForSelector('.prog-imgsize');
const h0 = (await prog.locator('.prog-img').boundingBox()).height; const c0 = (await prog.boundingBox()).height;
const g = await page.locator('.prog-imgsize').boundingBox();
await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + g.width / 2, g.y + 60, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
const h1 = (await prog.locator('.prog-img').boundingBox()).height; const c1 = (await prog.boundingBox()).height;
ok('program picture: dragging the bar under it makes it taller, and the card grows with it', h1 > h0 + 30 && c1 > c0 + 30, `${h0}→${h1}, card ${c0}→${c1}`);
await prog.screenshot({ path: `${OUT}/v1411_picture.png` });
await page.click(`[id^="progAdjDone_"]`); await page.click('#mrDone'); await page.waitForTimeout(800);
await page.click('#mrRefresh').catch(() => {}); await page.waitForTimeout(800);
const h2 = (await page.locator('.mrc-el.t-program .prog-img').first().boundingBox()).height;
ok('…and it stays that size after saving', Math.abs(h2 - h1) < 3, `${h1} vs ${h2}`);

ok('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

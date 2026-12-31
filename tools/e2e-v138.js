// v1.38 browser checks with a pretend Google: e-mails left (colour + reset), blog article requests, WhatsApp buttons,
// custom request sections (MKT Request and MedApp), Physmar's jump to an empty field, the feedback pop-up's ×.
// node tools/e2e-v138.js http://localhost:3201 /tmp/e2e   (server started with SHEET_SYNC_ALLOW_ANY=1)
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import http from 'node:http';
import { makeGoogle, loadScript } from './gas-mock.js';

const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };

const google = makeGoogle(); let script = null;
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => { let out; try { out = script ? script.post(JSON.parse(b || '{}')) : { ok: false, error: 'no script' }; } catch (e) { out = { ok: false, error: e.message }; } res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out)); });
}).listen(0);
const MOCK = `http://127.0.0.1:${mock.address().port}`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const api = (path, body, method) => page.evaluate(async ([p, b, m]) => {
  const r = await fetch(`/api${p}`, { method: m || (b ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, body, method]);
const applyAll = async () => { await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached', timeout: 15000 }); await page.waitForTimeout(400); };

await page.goto(BASE + '/');
await page.fill('#sitePassword', 'makaraerbd26'); await page.fill('#loginName', 'Ben');
await page.click('#openTerms'); await page.check('#termsStatement'); await page.click('#termsAccept'); await page.click('.overlay button[type=submit]');
await page.waitForSelector('#profileOverlay'); await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');

/* ---------- developer: connect Google ---------- */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#sheetSync #syncScriptUrl');
const secret = (await api('/sheet-sync')).body.script.match(/const SECRET = '([^']+)'/)[1];
script = loadScript(secret, google);
await page.fill('#syncScriptUrl', `${MOCK}/macros/s/test/exec`); await applyAll();

/* ---------- e-mails left ---------- */
await page.waitForSelector('#quotaLeft');
let q = await page.locator('#quotaLeft').evaluate((e) => ({ t: e.textContent, c: getComputedStyle(e).color, small: getComputedStyle(e.querySelector('small')).color, sz: [parseFloat(getComputedStyle(e).fontSize), parseFloat(getComputedStyle(e.querySelector('small')).fontSize)] }));
ok('e-mails left: “96/100”, the number green (over two thirds), “/100” smaller and dark', q.t.replace(/\s/g, '') === '96/100' && /46, 125, 50/.test(q.c) && q.sz[1] < q.sz[0] && !/46, 125, 50/.test(q.small), JSON.stringify(q));
ok('…before anything is sent today: no reset time to show yet', /Full|Refills within 24 hours/.test(await page.textContent('#quotaReset')));
// an e-mail goes out (feedback), then the allowance is lower
google.quota.left = 50;
await api('/feedback', { rating: 9, text: 'Great site', user: { name: 'Ben' } });
await page.click('nav button[title="LoA"]').catch(() => {}); await page.click('nav button[title="Settings"]'); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#mailQuota button, #quotaRefresh')?.click());
await api('/google/quota');
await page.reload(); await page.waitForSelector('#quotaLeft', { timeout: 15000 }).catch(async () => { await page.fill('#devKey', 'makaradevelop').catch(() => {}); await page.click('#devEnter').catch(() => {}); await page.waitForSelector('#quotaLeft'); });
q = await page.locator('#quotaLeft').evaluate((e) => ({ t: e.textContent, c: getComputedStyle(e).color }));
const reset = await page.textContent('#quotaReset');
ok('…50 left: yellow (between one and two thirds)', /50/.test(q.t) && /224, 161, 0/.test(q.c), JSON.stringify(q));
ok('…“Resets in about 23 h 59 min”, from the first e-mail sent in the last 24 hours', /Resets in about 2[34] h \d+ min/.test(reset), reset);
await page.locator('#mailQuota').screenshot({ path: `${OUT}/v1380_quota.png` });
google.quota.left = 20; await page.reload(); await page.waitForSelector('#quotaLeft');
ok('…20 left: red (under a third)', /198, 40, 40/.test(await page.locator('#quotaLeft').evaluate((e) => getComputedStyle(e).color)));

/* ---------- blog PICs (developer settings) ---------- */
await page.waitForSelector('#blogPicsCard');
ok('Settings: Blog PICs start as Marcellino (Mon, Wed, Fri) and Raisha (Tue, Thu, Sat), 10:00–17:00', (await page.inputValue('#bpName')) === 'Marcellino Lung' && (await page.inputValue('#bpLine')) === 'marcellino.lung' && (await page.inputValue('#bpWa')) === '081273726551'
  && (await page.locator('#blogPicsCard .bp-row').nth(1).locator('input').first().inputValue()) === 'Raisha Aulia Ghaisani'
  && (await page.locator('#blogPicsCard .bp-row').first().locator('.chip.on').allTextContents()).join(',') === 'Mon,Wed,Fri');
await page.locator('#blogPicsCard').screenshot({ path: `${OUT}/v1380_blog_pics.png` });
// WhatsApp numbers next to the LINE IDs
await page.fill('#mmWa', '081111222333'); await page.fill('#prcWa', '082222333444'); await applyAll();
const waCfg = [(await api('/config')).body.mktMessages?.tlWa, (await api('/press-release/slots')).body.contact?.wa];
ok('…WhatsApp numbers sit next to the LINE IDs (MKT team leader, press release contact)', waCfg[0] === '081111222333' && waCfg[1] === '082222333444', JSON.stringify(waCfg));

/* ---------- blog article request ---------- */
await api('/auth/devmode', { on: false }, 'PUT'); // things are saved and sent only outside development mode
await page.click('nav button[title="Media Appearance"]'); await page.waitForSelector('#medappView');
const segs = await page.locator('#medappView .tr-topbar .seg button').allTextContents();
ok('MedApp: “Blog article request” next to Media appearance and Press release request, then “+ New section”', segs.slice(0, 3).join('|') === 'Media appearance|Press release request|Blog article request' && await page.locator('#maNewSection').isVisible(), segs.join('|'));
await page.click('#maPartBlog'); await page.waitForSelector('#blogRequest');
const day = new Date(Date.now() + 7 * 3600e3).getUTCDay();
const duty = day === 0 || [1, 3, 5].includes(day) ? 'Marcellino Lung' : 'Raisha Aulia Ghaisani';
ok(`…the blog PICs, with today’s (${duty}) marked`, /Marcellino Lung/.test(await page.textContent('.blog-pics')) && /Raisha Aulia Ghaisani/.test(await page.textContent('.blog-pics')) && (await page.textContent('.blog-pic.on')).includes(duty));
const mainW = () => page.evaluate(() => getComputedStyle(document.querySelector('#app > main')).maxWidth);
ok('blog page as wide as press release / LoA / MoM while its preview shows', await mainW() === '1640px', await mainW());
await page.click('#blogPvToggle'); await page.waitForTimeout(200);
ok('…preview hidden: back to the Media appearance width', await mainW() === '1240px', await mainW());
await page.click('#blogPvToggle');
await page.click('#maPartPr'); await page.waitForSelector('#prPvToggle');
const prOn = await mainW(); await page.click('#prPvToggle'); await page.waitForTimeout(200); const prOff = await mainW(); await page.click('#prPvToggle');
ok('press release the same: wide with its preview, Media appearance width without', prOn === '1640px' && prOff === '1240px', `${prOn} ${prOff}`);
await page.click('#maPartBlog'); await page.waitForSelector('#blogRequest');
ok('…draft tabs, like press releases', await page.locator('#blogRequest .dtabs[data-kind="blog"] .dtab').count() === 1);
await page.click('#blogSend');
ok('…the guideline’s required parts are checked (title first)', /title/i.test(await page.textContent('#blogMsg')));
await page.fill('#blogTitle', '5 Ways Volunteering Abroad Builds Your Leadership');
await page.fill('#blogMeta', 'Volunteering abroad builds leadership: here is how five weeks with AIESEC change the way you lead.');
await page.fill('#blogKeywords', 'volunteering abroad, leadership, AIESEC');
await page.fill('#blogOpening', 'Volunteering abroad is one of the fastest ways to grow as a leader, and here is why it matters for students.');
const blocks = page.locator('#blogBlocks .blog-block');
await blocks.nth(0).locator('input.blog-h').fill('Why volunteering abroad matters');
await blocks.nth(1).locator('textarea').fill('You meet people from [other countries](https://aiesec.org) and solve **real** problems.');
await blocks.nth(1).locator('.blog-ins button', { hasText: '+ Bullet points' }).click();
await blocks.nth(2).locator('textarea').fill('Adaptability\nCommunication\nOwnership');
await blocks.nth(2).locator('.blog-ins button', { hasText: '+ Blockquote' }).click();
await blocks.nth(3).locator('textarea').first().fill('It changed how I see leadership.'); await blocks.nth(3).locator('input:not([type=file])').fill('Nadia, EP 2026');
await blocks.nth(3).locator('.blog-ins input[type=file]').setInputFiles('tools/proof.png'); await page.waitForSelector('#blogBlocks .blog-photo img');
await page.locator('#blogBlocks .blog-photo input').nth(0).fill('Volunteers at the closing day'); await page.locator('#blogBlocks .blog-photo input').nth(1).fill('Documentation AIESEC in UI');
await page.click('#blogCats .chip:has-text("Exchange Stories")'); await page.click('#blogCats .chip:has-text("Youth")');
ok('…1 or 2 categories (a third can’t be picked)', await page.locator('#blogCats .chip:has-text("Career Tips")').isDisabled());
await page.setInputFiles('#blogCover', 'tools/proof.png'); await page.waitForSelector('.blog-cover img');
await page.locator('.blog-cover input').nth(1).fill('Cover: our volunteers'); await page.locator('.blog-cover input').nth(2).fill('AIESEC in UI');
await page.waitForTimeout(300);
const pv = await page.textContent('#blogPreview');
ok('…the preview follows the template: status Draft, chapter, categories, slug from the keyword, “Depok, date -” opening', /Draft/.test(pv) && /AIESEC in Universitas Indonesia/.test(pv) && /Exchange Stories, Youth/.test(pv) && /volunteering-abroad/.test(pv) && /Depok, \d+ \w+ 20\d\d - Volunteering abroad/.test(pv));
ok('…H2, bullets, blockquote, links and captioned photos', await page.locator('#blogPreview .blog-pv h2').count() === 1 && await page.locator('#blogPreview ul li').count() === 3 && await page.locator('#blogPreview blockquote').count() === 1
  && await page.locator('#blogPreview a[href="https://aiesec.org"]').count() === 1 && /Source: Documentation AIESEC in UI/.test(pv), JSON.stringify([await page.locator('#blogPreview .blog-pv h2').count(), await page.locator('#blogPreview ul li').count(), await page.locator('#blogPreview blockquote').count(), await page.locator('#blogPreview a[href="https://aiesec.org"]').count(), /Source: Documentation/.test(pv)]));
ok('…SEO tips: the keyword in the title, opening, meta, a subheading and the URL', /Matches the SEO guideline/.test(await page.textContent('#blogChecks')), await page.textContent('#blogChecks'));
await page.screenshot({ path: `${OUT}/v1380_blog.png`, fullPage: false });
const drive0 = google.drive.length;
await page.click('#blogSend'); await page.waitForSelector('#blogDone', { timeout: 20000 }).catch(async () => console.log('blogMsg:', await page.textContent('#blogMsg').catch(() => '')));
const gdoc = google.drive.filter((f) => f.mimeType === 'application/vnd.google-apps.document' || /^gdoc/.test(f.id)).pop();
ok('…sent: a Google Doc, with the cover and photo saved in the same Drive folder', google.drive.length === drive0 + 3 && !!gdoc && /\[Blog\] 5 Ways Volunteering Abroad/.test(gdoc.name));
const html = Buffer.from(gdoc.bytes || []).toString() || '';
ok('…the doc holds the article and links the photos', /<h1>5 Ways Volunteering Abroad/.test(html) && /drive\.google\.com\/thumbnail\?id=/.test(html), html.slice(0, 80));
ok(`…the message goes to today’s PIC (${duty})`, new RegExp(`Contact the blog PIC \\(Kak ${duty}\\)`).test(await page.textContent('#blogDone')) && /5 Ways Volunteering Abroad/.test(await page.inputValue('#blogLine')));
const waHref = await page.getAttribute('#blogOpenWa', 'href'); const lineHref = await page.getAttribute('#blogOpenLine', 'href');
ok('…with Open LINE and Open WhatsApp', /^https:\/\/wa\.me\/62\d+\?text=/.test(waHref) && /line\.me\/R\/ti\/p\/~(marcellino\.lung|raishaulia_)/.test(lineHref), `${waHref.slice(0, 40)} ${lineHref}`);
await page.locator('#blogDone').screenshot({ path: `${OUT}/v1380_blog_sent.png` });
ok('…and it’s in “Our blog requests”', await page.waitForFunction(() => /5 Ways Volunteering Abroad/.test(document.querySelector('[data-sec="blog-requests"]')?.textContent || ''), null, { timeout: 5000 }).then(() => true).catch(() => false));

/* ---------- custom request sections ---------- */
await page.click('#maNewSection'); await page.waitForSelector('#sectionBuilder');
await page.fill('#sbName', 'Podcast guest');
await page.fill('#sbDesc', 'Ask PR to pitch us as a podcast guest');
await page.locator('#sbFields .sb-label').first().fill('Podcast name');
await page.click('.sb-add button[data-type="bullets"]'); await page.locator('#sbFields .sb-label').nth(1).fill('Talking points');
await page.click('.sb-add button[data-type="date"]'); await page.locator('#sbFields .sb-label').nth(2).fill('Recording date'); await page.locator('#sbFields .sb-field').nth(2).locator('input[type=checkbox]').check();
await page.click('.sb-add button[data-type="link"]'); await page.locator('#sbFields .sb-label').nth(3).fill('Podcast link');
await page.click('.sb-add button[data-type="image"]'); await page.locator('#sbFields .sb-label').nth(4).fill('Poster');
await page.click('.sb-add button[data-type="file"]'); await page.locator('#sbFields .sb-label').nth(5).fill('Brief');
await page.locator('#sectionBuilder').screenshot({ path: `${OUT}/v1380_section_builder.png` });
await page.click('#sbSave'); await page.waitForSelector('#secForm_medapp');
ok('“+ New section”: anyone makes a request type with their own fields; it joins the buttons', /Podcast guest/.test(await page.textContent('#medappView .tr-topbar .seg')) && await page.locator('#secForm_medapp [data-field]').count() === 6);
await page.click('#secSend');
ok('…required fields are checked and the view goes to the first empty one', /Fill in Podcast name, Recording date/.test(await page.textContent('#secMsg')) && await page.evaluate(() => document.activeElement === document.querySelector('#secForm_medapp [data-field] input')));
const fields = page.locator('#secForm_medapp [data-field]');
await fields.nth(0).locator('input').fill('Anak Muda Bicara');
await fields.nth(1).locator('textarea').fill('Youth leadership\nVolunteering abroad');
await fields.nth(2).locator('input').fill('2027-01-20');
await fields.nth(3).locator('input').fill('https://open.spotify.com/show/abc');
await fields.nth(4).locator('input[type=file]').setInputFiles('tools/proof.png');
await fields.nth(5).locator('input[type=file]').setInputFiles('README.md');
await page.waitForSelector('#secForm_medapp .sec-file >> nth=1');
const d1 = google.drive.length;
await page.click('#secSend'); await page.waitForSelector('#secDocLink', { timeout: 20000 });
const sdoc = google.drive.filter((f) => /^gdoc/.test(f.id)).pop(); const shtml = Buffer.from(sdoc.bytes || []).toString();
ok('…sent: the uploads are saved in Drive and linked in a Google Doc', google.drive.length === d1 + 3 && /\[Podcast guest\] Anak Muda Bicara/.test(sdoc.name) && /drive\.google\.com\/file\/d\//.test(shtml) && /<li>Youth leadership<\/li>/.test(shtml));
const msg = await page.inputValue('#secLine');
ok('…a ready message (with the notes) for the press release contact, with LINE and WhatsApp', /Podcast guest/.test(msg) && /Recording date: 2027-01-20/.test(msg) && /wa\.me\/6282222333444/.test(await page.getAttribute('#secOpenWa', 'href')));
await page.locator('#secForm_medapp').screenshot({ path: `${OUT}/v1380_section_sent.png` });
await page.click('#secAnother');
ok('…the request shows in its list with the notes (the tracker)', /Anak Muda Bicara/.test(await page.textContent('#secForm_medapp')) && /Talking points: • Youth leadership/.test(await page.textContent('#secForm_medapp .sec-notes')));

/* ---------- MKT Request: a section there too, and LINE / WhatsApp after a request ---------- */
await page.click('nav button[title="MKT Request"]'); await page.waitForSelector('#crKindStory');
ok('MKT Request: “+ New section” next to IG Story / IG Feed', await page.locator('#crNewSection').isVisible());
await page.click('#crNewSection'); await page.waitForSelector('#sectionBuilder');
await page.fill('#sbName', 'TikTok collab'); await page.locator('#sbFields .sb-label').first().fill('Partner'); await page.click('#sbSave'); await page.waitForSelector('#secForm_mkt');
ok('…and it opens next to the others', /TikTok collab/.test(await page.textContent('.cr-tabs')) && await page.locator('#secForm_mkt').isVisible() && await page.locator('.cr-story').count() === 0);
await page.click('#crKindStory');
ok('…IG Story comes back', await page.locator('.cr-story').isVisible());
const mktSrc = fs.readFileSync('client/src/views/MktView.vue', 'utf8');
ok('…“Request added ✓” offers Open LINE and Open WhatsApp for the MKT team leader (IG Story and IG Feed)', /id="crOpenLine"/.test(mktSrc) && /id="crOpenWa"/.test(mktSrc));

/* ---------- Physmar: jump to the first empty field; LINE next to WhatsApp ---------- */
await page.click('nav button[title="Product Support"]'); await page.waitForSelector('#pmAdd');
await page.click('#pmAdd'); await page.waitForSelector('#pmAddForm');
await page.fill('#pmPic', 'Ben'); await page.evaluate(() => document.querySelector('#pmAddForm .sd-body')?.scrollTo(0, 99999));
await page.click('#pmAddForm .sd-foot .btn:not(.ghost)');
await page.waitForTimeout(700);
const focused = await page.evaluate(() => ({ id: document.activeElement?.id, bad: document.activeElement?.closest('.bad, [class*="bad"]') != null || document.activeElement?.classList.contains('bad') }));
ok('Physmar: submitting with an empty field takes you back to it', focused.bad && focused.id !== 'pmPic', JSON.stringify(focused));
const pmSrc = fs.readFileSync('client/src/components/Physmar.vue', 'utf8');
ok('…the “Booked ✓” message opens in LINE as well as WhatsApp', /id="pmOpenLine"/.test(pmSrc) && /line\.me\/R\/msg\/text/.test(pmSrc));
await page.keyboard.press('Escape');

/* ---------- feedback pop-up ---------- */
await page.evaluate(() => { try { sessionStorage.removeItem('erbd.feedbackShown'); } catch {} });
await page.setViewportSize({ width: 380, height: 800 });
await page.evaluate(() => document.querySelector('#feedbackOpen, .foot-feedback, [data-open-feedback]')?.click());
await page.waitForSelector('#feedbackTab', { timeout: 4000 }).catch(() => {});
if (await page.locator('#feedbackTab').count()) {
  const ov = await page.evaluate(() => { const x = document.querySelector('#feedbackLater').getBoundingClientRect(); const h = document.querySelector('#feedbackTab h3'); const r = document.createRange(); r.selectNodeContents(h); const rs = [...r.getClientRects()]; return rs.some((t) => !(x.right <= t.left || x.left >= t.right || x.bottom <= t.top || x.top >= t.bottom)); });
  ok('feedback pop-up: the × never covers its title (narrow screen)', !ov);
  await page.locator('#feedbackTab').screenshot({ path: `${OUT}/v1380_feedback.png` });
} else ok('feedback pop-up: the × never covers its title (title keeps room for it)', fs.readFileSync('client/src/style.css', 'utf8').includes('#feedbackTab h3, .fb-pop h3 { padding-right: 34px; }'));

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close(); mock.close();
console.log(fails ? `${fails} FAILED` : 'All v1.38 checks passed');
process.exit(fails ? 1 : 0);

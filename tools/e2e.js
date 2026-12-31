// End-to-end browser test against a running server: node tools/e2e.js http://localhost:3001 <outdir>
// Needs Playwright + Chrome. Prints one line per check.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

// sign in: site password, nickname, and the Terms & Conditions (opened, statement ticked, agreed)
async function signIn(pg, name = 'Ben', password = 'makaraerbd26') {
  await pg.fill('#sitePassword', password);
  if (!(await pg.getAttribute('#loginName', 'readonly'))) await pg.fill('#loginName', name);
  await pg.click('.overlay button[type=submit]'); await pg.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await pg.locator('#termsDialog').count()) { if (await pg.locator('#termsName').count()) await pg.fill('#termsName', name); await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
}


const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
const docText = (f) => execFileSync('python3', ['-c', `import docx,sys
d=docx.Document(sys.argv[1]); out=[p.text for p in d.paragraphs]
for t in d.tables:
  for r in t.rows:
    for c in r.cells: out += [p.text for p in c.paragraphs]
print('\\n'.join(out))`, f]).toString();
const ok = (label, cond, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1180, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const card = (h) => page.locator('.card', { has: page.locator(`h2:text-is("${h}")`) });
const save = async (click, name) => { const [dl] = await Promise.all([page.waitForEvent('download'), click()]); await dl.saveAs(`${OUT}/${name}`); return dl.suggestedFilename(); };

/* ---------- site password ---------- */
await page.goto(BASE + '/');
await page.waitForSelector('#sitePassword');
ok('site password is asked first (no tabs behind it)', await page.locator('main .card').count() === 0);
await page.fill('#sitePassword', 'not-the-password'); await page.fill('#loginName', 'Ben');
ok('no T&C checkbox on the first screen: the password comes first', await page.locator('#termsAgree').count() === 0 && /Next, you’ll read and agree/.test(await page.textContent('#termsNext')));
await page.click('.overlay button[type=submit]');
await page.waitForSelector('#loginError');
ok('wrong password shows tries left (and no terms)', /4 tries left/.test(await page.textContent('#loginError')) && !(await page.locator('#termsDialog').count()), await page.textContent('#loginError'));
await page.fill('#sitePassword', 'makaraerbd26'); await page.click('.overlay button[type=submit]');
await page.waitForSelector('#termsDialog');
ok('right password: the terms open (blurred behind), signed in your name, written as your own commitments', /I, Ben, hereby agree to keep confidential/.test(await page.textContent('#termsDialog'))
  && /I will use ERBD Site only while I am a member/.test(await page.textContent('#termsDialog'))
  && /blur/.test(await page.locator('.terms-overlay').evaluate((e) => getComputedStyle(e).backdropFilter)) && await page.locator('#termsAccept').isDisabled());
await page.locator('#termsDialog').screenshot({ path: `${OUT}/v1270_terms.png` });
await page.check('#termsStatement'); await page.click('#termsAccept');

/* ---------- onboarding: the nickname comes from the sign-in ---------- */
/* ---------- details for FGL (functional, LINE, WhatsApp) ---------- */
await page.waitForSelector('#profileOverlay');
ok('first login asks for functional, LINE and WhatsApp, with the privacy note', await page.locator('#pfFunc').count() === 1
  && await page.locator('#pfLine').count() === 1 && await page.locator('#pfWa').count() === 1
  && /won’t be shared with any other party/.test(await page.textContent('#pfNote')));
const funcs = await page.locator('#pfFunc option:not([disabled])').allTextContents();
ok('functional is a dropdown with the 24 functionals', funcs.length === 24 && funcs[0] === 'EB' && funcs.at(-1) === 'External Relations & Marketing', `${funcs.length}`);
await page.click('#saveProfile');
ok('saving with blanks is refused', /Still needed: functional, LINE ID, WhatsApp number/.test(await page.textContent('#profileOverlay')));
await page.click('#profileLater');
ok('"Later" lets them look around, with a warning on the LoA', await page.locator('#profileOverlay').count() === 0 && await page.locator('#profileWarn').count() === 1);
await page.click('text=Download draft (.docx)');
await page.waitForSelector('#profileOverlay');
ok('…but making a document asks again', true);
await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '0812 3456 7890');
await page.click('#saveProfile');
ok('once filled, the warning is gone', await page.locator('#profileOverlay').count() === 0 && await page.locator('#profileWarn').count() === 0);
const reqText = await page.textContent('#fglRequest');
ok('number request shows functional and both contacts', reqText.includes('Partnership') && reqText.includes('LINE: benfarrel / WA: 0812 3456 7890'));
ok('request labels aren’t all caps', await page.locator('#fglRequest .req-k').first().evaluate((e) => getComputedStyle(e).textTransform) === 'none');
await page.fill('#reqRecipient', 'Bu Rina, PT Hand Edited');
ok('Second Party can be edited by hand', (await page.inputValue('#reqRecipient')) === 'Bu Rina, PT Hand Edited' && await page.locator('[data-req="Second Party/Recipient"] .req-reset').count() === 1);
await page.locator('[data-req="Second Party/Recipient"] .req-reset').click();
ok('…and reset to the LoA', !(await page.inputValue('#reqRecipient')).includes('Hand Edited'));
const purposeOpts = await page.locator('#reqPurpose option').allTextContents();
ok('Purpose is a dropdown', purposeOpts.includes('LoA - Sponsorship (Monetary)') && purposeOpts.includes('LoA - Speaker (Non-Monetary)'), `${purposeOpts.length}`);
await page.selectOption('#reqPurpose', 'LoA - Sponsorship (Monetary)');
ok('…and the pick sticks', (await page.inputValue('#reqPurpose')) === 'LoA - Sponsorship (Monetary)');
await page.locator('[data-req="Purpose/Type of Letter"] .req-reset').click();
ok('welcome greeting', (await page.textContent('.welcome .w-name')).trim() === 'Ben');
let sentUser = null;
page.on('request', (r) => { if (r.url().endsWith('/api/loa') && r.method() === 'POST') { try { sentUser = JSON.parse(r.postData()).user; } catch {} } });

/* ---------- LoA ---------- */
await page.selectOption('#purposeSelect', '__other'); await page.fill('#purposeOther', 'Venue Partner');
ok('purpose "Other…" feeds the number request', (await page.locator('#fglRequest').textContent()).includes('LoA - Venue Partner (Non-Monetary)'));
await page.selectOption('#purposeSelect', 'Media Partner');
ok('purpose guide moved out of the form (kept for ERBD Visit)', await page.locator('details.guide').count() === 0);
ok('address placeholder has postal code', /\d{5}$/.test(await card('Second Party').locator('input:not([type=checkbox])').nth(1).getAttribute('placeholder')));

const sp = card('Second Party').locator('input:not([type=checkbox])');
await sp.nth(0).fill('PT Uji Coba'); await sp.nth(1).fill('Jl. Uji No. 2, Jakarta 10110');
await sp.nth(2).fill('bidang media'); await sp.nth(3).fill('the media industry');
await sp.nth(4).fill('Dedi Uji'); await sp.nth(5).fill('Direktur'); await sp.nth(6).fill('Director');
const co = card('Partner coordinator (Pasal Koordinator)').locator('input:not([type=checkbox])');
await co.nth(0).fill('0811'); await co.nth(1).fill('dedi@uji.id');

const obl = page.locator('#oblFirst, #oblSecond'); // Pasal 2 and Pasal 3 are separate cards
const lists = obl.locator('.plist');
// examples are folded away until opened
ok('LoA examples are folded until clicked', await obl.locator('.examples .example').count() === 0);
await obl.locator('.examples .ex-toggle').nth(0).click(); await obl.locator('.examples .ex-toggle').nth(1).click();
// add an example card into the First Party list
await obl.locator('.examples').nth(0).locator('.ex-add').nth(4).click();
let idCells = lists.nth(0).locator('textarea.id'), enCells = lists.nth(0).locator('textarea.en');
ok('"+ Add" fills ID and EN', (await idCells.nth(0).inputValue()).startsWith('Menyertakan logo') && (await enCells.nth(0).inputValue()).startsWith("Include the SECOND"));
// Enter -> new point
await idCells.nth(0).click(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
await page.keyboard.type('Mengunggah 1 (satu) konten.');
ok('Enter creates the next numbered point', await idCells.count() === 2 && (await lists.nth(0).locator('.marker').nth(1).textContent()).trim() === '2.');
// Copy button copies text
await obl.locator('.examples').nth(0).locator('.example').nth(0).locator('button:text("Copy")').click();
const clip = await page.evaluate(() => navigator.clipboard.readText());
ok('Copy puts ID + EN on the clipboard', clip.includes('@jakpostimages') && clip.includes('# (number)'));
// second party: one example
await obl.locator('.examples').nth(1).locator('.ex-add').nth(1).click();
ok('second-party example arrives with a blank to fill', (await lists.nth(1).locator('textarea.id').first().inputValue()).includes('# (angka)'));
await lists.nth(1).locator('textarea.id').first().fill('PIHAK KEDUA mengunggah postingan Instagram Story yang mempromosikan acara PIHAK PERTAMA sebanyak 2 (dua) kali.');
await lists.nth(1).locator('textarea.en').first().fill("The SECOND PARTY posts Instagram Stories promoting the FIRST PARTY's event 2 (two) times.");
await card('Agreement period').locator('input').nth(0).fill('2026-12-01'); await card('Agreement period').locator('input').nth(1).fill('2027-01-05');
// generate with EN point 2 missing -> error names the point and highlights it
await page.click('text=Download draft (.docx)'); await page.waitForTimeout(300);
const errMsg = await page.locator('.msg.err').first().textContent();
ok('missing translation is caught', errMsg.includes('point 2') && errMsg.includes('English'), `"${errMsg}"`);
ok('…and the empty cell is highlighted', await lists.nth(0).locator('textarea.en.bad').count() === 1);
await enCells.nth(1).fill('Post 1 (one) content.');
// Backspace on an empty extra point removes it
await enCells.nth(1).click(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
ok('Enter in EN column adds a row', await enCells.count() === 3);
await page.keyboard.press('Backspace');
ok('Backspace on an empty row removes it', await enCells.count() === 2);
// paste several lines into the plans list
await page.locator('text=The schedule / activities are already agreed').click();
const plans = card('Cooperation plans (Pasal 4)').locator('.plist');
const pasteInto = (loc, text) => loc.evaluate((el, t) => {
  const dt = new DataTransfer(); dt.setData('text', t);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, text);
await pasteInto(plans.locator('textarea.id').first(), '1) Unggahan feeds Instagram pada 5 Desember 2026.\n2) Unggahan Instagram Story pada 6 Desember 2026.');
await pasteInto(plans.locator('textarea.en').first(), '- Instagram feed post on 5th December 2026.\n- Instagram Story on 6th December 2026.');
ok('pasting numbered lines makes separate clean points', await plans.locator('textarea.id').count() === 2 && (await plans.locator('textarea.id').nth(1).inputValue()).startsWith('Unggahan Instagram Story'));
const per = card('Agreement period').locator('input');
await per.nth(0).fill('2026-12-01'); await per.nth(1).fill('2027-01-05');
await page.waitForTimeout(1200);
ok('duration shown in the preview', (await page.locator('.split-preview:visible .pv-page').textContent()).includes('1 (satu) bulan 5 (lima) hari'));
let name = await save(() => page.click('text=Download draft (.docx)'), 'loa.docx');
ok('LoA file named “[LoA] AIESEC in UI x Partner”', /^\[LoA\] AIESEC in UI x .+\.docx$/.test(name), name);
ok('LINE and WhatsApp aren’t sent to the server', sentUser && sentUser.func === 'Partnership' && !('line' in sentUser) && !('whatsapp' in sentUser) && !JSON.stringify(sentUser).includes('benfarrel'), JSON.stringify(sentUser));
let txt = docText(`${OUT}/loa.docx`);
ok('LoA has example obligation in both languages', txt.includes('Menyertakan logo PIHAK KEDUA di baris pertama') && txt.includes('Include the SECOND PARTY'));
ok('LoA has typed point + pasted plans', txt.includes('Mengunggah 1 (satu) konten.') && txt.includes('Instagram Story on 6th December 2026.'));
ok('LoA duration', txt.includes('1 (satu) bulan 5 (lima) hari') && txt.includes('1 (one) month and 5 (five) days'));
ok('visitors see the red FGL buttons (live)', await page.locator('#openPrefilled:visible').count() === 1 && await page.locator('a.btn.red:visible').count() === 2);
await page.locator('#oblFirst').screenshot({ path: `${OUT}/ui_loa_obligations.png` });

/* ---------- MoM ---------- */
await page.click('nav button[title="Minutes of Meeting"]');
const mk = (k) => card('Meeting').locator(`[data-k="${k}"]`);
await mk('partner').fill('PT Uji Coba');
ok('MoM: the meeting name example follows the partner', /AIESEC in UI x PT Uji Coba Introduction Meeting/.test(await mk('meetingName').getAttribute('placeholder')));
await mk('meetingName').fill('AIESEC in UI x PT Uji Coba'); await mk('start').fill('19:00'); await mk('end').fill('20:00'); await mk('building').fill('Pusgiwa UI');
const yStart = await mk('start').boundingBox(), yEnd = await mk('end').boundingBox(), yDate = await mk('date').boundingBox();
ok('…date, start and end on one line', Math.abs(yStart.y - yEnd.y) < 2 && Math.abs(yStart.y - yDate.y) < 2);
await page.click('#addExternal');
ok('external section sits above AIESEC section', await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.att-list > *')];
  return rows.findIndex((r) => r.classList.contains('ext-row')) < rows.findIndex((r) => r.classList.contains('att-group') && !r.classList.contains('ext'));
}));
await page.locator('div.ext-row .a-name').fill('Rina Pratiwi'); await page.locator('div.ext-row .a-role').fill('Head of Partnerships of PT Uji Coba');
const aiesec = page.locator('.att-row:not(.ext-row):has(.a-chair)');
const people = [['Ana', 'Team Member of Outreach'], ['Ben', 'Local Committee Vice President of External Relations'], ['Cici', 'Team Leader of Outreach']];
for (let i = 0; i < 3; i++) { await aiesec.nth(i).locator('.a-name').fill(people[i][0]); await aiesec.nth(i).locator('.a-role').fill(people[i][1]); }
await aiesec.nth(1).locator('.a-chair').check();
ok('“Chair” is now “Presenter”', /Presenter/.test(await aiesec.nth(1).textContent()) && !/Chair/.test(await aiesec.nth(1).textContent()));
await aiesec.nth(1).locator('.a-note').check({ force: true }).catch(() => {});
ok('the presenter can’t also be the note taker', /Presenter may not have the same role of a notetaker/.test(await aiesec.nth(1).textContent()) && !(await aiesec.nth(1).locator('.a-note').isChecked()));
await aiesec.nth(2).locator('.a-note').check(); await page.locator('div.ext-row .a-rep').check();
// agenda bullets
const ag = page.locator('table.agenda tbody tr');
await ag.nth(0).locator('.blist textarea').first().click(); await page.keyboard.type('Ben: opened the meeting'); await page.keyboard.press('Enter'); await page.keyboard.type('Rina: introduced PT Uji Coba');
ok('agenda details become bullet points', await ag.nth(0).locator('.blist li').count() === 2 && (await ag.nth(0).locator('.marker').first().textContent()).trim() === '•');
await ag.nth(1).locator('.g-topic').fill('Partnership benefits');
await ag.nth(1).locator('.blist textarea').first().fill('Cici: explained the benefit packages');
// results: example + typed
const res = card('Meeting result & proof');
ok('the conclusion examples use the partner’s name', /PT Uji Coba will discuss more/.test(await res.locator('.ex-main').first().textContent()));
await res.locator('.ex-add').nth(0).click();
await res.locator('#results textarea').last().click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('LoA draft to be sent by 1st December 2026.');
ok('results are numbered', (await res.locator('#results .marker').nth(1).textContent()).trim() === '2.');
await page.setInputFiles('#proof', ['tools/proof.png']); await page.waitForTimeout(600);
name = await save(() => page.click('#momGo'), 'mom.docx');
ok('MoM file named “[MoM] AIESEC in UI x …”', /^\[MoM\] AIESEC in UI x .+\.docx$/.test(name), name);
txt = docText(`${OUT}/mom.docx`);
const att = execFileSync('python3', ['-c', 'import docx,sys; t=docx.Document(sys.argv[1]).tables[0]; print("|".join(r.cells[0].text for r in t.rows[1:]))', `${OUT}/mom.docx`]).toString().trim();
ok('attendance: external first, then by role', att === 'Rina Pratiwi|Ben|Cici|Ana', att);
ok('MoM agenda + results content', txt.includes('Rina: introduced PT Uji Coba') && txt.includes('PT Uji Coba will discuss') && txt.includes('LoA draft to be sent'));
ok('external rep prints their position', txt.includes('Head of Partnerships of PT Uji Coba'));
await page.screenshot({ path: `${OUT}/ui_mom_light.png`, fullPage: true });

/* ---------- history ---------- */
await page.click('nav button[title="History"]'); await page.waitForTimeout(400);
ok('history PIC is the nickname', (await page.locator('table.list:has(th:text-is("PIC")) tbody tr').first().locator('td').nth(4).textContent()).trim().startsWith('Ben'));

/* ---------- shared partner database: a second visitor ---------- */
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#partnerGrid');
ok('LoA download added the partner to the database', (await page.textContent('#partnerGrid')).includes('PT Uji Coba'));
ok('…with the LoA period as its contract', await page.locator('.pcard[data-name="PT Uji Coba"] .pcard-status').count() === 1);
const ctx2 = await browser.newContext({ viewport: { width: 1180, height: 950 } });
await ctx2.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const p2 = await ctx2.newPage(); p2.on('pageerror', (e) => errors.push('p2: ' + e.message));
await p2.goto(BASE + '/#partners'); await signIn(p2, 'Cici'); await p2.waitForSelector('#profileOverlay'); await p2.selectOption('#pfFunc', 'Partnership'); await p2.fill('#pfLine', 'tester'); await p2.fill('#pfWa', '081234567890'); await p2.click('#saveProfile');
await p2.waitForSelector('#partnerGrid');
ok('second visitor sees the same partners', (await p2.textContent('#partnerGrid')).includes('PT Uji Coba'));
await p2.click('#newPartner');
await p2.fill('#pName', 'CV Kopi Makara'); await p2.fill('#pPostal', '16424');
await p2.selectOption('#pGroup', 'other'); await p2.fill('#pResearch', '2026-11-30');
await p2.locator('.cName').first().fill('Sari Wulandari'); await p2.locator('.cEmail').first().fill('sari@kopimakara.id');
await p2.click('#savePartner'); await p2.waitForSelector('#partnerGrid');
ok('second visitor adds a partner', (await p2.textContent('#partnerGrid')).includes('CV Kopi Makara'));
await page.click('#refreshPartners'); await page.waitForTimeout(400);
ok('first visitor sees it after refresh, with who added it', (await page.textContent('#partnerGrid')).includes('CV Kopi Makara') && (await page.textContent('#partnerGrid')).includes('Cici'));
// both open the same partner; Cici saves first; Ben gets a clear conflict
const editOf = (pg, name) => pg.locator(`#partnerGrid .pcard[data-name="${name}"]`).click();
await editOf(page, 'CV Kopi Makara'); await editOf(p2, 'CV Kopi Makara');
await p2.fill('#pNotes', 'Prefers WhatsApp'); await p2.click('#savePartner'); await p2.waitForSelector('#partnerGrid');
await page.fill('#pNotes', 'Met at the career fair'); await page.click('#savePartner'); await page.waitForSelector('#partnerMsg');
ok('stale save shows who changed it + reload button', /Cici changed CV Kopi Makara/.test(await page.textContent('#partnerMsg')) && await page.locator('#reloadPartner').count() === 1, await page.textContent('#partnerMsg'));
await page.click('#reloadPartner'); await page.waitForSelector('#partnerMsg:has-text("Loaded the latest")');
ok('reload loads their version', (await page.inputValue('#pNotes')) === 'Prefers WhatsApp');
await page.click('text=Cancel');
await page.screenshot({ path: `${OUT}/ui_partners.png`, fullPage: true });
// LoA autofill from the database
await page.click('nav button[title="Letter of Agreement"]');
await card('Second Party').locator('input:not([type=checkbox])').nth(0).fill('CV Kopi Makara');
await page.waitForSelector('#partnerMatched');
ok('LoA fills in from the database (postal code + representative)', (await card('Second Party').locator('input:not([type=checkbox])').nth(1).inputValue()).endsWith('16424')
  && (await card('Second Party').locator('input:not([type=checkbox])').nth(4).inputValue()) === 'Sari Wulandari');
ok('visitor has no delete button and no developer settings', await page.locator('text=Remove partner').count() === 0);

/* ---------- developer key ---------- */
await page.click('nav button[title="Settings"]');
ok('visitor sees no shared settings', await page.locator('text=FGL forms & trackers').count() === 0);
await page.fill('#devKey', 'wrong-key-123'); await page.click('#devEnter'); await page.waitForSelector('#devError');
ok('wrong developer key shows tries left', /4 tries left/.test(await page.textContent('#devError')));
await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devBadge');
ok('developer badge + dev banner', await page.locator('.devbar').count() === 1);
ok('developer sees passwords, settings and activity log', await page.locator('#saveVisitorPw').count() === 1 && await page.locator('text=FGL forms & trackers').count() === 1);
await page.waitForSelector('#auditTable');
ok('activity log shows Cici’s partner edits', (await page.textContent('#auditTable')).includes('Cici') && (await page.textContent('#auditTable')).includes('Edited CV Kopi Makara'));
await page.screenshot({ path: `${OUT}/ui_settings_dev.png`, fullPage: true });
await page.click('nav button[title="Letter of Agreement"]');
ok('dev mode hides the red buttons for the developer', await page.locator('a.btn.red:visible').count() === 0);
await p2.click('nav button[title="Letter of Agreement"]');
ok('…while the other visitor still sees them', await p2.locator('a.btn.red:visible').count() === 2 && await p2.locator('.devbar').count() === 0);
await page.click('nav button[title="Settings"]'); await page.locator('label.switch:has(#devSwitch)').click(); await page.waitForTimeout(400);
await page.click('nav button[title="Letter of Agreement"]');
ok('developer can switch dev mode off for themselves', await page.locator('a.btn.red:visible').count() === 2);
await page.click('nav button[title="Settings"]'); await page.locator('label.switch:has(#devSwitch)').click(); await page.waitForTimeout(300);

// password change signs the other visitor out
await page.fill('#newVisitorPw', 'newsitepass26'); await page.fill('#newVisitorPw2', 'newsitepass26'); await page.click('#saveVisitorPw');
await page.waitForSelector('#visitorPwMsg');
ok('password change waits for Apply', /Waiting to apply/.test(await page.textContent('#visitorPwMsg')) && /1 change made/.test(await page.textContent('#devCount')));
await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached' });
ok('developer changes the site password', true);
await p2.click('nav button[data-tab="partners"]'); await p2.waitForSelector('#sitePassword', { timeout: 5000 }).catch(() => {});
ok('other visitor is sent back to the password screen', await p2.locator('#sitePassword').count() === 1);
await page.reload(); await page.waitForSelector('#devBadge');
ok('developer stays signed in after the change', await page.locator('#sitePassword').count() === 0);
await page.click('.icon-btn[aria-label]'); await page.waitForTimeout(300);
await page.click('nav button[data-tab="partners"]'); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/ui_partners_dark.png`, fullPage: true });
await page.click('nav button[title="Minutes of Meeting"]');
await page.reload(); await page.waitForTimeout(500);
ok('drafts survive reload', (await page.locator('div.ext-row .a-name').inputValue()) === 'Rina Pratiwi');
await ctx2.close();
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();

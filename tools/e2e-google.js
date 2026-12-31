// Browser checks for v1.10.0, with a pretend Google (the real Apps Script code running on fake sheets):
// partner ESSM fields + look-alike names, ESSM filling, IG content request, draft to Drive, pre-filled FGL form,
// latest Letter Tracker requests, added form fields and template upload.
// Run against a fresh server started with SHEET_SYNC_ALLOW_ANY=1: node tools/e2e-google.js http://localhost:3201 /tmp/e2e
import { execFileSync } from 'node:child_process';
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import http from 'node:http';
import PizZip from 'pizzip';
import { makeGoogle, loadScript, fillTab } from './gas-mock.js';
import { GOOGLE_DEFAULTS } from '../server/src/sheetSync.js';
import { TERMS_VERSION } from '../shared/terms.js';

// sign in: site password, nickname, and the Terms & Conditions (opened, statement ticked, agreed)
async function signIn(pg, name = 'Ben', password = 'makaraerbd26') {
  await pg.fill('#sitePassword', password);
  if (!(await pg.getAttribute('#loginName', 'readonly'))) await pg.fill('#loginName', name);
  await pg.click('.overlay button[type=submit]'); await pg.waitForFunction(() => document.querySelector('#termsDialog') || document.querySelector('#loginError') || !document.querySelector('.overlay form #termsNext'), null, { timeout: 20000 }); if (await pg.locator('#termsDialog').count()) { if (await pg.locator('#termsName').count()) await pg.fill('#termsName', name); await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
}


if (!fs.existsSync('tools/fixtures/essm.json')) { console.log('Needs tools/fixtures/essm.json and synergy.json (copies of the ESSM and synergy tabs as JSON rows; not in the repo because they hold partner data).'); process.exit(0); }
const BASE = process.argv[2] || 'http://localhost:3001';
const OUT = process.argv[3] || '/tmp/e2e';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/* ---------- pretend Google: the Apps Script (on fake sheets), FGL's form page and the Letter Tracker page ---------- */
const google = makeGoogle();
fillTab(google, GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab, JSON.parse(fs.readFileSync('tools/fixtures/essm.json')));
fillTab(google, GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmBdTab, JSON.parse(fs.readFileSync('tools/fixtures/essm_bd.json')));
const synergy = JSON.parse(fs.readFileSync('tools/fixtures/synergy.json'));
// make sure this month's section exists (the fixture runs June 26 → January 27)
const monthLabel = `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(today.slice(5, 7)) - 1]} ${today.slice(2, 4)}`;
if (!synergy.some((r) => r[1] === monthLabel)) synergy.push(['', monthLabel], ...Array.from({ length: 10 }, (_, i) => ['', String(900 + i)]));
fillTab(google, GOOGLE_DEFAULTS.synergyUrl, GOOGLE_DEFAULTS.synergyTab, synergy);
fillTab(google, GOOGLE_DEFAULTS.synergyUrl, GOOGLE_DEFAULTS.designTab, JSON.parse(fs.readFileSync('tools/fixtures/synergy_design.json')));
const INFOBLAST = 'https://docs.google.com/spreadsheets/d/infoblastTEST/edit';
fillTab(google, INFOBLAST, 'DECEMBER 26', JSON.parse(fs.readFileSync('tools/fixtures/infoblast_dec.json')));
fillTab(google, GOOGLE_DEFAULTS.exrepUrl, 'AIESEC in UI', JSON.parse(fs.readFileSync('tools/fixtures/exrep_ui.json')));
for (const [n, rows] of Object.entries(JSON.parse(fs.readFileSync('tools/fixtures/exrep_all.json')))) fillTab(google, GOOGLE_DEFAULTS.exrepUrl, n, rows);
fillTab(google, GOOGLE_DEFAULTS.medappUrl, 'AIESEC in UI', JSON.parse(fs.readFileSync('tools/fixtures/medapp_ui.json')));
fillTab(google, GOOGLE_DEFAULTS.medappUrl, 'Press Release Request', JSON.parse(fs.readFileSync('tools/fixtures/pr_request.json')));
fillTab(google, GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.collabTab, JSON.parse(fs.readFileSync('tools/fixtures/collab.json')));
google.tab(GOOGLE_DEFAULTS.exrepUrl, 'AIESEC in UI').cells.get('407,11').note = 'Nice proof, AIESEC logo clearly shown.';
// a comment on the "Not Valid" cell of row 412 (only the .xlsx export says which cell it's on)
google.comments.push({ tab: 'AIESEC in UI', row: 412, col: 11, content: 'The proof doesn’t show the AIESEC logo.', author: { displayName: 'Nadia NST' } });
let script = null; let secret = '';
const FORM = `<html><body><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify([null, ['Letter Number Request', [
  [1, 'Full Name', null, 0, [[1001, null, 1]]],
  [2, 'Contact (Line/Whatsapp)', null, 0, [[1002, null, 1]]],
  [3, 'Department', null, 2, [[1003, [['ER'], ['BD'], ['MKT']], 1]]],
  [4, 'Functional', null, 0, [[1004, null, 1]]],
  [5, 'Type of Letters', null, 2, [[1005, [['LoA/Agreement'], ['Certificate'], ['Invitation']], 1]]],
  [6, 'Second Party/Recipient', null, 0, [[1006, null, 1]]],
  [7, 'Purpose/Type of Letter', null, 0, [[1007, null, 1]]],
  [8, 'Link to the draft document', null, 0, [[1008, null, 1]]],
  [9, 'Upload signature', null, 13, [[1009, null, 0]]],
]]])};</script></body></html>`;
const TRACKER = `<table class="waffle"><tbody>
<tr><th>1</th><td></td><td>Letters of Agreement (LoA)</td></tr>
<tr><th>2</th><td></td><td>No</td><td>Timestamp</td><td>Name</td><td>Dept</td><td>Func</td><td>Purpose</td><td>Comments by FGL</td><td>Letter Number</td><td>Numbered Date</td></tr>
${Array.from({ length: 8 }, (_, i) => `<tr><th>${i + 3}</th><td></td><td>${i + 1}</td><td>12/${i + 10}/2026 10:00:00</td><td>Person ${i}</td><td>ER</td><td>Public Relations</td><td>LoA - Partner ${i}</td><td>Wave</td><td>${String(30 + i).padStart(3, '0')}/UI/ER/LOA/XII/2026</td><td>${i + 11}-Dec-2026</td></tr>`).join('\n')}
<tr><th>11</th><td></td><td>9</td><td>12/19/2026 9:00:00</td><td>Someone</td><td>BD</td><td>SBG</td><td>LoA - Pending Co</td><td></td><td></td><td></td></tr>
<tr><th>12</th><td></td><td>10</td><td>12/20/2026 9:00:00</td><td>Person 9</td><td>ER</td><td>Outreach</td><td>LoA - Double</td><td>DOUBLE SUBMITTED</td><td></td><td></td></tr>
</tbody></table>`;
const QCFORM = `<html><body><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify([null, ['MoM Submission', [
  [1, 'Full Name', null, 0, [[2001, null, 1]]],
  [2, 'Department', null, 2, [[2002, [['External Relations'], ['Business Development'], ['Marketing']], 1]]],
  [3, 'MoM Title', null, 0, [[2003, null, 1]]],
  [4, 'Meeting Date', null, 0, [[2004, null, 1]]],
  [5, 'Note Taker', null, 0, [[2005, null, 1]]],
  [6, 'Link to the MoM (Google Docs)', null, 0, [[2006, null, 1]]],
]]])};</script></body></html>`;
const MOMTRACKER = JSON.parse(fs.readFileSync('tools/fixtures/mom_tracker.json'));
const mock = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.startsWith('/qcform')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(QCFORM); }
  if (req.method === 'GET' && req.url.startsWith('/momtracker')) { const tab = new URL(req.url, 'http://x').searchParams.get('sheet'); res.writeHead(200, { 'Content-Type': 'text/csv' }); return res.end(MOMTRACKER[tab] || ''); }
  if (req.method === 'GET' && req.url.startsWith('/form')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(FORM); }
  if (req.method === 'GET' && req.url.startsWith('/tracker')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(TRACKER); }
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => {
    let out;
    try { out = script ? script.post(JSON.parse(b || '{}')) : { ok: false, error: 'no script' }; } catch (e) { out = { ok: false, error: e.message }; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
  });
}).listen(0);
const MOCK = `http://127.0.0.1:${mock.address().port}`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
{ // older suites expect every developer card on one page: open developer settings on "All"
  const seed = async (c) => { await c.addInitScript(() => { try { if (!localStorage.getItem('erbd.devTab')) localStorage.setItem('erbd.devTab', 'all'); } catch {} }); return c; };
  const nc = browser.newContext.bind(browser); browser.newContext = async (o) => seed(await nc(o));
  browser.newPage = async (o) => { const c = await browser.newContext(o); const pg = await c.newPage(); return pg; }; }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const applyAll = async () => { await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached', timeout: 15000 }); await page.waitForTimeout(400); };
const api = (path, body, method) => page.evaluate(async ([p, b, m]) => {
  const r = await fetch(`/api${p}`, { method: m || (b ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, body, method]);

await page.goto(BASE + '/');
await signIn(page, 'Ben'); await page.waitForSelector('#profileOverlay');
await page.selectOption('#pfFunc', 'Partnership'); await page.fill('#pfLine', 'benfarrel'); await page.fill('#pfWa', '081234567890'); await page.click('#saveProfile');

/* ---------- developer: connect "Google" and point the FGL links at the pretend pages ---------- */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#sheetSync #syncScriptUrl');
const scriptText = (await api('/sheet-sync')).body.script;
secret = scriptText.match(/const SECRET = '([^']+)'/)[1];
script = loadScript(secret, google);
await page.waitForTimeout(300);
await page.fill('#syncScriptUrl', `${MOCK}/macros/s/test/exec`);
await page.fill('#syncInfoblastUrl', INFOBLAST);
await page.fill('#sync_prFolder', 'https://drive.google.com/drive/folders/PRfolderTEST123');
const cfg = (await api('/config')).body;
await api('/config', { signers: cfg.signers, links: { ...cfg.links, numberForm: `${MOCK}/form/viewform`, letterTracker: `${MOCK}/tracker`, momForm: `${MOCK}/qcform/viewform`, momTracker: `${MOCK}/momtracker` } }, 'PUT');
await applyAll();
await page.click('#testGoogle'); await page.waitForSelector('#pingResult');
ok('"Test connection" reaches the script (version 13, as the ER account)', /Connected as makaraertis@gmail.com \(script version 13\)/.test(await page.textContent('#pingResult')), await page.textContent('#pingResult'));
ok('script v3 has all actions', ['saveFile', 'readTab', 'writeRows', 'feedback', 'backup'].every((a) => scriptText.includes(`case '${a}'`)));
// a tracker that isn't open to "anyone with the link": read through the Google web app instead
const PRIVATE_TRACKER = 'https://docs.google.com/spreadsheets/d/privateTracker123/edit';
const pt = google.tab(PRIVATE_TRACKER, 'LoA').cells;
[['', 'No', 'Timestamp', 'Name', 'Dept', 'Func', 'Purpose', 'Comments by FGL', 'Letter Number', 'Numbered Date'], ['', '1', '#REF!'],
  ['', '2', '12/22/2026 10:00:00', 'Ana', 'ER', 'PR', 'LoA - Private Co', 'Wave', '120/UI/ER/LOA/XII/2026', '23-Dec-2026']].forEach((row, r) => row.forEach((v, c) => pt.set(`${r + 3},${c + 1}`, { v })));
const cfgNow = (await api('/config')).body;
const putCfg = await api('/config', { signers: cfgNow.signers, links: { ...cfgNow.links, letterTracker: PRIVATE_TRACKER } }, 'PUT');
const viaScript = (await api('/letter-tracker/recent?dept=ER&tab=LoA')).body;
ok('Letter Tracker not shared publicly: read through the Google web app (skips #REF! rows)', viaScript.via === 'script' && viaScript.items.length === 1 && viaScript.items[0].number === '120/UI/ER/LOA/XII/2026', JSON.stringify([putCfg.status, putCfg.body?.links?.letterTracker, cfgNow.links]).slice(0, 400));
await api('/config', { signers: cfgNow.signers, links: cfgNow.links }, 'PUT');

/* ---------- partner ESSM fields + look-alike warning ---------- */
const mk = (p) => api('/partners', { partner: { stakeholderGroup: 'ngo', marketResearchDate: '2026-02-01', outreach: 'active', picAiesec: 'Ben', contacts: [{ role: 'representative', name: 'Rina', phone: '0812', email: '' }], ...p } });
await mk({ name: 'PT Pertamina Hall Prime', contractStart: '2026-02-10', contractEnd: '2026-08-10', projectSupport: ['oGV', 'LC Initiatives'], mrValues: 4, mrVision: 5, mrFocus: 3, mrProgram: 4, igAccount: 'pertamina.hp', proposalLink: 'https://drive.google.com/proposal' });
await mk({ name: 'IAF Indonesia', contractStart: '2026-02-12', contractEnd: '2026-08-10' });
await mk({ name: 'Girl Up Universitas Indonesia', contractStart: '2026-02-14', contractEnd: '2026-08-10' });
await mk({ name: 'Old Term Co', contractStart: '2025-05-01', contractEnd: '2025-08-10' });
const badLink = await mk({ name: 'Bad Link Co', proposalLink: 'drive/abc' });
ok('links in ESSM details must be real links', badLink.status === 400 && /https/.test(badLink.body.error));
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#partnerGrid .pcard[data-name="PT Pertamina Hall Prime"]');
await page.click('#partnerGrid .pcard[data-name="PT Pertamina Hall Prime"]'); await page.waitForSelector('#essmCard');
ok('partner editor shows the ESSM details (no Instagram there)', (await page.inputValue('#pPic')) === 'Ben' && await page.locator('#pIg').count() === 0
  && await page.locator('#pSupport .chip-pick.on').count() === 2 && (await page.textContent('#pMrTotal')) === '16');
await page.click('[data-score="mrFocus5"]');
ok('MR total updates', (await page.textContent('#pMrTotal')) === '18');
await page.screenshot({ path: `${OUT}/v1100_essm_fields.png`, clip: await page.locator('#essmCard').boundingBox() });
await page.click('text=Cancel').catch(() => {}); await page.waitForTimeout(200);
await page.click('#newPartner');
await page.waitForSelector('#pName'); await page.fill('#pName', 'pt php');
await page.waitForSelector('#pLookalike');
ok('typing a shortened name warns it’s already there', /PT Pertamina Hall Prime/.test(await page.textContent('#pLookalike')));
await page.click('text=Cancel').catch(() => {});

/* ---------- ESSM ---------- */
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#essmCardSettings .essm-group', { timeout: 8000 }).catch(async () => { console.log('ESSM CARD:', await page.textContent('#essmCardSettings'), JSON.stringify((await api('/essm')).body).slice(0, 600)); });
const g = async (k) => page.locator(`#essmCardSettings .essm-group[data-group="${k}"] .essm-item`).allTextContents();
ok('ESSM: a near-match asks first (IAF Indonesia vs IAF)', (await g('ask')).some((t) => t.includes('IAF Indonesia') && t.includes('“IAF”')), JSON.stringify(await g('ask')));
ok('ESSM: same partner under another name is matched, not duplicated (Girl Up UI)', (await g('write')).some((t) => t.includes('Girl Up Universitas Indonesia') && /Already there as “Girl Up UI”/.test(t)) || (await g('ask')).some((t) => t.includes('Girl Up')),
  JSON.stringify(await g('write')));
ok('ESSM: a new partner goes to the first empty row of its start month', (await g('write')).some((t) => t.includes('PT Pertamina Hall Prime') && /February/.test(t) && /Row \d+/.test(t)));
ok('ESSM: older terms are left out', !(await page.textContent('#essmCardSettings')).includes('Old Term Co'));
await page.locator('#essmCardSettings .essm-group[data-group="ask"] .essm-item:has-text("IAF Indonesia") button:text("Different")').click();
await page.waitForTimeout(600);
ok('"Different" puts IAF Indonesia on its own row', (await g('write')).some((t) => t.includes('IAF Indonesia') && /Row \d+/.test(t)));
await page.screenshot({ path: `${OUT}/v1100_essm_card.png`, clip: await page.locator('#essmCardSettings').boundingBox() });
// locked sheet: nothing written
google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab).locks.push({ type: 'SHEET', canEdit: false });
await page.click('#essmRun'); await page.waitForSelector('#essmErr');
ok('while ESSM is locked, nothing is written and it says so', /locked/.test(await page.textContent('#essmErr')));
google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab).locks.length = 0;
await page.click('#essmRun'); await page.waitForTimeout(800);
const essmCells = google.cellsOf(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab);
const rowOf = (name) => [...essmCells.entries()].find(([k, v]) => k.endsWith(',3') && v.v === name)?.[0].split(',')[0];
const r1 = rowOf('PT Pertamina Hall Prime');
ok('unlocked: the row is written', !!r1 && essmCells.get(`${r1},5`)?.v === 'NGO/Community/Student Organization' && essmCells.get(`${r1},6`)?.v === 'oGV'
  && essmCells.get(`${r1},22`)?.v === 'New Sales' && essmCells.get(`${r1},29`)?.v === 4 && essmCells.get(`${r1},38`)?.link === 'https://drive.google.com/proposal'
  && essmCells.get(`${r1},47`)?.v === 'FEB 26', `row ${r1}`);
ok('…formula cells are left alone (Total, Proceed)', !essmCells.has(`${r1},33`) || essmCells.get(`${r1},33`).v === '' || /^\d+$/.test(String(essmCells.get(`${r1},33`).v)));
const again = (await api('/essm')).body.items.filter((i) => i.state === 'write');
ok('…and the next run doesn’t write it again', !again.some((i) => i.name === 'PT Pertamina Hall Prime'));
const partnerNow = (await api('/partners')).body.find((p) => p.name === 'PT Pertamina Hall Prime');
ok('the partner remembers its ESSM row', partnerNow.essm?.entries?.['2026-02-10']?.row === Number(r1));
// edits on the site update the row: only what changed, so cells people typed stay
essmCells.set(`${r1},21`, { v: 'typed in the sheet' });
const upd = await api(`/partners/${partnerNow.id}`, { version: partnerNow.version, partner: { ...partnerNow, name: 'PT Pertamina Hall Prime Tbk', picAiesec: 'Nadia' } }, 'PUT');
ok('partner edited on the site', upd.status === 200, JSON.stringify(upd.body).slice(0, 200));
const planned = (await api('/essm')).body.items.find((i) => i.partnerId === partnerNow.id);
ok('ESSM sees the edit as an update of the same row', planned?.state === 'update' && planned.row === Number(r1) && planned.count === 2, JSON.stringify(planned && { s: planned.state, r: planned.row, c: planned.count }));
await api('/essm/run', {});
ok('…and updates just those cells', essmCells.get(`${r1},3`)?.v === 'PT Pertamina Hall Prime Tbk' && essmCells.get(`${r1},4`)?.v === 'Nadia'
  && essmCells.get(`${r1},21`)?.v === 'typed in the sheet' && essmCells.get(`${r1},6`)?.v === 'oGV');
ok('…then nothing more to do', (await api('/essm')).body.items.find((i) => i.partnerId === partnerNow.id)?.state === 'done');
// re-raise: the new period goes into ESSM straight away, even if it starts later this term, as a Re-raise
const girl = (await api('/partners')).body.find((p) => p.name === 'Old Term Co');
const rrStart = addDays(12), rrEnd = addDays(200);
const rr = await api(`/partners/${girl.id}/reraise`, { start: rrStart, end: rrEnd });
await api('/essm/run', {});
const rrItem = (await api('/essm')).body.items.find((i) => i.partnerId === girl.id && i.start === rrStart);
const rrRow = (await api('/partners')).body.find((p) => p.id === girl.id).essm?.entries?.[rrStart]?.row;
ok('a re-raised partner is written to ESSM right away (starting later this term), marked Re-raise', rr.status === 200 && !!rrRow
  && essmCells.get(`${rrRow},3`)?.v === 'Old Term Co' && essmCells.get(`${rrRow},22`)?.v === 'Re-raise', JSON.stringify(rrItem));
// rows inserted above it: found again by name
const t = google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab);
const moved = new Map();
for (const [k, v] of t.cells) { const [r, c] = k.split(',').map(Number); moved.set(r >= Number(r1) ? `${r + 2},${c}` : k, v); }
t.cells.clear(); for (const [k, v] of moved) t.cells.set(k, v);
const p2 = (await api('/partners')).body.find((p) => p.id === partnerNow.id);
await api(`/partners/${p2.id}`, { version: p2.version, partner: { ...p2, mrValues: 2 } }, 'PUT');
const planned2 = (await api('/essm')).body.items.find((i) => i.partnerId === partnerNow.id);
ok('rows inserted above: the row is found again by name', planned2?.state === 'update' && planned2.row === Number(r1) + 2 && planned2.count === 1, JSON.stringify(planned2 && { s: planned2.state, r: planned2.row }));
await api('/essm/run', {});
ok('…and updated there', t.cells.get(`${Number(r1) + 2},29`)?.v === 2);
const R = Number(r1) + 2;
// renamed in the sheet AND on the site: can't be found → a developer says which row
t.cells.set(`${R},3`, { v: 'Renamed In Sheet' });
let p3 = (await api('/partners')).body.find((p) => p.id === partnerNow.id);
await api(`/partners/${p3.id}`, { version: p3.version, partner: { ...p3, name: 'Zeta Hall Co' } }, 'PUT');
const lost = (await api('/essm')).body.items.find((i) => i.partnerId === partnerNow.id);
ok('row renamed in both places → asks which row', lost?.state === 'lost');
const rel = await api('/essm/relink', { partnerId: lost.partnerId, start: lost.start, row: R });
ok('…"That’s it" links it to that row', rel.status === 200 && (await api('/essm')).body.items.find((i) => i.partnerId === partnerNow.id)?.state === 'update');
// automatic mode: a save on the site writes by itself, no Write button
const modeRes = await api('/essm/mode', { mode: 'auto' }, 'PUT');
ok('automatic mode on', modeRes.status === 200, JSON.stringify(modeRes.body));
p3 = (await api('/partners')).body.find((p) => p.id === partnerNow.id);
await api(`/partners/${p3.id}`, { version: p3.version, partner: { ...p3, picAiesec: 'Rafa' } }, 'PUT');
await new Promise((r) => setTimeout(r, 2500));
ok('automatic: an edit lands in ESSM by itself', t.cells.get(`${R},4`)?.v === 'Rafa' && t.cells.get(`${R},3`)?.v === 'Zeta Hall Co', `${t.cells.get(`${R},4`)?.v} / ${t.cells.get(`${R},3`)?.v}`);
await api('/essm/mode', { mode: 'prepare' }, 'PUT');

/* ---------- v1.11: partners only in ESSM come into the site ---------- */
const prev = (await api('/essm/import')).body;
const jp = prev.rows?.find((r) => r.name === 'The Jakarta Post');
ok('import: finds partners only in ESSM', prev.ok && prev.rows.length > 20 && jp?.verdict === 'new', `${prev.rows?.length} rows`);
ok('…and doesn’t offer the ones already on the site', !prev.rows.some((r) => /Girl Up/i.test(r.name)) && prev.linked >= 2);
const iaf = prev.rows.find((r) => r.name === 'IAF');
ok('…look-alikes are flagged, not ticked', !iaf || iaf.verdict === 'maybe');
const impOut = (await api('/essm/import', { rows: [jp.row] })).body;
ok('import: brings the row in', impOut.added?.[0]?.id && !impOut.added[0].error, JSON.stringify(impOut).slice(0, 200));
const jpP = (await api('/partners')).body.find((p) => p.name === 'The Jakarta Post');
ok('…with ESSM’s details, no contacts, no dates', jpP.fromEssm && jpP.stakeholderGroup === 'media' && jpP.outreach === 'passive' && jpP.picAiesec === 'Ben (Continued)'
  && jpP.projectSupport.includes('oGV') && jpP.marketResearchDate === '2024-02-01' && jpP.mrValues === 5 && !(jpP.contacts || []).length && !jpP.contractStart && !jpP.contractEnd,
  JSON.stringify({ g: jpP.stakeholderGroup, mr: jpP.marketResearchDate, c: jpP.contacts }));
const jpItem = (await api('/essm')).body.items.find((i) => i.partnerId === jpP.id);
ok('…linked to its ESSM row, nothing written', jpItem?.state === 'done' && jpItem.row === jp.row);
ok('…and not offered again', !(await api('/essm/import')).body.rows.some((r) => r.key === jp.key));
const phoneBefore = t.cells.get(`${jp.row},19`)?.v;
await api(`/partners/${jpP.id}`, { version: jpP.version, partner: { ...jpP, picAiesec: 'Derryl' } }, 'PUT');
await api('/essm/run', {});
ok('a site edit updates the imported row, scrambled contacts untouched', t.cells.get(`${jp.row},4`)?.v === 'Derryl' && t.cells.get(`${jp.row},19`)?.v === phoneBefore);
const inactiveRow = prev.rows.find((r) => r.fields.essmInactive);
if (inactiveRow) {
  await api('/essm/import', { rows: [inactiveRow.row] });
  const ip = (await api('/partners')).body.find((p) => p.name === inactiveRow.name);
  ok('Inactive in ESSM → counts as ended (off the logo wall)', ip?.essmInactive === true);
}

/* ---------- v1.12: BD's groups go to BD's tab, in BD's layout ---------- */
const bdT = google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmBdTab);
const bdNew = await mk({ name: 'Teh Botol Sosro', stakeholderGroup: 'fmcg', contractStart: '2026-02-20', contractEnd: '2027-01-20', projectSupport: ['AFL', 'IGV'],
  finalSupport: ['AFL'], bdProposal: true, bdFollowUp: true, invoiceLink: 'https://drive.google.com/invoice', contractLink: 'https://drive.google.com/contract', mrValues: 5 });
ok('BD partner saved, PIC = the nickname of who added it', bdNew.status === 201 && bdNew.body.picAiesec === 'Ben', JSON.stringify(bdNew.body).slice(0, 200));
await api('/essm/run', {});
const bdRowNo = [...bdT.cells.entries()].find(([k, v]) => k.endsWith(',3') && v.v === 'Teh Botol Sosro')?.[0].split(',')[0];
const bc = (c) => bdT.cells.get(`${bdRowNo},${c}`);
ok('BD partner written in the BD tab’s February section', !!bdRowNo && Number(bdRowNo) > 32 && Number(bdRowNo) < 62, `row ${bdRowNo}`);
ok('…with BD’s columns: group (exact dropdown word), support, PIC, status, checklist, links, final support',
  bc(4)?.v === '\u2060\u2060FMCG & FnB' && bc(5)?.v === 'AFL, IGV' && bc(17)?.v === 'Ben' && bc(20)?.v === 'New Sales' && bc(22)?.v === 'Active'
  && bc(27)?.v === 5 && bc(41)?.v === true && bc(44)?.link === undefined && bc(49)?.v === true && bc(52)?.v === true
  && bc(55)?.link === 'https://drive.google.com/contract' && bc(56)?.link === 'https://drive.google.com/invoice' && bc(57)?.v === 'FEB 26'
  && bc(64)?.v === true && bc(60)?.v === false, JSON.stringify([22, 27, 44, 55, 56].map((c) => bc(c))));
ok('…and nothing in the ER tab', ![...google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.essmTab).cells.values()].some((v) => v.v === 'Teh Botol Sosro'));
const bdPrev = (await api('/essm/import')).body;
const kk = bdPrev.rows.find((r) => r.tab === 'bd' && r.name === 'Kopi Kenangan');
ok('import: BD rows are offered too', !!kk, JSON.stringify(kk && { n: kk.name, k: kk.key }));
const bi = bdPrev.rows.filter((r) => r.name === 'Bank Indonesia');
await api('/essm/import', { rows: [kk.key, bi[0].key] });
const kkP = (await api('/partners')).body.find((p) => p.name === 'Kopi Kenangan');
ok('…with BD’s details (group, support, PIC, MR date, scores)', kkP?.stakeholderGroup === 'fmcg' && kkP.projectSupport.join() === 'Others' && kkP.picAiesec === 'Dea'
  && kkP.marketResearchDate === '2026-02-01' && kkP.mrValues === 5 && kkP.finalSupport.join() === 'Others', JSON.stringify(kkP && [kkP.stakeholderGroup, kkP.projectSupport, kkP.picAiesec, kkP.marketResearchDate, kkP.finalSupport]));
await api('/essm');
const biP = (await api('/partners')).body.find((p) => p.name === 'Bank Indonesia');
ok('re-raised: a partner in 3 ESSM rows counts 2 re-raises', biP?.reraiseCount === 2, String(biP?.reraiseCount));
ok('…and a row marked “Re-raise” counts once', (await api('/partners')).body.find((p) => p.name === 'Kopi Kenangan')?.reraiseCount === 1);
// visitors can't change the PIC
await page.click('nav button[title="Settings"]'); await page.click('#essmImportFind'); await page.waitForSelector('#essmImport .imp-row');
ok('Settings shows the partners only in ESSM, new ones ticked', await page.locator('#essmImport .imp-row input:checked').count() > 10);
await page.locator('#essmImport').screenshot({ path: `${OUT}/v1110_import.png` });
const { essmGroupLabel } = await import('../shared/partners.js');
ok('BEM/HIMA (inside and outside UI) go to ESSM as the student-organization group', essmGroupLabel('bemUi') === 'NGO/Community/Student Organization' && essmGroupLabel('bemOther') === essmGroupLabel('ngo') && essmGroupLabel('fmcg') === '\u2060\u2060FMCG & FnB');
await page.click('nav button[data-tab="partners"]'); await page.waitForSelector('#partnerGrid .pcard[data-name="The Jakarta Post"]');
ok('imported partner shows "Dates unknown"', /Dates unknown/.test(await page.textContent('#partnerGrid .pcard[data-name="The Jakarta Post"]')));
await page.locator('#partnerGrid .pcard[data-name="The Jakarta Post"]').screenshot({ path: `${OUT}/v1110_card.png` });

/* ---------- LoA: recipient, Drive, pre-filled form, tracker (as a visitor: links are off in developer mode) ---------- */
await page.click('#devExitDock'); await page.waitForSelector('#devBadge', { state: 'detached' });
// visitors: the nickname and a partner's PIC are locked
await page.click('nav button[title="Settings"]');
ok('visitors can’t change their nickname (and are told who can)', await page.locator('div#userName').count() === 1 && /contacting the developer/.test(await page.textContent('#nickNote')));
const tb = (await api('/partners')).body.find((p) => p.name === 'Teh Botol Sosro');
await api(`/partners/${tb.id}`, { version: tb.version, partner: { ...tb, picAiesec: 'Someone Else' } }, 'PUT');
ok('a visitor’s edit keeps the PIC (the creator’s nickname)', (await api('/partners')).body.find((p) => p.name === 'Teh Botol Sosro').picAiesec === 'Ben');
await page.click('nav button[data-tab="partners"]'); await page.click('#partnerGrid .pcard[data-name="Teh Botol Sosro"]'); await page.waitForSelector('#essmCard');
ok('…and the editor shows it read-only, with BD’s checklist', await page.locator('div#pPic').count() === 1 && await page.locator('#pBdSteps [data-step="bdProposal"].on').count() === 1
  && await page.locator('#p_invoiceLink').count() === 1 && await page.locator('#pFinalSupport .chip-pick.on').count() === 1);
await page.locator('#essmCard').screenshot({ path: `${OUT}/v1120_bd_essm.png` });
await page.click('button:text("Cancel")').catch(() => {});
await page.click('nav button[data-tab="partners"]');
await page.waitForSelector('#partnerGrid .pcard[data-name="Bank Indonesia"] .rr-ribbon');
ok('re-raised partners get a corner ribbon “Re-raised 2x”', /Re-raised 2x/.test(await page.textContent('#partnerGrid .pcard[data-name="Bank Indonesia"] .rr-ribbon')));
await page.locator('#partnerGrid .pcard[data-name="Bank Indonesia"]').screenshot({ path: `${OUT}/v1120_ribbon.png` });
await page.evaluate((d) => localStorage.setItem('erbd.loaDraft', JSON.stringify(d)), {
  kind: 'non', signerDept: 'ER', loaPurpose: 'Media Partner', signDate: today, partnerName: 'PT Pertamina Hall Prime', partnerAddress: 'Jl. Uji 1, Jakarta 10110',
  partnerSectorId: 'bidang energi', partnerSectorEn: 'the energy industry', partnerRep: 'Rina', partnerRepGender: 'f', partnerRepTitleId: 'Manajer', partnerRepTitleEn: 'Manager',
  coordSame: true, coordPhone: '0812', coordEmail: 'rina@php.id',
  obl1Id: 'Mengunggah 3 (tiga) Instagram Story PIHAK KEDUA.\nMengunggah 1 (satu) feed Instagram PIHAK KEDUA.', obl1En: 'Upload 3 (three) Instagram Stories of the SECOND PARTY.\nUpload 1 (one) Instagram feed post of the SECOND PARTY.',
  obl2Id: 'Membagikan informasi.', obl2En: 'Share information.', startDate: today, endDate: addDays(180), custom: {},
});
await page.click('nav button[title="Letter of Agreement"]'); await page.reload(); await page.waitForSelector('#fglRequest');
ok('Second Party/Recipient = the partner’s legal name', (await page.inputValue('#reqRecipient')) === 'PT Pertamina Hall Prime');
await page.click('#saveDrive'); await page.waitForSelector('#driveLink', { timeout: 15000 });
const quarter = ({ 2: 'Q1', 3: 'Q1', 4: 'Q1', 5: 'Q2', 6: 'Q2', 7: 'Q2', 8: 'Q3', 9: 'Q3', 10: 'Q3' })[Number(today.slice(5, 7))] || 'Q4';
const draftFiles = google.drive.filter((f) => /^\[LoA\] AIESEC in UI x .*\.docx$/.test(f.name));
ok('"Save draft to Drive" saves it in the LoA folder, in this quarter’s folder, anyone can view', draftFiles.length === 1 && draftFiles[0].path[0] === '#19lIBC4-XVpho1jWcNiwziilROxgb5iKv' && draftFiles[0].path[1].startsWith(quarter) && draftFiles[0].sharing[1] === 'view',
  JSON.stringify(draftFiles.map((f) => [f.path, f.sharing])));
ok('…with a copyable link', /drive\.google\.com\/file\/d\//.test(await page.getAttribute('#driveLink', 'href')) && await page.locator('#copyDrive').count() === 1);
const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('#openPrefilled')]);
await popup.waitForURL(/entry\./, { timeout: 10000 }).catch(() => {});
const pre = new URL(popup.url());
ok('pre-filled form: answers go in by question', pre.searchParams.get('entry.1001') === 'Ben' && pre.searchParams.get('entry.1003') === 'ER' && pre.searchParams.get('entry.1005') === 'LoA/Agreement'
  && pre.searchParams.get('entry.1006') === 'PT Pertamina Hall Prime' && pre.searchParams.get('entry.1002') === 'LINE: benfarrel / WA: 081234567890', popup.url());
ok('…including the Drive link to the draft', /drive\.google\.com/.test(pre.searchParams.get('entry.1008') || ''));
ok('…and file-upload questions are left for the person', !pre.searchParams.has('entry.1009') && /Upload signature/.test(await page.textContent('#prefillInfo')));
await popup.close();
await page.waitForSelector('#recentLetters .rl-row');
const rl = await page.locator('#recentLetters .rl-row').allTextContents();
ok('latest 5 Letter Tracker submissions of your department (LoA tab), newest first, numbered or not', rl.length === 5 && /Not numbered/.test(rl[0]) && /DOUBLE SUBMITTED/.test(rl[0]) && rl[1].includes('037/UI/ER/LOA/XII/2026') && rl[1].includes('Partner 7') && !rl.some((t) => /Pending Co/.test(t)), JSON.stringify(rl.slice(0, 2)));
const rlBg = await page.locator('#recentLetters').evaluate((e) => getComputedStyle(e).backgroundImage + '|' + getComputedStyle(e.querySelector('.mt-title')).color);
const rlCol = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#recentLetters')).backgroundColor, b = getComputedStyle(document.body).backgroundColor; const lum = (x) => { const m = x.match(/[\d.]+/g).map(Number); const k = /^color\(/.test(x) ? 255 : 1; return (m[0] + m[1] + m[2]) * k; }; return { card: lum(c), page: lum(getComputedStyle(document.querySelector('main .card')).backgroundColor || b), text: getComputedStyle(document.querySelector('#recentLetters .mt-title')).color }; });
ok('…and the card is one shade darker than the page, with dark text', rlCol.card < rlCol.page && rlCol.card > 500 && !/243, 244, 246/.test(rlCol.text), JSON.stringify(rlCol));
ok('…with the tracker’s LoA and Letters tabs', (await page.locator('#letterTrackerTab button').allTextContents()).join('|') === 'LoA|Letters');
await page.locator('#recentLetters').screenshot({ path: `${OUT}/v1280_letters.png` });
await page.screenshot({ path: `${OUT}/v1100_number_request.png`, clip: await page.locator('li:has(#fglRequest)').boundingBox() });

/* ---------- the numbered LoA: downloaded, and saved in Drive as a PDF ---------- */
await page.fill('input[data-k="number"]', '041/UI/ER/LOA/XII/2026');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:text("Download final (.docx)")')]);
ok('final LoA downloads', /^\[LoA\] AIESEC in UI x PT Pertamina Hall Prime\.docx$/.test(dl.suggestedFilename()));
await page.waitForSelector('#pdfLink', { timeout: 20000 });
const pdfs = google.drive.filter((f) => /\.pdf$/.test(f.name));
ok('…and its PDF is in the LoA folder (same quarter), once', pdfs.length === 1 && pdfs[0].mimeType === 'application/pdf' && pdfs[0].path[1].startsWith(quarter) && pdfs[0].sharing[1] === 'view'
  && google.drive.some((f) => f.trashed && f.id.startsWith('gdoc')), JSON.stringify(pdfs.map((f) => [f.name, f.path])));
ok('…with Open / Copy PDF link', await page.locator('#copyPdf').count() === 1);
await page.locator('li:has(#pdfRow)').screenshot({ path: `${OUT}/v1120_pdf.png` });

/* ---------- MKT Request: IG Story (tab 7) ---------- */
await page.click('nav button[data-tab="partners"]'); await page.click('#partnerGrid .pcard[data-name="PT Pertamina Hall Prime"]'); await page.waitForSelector('#essmCard');
ok('"Request IG content" is gone from ESSM details', await page.locator('#pContentReq').count() === 0);
await page.click('button:text("Cancel")');
await page.click('nav button[title="MKT Request"]'); await page.waitForSelector('#contentRequest #crKindStory');
await page.fill('#crPartner', 'PT Pertamina Hall Prime');
await page.locator('.cr-ig').first().fill('pertamina.hp');
ok('Instagram accounts always start with "@"', (await page.locator('.cr-ig').first().inputValue()) === '@pertamina.hp');
await page.locator('.cr-ig').first().press('Enter');
await page.locator('.cr-ig').nth(1).fill('phpofficial');
ok('a second account gets its "@" by itself', (await page.locator('.cr-ig').nth(1).inputValue()) === '@phpofficial');
ok('IG Story asks no Content Brief', await page.locator('#cbTitle').count() === 0 && await page.locator('#contentRequest .split-preview').count() === 0);
await page.fill('#cr_story_count', '3');
ok('IG Story mentions accounts with “@”', /Instagram accounts to mention/.test(await page.textContent('.cr-story')));
ok('3 stories: a date, time, content link, sticker and details each, plus "same day" / "same time"', await page.locator('.cr-post').count() === 3 && await page.locator('.cr_story_link').count() === 3 && await page.locator('.cr_story_sticker').count() === 3 && await page.locator('.cr_story_details').count() === 3 && await page.locator('#crSameDay').count() === 1 && await page.locator('#crSameTime').count() === 1);
const t0 = page.locator('.cr_story_time').first();
await t0.click(); await t0.pressSequentially('19305');
ok('time box: ":" after two digits, nothing after four', (await t0.inputValue()) === '19:30', await t0.inputValue());
await page.check('#crSameTime');
ok('"same time" uses the first time for all', await page.locator('.cr_story_time').count() === 1);
await page.locator('.cr_story_date').nth(0).fill(addDays(1));
await page.locator('.cr_story_date').nth(1).fill(addDays(5));
await page.locator('.cr_story_date').nth(2).fill(addDays(6));
await page.click('#crSubmit');
ok('D-3: too-soon dates are refused', /at least 3 days/.test(await page.textContent('#crErrors')));
await page.locator('.cr_story_date').nth(0).fill(addDays(4));
await page.locator('.cr_story_link').nth(0).fill('https://drive.google.com/story-files');
await page.locator('.cr_story_sticker').nth(0).fill('bit.ly/RegisPHP');
await page.locator('.cr_story_link').nth(1).fill('https://drive.google.com/story-2');
await page.locator('.cr_story_sticker').nth(1).fill('bit.ly/Second');
await page.locator('.cr_story_details').nth(2).fill('repost the partner’s story');
await page.locator('.cr_story_link').nth(2).fill('https://drive.google.com/story-3');
await page.screenshot({ path: `${OUT}/v1130_story.png`, fullPage: true });
// MKT's tab is protected except the request columns C–L, and the red columns are MKT-only: still fine
google.tab(GOOGLE_DEFAULTS.synergyUrl, GOOGLE_DEFAULTS.synergyTab).locks.push({ type: 'SHEET', canEdit: false, name: 'MKT only', open: [{ row: 1, col: 3, rows: 2000, cols: 10 }] }, { type: 'RANGE', canEdit: false, row: 1, col: 13, rows: 2000, cols: 4 });
await page.click('#crSubmit'); await page.waitForSelector('#crLine', { timeout: 15000 });
const syn = google.cellsOf(GOOGLE_DEFAULTS.synergyUrl, GOOGLE_DEFAULTS.synergyTab);
const synRowsOf = () => [...syn.entries()].filter(([k, v]) => k.endsWith(',6') && v.v === 'PT Pertamina Hall Prime').map(([k]) => Number(k.split(',')[0]));
ok('an IG Story request: one row per story in this month’s section', synRowsOf().length === 3);
const sr = synRowsOf().sort((a, b) => a - b)[0];
const [, sr2, sr3] = synRowsOf().sort((a, b) => a - b);
ok('…each story with its own link, sticker and details', syn.get(`${sr2},9`)?.link === 'https://drive.google.com/story-2' && syn.get(`${sr2},10`)?.v === 'bit.ly/Second'
  && syn.get(`${sr3},12`)?.v === 'repost the partner’s story' && syn.get(`${sr3},10`)?.v === '-');
const when3 = (d) => `${Number(d.slice(8))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]}`;
ok('…accounts, quantity, content link, sticker, dates with the time', syn.get(`${sr},3`)?.v === 'ER' && syn.get(`${sr},4`)?.v === 'Ben'
  && syn.get(`${sr},7`)?.v === '@pertamina.hp, @phpofficial' && syn.get(`${sr},8`)?.v === '1x' && syn.get(`${sr},9`)?.link === 'https://drive.google.com/story-files'
  && syn.get(`${sr},10`)?.v === 'bit.ly/RegisPHP' && syn.get(`${sr},11`)?.v.endsWith(', 19:30') && syn.get(`${sr},11`)?.v.includes(String(Number(addDays(4).slice(8)))), JSON.stringify([7, 8, 9, 11].map((c) => syn.get(`${sr},${c}`))));
ok('…and the red columns are untouched', !syn.has(`${sr},13`) && !syn.has(`${sr},15`) || syn.get(`${sr},15`)?.v === 'FALSE');
ok('no Content Brief for a story', !google.drive.some((f) => /^Content Brief/.test(f.name)));
ok('blue buttons to the tracker', await page.locator('#crOpenSheet.btn.blue').count() === 1 && await page.locator('#crOpenBrief').count() === 0);
const msg1 = await page.inputValue('#crLine');
ok('a warm, ready message to Kak Nunu (editable)', /^Hi Kak Nunu!/.test(msg1) && /IG Story request for PT Pertamina Hall Prime \(3x IG Story\)/.test(msg1) && /could you please/.test(msg1), msg1);
const font = await page.locator('#crLine').evaluate((e) => getComputedStyle(e));
ok('…in Apple’s system font, light', /-apple-system|SF Pro/.test(font.fontFamily) && font.fontWeight === '300');
await page.fill('#crLine', 'Hi Kak Nunu, edited!');
ok('people can change the message', (await page.inputValue('#crLine')) === 'Hi Kak Nunu, edited!');
await page.screenshot({ path: `${OUT}/v1130_story_done.png` });
ok('the partner remembers both Instagram accounts', ((await api('/partners')).body.find((p) => p.name === 'PT Pertamina Hall Prime').igAccounts || []).join() === '@pertamina.hp,@phpofficial');
await page.click('#crAnother');

/* ---------- MKT Request: IG Feed (Content Brief → tab 6, post → tab 7) ---------- */
await page.click('#crKindFeed'); await page.fill('#crPartner', 'PT Pertamina Hall Prime');
await page.waitForTimeout(300);
ok('next time, the partner’s Instagram accounts are filled in', (await page.locator('.cr-ig').evaluateAll((els) => els.map((e) => e.value))).join() === '@pertamina.hp,@phpofficial');
ok('IG Feed has the Content Brief with a live preview', await page.locator('#cbTitle').count() === 1 && await page.locator('#contentRequest .split-preview').count() === 1);
ok('…grey examples in the boxes', (await page.getAttribute('#cbCaption', 'placeholder')).includes('The Power of Small Acts'));
ok('…each page has its own example', (await page.locator('.cb-copy').first().getAttribute('placeholder')).includes('Small Acts'));
await page.click('#cbAddPage'); await page.click('#cbAddPage');
const ph = await page.locator('.cb-copy').evaluateAll((els) => els.map((e) => e.placeholder));
ok('…page 2 and 3 show different examples', new Set(ph).size === 3 && /2025 was loud/.test(ph[1]), ph.join(' / '));
await page.locator('.cr-page .x-btn').nth(2).click(); await page.locator('.cr-page .x-btn').nth(1).click();
ok('IG Feed: one posting date, no link sticker or details', await page.locator('#cr_feed_date').count() === 1 && await page.locator('#crSticker').count() === 0 && await page.locator('#crDetails').count() === 0);
ok('content type and pillar start empty (grey examples)', (await page.inputValue('#cbType')) === '' && (await page.inputValue('#cbPillar')) === '' && /GForm Header/.test(await page.getAttribute('#cbType', 'placeholder')));
ok('the Instagram box asks for collaboration accounts (optional)', /Instagram accounts to request collaboration\s*\(optional\)/.test(await page.textContent('#contentRequest [data-sec="feed"]')));
const bxCount = await page.locator('#cr_feed_count').boundingBox(), bxDate = await page.locator('#cr_feed_date').boundingBox();
ok('“How many posts” and the date line up', Math.abs(bxCount.y - bxDate.y) < 2 && Math.abs(bxCount.height - bxDate.height) < 2, JSON.stringify([bxCount, bxDate]));
await page.fill('#cr_feed_date', addDays(5));
await page.click('#crSubmit');
const errsText = await page.textContent('#crErrors');
ok('IG Feed under 7 days: needs MKT’s permission key', await page.locator('#feedUrgent').count() === 1 && /at least 7 days/.test(errsText));
ok('title, product, type, pillar, copywriting and visual guide are required', ['content title', 'product', 'content type', 'content pillar', 'copywriting and visual guide'].every((w) => errsText.includes(w)), errsText);
await page.check('#crUrgent'); await page.fill('#crMktKey', 'wrongkey');
await page.fill('#cbTitle', 'AIESEC in UI x Pertamina Hall Prime'); await page.fill('#cbProduct', 'ER'); await page.fill('#cbType', 'IG Feed Post'); await page.fill('#cbPillar', 'Partnership');
await page.locator('.cb-copy').nth(0).fill('Energy for the future\nJoin us');
await page.locator('.cb-visual').nth(0).fill('like the lifeatmakara style');
await page.fill('#cbCaption', 'Big news! Caption here.');
await page.fill('#cbInfo', 'Promotes the PHP program.');
await page.click('#crSubmit'); await page.waitForSelector('#crError');
ok('a wrong permission key is refused', /permission key isn’t right/.test(await page.textContent('#crError')));
await page.uncheck('#crUrgent');
await page.fill('#cr_feed_date', addDays(9));
await page.waitForSelector('#feedWarn');
ok('IG Feed under 2 weeks: "Are you sure?" warning', /MKT’s design schedule can get quite busy/.test(await page.textContent('#feedWarn')));
await page.click('#crSubmit');
ok('…and it can’t be sent until MKT agreed', /Coordinate with MKT first/.test(await page.textContent('#crErrors')));
await page.check('#crMktOk');
await page.waitForFunction(() => document.querySelector('#contentRequest .split-preview')?.innerText.includes('Energy for the future'), null, { timeout: 15000 }).catch(() => {});
const pvText = await page.locator('#contentRequest .split-preview').innerText();
ok('Content Information comes before the pages table', pvText.indexOf('Content Information') > 0 && pvText.indexOf('Content Information') < pvText.indexOf('Copywriting'));
ok('the preview shows the brief as it’s typed', (await page.locator('#contentRequest .split-preview').innerText()).includes('Energy for the future') && (await page.locator('#contentRequest .split-preview').innerText()).includes('Caption'));
await page.screenshot({ path: `${OUT}/v1130_feed.png` });
await page.click('#crSubmit'); await page.waitForSelector('#crLine', { timeout: 20000 });
const briefDoc = google.drive.find((f) => /^\[Content Brief\] AIESEC in UI x PT Pertamina Hall Prime/.test(f.name));
ok('the Content Brief is a Google Doc in the brief folder', briefDoc?.mimeType === 'application/vnd.google-apps.document' && briefDoc.parents?.[0]?.includes('10OTdG2Sysgi5YJyYxur6SoByH5TjEWW7') && !briefDoc.trashed,
  JSON.stringify(briefDoc && { m: briefDoc.mimeType, p: briefDoc.parents }));
const des = google.tab(GOOGLE_DEFAULTS.synergyUrl, GOOGLE_DEFAULTS.designTab).cells;
const briefUrl = briefDoc && `https://docs.google.com/document/d/${briefDoc.id}/edit`;
const dr = [...des.entries()].find(([k, v]) => k.endsWith(',7') && /Pertamina Hall Prime/.test(v.v))?.[0].split(',')[0];
const dc = (c) => des.get(`${dr},${c}`);
const decHeader = Number([...des.entries()].find(([k, v]) => k.endsWith(',3') && v.v === 'December 26')[0].split(',')[0]);
ok('IG Feed → "6 | content request", in this month’s section', !!dr && Number(dr) > decHeader && Number(dr) < decHeader + 21 && dc(3)?.v === 'ER' && dc(4)?.v === 'Ben' && dc(8)?.v === 'BM'
  && /^\w{3}, \w{3} \d+$/.test(dc(9)?.v) && dc(10)?.link === briefUrl && /Pertamina Hall Prime/.test(dc(7)?.v), JSON.stringify([dr, ...[3, 4, 6, 7, 8, 9, 10].map((c) => dc(c))]));
ok('…and its post in tab 7, linked to the brief', synRowsOf().length === 4 && synRowsOf().some((r) => syn.get(`${r},9`)?.link === briefUrl && syn.get(`${r},8`)?.v === '1x'));
const msg2 = await page.inputValue('#crLine');
ok('IG Feed message: warm, with the brief and both rows', /^Hi Kak Nunu!/.test(msg2) && /IG Feed request/.test(msg2) && msg2.includes(briefUrl) && /could you please/.test(msg2), msg2);
ok('blue buttons to the brief and the tracker', await page.locator('#crOpenBrief.btn.blue').count() === 1 && await page.locator('#crOpenSheet.btn.blue').count() === 1);
await page.click('#crAnother');
const urgentQ = { kind: 'feed', partner: 'IAF Indonesia', igs: [], feed: { count: 1, date: addDays(3), time: '' }, urgent: true, mktKey: 'nunuasik',
  brief: { title: 'AIESEC in UI x IAF', product: 'ER', contentType: 'IG Feed Post', pillar: 'Partnership', pages: [{ page: '1', copy: 'Hello', visual: 'clean', notes: '' }], caption: '', info: '' } };
const urg = await api('/content-request', { request: urgentQ, user: { name: 'Ben', dept: 'ER' } });
ok('with MKT’s key, an urgent IG Feed (under 7 days) goes through', urg.status === 200 && urg.body.ok, JSON.stringify(urg.body).slice(0, 200));

/* ---------- added fields + template upload ---------- */
await page.click('nav button[title="Settings"]'); await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devBadge');
await page.waitForTimeout(1600);
ok('after the developer key, the page goes back to the top (the Google connection)', await page.evaluate(() => window.scrollY < 40 && document.activeElement?.id === 'syncScriptUrl'), String(await page.evaluate(() => window.scrollY)));
await page.click('#infoNew'); await page.fill('#infoQ', 'Who to ask about the Google connection?'); await page.fill('#infoA', 'Ben (VP ER).\nOr any developer.');
await page.click('#infoSave'); await page.waitForSelector('#infoCard .info-added');
ok('developers add Information entries with “+ New info”', /Who to ask about the Google connection\?/.test(await page.textContent('#infoCard .info-added summary')) && (await api('/info')).body.items[0].a.length === 2);
ok('Settings shows where files go in Drive', await page.locator('#driveTree .dtree-box').count() === 5 && /Q1 Signed PR/.test(await page.textContent('#driveTree')));
await page.locator('#driveTree').screenshot({ path: `${OUT}/v1310_drive_tree.png` });
await page.click('nav button[title="Letter of Agreement"]'); await page.waitForSelector('[data-custom-sec="partner"] .cf-add');
await page.locator('[data-custom-sec="partner"] .cf-add').click();
await page.locator('[data-custom-sec="partner"] .cf-label').fill('NPWP');
await page.locator('[data-custom-sec="partner"] .cf-editor input[type=checkbox]').check();
await page.locator('[data-custom-sec="partner"] .cf-editor button:text("Done")').click();
ok('developer adds a field to a section (blank {x_npwp})', await page.locator('[data-custom-sec="partner"] .cf-field[data-tag="x_npwp"]').count() === 1);
await page.click('#addSection_loa');
ok('…and a whole new section', await page.locator('.custom-section').count() === 1);
await page.locator('.custom-section button:text("Remove section")').click({ noWaitAfter: true }).catch(() => {});
page.once('dialog', (d) => d.accept());
await page.locator('.custom-section button:text("Remove section")').click().catch(() => {});
await applyAll();
ok('added field is saved for everyone', (await api('/config')).body.customForm.fields.some((f) => f.tag === 'x_npwp' && f.required));
// template with the new blank
const tpl = new PizZip(fs.readFileSync('server/templates/loa_nonmonetary.docx'));
const xml = tpl.file('word/document.xml').asText();
tpl.file('word/document.xml', xml.replace('{partnerAddress}', '{partnerAddress} (NPWP {x_npwp})'));
fs.writeFileSync('/tmp/tpl_npwp.docx', tpl.generate({ type: 'nodebuffer' }));
const broken = new PizZip(fs.readFileSync('server/templates/loa_nonmonetary.docx'));
broken.file('word/document.xml', xml.replaceAll('{partnerAddress}', 'ALAMAT'));
fs.writeFileSync('/tmp/tpl_broken.docx', broken.generate({ type: 'nodebuffer' }));
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"]');
await page.setInputFiles('#tplFile_loa_nonmonetary', '/tmp/tpl_broken.docx');
await page.waitForSelector('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] .tpl-check');
const refusal = await page.textContent('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] .tpl-check');
ok('a template missing a blank is refused, naming it', /missing 1 blank.*\{partnerAddress\}/.test(refusal), refusal);
await page.setInputFiles('#tplFile_loa_nonmonetary', '/tmp/tpl_npwp.docx');
await page.waitForSelector('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] .tpl-check.ok');
await page.locator('#templatesCard').screenshot({ path: `${OUT}/v1100_templates.png` });
await applyAll();
const versions = (await api('/template-admin')).body.find((t) => t.name === 'loa_nonmonetary');
ok('the new template is in use, and the built-in one is kept', versions.active !== 'builtin' && versions.versions.length === 1);
await page.click('nav button[title="Letter of Agreement"]'); await page.waitForTimeout(300);
const noNpwp = await api('/loa', { form: (await page.evaluate(() => JSON.parse(localStorage.getItem('erbd.loaDraft')))), user: { dept: 'ER' } });
ok('the required added field blocks the LoA until filled', noNpwp.status === 400 && noNpwp.body.missing?.includes('custom.x_npwp'));
await page.locator('[data-tag="x_npwp"] input').fill('01.234.567.8-901.000');
const docx = await page.evaluate(async () => {
  const f = JSON.parse(localStorage.getItem('erbd.loaDraft'));
  const r = await fetch('/api/loa', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Nickname': 'Ben' }, body: JSON.stringify({ form: f, user: { dept: 'ER' } }) });
  return Array.from(new Uint8Array(await r.arrayBuffer()));
});
const out = new PizZip(Buffer.from(docx)).file('word/document.xml').asText();
ok('the LoA uses the uploaded template and fills the added blank', out.includes('(NPWP 01.234.567.8-901.000)'));
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] details');
await page.locator('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] summary').click();
await page.locator('#templatesCard .tpl-item[data-tpl="loa_nonmonetary"] .tpl-ver:has-text("Built-in") button').click();
await applyAll();
ok('one click (+ Apply) rolls back to the built-in template', (await api('/template-admin')).body.find((t) => t.name === 'loa_nonmonetary').active === 'builtin');

/* ---------- v1.14: IG Story is slim, BC Book (Infoblasting Tracker) ---------- */
await page.click('nav button[title="MKT Request"]');
ok('MKT Request opens on IG Story', await page.locator('#crKindStory.on').count() === 1);
ok('the IG Story page stays narrow (no preview)', (await page.locator('main').boundingBox()).width <= 1000);
await page.click('#crKindFeed');
ok('…the IG Feed page widens for the preview', (await page.locator('main').boundingBox()).width > 1200);
await page.click('#contentRequest .pv-hide');
ok('the IG Feed preview can be hidden', await page.locator('#contentRequest .split-preview').count() === 0 && (await page.locator('main').boundingBox()).width <= 1000);
await page.click('#contentRequest #showPreview');

await page.click('nav button[title="Infoblasting"]'); await page.waitForSelector('#bcWeeks .bc-wtab');
ok('BC Book: weeks side by side, this week shown', (await page.locator('.bc-wtab').count()) === 5 && (await page.locator('.bc-week').count()) === 1
  && (await page.getAttribute('.bc-wtab.on', 'data-week')) === '4');
ok('…each week says how many are booked', /2 booked/.test(await page.textContent('.bc-wtab[data-week="1"]')));
ok('BC Book shows what’s already in the tracker', (await page.locator('.bc-slot.taken').count()) === 13
  && (await page.locator('.bc-slot[data-slot="2026-12-19 17:00"]').textContent()) === 'ER - produktifkuy');
const tmColor = await page.locator('.bc-slot[data-slot="2026-12-13 16:00"]').evaluate((e) => getComputedStyle(e).borderLeftColor);
ok('…coloured by department (TM light blue, iGV → iCX blue)', tmColor === 'rgb(100, 181, 246)'
  && (await page.locator('.bc-slot[data-slot="2026-12-07 09:00"]').evaluate((e) => getComputedStyle(e).borderLeftColor)) === 'rgb(30, 136, 229)', tmColor);
ok('past hours can’t be booked', await page.locator('.bc-slot[data-slot="2026-12-02 10:00"]').isDisabled());
const longText = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
await page.locator('.bc-slot[data-slot="2026-12-30 10:00"]').click();
await page.waitForSelector('#bcDialog');
const dlg = await page.locator('#bcDialog').boundingBox(), vp = page.viewportSize();
ok('the booking box sits in the middle of the window', Math.abs(dlg.y + dlg.height / 2 - vp.height / 2) < 40, JSON.stringify(dlg));
ok('booking asks only for the event (name and department filled in)', /Ben/.test(await page.textContent('#bcDialog')) && /ER/.test(await page.textContent('#bcDialog')));
await page.screenshot({ path: `${OUT}/v1140_bcdialog.png` });
await page.fill('#bcEvent', longText); await page.click('#bcBookBtn'); await page.waitForSelector('#bcBooked');
const ib = google.tab(INFOBLAST, 'DECEMBER 26').cells;
const cell = ib.get('65,6');
ok('booked into the tracker as “Dept - Event (Name)”, in ER green', cell?.v === `ER - ${longText} (Ben)` && cell?.bg === '#43a047', JSON.stringify(cell));
await page.waitForSelector('#bcDialog', { state: 'detached' });
const shown = await page.locator('.bc-slot[data-slot="2026-12-30 10:00"] .bc-text').textContent();
ok('long events show 20 words at most', shown.split(/\s+/).length === 20 && shown.endsWith('…'), shown);
ib.set('66,6', { v: 'TM - someone else' });
const clash = await api('/infoblast', { date: '2026-12-30', time: '11:00', event: 'Mine', user: { name: 'Ben', dept: 'ER' } });
ok('a slot someone else filled is never overwritten', clash.status === 409 && ib.get('66,6').v === 'TM - someone else');
await page.click('#bcBook .btn:text("Refresh")'); await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/v1140_bcbook.png`, fullPage: true });

/* ---------- v1.18: MoM next steps: Drive (functional folders), pre-filled QC form, the MoM Tracker ---------- */
await page.click('nav button[title="Settings"]'); const devWasOn = await page.locator('#devSwitch').isChecked();
if (devWasOn) { await page.locator('#devSwitch').click({ force: true }); await page.waitForTimeout(500); }
await page.waitForTimeout(800); // let the app finish saving after the switch, then change the saved profile behind its back
for (let i = 0; i < 3; i++) {
  await page.evaluate((v) => { const u = JSON.parse(localStorage.getItem('erbd.user')); u.func = v; localStorage.setItem('erbd.user', JSON.stringify(u)); }, 'Public Relations'); await page.reload(); await page.waitForSelector('nav');
  await page.waitForTimeout(500);
  if ((await page.evaluate(() => JSON.parse(localStorage.getItem('erbd.user')).func)) === 'Public Relations') break;
}
await page.click('nav button[title="Minutes of Meeting"]'); await page.waitForSelector('[data-k="partner"]');
const mm = (k) => page.locator(`.dtabs[data-kind="mom"] [data-k="${k}"]`);
await mm('partner').fill('PT Pertamina Hall Prime');
await mm('meetingName').fill('AIESEC in UI x PT Pertamina Hall Prime Introduction Meeting');
await mm('start').fill('10:00'); await mm('end').fill('11:00'); await mm('building').fill('Pusgiwa UI');
const momRows = page.locator('.att-row:not(.ext-row):has(.a-chair)');
for (const [i, [n, r]] of [['Ben', 'Local Committee Vice President of External Relations'], ['Ana', 'Team Member of Public Relations'], ['Cici', 'Team Leader of Public Relations']].entries()) {
  await momRows.nth(i).locator('.a-name').fill(n); await momRows.nth(i).locator('.a-role').fill(r); }
await momRows.nth(0).locator('.a-chair').check(); await momRows.nth(1).locator('.a-note').check(); await momRows.nth(2).locator('.a-rep').check();
await page.locator('[data-sec="results"] .ex-add').first().click();
await page.setInputFiles('#proof', ['tools/proof.png']); await page.waitForTimeout(500);
await Promise.all([page.waitForEvent('download'), page.click('#momGo')]);
await page.waitForSelector('#momDocLink, #momDrive .msg', { timeout: 20000 }).catch(() => {}); 
const momDoc = google.drive.find((f) => f.name === '[MoM] AIESEC in UI x PT Pertamina Hall Prime Introduction Meeting' && f.mimeType === 'application/vnd.google-apps.document');
const momPdf = google.drive.find((f) => /^\[MoM\] AIESEC in UI x PT Pertamina Hall Prime Introduction Meeting\.pdf$/.test(f.name || ''));
const sem = Number(today.slice(5, 7)) >= 2 && Number(today.slice(5, 7)) <= 7 ? 'FEB-JUL' : 'AUG-JAN';
ok('MoM → a Google Doc in PR’s TEMPLATE folder (FGL can comment)', momDoc?.parents?.[0] === '#PRfolderTEST123/TEMPLATE' && momDoc?.sharing?.[1] === 'comment', JSON.stringify(momDoc && { p: momDoc.parents, s: momDoc.sharing }));
ok('…and a PDF in SEMESTER / Qn Signed PR / AIESEC in UI x Partner', momPdf?.path?.[0] === '#PRfolderTEST123' && momPdf.path[1] === sem && /^Q[12] Signed PR$/.test(momPdf.path[2]) && momPdf.path[3] === 'AIESEC in UI x PT Pertamina Hall Prime', JSON.stringify(momPdf?.path));
ok('…with the doc link to copy', await page.locator('#copyMomDoc').count() === 1 && /docs\.google\.com\/document/.test(await page.getAttribute('#momDocLink', 'href')));
const [qcPop] = await Promise.all([page.waitForEvent('popup'), page.click('#openQc')]);
await qcPop.waitForURL(/qcform/, { timeout: 15000 }).catch(() => {});
const qcUrl = new URL(qcPop.url());
ok('the QC form opens pre-filled (title, note taker, department, doc link)', qcUrl.searchParams.get('entry.2003') === 'AIESEC in UI x PT Pertamina Hall Prime Introduction Meeting'
  && qcUrl.searchParams.get('entry.2005') === 'Ana' && qcUrl.searchParams.get('entry.2002') === 'External Relations' && /docs\.google\.com\/document/.test(qcUrl.searchParams.get('entry.2006') || ''), qcPop.url());
await qcPop.close();
await page.waitForSelector('#momTracker .mt-row');
ok('MoM Tracker: the last 5 of my department, newest first, with status', (await page.inputValue('#momTrackerDept')) === 'ER' && await page.locator('#momTracker .mt-row').count() === 5
  && /Diskarpus MoM/.test(await page.locator('#momTracker .mt-row').first().textContent()) && /Waiting for review/.test(await page.locator('#momTracker .mt-row').first().textContent()));
ok('…approved ones say so', /Approved/.test(await page.textContent('#momTracker')));
await page.locator('#momTracker').screenshot({ path: `${OUT}/v1280_momtracker.png` });
ok('…then step 4: sign on Sign.com, the PDF/doc links again and the stamp', await page.locator('#momSteps > li').count() === 4 && await page.locator('#momSignCom').count() === 1
  && await page.locator('#momSignFiles a').count() >= 1 && await page.locator('#momStampCard').count() === 1);
await page.locator('#momTracker').screenshot({ path: `${OUT}/v1210_momtracker.png` });
await page.selectOption('#momTrackerDept', 'FGL'); await page.waitForTimeout(600);
ok('…and another department can be picked', !/Diskarpus MoM/.test(await page.textContent('#momTracker')) && await page.locator('#momTracker .mt-row').count() >= 1);
await page.locator('[data-sec="results"]').screenshot({ path: `${OUT}/v1180_momsteps.png` });
/* ---------- v1.19: ExRep, MedApp (+ press release requests), Collabs ---------- */
await api('/tracker-targets', { exrep: { '2026-11': 12 } }, 'PUT');
await page.click('nav button[title="External Representation"]'); await page.waitForSelector('#exrepView .tr-topbar .month-nav');
ok('ExRep: the month is picked at the top of the page, with ‹ › buttons', await page.locator('#exrepView .tr-topbar .month-nav .mn-prev').count() === 1 && await page.locator('#exrepView .tr-topbar select').count() === 0);
for (let k = 0; k < 6 && (await page.textContent('#exrepView .tr-topbar .mn-label')).trim() !== 'November 2026'; k++) { await page.click('#exrepView .tr-topbar .mn-prev'); await page.waitForTimeout(150); }
await page.waitForFunction(() => document.querySelectorAll('#exrepView .tr-card').length > 0, null, { timeout: 15000 });
const lbBox = await page.locator('#lb_exrep').boundingBox(), listBox = await page.locator('#exrepView .tr-list').boundingBox();
ok('…the leaderboard and the submissions side by side (as tall as each other), the form opens from “+ Add new ExRep”', Math.abs(lbBox.y - listBox.y) < 4 && listBox.x > lbBox.x + 100
  && Math.abs(lbBox.height - listBox.height) < 4 && await page.locator('#exrepView .tr-list #exNew').count() === 1, `${lbBox.height} vs ${listBox.height}`);
const ys = await Promise.all(['.lb-goal', '.lb-podium', '#cert_exrep', '#lbThanks_exrep'].map(async (q) => (await page.locator(`#lb_exrep ${q}`).boundingBox()).y));
ok('…leaderboard top to bottom: target, podium, certificate, thanks', ys.every((y, i) => !i || y > ys[i - 1]), JSON.stringify(ys));
ok('…target with what’s left, and valid/invalid counts as badges', /6 more to reach the target/.test(await page.textContent('#lb_exrep .lb-goal'))
  && await page.locator('#lb_exrep .cnt.valid').count() === 1 && /2\s*invalid/.test(await page.textContent('#lb_exrep .cnt.invalid')));
const lbText = (await page.textContent('#exrepView .lb-card')).replace(/\s+/g, ' ');
ok('ExRep: this month’s valid count against the target', /6 ?\/12/.test(lbText), lbText.slice(0, 120));
ok('…a top-3 podium of valid attendees', /Darryl/.test(await page.textContent('#exrepView .lb-podium')) && /Nadya/.test(await page.textContent('#exrepView .lb-podium')), await page.textContent('#exrepView .lb-podium'));
ok('…and a line of thanks', /Keep it up, Makara|Thank you/.test(await page.textContent('#lbThanks_exrep')));
ok('…with a certificate for the top person (most external representations, the month)', /Darryl/.test(await page.textContent('#cert_exrep')) && /Most external representations/i.test(await page.textContent('#cert_exrep')) && /November 2026/.test(await page.textContent('#cert_exrep')));
ok('…invalid ones counted too, also for the podium', /2 ?invalid/.test(lbText), lbText);
const clipped = await page.locator('#exrepView .tr-scroll').evaluate((el) => el.scrollHeight > el.clientHeight + 4);
ok('submissions: newest first, fading out at the leaderboard’s height', clipped && await page.locator('#exrepView .tr-entries:not(.fits)').count() === 1
  && /Invalid/.test(await page.textContent('#exrepView .tr-card.invalid .st-badge')) && await page.locator('#exrepView .tr-card').first().getAttribute('data-row') === '413');
ok('…invalid ones show national’s comment on that row', /Nadia NST: The proof doesn’t show the AIESEC logo/.test(await page.textContent('#exrepView .tr-card[data-row="412"]')),
  await page.textContent('#exrepView .tr-card[data-row="412"]'));
await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/v1220_exrep_top.png`, clip: { x: 0, y: 0, width: 1440, height: 1000 } });
await page.click('#exrepView .tr-more');
ok('…“show all” opens the rest, with NST’s note', await page.locator('#exrepView .tr-entries.open').count() === 1
  && /NST: Nice proof, AIESEC logo clearly shown/.test(await page.textContent('#exrepView .tr-card[data-row="407"]')) && (await page.textContent('#exrepView .tr-card[data-row="407"] .tr-by')).trim() === 'Ben');
ok('…no partner or attendee list on the cards', !/Oil Week SPE UI SC 2026/.test(await page.textContent('#exrepView .tr-card[data-row="407"]')));
await page.click('#compare_exrep');
await page.waitForSelector('#cmpSteps .cmp-step', { timeout: 15000 });
const cmpStepTxt = await page.textContent('#cmpLoading');
ok('compare: says which LC’s tab it’s checking, LC by LC', /Checking .+’s tab…|Opening the tracker…|Putting the ranking together…/.test(cmpStepTxt) && await page.locator('#cmpSteps .cmp-step').count() > 3, cmpStepTxt);
await page.waitForSelector('#compareDialog .pod');
const podTiles = await page.locator('#compareDialog .pod-col').evaluateAll((els) => els.map((e) => [e.className, e.querySelector('.pod-name').textContent.trim()]));
ok('…first place carries the Makara line mark; no bar explanation; ranks on deep purple', await page.locator('#compareDialog .pod-col.s1 .pod-mark').count() === 1
  && !/faint part/.test(await page.textContent('#compareDialog')) && /rgb\(/.test(await page.locator('#compareDialog .cmp-rank').first().evaluate((e) => getComputedStyle(e).backgroundImage)));
ok('…with a podium of the top 3 LCs (names, UI’s step gold)', podTiles.length === 3 && podTiles[1][1] === 'UNILA' && podTiles[0][1] === 'UI' && /us/.test(podTiles[0][0]), JSON.stringify(podTiles));
const cmpRows = await page.locator('#compareDialog .cmp-row').evaluateAll((els) => els.map((e) => [e.dataset.lc, e.classList.contains('us'), e.querySelector('.cmp-n').textContent]));
ok('“Compare with other LCs”: every LC’s month, UI marked, short names', cmpRows.length >= 20 && cmpRows.some((r) => r[0] === 'UI' && r[1] && r[2] === '6/8') && cmpRows.some((r) => r[0] === 'USU' && r[2] === '3/8') && cmpRows.some((r) => r[0] === 'UIN Jakarta'), JSON.stringify(cmpRows.slice(0, 5)));
await page.locator('#compareDialog').screenshot({ path: `${OUT}/v1240_compare.png` });
const navOk = await page.evaluate(() => { const b = document.querySelector('nav button[title="Media Appearance"]').getBoundingClientRect(); const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!el?.closest('nav'); });
ok('…the compare panel covers the page only: the tabs stay usable', navOk);
await page.click('nav button[title="Media Appearance"]'); await page.waitForTimeout(200);
ok('…and it’s hidden on other tabs', !(await page.locator('#compareDialog').isVisible()));
await page.click('nav button[title="External Representation"]'); await page.waitForSelector('#compareDialog', { state: 'visible' });
await page.click('.cmp-x'); await page.waitForSelector('#compareDialog', { state: 'detached' });
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('#exNew'); await page.waitForSelector('#exOverlay #exEvent');
await page.click('#exSend'); await page.waitForTimeout(700);
const ae = await page.evaluate(() => [document.activeElement?.id, document.activeElement?.className, document.querySelector('#exEvent').getBoundingClientRect().top, innerHeight]);
ok('pressing Send with blanks takes you to the first blank field', ae[0] === 'exEvent'
  && await page.evaluate(() => { const r = document.querySelector('#exEvent').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }), JSON.stringify(ae));
await page.screenshot({ path: `${OUT}/v1210_exrep.png`, fullPage: true });
await page.fill('#exEvent', 'Youth Leadership Summit'); await page.fill('#exDate', `${today.slice(0, 7)}-05`); await page.fill('#exPartner', 'Kemenpora');
await page.fill('#exAttendees', 'Ben (VP of ER), Tata (VP of BD)'); await page.selectOption('#exRep', 'Speaking Engagement'); await page.selectOption('#exAdv', 'Exchange Advocacy');
await page.fill('#exSummary', 'Ben spoke about youth leadership and exchange.'); await page.fill('#exLink', 'https://drive.google.com/proof-exrep');
await page.click('#exSend'); await page.waitForSelector('#exMsg');
const exCells = google.tab(GOOGLE_DEFAULTS.exrepUrl, 'AIESEC in UI').cells;
ok('an ExRep goes into the first empty row of its month, with the proof link', /Sent to the tracker/.test(await page.textContent('#exMsg')) && exCells.get('449,3')?.v === 'Youth Leadership Summit'
  && exCells.get('449,7')?.v === 'Speaking Engagement' && exCells.get('449,10')?.link === 'https://drive.google.com/proof-exrep', await page.textContent('#exMsg'));

await page.click('nav button[title="Media Appearance"]'); await page.click('#maNew'); await page.waitForSelector('#maPic');
await page.fill('#maPartner', 'GNFI'); await page.selectOption('#maFocus', 'Exchange-Based'); await page.selectOption('#maDetail', 'oGV'); await page.selectOption('#maType', 'Article');
await page.selectOption('#maPlatform', 'News Portal'); await page.fill('#maPublished', `${today.slice(0, 7)}-03`); await page.fill('#maLink', 'https://www.goodnewsfromindonesia.id/x');
await page.click('#maSend'); await page.waitForSelector('#maMsg');
const maCells = google.tab(GOOGLE_DEFAULTS.medappUrl, 'AIESEC in UI').cells;
ok('a MedApp goes into its month (PIC = me)', maCells.get('550,4')?.v === 'Ben' && maCells.get('550,7')?.v === 'Article' && maCells.get('550,11')?.link === 'https://www.goodnewsfromindonesia.id/x', await page.textContent('#maMsg'));
await page.click('#maPartPr'); await page.waitForSelector('.pr-slot[data-slot="GNFI"]');
ok('press release: national’s GNFI slot is there', /National/.test(await page.textContent('.pr-slot[data-slot="GNFI"]')));
await page.click('#prAddTile'); await page.fill('#prSlotMedia', 'Kompasiana'); await page.fill('#prSlotLine', 'benfarrel'); await page.click('#prSlotAdd');
await page.waitForSelector('.pr-slot[data-slot="Kompasiana"]');
ok('…anyone can add a slot; they’re its PIC (type and PIC laid out, no dots)', /Type\s*Press Release\s*PIC\s*Ben\s*LINE: benfarrel/.test(await page.textContent('.pr-slot[data-slot="Kompasiana"] .pr-meta')));
await page.waitForFunction(() => /Added the Kompasiana slot/.test(document.querySelector('#prSlotHistory')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
ok('media slots keep a list of changes at the bottom', /Ben\s*(dev)?\s*Added the Kompasiana slot/.test(await page.textContent("#prSlotHistory")), await page.textContent('#prSlotHistory'));
ok('…unlimited slots carry a corner banner', /Unlimited/.test(await page.textContent('.pr-slot[data-slot="Kompasiana"] .pr-ribbon')));
await page.fill('#prSlotMedia', 'Kumparan'); await page.selectOption('#prSlotQuota', 'month'); await page.fill('#prSlotQuotaN', '1'); await page.click('#prSlotAdd');
await page.waitForSelector('.pr-slot[data-slot="Kumparan"]');
ok('…or 1× a month', /1× a month/.test(await page.textContent('.pr-slot[data-slot="Kumparan"] .pr-ribbon')) && /0 of 1 used this month/.test(await page.textContent('.pr-slot[data-slot="Kumparan"]')));
await page.locator('.pr-slot[data-slot="Kompasiana"] .pr-logo input').setInputFiles('tools/logo-test.png');
await page.waitForSelector('.pr-slot[data-slot="Kompasiana"] .pr-logo img');
ok('…anyone can give a slot a logo', await page.locator('.pr-slot[data-slot="Kompasiana"] .pr-logo img').count() === 1);
ok('national slots wear a proper badge (National | AIDN)', (await page.textContent('.pr-slot[data-slot="GNFI"] .nat-badge')).replace(/\s+/g, '') === 'NationalAIDN');
await page.click('.pr-slot[data-slot="Kumparan"] .pr-wand'); await page.waitForSelector('#prBgDialog #ltFile', { state: 'attached' });
await page.setInputFiles('#prBgDialog #ltFile', 'tools/logo-test.png'); await page.waitForSelector('#prBgDialog #ltResult');
await page.click('#prBgDialog [data-use="slot"]'); await page.waitForSelector('#prBgDialog', { state: 'detached' });
await page.waitForSelector('.pr-slot[data-slot="Kumparan"] .pr-logo img');
ok('…the background remover gives a slot its logo', await page.locator('.pr-slot[data-slot="Kumparan"] .pr-logo img').count() === 1);
await page.fill('#prSlotMedia', 'Tempo'); await page.selectOption('#prSlotQuota', 'unlimited'); await page.fill('#prSlotUntil', `${today.slice(0, 7)}-28`); await page.click('#prSlotAdd');
await page.waitForSelector('.pr-slot[data-slot="Tempo"]');
ok('…a slot in its last month turns red', await page.locator('.pr-slot.ending[data-slot="Tempo"]').count() === 1 && /Contract ends soon/.test(await page.textContent('.pr-slot[data-slot="Tempo"]'))
  && await page.locator('.pr-slot.ending[data-slot="Kompasiana"]').count() === 0);
await page.click('.pr-slot[data-slot="GNFI"]');
await page.fill('#prTitle', 'AIESEC in UI Ajak Pemuda Depok Peduli Lingkungan');
await page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.id = 'ldTest'; b.textContent = 'Loading…'; document.querySelector('#app > main').appendChild(b); });
await page.waitForTimeout(1500);
const ldPct = await page.getAttribute('#ldTest', 'data-pct'); await page.locator('#ldTest').scrollIntoViewIfNeeded(); await page.locator('#ldTest').screenshot({ path: `${OUT}/v1230_loading.png` });
await page.evaluate(() => { document.querySelector('#ldTest').textContent = 'Done'; }); await page.waitForTimeout(250);
const ldDone = await page.getAttribute('#ldTest', 'data-pct');
await page.evaluate(() => document.querySelector('#ldTest').remove());
const ldSeen = /^\d+%$/.test(ldPct || '') && parseInt(ldPct, 10) > 10 && parseInt(ldPct, 10) < 100 && ldDone === '100%';
ok('loading shows a filling tank with a percentage', ldSeen); await page.fill('#prPlace', 'Depok'); await page.fill('#prEventDay', `${today.slice(0, 7)}-01`);
await page.fill('#prLead', 'AIESEC in Universitas Indonesia mengadakan aksi bersih sungai bersama pemuda Depok.');
await page.click('#prBody'); await page.keyboard.press('Tab'); await page.keyboard.type('Pemuda Depok datang sejak pagi.');
ok('Tab in the body indents the paragraph', (await page.inputValue('#prBody')).startsWith('\tPemuda'));
await page.keyboard.press('Enter'); await page.keyboard.type('1. Membersihkan sungai'); await page.keyboard.press('Enter');
ok('…“1. ” then Enter continues the numbering', /1\. Membersihkan sungai\n2\. $/.test(await page.inputValue('#prBody')), JSON.stringify(await page.inputValue('#prBody')));
await page.keyboard.type('Menanam pohon'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
ok('…and Enter on an empty item ends the list', /2\. Menanam pohon\n$/.test(await page.inputValue('#prBody')), JSON.stringify(await page.inputValue('#prBody')));
await page.keyboard.type('Kegiatan dimulai pukul 08.00.');
await page.click('#prSpacing');
ok('…the space after paragraphs can be removed (and added back)', /Add space after paragraph/.test(await page.textContent('#prSpacing')));
await page.locator('#prQuotes .pr-qtext').first().fill('Kami ingin pemuda ikut menjaga lingkungan.');
await page.locator('#prQuotes .pr-qwho').first().fill('Ben'); await page.locator('#prQuotes .pr-qrole').first().fill('VP of External Relations');
const qy = await page.evaluate(() => ['#prLead', '#prBlocks', '#prQuotes'].map((q) => document.querySelector(q).getBoundingClientRect().y));
ok('…order: opening, body (text/photos), then quotes from stakeholders', qy[0] < qy[1] && qy[1] < qy[2], JSON.stringify(qy));
await page.setInputFiles('#prImage', 'tools/proof.png'); await page.waitForSelector('.pr-photo');
await page.click('#prBlocks .pr-block.img + .pr-ins .pr-add-btn:has-text("+ Text")');
await page.locator('#prBlocks .pr-block.text textarea').nth(1).fill('Kegiatan ini diikuti 80 peserta.');
await page.locator('#prBlocks .pr-ins .pr-image').last().setInputFiles('tools/proof.png');
await page.waitForFunction(() => document.querySelectorAll('#prBlocks .pr-block.img').length === 2);
const blockOrder = await page.locator('#prBlocks > .pr-block').evaluateAll((els) => els.map((e) => (e.classList.contains('img') ? 'img' : 'text')));
ok('text and photos in any order (text, photo, text, photo)', blockOrder.join(',') === 'text,img,text,img', blockOrder.join(','));
await page.locator('.pr-photo input').first().fill('Peserta membersihkan sungai');
await page.locator('.pr-photo .x').last().click();
await page.fill('#prPhoto', 'https://drive.google.com/photo');
await page.waitForSelector('#prPreview .pr-pv-page section', { timeout: 20000 });
ok('the release has a live preview beside it', /Siaran Pers/.test(await page.textContent('#prPreview')) && await page.locator('#prPreview .pr-pv-page img').count() >= 1);
await page.waitForTimeout(400);
const prZoom = await page.locator('#prPreview .docx-wrapper').evaluate((e) => Number(e.style.zoom) || 0);
ok('…the preview page fills the panel’s width (like the LoA’s)', prZoom > 0.62, String(prZoom));
await page.locator('#prPreview').screenshot({ path: `${OUT}/v1300_pr_preview.png` });
await page.click('.pr-slot[data-slot="Kompasiana"]');
await page.waitForFunction(() => { const t = document.querySelector('#prPreview')?.textContent || ''; return /Peduli Lingkungan/.test(t) && !/Tentang Kami/.test(t); }, null, { timeout: 15000 }).catch(() => {});
const plainPv = await page.textContent('#prPreview');
ok('…a non-national slot: just the release on the letterhead (no Deskripsi Singkat / Tentang Kami), fewer fields', !/Tentang Kami|Deskripsi Singkat|Siaran Pers/.test(plainPv) && /Peduli Lingkungan/.test(plainPv) && await page.locator('#prSummary').count() === 0);
await page.click('.pr-slot[data-slot="GNFI"]'); await page.waitForSelector('#prSummary'); await page.fill('#prSummary', 'Aksi bersih sungai AIESEC in UI bersama pemuda Depok.');
await page.fill('#prContactEmail', 'pr@aiesec.net'); await page.fill('#prDeadline', `${today.slice(0, 7)}-28`); await page.fill('#prEmail', 'ben@aiesec.net');
const [prDl] = await Promise.all([page.waitForEvent('download'), page.click('#prDownload')]);
await prDl.saveAs(`${OUT}/press_release.docx`);
const prText = execFileSync('python3', ['-c', 'import docx,sys; d=docx.Document(sys.argv[1]); print("\\n".join([p.text for p in d.sections[0].header.paragraphs]+[p.text for p in d.paragraphs]))', `${OUT}/press_release.docx`]).toString();
const prXml = execFileSync('unzip', ['-p', `${OUT}/press_release.docx`, 'word/document.xml']).toString();
ok('…indent, numbering, no space after paragraphs, and the quote after the body', /w:firstLine="567"\/><\/w:pPr>[^]*?Pemuda Depok datang/.test(prXml) && /1\. Membersihkan sungai/.test(prText) && /\n2\. Menanam pohon\nKegiatan dimulai pukul 08\.00\./.test(prText.replace(/\n+/g, '\n'))
  && /w:after="0"[^]*Pemuda Depok/.test(prXml) && /Kegiatan ini diikuti 80 peserta\.\n“Kami ingin pemuda ikut menjaga lingkungan,” ujar Ben, VP of External Relations\./.test(prText.replace(/\n+/g, '\n')), prText.slice(0, 900));
ok('…the photo and its caption are in the document, between the paragraphs', /Peserta membersihkan sungai\nKegiatan ini/.test(prText.replace(/\n+/g, '\n')) && execFileSync('unzip', ['-l', `${OUT}/press_release.docx`]).toString().includes('prphoto1.jpeg'));
ok('the release is on the letterhead, in national’s format', /AIESEC in Universitas Indonesia/.test(prText) && /Siaran Pers: Untuk Segera Dimuat/.test(prText)
  && /AIESEC in UI Ajak Pemuda Depok Peduli Lingkungan/.test(prText) && /Depok, \d+ \w+ \d{4} - AIESEC in Universitas Indonesia mengadakan/.test(prText) && /Tentang Kami/.test(prText) && /END\./.test(prText), prText.slice(0, 400));
await page.click('#prSend'); await page.waitForSelector('#prDone', { timeout: 20000 }).catch(() => {});
const prDoc = google.drive.find((f) => f.name === '[Press Release] AIESEC in UI Ajak Pemuda Depok Peduli Lingkungan' && f.mimeType === 'application/vnd.google-apps.document');
const prCells = google.tab(GOOGLE_DEFAULTS.medappUrl, 'Press Release Request').cells;
const prRow = [...prCells.entries()].find(([k, v]) => k.endsWith(',8') && v.v === 'AIESEC in UI' && prCells.get(`${k.split(',')[0]},7`)?.v === 'ben@aiesec.net');
ok('sending: a Google Doc (editors can edit) + a row in national’s Press Release Request tab', prDoc?.sharing?.[1] === 'edit' && !!prRow
  && prCells.get(`${prRow?.[0].split(',')[0]},10`)?.v === 'Ready to Check' && prCells.get(`${prRow?.[0].split(',')[0]},6`)?.v === 'GNFI', `${await page.textContent('#prMsg').catch(() => '')} ${JSON.stringify(prRow)}`);
ok('…and a message to Kak Kikur to confirm, with LINE', /Hi Kak Kikur/.test(await page.inputValue('#prLine').catch(() => '')) && /line\.me/.test(await page.getAttribute('#prDone a.btn.ghost', 'href').catch(() => '')));
await page.screenshot({ path: `${OUT}/v1210_pr.png`, fullPage: true });
const prTabs = await page.locator('.dtabs[data-kind="pr"] .dtab').count();
await page.click('.dtabs[data-kind="pr"] .dtab-add'); await page.waitForTimeout(300);
ok('press release drafts in tabs (+ adds one, with its own slot)', await page.locator('.dtabs[data-kind="pr"] .dtab').count() === prTabs + 1 && await page.locator('.pr-slot.on').count() === 0
  && /AIESEC in UI Ajak Pemuda/.test(await page.textContent('.dtabs[data-kind="pr"] .dtab:first-child')));
await page.click('.pr-slot[data-slot="Kompasiana"]'); await page.click('.dtabs[data-kind="pr"] .dtab:first-child'); await page.waitForTimeout(200);
ok('…each tab keeps its own slot', await page.locator('.pr-slot.on[data-slot="GNFI"]').count() === 1);
ok('draft tabs never scroll up and down', await page.locator('.dtabs[data-kind="pr"] .dtab-strip').evaluate((e) => e.scrollHeight <= e.clientHeight && /^(hidden|clip)$/.test(getComputedStyle(e).overflowY)));

await page.locator('[data-sec="pr-slots"]').screenshot({ path: `${OUT}/v1220_slots.png` });
await page.locator('[data-sec="pr-requests"]').screenshot({ path: `${OUT}/v1220_requests.png` });
await page.locator('#prBlocks').screenshot({ path: `${OUT}/v1220_blocks.png` });
await page.click('nav button[title="Collabs"]'); await page.click('#coNew'); await page.waitForSelector('#coPartner');
await page.fill('#coPartner', 'PT Pertamina Hall Prime'); await page.waitForTimeout(800);
ok('Collabs: partners come from the Partner Database', await page.locator('#collabPartners option').count() > 3);
await page.click('#coOverlay .chip-pick:has-text("oGV")');
await page.selectOption('#coFocus', 'Exchange'); await page.selectOption('#coCategory', 'Event Collaboration');
await page.fill('#coExplain', 'Pertamina Hall Prime hosted our Global Village booth.'); await page.fill('#coDate', `${today.slice(0, 7)}-04`); await page.fill('#coLink', 'https://drive.google.com/collab');
await page.click('#coSend'); await page.waitForSelector('#coMsg');
const coCells = google.tab(GOOGLE_DEFAULTS.essmUrl, GOOGLE_DEFAULTS.collabTab).cells;
ok('…written into ESSM’s 1.4 tab in its month (date as DD/MM/YY)', coCells.get('587,3')?.v === 'PT Pertamina Hall Prime' && coCells.get('587,7')?.v === 'Event Collaboration'
  && coCells.get('587,9')?.v === `04/${today.slice(5, 7)}/${today.slice(2, 4)}` && coCells.get('587,10')?.link === 'https://drive.google.com/collab', `${await page.textContent('#coMsg')} ${JSON.stringify([coCells.get('587,3'), coCells.get('587,9')])}`);
await page.waitForSelector('#collabView .tr-card', { timeout: 15000 }).catch(() => {});
ok('…and listed with this month’s recap and a leaderboard', /1\s*exchange/i.test(await page.textContent('#lb_collab #lbSplit')) && /PT Pertamina Hall Prime/.test(await page.textContent('#lb_collab')));
await page.locator('#lb_collab').screenshot({ path: `${OUT}/v1220_collab.png` });
ok('Collabs: no certificate, a nudge toward more collabs', await page.locator('#cert_collab').count() === 0 && /more initiative|next collab|reaching out/i.test(await page.textContent('#lbThanks_collab')), await page.textContent('#lbThanks_collab'));
ok('Collabs: project support buttons in their colours (picked = full colour)', await page.locator('#coOverlay .chip-pick.supc').count() > 5
  && /--c:\s*#e6654b/i.test(await page.getAttribute('#coOverlay .chip-pick.supc:has-text("oGV")', 'style')));
ok('Collabs: project support buttons without coloured dots', await page.locator('#coOverlay .chip-pick.sup').count() === 0);

/* ---------- v1.27 ---------- */
// trackers: Open the tracker | refresh icon | month on the right
await page.click('nav button[title="External Representation"]'); await page.waitForSelector('#exrepView .tr-topbar .tr-month');
const topOrder = await page.locator('#exrepView .tr-topbar .tr-month > *').evaluateAll((els) => els.map((e) => (e.matches('a') ? 'open' : e.classList.contains('tr-refresh') ? 'refresh' : e.classList.contains('month-nav') ? 'month' : e.className)));
ok('tracker top bar: Open the tracker | refresh (icon) | month', topOrder.join(',') === 'open,refresh,month' && (await page.textContent('#exrepView .tr-refresh')).trim() === '', topOrder.join(','));
// proof photo → Drive → link
if (!(await page.locator('#exOverlay').count())) await page.click('#exNew');
await page.setInputFiles('#exLinkFile', 'tools/proof.png');
await page.waitForFunction(() => /drive\.google\.com\/file/.test(document.querySelector('#exLink')?.value || ''), null, { timeout: 15000 }).catch(() => {});
const proofFile = google.drive.find((x) => /^ExRep /.test(x.name || '') || /ExRep \d{4}-\d{2}/.test((x.path || []).join('/')));
ok('ExRep proof: a dropped photo is saved in the proof folder (by month) and its link fills the field', /drive\.google\.com\/file/.test(await page.inputValue('#exLink')) && !!proofFile,
  JSON.stringify(google.drive.slice(-1).map((x) => [x.name, x.path])));
await page.locator('[data-sec="exrep-form"] .proof-row').screenshot({ path: `${OUT}/v1270_proof.png` });
ok('ExRep proof: a highlighted note asks for an AIESEC attribute (lanyard, jacket, logo)', /AIESEC attribute/.test(await page.textContent('#exAttrNote')) && /lanyard/.test(await page.textContent('#exAttrNote')));
// MedApp: Instagram's tagged posts beside the form
const igStub = http.createServer((req, res) => { res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ data: [{ id: '1', permalink: 'https://www.instagram.com/p/AAA/', media_type: 'IMAGE', media_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', username: 'kompascom', timestamp: '2026-12-20T03:00:00+0000', caption: 'Thanks AIESEC in UI' },
    { id: '2', permalink: 'https://www.instagram.com/p/BBB/', media_type: 'IMAGE', media_url: '', username: 'gnfi', timestamp: '2026-12-18T03:00:00+0000', caption: '' }] })); }).listen(4998);
ok('Instagram settings: the token is kept on the server only', (await api('/instagram/settings', { handle: 'besignificant.ui', userId: '178414', token: 'secret-token' }, 'PUT')).body.hasToken === true
  && !JSON.stringify((await api('/instagram/settings')).body).includes('secret-token'));
ok('MedApp: potential media appearances are hidden until a developer shows them', (await api('/config')).body.igMentionsShow === false);
await api('/instagram/show', { show: true }, 'PUT'); await page.reload(); await page.waitForSelector('nav');
await page.click('nav button[title="Media Appearance"]'); await page.click('#maPartMedapp');
await page.waitForSelector('#igMentions .ig-post', { timeout: 15000 }).catch(() => {});
ok('MedApp: potential media appearances (posts tagging @besignificant.ui) below the leaderboard', await page.evaluate(() => document.querySelector('#igMentions').getBoundingClientRect().top > document.querySelector('#lb_medapp').getBoundingClientRect().bottom - 1) && await page.locator('#igMentions .ig-post').count() === 2 && /@besignificant\.ui/.test(await page.textContent('#igMentions')));
await page.click('#igMentions .ig-post:first-child .ig-btn.use');
ok('…“Use” fills the link, partner and date', (await page.inputValue('#maLink')) === 'https://www.instagram.com/p/AAA/' && /kompascom/.test(await page.inputValue('#maPartner')) && (await page.inputValue('#maPublished')) === '2026-12-20');
await page.locator('[data-sec="medapp-form"]').screenshot({ path: `${OUT}/v1270_medapp.png` });
igStub.close();
// media slots: anyone edits a slot; banner colours
await page.click('#maPartPr'); await page.waitForSelector('.pr-slot[data-slot="Kompasiana"]');
await page.click('.pr-slot[data-slot="Kompasiana"] .pr-edit'); await page.waitForSelector('#prAdd');
await page.fill('#prSlotMedia', 'Kompasiana Plus'); await page.click('#prSlotAdd');
await page.waitForSelector('.pr-slot[data-slot="Kompasiana Plus"]');
ok('media slots: anyone can edit a slot’s details (and it’s in the changes)', await page.locator('.pr-slot[data-slot="Kompasiana Plus"]').count() === 1
  && /Edited Kompasiana Plus \(name\)/.test(await page.textContent('#prSlotHistory')));
const ribbon = await page.locator('.pr-slot[data-slot="GNFI"] .pr-ribbon span').evaluate((e) => [getComputedStyle(e).fontStyle, getComputedStyle(e).backgroundImage]);
ok('…unlimited banners are gold and italic', ribbon[0] === 'italic' && /246, 196, 69|f6c445/i.test(ribbon[1]), ribbon.join(' | '));
ok('…the PIC’s LINE sits in its own card, “LINE: …”', /^LINE: benfarrel$/.test((await page.textContent('.pr-slot[data-slot="Kompasiana Plus"] .pr-line-row .pr-line')).trim()));
const natH = await page.locator('.pr-slot[data-slot="GNFI"] .nat-badge').evaluate((e) => e.getBoundingClientRect().height);
ok('…the national badge keeps its size when another slot is taller', natH <= 28, String(natH));
await page.locator('[data-sec="pr-slots"]').screenshot({ path: `${OUT}/v1270_slots.png` });
// support requests
ok('developers set who gets support e-mails, by team (NM, PR, Outreach, SBG)', (await api('/support/team', { NM: [{ name: 'Ana', email: 'ana@aiesec.net' }, { name: 'Budi', email: 'budi@aiesec.net' }], OR: [{ name: 'Budi', email: 'budi@aiesec.net' }], SBG: [{ name: 'Citra', email: 'citra@aiesec.net' }] }, 'PUT')).body.NM.length === 2);
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#supportTeam #stTplSave');
await page.setInputFiles('#stTplFile', { name: 'ToR template.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
await page.fill('#stTplLink', 'https://docs.google.com/document/d/tortemplate'); await page.click('#stTplSave');
await page.waitForFunction(() => /Saved/.test(document.querySelector('#supportTeam')?.textContent || ''));
ok('…the e-mail is editable, with a live preview', /Hi Ana!\n\nIt’s Ben \(LINE: ben\.er\)\. OC LeadSeries is in need of/.test(await page.textContent('#stMailPreview')));
const mailsBefore = google.mails.length;
const navTitles = await page.locator('nav button').evaluateAll((els) => els.map((e) => e.title));
ok('tabs: Infoblasting after Partner Database, then MKT Request; “External Representation” and “Media Appearance” without “Tracker”', navTitles.indexOf('Infoblasting') === navTitles.indexOf('Partner Database') + 1 && navTitles.indexOf('MKT Request') === navTitles.indexOf('Infoblasting') + 1 && navTitles.includes('External Representation') && navTitles.includes('Media Appearance'), navTitles.join(' | '));
await page.click('nav button[title="Product Support"]'); await page.waitForSelector('#supportView');
// physical marketing opportunities, beside the support requests
const hdr = (await page.request.get(new URL('/', page.url()).href)).headers();
const apiHdr = (await page.request.get(new URL('/api/health', page.url()).href)).headers();
ok('security headers: no framing by other sites, scripts only from the site, no sniffing', /frame-ancestors 'none'/.test(hdr['content-security-policy'] || '') && /script-src 'self'/.test(hdr['content-security-policy'] || '') && hdr['x-frame-options'] === 'DENY' && apiHdr['x-content-type-options'] === 'nosniff' && !!hdr['referrer-policy'], JSON.stringify(hdr).slice(0, 300));
ok('FO/OC Support: Physical Marketing Opportunities (left) and support requests (right)', await page.locator('.sup-cols > #physmar:first-child').count() === 1 && await page.locator('.sup-cols > [data-sec="support-list"]:last-child').count() === 1);
await page.click('#pmAdd'); await page.waitForSelector('#pmAddForm');
await page.click('#pmSave');
ok('physmar: says what’s missing', /the event name/.test(await page.textContent('#pmMissing')) && /e-mail/.test(await page.textContent('#pmMissing')));
await page.click('#pmKind [data-k="general"]');
await page.fill('#pmPicEmail', 'ben@aiesec.net'); await page.fill('#pmEvent', 'Career Fair FTUI'); await page.fill('#pmOrganizer', 'BEM FTUI'); await page.fill('#pmLocPlace', 'FT UI'); await page.fill('#pmLocBuilding', 'Gedung S'); await page.fill('#pmLocFloor', 'Lobby'); await page.fill('#pmLocCity', 'Depok');
await page.click('#pmFacs ~ .pm-fac-ideas button:text("+ Table")'); await page.fill('#pmFacQty', '2'); await page.click('#pmFacAdd');
await page.click('.pm-fac-ideas button:text("+ Power outlet")');
await page.fill('#pmFacName', 'Proper booth'); await page.click('#pmFacAdd');
ok('facilities: added one by one, with or without a number; “Anything else” under them', (await page.locator('#pmFacs .pm-fac-chip').allTextContents()).map((t) => t.replace(/×\s*$/, '').trim()).join('|') === '2 × Table|Power outlet|Proper booth' && await page.locator('#pmFacOther').count() === 1);
await page.click('#pmKindAdd'); await page.fill('#pmKindNew', 'Info session series'); await page.click('#pmKindSave');
await page.waitForSelector('#pmKind button[data-k="Info session series"]', { timeout: 5000 }).catch(() => {});
const kindBtns = await page.locator('#pmKind button').evaluateAll((els) => els.map((e) => e.dataset.k + (e.classList.contains('on') ? '*' : '')));
const kindGap = await page.locator('#pmKind').evaluate((e) => [e.getBoundingClientRect().right - e.querySelector('#pmKindAdd').getBoundingClientRect().right, e.getBoundingClientRect().width, e.parentElement.getBoundingClientRect().width]);
ok('anyone can add a new kind of opportunity; the kinds end where the options end', kindBtns.includes('Info session series*') && kindGap[0] < 16 && kindGap[1] < kindGap[2] - 40, JSON.stringify([kindGap, kindBtns]));
await page.click('#pmKind [data-k="general"]');
const yr = new Date().getFullYear() + 1;
await page.fill('#pmFrom0', `${yr}-03-14`); await page.fill('#pmTo0', `${yr}-06-26`); await page.fill('#pmTime0', '09.00–15.00');
await page.click('#pmAddDate'); await page.fill('#pmFrom1', `${yr}-08-30`); await page.fill('#pmTo1', `${yr}-09-30`);
await page.fill('#pmSlots', '3'); await page.fill('#pmAudMin', '100'); await page.fill('#pmAudMax', '200');
await page.click('#pmSegs button:text("Faculty / major students")'); await page.fill('#pmFaculty', 'Electrical Engineering, UI');
await page.fill('#pmNote', 'Teknik students looking for career opportunities, especially in the electrical field');
await page.locator('#pmAddForm').screenshot({ path: `${OUT}/v1310_physmar_add.png` });
await page.click('#pmSave'); await page.waitForSelector('#pmAddForm', { state: 'detached' });
ok('…an ER member adds a general opportunity with two periods and 3 slots', /Career Fair FTUI/.test(await page.textContent('#pmList')) && /3 of 3 left/.test(await page.textContent('#pmList')));
const pmRows = await page.locator('#pmList .pm-item').first().locator('.pm-loc, .pm-row i').allTextContents();
ok('…its card reads: location, segment, audience, event, partner, (when), PIC', pmRows.join('|') === 'FT UI, Gedung S, Lobby, Depok|Segment|Audience|Event|Partner|When|PIC', pmRows.join('|'));
// the calendar: swipe to March next year, click an open day to book it
const curYm = await page.textContent('#pmCalTitle');
const box = await page.locator('#pmCal').boundingBox();
await page.mouse.move(box.x + box.width * 0.8, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.2, box.y + 60, { steps: 5 }); await page.mouse.up();
ok('calendar: swiping moves to the next month', (await page.textContent('#pmCalTitle')) !== curYm);
for (let k = 0; k < 24 && !(await page.textContent('#pmCalTitle')).startsWith(`March ${yr}`); k++) await page.click('#pmCal .pm-cal-head button[aria-label="Next month"]');
ok('…days in the opportunity’s period are open', await page.locator(`#pmCal .pm-day.open[data-day="${yr}-03-20"]`).count() === 1 && await page.locator(`#pmCal .pm-day.open[data-day="${yr}-03-10"]`).count() === 0);
await page.click(`#pmCal .pm-day[data-day="${yr}-03-20"]`); await page.waitForSelector('#pmBookForm');
ok('…clicking one opens the booking with that opportunity and day', (await page.inputValue('#pmBookOpp')) !== '' && (await page.inputValue('#pmBkDay0')) === `${yr}-03-20`);
await page.click('#pmBookForm .sd-close');
const mailsPm = google.mails.length;
await page.click('#pmBook'); await page.waitForSelector('#pmBookForm');
await page.click('#pmBookSend');
ok('booking: says what’s missing', /which project/.test(await page.textContent('#pmBkMissing')) && /manpower/.test(await page.textContent('#pmBkMissing')));
await page.click('#pmProjects [data-p="iGV"]'); await page.click('#pmProjects [data-p="Join AIESEC"]');
ok('project buttons are coloured all over (no dot)', await page.locator('#pmProjects .pm-proj i').count() === 0 && /26, 35, 126/.test(await page.locator('#pmProjects [data-p="LV"]').evaluate((e) => getComputedStyle(e).backgroundColor)));
await page.fill('#pmBkDay1', `${yr}-09-02`);
await page.fill('#pmManpower', '3 people for the booth'); await page.fill('#pmMaterials', 'X-banner, 100 flyers'); await page.fill('#pmNotes', 'Aim: 50 sign-ups');
await page.locator('#pmBookForm').screenshot({ path: `${OUT}/v1310_physmar_book.png` });
await page.click('#pmBookSend'); await page.waitForSelector('#pmBooked');
const pmMail = google.mails.slice(mailsPm);
ok('…booking e-mails the PIC, and gives a ready message for them', pmMail.length === 1 && pmMail[0].to === 'ben@aiesec.net' && /booked Career Fair FTUI/.test(pmMail[0].subject)
  && /^Hi Ben! It’s Ben from ER\.\nI’ve booked Career Fair FTUI \(BEM FTUI\) at FT UI, Gedung S, Lobby, Depok on 2 Sept? \d{4} for iGV, Join AIESEC\./.test(await page.textContent('#pmMsg')), JSON.stringify([pmMail.map((m) => m.subject), await page.textContent('#pmMsg')]));
ok('…the ready message uses the Apple system font', /apple-system/.test(await page.locator('#pmMsg').evaluate((e) => getComputedStyle(e).fontFamily)));
await page.click('#pmBookForm .sd-foot .btn.ghost');
ok('…and the list shows the booking with the department chip and the days left', /2 of 3 left/.test(await page.textContent('#pmList')) && /days left/.test(await page.textContent('#pmList .pm-bk')) && await page.locator('#pmList .pm-bk .bc-chip').count() === 1
  && await page.locator(`#pmCal .pm-day[data-day="${yr}-03-20"]`).count() === 1);
await page.locator('.sup-cols').screenshot({ path: `${OUT}/v1310_fooc.png` });
await page.click('#pmList .pm-item'); await page.waitForSelector('#pmDetail');
ok('…its detail: location first, then segment, audience, event, partner, PIC; dates; bookings', (await page.textContent('#pmDetailLoc')) === 'FT UI, Gedung S, Lobby, Depok' && /2 × Table, Power outlet, Proper booth/.test(await page.textContent('#pmDetail')) && /Booker\s*Ben \(ER\)/.test(await page.textContent('#pmDetail .pm-bkdl')) && /14 Mar \d{4} – 26 Jun \d{4}, 09\.00–15\.00/.test(await page.textContent('#pmDetail')) && /Electrical Engineering, UI students/.test(await page.textContent('#pmDetail')) && await page.locator('#pmDetail .pm-bkrow').count() === 1);
await page.locator('#pmDetail').screenshot({ path: `${OUT}/v1310_physmar_detail.png` });
await page.click('#pmDetail .sd-close');
await page.click('#supNew'); await page.waitForSelector('#supportForm');
await page.click('#supSend'); await page.waitForSelector('#supMissing');
ok('support request: says what’s still needed', /what you need/.test(await page.textContent('#supMissing')));
const deptOpts = await page.locator('#supDept option').allTextContents();
ok('…EB above FGL, and each OC project listed', deptOpts.indexOf('EB') + 1 === deptOpts.indexOf('FGL') && ['OC Incoming Global Volunteer (Summer)', 'OC AIESEC Future Leaders (Winter)', 'OC LeadSeries', 'OC Join AIESEC', 'OC Global Village Winter'].every((o) => deptOpts.includes(o)), deptOpts.join(' | '));
ok('…each kind of support has an icon, and it’s just “Agenda”', await page.locator('#supTypes .sup-tpick svg.sico').count() === 7 && (await page.textContent('#supTypes [data-type="agenda"]')).trim() === 'Agenda');
await page.selectOption('#supDept', 'OC:LeadSeries'); await page.click('#supTypes [data-type="transport"]');
await page.fill('#supPeople', '12'); await page.fill('#supFrom', 'FT UI, Depok'); await page.fill('#supTo', 'Kebun Raya Bogor');
await page.fill('#supPartner', 'Teh Botol Sosro'); await page.fill('#supNeeded', '2027-01-10');
const yOf = async (sel) => Math.round((await page.locator(sel).boundingBox()).y);
ok('…transportation: From and To on one line; target partner beside Needed by', await yOf('#supFrom') === await yOf('#supTo') && await yOf('#supPartner') === await yOf('#supNeeded') && await yOf('#supPartner') > await yOf('#supTo'));
await page.click('#supAssign [data-as="NM"]'); await page.click('#supAssign [data-as="OR"]');
ok('…ask (ER) Network Maintenance / Public Relations / Outreach or (BD) Strategic Business Growth, with whose stakeholders are whose', (await page.locator('#supAssign .sup-stk b').allTextContents()).map((t) => t.trim()).join('|') === 'Network Maintenance|Public Relations|Outreach|Strategic Business Growth'
  && /Universities.*Government.*BoA.*Alumni/.test(await page.textContent('#supAssign')) && /BEM\/HIMA outside UI/.test(await page.textContent('#supAssign')) && await page.locator('#supAssign .sup-stk.on').count() === 2);
await page.click('#supSend');
ok('…a transportation request needs a ToR (upload or link)', /terms of reference/.test(await page.textContent('#supMissing')) && /accessible to commenters/.test(await page.textContent('#supportForm')));
await page.click('#supTplBtn');
ok('…“See a template” next to the ToR: view, download or copy its link', /View/.test(await page.textContent('#supTplMenu')) && /Download/.test(await page.textContent('#supTplMenu')) && /Copy link/.test(await page.textContent('#supTplMenu')));
await page.click('#supTplBtn');
await page.setInputFiles('#supTor', { name: 'ToR LeadSeries.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK fake docx') });
await page.fill('#supTorLink', 'https://docs.google.com/document/d/tor123');
await page.click('#supAddLink'); await page.fill('#supTorLink1', 'https://drive.google.com/file/d/tor456');
await page.fill('#supContact', 'LINE: ben.er / WA: 0812');
await page.fill('#supNotes', 'We already asked TransJakarta, no reply yet.');
ok('…previews the e-mail', /LeadSeries/.test(await page.textContent('#supportForm')));
await page.locator('#supportForm').screenshot({ path: `${OUT}/v1280_support_form.png` });
await page.click('#supSend'); await page.waitForSelector('#supMsg');
const supMails = google.mails.slice(mailsBefore).filter((m) => !/booked/.test(m.subject));
ok('…sent once to each person on those teams: “Hi {them}! It’s {me}, … ToR”', supMails.length === 2 && /^Hi Ana!\n\nIt’s Ben \(LINE: ben\.er \/ WA: 0812\)\. OC LeadSeries is in need of transportation for 12 people from FT UI, Depok to Kebun Raya Bogor, needed by 10 January 2027\.\nTarget partner: Teh Botol Sosro/.test(supMails[0].body)
  && /Notes: We already asked TransJakarta/.test(supMails[0].body) && /Terms of reference: .*\n?https:\/\/docs\.google\.com\/document\/d\/tor123/.test(supMails[0].body) && supMails[1].to === 'budi@aiesec.net', JSON.stringify(supMails.map((m) => [m.to, m.body.slice(0, 400)])));
ok('…and listed, tinted with the OC colour: the requester and their contact stand out, the days left under them', /Transportation for 12 people/.test(await page.textContent('#supList')) && /109, 76, 65|6d4c41/i.test(await page.getAttribute('#supList .sup-card', 'style'))
  && (await page.textContent('#supList .sup-card .sup-who b')) === 'Ben' && /LINE: ben\.er/.test(await page.textContent('#supList .sup-card .sup-who'))
  && /^\d+ days left · needed by/.test((await page.textContent('#supList .sup-card .sup-left')).trim()) && Number(await page.locator('#supList .sup-card .sup-left').evaluate((e) => getComputedStyle(e).fontWeight)) < 700);
await page.locator('[data-sec="support-list"]').screenshot({ path: `${OUT}/v1280_support.png` });
await page.click('#supEdit'); await page.waitForSelector('#supportForm');
ok('“Edit request” opens your request in the form, ToR kept', /Edit your support request/.test(await page.textContent('#supportForm h2')) && /kept/i.test(await page.textContent('#supTorBox')) && (await page.inputValue('#supFrom')) === 'FT UI, Depok');
await page.fill('#supNotes', 'We already asked TransJakarta, no reply yet. Budget: Rp2.000.000.');
await page.click('#supSend'); await page.waitForSelector('#supportForm', { state: 'detached' });
await page.click('#supList .sup-card'); await page.waitForSelector('#supDetail');
ok('…saved: the notes changed, the ToR stayed, and it’s logged as edited', /Budget: Rp2\.000\.000/.test(await page.textContent('#supDetail')) && await page.locator('#supDetail .sd-tor').count() === 1 && /Edited by Ben/.test(await page.textContent('#supDetail .sd-log')));
await page.click('#supDetail .sd-close');
await page.click('#supList .sup-card'); await page.waitForSelector('#supDetail');
ok('…clicking a request opens everything about it: ToR file and link, notes, details', await page.locator('#supDetail .sd-tor').count() === 1 && await page.locator('#supDetail .sd-torlink').count() === 2 && /LINE: ben\.er/.test(await page.textContent('#sdRequester'))
  && /We already asked TransJakarta/.test(await page.textContent('#supDetail')) && /Kebun Raya Bogor/.test(await page.textContent('#supDetail .sd-dl')));
await page.screenshot({ path: `${OUT}/v1280_support_detail.png` });
await page.click('#sdStatus [data-st="discussion"]'); await page.waitForFunction(() => document.querySelector('#sdStatus [data-st="discussion"]')?.classList.contains('on'));
ok('…anyone can update its status, and it’s logged', /In discussion by Ben/.test(await page.textContent('#supDetail .sd-log')) && /In discussion/.test(await page.textContent('#supList .sup-card .sup-st')));
const supId = await page.getAttribute('#supList .sup-card', 'data-id');
ok('…only who asked can remove it', (await api(`/support/${supId}?by=Someone`, undefined, 'DELETE')).status === 400 && await page.locator('#sdRemove').count() === 1);
await page.click('#sdStatus [data-st="secured"]'); await page.waitForSelector('.sup-donebox');
await page.click('#supDetail .sd-close');
ok('…secured ones move to “Secured”', await page.locator('#supList .sup-card').count() === 0 && /Secured \(1\)/.test(await page.textContent('.sup-donebox summary')));
// something else: the e-mail as edited by a developer, and fields of your own (text, a photo)
await api('/support/mail', { subject: '[Test] {dept} {type}', body: 'Hi {to}! Custom: {brief}\nNotes: {notes}\n{details}' }, 'PUT');
await page.click('#supNew'); await page.waitForSelector('#supportForm');
await page.selectOption('#supDept', 'EB'); await page.fill('#supContact', 'LINE: ben.er'); await page.click('#supTypes [data-type="other"]');
await page.fill('#supText', 'A photographer for the LCP election');
await page.click('#supAddField'); await page.click('.sup-addmenu [data-kind="text"]'); await page.fill('#supField0L', 'Dress code'); await page.fill('#supField0', 'Batik');
await page.click('#supAddField'); await page.click('.sup-addmenu [data-kind="file"]'); await page.setInputFiles('#supField1', 'tools/proof.png');
await page.fill('#supNeeded', '2027-01-20'); await page.click('#supAssign [data-as="SBG"]');
const mails2 = google.mails.length;
await page.click('#supSend'); await page.waitForSelector('#supMsg');
const otherMail = google.mails.slice(mails2);
ok('“Something else”: fields of your own (a short answer, a photo), and the developer’s edited e-mail', otherMail.length === 1 && otherMail[0].to === 'citra@aiesec.net' && /^Hi Citra! Custom: a photographer for the LCP election/i.test(otherMail[0].body)
  && /Dress code: Batik/.test(otherMail[0].body) && !/Notes:/.test(otherMail[0].body) && /Photo: http/.test(otherMail[0].body), JSON.stringify(otherMail.map((m) => m.body)));
await api('/support/mail', { reset: true }, 'PUT');
ok('support list: who it’s for, grouped “ER: NM, PR” / “BD: SBG”', /BD: SBG/.test(await page.textContent('#supList')));
await page.locator('#supList .sup-card', { hasText: 'photographer' }).click(); await page.waitForSelector('#supDetail');
const sdUpper = await page.locator('#supDetail .sd-sec h3').first().evaluate((e) => getComputedStyle(e).textTransform);
ok('support detail: no all-caps headings; “BD: SBG” next to who it asks', sdUpper === 'none' && /BD: SBG/.test(await page.textContent('#supDetail .sd-ask')));
const mails3 = google.mails.length;
page.once('dialog', (d) => d.accept()); await page.click('#sdRemove'); await page.waitForSelector('#supDetail', { state: 'detached' });
const cancelMail = google.mails.slice(mails3);
ok('removing a request e-mails the team that it’s cancelled', cancelMail.length === 1 && cancelMail[0].to === 'citra@aiesec.net' && /has been cancelled/.test(cancelMail[0].body) && /^\[ERBD Site\] Cancelled/.test(cancelMail[0].subject), JSON.stringify(cancelMail));
await page.click('#supNew'); await page.waitForSelector('#supportForm'); await page.click('#supTypes [data-type="speaker"]');
const torHeadAbove = await page.evaluate(() => document.querySelector('.sup-tor-head').getBoundingClientRect().bottom <= document.querySelector('#supTorBox').getBoundingClientRect().top + 1);
ok('ToR: the label sits above its box, upload / link split by “/”, a link alone is enough', torHeadAbove && (await page.textContent('#supTorBox .sup-or')).trim() === '/' && !/and\/or/.test(await page.textContent('#supportForm')) && /A link is enough/.test(await page.textContent('#supportForm')));
await page.locator('#supportForm').screenshot({ path: `${OUT}/v1290_support_form.png` });
await page.click('#supNew');
await page.click('.sup-donebox summary'); await page.click('.sup-donebox button:text("Log in Collabs →")');
await page.waitForSelector('#coOverlay #coPartner:visible').catch(() => {});
ok('…and can be logged as an initiative in Collabs (the form opens filled in)', (await page.inputValue('#coOverlay #coPartner')) === 'Teh Botol Sosro' && /OC LeadSeries needed transportation/.test(await page.inputValue('#coExplain')));
ok('Collabs: drop a photo as proof, next to the link', await page.locator('#coOverlay .proof-row #coLinkFile').count() === 1 && await page.locator('#coOverlay .proof-row #coLink').count() === 1);
// tabs that don't fit scroll sideways with faded edges; draft tabs never slide
await page.setViewportSize({ width: 820, height: 900 }); await page.waitForTimeout(300);
const navSt = await page.evaluate(() => { const n = document.querySelector('#app > header nav'); return { over: n.scrollWidth > n.clientWidth, fade: n.classList.contains('fade-r'), right: n.getBoundingClientRect().right <= innerWidth + 1, icons: !!document.querySelector('#app > header.icons-only') }; });
ok('narrow window: the tabs turn into icons (or scroll sideways with a fade), never past the edge', navSt.right && (navSt.icons || (navSt.over && navSt.fade)), JSON.stringify(navSt));
await page.setViewportSize({ width: 560, height: 900 }); await page.waitForTimeout(300);
const navSt2 = await page.evaluate(() => { const n = document.querySelector('#app > header nav'); return { over: n.scrollWidth > n.clientWidth + 1, fade: n.classList.contains('fade-r'), right: n.getBoundingClientRect().right <= innerWidth + 1 }; });
ok('…and on a phone the icons scroll sideways, fading at the edge', navSt2.right && (!navSt2.over || navSt2.fade), JSON.stringify(navSt2));
await page.setViewportSize({ width: 820, height: 900 }); await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/v1280_nav.png`, clip: { x: 0, y: 0, width: 820, height: 140 } });
await page.setViewportSize({ width: 1440, height: 1000 }); await page.waitForTimeout(200);
await page.click('nav button[title="Letter of Agreement"]');
ok('draft tabs can’t be slid sideways', await page.locator('.dtab-strip').first().evaluate((e) => getComputedStyle(e).overflowX) === 'clip');
// draft backups → the backup spreadsheet's Drafts tab, and back
const sheetUrl = (await api('/sheet-sync')).body.sheetUrl;
await page.evaluate(() => localStorage.setItem('erbd.deviceId', 'thispc'));
const drB = await api('/drafts', { device: 'otherpc', user: 'Ben', drafts: [{ kind: 'loa', id: 'main', title: 'PT Uji Backup', json: JSON.stringify({ partnerName: 'PT Uji Backup' }) }] });
await api('/sheet-sync/run', {}, 'POST');
const draftCells = google.cellsOf(sheetUrl, 'Drafts');
ok('draft backups go to the server and the backup spreadsheet (Drafts tab)', drB.status === 200 && [...draftCells.values()].some((c) => c.v === 'PT Uji Backup'));
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#draftBackups');
await page.waitForFunction(() => /PT Uji Backup/.test(document.querySelector('#draftBackups')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
ok('…and can be brought back as a new tab from Settings', /PT Uji Backup/.test(await page.textContent('#draftBackups')) && /another browser/.test(await page.textContent('#draftBackups')));
await page.waitForSelector('#termsLog li');
ok('Terms & Conditions log in the developer settings', /Ben/.test(await page.textContent('#termsLog')));
const setTitles = await page.locator('main .card h2').evaluateAll((els) => els.map((e) => e.textContent.trim()));
ok('Settings: the web app (required) first, then ESSM, then the spreadsheets', setTitles.findIndex((t) => /Google connection/.test(t)) < setTitles.findIndex((t) => /ESSM/.test(t)) && setTitles.findIndex((t) => /ESSM/.test(t)) < setTitles.findIndex((t) => /Spreadsheets/.test(t)), setTitles.slice(0, 6).join(' | '));
// LoA number request: department can be changed; the form's second page is filled too
await page.click('nav button[title="Letter of Agreement"]');
ok('LoA number request: the department can be changed, and the second page’s answers are there', await page.locator('#reqDept').count() === 1 && await page.locator('#fglRequest [data-req="Benefits gained for AIESEC in UI"]').count() === 1
  && await page.locator('#fglRequest [data-req="Do you need consultation for the contents of this documents?"]').count() === 1);
ok('consultation is a Yes/No click', await page.locator('#reqConsult button').count() === 2);
await page.click('#reqConsult [data-v="Yes"]');
ok('…and Yes is kept for the form', /Yes/.test(await page.textContent('#reqConsult button.on')));
await page.click('#reqConsult [data-v="No"]');
ok('the amount isn’t filled in from the LoA: it’s typed by hand (example shown)', (await page.inputValue('#reqAmount')) === '' && /^e\.g\. Rp|^Rp0,00$/.test(await page.getAttribute('#reqAmount', 'placeholder')));
const stepOf = (sel) => page.evaluate((x) => [...document.querySelectorAll('[data-sec="number"] ol.steps > li')].findIndex((li) => li.querySelector(x)), sel);
ok('“Save draft to Drive” is in step 1, right after Download draft', await stepOf('#saveDrive') === 0 && await stepOf('#fglRequest') === 1);
ok('signer buttons: “VP of ER” and “VP of BD”', (await page.locator('#loaSigner button').allTextContents()).join('|') === 'VP of ER|VP of BD');
ok('Pasal 2 and Pasal 3 are separate cards', await page.locator('#oblFirst').count() === 1 && await page.locator('#oblSecond').count() === 1);
const deptOptsReq = await page.locator('#reqDept option').allTextContents();
ok('number request departments: LS instead of OC/CC, and “Other…”', deptOptsReq.includes('LS') && !deptOptsReq.includes('OC/CC') && deptOptsReq.includes('Other…'), deptOptsReq.join('|'));
await page.selectOption('#reqDept', 'LS');
ok('…and the Drive folder follows the letter’s department', /LS’s Drive folder/.test(await page.textContent('#driveWhere')));
await page.click('#saveDrive'); await page.waitForSelector('#driveLink, #driveErr', { timeout: 20000 });
ok('…saved in the LeadSeries folder (or ER’s LoA folder when LS has none)', /Saved in (LeadSeries|ER’s LoA folder)/.test(await page.textContent('#driveWhere')), await page.textContent('#driveWhere') + ' ' + ((await page.locator('#driveErr').count()) ? await page.textContent('#driveErr') : ''));
await page.selectOption('#reqDept', 'ER');
// examples: folded, and members can add their own
const firstEx = page.locator('[data-sec="obl1"] .examples').first();
ok('obligation examples are folded until clicked', await firstEx.locator('.example').count() === 0);
await firstEx.locator('.ex-toggle').click(); await firstEx.locator('.ex-new').click();
await firstEx.locator('.ex-nid').fill('Memberikan # (angka) tiket gratis acara PIHAK PERTAMA.'); await firstEx.locator('.ex-nen').fill("Give # (number) free tickets to the FIRST PARTY's event.");
await firstEx.locator('.ex-save').click(); await page.waitForSelector('[data-sec="obl1"] .example.mine');
ok('…and anyone can add a new example (shared, “Added by …”)', /Added by Ben/.test(await firstEx.locator('.example.mine').first().textContent()) && ((await api('/examples')).body.examples['loa-first'] || []).length === 1);
// a speaker LoA (paid): its own fields, template, file name and number request
await page.click('#loaCategory [data-cat="speaker"]'); await page.click('#speakerPay [data-pay="paid"]');
ok('…a new speaker LoA starts with the ToR point in Pasal 3', /^Menyediakan Terms of Reference \(ToR\) acara selambat-lambatnya # \(angka\) hari/.test(await page.locator('#speakerObl .plist textarea.id').first().inputValue())
  && await page.locator('#speakerObl2').count() === 1);
ok('LoA: Partnership or Speaker; a speaker LoA is Voluntary or Paid', await page.locator('#speakerCard').count() === 1 && await page.locator('#speakerEvent').count() === 1 && await page.locator('#speakerFee').count() === 1 && await page.locator('[data-sec="plans"]').count() === 0 && await page.locator('#packages').count() === 0);
await page.fill('#spkName', 'Dr. Siti Rahma'); await page.fill('#spkAddress', 'Jl. Margonda Raya 1, Depok'); await page.fill('#spkTitleId', 'Dosen'); await page.fill('#spkTitleEn', 'Lecturer'); await page.fill('#spkOrg', 'Universitas Indonesia');
await page.fill('#spkEvent', 'LeadSeries 2027'); await page.fill('#spkEventDate', '2027-01-15'); await page.fill('#spkEventTime', '09.00–12.00 WIB'); await page.fill('#spkEventPlace', 'Auditorium FT UI');
await page.fill('[data-k="coordPhone"]', '0812'); await page.fill('[data-k="coordEmail"]', 'siti@ui.ac.id');
const spkObl = page.locator('#speakerObl .plist').first();
await spkObl.locator('textarea.id').first().fill('Memberikan sertifikat sebagai Narasumber.'); await spkObl.locator('textarea.en').first().fill('Give a certificate as a Speaker.');
await page.fill('#spkAmount', '1500000'); await page.fill('#speakerFee [data-k="bankName"]', 'BCA'); await page.fill('#speakerFee [data-k="bankAccount"]', '123'); await page.fill('#speakerFee [data-k="bankHolder"]', 'Siti');
await page.fill('[data-k="startDate"]', '2027-01-01'); await page.fill('[data-k="endDate"]', '2027-01-31');
ok('…its number request: speaker purpose, fee amount', /LoA - Speaker \(Monetary\)/.test(await page.inputValue('#reqPurpose')) && (await page.inputValue('#reqAmount')) === ''
  && /Speaking session at LeadSeries 2027/.test(await page.textContent('#fglRequest [data-req="Benefits gained for AIESEC in UI"]')));
await page.waitForSelector('.split-preview:visible .pv-page', { timeout: 10000 }).catch(() => {});
await page.waitForFunction(() => /Satu juta lima ratus ribu rupiah/.test(document.querySelector('.split-preview .pv-page')?.closest('.split-preview')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
ok('…the preview uses the paid speaker template (fee in words)', /Satu juta lima ratus ribu rupiah/.test(await page.locator('.split-preview').first().textContent()));
await page.screenshot({ path: `${OUT}/v1290_speaker.png` });
const [spkDl] = await Promise.all([page.waitForEvent('download'), page.click('button:text("Download draft (.docx)")')]);
ok('…downloads as “[Speaker LoA] AIESEC in UI x {speaker}.docx”', spkDl.suggestedFilename() === '[Speaker LoA] AIESEC in UI x Dr. Siti Rahma.docx', spkDl.suggestedFilename());
const spkText = (await import('node:child_process')).execFileSync('python3', ['-c', 'import docx,sys; d=docx.Document(sys.argv[1]); print("\\n".join(c.text for t in d.tables for r in t.rows for c in r.cells))', await spkDl.path()]).toString();
ok('…filled in: event, fee and bank, speaker signs with their institution', /acara LeadSeries 2027 sebagai Narasumber/.test(spkText) && /Rp1\.500\.000,00 \(Satu juta lima ratus ribu rupiah\)/.test(spkText) && /Nama Bank\t: BCA/.test(spkText)
  && /Dr\. Siti Rahma\nLecturer\nUniversitas Indonesia/.test(spkText) && /3 \(tiga\) hari sebelum/.test(spkText) && !/\[|XX/.test(spkText.replace(/\[NUMBER BY FGL\]/g, '')));
await page.click('#speakerPay [data-pay="vol"]');
ok('…a speaker LoA has its own obligation lists (the partnership points are put away)', !/Mengunggah|logo/i.test(spkText.split('KEWAJIBAN PIHAK PERTAMA')[1]?.split('PASAL 4')[0] || 'x'));
ok('…voluntary: no fee section', await page.locator('#speakerFee').count() === 0 && (await page.inputValue('#reqPurpose')) === 'LoA - Speaker (Non-Monetary)');
await page.click('#loaCategory [data-cat="partnership"]');
ok('…and switching back brings the partnership points back', (await page.locator('[data-sec="obl1"] .plist').first().locator('textarea.id').first().inputValue()).length > 0);
await page.locator('[data-sec="type"]').screenshot({ path: `${OUT}/v1300_loa_type.png` });
await page.click('nav button[title="History"]'); await page.waitForSelector('#historyTable');
await page.locator('#historyTable').screenshot({ path: `${OUT}/v1300_history.png` });
await page.click('nav button[title="Letter of Agreement"]');

await page.evaluate((v) => { const u = JSON.parse(localStorage.getItem('erbd.user')); u.func = v; localStorage.setItem('erbd.user', JSON.stringify(u)); }, 'Partnership'); await page.reload(); await page.waitForSelector('nav');
await page.click('nav button[title="Settings"]');
if (devWasOn) { await page.locator('#devSwitch').click({ force: true }); await page.waitForTimeout(500); }

/* ---------- v1.34: e-mail allowance, 3-day reminders, handover checklist, members & personal PINs ---------- */
{
const meNow = (await api('/auth/me')).body; const devModeWas = !!meNow.devMode;
if (devModeWas) await api('/auth/devmode', { on: false }, 'PUT'); // e-mails only go out outside developer mode
ok('Apps Script v11: “quota” and “access” actions', script.post({ secret, action: 'quota' }).remaining === 96 && script.post({ secret, action: 'ping' }).version === 11);
const q = (await api('/google/quota')).body;
ok('the e-mail allowance left today is shown to developers', q.remaining === 96 && q.reserve === 20 && q.account === 'makaraertis@gmail.com', JSON.stringify(q));
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#mailQuota');
await page.waitForFunction(() => /\d/.test(document.querySelector('#quotaLeft')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
ok('…in Settings → Google connection (“E-mails left today”)', (await page.textContent('#quotaLeft')).replace(/\s/g, '') === '96/100');
await page.locator('#mailQuota').screenshot({ path: `${OUT}/v1340_quota.png` });

// an event with a day 3 days from now and a day 5 days from now, booked by Ben
const mkOpp = (name, days) => page.evaluate(async ([name, days]) => {
  const fd = new FormData();
  fd.append('payload', JSON.stringify({ user: { name: 'Ben', dept: 'ER' }, kind: 'event', pic: 'Nadia', picEmail: 'nadia.pic@gmail.com', locPlace: 'Universitas Bakrie', locBuilding: 'Gedung A', locFloor: 'Lt. 4', locCity: 'Jakarta Selatan',
    eventName: name, organizer: 'BEM UB', dates: days.map((d) => ({ from: d, time: '09.00–15.00' })), slots: 5, audienceMin: '100', segments: ['UI students'], audienceNote: 'First-years' }));
  const r = await fetch('/api/physmar', { method: 'POST', body: fd, headers: { 'X-User-Nickname': 'Ben' } }); return r.json();
}, [name, days]);
const oppA = (await mkOpp('Expo Kampus UB', [addDays(3), addDays(5)])).opp;
ok('(set-up) an opportunity 3 days away', !!oppA?.id);
const bookA = (date, projects) => api(`/physmar/${oppA.id}/book`, { name: 'Ben', dept: 'ER', email: 'ben.booker@gmail.com', projects, date, manpower: '2 people', materials: 'X-banner', notes: 'Aim 30 sign-ups' });
ok('(set-up) Ben books it for 3 days from now', (await bookA(addDays(3), ['oGV'])).status === 200);
await bookA(addDays(5), ['oGV']);
const m0 = google.mails.length;
const r1 = (await api('/physmar/reminders', {})).body;
const remMails = google.mails.slice(m0).filter((m) => /Reminder/.test(m.subject));
ok('3-day reminder: one e-mail per booking, to the booker and the PIC together', r1.due === 1 && r1.mailed === 1 && remMails.length === 1
  && remMails[0].to === 'nadia.pic@gmail.com,ben.booker@gmail.com', JSON.stringify(r1) + ' ' + remMails.map((m) => m.to).join(' | '));
ok('…says where, when and what to bring', /Universitas Bakrie/.test(remMails[0]?.body) && new RegExp(addDays(3)).test(remMails[0]?.body) && /X-banner/.test(remMails[0]?.body) && /09\.00/.test(remMails[0]?.body));
ok('…the 5-days-away booking isn’t reminded yet', !(remMails[0]?.body || '').includes(addDays(5)));
ok('…and never twice', (await api('/physmar/reminders', {})).body.due === 0);
// running low: the reminder shows on the site only
google.quota.left = 15;
await bookA(addDays(3), ['Join AIESEC']);
const m1 = google.mails.length;
const r2 = (await api('/physmar/reminders', {})).body;
ok('when the allowance is low (≤ 20 left), the reminder isn’t e-mailed: site only', r2.due === 1 && r2.mailed === 0 && r2.siteOnly === 1 && google.mails.length === m1, JSON.stringify(r2));
google.quota.left = 96;
const pmNow = (await api('/physmar')).body.opps.find((o) => o.id === oppA.id);
ok('…each booking remembers how it was reminded', pmNow.bookings.filter((b) => b.date === addDays(3)).map((b) => b.reminded).sort().join(',') === 'mail,site');
await page.click('nav button[title="Product Support"]'); await page.waitForSelector('#pmSoon');
ok('on the site too: a banner on the FO/OC tab for my bookings within 3 days', /Your booking at Universitas Bakrie/.test(await page.textContent('#pmSoon')) && /in 3 days/.test(await page.textContent('#pmSoon')));
ok('…and the opportunity’s card is highlighted', await page.locator(`#pmList .pm-item.soon[data-id="${oppA.id}"]`).count() === 1);
await page.locator('#physmar').screenshot({ path: `${OUT}/v1340_reminder_banner.png` });

// handover checklist
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#handoverCard');
await page.fill('#syncSupportFolder', 'https://drive.google.com/drive/folders/goneFolder12345'); await applyAll();
const ho0 = (await api('/handover')).body;
ok('handover checklist lists every sheet and folder the site uses', ['backup', 'essmUrl', 'synergyUrl', 'loaFolder', 'supportFolder'].every((k) => ho0.items.some((x) => x.key === k)), ho0.items.map((x) => x.key).join(','));
await page.click('#handoverCheckAll');
await page.waitForFunction(() => /Last checked/.test(document.querySelector('#handoverWho')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});
ok('…“Check all” asks the Apps Script and shows the account it runs as', /as makaraertis@gmail\.com/.test(await page.textContent('#handoverWho')));
ok('…folders and sheets it can edit are ticked', await page.locator('#handoverList .ho-row.ok[data-key="loaFolder"]').count() === 1 && await page.locator('#handoverList .ho-row.ok[data-key="essmUrl"]').count() === 1);
ok('…one it can’t open is crossed, with what to do', await page.locator('#handoverList .ho-row.bad[data-key="supportFolder"]').count() === 1 && /Share it with the account as Editor/.test(await page.textContent('#handoverList .ho-row[data-key="supportFolder"]')));
const titles2 = await page.locator('main .card > h2, main .card .tr-head h2').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.replace('Required setup', '').trim()));
ok('…it sits right after the important cards (Google connection, ESSM, Spreadsheets & folders)', titles2.indexOf('Handover checklist') === titles2.indexOf('Spreadsheets & folders') + 1, titles2.slice(0, 6).join(' | '));
await page.locator('#handoverCard').screenshot({ path: `${OUT}/v1340_handover.png` });
await page.fill('#syncSupportFolder', ''); await applyAll();

// members: the term's list in one go
const imp = (await api('/members/import', { text: 'nickname, full name, email, department, functional\nBen, Benintya Farrel Armaya, ben@gmail.com, ER, External Relations & Marketing\nNadia\tNadia Putri\tnadia@gmail.com\tER\tNetwork Maintenance\nNoEmail, No Email, , ER, Outreach' })).body;
ok('members: paste the term’s list (CSV or columns from a sheet); a header is skipped, bad rows reported', imp.added === 2 && imp.skipped.length === 1 && /NoEmail/.test(imp.skipped[0]), JSON.stringify(imp).slice(0, 200));
ok('…pasting again updates instead of duplicating', (await api('/members/import', { text: 'Nadia, Nadia Putri S., nadia@gmail.com, ER, Network Maintenance' })).body.updated === 1 && (await api('/members')).body.list.length === 2);
ok('…support e-mails include members by functional (Nadia → Network Maintenance)', (await api('/support')).body.teamFull.NM.some((x) => x.email === 'nadia@gmail.com' && x.fromList));
ok('…PIN or key hashes are never sent to the browser', !/pinHash|keyHash/.test(JSON.stringify((await api('/members')).body)));
await page.click('#membersCard button:text("Refresh")'); await page.waitForSelector('#memList .mem-row[data-nick="Nadia"]');
await page.locator('#membersCard').screenshot({ path: `${OUT}/v1340_members.png` });
// member keys (v1.41 replaced personal PINs): sign-in, keys, lockout and maintenance are checked in tools/e2e-v141.js
ok('members: no PINs any more, and keys are never sent to the browser', !JSON.stringify((await api('/members')).body).includes('keyHash'));
ok('…and the developer stays signed in', (await api('/auth/me')).body.role === 'developer');
if (devModeWas) await api('/auth/devmode', { on: true }, 'PUT');
await page.reload(); await page.waitForSelector('nav');
}

/* ---------- v1.13: settings order, MKT messages, site logo, feedback rating, partner changes ---------- */
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#mktMessagesCard');
const titles = await page.locator('main .card > h2').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.replace('Required setup', '').trim()));
const order = ['Google connection', 'ESSM automation', 'FGL forms & trackers', 'MKT messages', 'Passwords', 'Feedback', 'LoA signatories (First Party)', 'Functionals'];
ok('developer settings in the new order, no “You” card', order.every((t, i) => titles.indexOf(t) >= 0 && (i === 0 || titles.indexOf(t) > titles.indexOf(order[i - 1]))) && !titles.includes('You')
  && titles.indexOf('Activity log') > titles.indexOf('Document templates'), titles.join(' | '));
ok('no “Leave developer mode” button in Settings (the floating panel has it)', await page.locator('#devExit').count() === 0);
await page.fill('#mmTl', 'Gamma');
await applyAll();
ok('the MKT team leader can be changed', (await api('/config')).body.mktMessages.tl === 'Gamma');
ok('MKT’s permission key is set here (nunuasik to start), never sent to visitors', (await page.inputValue('#mmKey')) === 'nunuasik' && !JSON.stringify((await api('/config')).body).includes('nunuasik'));
await page.fill('#mmKey', 'gammajan27'); await applyAll();
ok('…developers can change it', (await api('/mkt-key')).body.key === 'gammajan27');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync('/tmp/newlogo.png', png);
await page.setInputFiles('#siteLogoFile', '/tmp/newlogo.png');
await applyAll();
await page.waitForFunction(() => /\/api\/site-logo\?v=\d+/.test(document.querySelector('#app > header .logo')?.getAttribute('src') || ''), null, { timeout: 8000 }).catch(() => {});
ok('developers can replace the site logo', /\/api\/site-logo\?v=\d+/.test(await page.getAttribute('#app > header .logo', 'src'))
  && (await page.evaluate(() => fetch('/api/site-logo').then((r) => r.status))) === 200);
const fb = await api('/feedback', { rating: 9, text: '', name: 'Ben', functional: 'Partnership' });
ok('feedback takes a 1–10 rating', fb.status === 200 && (await api('/feedback')).body.items.some((x) => x.rating === 9));
await page.click('nav button[data-tab="partners"]'); await page.click('#partnerGrid .pcard[data-name="Teh Botol Sosro"]');
await page.waitForSelector('#partnerHistory li');
ok('each partner shows its changes: who and what', /Ben/.test(await page.textContent('#partnerHistory')) && /Changed .*PIC|Added the partner/.test(await page.textContent('#partnerHistory')), (await page.textContent('#partnerHistory')).slice(0, 200));
await page.locator('#partnerHistory').screenshot({ path: `${OUT}/v1130_history.png` });
await page.click('button:text("Cancel")');
ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close(); mock.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll v1.10 Google checks passed');
process.exit(fails ? 1 : 0);

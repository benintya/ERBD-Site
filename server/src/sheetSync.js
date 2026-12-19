// Backup of the Partner Database into a Google Sheet (site → sheet only).
// The sheet runs a small Apps Script web app (see tools/sheet-sync.gs); after every partner change the server
// sends the whole database to it and the script rewrites the "Partners" and "Contacts" tabs.
// The sync runs after the response is sent (Vercel's waitUntil), so saving a partner never waits for Google.
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { contractStatus, STAKEHOLDER_GROUPS, CATEGORIES, CONTACT_ROLES } from '../../shared/partners.js';

export const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1F7PzOsanw4NZpgHcldZJv5L8hqBYdA676lDN8HjHxYA/edit?usp=sharing';
const SCRIPT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/;
const SHEET_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{10,}/;

export async function getSync(s) {
  let cfg = await s.getSetting('sheetSync');
  if (!cfg?.secret) {
    cfg = { scriptUrl: '', sheetUrl: DEFAULT_SHEET_URL, ...(cfg || {}), secret: crypto.randomBytes(18).toString('base64url') };
    await s.setSetting('sheetSync', cfg, null);
  }
  return { sheetUrl: DEFAULT_SHEET_URL, ...cfg };
}
export const getStatus = async (s) => (await s.getSetting('sheetSyncStatus')) || null;

/** Validate a developer's settings: { scriptUrl, sheetUrl }. */
export function cleanSync(input) {
  const scriptUrl = String(input?.scriptUrl || '').trim();
  const sheetUrl = String(input?.sheetUrl || '').trim() || DEFAULT_SHEET_URL;
  const anyUrl = process.env.SHEET_SYNC_ALLOW_ANY === '1'; // tests only
  if (scriptUrl && !SCRIPT_RE.test(scriptUrl) && !(anyUrl && /^https?:\/\//.test(scriptUrl))) {
    return { error: 'Paste the Apps Script web app URL: it looks like https://script.google.com/macros/s/…/exec' };
  }
  if (!SHEET_RE.test(sheetUrl)) return { error: 'Paste the Google Sheet link (https://docs.google.com/spreadsheets/d/…).' };
  return { scriptUrl, sheetUrl };
}

const label = (list, id) => list.find((x) => x.id === id)?.label || id || '';
// Keep text as text in Sheets (no formulas from data like "=…" or "+62…").
const cell = (v) => {
  if (v === null || v === undefined) return '';
  const t = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v);
  return /^[=+\-@]/.test(t) ? `'${t}` : t;
};
const STATUS = { active: 'Active', upcoming: 'Upcoming', ended: 'Ended', none: '' };

export function sheetRows(partners) {
  const pHead = ['Name', 'Status', 'Stakeholder group', 'Outreach', 'Contract start', 'Contract end', 'Market research', 'Category', 'Exclusive type',
    'Year', 'No logo placement obligation', 'Logo uploaded', 'Business sector (ID)', 'Business sector (EN)', 'Registered address', 'Postal code',
    'Bank', 'Account number', 'Account holder', 'Notes', 'Last edited by', 'Last edited', 'ID'];
  const cHead = ['Partner', 'Role', 'Name', 'Title (ID)', 'Title (EN)', 'Phone', 'Email', 'Office address', 'Pronoun'];
  const pRows = []; const cRows = [];
  for (const p of partners) {
    pRows.push([p.name, STATUS[contractStatus(p)] ?? '', label(STAKEHOLDER_GROUPS, p.stakeholderGroup), p.outreach ? p.outreach[0].toUpperCase() + p.outreach.slice(1) : '',
      p.contractStart, p.contractEnd, p.marketResearchDate, label(CATEGORIES, p.category), p.exclusiveType, p.year ?? '', !!p.noLogoObligation,
      !!p.logos?.color, p.sectorId, p.sectorEn, p.address, p.postalCode, p.bankName, p.bankAccount, p.bankHolder, p.notes,
      p.updatedBy || '', p.updatedAt ? p.updatedAt.slice(0, 16).replace('T', ' ') : '', p.id].map(cell));
    for (const c of p.contacts || []) {
      cRows.push([p.name, label(CONTACT_ROLES, c.role), c.name, c.titleId, c.titleEn, c.phone, c.email, c.officeAddress,
        c.role === 'representative' ? ({ f: 'Ibu', m: 'Bapak' }[c.gender] || '') : ''].map(cell));
    }
  }
  return { partners: { header: pHead, rows: pRows }, contacts: { header: cHead, rows: cRows } };
}

/** Send the whole Partner Database to the sheet now. Returns the status saved. */
export async function syncNow(s) {
  const cfg = await getSync(s);
  if (!cfg.scriptUrl) return null;
  const partners = await s.listPartners();
  const body = JSON.stringify({ secret: cfg.secret, sentAt: new Date().toISOString(), ...sheetRows(partners) });
  let status;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, redirect: 'follow', signal: ctl.signal });
    clearTimeout(t);
    const text = await r.text();
    let out = {};
    try { out = JSON.parse(text); } catch { out = { ok: false, error: r.ok ? 'The script didn’t answer with JSON. Is it deployed as a web app with access for “Anyone”?' : `HTTP ${r.status}` }; }
    status = out.ok ? { ok: true, at: new Date().toISOString(), count: partners.length } : { ok: false, at: new Date().toISOString(), error: String(out.error || 'Sync failed').slice(0, 300) };
  } catch (e) {
    status = { ok: false, at: new Date().toISOString(), error: e.name === 'AbortError' ? 'Google didn’t answer in time.' : String(e.message).slice(0, 300) };
  }
  await s.setSetting('sheetSyncStatus', status, null);
  return status;
}

/** Email a feedback message through the same Apps Script (MailApp). Returns 'sent' or why it wasn't. */
export async function sendFeedbackMail(s, { to, subject, body }) {
  const cfg = await getSync(s);
  if (!cfg.scriptUrl) return 'not sent: the Google Sheet backup (Apps Script) isn’t set up';
  if (!to.length) return 'not sent: no developer email set';
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow', signal: ctl.signal,
      body: JSON.stringify({ secret: cfg.secret, action: 'feedback', to, subject, body }) });
    clearTimeout(t);
    let out = {};
    try { out = JSON.parse(await r.text()); } catch { out = { ok: false, error: `HTTP ${r.status}` }; }
    if (out.ok) return 'sent';
    return `not sent: ${String(out.error || 'the script refused it')}${/feedback|action/i.test(out.error || '') ? '' : ' (update the Apps Script to the latest version)'}`;
  } catch (e) { return `not sent: ${e.name === 'AbortError' ? 'Google didn’t answer in time' : e.message}`; }
}

// Several changes in a row: one sync runs, and one more after it if something changed meanwhile.
let running = null; let again = false;
export function scheduleSync(s) {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await syncNow(s); } while (again); }
    catch (e) { console.error('[sheet sync]', e); }
    finally { running = null; }
  })();
  waitUntil(running);
  return running;
}

/** The Apps Script to paste into the sheet (Extensions → Apps Script), with this site's secret. */
export function scriptSource(secret) {
  return `// ERBD Site → Google Sheet backup of the Partner Database.
// Paste this into Extensions → Apps Script of the spreadsheet, then Deploy → New deployment → Web app,
// Execute as: Me, Who has access: Anyone. Copy the web app URL into ERBD Site → Settings → Google Sheet backup.
// The site rewrites the "Partners" and "Contacts" tabs after every change. Edits typed into those tabs get overwritten.
// It also emails site feedback to the developers (Google asks once to allow "send email as you").
// After changing this code: Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy (the URL stays the same).
const SECRET = '${secret}';

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  if (data.secret !== SECRET) return out({ ok: false, error: 'Wrong secret: copy the script from ERBD Site again.' });
  if (data.action === 'feedback') { // feedback from the site, emailed to the developers
    MailApp.sendEmail({ to: data.to.join(','), subject: data.subject, body: data.body, name: 'ERBD Site' });
    return out({ ok: true });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    write(ss, 'Partners', data.partners.header, data.partners.rows);
    write(ss, 'Contacts', data.contacts.header, data.contacts.rows);
    const tz = ss.getSpreadsheetTimeZone();
    ss.getSheetByName('Partners').getRange(1, data.partners.header.length + 2)
      .setValue('Last synced from ERBD Site: ' + Utilities.formatDate(new Date(), tz, 'd MMM yyyy HH:mm'));
  } finally {
    lock.releaseLock();
  }
  return out({ ok: true, partners: data.partners.rows.length });
}

function write(ss, name, header, rows) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  const all = [header].concat(rows);
  const range = sh.getRange(1, 1, all.length, header.length);
  range.setNumberFormat('@'); // keep phone numbers and account numbers as text
  range.setValues(all);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#f1f3f4');
  sh.setFrozenRows(1);
}

function doGet() { return out({ ok: true, service: 'ERBD Site partner backup' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
}

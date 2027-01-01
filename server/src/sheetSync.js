// Backup of the Partner Database into a Google Sheet (site → sheet only).
// The sheet runs a small Apps Script web app (see tools/sheet-sync.gs); after every partner change the server
// sends the whole database to it and the script rewrites the "Partners" and "Contacts" tabs.
// The sync runs after the response is sent (Vercel's waitUntil), so saving a partner never waits for Google.
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { contractStatus, STAKEHOLDER_GROUPS, CATEGORIES, CONTACT_ROLES, mrTotal } from '../../shared/partners.js';

export const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1F7PzOsanw4NZpgHcldZJv5L8hqBYdA676lDN8HjHxYA/edit?usp=sharing';
// The other sheets the script works in (developers can point these at the real ones in Settings).
export const GOOGLE_DEFAULTS = {
  essmUrl: 'https://docs.google.com/spreadsheets/d/1CBst76jRA8cOZzd3ulaLMJRzUx7YL-7qdKGce2Rai6E/edit?usp=sharing',
  essmTab: '[ER] 1.1 Market Research & Pre-Experience',
  essmBdTab: '[BD] 1.1 Market Research & Pre-Experience Partners',
  synergyUrl: 'https://docs.google.com/spreadsheets/d/1X-34khh7hMRuPafsRsnsH9ym05T4IzJCppfYlqMNWvA/edit?gid=18304094#gid=18304094',
  synergyTab: '7 | medpar igs & feeds req',
  designTab: '6 | content request',
  infoblastUrl: 'https://docs.google.com/spreadsheets/d/1psQIb09Ce1nPTcdbiFu0IYu2o7tJMc-xSLNiQ0mpJeg/edit?gid=1492203310#gid=1492203310',
  // trackers: national ExRep / MedApp sheets (our LC's tab) and ESSM's 1.4 tab
  exrepUrl: 'https://docs.google.com/spreadsheets/d/1OO6RU0sXkw4QHeUle40OKLA4sj7HhZs4yJ2JMXUKMnc/edit', exrepTab: 'AIESEC in UI',
  medappUrl: 'https://docs.google.com/spreadsheets/d/1--VrosIjGXGriilcUe-qw0PVplY5aOur4oczkzFUUbg/edit', medappTab: 'AIESEC in UI', prTab: 'Press Release Request',
  collabTab: '[ER] 1.4 Initiative with Strategic Alliances', // the Infoblasting Tracker (BC Book); tabs are named like "DECEMBER 26"
  briefFolder: 'https://drive.google.com/drive/folders/10OTdG2Sysgi5YJyYxur6SoByH5TjEWW7',
  proofFolder: 'https://drive.google.com/drive/folders/1g7_8gMFf5fWSyHFZRC8ppIaDxYx_dN17', // ExRep / MedApp proof photos
  supportFolder: '', // Support requests: terms of reference
  mrFolder: 'https://drive.google.com/drive/folders/1G4wNOA-QQwRYpBpibVTWpHmcAjDlBKJM', // Market Research: pictures on the boards
  driveFolder: 'ERBD Site',
  loaFolder: 'https://drive.google.com/drive/folders/19lIBC4-XVpho1jWcNiwziilROxgb5iKv', // ER (PR, OR, NM) and everyone else
  bdFolder: 'https://drive.google.com/drive/folders/1mojqNCVMzLAbRgERaadLvhZbJjl8nK7b',
  icxFolder: 'https://drive.google.com/drive/folders/1rSQXgoqbs7VGqfE0QJVKoy2QGX_S1zy1',
  ewaFolder: 'https://drive.google.com/drive/folders/1wktar54qF_AaUsW2Wd6MHLHjO_dOW4wa',
  // functional folders (PR, NM, OR; SBG = bdFolder, Partnership iCX / EwA above) and project folders: developers fill them in
  prFolder: '', nmFolder: '', orFolder: '', jaFolder: '', lsFolder: '', gvsFolder: '', gvwFolder: '',
};
const FOLDER_RE = /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,})/;
export const folderIdOf = (url) => (String(url || '').match(FOLDER_RE) || [])[1] || '';
const SCRIPT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/;
const SHEET_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{10,}/;

export async function getSync(s) {
  let cfg = await s.getSetting('sheetSync');
  if (!cfg?.secret) {
    cfg = { scriptUrl: '', sheetUrl: DEFAULT_SHEET_URL, ...(cfg || {}), secret: crypto.randomBytes(18).toString('base64url') };
    await s.setSetting('sheetSync', cfg, null);
  }
  const out = { sheetUrl: DEFAULT_SHEET_URL, ...GOOGLE_DEFAULTS, ...cfg };
  if (!out.infoblastUrl) out.infoblastUrl = GOOGLE_DEFAULTS.infoblastUrl; // the Infoblasting Tracker is always there
  return out;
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
  const out = { scriptUrl, sheetUrl };
  for (const k of ['essmUrl', 'synergyUrl', 'exrepUrl', 'medappUrl']) {
    out[k] = String(input?.[k] ?? GOOGLE_DEFAULTS[k]).trim();
    if (out[k] && !SHEET_RE.test(out[k])) return { error: `The ${{ essmUrl: 'ESSM', synergyUrl: 'marketing synergy', exrepUrl: 'ExRep tracker', medappUrl: 'MedApp tracker' }[k]} link must be a Google Sheet link.` };
  }
  for (const [k, label] of [['loaFolder', 'The folder for everyone else'], ['briefFolder', 'Content Brief folder'], ['proofFolder', 'The proof photos folder'], ['supportFolder', 'The support requests folder'], ['mrFolder', 'The Market Research folder'],
    ['ewaFolder', 'Partnership EwA’s folder'], ['icxFolder', 'Partnership iCX’s folder'], ['bdFolder', 'SBG’s folder'],
    ['prFolder', 'PR’s folder'], ['nmFolder', 'NM’s folder'], ['orFolder', 'OR’s folder'],
    ['jaFolder', 'Join AIESEC’s folder'], ['lsFolder', 'LeadSeries’ folder'], ['gvsFolder', 'Global Village (summer)’s folder'], ['gvwFolder', 'Global Village (winter)’s folder']]) {
    out[k] = String(input?.[k] ?? GOOGLE_DEFAULTS[k] ?? '').trim();
    if (out[k] && !folderIdOf(out[k])) return { error: `${label} must be a Google Drive folder link (https://drive.google.com/drive/folders/…).` };
  }
  out.infoblastUrl = String(input?.infoblastUrl ?? GOOGLE_DEFAULTS.infoblastUrl).trim();
  if (out.infoblastUrl && !SHEET_RE.test(out.infoblastUrl)) return { error: 'The Infoblasting Tracker must be a Google Sheets link (https://docs.google.com/spreadsheets/d/…). Open the bit.ly link and copy the address it lands on.' };
  for (const k of ['essmTab', 'essmBdTab', 'synergyTab', 'designTab', 'driveFolder', 'exrepTab', 'medappTab', 'prTab', 'collabTab']) out[k] = String(input?.[k] ?? GOOGLE_DEFAULTS[k]).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100) || GOOGLE_DEFAULTS[k];
  return out;
}

/** Call the Apps Script: { ok, ... } from the script, or { ok: false, error } if it can't be reached. */
export async function callScript(s, action, payload = {}, timeoutMs = 25000) {
  const cfg = await getSync(s);
  if (!cfg.scriptUrl) return { ok: false, notSetUp: true, error: 'The Google connection (Apps Script) isn’t set up yet. A developer sets it up in Settings.' };
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow', signal: ctl.signal,
      body: JSON.stringify({ secret: cfg.secret, action, ...payload }) });
    const text = await r.text(); // the timeout covers the whole answer, not only its first bytes
    clearTimeout(t);
    try { return JSON.parse(text); } catch {
      return { ok: false, error: r.ok ? 'The script didn’t answer with JSON. Is it deployed as a web app with access for “Anyone”?' : `Google answered HTTP ${r.status}` };
    }
  } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'Google didn’t answer in time.' : String(e.message).slice(0, 300) }; }
}
/** An answer from an older script that doesn't know the action yet. */
export const oldScript = (out) => /unknown action|bad request/i.test(out?.error || '');

const label = (list, id) => list.find((x) => x.id === id)?.label || id || '';
// Keep text as text in Sheets (no formulas from data like "=…" or "+62…").
const cell = (v) => {
  if (v === null || v === undefined) return '';
  const t = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v);
  return /^[=+\-@]/.test(t) ? `'${t}` : t;
};
const STATUS = { active: 'Active', upcoming: 'Upcoming', ended: 'Ended', unsigned: 'Inactive (no signed LoA)', none: '' };

export function sheetRows(partners) {
  const pHead = ['Name', 'Status', 'Stakeholder group', 'Outreach', 'Contract start', 'Contract end', 'Market research', 'Category', 'Exclusive type',
    'Year', 'No logo placement obligation', 'Logo uploaded', 'Business sector (ID)', 'Business sector (EN)', 'Registered address', 'Postal code',
    'Bank', 'Account number', 'Account holder', 'Notes', 'PIC from AIESEC', 'Project support', 'MR Values', 'MR Vision', 'MR Current Focus',
    'MR Program', 'MR Total', 'Proposal link', 'MoM link', 'Contract link', 'Instagram', 'Last edited by', 'Last edited', 'ID'];
  const cHead = ['Partner', 'Role', 'Name', 'Title (ID)', 'Title (EN)', 'Phone', 'Email', 'Office address', 'Pronoun'];
  const pRows = []; const cRows = [];
  for (const p of partners) {
    pRows.push([p.name, STATUS[contractStatus(p)] ?? '', label(STAKEHOLDER_GROUPS, p.stakeholderGroup), p.outreach ? p.outreach[0].toUpperCase() + p.outreach.slice(1) : '',
      p.contractStart, p.contractEnd, p.marketResearchDate, label(CATEGORIES, p.category), p.exclusiveType, p.year ?? '', !!p.noLogoObligation,
      !!p.logos?.color, p.sectorId, p.sectorEn, p.address, p.postalCode, p.bankName, p.bankAccount, p.bankHolder, p.notes,
      p.picAiesec, (p.projectSupport || []).join(', '), p.mrValues ?? '', p.mrVision ?? '', p.mrFocus ?? '', p.mrProgram ?? '', mrTotal(p) || '',
      p.proposalLink, p.momLink, p.contractLink, p.igAccount,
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
  const out = await callScript(s, 'backup', { sheetUrl: cfg.sheetUrl, sentAt: new Date().toISOString(), ...sheetRows(partners) });
  const status = out.ok ? { ok: true, at: new Date().toISOString(), count: partners.length } : { ok: false, at: new Date().toISOString(), error: String(out.error || 'Sync failed').slice(0, 300) };
  await s.setSetting('sheetSyncStatus', status, null);
  return status;
}

/** Email a feedback message through the same Apps Script (MailApp). Returns 'sent' or why it wasn't. */
// e-mails sent in the last 24 hours (Google doesn't say when the daily allowance refills, so we estimate it from these)
export async function logMail(s, n) {
  const since = Date.now() - 24 * 3600e3;
  const log = ((await s.getSetting('mailLog')) || []).filter((x) => Date.parse(x.at) > since);
  log.push({ at: new Date().toISOString(), n }); await s.setSetting('mailLog', log.slice(-400), null);
}
export async function mailResetAt(s) {
  const since = Date.now() - 24 * 3600e3;
  const log = ((await s.getSetting('mailLog')) || []).filter((x) => Date.parse(x.at) > since);
  return log.length ? new Date(Math.min(...log.map((x) => Date.parse(x.at))) + 24 * 3600e3).toISOString() : null;
}
/** What someone sees when their e-mail couldn't go out because of the daily limit (or e-mails are switched off). */
export const MAIL_LIMIT_NOTICE = 'ERBD Site just hit its e-mail limit for today, so no e-mail went out. Please contact the person directly (WhatsApp or LINE).';
export const MAIL_OFF_NOTICE = 'E-mails from ERBD Site are switched off right now, so no e-mail went out. Please contact the person directly (WhatsApp or LINE).';
const LIMIT_RE = /too many times|quota|limit|exceed/i;
/** Developers can switch the site's e-mails off in Settings; on by default. */
export const mailIsOn = async (s) => (await s.getSetting('mailOn')) !== false;
export async function sendFeedbackMail(s, { to, subject, body }) {
  if (!to.length) return 'not sent: no developer email set';
  if (!(await mailIsOn(s))) return `not sent: ${MAIL_OFF_NOTICE}`;
  const q = await s.getSetting('mailQuota').catch(() => null);
  if (q && q.remaining === 0 && Date.now() - Date.parse(q.at) < 6 * 3600e3) return `not sent: ${MAIL_LIMIT_NOTICE}`;
  const out = await callScript(s, 'feedback', { to, subject, body });
  if (out.ok) { await logMail(s, to.length).catch(() => {}); return 'sent'; }
  if (LIMIT_RE.test(String(out.error || ''))) {
    await s.setSetting('mailQuota', { ...(q || {}), remaining: 0, at: new Date().toISOString() }, null).catch(() => {});
    return `not sent: ${MAIL_LIMIT_NOTICE}`;
  }
  return `not sent: ${String(out.error || 'the script refused it')}${oldScript(out) ? ' (update the Apps Script to the latest version)' : ''}`;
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

export { scriptSource, manifestSource } from './appsScript.js';

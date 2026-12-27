// LoAs and MoMs in Drive, in each functional's own folder:
//   (functional)/TEMPLATE/                                      drafts as Google Docs ([LoA] / [MoM] AIESEC in UI x Partner)
//   (functional)/FEB-JUL|AUG-JAN/Q1|Q2 Signed PR/AIESEC in UI x Partner/   the PDFs (numbered LoA, MoM)
// Functionals with a folder: PR, OR, NM, SBG, Partnership iCX, Partnership EwA. Projects (Join AIESEC, LeadSeries,
// Global Village summer/winter) have one folder each, not split by semester: TEMPLATE/ and AIESEC in UI x Partner/.
// Anyone else: the old layout (their department's folder, else ER's, in Q1 (Feb-Apr) … Q4 (Nov-Jan)).
// The same file is saved once: a second download or "Save to Drive" gets the link of the first.
import crypto from 'node:crypto';
import { getSync, callScript, folderIdOf } from './sheetSync.js';
import { todayJakarta } from '../../shared/partners.js';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export function quarterFolder(day = todayJakarta()) {
  const m = Number(day.slice(5, 7));
  return ['Q4 (Nov-Jan)', 'Q1 (Feb-Apr)', 'Q1 (Feb-Apr)', 'Q1 (Feb-Apr)', 'Q2 (May-Jul)', 'Q2 (May-Jul)', 'Q2 (May-Jul)',
    'Q3 (Aug-Oct)', 'Q3 (Aug-Oct)', 'Q3 (Aug-Oct)', 'Q4 (Nov-Jan)', 'Q4 (Nov-Jan)'][m - 1];
}
/** FEB-JUL (Q1 Feb–Apr, Q2 May–Jul) or AUG-JAN (Q1 Aug–Oct, Q2 Nov–Jan). */
export function semesterOf(day = todayJakarta()) {
  const m = Number(day.slice(5, 7));
  const first = m >= 2 && m <= 7;
  const q = first ? (m <= 4 ? 1 : 2) : (m >= 8 && m <= 10 ? 1 : 2);
  return { semester: first ? 'FEB-JUL' : 'AUG-JAN', q };
}
// the folders developers fill in (Settings → Google connection), and who they belong to
export const FUNCTIONAL_FOLDERS = [
  { key: 'prFolder', abbr: 'PR', label: 'PR' }, { key: 'nmFolder', abbr: 'NM', label: 'NM' }, { key: 'orFolder', abbr: 'OR', label: 'OR' },
  { key: 'bdFolder', abbr: 'SBG', label: 'SBG' }, { key: 'ewaFolder', abbr: 'EwA', label: 'Partnership EwA' }, { key: 'icxFolder', abbr: 'iCX', label: 'Partnership iCX' },
];
export const PROJECT_FOLDERS = [
  { key: 'jaFolder', label: 'Join AIESEC' }, { key: 'lsFolder', label: 'LeadSeries' },
  { key: 'gvsFolder', label: 'Global Village (summer)' }, { key: 'gvwFolder', label: 'Global Village (winter)' },
];
/** Which folder someone's documents go in, from their functional (and department). */
export function folderKeyOf(user = {}, day = todayJakarta()) {
  // the department chosen for this letter (FGL's number request) when it isn't the person's own
  const doc = String(user.docDept || '').trim();
  if (doc && doc !== String(user.dept || '').trim()) {
    return { LS: 'lsFolder', 'OC/CC': 'lsFolder', EwA: 'ewaFolder', iCX: 'icxFolder', BD: 'bdFolder' }[doc] || '';
  }
  const f = String(user.func || '').toLowerCase(), d = String(user.dept || '').trim();
  if (/public relations|^pr$/.test(f)) return 'prFolder';
  if (/network maintenance|^nm$/.test(f)) return 'nmFolder';
  if (/outreach|^or$/.test(f)) return 'orFolder';
  if (/strategic business growth|^sbg$/.test(f)) return 'bdFolder';
  if (/join aiesec/.test(f)) return 'jaFolder';
  if (/lead ?series/.test(f)) return 'lsFolder';
  if (/global village/.test(f)) return semesterOf(day).semester === 'FEB-JUL' ? 'gvsFolder' : 'gvwFolder';
  if (/partnership/.test(f) && d === 'iCX') return 'icxFolder';
  if (/partnership/.test(f) && d === 'EwA') return 'ewaFolder';
  return '';
}
export const partnerFolder = (partner) => `AIESEC in UI x ${String(partner || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}`;
/** Where a file goes: { folderId, path[], structured } (folderId empty = under the ERBD Site folder). */
export function placeFor(cfg, { user = {}, stage = 'draft', partner = '', day = todayJakarta() } = {}) {
  const key = folderKeyOf(user, day);
  const id = key && folderIdOf(cfg[key]);
  if (id) {
    const fn = FUNCTIONAL_FOLDERS.find((x) => x.key === key);
    const where = fn ? fn.label : PROJECT_FOLDERS.find((x) => x.key === key)?.label || key;
    if (stage === 'draft' || !partner) return { folderId: id, path: ['TEMPLATE'], structured: true, where };
    if (!fn) return { folderId: id, path: [partnerFolder(partner)], structured: true }; // a project: one folder
    const { semester, q } = semesterOf(day);
    return { folderId: id, path: [semester, `Q${q} Signed ${fn.abbr}`, partnerFolder(partner)], structured: true, where };
  }
  // no functional folder: the department's folder (EwA, iCX, BD), else ER's, by quarter
  const dept = String(user.docDept || user.dept || '').trim();
  const ownKey = { EwA: 'ewaFolder', iCX: 'icxFolder', BD: 'bdFolder', LS: 'lsFolder', 'OC/CC': 'lsFolder' }[dept];
  const own = folderIdOf(ownKey && cfg[ownKey]);
  if (own) return { folderId: own, path: [quarterFolder(day)], structured: false, where: dept };
  const fid = folderIdOf(cfg.loaFolder);
  return fid ? { folderId: fid, path: [quarterFolder(day)], structured: false, where: `ER’s LoA folder${dept && dept !== 'ER' ? ` (${dept} has no folder yet)` : ''}` }
    : { folderId: '', path: [cfg.driveFolder, 'LoAs', quarterFolder(day)], structured: false, where: 'the ERBD Site folder' };
}
/** @deprecated kept for older callers: the folder id for a department. */
export function folderFor(cfg, dept) { return placeFor(cfg, { user: { dept } }).folderId; }

const pending = new Map();
/** Save one document → { ok, url, folder } or { ok: false, error }.
 *  { buffer, filename, as: 'docx'|'pdf'|'gdoc', fallbackAs, stage: 'draft'|'final', partner, user, form, share } */
export const saveDocToDrive = (...a) => saveLoaToDrive(...a);
export async function saveLoaToDrive(s, { buffer, filename, as = 'docx', fallbackAs = null, stage = 'draft', partner = '', user = null, dept = '', form = null, share = 'view' }) {
  const who = user || { dept };
  const cfg = await getSync(s);
  const place = placeFor(cfg, { user: who, stage, partner });
  const kind = !place.structured && fallbackAs ? fallbackAs : as;
  // the same form (Word files differ in their timestamps) = the same file
  const key = crypto.createHash('sha1').update(form ? JSON.stringify(form) : buffer).update(filename).update(kind)
    .update(JSON.stringify([place.folderId, place.path])).digest('hex');
  const known = (await s.getSetting('driveFiles')) || {};
  if (known[key]) return { ok: true, ...known[key], again: true };
  if (pending.has(key)) return pending.get(key);
  const job = (async () => {
    const out = await callScript(s, 'saveFile', {
      name: filename, mimeType: DOCX, base64: buffer.toString('base64'), as: kind, share,
      ...(place.folderId ? { folderId: place.folderId, folder: place.path } : { folder: place.path }),
    }, 60000);
    if (!out.ok) return out;
    const rec = { url: out.url, folder: place.path.join(' / '), where: place.where || '', at: new Date().toISOString() };
    const now = (await s.getSetting('driveFiles')) || {};
    const keys = Object.keys(now);
    if (keys.length > 400) for (const k of keys.sort((a, b) => (now[a].at < now[b].at ? -1 : 1)).slice(0, 100)) delete now[k];
    await s.setSetting('driveFiles', { ...now, [key]: rec });
    return { ok: true, ...rec };
  })().finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

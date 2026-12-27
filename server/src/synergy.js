// Marketing synergy tracker, tab "7 | medpar igs & feeds req": one request row per content type (IG Story / IG Feed),
// on the first empty row of the current month's section (e.g. "December 26"). The red columns (M–O) are never touched.
import { callScript, getSync } from './sheetSync.js';
import { MONTHS } from './essm.js';
import { todayJakarta } from '../../shared/partners.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Mon, Dec 21" like the sheet's own Date Added. */
export const sheetDate = (iso) => { const d = new Date(`${iso}T00:00:00Z`); return `${DAYS[d.getUTCDay()]}, ${MON3[d.getUTCMonth()]} ${d.getUTCDate()}`; };
export const sectionLabel = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`; // "December 26"

/** Month sections: { 'December 26': { header, rows: [{ row, no, taken }] } } (rows are 1-based; taken = Department or Partner filled). */
export function parseSynergy(values) {
  const sections = {};
  let cur = null;
  values.forEach((r, i) => {
    const b = String(r[1] || '').trim();
    if (/^[A-Z][a-z]+ \d{2}$/.test(b) && MONTHS.includes(b.split(' ')[0])) { cur = sections[b] = { header: i + 1, rows: [] }; return; }
    if (cur && /^\d+$/.test(b)) cur.rows.push({ row: i + 1, no: Number(b), taken: !!(String(r[2] || '').trim() || String(r[5] || '').trim()) });
  });
  return sections;
}

/** Write the request rows. requests: [{ dept, name, partner, ig, qty, contentUrl, sticker, proposed, details }] */
export async function addSynergyRequests(s, requests, today = todayJakarta()) {
  const cfg = await getSync(s);
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.synergyUrl, tab: cfg.synergyTab, maxCols: 16 });
  if (!read.ok) return { ok: false, error: read.error, notSetUp: read.notSetUp };
  const label = sectionLabel(today);
  const sec = parseSynergy(read.values)[label];
  if (!sec) return { ok: false, error: `The marketing synergy sheet has no “${label}” section yet. Ask MKT to add it.` };
  const free = sec.rows.filter((r) => !r.taken);
  if (free.length < requests.length) return { ok: false, error: `No empty rows left in the ${label} section of the marketing synergy sheet.` };
  const writes = requests.map((q, i) => ({
    row: free[i].row, col: 3, mustBeEmptyCol: 6,
    // C Department, D Name, E Date added, F Partner, G IG, H Quantity, I Link to content, J Link sticker, K Proposed date & time, L Details
    values: [q.dept, q.name, sheetDate(today), q.partner, q.ig || '-', q.qty, q.contentUrl ? 'Here' : '-', q.sticker || '-', q.proposed, q.details || '-'],
    links: q.contentUrl ? { 6: q.contentUrl } : {},
  }));
  const out = await callScript(s, 'writeRows', { sheetUrl: cfg.synergyUrl, tab: cfg.synergyTab, writes }, 40000);
  if (!out.ok) return { ok: false, error: out.locked ? `Can’t write to the marketing synergy sheet: ${out.error} Ask MKT to add ${out.account || 'the ER Google account'} to that protection’s editors (Data → Protect sheets and ranges), or download the brief and request by hand.` : out.error };
  if (out.skipped?.length) return { ok: false, error: 'Someone filled those rows at the same moment. Try again.' };
  return { ok: true, section: label, rows: writes.map((w) => w.row), sheetUrl: cfg.synergyUrl };
}

/** "6 | content request": month headers in column C ("December 26"); a request row has a checkbox in B and C/F empty. */
export function parseDesign(values) {
  const sections = {};
  let cur = null;
  values.forEach((r, i) => {
    const c = String(r[2] || '').trim();
    if (/^[A-Z][a-z]+ \d{2}$/.test(c) && MONTHS.includes(c.split(' ')[0])) { cur = sections[c] = { header: i + 1, rows: [] }; return; }
    const box = String(r[1] || '').trim().toUpperCase();
    if (cur && (box === 'TRUE' || box === 'FALSE')) cur.rows.push({ row: i + 1, taken: !!(c || String(r[5] || '').trim()) });
  });
  return sections;
}

/** Add the design request (with the Content Brief link) to "6 | content request". */
export async function addDesignRequest(s, q, today = todayJakarta()) {
  const cfg = await getSync(s);
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.synergyUrl, tab: cfg.designTab, maxCols: 14 });
  if (!read.ok) return { ok: false, error: read.error, notSetUp: read.notSetUp };
  const label = sectionLabel(today);
  const sec = parseDesign(read.values)[label];
  if (!sec) return { ok: false, error: `The “${cfg.designTab}” tab has no “${label}” section yet. Ask MKT to add it.` };
  const free = sec.rows.find((r) => !r.taken);
  if (!free) return { ok: false, error: `No empty rows left in the ${label} section of “${cfg.designTab}”.` };
  // C Department, D Name, E Date added, F Task, G Details, H Request to, I Deadline, J Benchmark/data (the brief)
  const write = { row: free.row, col: 3, mustBeEmptyCol: 6,
    values: [q.dept, q.name, sheetDate(today), q.task, q.details || '-', q.requestTo || 'BM', q.deadline ? sheetDate(q.deadline) : '-', q.briefUrl ? 'Here' : '-'],
    links: q.briefUrl ? { 7: q.briefUrl } : {} };
  const out = await callScript(s, 'writeRows', { sheetUrl: cfg.synergyUrl, tab: cfg.designTab, writes: [write] }, 40000);
  if (!out.ok) return { ok: false, error: out.locked ? `Can’t write to “${cfg.designTab}”: ${out.error} Ask MKT to add ${out.account || 'the ER Google account'} to that protection’s editors.` : out.error };
  if (out.skipped?.length) return { ok: false, error: 'Someone filled that row at the same moment. Try again.' };
  return { ok: true, section: label, row: free.row };
}

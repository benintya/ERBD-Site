// ESSM: put each partner's contract period into the ESSM sheet: ER's groups in "[ER] 1.1 Market Research & Pre-Experience",
// BD's groups (companies) in "[BD] 1.1 Market Research & Pre-Experience Partners" (each tab has its own column layout),
// in the month section of the month its contract starts, on the first empty row of that section.
// The site keeps a queue (partner + contract start). Each run reads the sheet; if the sheet is locked
// (1st–3rd: ESSM locked for review), nothing is written and the queue waits for the next run.
// Names already in that month count as the same partner when they match (even shortened: "PT PHP" = "PT Pertamina Hall Prime");
// unsure matches wait for a developer to say "same" or "different".
// After a row is written or matched, later edits on the site update that row: only the cells whose value changed
// since the site last wrote it, so whatever people typed in other cells stays. The row is found again by name if
// rows were inserted or moved.
import { callScript, getSync } from './sheetSync.js';
import { essmGroupLabel, groupTab, PROJECT_SUPPORT, PROJECT_SUPPORT_BD, BD_STEPS, contractStatus, isInactive, loaSigned, todayJakarta, mrTotal } from '../../shared/partners.js';
import { bestMatch, normalizeName } from '../../shared/match.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON3 = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// ESSM's own dropdown words for stakeholder groups
const COL = { no: 2, name: 3 }; // B, C (1-based)
export const FIRST_COL = 3; // values written from column C

/** ESSM's term runs February → January. The term that includes `date`. */
export function termOf(date = todayJakarta()) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 2 ? y : y - 1;
  return { from: `${start}-02-01`, to: `${start + 1}-01-31` };
}
const monthName = (iso) => MONTHS[Number(iso.slice(5, 7)) - 1];
const mon3 = (iso) => (iso ? `${MON3[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}` : '');

/** Month sections of the ESSM tab: { February: { header, rows: [{ row, no, name }] }, … } (rows are 1-based). */
export function parseEssm(values) {
  const sections = {};
  let cur = null;
  values.forEach((r, i) => {
    const b = String(r[COL.no - 1] || '').trim();
    const head = b.match(/^👇?\s*([A-Za-z]+)\s*$/);
    if (head && MONTHS.includes(cap(head[1]))) { cur = sections[cap(head[1])] = { header: i + 1, rows: [] }; return; }
    if (cur && /^\d+$/.test(b)) cur.rows.push({ row: i + 1, no: Number(b), name: String(r[COL.name - 1] || '').trim() });
  });
  return sections;
}
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

// ESSM's Active/Inactive: Inactive when the partnership ended or (for partners made on the site) there's no signed
// LoA. A partner that came from ESSM without a signed LoA on the site keeps ESSM's own status (null = leave the cell),
// because ESSM may have the signature the site doesn't know about yet.
const essmStatus = (p) => (contractStatus(p) === 'ended' ? 'Inactive' : !loaSigned(p) ? (p.fromEssm ? null : 'Inactive') : 'Active');
/** The cells from column C to AV for one partner period. null = leave the cell alone (formulas). */
export function essmRow(p, start, { reraise = false } = {}) {
  const contact = (p.contacts || []).find((c) => c.role === 'representative') || (p.contacts || [])[0] || {};
  const support = (p.projectSupport || []).filter((x) => PROJECT_SUPPORT.includes(x)).slice(0, 11);
  const v = new Array(46).fill(null);
  const set = (col, val) => { v[col - FIRST_COL] = val; };
  set(3, p.name); set(4, p.picAiesec || ''); set(5, essmGroupLabel(p.stakeholderGroup));
  for (let i = 0; i < 11; i++) set(6 + i, support[i] || ''); // F–P
  set(17, contact.name || ''); set(18, contact.email || '-'); set(19, contact.phone ? `'${contact.phone}` : '');
  set(20, p.marketResearchDate || '');
  set(22, reraise ? 'Re-raise' : 'New Sales');
  set(24, essmStatus(p)); // Y
  set(26, p.outreach === 'passive' ? 'Passive' : p.outreach === 'active' ? 'Active' : '');
  [p.mrValues, p.mrVision, p.mrFocus, p.mrProgram].forEach((x, i) => set(29 + i, x ?? ''));
  set(35, !!p.marketResearchDate); // AI Research done
  set(36, !!(p.proposalLink || p.contractLink)); // AJ Approaching
  set(38, p.proposalLink ? 'Here' : ''); // AL ('' is only written when the site had a link there: removed on the site)
  set(39, !!p.momLink); // AM Sales meeting
  set(42, p.momLink ? 'Here' : ''); // AP
  set(43, loaSigned(p) || null); // AQ Contract signed: ticked when the site has an LoA link or “LoA signed”; never unticked from here
  set(46, p.contractLink ? 'Here' : ''); // AT
  set(47, mon3(start)); set(48, mon3(p.contractEnd)); // AU, AV
  const links = {};
  if (p.proposalLink) links[38 - FIRST_COL] = p.proposalLink;
  if (p.momLink) links[42 - FIRST_COL] = p.momLink;
  if (p.contractLink) links[46 - FIRST_COL] = p.contractLink;
  return { values: v, links, mrTotal: mrTotal(p) };
}

/** BD's tab: the cells from column C to BP. */
export function bdRow(p, start, { reraise = false } = {}) {
  const contact = (p.contacts || []).find((c) => c.role === 'representative') || (p.contacts || [])[0] || {};
  const v = new Array(BD_WIDTH).fill(null);
  const set = (col, val) => { v[col - FIRST_COL] = val; };
  const links = {};
  const link = (col, url) => { set(col, url ? 'Link' : ''); if (url) links[col - FIRST_COL] = url; }; // '' only goes out when the site had a link there
  set(3, p.name); set(4, essmGroupLabel(p.stakeholderGroup));
  set(5, (p.projectSupport || []).filter((x) => PROJECT_SUPPORT_BD.includes(x)).join(', ')); // E: prospected (dropdown)
  set(14, contact.name || ''); set(15, contact.email || '-'); set(16, contact.phone ? `'${contact.phone}` : ''); // N–P
  set(17, p.picAiesec || ''); set(18, p.marketResearchDate || ''); // Q, R
  set(20, reraise ? 'Re-raise' : 'New Sales'); // T
  set(22, essmStatus(p)); // V
  set(24, p.outreach === 'passive' ? 'Passive' : p.outreach === 'active' ? 'Active' : ''); // X
  [p.mrValues, p.mrVision, p.mrFocus, p.mrProgram].forEach((x, i) => set(27 + i, x ?? '')); // AA–AD
  // the sales checklist: AI outreaching, AL reply, AO proposal (+AR link), AS meeting (+AV link), AW follow-up, AZ signed (+BC, BD links)
  // a partner with a contract period got this far, so outreaching and a reply happened
  const did = (id) => !!p[id];
  set(35, true); set(38, true);
  set(41, did('bdProposal') || !!p.proposalLink); link(44, p.proposalLink);
  set(45, did('bdMeeting') || !!p.momLink); link(48, p.momLink);
  set(49, did('bdFollowUp'));
  set(52, loaSigned(p) || null); link(55, p.contractLink); link(56, p.invoiceLink); // AZ signed: ticked when signed; never unticked from here
  set(57, mon3(start)); set(58, mon3(p.contractEnd)); // BE, BF
  PROJECT_SUPPORT_BD.forEach((x, i) => set(60 + i, (p.finalSupport || []).includes(x))); // BH–BP
  return { values: v, links, mrTotal: mrTotal(p) };
}
const BD_WIDTH = 68 - FIRST_COL + 1; // C..BP
export const TABS = {
  er: { row: essmRow, cfgTab: 'essmTab', maxCols: 50, linkCols: [38, 42, 46] },
  bd: { row: bdRow, cfgTab: 'essmBdTab', maxCols: 70, linkCols: [44, 48, 55, 56] },
};
export const rowFor = (p, start, opts) => TABS[groupTab(p.stakeholderGroup)].row(p, start, opts);
export const entryTab = (e) => e?.tab || 'er';

/** What a run would do for every partner period in this term (no writing). */
export function planEssm(partners, sections, today = todayJakarta(), tab = 'er') {
  const term = termOf(today);
  const items = [];
  const taken = new Map(); // month → rows already planned this run
  for (const p of partners) {
    if (groupTab(p.stakeholderGroup) !== tab) continue;
    let start = p.contractStart;
    // imported from ESSM: the period is the ESSM month ('2026-03'), until contract dates in that month are filled in
    const imp = Object.keys(p.essm?.entries || {}).find((k) => k.length === 7 && p.essm.entries[k].how === 'imported');
    if (imp && (!start || start.slice(0, 7) === imp)) start = imp;
    if (!start) continue;
    const key = `${p.id}:${start}`;
    const base = { key, tab, partnerId: p.id, name: p.name, start, month: start ? monthName(start) : '', reraise: (p.essm?.reraised || []).includes(start) };
    if (!sections) { items.push({ ...base, state: 'error', note: `the ${tab.toUpperCase()} tab isn’t in the ESSM spreadsheet` }); continue; }
    const e0 = p.essm?.entries?.[start];
    const entry = e0 && entryTab(e0) === tab ? e0 : null;
    if (entry) { items.push(planUpdate(p, start, entry, sections[entry.month || base.month], base)); continue; }
    if (start < term.from) continue; // earlier ESSM terms: not this sheet
    // a later term (from February) has its own sheet: say so instead of skipping quietly
    if (start > term.to) { items.push({ ...base, state: 'waiting', note: `starts in the next ESSM term (${base.month} ${start.slice(0, 4)})` }); continue; }
    // contracts starting later this term (new or re-raised) go in right away, in the month they start
    const missing = ['picAiesec', 'stakeholderGroup', 'marketResearchDate', 'outreach'].filter((k) => !p[k]);
    const sec = sections[base.month];
    if (!sec) { items.push({ ...base, state: 'error', note: `no “${base.month}” section in ESSM` }); continue; }
    const notSame = p.essm?.notSame?.[start] || [];
    const there = sec.rows.filter((r) => r.name && !notSame.includes(r.name));
    const best = [p.name, ...(p.aliases || [])].map((n) => bestMatch(n, there)).sort((a, b) => b.score - a.score)[0];
    if (best.verdict === 'same') { items.push({ ...base, state: 'matched', row: best.item.row, as: best.item.name, score: best.score }); continue; }
    if (best.verdict === 'maybe') { items.push({ ...base, state: 'ask', row: best.item.row, as: best.item.name, score: best.score }); continue; }
    const used = taken.get(base.month) || new Set();
    const free = sec.rows.find((r) => !r.name && !used.has(r.row));
    if (!free) { items.push({ ...base, state: 'error', note: `no empty row left in the ${base.month} section` }); continue; }
    used.add(free.row); taken.set(base.month, used);
    items.push({ ...base, state: 'write', row: free.row, no: free.no, missing });
  }
  return items;
}

/** The sheet row of a partner period the site already wrote or matched: same row if the name is still there,
 *  else wherever that name (or the partner's name now) is in the month's section. */
export function locateRow(entry, sec, p) {
  if (!sec) return null;
  const names = [entry.name, entry.as, p.name].filter(Boolean).map(normalizeName);
  const same = (r) => r.name && names.includes(normalizeName(r.name));
  const atRow = entry.row && sec.rows.find((r) => r.row === entry.row);
  if (atRow && same(atRow)) return atRow;
  // rows written by v1.10.0 didn't record the name: trust the row number if there's still a partner on it
  if (atRow && atRow.name && !entry.name && !entry.as) return atRow;
  const byName = sec.rows.find(same);
  if (byName) return byName;
  const best = bestMatch(p.name, sec.rows.filter((r) => r.name));
  return best.verdict === 'same' ? best.item : null;
}

const cellKey = (v, link) => `${v === null || v === undefined ? '' : String(v)}|${link || ''}`;
// Cells to write: changed since the last write; without a record of the last write, every cell the site has a value for
// (`careful`: skip blanks so a matched row keeps what people typed).
export function changedCells(row, before, careful) {
  const cells = new Array(row.values.length).fill(null);
  const links = {};
  row.values.forEach((v, i) => {
    if (v === null) return;
    if (before?.values) {
      if (cellKey(before.values[i], before.links?.[i]) === cellKey(v, row.links[i])) return;
    } else if (careful && (v === '' || v === '-' || v === false)) return;
    cells[i] = v;
    if (row.links[i]) links[i] = row.links[i];
  });
  return { cells, links, count: cells.filter((c) => c !== null).length };
}

function planUpdate(p, start, entry, sec, base) {
  const at = locateRow(entry, sec, p);
  const note = entry.how === 'matched' ? `matched “${entry.as}”` : '';
  if (!at) return { ...base, state: 'lost', row: entry.row, note: `can’t find “${entry.name || entry.as || p.name}” in the ${base.month} section any more` };
  const row = rowFor(p, start, { reraise: base.reraise });
  if (!entry.values && entry.how === 'matched' && !(p.updatedAt && entry.at && p.updatedAt > entry.at)) {
    return { ...base, state: 'done', row: at.row, note, baseline: true }; // matched, not edited since: just remember the values
  }
  const ch = changedCells(row, entry.values ? entry : null, entry.how === 'matched');
  if (!ch.count) return { ...base, state: 'done', row: at.row, note, moved: at.row !== entry.row };
  return { ...base, state: 'update', row: at.row, note, cells: ch.cells, links: ch.links, count: ch.count };
}

/* ---------- links: the site and ESSM hold the same links ----------
   Pitch deck / proposal, MoM, LoA (and BD's invoice) links are kept the same on both sides, for every partner row the
   site already wrote or matched. Each link cell is compared with what both sides held at the last sync:
   - only ESSM changed it (pasted, revised or removed there): the site takes ESSM's (a removed link is removed here);
   - only the site changed it: ESSM gets the site's (a link removed here is cleared there);
   - both changed it: the site's wins.
   A cell counts as removed in ESSM only when it's empty, so a cell whose link the sheet can't show isn't taken as removed.
   An LoA link removed in ESSM also unticks "LoA signed", so the partner turns Inactive. Contacts are never read from ESSM. */
const LINK_FIELDS = { er: { 38: 'proposalLink', 42: 'momLink', 46: 'contractLink' }, bd: { 44: 'proposalLink', 48: 'momLink', 55: 'contractLink', 56: 'invoiceLink' } };
export const LINK_LABELS = { proposalLink: 'pitch deck', momLink: 'MoM', contractLink: 'LoA', invoiceLink: 'invoice' };
const URL_RE = /^https?:\/\/\S+$/;
const linksOf = (read) => { const out = {}; for (const [k, u] of Object.entries(read?.links || {})) { const [r, c] = k.split(',').map(Number); (out[r] ||= {})[c] = u; } return out; };
/** What ESSM's cell holds: the link, '' (empty cell, or "Here"/"Link" whose link was removed), or undefined (other text
 *  without a link: leave it). The word without a link counts as removed only when this read shows links at all
 *  (seeLinks), so an older Google script that can't read links never empties the site's links. */
function essmLink(read, links, row, col, seeLinks) {
  const u = String(links[row]?.[col] || '').trim(); if (URL_RE.test(u)) return u;
  const text = String(read.values?.[row - 1]?.[col - 1] ?? '').trim();
  if (!text || text === '-') return '';
  if (URL_RE.test(text)) return text;
  if (seeLinks && /^(here|link)$/i.test(text)) return '';
  return undefined;
}
async function syncLinks(s, partners, tab, read, { push = false, sheetUrl = '', tabName = '' } = {}) {
  const links = linksOf(read); const updated = []; const writes = []; const seeLinks = !!read?.links && typeof read.links === 'object'; // scripts that read links answer with a links object (maybe empty)
  const word = tab === 'bd' ? 'Link' : 'Here';
  for (const p of partners) {
    const entries = Object.entries(p.essm?.entries || {}).filter(([, e]) => (e.tab || 'er') === tab && e.row);
    if (!entries.length) continue;
    const changes = {}; const said = []; const essm = { ...p.essm, entries: { ...p.essm.entries } }; let snap = false;
    const mine = [];
    for (const [start, e] of entries) {
      const rowName = String(read.values?.[e.row - 1]?.[COL.name - 1] || '').trim();
      const names = [e.name, e.as, p.name, ...(p.aliases || [])].filter(Boolean);
      if (!rowName || !(names.some((n) => normalizeName(n) === normalizeName(rowName)) || bestMatch(rowName, names.map((name) => ({ name }))).verdict === 'same')) continue; // the row moved: the next run finds it
      const hasBase = !!e.values;
      for (const [col, field] of Object.entries(LINK_FIELDS[tab])) {
        const E = essmLink(read, links, e.row, Number(col), seeLinks); if (E === undefined) continue;
        const i = Number(col) - FIRST_COL; const S = (changes[field] ?? p[field]) || ''; const L = (hasBase ? e.links?.[i] : undefined) || '';
        const remember = (u) => { // both sides now hold u
          const ne = essm.entries[start] = { ...essm.entries[start] };
          ne.links = { ...(ne.links || {}) }; if (u) ne.links[i] = u; else delete ne.links[i];
          if (ne.values) { ne.values = [...ne.values]; ne.values[i] = u ? word : ''; }
          snap = true;
        };
        if (E === S) { if (hasBase && L !== E) remember(E); continue; }
        const essmChanged = hasBase ? E !== L : !!E && !S; // no record of the last sync: only fill an empty site field
        const siteChanged = hasBase ? S !== L : false;
        if (essmChanged && !siteChanged) {
          changes[field] = E; remember(E);
          said.push(`${LINK_LABELS[field]} link ${!E ? 'removed' : !S ? 'added' : 'changed'}`);
          if (field === 'contractLink' && !E && p.contractSigned) changes.contractSigned = false;
        } else if (siteChanged && push) {
          mine.push({ row: e.row, col: Number(col), value: S ? word : '', link: S, start, i });
        }
      }
    }
    if (Object.keys(changes).length) {
      const saved = await s.updatePartner(p.id, { ...p, ...changes }, null, { name: 'ESSM', role: 'system' });
      if (!saved) continue;
      Object.assign(p, saved);
      updated.push({ id: p.id, name: p.name, said });
    }
    for (const w of mine) writes.push({ ...w, p, essm });
    if (snap && !mine.length) { await s.setEssm(p.id, essm); p.essm = essm; }
    else if (snap || mine.length) p._essm = essm;
  }
  // the site's own changes, cell by cell (only link cells; the rest goes with the next ESSM run)
  if (writes.length && sheetUrl) {
    const out = await callScript(s, 'writeRows', { sheetUrl, tab: tabName, writes: writes.map((w) => ({ row: w.row, col: w.col, values: [w.value], links: w.link ? { 0: w.link } : {} })) }, 30000);
    if (out.ok) for (const w of writes) {
      if (!out.done.includes(w.row)) continue;
      const ne = w.essm.entries[w.start] = { ...w.essm.entries[w.start] };
      ne.links = { ...(ne.links || {}) }; if (w.link) ne.links[w.i] = w.link; else delete ne.links[w.i];
      if (ne.values) { ne.values = [...ne.values]; ne.values[w.i] = w.value; }
    }
  }
  for (const p of partners) if (p._essm) { await s.setEssm(p.id, p._essm); p.essm = p._essm; delete p._essm; }
  return { updated, pushed: writes.length };
}
/** Bring links typed, changed or removed in ESSM to the site, and (push) send the site's link changes to ESSM.
 *  Partner Database's Refresh, the daily job, and after a partner is saved. */
export async function syncEssmLinks(s, { push = false, actor = { name: 'ESSM', role: 'system' } } = {}) {
  const cfg = await getSync(s); if (!cfg.essmUrl) return { ok: false, updated: [] };
  const partners = await s.listPartners(); const updated = []; let pushed = 0;
  for (const [tab, L] of Object.entries(TABS)) {
    if (!partners.some((p) => Object.values(p.essm?.entries || {}).some((e) => (e.tab || 'er') === tab && e.row))) continue;
    const read = await callScript(s, 'readTab', { sheetUrl: cfg.essmUrl, tab: cfg[L.cfgTab], maxCols: L.maxCols, linkCols: L.linkCols });
    if (!read.ok) continue;
    const r = await syncLinks(s, partners, tab, read, { push, sheetUrl: cfg.essmUrl, tabName: cfg[L.cfgTab] });
    updated.push(...r.updated); pushed += r.pushed;
  }
  if (updated.length) await s.audit(actor, 'essm.links', 'partner', null, `Updated from ESSM: ${updated.map((x) => `${x.name} (${x.said.join(', ')})`).join('; ')}`);
  return { ok: true, updated, pushed };
}
export const pullEssmLinks = (s) => syncEssmLinks(s);

/** Read both ESSM tabs (ER and BD), then (if `write`) write the rows the plan says, and remember them on each partner.
 *  only: keys to handle (default: all). Returns { ok, locked, items, written, error }. */
export async function runEssm(s, { write = false, only = null, today = todayJakarta() } = {}) {
  const cfg = await getSync(s);
  let partners = await s.listPartners();
  const items = [], written = [], skipped = [], errors = [];
  let locked = false, anyRead = false, notSetUp = false;
  const seen = []; // every partner row in the tabs read, for the re-raise count
  for (const [tab, L] of Object.entries(TABS)) {
    if (!partners.some((p) => groupTab(p.stakeholderGroup) === tab)) continue;
    const read = await callScript(s, 'readTab', { sheetUrl: cfg.essmUrl, tab: cfg[L.cfgTab], maxCols: L.maxCols, linkCols: L.linkCols });
    if (!read.ok && /No tab named/.test(read.error || '')) { items.push(...planEssm(partners, null, today, tab)); continue; }
    if (!read.ok) { errors.push(read.error); notSetUp ||= !!read.notSetUp; continue; }
    anyRead = true;
    try { await syncLinks(s, partners, tab, read); } catch { /* links again next time */ } // ESSM's link changes first; the site's go with this run
    const sections = parseEssm(read.values);
    seen.push(...sheetRows(read.values, sections, tab));
    const plan = planEssm(partners, sections, today, tab);
    if (!write) { items.push(...plan); continue; }
    const r = await writeTab(s, cfg[L.cfgTab], cfg.essmUrl, plan, partners, only);
    if (r.error) { errors.push(r.error); locked ||= !!r.locked; items.push(...plan); continue; }
    written.push(...r.written); skipped.push(...(r.skipped || []));
    partners = r.partners;
    items.push(...planEssm(partners, sections, today, tab));
  }
  if (!anyRead && errors.length) return finish(s, { ok: false, error: errors[0], notSetUp, locked, items }, write);
  if (seen.length) await s.setSetting('essmReraise', reraiseCounts(partners, seen), null);
  if (!write) return { ok: true, items, error: errors[0] || '' };
  return finish(s, { ok: !errors.length, locked, error: errors[0] || '', items, written, skipped }, write);
}

// Sales status column: ER's V, BD's T
const STATUS_COL = { er: 22, bd: 20 };
function sheetRows(values, sections, tab) {
  return Object.values(sections).flatMap((sec) => sec.rows.filter((r) => r.name)
    .map((r) => ({ name: r.name, reraise: /re-?raise/i.test(String(values[r.row - 1]?.[STATUS_COL[tab] - 1] || '')) })));
}
/** Times each partner was re-raised, as ESSM shows it: rows marked "Re-raise", or the same partner in more than one row. */
export function reraiseCounts(partners, rows) {
  const out = {};
  for (const p of partners) {
    const names = [p.name, ...(p.aliases || [])];
    const mine = rows.filter((r) => names.some((n) => normalizeName(n) === normalizeName(r.name)) || bestMatch(r.name, names.map((name) => ({ name }))).verdict === 'same');
    const n = Math.max(mine.length - 1, mine.filter((r) => r.reraise).length, (p.essm?.reraised || []).length);
    if (n > 0) out[p.id] = n;
  }
  return out;
}

async function writeTab(s, tabName, sheetUrl, items, partners, only) {
  const tab = items[0]?.tab || 'er';
  const todo = items.filter((it) => ['write', 'matched', 'update'].includes(it.state) && (!only || only.includes(it.key)));
  const quiet = items.filter((it) => it.state === 'done' && (it.baseline || it.moved));
  const byId = Object.fromEntries(partners.map((p) => [p.id, p]));
  const writes = todo.filter((it) => it.state === 'write' || it.state === 'update').map((it) => {
    if (it.state === 'update') return { row: it.row, col: FIRST_COL, values: it.cells, links: it.links, key: it.key };
    const r = rowFor(byId[it.partnerId], it.start, { reraise: it.reraise });
    return { row: it.row, col: FIRST_COL, values: r.values, links: r.links, mustBeEmptyCol: COL.name, key: it.key };
  });
  let out = { ok: true, done: [], skipped: [] };
  if (writes.length) out = await callScript(s, 'writeRows', { sheetUrl, tab: tabName, writes: writes.map(({ key, ...w }) => w) }, 40000);
  if (!out.ok) return { error: out.error, locked: !!out.locked };
  const written = [];
  const remember = async (p, start, entry) => {
    p.essm = { ...(p.essm || {}), entries: { ...(p.essm?.entries || {}), [start]: { ...entry, tab } } };
    await s.setEssm(p.id, p.essm);
  };
  for (const it of todo) {
    const p = byId[it.partnerId];
    const wrote = (it.state === 'write' || it.state === 'update') && out.done.includes(it.row);
    if (!wrote && it.state !== 'matched') continue;
    const r = rowFor(p, it.start, { reraise: it.reraise });
    const old = p.essm?.entries?.[it.start] || {};
    const how = it.state === 'write' ? 'written' : it.state === 'matched' ? 'matched' : old.how;
    const entry = { ...old, month: it.month, row: it.row, how, name: p.name, values: r.values, links: r.links, at: new Date().toISOString() };
    if (it.state === 'matched') entry.as = it.as;
    await remember(p, it.start, entry);
    written.push({ key: it.key, how: it.state, row: it.row, tab });
  }
  for (const it of quiet) { // remember where the row is now / what a matched row holds, without writing
    const p = byId[it.partnerId]; const old = p.essm.entries[it.start];
    const r = rowFor(p, it.start, { reraise: it.reraise });
    await remember(p, it.start, { ...old, row: it.row, ...(it.baseline ? { name: p.name, values: r.values, links: r.links } : {}) });
  }
  return { written, skipped: out.skipped, partners: Object.values(byId) };
}
async function finish(s, result, wrote) {
  if (wrote) await s.setSetting('essmStatus', { at: new Date().toISOString(), ok: result.ok, locked: !!result.locked, error: result.error || '', written: result.written?.length || 0 }, null);
  return result;
}

/** A developer's answer to "is this the same partner?". */
export async function confirmEssm(s, partnerId, start, same, as) {
  const p = await s.getPartner(partnerId);
  if (!p) return null;
  const essm = { ...(p.essm || {}) };
  if (same) { const r = rowFor(p, start); essm.entries = { ...(essm.entries || {}), [start]: { month: monthName(start), row: null, how: 'matched', tab: groupTab(p.stakeholderGroup), as, name: p.name, values: r.values, links: r.links, at: new Date().toISOString() } }; }
  else essm.notSame = { ...(essm.notSame || {}), [start]: [...new Set([...(essm.notSame?.[start] || []), as])] };
  await s.setEssm(partnerId, essm);
  return essm;
}

/** Forget where a partner period was in ESSM, so the next run finds (or adds) it again. */
export async function forgetEssm(s, partnerId, start) {
  const p = await s.getPartner(partnerId);
  if (!p) return null;
  const entries = { ...(p.essm?.entries || {}) };
  delete entries[start];
  await s.setEssm(partnerId, { ...(p.essm || {}), entries });
  return true;
}

/** A developer says where a partner's row is ("it's row 214"): remember that row, so the next run updates it. */
export async function relinkEssm(s, partnerId, start, rowNo) {
  const p = await s.getPartner(partnerId);
  const entry = p?.essm?.entries?.[start];
  if (!entry) return { error: 'Partner not found' };
  const cfg = await getSync(s);
  const L = TABS[entryTab(entry)];
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.essmUrl, tab: cfg[L.cfgTab], maxCols: L.maxCols });
  if (!read.ok) return { error: read.error };
  const sec = parseEssm(read.values)[entry.month];
  const row = sec?.rows.find((r) => r.row === rowNo);
  if (!row) return { error: `Row ${rowNo} isn’t in the ${entry.month} section of ESSM.` };
  if (!row.name) return { error: `Row ${rowNo} is empty. To add the partner as a new row instead, press “Add as new”.` };
  await s.setEssm(partnerId, { ...p.essm, entries: { ...p.essm.entries, [start]: { ...entry, row: rowNo, name: row.name } } });
  return { ok: true, name: row.name };
}

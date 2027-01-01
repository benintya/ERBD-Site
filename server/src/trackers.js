// Trackers: ExRep and MedApp (AIESEC in Indonesia's national sheets, our "AIESEC in UI" tab), Collabs (ESSM's
// "[ER] 1.4 Initiative with Strategic Alliances"), and press release requests (MedApp sheet's "Press Release Request").
// Each tab is month blocks: a row with the month's name in column B, a header row ("No", …), then numbered rows.
// The site reads them, and writes a submission into the first empty row of the right month. It never edits others' rows.
import { callScript, getSync } from './sheetSync.js';
import { MONTHS, termOf } from './essm.js';
import { todayJakarta } from '../../shared/partners.js';

export const KINDS = {
  exrep: { urlKey: 'exrepUrl', tabKey: 'exrepTab', label: 'External representation', maxCols: 12,
    cols: ['event', 'date', 'partner', 'attendees', 'rep', 'adv', 'summary', 'proof', 'valid'], linkCol: 'proof', validCol: 'valid' },
  medapp: { urlKey: 'medappUrl', tabKey: 'medappTab', label: 'Media appearance', maxCols: 13,
    cols: ['filled', 'pic', 'focus', 'detail', 'type', 'platform', 'partner', 'published', 'link', 'valid'], linkCol: 'link', validCol: 'valid' },
  collab: { urlKey: 'essmUrl', tabKey: 'collabTab', label: 'Initiatives with strategic alliances', maxCols: 11,
    cols: ['partner', 'group', 'focus', 'support', 'category', 'explanation', 'date', 'proof'], linkCol: 'proof', validCol: null },
};
const FIRST = 3; // the first column after "No" (C)
export const colOf = (kind, key) => FIRST + KINDS[kind].cols.indexOf(key);
const MONTH_UP = MONTHS.map((m) => m.toUpperCase());

/** Month blocks: [{ ym: 'YYYY-MM', header, rows: [{ row, no, cells: {key: text} }] }]. Years follow the ESSM term:
 *  the first block is in the term's first year, and each time the month goes back, a year is added. */
export function parseBlocks(values, kind, today = todayJakarta()) {
  const keys = KINDS[kind].cols;
  let year = Number(termOf(today).from.slice(0, 4)), prev = -1, cur = null;
  const blocks = [];
  values.forEach((r, i) => {
    const b = String(r[1] || '').trim();
    const mi = MONTH_UP.indexOf(b.toUpperCase());
    if (mi >= 0 && !String(r[2] || '').trim()) { // "FEBRUARY" alone in B
      if (prev >= 0 && mi < prev) year++;
      prev = mi;
      cur = { ym: `${year}-${String(mi + 1).padStart(2, '0')}`, row: i + 1, rows: [] };
      blocks.push(cur);
      return;
    }
    if (!cur) return;
    if (/^no$/i.test(b)) { cur.header = i + 1; return; }
    if (cur.header && /^\d+$/.test(b)) {
      const cells = {};
      keys.forEach((k, j) => { cells[k] = String(r[FIRST - 1 + j] ?? '').trim(); });
      cur.rows.push({ row: i + 1, no: Number(b), cells });
    }
  });
  return blocks;
}
// Google's Excel export writes a comment thread as "text\n\t-Author\n----\nreply\n\t-Author": keep "Author: text" lines
export function cleanComment(t) {
  return String(t || '').split(/\n-{3,}\n|\n={3,}\n/).map((part) => {
    const lines = part.split('\n').map((l) => l.replace(/\s+$/, ''));
    const by = lines.length > 1 && /^\s*-\s*\S/.test(lines[lines.length - 1]) ? lines.pop().replace(/^\s*-\s*/, '') : '';
    const body = lines.filter((l) => !/^ID#|^_Assigned to|^_Marked as resolved_|^_Re-opened_/i.test(l.trim())).join('\n').trim();
    return body ? (by ? `${by}: ${body}` : body) : '';
  }).filter(Boolean).join('\n');
}
const statusOf = (v) => (/not\s*valid|invalid|tidak/i.test(v) ? 'invalid' : /valid/i.test(v) ? 'valid' : 'waiting');
const filled = (kind, r) => !!r.cells[KINDS[kind].cols[0]] && !/^dd\/mm/i.test(r.cells[KINDS[kind].cols[0]]);

async function readKind(s, kind, { notes = false, comments = false } = {}) {
  const K = KINDS[kind], cfg = await getSync(s);
  const url = cfg[K.urlKey], tab = cfg[K.tabKey];
  if (!url || !tab) return { ok: false, notSetUp: true, error: `The ${K.label} tracker isn’t connected yet (Settings → Google connection).` };
  const read = await callScript(s, 'readTab', { sheetUrl: url, tab, maxCols: K.maxCols, linkCols: [colOf(kind, K.linkCol)],
    ...(notes && K.validCol ? { noteCols: [colOf(kind, K.validCol)] } : {}), ...(comments ? { comments: true, cellComments: true } : {}) });
  if (!read.ok) return { ok: false, error: read.error, notSetUp: read.notSetUp };
  return { ok: true, cfg, url, tab, read, blocks: parseBlocks(read.values, kind) };
}

/** One month of a tracker: entries (filled rows) with status, link and national's note. */
export async function getMonth(s, kind, ym, byMap = {}) {
  const K = KINDS[kind];
  const r = await readKind(s, kind, { notes: true, comments: !!K.validCol });
  if (!r.ok) return r;
  const months = r.blocks.map((b) => b.ym);
  const block = r.blocks.find((b) => b.ym === ym);
  const lc = colOf(kind, K.linkCol), vc = K.validCol ? colOf(kind, K.validCol) : 0;
  const entries = (block?.rows || []).filter((x) => filled(kind, x)).map((x) => ({
    row: x.row, no: x.no, ...x.cells, link: r.read.links?.[`${x.row},${lc}`] || '',
    status: K.validCol ? statusOf(x.cells[K.validCol]) : 'logged', note: vc ? r.read.notes?.[`${x.row},${vc}`] || '' : '',
    // comments on any cell of the row (national's feedback), from the .xlsx export; notes come out there too, so skip those
    feedback: (r.read.cellComments || []).filter((c) => c.row === x.row).map((c) => cleanComment(c.text))
      .filter((t) => t && t !== (vc ? r.read.notes?.[`${x.row},${vc}`] || '' : '').trim()),
    // who sent it: recorded when sent from the site, else the first person on the row
    by: byMap[`${ym}:${x.row}`] || (kind === 'exrep' ? peopleIn(x.cells.attendees)[0] : kind === 'medapp' ? peopleIn(x.cells.pic)[0] : '') || '',
  }));
  // without cell positions (older script), open Drive comments are listed separately
  const comments = r.read.cellComments ? [] : (r.read.comments || []).filter((c) => !c.resolved && c.content).slice(0, 20)
    .map((c) => ({ author: c.author || '', content: c.content, at: c.at || '', quoted: c.quoted || '', replies: c.replies || [] }));
  return { ok: true, ym, months, entries, comments, sheetUrl: r.url, hasBlock: !!block };
}

/** Write a submission into the first empty row of its month. values: { key: text }, link: url for the link column. */
export async function submit(s, kind, ym, values, link) {
  const K = KINDS[kind];
  const r = await readKind(s, kind);
  if (!r.ok) return r;
  const block = r.blocks.find((b) => b.ym === ym);
  if (!block) return { ok: false, error: `The tracker has no ${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)} block.` };
  const free = block.rows.find((x) => !filled(kind, x));
  if (!free) return { ok: false, error: `${MONTHS[Number(ym.slice(5, 7)) - 1]}’s block is full. Ask national to add rows.` };
  const keys = K.cols.filter((k) => k !== K.validCol);
  const row = keys.map((k) => (k === K.linkCol ? 'Here' : values[k] ?? ''));
  const li = keys.indexOf(K.linkCol);
  const out = await callScript(s, 'writeRows', { sheetUrl: r.url, tab: r.tab,
    writes: [{ row: free.row, col: FIRST, values: row, mustBeEmptyCol: FIRST, ...(link ? { links: { [li]: link } } : {}) }] }, 30000);
  if (!out.ok) return { ok: false, locked: !!out.locked, error: out.locked ? `The tracker is locked right now (${out.error}). National locks it while they check; try again after.` : out.error };
  if (out.skipped?.length) return { ok: false, taken: true, error: 'Someone filled that row at the same moment. Send it again.' };
  return { ok: true, row: free.row, no: free.no };
}

/* ---------- exchange / speaking split ---------- */
// What the counted entries were: exchange-based or not (ExRep's advocacy, MedApp's focus, Collabs' support focus) and,
// for ExRep, speaking or not. Counted over valid entries (Collabs: all, it has no validity).
const isNon = (v) => /\bnon\b|\bnon[-\s]/i.test(v);
export const SPLITS = {
  exrep: [['exchange', 'Exchange', (c) => /exchange/i.test(c.adv) && !isNon(c.adv)], ['nonExchange', 'Non-exchange', (c) => isNon(c.adv)],
    ['speaking', 'Speaking', (c) => /speak/i.test(c.rep) && !isNon(c.rep)], ['nonSpeaking', 'Non-speaking', (c) => isNon(c.rep)]],
  medapp: [['exchange', 'Exchange-based', (c) => /exchange/i.test(c.focus) && !isNon(c.focus)], ['nonExchange', 'Non-exchange-based', (c) => isNon(c.focus)]],
  collab: [['exchange', 'Exchange', (c) => /exchange/i.test(c.focus) && !isNon(c.focus)], ['nonExchange', 'Non-exchange', (c) => isNon(c.focus)]],
};
export function splitOf(kind, cellsList) {
  const out = {}; for (const [k, , f] of SPLITS[kind] || []) out[k] = cellsList.filter(f).length;
  return out;
}

/* ---------- leaderboard ---------- */
/** People named in an ExRep "Attendees" cell: "Ben (VP of ER), Tata (VP of BD)" → ['Ben', 'Tata']. */
export const peopleIn = (text) => String(text || '').split(/[,;\n&]|\s+and\s+|\s+dan\s+/i)
  .map((x) => x.replace(/\(.*?\)/g, '').replace(/\s+(as|sebagai)\s+.*$/i, '').replace(/\s+-\s+.*$/, '').replace(/\s+/g, ' ').trim())
  .filter((x) => x && x.length <= 40).map((x) => x.replace(/^\p{Ll}/u, (c) => c.toUpperCase()));
/** The month's podium: people (ExRep attendees, MedApp PIC) by valid entries, with their invalid ones; Collabs: partners. */
export function leaderboard(kind, entries) {
  const counts = new Map();
  // a tie goes to whoever got there first: `last` is the row of their latest counted entry (rows are in the order sent)
  const add = (n, st, i) => { const k = n.toLowerCase(); const c = counts.get(k) || { name: n, n: 0, invalid: 0, last: -1 }; if (st === 'invalid') c.invalid++; else if (st !== 'waiting') { c.n++; c.last = i; } counts.set(k, c); };
  entries.forEach((e, i) => {
    const names = kind === 'exrep' ? peopleIn(e.attendees) : kind === 'medapp' ? peopleIn(e.pic) : [e.partner].filter(Boolean);
    for (const n of names) add(n, kind === 'collab' ? 'valid' : e.status, i);
  });
  const valid = kind === 'collab' ? entries.length : entries.filter((e) => e.status === 'valid').length;
  const counted = kind === 'collab' ? entries : entries.filter((e) => e.status === 'valid');
  return { split: splitOf(kind, counted), splitLabels: (SPLITS[kind] || []).map(([k, l]) => [k, l]), valid, invalid: entries.filter((e) => e.status === 'invalid').length, waiting: entries.filter((e) => e.status === 'waiting').length, total: entries.length,
    top: [...counts.values()].filter((c) => c.n > 0).sort((a, b) => b.n - a.n || a.last - b.last || a.name.localeCompare(b.name)).slice(0, 3)
      .map((c, i, arr) => ({ ...c, tie: arr.some((o, j) => j !== i && o.n === c.n) })) };
}

/* ---------- compare with other LCs (every "AIESEC in …" tab of a national tracker) ---------- */
const compareCache = new Map();
// LC tabs are cached for 5 minutes. They can be read all at once (compareLcs) or one by one (compareTabs →
// compareTab), so the page can say which LC it's checking.
const CMP_TTL = 5 * 60 * 1000;
const cmpEntry = (kind, url) => { const key = `${kind}:${url}`; let e = compareCache.get(key); if (!e || Date.now() - e.at > CMP_TTL) { e = { at: Date.now(), names: null, tabs: {} }; compareCache.set(key, e); } return e; };
const isLcTab = (n) => /^AIESEC in /i.test(n) && !/indonesia$/i.test(n);
function lcSummary(kind, n, values, ym, cfg) {
  const K = KINDS[kind], vc = K.cols.indexOf(K.validCol);
  const block = parseBlocks(values, kind).find((b) => b.ym === ym);
  const rows = (block?.rows || []).filter((x) => filled(kind, x));
  const st = rows.map((x) => statusOf(x.cells[K.cols[vc]]));
  return { lc: n, short: n.replace(/^AIESEC in /i, '').trim(), us: n === cfg[K.tabKey],
    split: splitOf(kind, rows.filter((_, i) => st[i] === 'valid').map((x) => x.cells)),
    valid: st.filter((x) => x === 'valid').length, invalid: st.filter((x) => x === 'invalid').length, total: st.length };
}
const sortLcs = (lcs) => lcs.sort((a, b) => b.valid - a.valid || b.total - a.total || a.short.localeCompare(b.short));
/** The LC tab names, and whether they're all read already (then compareLcs answers at once). */
export async function compareTabs(s, kind) {
  const K = KINDS[kind], cfg = await getSync(s);
  if (!cfg[K.urlKey]) return { ok: false, error: 'The tracker isn’t connected yet.' };
  const e = cmpEntry(kind, cfg[K.urlKey]);
  // the LC tab names hardly change: kept in storage for a day, so every server copy (not just this one) skips the slow read
  if (!e.names) {
    const kept = await s.getSetting(`cmpNames:${kind}`);
    if (kept?.url === cfg[K.urlKey] && kept.names?.length && Date.now() - Date.parse(kept.at) < 864e5) e.names = kept.names;
  }
  if (!e.names) {
    const read = await callScript(s, 'readTabs', { sheetUrl: cfg[K.urlKey], prefix: 'AIESEC in ', maxCols: 1 }, 40000);
    if (!read.ok) return { ok: false, error: read.error };
    e.names = Object.keys(read.tabs).filter(isLcTab);
    try { await s.setSetting(`cmpNames:${kind}`, { url: cfg[K.urlKey], names: e.names, at: new Date().toISOString() }, null); } catch { /* next time */ }
  }
  return { ok: true, names: e.names, cached: e.names.every((n) => e.tabs[n]) };
}
/** One LC's tab, read and summed up for the month. Each LC's numbers are also kept in storage (every server copy
 *  shares them), so a reload answers at once instead of asking Google again: for 20 minutes this month, a day for
 *  earlier months. When Google is too slow, the last numbers kept are shown with their time. fresh: ask Google now. */
const LC_KEEP = (ym) => (ym >= new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 7) ? 20 * 6e4 : 864e5);
export async function compareTab(s, kind, tab, ym, { fresh = false } = {}) {
  const K = KINDS[kind], cfg = await getSync(s);
  if (!cfg[K.urlKey]) return { ok: false, error: 'The tracker isn’t connected yet.' };
  if (!isLcTab(tab)) return { ok: false, error: 'Not an LC tab.' };
  const e = cmpEntry(kind, cfg[K.urlKey]);
  const key = `cmpLc:${kind}:${ym}:${tab}`;
  if (!e.tabs[tab] || fresh) {
    const kept = await s.getSetting(key).catch(() => null);
    const mine = kept?.url === cfg[K.urlKey] && kept.lc ? kept : null;
    if (mine && !fresh && Date.now() - Date.parse(mine.at) < LC_KEEP(ym)) return { ok: true, lc: { ...mine.lc, us: tab === cfg[K.tabKey] }, at: mine.at };
    // 40 s: the server answers (and the page can try again) well before Vercel stops it at 60 s with a 504
    const read = await callScript(s, 'readTab', { sheetUrl: cfg[K.urlKey], tab, maxCols: K.maxCols }, 40000);
    if (!read.ok) return mine ? { ok: true, lc: { ...mine.lc, us: tab === cfg[K.tabKey] }, at: mine.at, stale: true } : { ok: false, error: read.error };
    e.tabs[tab] = read.values || [];
  }
  const lc = lcSummary(kind, tab, e.tabs[tab], ym, cfg); const at = new Date().toISOString();
  try { await s.setSetting(key, { url: cfg[K.urlKey], lc, at }, null); } catch { /* next time */ }
  return { ok: true, lc, at };
}
export async function compareLcs(s, kind, ym) {
  const K = KINDS[kind], cfg = await getSync(s);
  if (!cfg[K.urlKey]) return { ok: false, error: 'The tracker isn’t connected yet.' };
  const e = cmpEntry(kind, cfg[K.urlKey]);
  if (!e.names || !e.names.every((n) => e.tabs[n])) {
    const read = await callScript(s, 'readTabs', { sheetUrl: cfg[K.urlKey], prefix: 'AIESEC in ', maxCols: K.maxCols }, 60000);
    if (!read.ok) return { ok: false, error: read.error };
    e.names = Object.keys(read.tabs).filter(isLcTab); e.tabs = read.tabs;
  }
  return { ok: true, ym, lcs: sortLcs(e.names.map((n) => lcSummary(kind, n, e.tabs[n], ym, cfg))) };
}

/* ---------- press release requests (national) ---------- */
// No | Date Request | Request Deadline | Type | Platform | Email | LC | Link | Status | Note | Update | Date Published | Link
const PR_COLS = ['date', 'deadline', 'type', 'platform', 'email', 'lc', 'link', 'status', 'note', 'update', 'published', 'pubLink'];
export function parsePrTab(values, today = todayJakarta()) {
  let year = Number(termOf(today).from.slice(0, 4)), prev = -1, ym = '';
  const rows = [];
  values.forEach((r, i) => {
    const b = String(r[1] || '').trim();
    const mi = MONTH_UP.indexOf(b.toUpperCase());
    if (mi >= 0) { if (prev >= 0 && mi < prev) year++; prev = mi; ym = `${year}-${String(mi + 1).padStart(2, '0')}`; return; }
    if (ym && /^\d+$/.test(b)) {
      const cells = {}; PR_COLS.forEach((k, j) => { cells[k] = String(r[2 + j] ?? '').trim(); });
      rows.push({ row: i + 1, no: Number(b), ym, ...cells });
    }
  });
  return rows;
}
const isUs = (lc) => /\bUI\b|universitas indonesia/i.test(lc) && !/uin|upnv|uii/i.test(lc);
export async function prRequests(s) {
  const cfg = await getSync(s);
  if (!cfg.medappUrl || !cfg.prTab) return { ok: false, notSetUp: true, error: 'The MedApp tracker isn’t connected yet.' };
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.medappUrl, tab: cfg.prTab, maxCols: 15, linkCols: [9, 14] });
  if (!read.ok) return { ok: false, error: read.error };
  const rows = parsePrTab(read.values).filter((x) => x.date && isUs(x.lc))
    .map((x) => ({ ...x, docLink: read.links?.[`${x.row},9`] || '', pubUrl: read.links?.[`${x.row},14`] || '' }));
  return { ok: true, items: rows.reverse().slice(0, 15), sheetUrl: cfg.medappUrl };
}
/** Add our request to national's Press Release Request tab (first empty row of this month). */
export async function addPrRequest(s, { date, deadline, type, platform, email, lc, docUrl }) {
  const cfg = await getSync(s);
  if (!cfg.medappUrl || !cfg.prTab) return { ok: false, notSetUp: true, error: 'The MedApp tracker isn’t connected yet.' };
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.medappUrl, tab: cfg.prTab, maxCols: 15 });
  if (!read.ok) return { ok: false, error: read.error };
  const ym = todayJakarta().slice(0, 7);
  const free = parsePrTab(read.values).find((x) => x.ym === ym && !x.date);
  if (!free) return { ok: false, error: `National’s Press Release Request tab has no free row for ${MONTHS[Number(ym.slice(5, 7)) - 1]}. Ask Kak Kikur to add rows.` };
  const out = await callScript(s, 'writeRows', { sheetUrl: cfg.medappUrl, tab: cfg.prTab,
    writes: [{ row: free.row, col: 3, values: [date, deadline, type, platform, email, lc, 'here', 'Ready to Check'], mustBeEmptyCol: 3, links: { 6: docUrl } }] }, 30000);
  if (!out.ok) return { ok: false, error: out.locked ? `National’s tab is locked (${out.error}).` : out.error };
  if (out.skipped?.length) return { ok: false, error: 'That row was just taken. Send it again.' };
  return { ok: true, row: free.row, no: free.no };
}

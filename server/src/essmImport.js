// Bring partners that are only in ESSM (from before the site existed) into the partner database.
// One way only for contacts: ESSM's phone numbers and emails are never read (the team scrambles them there on purpose).
// After the import, the partner is linked to its ESSM row like any other, and site edits update that row.
import { getSync, callScript } from './sheetSync.js';
import { parseEssm, planEssm, rowFor, termOf, MONTHS, TABS, entryTab } from './essm.js';
import { bestMatch } from '../../shared/match.js';
import { groupFromEssm, groupTab, PROJECT_SUPPORT, PROJECT_SUPPORT_BD, MR_SCORES, cleanPartner, emptyPartner, todayJakarta } from '../../shared/partners.js';

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, agt: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** ESSM's displayed date ("2026-02-01", "1 Feb 2026", "2/1/2026": month/day when `monthFirst`, the US locale) → ISO, or ''. */
export function parseSheetDate(text, monthFirst = false) {
  const t = String(text || '').trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = t.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/);
  if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) { let d = +m[1], mo = +m[2]; if (monthFirst) [d, mo] = [mo, d]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${m[3]}-${pad(mo)}-${pad(d)}`; }
  return '';
}

const url = (u) => (u && /^https?:\/\//.test(u) ? u : '');
const score = (t) => { const n = Number(t); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };
const truthy = (t) => /^true$/i.test(t);
/** One ESSM row (display values, 1-based columns) → partner fields the site keeps. Contacts are left out on purpose. */
export function partnerFromEssm(cells, links = {}, monthFirst = false, tab = 'er') {
  const at = (c) => String(cells[c - 1] ?? '').trim();
  const p = emptyPartner();
  p.name = at(3);
  if (tab === 'bd') {
    p.stakeholderGroup = groupFromEssm(at(4), 'bd') || 'othersBd'; // stays on BD's tab
    const sup = new Map(PROJECT_SUPPORT_BD.map((x) => [x.toLowerCase(), x]));
    p.projectSupport = [...new Set(at(5).split(',').map((x) => sup.get(x.trim().toLowerCase())).filter(Boolean))];
    p.picAiesec = at(17);
    p.marketResearchDate = parseSheetDate(at(18), monthFirst);
    p.essmInactive = /^inactive$/i.test(at(22));
    p.outreach = /^passive$/i.test(at(24)) ? 'passive' : /^active$/i.test(at(24)) ? 'active' : '';
    MR_SCORES.forEach((m, i) => { p[m.id] = score(at(27 + i)); });
    p.bdOutreach = truthy(at(35)); p.bdReply = truthy(at(38)); p.bdProposal = truthy(at(41)); p.bdMeeting = truthy(at(45)); p.bdFollowUp = truthy(at(49));
    p.proposalLink = url(links[44]); p.momLink = url(links[48]); p.contractLink = url(links[55]); p.invoiceLink = url(links[56]);
    p.contractSigned = truthy(at(52)); // AZ Contract signed
    p.finalSupport = PROJECT_SUPPORT_BD.filter((x, i) => truthy(at(60 + i)));
  } else {
    p.picAiesec = at(4);
    p.stakeholderGroup = groupFromEssm(at(5), 'er') || 'other';
    const sup = new Map(PROJECT_SUPPORT.map((x) => [x.toLowerCase(), x]));
    p.projectSupport = [...new Set(Array.from({ length: 11 }, (_, i) => sup.get(at(6 + i).toLowerCase())).filter(Boolean))];
    p.marketResearchDate = parseSheetDate(at(20), monthFirst);
    p.essmInactive = /^inactive$/i.test(at(24));
    p.outreach = /^passive$/i.test(at(26)) ? 'passive' : /^active$/i.test(at(26)) ? 'active' : '';
    MR_SCORES.forEach((m, i) => { p[m.id] = score(at(29 + i)); });
    p.proposalLink = url(links[38]); p.momLink = url(links[42]); p.contractLink = url(links[46]);
    p.contractSigned = truthy(at(43)); // AQ Contract signed
  }
  p.fromEssm = true;
  return p;
}

// The ESSM month's period key, e.g. '2026-03' (January belongs to the term that started the February before).
const periodOf = (month, today) => {
  const m = MONTHS.indexOf(month) + 1;
  const y = Number(termOf(today).from.slice(0, 4)) + (m === 1 ? 1 : 0);
  return `${y}-${pad(m)}`;
};

async function readEssm(s, tab) {
  const cfg = await getSync(s); const L = TABS[tab];
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.essmUrl, tab: cfg[L.cfgTab], maxCols: L.maxCols, linkCols: L.linkCols });
  if (!read.ok) return { error: read.error, notSetUp: read.notSetUp, missingTab: /No tab named/.test(read.error || '') };
  const links = {};
  for (const [k, u] of Object.entries(read.links || {})) { const [r, c] = k.split(',').map(Number); (links[r] ||= {})[c] = u; }
  return { values: read.values, links, sections: parseEssm(read.values), monthFirst: /^en_US$|^en$/i.test(read.locale || '') };
}

/** ESSM rows (both tabs) not linked to a site partner yet:
 *  { rows: [{ key: 'bd:35', tab, row, month, name, verdict: 'new'|'maybe', like, fields }], linked }. */
export async function previewImport(s, today = todayJakarta()) {
  const partners = await s.listPartners();
  const known = partners.flatMap((p) => [p.name, ...(p.aliases || [])].map((name) => ({ name, partner: p })));
  const rows = []; let linked = 0; const errors = [];
  for (const tab of Object.keys(TABS)) {
    const essm = await readEssm(s, tab);
    if (essm.error) { if (!essm.missingTab) errors.push(essm.error); continue; }
    const claimed = new Set(planEssm(partners, essm.sections, today, tab).filter((i) => i.row && i.state !== 'write').map((i) => i.row));
    // rows of earlier periods (before a re-raise) still belong to their partner
    for (const p of partners) for (const e of Object.values(p.essm?.entries || {})) if (e?.row && entryTab(e) === tab) claimed.add(e.row);
    for (const [month, sec] of Object.entries(essm.sections)) {
      for (const r of sec.rows) {
        if (!r.name) continue;
        if (claimed.has(r.row)) { linked++; continue; }
        const best = bestMatch(r.name, known);
        if (best.verdict === 'same') { linked++; continue; } // on the site already (maybe under another month or tab)
        const fields = partnerFromEssm(essm.values[r.row - 1], essm.links[r.row], essm.monthFirst, tab);
        rows.push({ key: `${tab}:${r.row}`, tab, row: r.row, month, name: r.name, verdict: best.verdict === 'maybe' ? 'maybe' : 'new', like: best.verdict === 'maybe' ? best.item.name : '', fields });
      }
    }
  }
  if (errors.length && !rows.length && !linked) return { ok: false, error: errors[0] };
  return { ok: true, rows, linked };
}

/** Add the chosen ESSM rows as partners, each linked to its row. */
// Reading both ESSM tabs takes a while, so the list is kept for a few minutes: a long import runs in several short
// requests (Vercel stops one after 30 s) without reading ESSM again each time.
let previewCache = null;
async function cachedPreview(s, today) {
  if (previewCache && Date.now() - previewCache.at < 5 * 60e3) return previewCache.v;
  const v = await previewImport(s, today); if (v.ok) previewCache = { at: Date.now(), v }; return v;
}
export const dropImportCache = () => { previewCache = null; };
/** "Find them": always a fresh read, kept for the import that follows. */
export async function freshPreview(s, today = todayJakarta()) { previewCache = null; return cachedPreview(s, today); }

/** Add the chosen ESSM rows as partners, each linked to its row. Stops after about `budgetMs` and says what's left. */
export async function runImport(s, keys, actor, { year = null, today = todayJakarta(), budgetMs = 18000 } = {}) {
  const t0 = Date.now();
  const preview = await cachedPreview(s, today);
  if (!preview.ok) return preview;
  const want = new Set(keys.map((k) => (/^\d+$/.test(String(k)) ? `er:${k}` : String(k))));
  const added = []; const made = (await s.listPartners()).map((p) => ({ name: p.name })); const remaining = [];
  for (const r of preview.rows.filter((x) => want.has(x.key))) {
    if (Date.now() - t0 > budgetMs) { remaining.push(r.key); continue; }
    // the same partner can sit in several months of ESSM: bring it in once
    if (made.length && bestMatch(r.name, made).verdict === 'same') { added.push({ row: r.row, name: r.name, dup: true }); continue; }
    const { partner, error } = cleanPartner({ ...r.fields, year });
    if (error) { added.push({ row: r.row, name: r.name, error }); continue; }
    let p;
    try { p = await s.createPartner(partner, actor); } catch (e) { added.push({ row: r.row, name: r.name, error: e.message }); continue; }
    const key = periodOf(r.month, today);
    const base = rowFor({ ...p, ...partner }, key);
    await s.setEssm(p.id, { entries: { [key]: { month: r.month, row: r.row, tab: r.tab, how: 'imported', name: r.name, values: base.values, links: base.links, at: new Date().toISOString() } } });
    added.push({ row: r.row, name: r.name, id: p.id }); made.push({ name: r.name });
  }
  if (!remaining.length) dropImportCache();
  return { ok: true, added, remaining };
}

// FGL's Letter Number Request: a pre-filled link to their Google Form, and the latest requests in the Letter Tracker.
// Both read public Google pages; nothing is submitted for anyone: the person opens the pre-filled form and presses Submit.
import { bestMatch } from '../../shared/match.js';

const GOOGLE_RE = /^https:\/\/docs\.google\.com\//;
const allowed = (url) => GOOGLE_RE.test(url) || (process.env.SHEET_SYNC_ALLOW_ANY === '1' && /^https?:\/\//.test(url)); // tests use local pages
const cache = new Map();
async function getPage(url, ttlMs) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.text;
  if (!allowed(url)) throw new Error('That link isn’t a Google Docs/Forms/Sheets link.');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  const r = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 ERBD-Site' } }).finally(() => clearTimeout(t));
  if (!r.ok) throw new Error(`Google answered HTTP ${r.status}`);
  const text = await r.text();
  cache.set(url, { at: Date.now(), text });
  return text;
}
const decode = (s) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();

/* ---------------- the form ---------------- */
/** Questions of a Google Form page: [{ title, entry, type, options, required }], plus whether it needs a Google sign-in. */
export function parseForm(html) {
  const m = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/);
  if (!m) return { questions: [], signIn: /accounts\.google\.com\/(ServiceLogin|v3\/signin)/.test(html) };
  const data = JSON.parse(m[1]);
  const items = data?.[1]?.[1] || [];
  const questions = [];
  for (const it of items) {
    const inner = it?.[4]?.[0];
    if (!inner) continue; // section headers, images…
    questions.push({ title: String(it[1] || '').trim(), type: it[3], entry: inner[0], required: !!inner[2],
      options: (inner[1] || []).map((o) => String(o?.[0] ?? '')).filter(Boolean) });
  }
  return { questions, signIn: !!data?.[1]?.[10]?.[6] };
}
const FILE_UPLOAD = 13;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Match our answers to the form's questions by their titles; choose the closest option for multiple-choice questions. */
export function prefill(formUrl, questions, answers) {
  const keys = Object.keys(answers);
  const filled = []; const skipped = [];
  const params = new URLSearchParams({ usp: 'pp_url' });
  for (const q of questions) {
    const t = norm(q.title);
    let key = keys.find((k) => norm(k) === t) || keys.find((k) => t.includes(norm(k)) || norm(k).includes(t));
    if (!key && /link|docs?|draft|dokumen|file/.test(t) && answers.__docLink) key = '__docLink';
    if (!key) { skipped.push(q.title); continue; }
    let value = String(answers[key] ?? '');
    if (q.type === FILE_UPLOAD || !value) { skipped.push(q.title); continue; }
    if (q.options.length) {
      const exact = q.options.find((o) => o.toLowerCase() === value.toLowerCase());
      const m = exact ? { item: { name: exact }, verdict: 'same' } : bestMatch(value, q.options.map((o) => ({ name: o })));
      if (m.verdict === 'new') { skipped.push(q.title); continue; }
      value = m.item.name;
    }
    params.append(`entry.${q.entry}`, value);
    filled.push({ question: q.title, value });
  }
  const base = formUrl.replace(/[?#].*$/, '').replace(/\/(formResponse|edit)$/, '/viewform');
  return { url: `${base}?${params.toString()}`, filled, skipped };
}
export async function numberRequestLink(formUrl, answers) {
  const { questions, signIn } = parseForm(await getPage(formUrl, 10 * 60 * 1000));
  if (!questions.length) return { url: formUrl, filled: [], skipped: [], signIn, error: signIn ? 'The form needs a Google sign-in, so it can’t be read ahead of time.' : 'Couldn’t read the form’s questions.' };
  return { ...prefill(formUrl, questions, answers), signIn };
}

/* ---------------- the Letter Tracker ---------------- */
const NUM = /\d{1,4}\s*\/\s*UI\s*\//i;
/** Rows of a published sheet page (htmlembed / pubhtml): array of arrays of cell text. */
export function parseSheetHtml(html) {
  const rows = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => decode(m[1]));
    if (cells.some((c) => c)) rows.push(cells);
  }
  return rows;
}
const PICK = [
  ['number', /letter number|nomor surat|^number|no\.? surat|nomor/i],
  ['date', /timestamp|date|tanggal|waktu/i],
  ['by', /full name|nama lengkap|requester|^name|nama/i],
  ['recipient', /second party|recipient|penerima|tujuan/i],
  ['purpose', /purpose|type of letter|perihal|jenis/i],
];
/** The latest `n` requests (newest first): [{ number, date, by, recipient, purpose }]. */
export function latestRequests(rows, n = 5) {
  const hi = rows.findIndex((r) => r.some((c) => PICK[0][1].test(c)) || r.filter((c) => PICK.some(([, re]) => re.test(c))).length >= 2);
  const header = hi >= 0 ? rows[hi] : [];
  const col = {};
  for (const [k, re] of PICK) { const i = header.findIndex((c, j) => re.test(c) && !Object.values(col).includes(j)); if (i >= 0) col[k] = i; }
  const body = rows.slice(hi + 1).filter((r) => (col.number !== undefined ? NUM.test(r[col.number] || '') : r.some((c) => NUM.test(c))));
  return body.slice(-n).reverse().map((r) => ({
    number: col.number !== undefined ? r[col.number] : r.find((c) => NUM.test(c)),
    date: r[col.date] || '', by: r[col.by] || '', recipient: r[col.recipient] || '', purpose: r[col.purpose] || '',
  }));
}
/** The Letter Tracker's LoA tab: No | Timestamp | Name | Dept | Func | Purpose | Comments by FGL | Letter Number | Numbered Date.
 *  The latest `n` submissions (newest first), numbered or not, optionally of one department. */
export function latestLetters(rows, n = 5, dept = '') {
  const hi = rows.findIndex((r) => r.some((c) => /letter number/i.test(c)) && r.some((c) => /timestamp|purpose|name/i.test(c)));
  if (hi < 0) return latestRequests(rows, n);
  const h = rows[hi].map((c) => String(c).trim().toLowerCase());
  const col = (re) => h.findIndex((c) => re.test(c));
  const C = { at: col(/timestamp/), by: col(/^name|full name/), dept: col(/^dept|department/), func: col(/^func/), purpose: col(/purpose/), comment: col(/comment/), number: col(/letter number/), numbered: col(/numbered date/), recipient: col(/second party|recipient/) };
  const v = (r, k) => (C[k] >= 0 ? String(r[C[k]] || '').trim() : '');
  const want = String(dept || '').trim().toLowerCase();
  const body = rows.slice(hi + 1).filter((r) => (/\d/.test(v(r, 'at')) || v(r, 'number')) && (!want || C.dept < 0 || v(r, 'dept').toLowerCase() === want));
  return body.slice(-n).reverse().map((r) => {
    const number = v(r, 'number'), comment = v(r, 'comment');
    return { number, date: v(r, 'at').split(' ')[0], by: v(r, 'by'), dept: v(r, 'dept'), func: v(r, 'func'), purpose: v(r, 'purpose'), recipient: v(r, 'recipient'),
      comment, numbered: v(r, 'numbered'), status: number ? 'numbered' : comment ? 'returned' : 'waiting' };
  });
}
export const LETTER_TABS = ['EB', 'FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'OC/CC'];
export const LETTER_SHEETS = ['LoA', 'Letters'];
export async function recentLetters(trackerUrl, dept = '', tab = 'LoA') {
  if (!LETTER_SHEETS.includes(tab)) tab = 'LoA';
  if (!trackerUrl) throw new Error('The Letter Tracker link isn’t set.');
  const sheet = /\/spreadsheets\//.test(trackerUrl) && !/htmlembed|pubhtml/.test(trackerUrl);
  const text = await getPage(sheet ? `${trackerCsvUrl(trackerUrl, tab)}&headers=0` : trackerUrl, 60 * 1000);
  if (sheet && /^\s*</.test(text)) throw new Error('The Letter Tracker isn’t readable: share it as “anyone with the link can view”.');
  return latestLetters(/^\s*</.test(text) ? parseSheetHtml(text) : parseCsv(text), 5, dept);
}

/* ---------------- the MoM Tracker ---------------- */
// One tab per department: No | Submission Date | MoM Title | Meeting Date | Note Taker | Comments by FGL | Reviewed Date | Approved Date
export const MOM_TABS = ['FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'iGV (OC)'];
/** A CSV export of one tab: Google's gviz for a Sheets link (needs "anyone with the link"); tests use their own pages. */
export function trackerCsvUrl(url, tab) {
  const id = String(url || '').match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})/)?.[1];
  if (id) return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  return `${String(url).replace(/[?#].*$/, '')}?sheet=${encodeURIComponent(tab)}`;
}
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
/** The latest `n` MoMs (newest first) with their status. */
export function latestMoms(rows, n = 5) {
  const hi = rows.findIndex((r) => r.some((c) => /mom title/i.test(c)));
  if (hi < 0) return [];
  const h = rows[hi].map((c) => c.trim().toLowerCase());
  const col = (re) => h.findIndex((c) => re.test(c));
  const C = { title: col(/mom title/), sub: col(/submission/), date: col(/meeting date/), note: col(/note taker/), comment: col(/comment/), reviewed: col(/reviewed/), approved: col(/approved/) };
  const v = (r, k) => (C[k] >= 0 ? String(r[C[k]] || '').trim() : '');
  const body = rows.slice(hi + 1).filter((r) => v(r, 'title'));
  return body.slice(-n).reverse().map((r) => {
    const approved = v(r, 'approved'), reviewed = v(r, 'reviewed');
    const status = approved ? 'approved' : reviewed ? 'reviewed' : 'waiting';
    return { title: v(r, 'title'), submitted: v(r, 'sub'), meetingDate: v(r, 'date'), noteTaker: v(r, 'note'), comment: v(r, 'comment'), reviewed, approved, status };
  });
}
export async function recentMoms(trackerUrl, tab) {
  if (!trackerUrl) throw new Error('The MoM Tracker link isn’t set.');
  const text = await getPage(trackerCsvUrl(trackerUrl, tab), 60 * 1000);
  if (/^\s*</.test(text)) throw new Error('The MoM Tracker isn’t readable: share it as “anyone with the link can view”.');
  return latestMoms(parseCsv(text));
}

// After a partnership (v1.42): the Speaker Database, survey scores (ESSM's partner and speaker surveys), and SnD &
// finished partners (ESSM's ER / BD 1.2 "During & Post-Experience" tabs).
//
// Reading follows the ESSM rule: contacts never come from ESSM (WhatsApp / e-mail columns aren't read). Speakers added
// on the site keep their contacts here, and their row goes to ESSM (site → ESSM only).
// Survey scores: each partner's or speaker's 1–10 "would you recommend" answer, and the plain average overall. The two
// reasons ("why that score" and the explanation / detailed feedback) show when you point at a score.
// A survey answer is joined to a partner (or speaker) by name: a sure match joins by itself; a likely one is asked once
// (anyone answers; a developer can change it).
import { callScript, getSync, folderIdOf } from './sheetSync.js';
import { bestMatch, normalizeName } from '../../shared/match.js';
import { todayJakarta } from '../../shared/partners.js';
import { MONTHS, termOf, parseEssm } from './essm.js';

export const POSTEXP_DEFAULTS = {
  speakerTab: '5.0 Speakers Database', erSurveyTab: '7.0 ER Post-Partnership Survey', bdSurveyTab: '6.0 BD Post-Partnership Survey',
  speakerSurveyTab: '8.0 Speaker Survey', erXpTab: '[ER] 1.2 During & Post-Experience', bdXpTab: '[BD] 1.2 During & Post-Experience Partners',
  speakerFolder: 'https://drive.google.com/drive/folders/1tH3KWSOIDbegUDRQoHSac5fclkjOKs7B',
  sndFolder: 'https://drive.google.com/drive/folders/1V4BKzKO9zlFRyjs-0U6I6oxVwciiPs0W',
  links: { er: 'https://s.aiesec.or.id/AIESECPartnershipSurvey-ER', bd: 'https://s.aiesec.or.id/AIESECPartnershipSurvey-BD', speaker: 'https://s.aiesec.or.id/SpeakerSurvey-AIESEC' },
  templates: {
    survey: 'Selamat {time} {title} {name}! Mohon maaf mengganggu waktunya. It has been a great pleasure working with {partner}, terima kasih banyak atas kerja samanya bersama AIESEC in UI. Untuk terus memperbaiki kemitraan kami, kami ingin meminta waktu {title} sekitar 3 menit untuk mengisi Post-Partnership Survey berikut:\n{link}\nMasukan {title} sangat berarti bagi kami. Terima kasih!\n\n{sender}, AIESEC in UI',
    speaker: 'Selamat {time} {title} {name}! Mohon maaf mengganggu waktunya. Terima kasih banyak sudah menjadi pembicara di {event} bersama AIESEC in UI, it has been a great pleasure working with you. Kami ingin meminta waktu {title} sekitar 3 menit untuk mengisi Speaker Survey berikut:\n{link}\nMasukan {title} sangat berarti bagi kami. Terima kasih!\n\n{sender}, AIESEC in UI',
    newsletter: 'Selamat {time} {title} {name}! Mohon maaf mengganggu waktunya. Sebagai bentuk terima kasih atas kerja sama {partner} bersama AIESEC in UI, kami ingin membagikan newsletter AIESEC in UI {quarter}:\n{link}\nSemoga bermanfaat, dan kami harap dapat terus berkolaborasi. Terima kasih!\n\n{sender}, AIESEC in UI',
  },
};
// other names the same tab goes by (the export shortens names; hidden tabs hold the raw answers)
const ALT = {
  speakerTab: ['[ER] 5.0 Speakers Database', 'Speakers Database'],
  erSurveyTab: ['ER Post-Partnership Survey', 'hide ER Post-PSC'], bdSurveyTab: ['BD Post-Partnership Survey', 'hide BD Post-PSC'],
  speakerSurveyTab: ['Speaker Survey', 'hide Post-Speaker'],
  erXpTab: ['ER 1.2 During & Post-Experience', '[ER] 1.2 During & Post-Experience Partners', 'ER 1.2 During & Post-Experience Partners'],
  bdXpTab: ['BD 1.2 During & Post-Experience Partners', 'BD 1.2 During & Post-Experience', '[BD] 1.2 During & Post-Experience'],
};
const LINK_RE = /^https:\/\/\S+$/;
const clean = (v, n = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export async function getPostexp(s) {
  const saved = (await s.getSetting('postexp')) || {};
  return { ...POSTEXP_DEFAULTS, ...saved, links: { ...POSTEXP_DEFAULTS.links, ...(saved.links || {}) }, templates: { ...POSTEXP_DEFAULTS.templates, ...(saved.templates || {}) }, newsletters: saved.newsletters || {} };
}
/** A developer's settings: tab names, folders, survey links, message templates. */
export function cleanPostexp(input, old = {}) {
  const out = { newsletters: old.newsletters || {} };
  // the newsletter quarter everyone uses ('' = follow the calendar)
  out.nlQuarter = /^\d{4}-Q[1-4]$/.test(String(input?.nlQuarter ?? old.nlQuarter ?? '')) ? String(input?.nlQuarter ?? old.nlQuarter) : '';
  for (const k of ['speakerTab', 'erSurveyTab', 'bdSurveyTab', 'speakerSurveyTab', 'erXpTab', 'bdXpTab']) out[k] = clean(input?.[k] ?? old[k] ?? POSTEXP_DEFAULTS[k], 100) || POSTEXP_DEFAULTS[k];
  for (const k of ['speakerFolder', 'sndFolder']) {
    out[k] = clean(input?.[k] ?? old[k] ?? POSTEXP_DEFAULTS[k], 300);
    if (out[k] && !folderIdOf(out[k])) return { error: `${k === 'speakerFolder' ? 'The speaker files folder' : 'The SnD folder'} must be a Google Drive folder link.` };
  }
  out.links = {};
  for (const k of ['er', 'bd', 'speaker']) {
    let v = clean(input?.links?.[k] ?? old.links?.[k] ?? POSTEXP_DEFAULTS.links[k], 300);
    if (v && !/^https?:\/\//i.test(v)) v = `https://${v}`;
    if (v && !LINK_RE.test(v)) return { error: 'Survey links must be web links (https://…).' };
    out.links[k] = v;
  }
  out.templates = {};
  for (const k of ['survey', 'speaker', 'newsletter']) out.templates[k] = String(input?.templates?.[k] ?? old.templates?.[k] ?? POSTEXP_DEFAULTS.templates[k]).slice(0, 2000) || POSTEXP_DEFAULTS.templates[k];
  return out;
}

/* ---------- quarters (Feb–Apr, May–Jul, Aug–Oct, Nov–Jan) ---------- */
export function quarterOf(day = todayJakarta()) {
  const m = Number(day.slice(5, 7)), y = Number(termOf(day).from.slice(0, 4));
  const q = m >= 2 && m <= 4 ? 1 : m >= 5 && m <= 7 ? 2 : m >= 8 && m <= 10 ? 3 : 4;
  return { key: `${y}-Q${q}`, q, label: `Q${q} ${['Feb–Apr', 'May–Jul', 'Aug–Oct', 'Nov–Jan'][q - 1]} ${y}${q === 4 ? `/${String(y + 1).slice(2)}` : ''}` };
}

/** A quarter by its key ("2026-Q3"). */
export function quarterByKey(key) {
  const m = /^(\d{4})-Q([1-4])$/.exec(String(key || '')); if (!m) return null;
  const y = Number(m[1]), q = Number(m[2]);
  return { key, q, label: `Q${q} ${['Feb–Apr', 'May–Jul', 'Aug–Oct', 'Nov–Jan'][q - 1]} ${y}${q === 4 ? `/${String(y + 1).slice(2)}` : ''}` };
}
/** The newsletter quarter everyone uses: the one a developer chose in Settings, or else the calendar's quarter. */
export const newsletterQuarter = (px) => (px?.nlQuarter && quarterByKey(px.nlQuarter)) || quarterOf();

/* ---------- reading ESSM tabs (tries the other names a tab goes by) ---------- */
const cache = new Map(); const TTL = 5 * 60 * 1000;
async function readEssmTab(s, key, opts = {}, fresh = false) {
  const cfg = await getSync(s), px = await getPostexp(s);
  if (!cfg.essmUrl) return { ok: false, notSetUp: true, error: 'ESSM isn’t connected yet (Settings → Google connection).' };
  const names = [px[key], ...(ALT[key] || []).filter((n) => n !== px[key])];
  const ck = `${key}|${cfg.essmUrl}|${JSON.stringify(opts)}`;
  const hit = cache.get(ck);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.data;
  let last = null;
  for (const tab of names) {
    const read = await callScript(s, 'readTab', { sheetUrl: cfg.essmUrl, tab, maxCols: 70, ...opts }, 45000);
    if (read.ok) { const data = { ok: true, tab, read, url: cfg.essmUrl }; cache.set(ck, { at: Date.now(), data }); return data; }
    last = read;
    if (!/no tab named/i.test(read.error || '')) break;
  }
  return { ok: false, error: last?.error || 'Couldn’t read ESSM.', notSetUp: last?.notSetUp };
}
export const dropCache = () => cache.clear();

/* ---------- surveys ---------- */
const num = (v) => { const n = Number(String(v || '').replace(',', '.').trim()); return Number.isFinite(n) && String(v).trim() !== '' ? n : null; };
/** Survey answers: [{ at, name, org, role, event, sat, why, rec, more }] (kind: 'er' | 'bd' | 'speaker'). */
export function parseSurvey(values, kind) {
  const hi = (values || []).findIndex((r) => r.some((c) => /^timestamp$/i.test(String(c || '').trim())));
  if (hi < 0) return [];
  const h = values[hi].map((x) => String(x || '').toLowerCase());
  const col = (re) => h.findIndex((x) => re.test(x));
  const c = { at: col(/^timestamp/), name: col(/your name/), org: col(/institution|company/), role: col(/your role/), event: col(/event\/project/),
    sat: col(/how satisfied/), why: col(/why did you give/), rec: col(/recommend/), more: kind === 'speaker' ? col(/describe|detail/) : col(/explain the option|could you explain/) };
  const g = (r, k) => (c[k] >= 0 ? String(r[c[k]] ?? '').trim() : '');
  // An answer is a row with a name or an institution and a 1–10 score. The timestamp can be missing or an error
  // (#N/A when the form's sheet is copied in by formula); the summary row under the header has neither name nor org.
  const isErr = (v) => /^#(n\/a|ref!|value!|div\/0!|error!?)$/i.test(v);
  const clean = (v) => (isErr(v) ? '' : v);
  return values.slice(hi + 1).filter((r) => (clean(g(r, 'org')) || clean(g(r, 'name'))) && num(g(r, 'rec')) !== null)
    .map((r) => ({ kind, at: clean(g(r, 'at')), name: clean(g(r, 'name')), org: clean(g(r, 'org')), role: g(r, 'role'), event: g(r, 'event'),
      sat: num(g(r, 'sat')), why: g(r, 'why'), rec: num(g(r, 'rec')), more: g(r, 'more') }));
}
const avg = (xs) => { const v = xs.filter((x) => typeof x === 'number'); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null; };
export const linkKey = (kind, name) => `${kind === 'speaker' ? 'speaker' : 'partner'}:${normalizeName(name)}`;

/** Join answers to partners / speakers: { byId: { id: { score, n, items } }, ask: [...], overall } */
export function joinScores(answers, targets, links, kind) {
  const byId = {}; const ask = []; const asked = new Set(); let unmatched = 0;
  for (const a of answers) {
    // partners by their institution (or, when that's empty, whatever was typed as the name); speakers by name
    const who = kind === 'speaker' ? a.name : a.org || a.name;
    if (!who) continue;
    const key = linkKey(kind, who);
    let id = null;
    if (links[key]) id = links[key].to || null;
    else {
      const m = bestMatch(who, targets);
      if (m.verdict === 'same') id = m.item.id;
      else if (m.verdict === 'maybe') { if (!asked.has(key)) { asked.add(key); ask.push({ key, kind, survey: who, guess: { id: m.item.id, name: m.item.name } }); } }
    }
    if (!id) { unmatched++; continue; }
    const t = byId[id] || (byId[id] = { items: [] });
    t.items.push({ at: a.at, name: a.name, role: a.role, org: a.org, event: a.event, rec: a.rec, sat: a.sat, why: a.why, more: a.more, survey: a.kind });
  }
  for (const t of Object.values(byId)) { t.score = avg(t.items.map((x) => x.rec)); t.n = t.items.length; t.items.reverse(); }
  return { byId, ask, unmatched, overall: avg(answers.map((a) => a.rec)), answers: answers.filter((a) => a.rec !== null).length };
}

/** plain average of the 1–10 answers from one survey (ER or BD), or null */
const avgOf = (answers, kind) => { const v = answers.filter((a) => a.kind === kind && Number.isFinite(a.rec)).map((a) => a.rec); return v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 100) / 100 : null; };

export async function surveyScores(s, partners, speakers, fresh = false) {
  const links = (await s.getSetting('npsLinks')) || {};
  const [er, bd, sp] = await Promise.all([readEssmTab(s, 'erSurveyTab', {}, fresh), readEssmTab(s, 'bdSurveyTab', {}, fresh), readEssmTab(s, 'speakerSurveyTab', {}, fresh)]);
  const errors = [er, bd, sp].filter((x) => !x.ok).map((x) => x.error);
  const pAnswers = [...(er.ok ? parseSurvey(er.read.values, 'er') : []), ...(bd.ok ? parseSurvey(bd.read.values, 'bd') : [])];
  const sAnswers = sp.ok ? parseSurvey(sp.read.values, 'speaker') : [];
  const pt = partners.map((p) => ({ id: p.id, name: p.name, aliases: p.aliases || [] }));
  const st = speakers.map((x) => ({ id: x.id, name: x.name }));
  const P = joinScores(pAnswers, pt, links, 'partner');
  const S = joinScores(sAnswers, st, links, 'speaker');
  return { ok: true, partners: P.byId, speakers: S.byId, ask: [...P.ask, ...S.ask], overall: { partner: P.overall, partnerN: P.answers, partnerEr: avgOf(pAnswers, 'er'), partnerBd: avgOf(pAnswers, 'bd'), speaker: S.overall, speakerN: S.answers },
    unmatched: { partner: P.unmatched, speaker: S.unmatched }, errors, tabs: { er: er.tab || '', bd: bd.tab || '', speaker: sp.tab || '' } };
}

/* ---------- speakers ---------- */
// 5.0 Speakers Database: NO | NAME | EVENT/PROJECT | DATE | INSTITUTION | ROLE | EXPERTISE | LINKEDIN/INSTAGRAM | WHATSAPP | EMAIL | PIC
export const SPEAKER_FIELDS = [['name', /^name$/], ['event', /event|project/], ['date', /date/], ['institution', /institution/], ['role', /^role$/],
  ['expertise', /expertise/], ['profile', /linkedin|instagram/], ['whatsapp', /whatsapp/], ['email', /email/], ['pic', /pic/]];
export function speakerCols(values) {
  const hi = (values || []).findIndex((r) => r.some((c) => /^no$/i.test(String(c || '').trim())) && r.some((c) => /^name$/i.test(String(c || '').trim())));
  if (hi < 0) return null;
  const h = values[hi].map((x) => String(x || '').trim().toLowerCase());
  const cols = { no: h.findIndex((x) => x === 'no') };
  for (const [k, re] of SPEAKER_FIELDS) cols[k] = h.findIndex((x) => re.test(x));
  return { header: hi, cols };
}
const MONTH_RE = MONTHS.map((m) => m.toLowerCase());
/** '21 June 2026', '6/12/2026' (month/day), '2026-06-12' → '2026-06-12' (or ''). */
export function parseDay(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/); if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m) { const i = MONTH_RE.findIndex((x) => x.startsWith(m[2].toLowerCase().slice(0, 3))); if (i >= 0) return `${m[3]}-${String(i + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return '';
}
export const fmtDayLong = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '');
/** Speakers in ESSM (contacts are not read: site → ESSM only). */
export function parseSpeakers(values) {
  const sc = speakerCols(values); if (!sc) return [];
  const { header, cols } = sc; const g = (r, k) => (cols[k] >= 0 ? String(r[cols[k]] ?? '').trim() : '');
  return values.slice(header + 1).map((r, i) => ({ r, row: header + 2 + i })).filter(({ r }) => /^\d+$/.test(g(r, 'no')) && g(r, 'name'))
    .map(({ r, row }) => ({ id: `essm:${row}`, row, no: Number(g(r, 'no')), name: g(r, 'name'), event: g(r, 'event'), dateText: g(r, 'date'), date: parseDay(g(r, 'date')),
      institution: g(r, 'institution').replace(/^-$/, ''), role: g(r, 'role'), expertise: g(r, 'expertise'), profile: g(r, 'profile').replace(/^-$/, ''), pic: g(r, 'pic') }));
}
/** ESSM's speakers joined with the ones added on the site (which keep their contacts here). */
export async function listSpeakers(s, fresh = false) {
  const r = await readEssmTab(s, 'speakerTab', {}, fresh);
  const mine = (await s.getSetting('speakers')) || [];
  const fromEssm = r.ok ? parseSpeakers(r.read.values) : [];
  const out = fromEssm.map((x) => {
    const m = mine.find((y) => (y.essmRow && y.essmRow === x.row) || normalizeName(y.name) === normalizeName(x.name));
    return m ? { ...x, id: m.id, site: true, whatsapp: m.whatsapp, email: m.email, momUrl: m.momUrl, loaUrl: m.loaUrl, profile: x.profile || m.profile } : x;
  });
  for (const m of mine) if (!out.some((x) => x.id === m.id)) out.push({ ...m, site: true, notInEssm: true });
  const term = termOf();
  return { ok: r.ok, error: r.ok ? '' : r.error, tab: r.tab || '', speakers: out, term: { ...term, year: Number(term.to.slice(0, 4)) } };
}
/** Add a speaker: their row in ESSM (first free numbered row, else a new one at the end) and their record on the site. */
export async function addSpeaker(s, f, by) {
  const r = await readEssmTab(s, 'speakerTab', {}, true);
  if (!r.ok) return r;
  const sc = speakerCols(r.read.values);
  if (!sc) return { ok: false, error: 'Couldn’t find the NO / NAME header in the Speakers Database tab.' };
  const { header, cols } = sc; const values = r.read.values;
  const g = (row, k) => (cols[k] >= 0 ? String(row[cols[k]] ?? '').trim() : '');
  let row = 0, no = 0, maxNo = 0;
  values.slice(header + 1).forEach((v, i) => { const n = Number(g(v, 'no')); if (/^\d+$/.test(g(v, 'no'))) maxNo = Math.max(maxNo, n); if (!row && /^\d+$/.test(g(v, 'no')) && !g(v, 'name')) { row = header + 2 + i; no = n; } });
  let writeNo = false;
  if (!row) { row = values.length + 1; no = maxNo + 1; writeNo = true; }
  const first = Math.min(...Object.values(cols).filter((c) => c >= 0)) + 1, last = Math.max(...Object.values(cols)) + 1;
  const vals = Array(last - first + 1).fill(null);
  const put = (k, v) => { if (cols[k] >= 0) vals[cols[k] + 1 - first] = v; };
  if (writeNo) put('no', no);
  put('name', f.name); put('event', f.event); put('date', fmtDayLong(f.date)); put('institution', f.institution || '-'); put('role', f.role);
  put('expertise', f.expertise); put('profile', f.profile); put('whatsapp', f.whatsapp); put('email', f.email); put('pic', f.pic);
  const out = await callScript(s, 'writeRows', { sheetUrl: r.url, tab: r.tab, writes: [{ row, col: first, values: vals, mustBeEmptyCol: cols.name + 1 }] }, 30000);
  if (!out.ok) return { ok: false, error: out.locked ? `That part of ESSM is protected (${out.error}).` : out.error };
  if (out.skipped?.length) return { ok: false, error: 'Someone filled that row at the same moment. Send it again.' };
  const mine = (await s.getSetting('speakers')) || [];
  const rec = { id: `sp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...f, essmRow: row, by, at: new Date().toISOString() };
  await s.setSetting('speakers', [...mine, rec].slice(-400), null);
  dropCache();
  return { ok: true, row, no, speaker: rec };
}
export function cleanSpeaker(b) {
  const f = {};
  for (const k of ['name', 'event', 'institution', 'role', 'expertise', 'profile', 'whatsapp', 'email', 'pic']) f[k] = clean(b?.[k], k === 'role' ? 300 : 200);
  f.date = /^\d{4}-\d{2}-\d{2}$/.test(String(b?.date || '')) ? b.date : '';
  for (const k of ['momUrl', 'loaUrl']) { f[k] = clean(b?.[k], 500); if (f[k] && !LINK_RE.test(f[k])) return { error: 'The MoM / LoA links must be web links (https://…).' }; }
  const miss = [['name', 'the speaker’s name'], ['event', 'the event / project'], ['date', 'the date'], ['role', 'their role'], ['pic', 'the PIC from AIESEC']].filter(([k]) => !f[k]).map(([, l]) => l);
  if (miss.length) return { error: `Fill in ${miss.join(', ')}.` };
  if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return { error: 'That e-mail doesn’t look right.' };
  return { f };
}

/* ---------- SnD & finished partners (ER / BD 1.2) ---------- */
export const SND_TYPES = ['IG Story', 'Group Broadcast', 'Adlibs']; // the ones we do; ESSM also has e.g. Logo on Poster, Press Release
/** Where each field is in a 1.2 tab, from its header rows (1–5). */
export function xpCols(values, tab) {
  const head = (values || []).slice(0, 5);
  const find = (re, from = 0) => { for (let c = from; c < 80; c++) for (const r of head) if (re.test(String(r[c] || '').replace(/\s+/g, ' ').trim())) return c; return -1; };
  const c = { name: find(/^partner'?s name$/i), pic: find(/^pic from aiesec$/i), status: find(/^status/i), start: find(/^start$/i), end: find(/^end$/i),
    newsletter: find(/^newsletter$/i), visit: find(/^partner visit$/i), invite: find(/^invitation to aiesec event$/i), greeting: find(/^greeting cards?$/i),
    pps: find(/^post-?partnership (survey|scorecard)$/i) };
  if (tab === 'er') {
    c.total = find(/^total snd$/i); c.supplies = [];
    for (let n = 1; n <= 8; n++) { const sc = find(new RegExp(`^supply ${n}$`, 'i')); if (sc >= 0) c.supplies.push({ supply: sc, proof: sc + 1 }); }
  } else {
    c.snd = find(/snd implementation$/i); c.finished = find(/event\/program finished$/i); c.proof = c.finished >= 0 ? c.finished + 1 : -1;
  }
  return c;
}
const truthy = (v) => /^(true|yes|✅|ya)$/i.test(String(v || '').trim());
const MON3 = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** 'AUG 26', 'Sept 26', 'June 26' → '2026-08' (or ''). */
export function monthOfText(v) {
  const m = String(v || '').trim().match(/^([A-Za-z]{3,})\.?\s*'?(\d{2,4})$/); if (!m) return '';
  const i = MON3.findIndex((x) => m[1].toUpperCase().startsWith(x)); if (i < 0) return '';
  const y = m[2].length === 2 ? `20${m[2]}` : m[2];
  return `${y}-${String(i + 1).padStart(2, '0')}`;
}
/** A month's partners in a 1.2 tab: [{ tab, row, name, pic, status, end, endMonth, supplies, checks, … }] */
export function parseXp(values, tab, month, links = {}) {
  const c = xpCols(values, tab);
  const sec = parseEssm(values)[month];
  if (!sec || c.name < 0) return [];
  const g = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  return sec.rows.filter((x) => x.name || g(values[x.row - 1], c.name)).map((x) => {
    const r = values[x.row - 1];
    const it = { tab, row: x.row, no: x.no, name: g(r, c.name), pic: g(r, c.pic), status: g(r, c.status), start: g(r, c.start), end: g(r, c.end), endMonth: monthOfText(g(r, c.end)),
      checks: { newsletter: truthy(g(r, c.newsletter)), visit: truthy(g(r, c.visit)), invite: truthy(g(r, c.invite)), greeting: truthy(g(r, c.greeting)), pps: truthy(g(r, c.pps)) } };
    if (tab === 'er') {
      it.total = Number(g(r, c.total)) || 0;
      it.supplies = c.supplies.map((s) => ({ text: g(r, s.supply), proof: links[`${x.row},${s.proof + 1}`] || (LINK_RE.test(g(r, s.proof)) ? g(r, s.proof) : '') }))
        .filter((s, i) => s.text || s.proof || i < it.total);
    } else {
      it.snd = truthy(g(r, c.snd)); it.finished = truthy(g(r, c.finished));
      it.proof = links[`${x.row},${c.proof + 1}`] || (LINK_RE.test(g(r, c.proof)) ? g(r, c.proof) : '');
      it.proofText = g(r, c.proof);
    }
    return it;
  }).filter((it) => it.name && !it.name.startsWith('='));
}
const monthName = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1];
async function readXp(s, tab, fresh) {
  const first = await readEssmTab(s, tab === 'er' ? 'erXpTab' : 'bdXpTab', {}, fresh);
  if (!first.ok) return first;
  const c = xpCols(first.read.values, tab);
  const linkCols = tab === 'er' ? c.supplies.map((x) => x.proof + 1) : c.proof >= 0 ? [c.proof + 1] : [];
  if (!linkCols.length) return first;
  return readEssmTab(s, tab === 'er' ? 'erXpTab' : 'bdXpTab', { linkCols }, fresh);
}
export async function sndMonth(s, ym, fresh = false) {
  const [er, bd] = await Promise.all([readXp(s, 'er', fresh), readXp(s, 'bd', fresh)]);
  const month = monthName(ym);
  const items = [...(er.ok ? parseXp(er.read.values, 'er', month, er.read.links) : []), ...(bd.ok ? parseXp(bd.read.values, 'bd', month, bd.read.links) : [])];
  return { ok: er.ok || bd.ok, ym, items, errors: [er, bd].filter((x) => !x.ok).map((x) => x.error), tabs: { er: er.tab || '', bd: bd.tab || '' } };
}
/** Write one partner's SnD and post-experience cells (checks the row still holds that partner). */
export async function saveSnd(s, b) {
  const tab = b.tab === 'bd' ? 'bd' : 'er';
  const r = await readEssmTab(s, tab === 'er' ? 'erXpTab' : 'bdXpTab', {}, true);
  if (!r.ok) return r;
  const c = xpCols(r.read.values, tab); const row = Number(b.row);
  const cur = String(r.read.values[row - 1]?.[c.name] ?? '').trim();
  if (!row || !cur || normalizeName(cur) !== normalizeName(String(b.name || ''))) return { ok: false, error: `That row in ESSM no longer holds ${b.name}. Refresh and try again.` };
  const cells = {}; const links = {};
  const set = (col, v, link) => { if (col < 0) return; cells[col] = v; if (link) links[col] = link; };
  const ck = b.checks || {};
  set(c.newsletter, !!ck.newsletter); set(c.visit, !!ck.visit); set(c.invite, !!ck.invite); set(c.greeting, !!ck.greeting); set(c.pps, !!ck.pps);
  if (tab === 'er') {
    const sup = (Array.isArray(b.supplies) ? b.supplies : []).slice(0, c.supplies.length).filter((x) => clean(x?.text));
    if (c.total >= 0) set(c.total, sup.length ? Math.min(8, sup.length) : '');
    c.supplies.forEach((col, i) => {
      const x = sup[i];
      const proof = x && LINK_RE.test(clean(x.proof, 500)) ? clean(x.proof, 500) : '';
      set(col.supply, x ? clean(x.text, 100) : '');
      set(col.proof, proof ? 'Here' : '', proof || '');
    });
  } else {
    set(c.snd, !!b.snd); set(c.finished, !!b.finished);
    const proof = LINK_RE.test(clean(b.proof, 500)) ? clean(b.proof, 500) : '';
    if (proof) set(c.proof, 'Here', proof);
  }
  const cols = Object.keys(cells).map(Number).sort((a, x) => a - x);
  if (!cols.length) return { ok: false, error: 'Nothing to send.' };
  const first = cols[0], last = cols[cols.length - 1];
  const values = Array(last - first + 1).fill(null); const lk = {};
  for (const col of cols) { values[col - first] = cells[col]; if (links[col]) lk[col - first] = links[col]; }
  const out = await callScript(s, 'writeRows', { sheetUrl: r.url, tab: r.tab, writes: [{ row, col: first + 1, values, links: lk }] }, 30000);
  if (!out.ok) return { ok: false, error: out.locked ? `That row is protected in ESSM (${out.error}).` : out.error };
  dropCache();
  return { ok: true };
}

/** SnD & finished partners: a partner whose end month (END column) has passed is set to "Finish" in the STATUS column
 *  (Active / Break / Finish) of ESSM's ER and BD 1.2 tabs. Blank statuses are left blank (that column is for continued
 *  partners). Daily job and Partner Database's Refresh. Returns [{ tab, row, name }]. */
export async function finishXp(s, today = todayJakarta()) {
  const now = today.slice(0, 7); const done = [];
  for (const tab of ['er', 'bd']) {
    const r = await readEssmTab(s, tab === 'er' ? 'erXpTab' : 'bdXpTab', {}, true);
    if (!r.ok) continue;
    const c = xpCols(r.read.values, tab); if (c.status < 0 || c.end < 0) continue;
    const rows = Object.keys(parseEssm(r.read.values)).flatMap((m) => parseXp(r.read.values, tab, m))
      .filter((it) => /^(active|break)$/i.test(it.status) && it.endMonth && it.endMonth < now);
    if (!rows.length) continue;
    const out = await callScript(s, 'writeRows', { sheetUrl: r.url, tab: r.tab, writes: rows.map((it) => ({ row: it.row, col: c.status + 1, values: ['Finish'] })) }, 30000);
    if (out.ok) done.push(...rows.filter((it) => out.done.includes(it.row)).map((it) => ({ tab, row: it.row, name: it.name })));
  }
  if (done.length) dropCache();
  return done;
}

/** Change a speaker: their ESSM row (checked to still hold their name) and their record here. Empty contacts are left
 *  as they are in ESSM (contacts aren't read from ESSM, so a blank box means "not typed here", not "erase"). */
export async function updateSpeaker(s, id, f, oldName, by) {
  const mine = (await s.getSetting('speakers')) || [];
  const rec = mine.find((x) => x.id === id);
  const row = rec?.essmRow || (String(id).startsWith('essm:') ? Number(String(id).slice(5)) : 0);
  if (row) {
    const r = await readEssmTab(s, 'speakerTab', {}, true);
    if (!r.ok) return r;
    const sc = speakerCols(r.read.values);
    if (!sc) return { ok: false, error: 'Couldn’t find the NO / NAME header in the Speakers Database tab.' };
    const { cols } = sc;
    const cur = String(r.read.values[row - 1]?.[cols.name] ?? '').trim();
    if (!cur || normalizeName(cur) !== normalizeName(oldName || rec?.name || '')) return { ok: false, error: `Row ${row} in ESSM no longer holds ${oldName || rec?.name}. Refresh and try again.` };
    const first = Math.min(...Object.values(cols).filter((c) => c >= 0)) + 1, last = Math.max(...Object.values(cols)) + 1;
    const vals = Array(last - first + 1).fill(null);
    const put = (k, v) => { if (cols[k] >= 0) vals[cols[k] + 1 - first] = v; };
    put('name', f.name); put('event', f.event); put('date', fmtDayLong(f.date)); put('institution', f.institution || '-'); put('role', f.role);
    put('expertise', f.expertise); put('profile', f.profile || null); put('pic', f.pic);
    if (f.whatsapp) put('whatsapp', f.whatsapp); if (f.email) put('email', f.email);
    const out = await callScript(s, 'writeRows', { sheetUrl: r.url, tab: r.tab, writes: [{ row, col: first, values: vals }] }, 30000);
    if (!out.ok) return { ok: false, error: out.locked ? `That part of ESSM is protected (${out.error}).` : out.error };
  }
  const next = { ...(rec || { id: `sp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, essmRow: row || 0 }), ...f,
    whatsapp: f.whatsapp || rec?.whatsapp || '', email: f.email || rec?.email || '', momUrl: f.momUrl || rec?.momUrl || '', loaUrl: f.loaUrl || rec?.loaUrl || '', editedBy: by, editedAt: new Date().toISOString() };
  await s.setSetting('speakers', [...mine.filter((x) => x.id !== next.id), next].slice(-400), null);
  dropCache();
  return { ok: true, speaker: next, row };
}

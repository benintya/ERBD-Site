// Fuzzy partner-name matching: "PT Pertamina Hall Prime" = "P.T. Pertamina Hall Prime" = "pt php" = "p.t. php".
// Used for ESSM duplicate checks and "is this the same partner?" hints. Scores 0..1:
//   >= SAME (0.93)   same partner, treat as a duplicate
//   >= MAYBE (0.75)  probably the same: ask a person
const LEGAL = new Set(['pt', 'cv', 'tbk', 'persero', 'ltd', 'inc', 'co', 'corp', 'llc', 'the', 'ud', 'fa', 'pte']);
const SMALL = new Set(['of', 'and', 'dan', 'di', 'for', 'untuk', 'x']);
export const SAME = 0.93;
export const MAYBE = 0.75;

/** Lowercase, no accents/punctuation, "&" → and, without legal words (PT, CV, Tbk…). */
export function normalizeName(name) {
  const t = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b([a-z])\.(?=[a-z]\.)/g, '$1') // p.t. → pt.  (letters joined by dots)
    .replace(/\.(?=[a-z]\b)/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const words = t.split(' ').filter(Boolean);
  const kept = words.filter((w) => !LEGAL.has(w));
  return (kept.length ? kept : words).join(' ');
}
const tokens = (n) => n.split(' ').filter(Boolean);
/** Initials of the meaningful words: "pertamina hall prime" → "php". */
export const acronym = (n) => tokens(n).filter((w) => !SMALL.has(w)).map((w) => (/^\d/.test(w) ? w : w[0])).join('');

function bigrams(s) {
  const t = s.replace(/ /g, '');
  const m = new Map();
  for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); }
  return m;
}
/** Dice coefficient of letter pairs (spelling-tolerant). */
function dice(a, b) {
  const A = bigrams(a), B = bigrams(b);
  const na = [...A.values()].reduce((x, y) => x + y, 0), nb = [...B.values()].reduce((x, y) => x + y, 0);
  if (!na || !nb) return a === b ? 1 : 0;
  let both = 0;
  for (const [g, c] of A) both += Math.min(c, B.get(g) || 0);
  return (2 * both) / (na + nb);
}

/** Can word `w` be read as the words `run` shortened, e.g. "php" = pertamina hall prime, "pro" = pro, "uni" = universitas?
 *  Each piece of `w` must be the start of the matching word; one word may also be written in full. */
function piecesMatch(w, run) {
  const go = (pos, k) => {
    if (k === run.length) return pos === w.length;
    for (let len = Math.min(run[k].length, w.length - pos); len >= 1; len--) {
      const piece = w.slice(pos, pos + len);
      // a shortened word must drop at least 2 letters ("bis" doesn't stand for "bisa")
      if (run.length > 1 && len < run[k].length && len > run[k].length - 2) continue;
      if (run[k].startsWith(piece) && go(pos + len, k + 1)) return true;
    }
    return false;
  };
  return go(0, 0);
}
/** Align two word lists, letting a word on either side stand for several words on the other.
 *  Returns null, or the letters used by the shortest abbreviation (to judge how sure we are). */
function align(a, b) {
  const memo = new Map();
  const go = (i, j) => {
    if (i === a.length && j === b.length) return { ok: true, shortest: Infinity, abbr: false };
    if (i === a.length || j === b.length) return null;
    const key = i + ',' + j;
    if (memo.has(key)) return memo.get(key);
    let best = null;
    const keep = (r, letters, abbr) => {
      if (!r) return;
      const cand = { ok: true, shortest: Math.min(r.shortest, abbr ? letters : Infinity), abbr: r.abbr || abbr };
      if (!best || cand.shortest > best.shortest) best = cand;
    };
    if (a[i] === b[j]) keep(go(i + 1, j + 1), 0, false);
    for (let k = 1; k <= 4 && j + k <= b.length; k++) {
      if (k === 1 && (a[i] === b[j] || a[i].length < 3)) continue; // one-word prefix only from 3 letters ("uni")
      if (piecesMatch(a[i], b.slice(j, j + k))) keep(go(i + 1, j + k), a[i].length, true);
    }
    for (let k = 2; k <= 4 && i + k <= a.length; k++) {
      if (piecesMatch(b[j], a.slice(i, i + k))) keep(go(i + k, j + 1), b[j].length, true);
    }
    memo.set(key, best);
    return best;
  };
  return go(0, 0);
}

/** How alike two partner names are (0..1). */
export function nameScore(a, b) {
  const x = normalizeName(a), y = normalizeName(b);
  if (!x || !y) return 0;
  if (x === y || x.replace(/ /g, '') === y.replace(/ /g, '')) return 1;
  const tx = tokens(x), ty = tokens(y);
  // abbreviations: "pt php" / "pertamina hall prime", "girl up ui" / "girl up universitas indonesia", "maven pro ui" / "mavenpro universitas indonesia"
  const al = align(tx, ty) || align(ty, tx);
  if (al?.ok) return al.shortest >= 3 ? 0.95 : 0.9; // a 2-letter abbreviation ("ui") could stand for other names too: ask
  const [ts, tl] = tx.length <= ty.length ? [tx, ty] : [ty, tx];
  // every word of the shorter name appears in the longer one ("jakarta post" / "the jakarta post daily", "cnn" / "cnn indonesia")
  const setL = new Set(tl);
  const contained = ts.filter((w) => setL.has(w)).length;
  const containScore = contained === ts.length && (ts.length >= 2 || ts[0].length >= 3) ? (ts.length >= 2 ? 0.86 + 0.07 * (ts.length / tl.length) : 0.8) : 0;
  return Math.max(containScore, Math.min(0.97, dice(x, y)));
}

/** Best match for `name` among `candidates` ([{ name, aliases?, ...any }]): { item, score, verdict: 'same'|'maybe'|'new' }. */
export function bestMatch(name, candidates) {
  let best = null, score = 0;
  for (const c of candidates || []) {
    for (const n of [c.name, ...(c.aliases || [])]) {
      const s = nameScore(name, n);
      if (s > score) { score = s; best = c; }
    }
  }
  return { item: best, score, verdict: score >= SAME ? 'same' : score >= MAYBE ? 'maybe' : 'new' };
}

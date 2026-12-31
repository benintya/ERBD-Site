// Members and personal PINs (v1.34).
//
// Developers add the term's members (nickname, full name, email, department, functional) in one go. With personal
// PINs switched on, signing in takes the site password, your nickname and your own PIN:
//   listed  : on the list, no PIN yet → they set one at their first sign-in (nothing to approve)
//   active  : has a PIN
//   pending : registered themselves (not on the list) → a developer approves or rejects them
// The server then knows who's signed in, so "only who asked can edit", bookings, drafts and the logs use the real
// person, not a typed name. PINs are stored as scrypt hashes, like the site password.
import crypto from 'node:crypto';
export const MEMBER_STATUSES = ['listed', 'active', 'pending'];
export const PIN_RE = /^\d{6,12}$/; // personal PINs (before v1.41)
// Member keys (v1.41): each member has their own random key, made by a developer and shown once. Only its SHA-256
// is kept (a 16-character random key can't be guessed, so a slow hash isn't needed, and it lets sign-in find the member).
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L look-alikes
export function newKey() {
  const b = crypto.randomBytes(16);
  const k = [...b].map((x) => KEY_ALPHABET[x % 32]).join('');
  return k.match(/.{4}/g).join('-'); // e.g. 7KQ4-M9XP-2HTW-R8VN
}
export const normKey = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const keyHash = (k) => crypto.createHash('sha256').update(`erbd-key:${normKey(k)}`).digest('hex');
export const findByKey = (list, k) => { const n = normKey(k); if (n.length < 12) return null; const h = keyHash(n); return list.find((m) => m.keyHash && m.keyHash === h) || null; };
const t = (v, k = 120) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, k);
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const normName = (n) => t(n, 40).toLowerCase();

export async function membersState(store) {
  const v = (await store.getSetting('members')) || {};
  return { on: !!v.on, list: Array.isArray(v.list) ? v.list : [] };
}
export const saveMembers = (store, state, actor) => store.setSetting('members', { on: !!state.on, list: state.list }, actor);
export const findMember = (list, name) => list.find((m) => normName(m.nickname) === normName(name));
/** What the browser may see about a member (never the PIN hash). */
export const publicMember = (m) => (m ? { id: m.id, nickname: m.nickname, fullName: m.fullName, email: m.email, dept: m.dept, func: m.func, status: m.status,
  hasPin: !!m.pinHash, hasKey: !!m.keyHash, keyAt: m.keyAt || '', access: m.access === 'other' ? 'other' : 'erbd', source: m.source, createdAt: m.createdAt, approvedBy: m.approvedBy || '', lastSignIn: m.lastSignIn || '' } : null);
export function cleanMember(x = {}) {
  return { nickname: t(x.nickname, 40), fullName: t(x.fullName, 80), email: t(x.email, 120).toLowerCase(), dept: t(x.dept, 30), func: t(x.func, 60) };
}
export function memberProblems(m) {
  const p = [];
  if (!m.nickname) p.push('a nickname');
  if (!m.fullName) p.push('the full name');
  if (!EMAIL_RE.test(m.email)) p.push('a working e-mail');
  if (!m.dept) p.push('the department');
  return p;
}
/** "nickname, full name, email, department, functional" lines (CSV or tab-separated, a header row is skipped). */
export function parseMemberLines(text) {
  const rows = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s*[,;]\s*/)).map((c) => c.replace(/^"|"$/g, '').trim()));
  const isHeader = (r) => !r.some((c) => EMAIL_RE.test(c)) && r.some((c) => /^(nick ?name|nama|e-?mail|full ?name)$/i.test(c));
  return rows.filter((r, i) => !(i === 0 && isHeader(r)))
    .map(([nickname, fullName, email, dept, func]) => cleanMember({ nickname, fullName, email, dept, func }));
}
export const newId = () => `m${Math.random().toString(36).slice(2, 9)}`;
/** Members whose functional is one of `funcs` (for e-mailing a team). */
export const membersWithFunc = (list, funcs) => list.filter((m) => m.status !== 'pending' && EMAIL_RE.test(m.email) && funcs.some((f) => String(m.func || '').toLowerCase() === f.toLowerCase()));

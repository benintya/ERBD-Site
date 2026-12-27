// After a partnership (v1.42): survey scores, the speaker list and the ready messages, shared by the Partner Database
// page (partner cards, "Our … Partners"), the Speakers card and the SnD card.
import { reactive } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';
import { contractStatus } from '@shared/partners.js';

export const post = reactive({ scores: null, scoresBusy: false, scoresErr: '', cfg: null, speakers: null, speakersBusy: false, speakersErr: '', term: null });

export async function loadConfig() { try { post.cfg = await api('/postexp/config'); } catch { /* the messages fall back to the defaults */ } }
export async function loadScores(fresh = false) {
  post.scoresBusy = true; post.scoresErr = '';
  try { post.scores = await api(`/postexp/scores${fresh ? '?refresh=1' : ''}`); } catch (e) { post.scoresErr = e.message; } finally { post.scoresBusy = false; }
}
export async function loadSpeakers(fresh = false) {
  post.speakersBusy = true; post.speakersErr = '';
  try { const d = await api(`/speakers${fresh ? '?refresh=1' : ''}`); post.speakers = d.speakers; post.term = d.term; if (!d.ok) post.speakersErr = d.error; }
  catch (e) { post.speakersErr = e.message; } finally { post.speakersBusy = false; }
}

/** How a score looks: 9–10 good, 7–8 fair, lower poor. */
export const scoreTone = (n) => (n == null ? '' : n >= 9 ? 'good' : n >= 7 ? 'fair' : 'poor');
export const fmtScore = (n) => (n == null ? '–' : Number.isInteger(n) ? String(n) : n.toFixed(1));

/* ---------- ready messages ---------- */
const hourJakarta = () => Number(new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 13));
export const greetTime = () => { const h = hourJakarta(); return h >= 4 && h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'; };
const titleOf = (c) => (c?.gender === 'm' ? 'Bapak' : c?.gender === 'f' ? 'Ibu' : 'Kak');
/** The partner's person to write to: the coordinator, else the representative, else anyone with a phone or e-mail. */
export function contactOf(p) {
  const cs = (p?.contacts || []).filter((c) => c.name || c.phone || c.email);
  return cs.find((c) => c.role === 'coordinator') || cs.find((c) => c.role === 'representative') || cs[0] || null;
}
export function fill(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? '')).replace(/[ \t]+([,.!])/g, '$1').replace(/ {2,}/g, ' ');
}
/** kind: 'survey' (partner, link by tab) | 'speaker' | 'newsletter'. */
export function draft(kind, { partner = '', contact = null, tab = 'er', event = '', name = '' } = {}) {
  const cfg = post.cfg || {};
  const link = kind === 'newsletter' ? cfg.newsletter?.url || '' : kind === 'speaker' ? cfg.links?.speaker : cfg.links?.[tab === 'bd' ? 'bd' : 'er'];
  const tpl = cfg.templates?.[kind] || '';
  const vars = { time: greetTime(), title: kind === 'speaker' ? 'Kak' : titleOf(contact), name: contact?.name || name || '', partner, link: link || '', event: event || 'acara kami',
    sender: user.value.fullName || user.value.name || '', quarter: cfg.quarter?.label || '' };
  return { text: fill(tpl, vars).trim(), link, phone: contact?.phone || '', email: contact?.email || '' };
}
export const waLink = (phone, text) => {
  let d = String(phone || '').replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`;
  return d.length >= 9 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
};
export const mailLink = (email, subject, text) => `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

/* ---------- when to send the post-partnership survey ---------- */
const todayJ = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
/** 'today' when the contract ends today; 'month' when only the month is known and it's this month; '' otherwise. */
export function ppsDue(p, endMonth = '') {
  const t = todayJ();
  if (p?.contractEnd) return p.contractEnd === t ? 'today' : '';
  return endMonth && endMonth === t.slice(0, 7) ? 'month' : '';
}
export const partnersEndingToday = (list) => (list || []).filter((p) => p.contractEnd === todayJ() && contractStatus(p) !== 'none');

/* ---------- bell: a copy-ready reminder to the department, grouped by PIC ---------- */
const byPic = (rows) => { const m = new Map(); for (const r of rows) { const k = (r.pic || '').trim() || 'No PIC yet'; if (!m.has(k)) m.set(k, []); m.get(k).push(r.line); } return [...m]; };
const deptOf = (tabs) => { const t = [...new Set(tabs)]; return t.length === 1 ? t[0].toUpperCase() : 'ER & BD'; };
/** SnD & Finished: who hasn't sent the newsletter and/or the post-partnership survey. rows: [{ name, pic, tab, newsletter, pps }] */
export function reminderSnd(rows) {
  const left = rows.filter((r) => !r.newsletter || !r.pps)
    .map((r) => ({ pic: r.pic, tab: r.tab, line: `${r.name} (${!r.newsletter && !r.pps ? 'newsletter + PPS' : !r.newsletter ? 'newsletter' : 'PPS'})` }));
  if (!left.length) return '';
  const cfg = post.cfg || {};
  const blocks = byPic(left).map(([pic, lines]) => `PIC: ${pic}\n${lines.join('\n')}`).join('\n\n');
  return `Hello ${deptOf(left.map((r) => r.tab))}! I would like to remind you guys to send a newsletter and post-partnership survey, especially for:\n\n${blocks}\n\nYou can access the links here:\nNewsletter: ${cfg.newsletter?.url || '(not uploaded yet)'}\nPPS:\nER: ${cfg.links?.er || ''}\nBD: ${cfg.links?.bd || ''}`;
}
/** Speakers who haven't answered the speaker survey yet. rows: [{ name, pic }] */
export function reminderSpeakers(rows, dept = 'ER') {
  if (!rows.length) return '';
  const blocks = byPic(rows.map((r) => ({ pic: r.pic, line: r.name }))).map(([pic, lines]) => `PIC: ${pic}\n${lines.join('\n')}`).join('\n\n');
  return `Hello ${dept}! I would like to remind you guys to send a Speaker Survey, especially for:\n\n${blocks}\n\nYou can access the PPS link here: ${post.cfg?.links?.speaker || ''}`;
}

<script setup>
import NoContacts from '../components/NoContacts.vue';
import MkRefresh from '../components/MkRefresh.vue';
// Partner Database: the logo wall for marketing ("Our 2027 Partners", downloadable as PNG),
// then every partner as a card. Anyone signed in can add partners and add or replace logos;
// only developers remove logos or partners and set the partnership year.
import FilterMenu from '../components/FilterMenu.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { api } from '../api.js';
import { flash } from '../notices.js';
import { partners, loadPartners, isDeveloper, sessionTick, config, user, useLocal, pardatPrefill, auth } from '../store.js';
import { CONTACT_ROLES, CATEGORIES, EXCLUSIVE_SUGGESTIONS, LOGO_VARIANTS, STAKEHOLDER_GROUPS, OUTREACH, MR_SCORES, PROFILE_LINKS, BD_STEPS, isInactive, PROJECT_SUPPORT_BD, supportStyle, supportOptions, groupTab, mrTotal, emptyProfile, emptyContact, emptyPartner, contractStatus, todayJakarta, checkPeriod, cleanPartner } from '@shared/partners.js';
import { bestMatch } from '@shared/match.js';
import { emptyContentRequest } from '@shared/content.js';
import { stage as queue, unstage, isPending, pendingOf, pending, diffCount, appliedTick } from '../devChanges.js';
import LogoSlot from '../partners/LogoSlot.vue';
import CatIcon from '../partners/CatIcon.vue';
import { logoUrl, uploadLogo } from '../partners/logo.js';
import { wallSections, wallTitle, wallLogo, renderWall, titleScale, POSTER_CM } from '../partners/wall.js';
import LogoTools from '../partners/LogoTools.vue';
import SpeakersCard from '../partners/SpeakersCard.vue';
import NpsBadge from '../partners/NpsBadge.vue';
import OverallNps from '../partners/OverallNps.vue';
import NpsAsk from '../partners/NpsAsk.vue';
import { post, loadScores, loadConfig } from '../partners/postexp.js';

const props = defineProps({ active: Boolean });
// survey scores (partners and speakers): read once when the page opens
const wallRefreshing = ref(false);
async function refreshWall() { wallRefreshing.value = true; try { await Promise.all([refreshWithEssm(), loadScores(true)]); } catch {} finally { wallRefreshing.value = false; } }
const mainEl = ref(null); const mainScrolled = ref(false); const mainMore = ref(true);
const moreBelow = (el) => !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 6;
function onMainScroll() { const el = mainEl.value; mainScrolled.value = el.scrollTop > 160; mainMore.value = moreBelow(el); }
const partnerOverallTitle = computed(() => (post.scoresErr || post.scores?.errors?.length ? `Couldn’t read every survey tab: ${post.scoresErr || post.scores.errors.join(' · ')}` : 'No partner survey answers yet'));
watch(() => props.active, (a) => { if (a && !post.scores && !post.scoresBusy) loadScores(); if (a && !post.cfg) loadConfig(); }, { immediate: true });
const q = ref('');
const cat = ref('all');
const showRemoved = ref(false);
const status = ref('all');   // all | active | inactive (contract ended)
const reach = ref('all');    // all | active (we reached them) | passive (they reached us)
const removed = ref([]);
const editing = ref(null);   // a copy being edited (has .id when it already exists)
const staged = ref({});      // variant -> { blob, url, sourceUrl }
const msg = ref(null);
const conflict = ref(false);
const busy = ref(false);
const tried = ref(false); // show the required fields in red after a save attempt

// Developers' edits wait in the floating panel until applied; the cards already show them, marked "Not applied".
const saveKey = (p) => `psave:${p.id || p._tmp}`;
const pendingSave = (p) => pendingOf(saveKey(p));
const withPending = computed(() => {
  const list = partners.value.map((p) => pendingSave(p)?.payload.partner || p);
  const added = pending.value.filter((o) => o.kind === 'partnerSave' && !o.payload.partner.id).map((o) => o.payload.partner);
  return [...list, ...added];
});
const isUnapplied = (p) => !!pendingSave(p);
const willRemove = (p) => isPending(`prm:${p.id}`);
const catLabel = (p) => (p.category === 'exclusive' ? p.exclusiveType || 'Exclusive partner' : CATEGORIES.find((c) => c.id === p.category)?.label || 'No category');
// sort (the filter button): A–Z, Z–A or latest added
const SORTS = [{ id: 'az', label: 'A–Z' }, { id: 'za', label: 'Z–A' }, { id: 'latest', label: 'Latest added' }];
const sortBy = ref('latest');
const sortList = (list, by) => [...list].sort(by === 'latest' ? (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) : (a, b) => (by === 'za' ? -1 : 1) * String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' }));
const filterCount = computed(() => (status.value !== 'all') + (cat.value !== 'all') + (reach.value !== 'all'));
const shown = computed(() => {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = showRemoved.value ? removed.value : withPending.value;
  const out = list.filter((p) => {
    if (cat.value !== 'all' && (cat.value === 'none' ? p.category : p.category !== cat.value)) return false;
    if (!showRemoved.value && status.value !== 'all' && (isInactive(p)) !== (status.value === 'inactive')) return false;
    if (reach.value !== 'all' && p.outreach !== reach.value) return false;
    const hay = [p.name, p.address, p.sectorEn, p.sectorId, p.exclusiveType, ...p.contacts.flatMap((c) => [c.name, c.email])].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  // ended partners stay at the end of the list, whatever the order
  return sortList(out, sortBy.value).sort((a, b) => isInactive(a) - isInactive(b));
});
const statusCounts = computed(() => {
  const ended = partners.value.filter((p) => isInactive(p)).length;
  return { active: partners.value.length - ended, inactive: ended };
});
const fmtDay = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''); // 30 Jun 2027
const fmtMonth = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '');
// Short enough for the card; the full dates are in the tooltip.
const statusChip = (p) => {
  const st = contractStatus(p);
  const full = [p.contractStart && fmtDay(p.contractStart), p.contractEnd && fmtDay(p.contractEnd)].filter(Boolean).join(' – ');
  if (st === 'active') return { st, full, text: p.contractEnd ? `Active until ${fmtDay(p.contractEnd)}` : 'Active' };
  if (st === 'upcoming') return { st, full, text: `Starts ${fmtDay(p.contractStart)}` };
  if (st === 'ended') return { st, full, text: p.contractEnd ? `Ended ${fmtDay(p.contractEnd)}` : 'Ended (Inactive in ESSM)' };
  if (st === 'unsigned') return { st: 'ended', full: 'No LoA link and “LoA signed” isn’t ticked. Add the contract (LoA) link or tick LoA signed to make it Active.', text: 'Inactive: no signed LoA' };
  if (p.fromEssm) return { st: 'unknown', full: 'From ESSM: contract dates not filled in yet', text: 'Dates unknown' };
  return null;
};
const groupLabel = (id) => STAKEHOLDER_GROUPS.find((g) => g.id === id)?.label || '';
const counts = computed(() => Object.fromEntries(['media', 'sponsor', 'exclusive'].map((c) => [c, partners.value.filter((p) => p.category === c).length])));
// Short chip text: the star says "exclusive", so "Exclusive Booth Partner" shows as "Booth Partner".
const chipLabel = (p) => (p.category === 'exclusive' ? (p.exclusiveType || 'Exclusive').replace(/^exclusive\s+/i, '') : catLabel(p));
const initials = (n) => n.split(/\s+/).filter((w) => !/^(pt|cv|the)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const fmt = (s) => (s ? new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '');

async function refresh() {
  try {
    if (showRemoved.value) removed.value = (await api('/partners?deleted=1')).filter((p) => p.deletedAt);
    else await loadPartners();
  } catch (e) { msg.value = { ok: false, text: e.message }; }
}
// The Refresh button: first make the links the same as ESSM's (both ways) and finish SnD partners past their end month,
// then load. Each partner updated from ESSM gets a pop-up.
async function refreshWithEssm() {
  if (!showRemoved.value) {
    try {
      const r = await api('/partners/essm-sync', { method: 'POST' });
      for (const u of r.updated || []) flash(`${u.name} is updated`, `From ESSM: ${u.said.join(', ')}.`);
      if (r.finished) flash('SnD updated', `${r.finished} partner${r.finished === 1 ? '' : 's'} past their end month set to Finish in ESSM.`);
    } catch { /* the list still loads */ }
  }
  await refresh();
}
const onChanged = () => refresh();
window.addEventListener('erbd:partners-changed', onChanged);
onBeforeUnmount(() => window.removeEventListener('erbd:partners-changed', onChanged));
// Others may be adding partners at the same time: refresh while this tab is open (not while editing).
let timer;
watch(() => props.active, (a) => {
  clearInterval(timer);
  if (a) { refresh(); timer = setInterval(() => { if (!editing.value && document.visibilityState === 'visible') refresh(); }, 30000); }
}, { immediate: true });
watch([showRemoved, sessionTick, appliedTick], refresh);
onBeforeUnmount(() => clearInterval(timer));

/* ---------- logo wall ---------- */
const wall = computed(() => config.wall || { year: new Date().getFullYear() + 1, title: 'Our {year} Partners' });
// Only partners whose contract hasn't ended appear on the wall.
const wallShown = computed(() => pendingOf('wall')?.payload || wall.value); // a developer's unapplied heading/year
const current = computed(() => partners.value.filter((p) => !isInactive(p)));
// Edit mode (anyone, e.g. MKT): show only some groups / kinds, hide single partners, set the spacing. Kept in this browser.
const wallMode = ref(false);
const KINDS = [['media', 'Media partners'], ['sponsor', 'Sponsors'], ['exclusive', 'Exclusive partners']];
const wallView = useLocal('wallView', { groups: [], kinds: KINDS.map((k) => k[0]), hidden: [], gapXpx: null, gapYpx: null });
const onYear = computed(() => current.value.filter((p) => p.category && !p.noLogoObligation && Number(p.year) === Number(wallShown.value.year)));
const wallGroups = computed(() => STAKEHOLDER_GROUPS.filter((g) => onYear.value.some((p) => p.stakeholderGroup === g.id)));
const toggleIn = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
const filtered = (hideHidden) => current.value.filter((p) => (!wallView.value.groups.length || wallView.value.groups.includes(p.stakeholderGroup))
  && (!hideHidden || !wallView.value.hidden.includes(p.id)));
// logos dragged into a new order (Edit wall) keep it, on the page and in the download
const ordered = (secs) => { const o = wallView.value.order || []; const at = (id) => { const i = o.indexOf(id); return i < 0 ? 1e6 : i; };
  return secs.map((x) => ({ ...x, items: x.items.map((p, i) => [p, i]).sort((a, b) => (at(a[0].id) - at(b[0].id)) || (a[1] - b[1])).map(([p]) => p) })); };
const sectionsAll = computed(() => ordered(wallSections(filtered(false), wallShown.value.year).filter((x) => wallView.value.kinds.includes(x.kind))));
const sections = computed(() => ordered(wallSections(filtered(true), wallShown.value.year).filter((x) => wallView.value.kinds.includes(x.kind))));
const dragging = ref(null); const dropAt = ref(null); // { id, before }
function onLogoDragStart(e, p) { dragging.value = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }
function onLogoDragOver(e, p, sec) {
  if (!dragging.value || dragging.value === p.id || !sec.items.some((x) => x.id === dragging.value)) return;
  e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); dropAt.value = { id: p.id, before: e.clientX < r.left + r.width / 2 };
}
function onLogoDrop(e, sec) {
  e.preventDefault(); const from = dragging.value, at = dropAt.value; dragging.value = null; dropAt.value = null;
  if (!from || !at || from === at.id) return;
  const ids = sec.items.map((x) => x.id).filter((id) => id !== from); const k = ids.indexOf(at.id); ids.splice(at.before ? k : k + 1, 0, from);
  const rest = (wallView.value.order || []).filter((id) => !ids.includes(id)); wallView.value.order = [...rest, ...ids];
}
const shownSections = computed(() => (wallMode.value ? sectionsAll.value : sections.value));
const wallFiltered = computed(() => wallView.value.groups.length > 0 || wallView.value.kinds.length < 3 || wallView.value.hidden.length > 0 || (wallView.value.order || []).length > 0);
function resetWallView() { wallView.value = { groups: [], kinds: KINDS.map((k) => k[0]), hidden: [], order: [], gapXpx: null, gapYpx: null }; }
// spacing in cm on an A3 poster of the wall; on the page it's scaled to the board's width
const boardEl = ref(null);
const boardW = ref(900);
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(([e]) => { boardW.value = e.contentRect.width || 900; }) : null;
watch(boardEl, (el, old) => { if (old) ro?.unobserve(old); if (el) ro?.observe(el); });
onBeforeUnmount(() => ro?.disconnect());
const gapStyle = computed(() => {
  const k = boardW.value / 2400, v = wallView.value; // px on the downloaded wall (2400 px wide), scaled to the page
  // below 0 the logos overlap: no gap, and negative margins (half on each side)
  const o = {};
  if (v.gapXpx != null) Object.assign(o, v.gapXpx < 0 ? { columnGap: '0px', '--wmx': `${(v.gapXpx * k) / 2}px` } : { columnGap: `${v.gapXpx * k}px` });
  if (v.gapYpx != null) Object.assign(o, v.gapYpx < 0 ? { rowGap: '0px', '--wmy': `${(v.gapYpx * k) / 2}px` } : { rowGap: `${v.gapYpx * k}px` });
  return o;
});
const gapNum = (k, dflt) => computed({ get: () => wallView.value[k] ?? dflt, set: (v) => { wallView.value[k] = Math.max(-300, Math.round(Number(v) || 0)); } });
const gapXpx = gapNum('gapXpx', 50), gapYpx = gapNum('gapYpx', 32);
const missing = computed(() => current.value.filter((p) => p.category && !p.noLogoObligation && Number(p.year) === Number(wallShown.value.year) && !p.logos?.color));
const style = ref('color');          // logos: color | dark
const background = ref('white');     // white | dark | transparent
const headings = ref(true);
const exporting = ref(false);
const exportTarget = ref('all');   // 'all' or a section key (media, sponsor, ex-<type>)
watch(sections, (secs) => { if (exportTarget.value !== 'all' && !secs.some((x) => x.key === exportTarget.value)) exportTarget.value = 'all'; });
// Columns of the board: media | sponsors | exclusive types stacked
const wallCount = computed(() => shownSections.value.reduce((a, x) => a + x.items.filter((p) => wallLogo(p, style.value)).length, 0));
const boardCols = computed(() => {
  const by = (k) => shownSections.value.filter((x) => x.kind === k);
  return [{ kind: 'media', sections: by('media') }, { kind: 'sponsor', sections: by('sponsor') }, { kind: 'exclusive', sections: by('exclusive') }]
    .filter((c) => c.sections.length);
});
const wallBg = computed(() => (background.value === 'dark' || (background.value === 'transparent' && style.value === 'dark') ? 'dark' : 'light'));
async function downloadWall() {
  exporting.value = true;
  try {
    const only = sections.value.find((x) => x.key === exportTarget.value);
    const blob = await renderWall({ sections: only ? [only] : sections.value, title: only ? '' : wallTitle(wall.value), style: style.value, background: background.value, headings: headings.value, gapX: wallView.value.gapXpx, gapY: wallView.value.gapYpx });
    const name = only ? `${wallTitle(wall.value)} - ${only.title}` : wallTitle(wall.value);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}.png` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { exporting.value = false; }
}
// developers: wall heading and year
const wallEdit = ref(null);
function saveWall() {
  const n = diffCount({ title: wall.value.title, year: wall.value.year }, wallEdit.value);
  if (n) queue({ key: 'wall', kind: 'wall', label: 'Logo wall heading & year', count: n, payload: { ...wallEdit.value } });
  else unstage('wall');
  wallEdit.value = null;
}

/* ---------- re-raise: a new contract for partners whose contract ended ---------- */
const reraising = ref(false);
const ended = computed(() => partners.value.filter((p) => contractStatus(p) === 'ended'));
const plusYear = (d) => { const x = new Date(`${d}T00:00:00`); x.setFullYear(x.getFullYear() + 1); x.setDate(x.getDate() - 1); return x.toISOString().slice(0, 10); };
const periods = ref({});    // id -> { start, end }
const periodOf = (p) => (periods.value[p.id] ||= { start: '', end: '' }); // people must give the new dates themselves
const reraiseMsg = ref(null);
// Re-raise is its own page; the browser's back button returns to the database.
function openReraise(p) {
  reraising.value = true; editing.value = null; reraiseMsg.value = null; if (p) periodOf(p);
  history.pushState({ ...(history.state || {}), reraise: true }, '');
  window.scrollTo({ top: 0 });
}
function closeReraise() { if (history.state?.reraise) history.back(); else reraising.value = false; }
const onPop = (e) => { reraising.value = !!e.state?.reraise; };
window.addEventListener('popstate', onPop);
onBeforeUnmount(() => window.removeEventListener('popstate', onPop));
async function reraise(p) {
  const { start, end } = periodOf(p);
  if (!start || !end) { reraiseMsg.value = { ok: false, text: `${p.name}: fill in the new start and end dates first.` }; return; }
  const { error } = checkPeriod(start, end);
  if (error) { reraiseMsg.value = { ok: false, text: `${p.name}: ${error}` }; return; }
  if (isDeveloper.value) {
    queue({ key: `rr:${p.id}`, kind: 'reraise', label: `Re-raise ${p.name} (${fmtDay(start)} – ${fmtDay(end)})`, count: 1, payload: { id: p.id, start, end } });
    reraiseMsg.value = { ok: true, text: `${p.name} will be re-raised when you apply your changes.` };
    return;
  }
  try {
    await api(`/partners/${p.id}/reraise`, { body: { start, end } });
    reraiseMsg.value = { ok: true, text: `${p.name} is active again, ${fmtDay(start)} to ${fmtDay(end)}.` };
    await refresh();
  } catch (e) { reraiseMsg.value = { ok: false, text: e.message }; }
}

/* ---------- editor ---------- */
const copy = (p) => JSON.parse(JSON.stringify(p));
function startNew() { tried.value = false; reraising.value = false; editing.value = { ...emptyPartner(), picAiesec: user.value.name.trim() }; staged.value = {}; msg.value = null; conflict.value = false; window.scrollTo({ top: 0 }); }
// from Market Research: the partner's name and the contacts someone picked there
watch(pardatPrefill, (p) => {
  if (!p) return;
  // from SnD & Finished: open a partner that has no contact yet
  if (p.editId) { const x = (partners.value || []).find((y) => y.id === p.editId); pardatPrefill.value = null; if (x) startEdit(x); return; }
  startNew();
  editing.value.name = p.name;
  if (p.contacts?.length) editing.value.contacts = p.contacts.map((c, i) => ({ ...emptyContact(i === 0 ? 'representative' : 'other'), name: c.name, phone: c.phone, email: c.email }));
  pardatPrefill.value = null;
}, { immediate: true });
// ESSM details
const picNames = computed(() => [...new Set(partners.value.map((p) => p.picAiesec).filter(Boolean))].sort());
function toggleSupport(x, key = 'projectSupport') {
  const a = editing.value[key] || [];
  editing.value[key] = a.includes(x) ? a.filter((y) => y !== x) : [...a, x];
}
const isBd = computed(() => groupTab(editing.value?.stakeholderGroup) === 'bd');
const supportList = computed(() => supportOptions(editing.value?.stakeholderGroup));
const shownLinks = computed(() => PROFILE_LINKS.filter((l) => !l.bd || isBd.value));
// one line on what each score means
const MR_HINT = { mrValues: 'Do their values match AIESEC’s?', mrVision: 'Does their vision fit youth leadership?',
  mrFocus: 'Are they working on something we can help with now?', mrProgram: 'Does one of our programs fit them?' };
// "Looks like X, already in the database" while typing a new partner's name
const lookalike = computed(() => {
  const e = editing.value;
  if (!e || e.id || (e.name || '').trim().length < 2) return null;
  const m = bestMatch(e.name, partners.value);
  return m.verdict === 'new' ? null : m;
});
const essmLine = computed(() => {
  const e = editing.value?.essm?.entries || {};
  const parts = Object.entries(e).map(([start, x]) => `${x.month}${x.row ? ` row ${x.row}` : ''}${x.how === 'matched' ? ` (as “${x.as}”)` : ''}`);
  return parts.length ? `In ESSM: ${parts.join(', ')}` : editing.value?.id ? 'Not in ESSM yet.' : '';
});
function openContent() {
  const q = emptyContentRequest();
  q.partner = editing.value.name; q.partnerId = editing.value.id; q.igs = [...(editing.value.igAccounts || [])];
  sessionStorage.setItem('erbd.contentPreset', JSON.stringify(q));
  window.dispatchEvent(new CustomEvent('erbd:goto', { detail: 'mkt' }));
}
const original = ref(null); // the applied version, to count a developer's changes
function startEdit(p) {
  tried.value = false; reraising.value = false; msg.value = null; conflict.value = false;
  const waiting = pendingSave(p);
  editing.value = { ...emptyProfile(), ...copy(p) };
  staged.value = waiting ? { ...waiting.payload.logos } : {};
  original.value = partners.value.find((x) => x.id === p.id) || null;
  changeLog.value = null;
  if (p.id) api(`/partners/${p.id}/history`).then((h) => { if (editing.value?.id === p.id) changeLog.value = h; }).catch(() => { changeLog.value = []; });
  window.scrollTo({ top: 0 });
}
// the partner's change log (everyone sees who changed what; values stay out)
const changeLog = ref(null);
const historyShown = ref(10);
const FIELD_LABEL = { name: 'name', address: 'address', postalCode: 'postal code', sectorId: 'sector', sectorEn: 'sector (EN)', bankName: 'bank', bankAccount: 'bank account',
  bankHolder: 'account holder', notes: 'notes', category: 'category', exclusiveType: 'exclusivity', noLogoObligation: 'logo obligation', year: 'wall year',
  contractStart: 'contract start', contractEnd: 'contract end', stakeholderGroup: 'stakeholder group', outreach: 'approach', marketResearchDate: 'market research date',
  contacts: 'contacts', picAiesec: 'PIC', projectSupport: 'project support', finalSupport: 'final project support', mrValues: 'MR: values', mrVision: 'MR: vision',
  mrFocus: 'MR: current focus', mrProgram: 'MR: program', proposalLink: 'proposal link', momLink: 'MoM link', contractLink: 'contract link', invoiceLink: 'invoice link',
  igAccount: 'Instagram', igAccounts: 'Instagram', aliases: 'other names', bdOutreach: 'checklist', bdReply: 'checklist', bdProposal: 'checklist', bdMeeting: 'checklist',
  bdFollowUp: 'checklist', fromEssm: 'ESSM import', essmInactive: 'ESSM status' };
const ACTION = { 'partner.create': 'Added the partner', 'partner.delete': 'Removed the partner', 'partner.restore': 'Restored the partner', 'partner.reraise': 'Re-raised' };
function historyText(h) {
  if (h.action === 'partner.update' && h.fields.length) return `Changed ${[...new Set(h.fields.map((f) => FIELD_LABEL[f] || f))].join(', ')}`;
  return ACTION[h.action] || h.summary || h.action;
}
const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function cancel() { editing.value = null; staged.value = {}; conflict.value = false; }
function addContact() {
  const has = (r) => editing.value.contacts.some((c) => c.role === r);
  editing.value.contacts.push(emptyContact(!has('representative') ? 'representative' : !has('coordinator') ? 'coordinator' : 'other'));
}
const stage = (variant, v) => { staged.value = { ...staged.value, [variant]: v }; };
const useCleaned = ({ variant, blob }) => stage(variant, { blob, url: URL.createObjectURL(blob), sourceUrl: '' });

async function save() {
  const e = editing.value;
  tried.value = true;
  if (!e.stakeholderGroup) { msg.value = { ok: false, text: 'Choose the stakeholder group.' }; return; }
  if (!e.marketResearchDate) { msg.value = { ok: false, text: 'Give the date of the market research.' }; return; }
  if (isDeveloper.value) return queueSave(e);
  busy.value = true; msg.value = null; conflict.value = false;
  try {
    let saved = e.id
      ? await api(`/partners/${e.id}`, { method: 'PUT', body: { partner: e, version: e.version } })
      : await api('/partners', { body: { partner: e } });
    for (const [variant, st] of Object.entries(staged.value)) saved = await uploadLogo(saved.id, variant, st.blob, st.sourceUrl);
    msg.value = { ok: true, text: `Saved ${saved.name}. Everyone signed in can see it now.` };
    editing.value = null; staged.value = {};
    await refresh();
  } catch (err) {
    msg.value = { ok: false, text: err.message };
    conflict.value = err.status === 409 && !!err.info?.current;
  } finally { busy.value = false; }
}
// Developers: the edit waits in the floating panel, counted field by field.
const META = ['updatedAt', 'updatedBy', 'createdAt', 'createdBy', 'version', 'logos', 'deletedAt', '_tmp'];
const bare = (p) => Object.fromEntries(Object.entries(p || {}).filter(([k]) => !META.includes(k)));
function queueSave(e) {
  const { error } = cleanPartner(e);
  if (error) { msg.value = { ok: false, text: error }; return; }
  if (!e.id && !e._tmp) e._tmp = `new-${Date.now()}`;
  const logos = { ...staged.value };
  const fields = e.id ? diffCount(bare(original.value), bare(e)) : 1;
  const count = fields + Object.keys(logos).length;
  if (!count) { unstage(saveKey(e)); editing.value = null; msg.value = { ok: true, text: 'No changes to apply.' }; return; }
  queue({ key: saveKey(e), kind: 'partnerSave', label: `${e.id ? 'Edit' : 'Add'} ${e.name}`, count, payload: { partner: copy(e), logos } });
  msg.value = { ok: true, text: `${e.name}: ${count} change${count === 1 ? '' : 's'} waiting. Apply them from the panel at the bottom right.` };
  editing.value = null; staged.value = {};
}
function discardPending(p) { unstage(saveKey(p)); }

/** After a conflict: load the latest version and edit that (staged logos are kept). */
async function reloadLatest() {
  const latest = await api(`/partners/${editing.value.id}`);
  editing.value = copy(latest); conflict.value = false;
  msg.value = { ok: true, text: 'Loaded the latest version. Make your change again and save.' };
  refresh();
}
// Developer-only actions: each waits in the floating panel until applied.
const logoKey = (v) => `logo:${editing.value?.id}:${v}`;
const variantLabel = (v) => LOGO_VARIANTS.find((x) => x.id === v)?.label || v;
function removeLogo(variant) {
  queue({ key: logoKey(variant), kind: 'logoDelete', label: `Remove the ${variantLabel(variant).toLowerCase()} logo of ${editing.value.name}`, count: 1, payload: { id: editing.value.id, variant } });
}
function remove() {
  const p = editing.value;
  queue({ key: `prm:${p.id}`, kind: 'partnerRemove', label: `Remove ${p.name}`, count: 1, payload: { id: p.id } });
  editing.value = null; msg.value = { ok: true, text: `${p.name} will be removed when you apply your changes.` };
}
function restore(p) { queue({ key: `prm:${p.id}`, kind: 'partnerRestore', label: `Restore ${p.name}`, count: 1, payload: { id: p.id } }); }
function purge(p) { queue({ key: `prm:${p.id}`, kind: 'partnerPurge', label: `Delete ${p.name} permanently`, count: 1, payload: { id: p.id } }); }
const removedAction = (p) => pendingOf(`prm:${p.id}`)?.kind;
const cardLogo = (p) => pendingSave(p)?.payload.logos?.color?.url || (isPending(`logo:${p.id}:color`) ? '' : logoUrl(p, 'color'));
</script>

<template>
  <div>
    <!-- ================= editor ================= -->
    <template v-if="editing">
      <div class="card" id="partnerEditor">
        <h2>{{ editing.id ? `Edit ${editing.name}` : 'New partner' }}</h2>
        <p class="sub" v-if="editing.id">Last updated by {{ editing.updatedBy || 'unknown' }}, {{ fmt(editing.updatedAt) }}.</p>
      <div class="logo-type-row">
      <div class="logo-sec" id="logoCard">
        <label>Logos</label>
        <div class="logo-line">
        <div class="logo-slots">
          <LogoSlot v-for="v in LOGO_VARIANTS" :key="v.id" :variant="v.id" :label="v.label" :current="isPending(logoKey(v.id)) ? '' : logoUrl(editing, v.id)"
            :staged="staged[v.id]" :can-remove="isDeveloper" @stage="stage(v.id, $event)" @remove="removeLogo(v.id)" />
        </div>
        <details class="bg-remover" id="bgRemover"><summary><span class="bgr-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20 15 9M14 4v2M19 9h2M17.5 5.5 19 4M17.5 12.5 19 14M10 5.5 8.5 4" /><path d="m13 7 4 4" /></svg></span><span class="bgr-t">Background remover</span><span class="bgr-sub">Take a logo’s background off, or make it all white</span><svg class="bgr-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></summary>
          <LogoTools :targets="LOGO_VARIANTS" @use="useCleaned" /></details>
        </div>
        <div v-for="v in LOGO_VARIANTS.filter((x) => editing.id && isPending(logoKey(x.id)))" :key="v.id" class="pending-note">
          {{ v.label }} logo will be removed when you apply. <button type="button" class="linkish" @click="unstage(logoKey(v.id))">Undo</button></div>
      </div>
        <div class="type-col"><label>Partner type</label>
        <div class="cat-pick" id="pCategory" role="radiogroup" aria-label="Partner type">
          <button v-for="c in CATEGORIES" :key="c.id" type="button" role="radio" :aria-checked="editing.category === c.id"
            class="cat-opt" :class="[`chip-${c.id}`, { on: editing.category === c.id }]" @click="editing.category = c.id"><span class="cat-ic"><CatIcon :name="c.id" /></span><span>{{ c.label }}</span><span class="cat-check" aria-hidden="true">✓</span></button>
        </div></div>
      </div>
        <div class="grid4" style="margin-top:14px">
          <div class="s2"><label>Legal name <span class="req">*</span></label><input v-model="editing.name" placeholder="PT Contoh Sejahtera" id="pName">
            <div v-if="lookalike" class="pending-note lookalike" id="pLookalike">Looks like <b>{{ lookalike.item.name }}</b>, already in the database.
              <button type="button" class="linkish" @click="startEdit(lookalike.item)">Open it</button></div></div>
          <div><label>Stakeholder group <span class="req">*</span></label>
            <select v-model="editing.stakeholderGroup" id="pGroup" :class="{ bad: tried && !editing.stakeholderGroup }">
              <option value="" disabled>Choose…</option>
              <optgroup label="ER (ESSM [ER] tab)"><option v-for="g in STAKEHOLDER_GROUPS.filter((x) => x.tab === 'er')" :key="g.id" :value="g.id">{{ g.label }}</option></optgroup>
              <optgroup label="BD (ESSM [BD] tab)"><option v-for="g in STAKEHOLDER_GROUPS.filter((x) => x.tab === 'bd')" :key="g.id" :value="g.id">{{ g.label }}</option></optgroup>
            </select></div>
          <div><label>Market research <span class="req">*</span></label>
            <input v-model="editing.marketResearchDate" type="date" id="pResearch" :class="{ bad: tried && !editing.marketResearchDate }"></div>

          <div class="s2"><label>Registered address</label><input v-model="editing.address" placeholder="Jl. Jend. Sudirman Kav. 52-53, Senayan, Jakarta Selatan"></div>
          <div><label>Postal code</label><input v-model="editing.postalCode" placeholder="12190" inputmode="numeric" maxlength="5" id="pPostal"></div>
          <div><label>Outreach</label>
            <div class="seg seg-fill" id="pOutreach">
              <button v-for="o in OUTREACH" :key="o.id" type="button" :class="{ on: editing.outreach === o.id }" :title="o.note" @click="editing.outreach = o.id">{{ o.label }}</button>
            </div></div>

          <div><label>Contract start</label><input v-model="editing.contractStart" type="date" id="pStart"></div>
          <div><label>Contract end</label><input v-model="editing.contractEnd" type="date" id="pEnd"></div>
          <div><label>Business sector (ID)</label><input v-model="editing.sectorId" placeholder="bidang teknologi pendidikan"></div>
          <div><label>Business sector (EN)</label><input v-model="editing.sectorEn" placeholder="the education technology industry"></div>

          <div v-if="editing.category === 'exclusive'" class="s2"><label>Exclusive partner type <span class="req">*</span></label>
            <input v-model="editing.exclusiveType" list="exclusiveTypes" placeholder="Exclusive Booth Partner" id="pExclusive">
            <datalist id="exclusiveTypes"><option v-for="x in EXCLUSIVE_SUGGESTIONS" :key="x" :value="x" /></datalist></div>
          <div v-if="isDeveloper"><label>Partnership year <span class="pill dev">dev</span></label>
            <input v-model.number="editing.year" type="number" min="2000" max="2100" :placeholder="String(wall.year)" id="pYear"></div>
          <div class="check-cell"><label class="check"><input type="checkbox" v-model="editing.noLogoObligation" id="pNoObligation"> No logo placement obligation</label></div>
        </div>
        <details class="guide" style="margin-top:14px">
          <summary>Bank details (for Monetary LoAs)</summary>
          <div class="grid4" style="margin-top:10px">
            <div><label>Bank</label><input v-model="editing.bankName" placeholder="Bank Mandiri"></div>
            <div><label>Account number</label><input v-model="editing.bankAccount" placeholder="123-00-0000000-0"></div>
            <div class="s2"><label>Account holder</label><input v-model="editing.bankHolder" placeholder="PT Contoh Sejahtera"></div>
          </div>
        </details>
        <div class="grid" style="margin-top:12px"><div class="full"><label>Notes</label>
          <textarea v-model="editing.notes" rows="2" placeholder="e.g. Met at the UI career fair; prefers WhatsApp" id="pNotes" /></div></div>
      </div>

      <div class="card" id="essmCard">
        <h2>ESSM details</h2>
        <p class="sub">What ESSM asks about this partner. Filled in here, they go into ESSM automatically ({{ isBd ? 'BD' : 'ER' }} tab).</p>
        <div class="grid4">
          <div><label>PIC from AIESEC</label>
            <template v-if="isDeveloper"><input v-model="editing.picAiesec" id="pPic" list="picList" placeholder="e.g. Ben"><datalist id="picList"><option v-for="n in picNames" :key="n" :value="n" /></datalist></template>
            <div v-else class="readonly-field" id="pPic" :title="'The nickname of whoever added this partner'">{{ editing.picAiesec || user.name || '–' }}</div></div>
          <div class="s3"><label>Also known as <span class="opt">(short names, comma-separated)</span></label>
            <input :value="(editing.aliases || []).join(', ')" id="pAliases" placeholder="e.g. PHP, Pertamina Hall" @change="editing.aliases = $event.target.value.split(',').map((x) => x.trim()).filter(Boolean)"></div>
        </div>
        <label style="margin-top:14px">{{ isBd ? 'Prospected project support' : 'Project support' }}</label>
        <div class="chip-picks" id="pSupport">
          <button v-for="x in supportList" :key="x" type="button" class="chip-pick sup" :style="supportStyle(x, isBd ? 'bd' : 'er')" :class="{ on: editing.projectSupport.includes(x) }" :aria-pressed="editing.projectSupport.includes(x)"
            @click="toggleSupport(x)">{{ x }}</button>
        </div>
        <label style="margin-top:14px">Market research: partnership alignment <span class="opt">(1 = low, 5 = high)</span></label>
        <div class="mr-grid" id="pScores">
          <div v-for="m in MR_SCORES" :key="m.id" class="mr-item"><span class="att-lbl">{{ m.label }} <span class="mr-hint">{{ MR_HINT[m.id] }}</span></span>
            <div class="seg mr-seg"><button v-for="n in 5" :key="n" type="button" :class="{ on: editing[m.id] === n }" :data-score="m.id + n" @click="editing[m.id] = editing[m.id] === n ? null : n">{{ n }}</button></div></div>
          <div class="mr-total"><span class="att-lbl">Total</span><b id="pMrTotal">{{ mrTotal(editing) || '–' }}</b><span class="hint">/ 20</span></div>
        </div>
        <template v-if="isBd">
          <label style="margin-top:14px">Sales checklist</label>
          <div class="chip-picks" id="pBdSteps">
            <button v-for="st in BD_STEPS" :key="st.id" type="button" class="chip-pick" :class="{ on: editing[st.id] }" :aria-pressed="!!editing[st.id]" :data-step="st.id"
              @click="editing[st.id] = !editing[st.id]">{{ st.label }}</button>
            <span class="chip-pick on fixed" title="There is a contract period">Contract signed</span>
          </div>
          <label style="margin-top:14px">Final project support</label>
          <div class="chip-picks" id="pFinalSupport">
             <button v-for="x in PROJECT_SUPPORT_BD" :key="x" type="button" class="chip-pick sup" :style="supportStyle(x, 'bd')" :class="{ on: (editing.finalSupport || []).includes(x) }" :aria-pressed="(editing.finalSupport || []).includes(x)"
              @click="toggleSupport(x, 'finalSupport')">{{ x }}</button>
          </div>
        </template>
        <p v-if="essmLine" class="hint essm-line" id="pEssmLine">{{ essmLine }}</p>
        <div class="grid" style="margin-top:12px">
          <div v-for="l in shownLinks" :key="l.id"><label>{{ l.label }}</label><input v-model="editing[l.id]" :id="'p_' + l.id" placeholder="https://drive.google.com/…">
            <label v-if="l.id === 'contractLink'" class="check loa-signed"><input v-model="editing.contractSigned" type="checkbox" id="p_contractSigned"> LoA signed <span class="hint">(no link yet)</span></label></div>
        </div>
      </div>

      <div class="card">
        <h2>Contacts</h2>
        <NoContacts v-if="!auth.contacts" id="pNoContacts" />
        <template v-else>
        <div v-for="(c, i) in editing.contacts" :key="i" class="contact-row">
          <div class="grid4">
            <div><label>Role</label><select v-model="c.role"><option v-for="r in CONTACT_ROLES" :key="r.id" :value="r.id">{{ r.label }}</option></select></div>
            <div><label>Name <span class="req">*</span></label><input v-model="c.name" placeholder="Rina Pratiwi" class="cName"></div>
            <div><label>Title (ID)</label><input v-model="c.titleId" placeholder="Manajer Pemasaran"></div>
            <div><label>Title (EN)</label><input v-model="c.titleEn" placeholder="Marketing Manager"></div>
            <div><label>Phone</label><input v-model="c.phone" placeholder="+62 812 3456 7890"></div>
            <div><label>Email</label><input v-model="c.email" placeholder="rina.pratiwi@contoh.co.id" class="cEmail"></div>
            <div :class="{ s2: c.role !== 'representative' }"><label>Office address</label><input v-model="c.officeAddress" placeholder="Gedung Contoh Lt. 5, Jl. M.H. Thamrin No. 1, Jakarta Pusat"></div>
            <div v-if="c.role === 'representative'"><label>Pronoun in the LoA</label>
              <select v-model="c.gender"><option value="f">female (her)</option><option value="m">male (his)</option><option value="x">not specified (their)</option></select></div>
          </div>
          <button class="x" title="Remove contact" @click="editing.contacts.splice(i, 1)">×</button>
        </div>
        <button class="btn ghost small" id="addContact" @click="addContact">+ Add contact</button>
        </template>
      </div>

      <div class="card">
        <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="partnerMsg">{{ msg.text }}</div>
        <div class="actions">
          <button class="btn" :disabled="busy" id="savePartner" @click="save">{{ busy ? 'Saving…' : isDeveloper ? 'Done' : 'Save partner' }}</button>
          <button v-if="conflict" class="btn ghost" id="reloadPartner" @click="reloadLatest">Reload latest version</button>
          <button class="btn ghost" @click="cancel">Cancel</button>
          <button v-if="editing.id && isDeveloper" class="btn ghost danger" @click="remove">Remove partner</button>
          <button v-if="isDeveloper && isUnapplied(editing)" class="btn ghost" id="discardPartner" @click="discardPending(editing); cancel()">Discard waiting changes</button>
        </div>
      </div>
      <div v-if="editing.id" class="history-quiet" id="partnerHistory">
        <h3 class="list-title">Changes</h3>
        <p v-if="changeLog === null" class="hint">Loading…</p>
        <p v-else-if="!changeLog.length" class="hint">No changes recorded yet.</p>
        <ul v-else class="history-list" :class="{ fades: changeLog.length > 4 }">
          <li v-for="h in changeLog" :key="h.id"><b>{{ h.actor }}</b><span v-if="h.dev" class="pill dev">dev</span>
            <span class="hist-what">{{ historyText(h) }}</span><span class="hint">{{ fmtWhen(h.at) }}</span></li>
        </ul>
      </div>

    </template>

    <!-- ================= re-raise (its own page) ================= -->
    <template v-else-if="reraising">
      <div class="card" id="reraisePage">
        <button type="button" class="back-btn" id="reraiseBack" @click="closeReraise"><span aria-hidden="true">←</span> Back to Partner Database</button>
        <h2 class="page-title">Re-raise ended partners</h2>
        <p class="sub">Give a new contract period and re-raise. The partner becomes active again and returns to the logo wall.</p>
        <div v-if="reraiseMsg" class="msg" :class="reraiseMsg.ok ? 'ok' : 'err'" id="reraiseMsg">{{ reraiseMsg.text }}</div>
        <div v-if="ended.length" class="rr-list">
          <div v-for="p in ended" :key="p.id" class="rr-row" :class="{ waiting: isPending(`rr:${p.id}`) }" :data-name="p.name">
            <div class="rr-logo"><img v-if="p.logos?.color" :src="logoUrl(p, 'color')" :alt="p.name"><span v-else class="pcard-initials">{{ initials(p.name) }}</span></div>
            <div class="rr-name"><strong>{{ p.name }}</strong><span class="hint">Ended {{ fmtDay(p.contractEnd) }}</span></div>
            <template v-if="isPending(`rr:${p.id}`)">
              <div class="rr-wait">Waiting to apply</div>
              <button class="btn ghost" @click="unstage(`rr:${p.id}`)">Undo</button>
            </template>
            <template v-else>
              <div class="rr-dates">
                <div><span class="att-lbl">New start</span><input v-model="periodOf(p).start" type="date" class="rr-start"></div>
                <div><span class="att-lbl">New end</span><input v-model="periodOf(p).end" type="date" class="rr-end"></div>
              </div>
              <button class="btn rr-go" @click="reraise(p)"><CatIcon name="reraise" /> Re-raise</button>
            </template>
          </div>
        </div>
        <div v-else class="hint">No ended partners. Partners show up here once their contract end date has passed.</div>
      </div>
    </template>

    <!-- ================= wall + database (left), speakers (right) ================= -->
    <div v-else class="pd-layout">
     <div ref="mainEl" class="pd-main pane-scroll" :class="{ 'fade-more': mainMore }" id="pdMain" @scroll.passive="onMainScroll">
      <div class="card wall-card" id="logoWall">
        <div class="wall-head">
          <h2 class="wall-title">{{ wallTitle(wallShown) }} <span v-if="isPending('wall')" class="pill waiting-pill">Not applied</span></h2>
          <OverallNps :avg="post.scores?.overall?.partner ?? null" :er="post.scores?.overall?.partnerEr ?? null" :bd="post.scores?.overall?.partnerBd ?? null" split id="partnerOverall" :empty-title="partnerOverallTitle" />
          <div class="actions" style="margin:0">
            <button v-if="isDeveloper && !wallEdit" class="btn ghost small" id="editWall" @click="wallEdit = { title: wallShown.title, year: wallShown.year }">Edit heading &amp; year</button>
            <button type="button" class="btn small" :class="wallMode ? '' : 'ghost'" id="wallMode" @click="wallMode = !wallMode">{{ wallMode ? 'Done editing' : 'Edit wall' }}</button>
            <makara-refresh icon class="mk-icon wall-refresh" id="wallRefresh" title="Refresh partners and survey scores" :loading="wallRefreshing" @click="refreshWall">Refresh partners and survey scores</makara-refresh>
          </div>
        </div>
        <p v-if="post.scoresErr || post.scores?.errors?.length" class="hint score-warn" id="pdScoreWarn">Survey scores: {{ post.scoresErr || post.scores.errors[0] }}</p>
        <div v-if="wallFiltered && !wallMode" class="hint wall-filtered" id="wallFilteredNote">Showing a filtered wall. <button type="button" class="linkish" @click="resetWallView">Show everything</button></div>
        <form v-if="wallEdit" class="grid wall-edit" @submit.prevent="saveWall">
          <div><label>Heading <span class="opt">({year} is replaced)</span></label><input v-model="wallEdit.title" id="wallTitle"></div>
          <div><label>Year shown</label><input v-model.number="wallEdit.year" type="number" min="2000" max="2100" id="wallYear"></div>
          <div class="full actions"><button class="btn small" type="submit">Done</button><button class="btn ghost small" type="button" @click="wallEdit = null">Cancel</button></div>
        </form>
        <div ref="boardEl" class="wall-board" :class="[wallBg, `cols-${boardCols.length}`, { editing: wallMode, see: background === 'transparent' }]" id="wallBoard" :style="{ '--wt': titleScale(wallCount) }">
          <template v-if="boardCols.length">
            <div v-for="c in boardCols" :key="c.kind" class="wall-col" :class="[`col-${c.kind}`, { many: c.kind === 'exclusive' && c.sections.length > 2 }]">
              <section v-for="sec in c.sections" :key="sec.key" class="wall-panel" :class="`panel-${sec.kind}`" :data-key="sec.key">
                <h3 v-if="headings">{{ sec.title }}</h3>
                <div class="wall-logos" :style="gapStyle">
                  <template v-for="p in sec.items" :key="p.id">
                    <img v-if="wallLogo(p, style)" :src="wallLogo(p, style).url" :alt="p.name" :title="wallMode ? `${p.name}: drag to move, click to ${wallView.hidden.includes(p.id) ? 'show' : 'hide'}` : p.name"
                      :class="{ gray: wallLogo(p, style).gray, 'wl-hidden': wallView.hidden.includes(p.id), 'drop-before': dropAt?.id === p.id && dropAt.before, 'drop-after': dropAt?.id === p.id && !dropAt.before, dragging: dragging === p.id }"
                      :data-partner="p.name" :draggable="wallMode" @dragstart="onLogoDragStart($event, p)" @dragover="onLogoDragOver($event, p, sec)" @drop="onLogoDrop($event, sec)" @dragend="dragging = null; dropAt = null" @click="wallMode && toggleIn(wallView.hidden, p.id)">
                  </template>
                </div>
              </section>
            </div>
          </template>
          <div v-else class="hint wall-empty">No {{ wallShown.year }} partners with a logo yet.</div>
        </div>
        <div v-if="missing.length" class="hint" id="wallMissing">Still need a logo: {{ missing.map((p) => p.name).join(', ') }}</div>
        <div v-if="wallMode" class="wall-tools" id="wallTools">
          <div class="wt-row"><span class="att-lbl">Show</span>
            <div class="chip-picks">
              <button v-for="k in KINDS" :key="k[0]" type="button" class="chip-pick" :class="{ on: wallView.kinds.includes(k[0]) }" :data-kind="k[0]" @click="toggleIn(wallView.kinds, k[0])">{{ k[1] }}</button>
            </div></div>
          <div class="wt-row"><span class="att-lbl">Stakeholder group <span class="opt">(none picked = all)</span></span>
            <div class="chip-picks" id="wallGroups">
              <button v-for="g in wallGroups" :key="g.id" type="button" class="chip-pick" :class="{ on: wallView.groups.includes(g.id) }" :data-group="g.id" @click="toggleIn(wallView.groups, g.id)">{{ g.label }}</button>
              <span v-if="!wallGroups.length" class="hint">No groups set on this year’s partners yet.</span>
            </div></div>
          <div class="wt-row wt-gaps">
            <label class="lt-range">Space beside logos <input v-model.number="gapXpx" type="range" min="-200" max="400" step="1" id="wallGapX"><input v-model.number="gapXpx" type="number" min="-300" class="px-in" id="wallGapXn" aria-label="Space beside logos, px"><span>px</span></label>
            <label class="lt-range">Space above / under <input v-model.number="gapYpx" type="range" min="-200" max="400" step="1" id="wallGapY"><input v-model.number="gapYpx" type="number" min="-300" class="px-in" id="wallGapYn" aria-label="Space above and under logos, px"><span>px</span></label>
            <span class="hint">In px on the downloaded wall (2400 px wide), like in Figma. Below 0 the logos overlap.</span>
          </div>
          <div class="wt-row"><span class="hint">Drag a logo next to another to move it. Click a logo to hide it from the wall (and the download); click again to bring it back.</span>
            <button type="button" class="btn ghost small" id="wallReset" @click="resetWallView">Reset</button></div>
        </div>
        <div class="wall-export">
          <div class="seg"><button v-for="o in [['color','Colour'],['dark','All white logos']]" :key="o[0]" type="button"
            :class="{ on: style === o[0] }" @click="style = o[0]">{{ o[1] }}</button></div>
          <div class="seg"><button v-for="o in [['white','White'],['dark','Dark'],['transparent','Transparent']]" :key="o[0]" type="button"
            :class="{ on: background === o[0] }" @click="background = o[0]">{{ o[1] }}</button></div>
          <label class="check"><input type="checkbox" v-model="headings"> Titles</label>
          <div class="dl-group">
            <select v-model="exportTarget" id="wallTarget" aria-label="What to download">
              <option value="all">Download all</option>
              <option v-for="sec in sections" :key="sec.key" :value="sec.key">{{ sec.kind === 'exclusive' ? sec.title : sec.title.replace('Partners', 'partners') }} only</option>
            </select>
            <button class="btn dl-icon" id="downloadWall" :disabled="!sections.length || exporting" :title="exporting ? 'Drawing…' : 'Download PNG'" :aria-label="exporting ? 'Drawing…' : 'Download PNG'" @click="downloadWall">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg></button>
          </div>
        </div>
      </div>

      <NpsAsk />
      <div class="card" id="pardatCard">
        <h2>Partner Database</h2>
        <div class="grid" style="grid-template-columns: 1fr auto; align-items:start">
          <div class="search"><input v-model="q" type="search" placeholder="Search partners, contacts, emails…" aria-label="Search partners" id="partnerSearch"></div>
          <div class="actions" style="margin:0">
            <button class="btn ghost reraise-btn" id="openReraise" @click="openReraise()"><CatIcon name="reraise" /> Re-raise<span v-if="ended.length" class="count">{{ ended.length }}</span></button>
            <button class="btn" id="newPartner" @click="startNew">+ New partner</button>
            <FilterMenu id="pFilterBtn" panel-id="pFilterPanel" :count="filterCount">
              <b class="fp-lab">Sort by</b>
              <div class="seg" id="pSort"><button v-for="o in SORTS" :key="o.id" type="button" :class="{ on: sortBy === o.id }" :data-sort="o.id" @click="sortBy = o.id">{{ o.label }}</button></div>
        <b class="fp-lab">Category</b>
        <div class="seg cat-filter">
          <button type="button" :class="{ on: cat === 'all' }" @click="cat = 'all'">All {{ partners.length }}</button>
          <button type="button" :class="{ on: cat === 'media' }" @click="cat = 'media'"><CatIcon name="media" />Media partners {{ counts.media }}</button>
          <button type="button" :class="{ on: cat === 'sponsor' }" @click="cat = 'sponsor'"><CatIcon name="sponsor" />Sponsors {{ counts.sponsor }}</button>
          <button type="button" :class="{ on: cat === 'exclusive' }" @click="cat = 'exclusive'"><CatIcon name="exclusive" />Exclusive {{ counts.exclusive }}</button>
          <button type="button" :class="{ on: cat === 'none' }" @click="cat = 'none'">No category</button>
        </div>
        <div class="fp-row">
          <div class="fp-col">
        <b class="fp-lab">Contract</b>
        <div class="seg status-filter" id="statusFilter">
          <button type="button" :class="{ on: status === 'all' }" @click="status = 'all'">All</button>
          <button type="button" :class="{ on: status === 'active' }" @click="status = 'active'"><CatIcon name="active" />Active {{ statusCounts.active }}</button>
          <button type="button" :class="{ on: status === 'inactive' }" @click="status = 'inactive'"><CatIcon name="ended" />Inactive {{ statusCounts.inactive }}</button>
        </div>
          </div>
          <div class="fp-col">
        <b class="fp-lab">Outreach</b>
        <div class="seg reach-filter" id="reachFilter">
          <button type="button" :class="{ on: reach === 'all' }" @click="reach = 'all'">Any outreach</button>
          <button type="button" :class="{ on: reach === 'active' }" @click="reach = 'active'"><CatIcon name="out" />Active</button>
          <button type="button" :class="{ on: reach === 'passive' }" @click="reach = 'passive'"><CatIcon name="in" />Passive</button>
        </div>
          </div>
        </div>
            </FilterMenu>
            <MkRefresh id="refreshPartners" size="medium" title="Load changes made by others and from ESSM" :run="refreshWithEssm" />
          </div>
        </div>
        <label v-if="isDeveloper" class="check" style="margin-top:10px"><input type="checkbox" v-model="showRemoved"> Show removed partners</label>
        <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>

        <div class="pgrid" id="partnerGrid" v-if="shown.length">
          <article v-for="p in shown" :key="p.id || p._tmp" class="pcard" :class="{ ended: isInactive(p), unapplied: isUnapplied(p), removing: willRemove(p) || removedAction(p) }" :data-name="p.name" tabindex="0"
            @click="!showRemoved && startEdit(p)" @keydown.enter="!showRemoved && startEdit(p)">
            <div v-if="p.reraiseCount" class="rr-ribbon" :title="`Re-raised ${p.reraiseCount} time${p.reraiseCount === 1 ? '' : 's'}`"><span>Re-raised {{ p.reraiseCount }}x</span></div>
            <div class="pcard-logo">
              <img v-if="cardLogo(p)" :src="cardLogo(p)" :alt="`${p.name} logo`">
              <span v-else class="pcard-initials">{{ initials(p.name) }}</span>
            </div>
            <div class="pcard-body">
              <strong>{{ p.name }}</strong>
              <span v-if="willRemove(p)" class="pending-tag">Will be removed · <button type="button" class="linkish" @click.stop="unstage(`prm:${p.id}`)">Undo</button></span>
              <span v-else-if="isUnapplied(p)" class="pending-tag">{{ p.id ? 'Edited' : 'New' }}, not applied</span>
              <span v-if="p.stakeholderGroup" class="sg-chip" :class="`sg-${p.stakeholderGroup}`" :title="groupLabel(p.stakeholderGroup)">{{ groupLabel(p.stakeholderGroup) }}</span>
              <div v-if="statusChip(p)" class="pcard-status" :class="`st-${statusChip(p).st}`" :title="`Contract: ${statusChip(p).full}`">
                <CatIcon :name="statusChip(p).st" /><span>{{ statusChip(p).text }}</span></div>
              <div v-if="p.id || p.picAiesec" class="pcard-npsrow">
                <NpsBadge v-if="p.id" :data="post.scores?.partners?.[p.id] || null" class="pcard-nps" @click.stop />
                <span v-if="p.picAiesec" class="pf-pic" :title="`PIC from AIESEC: ${p.picAiesec}`"><svg viewBox="0 0 24 24" width="15" height="15" aria-label="PIC"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /></svg><span>{{ p.picAiesec }}</span></span>
              </div>
              <dl class="pcard-facts">
                <template v-if="p.noLogoObligation"><dt>Logo</dt><dd class="pf-off">No logo placement</dd></template>
              </dl>
              <button v-if="contractStatus(p) === 'ended' && !showRemoved" type="button" class="btn small reraise-inline" @click.stop="openReraise(p)"><CatIcon name="reraise" /> Re-raise</button>
              <div class="pcard-meta">Last edited by <b>{{ p.updatedBy || 'unknown' }}</b> · {{ fmtDay((p.updatedAt || '').slice(0, 10)) }}</div>
              <div v-if="showRemoved && removedAction(p)" class="pending-tag">{{ removedAction(p) === 'partnerRestore' ? 'Will be restored' : 'Will be deleted permanently' }} ·
                <button type="button" class="linkish" @click.stop="unstage(`prm:${p.id}`)">Undo</button></div>
              <div v-else-if="showRemoved" class="actions" style="margin-top:6px">
                <button class="btn ghost small" @click.stop="restore(p)">Restore</button>
                <button class="btn ghost small danger" @click.stop="purge(p)">Delete permanently</button>
              </div>
            </div>
          </article>
          <button v-if="!showRemoved" type="button" class="pcard pcard-new" @click="startNew"><span>+</span>New partner</button>
        </div>
        <div v-else class="hint" style="margin-top:12px">{{ q ? 'No partners match your search.' : showRemoved ? 'No removed partners.' : 'No partners here yet.' }}</div>
      </div>
     <button v-show="mainScrolled" type="button" class="pane-top pd-top" id="pdTop" title="Back to the top" aria-label="Back to the top of the partners" @click="mainEl?.scrollTo({ top: 0, behavior: 'smooth' })">
       <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg></button>
     </div>
     <aside class="pd-side"><SpeakersCard :active="active" /></aside>
    </div>
  </div>
</template>

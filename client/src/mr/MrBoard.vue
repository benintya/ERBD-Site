<script setup>
import MkRefresh from '../components/MkRefresh.vue';
// One partner's Market Research page: a floating card over the (blurred) site.
// Left: status, PIC, contacts, the Partner Database link, timeline, previous partnerships, versions.
// Right: the board. One person edits at a time; everyone else sees the changes within a few seconds.
import { nextTick, computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, partners, loadPartners, navTo, pardatPrefill, isDeveloper, loaderYear } from '../store.js';
import { MR_STATUSES, REJECT_REASONS, statusOf, reasonLabel, isStale, cleanContact, LOCK_IDLE_MS } from '@shared/mr.js';
import { bestMatch } from '@shared/match.js';
import { DEPT_COLORS } from '@shared/support.js';
import MrCanvas from './MrCanvas.vue';
import { productById, linkLabel, projectById, loadProjects } from './products.js';
loadProjects();

const props = defineProps({ id: String });
const emit = defineEmits(['close', 'changed']);
const data = ref(null); const err = ref(''); const note = ref('');
const board = reactive({ elements: [] });
// v1.40.0 had tabs; they're gone (v1.40.1): anything on another tab is laid out to the right of the board, under the tab's name
function setBoard(b) {
  const main = [...(b.elements || [])];
  const boxes0 = main.filter((e) => e.type !== 'arrow');
  let right = boxes0.length ? Math.max(...boxes0.map((e) => e.x + e.w)) : 0;
  for (const pg of b.pages || []) {
    const els = pg.elements || []; if (!els.length) continue;
    const boxes = els.filter((e) => e.type !== 'arrow'); const x0 = boxes.length ? Math.min(...boxes.map((e) => e.x)) : 0, y0 = boxes.length ? Math.min(...boxes.map((e) => e.y)) : 0;
    const dx = right + 400 - x0;
    main.push({ id: `pg${pg.id}`.slice(0, 20), type: 'text', x: right + 400, y: y0 - 80, w: 600, h: 50, z: 1, color: '#ffffff', text: pg.name || 'Tab',
      style: { font: 'site', size: 28, bold: true, italic: false, underline: false, align: 'left', line: 1.4, letter: 0, list: 'none', color: '#1d1f24' } });
    for (const e of els) { const c = { ...e, x: e.x + dx }; if (c.type === 'arrow') { c.x1 += dx; c.x2 += dx; } main.push(c); }
    right = Math.max(right, ...boxes.map((e) => e.x + e.w + dx));
  }
  board.elements.splice(0, board.elements.length, ...main); setAddAt(b.addAt);
}
const boardJson = () => JSON.stringify({ elements: board.elements, addAt: board.addAt });
// the status card's journey: the usual path, with the current step lit
const JOURNEY = ['researching', 'approached', 'securing', 'partnered'];
const journeyAt = (st) => ({ researching: 0, approached: 1, noresponse: 1, intro: 1, securing: 2, partnered: 3, ended: 3, rejected: -1, dna: -1 }[st] ?? 0);
const canvas = ref(null);
const panelOpen = ref(true);
const me = () => ({ name: user.value.name, dept: user.value.dept });
const setAddAt = (at) => { if (at) board.addAt = at; else delete board.addAt; };

async function load(fit = true) {
  try {
    const d = await api(`/mr/${props.id}`);
    data.value = d; setBoard(d.board);
    canvas.value?.reset(fit); err.value = '';
  } catch (e) { err.value = e.message; }
}

/* ---------- editing: lock, heartbeat, autosave ---------- */
const token = ref(''); const editing = computed(() => !!token.value);
const saving = ref(false); const savedAt = ref(''); const dirty = ref(false);
let saveTimer = null, beat = null, poll = null;
async function startEdit() {
  note.value = '';
  const tk = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try {
    const out = await api(`/mr/${props.id}/lock`, { body: { token: tk, user: me() } });
    if (out.rev !== data.value.rev) await load(false);
    token.value = tk; data.value.lock = out.lock;
    beat = setInterval(heartbeat, 30000);
  } catch (e) { note.value = e.message; if (e.info?.lock) data.value.lock = e.info.lock; }
}
async function heartbeat() {
  if (!token.value) return;
  try { data.value.lock = (await api(`/mr/${props.id}/lock`, { body: { token: token.value, user: me() } })).lock; }
  catch (e) { lost(e.message); }
}
function lost(m) { token.value = ''; clearInterval(beat); note.value = m; load(false); }
function onChange() { if (!editing.value) return; dirty.value = true; clearTimeout(saveTimer); saveTimer = setTimeout(save, 1200); }
async function save() {
  clearTimeout(saveTimer); if (!dirty.value || !token.value) return;
  saving.value = true; dirty.value = false;
  try { const out = await api(`/mr/${props.id}/board`, { method: 'PUT', body: { token: token.value, board, user: me() } }); data.value.rev = out.rev; savedAt.value = out.savedAt; emit('changed'); }
  catch (e) { if (e.status === 423) lost(e.message); else { dirty.value = true; note.value = `Not saved: ${e.message}`; } }
  finally { saving.value = false; }
}
async function stopEdit() {
  await save();
  const tk = token.value; token.value = ''; clearInterval(beat);
  if (tk) await api(`/mr/${props.id}/lock?token=${encodeURIComponent(tk)}`, { method: 'DELETE' }).catch(() => {});
  await load(false); loadVersions();
}
// everyone else: check for changes every 5 seconds
async function refresh() {
  if (editing.value || previewing.value) return;
  try {
    const d = await api(`/mr/${props.id}?rev=${data.value?.rev || 0}`);
    if (!d.same) { data.value = d; setBoard(d.board); canvas.value?.reset(false); }
    else { data.value.lock = d.lock; data.value.item = d.item; }
  } catch { /* try again */ }
}
const ago = (iso) => { const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
const tick = ref(0); let ticker = null;
const statusLine = computed(() => {
  tick.value; // eslint-disable-line no-unused-expressions
  const l = data.value?.lock;
  if (editing.value) return saving.value ? 'Saving…' : dirty.value ? 'Unsaved changes…' : savedAt.value ? `Saved · ${ago(savedAt.value)}` : 'You’re editing';
  if (l) return `${l.by}${l.dept ? ` (${l.dept})` : ''} is editing…`;
  return data.value ? `Last change by ${data.value.item.updatedBy || '—'} · ${ago(data.value.item.updatedAt)}` : '';
});
onMounted(async () => {
  await load(true); loadVersions();
  poll = setInterval(refresh, 5000); ticker = setInterval(() => { tick.value++; }, 20000);
  document.addEventListener('keydown', onEsc);
  if (!partners.value?.length) loadPartners().catch(() => {});
});
onBeforeUnmount(() => { clearInterval(poll); clearInterval(beat); clearInterval(ticker); document.removeEventListener('keydown', onEsc); if (token.value) stopEdit(); });
function onEsc(e) { if (e.key === 'Escape' && !editing.value && !document.activeElement?.closest?.('.mrc-vp, input, textarea, select')) close(); }
async function close() { if (editing.value) await stopEdit(); emit('close'); }

/* ---------- details on the left ---------- */
const item = computed(() => data.value?.item);
// also known as: Enter adds a name; only developers can take one off
const akaDraft = ref('');
async function addAlias() {
  const alias = akaDraft.value.trim(); if (alias.length < 2) return;
  try { const out = await api(`/mr/${props.id}/alias`, { body: { alias, user: me() } }); data.value.item = out.item; akaDraft.value = ''; emit('changed'); } catch (e) { note.value = e.message; }
}
async function dropAlias(alias) {
  if (!confirm(`Remove “${alias}” from the other names?`)) return;
  try { const out = await api(`/mr/${props.id}/alias`, { method: 'DELETE', body: { alias } }); data.value.item = out.item; emit('changed'); } catch (e) { note.value = e.message; }
}
async function meta(body) {
  try { const out = await api(`/mr/${props.id}/meta`, { method: 'PUT', body: { ...body, user: me() } }); data.value.item = out.item; data.value.statusLog = out.statusLog; emit('changed'); }
  catch (e) { note.value = e.message; }
}
const nameDraft = ref(''); const picDraft = ref('');
watch(item, (i) => { if (i) { nameDraft.value = i.name; picDraft.value = i.pic; } }, { immediate: true });
// status: picking one saves it straight away; Rejected and Do not approach wait for a note saying why
const st = reactive({ status: '', note: '' });
const shownStatus = computed(() => st.status || item.value?.status || 'researching');
function pickStatus(v) {
  if (MR_STATUSES.find((x) => x.id === v)?.note) { Object.assign(st, { status: v, note: '' }); nextTick(() => document.getElementById('mrReasonNote')?.focus()); return; }
  st.status = ''; postStatus(v, '');
}
async function postStatus(status, noteText) {
  try { const out = await api(`/mr/${props.id}/status`, { body: { status, note: noteText, user: me() } }); data.value.item = out.item; data.value.statusLog = out.statusLog; st.status = ''; st.note = ''; emit('changed'); }
  catch (e) { note.value = e.message; }
}
function saveStatus() { if (!st.status) return; if (st.note.trim().length < 3) { note.value = st.status === 'dna' ? 'Write why we shouldn’t approach them.' : 'Write why they rejected.'; return; } postStatus(st.status, st.note); }
const expDraft = ref('');
watch(() => item.value?.expNote, (v) => { if (document.activeElement?.id !== 'mrExpNote') expDraft.value = v || ''; }, { immediate: true });
// heads-up note: problems we had with this partner before
const warnOpen = ref(false); const warnDraft = ref('');
function openWarn() { warnDraft.value = item.value.warning || ''; warnOpen.value = true; nextTick(() => document.getElementById('mrWarnInput')?.focus()); }
async function saveWarn() { if (!warnOpen.value) return; warnOpen.value = false; if (warnDraft.value.trim() !== (item.value.warning || '')) await meta({ warning: warnDraft.value }); }
const akaOpen = ref(false);
async function archive(on) {
  if (on && !confirm(`Archive ${item.value.name}? It's hidden from the list and can be brought back.`)) return;
  try { await api(`/mr/${props.id}/archive`, { body: { archived: on, user: me() } }); emit('changed'); if (on) emit('close'); else load(false); } catch (e) { note.value = e.message; }
}
async function destroy() {
  if (!confirm(`Delete ${item.value.name} from Market Research for good? The board, contacts and history are gone and can't be brought back.`)) return;
  try { await api(`/mr/${props.id}`, { method: 'DELETE' }); emit('changed'); emit('close'); } catch (e) { note.value = e.message; }
}

/* ---------- Partner Database ---------- */
const pdSearch = ref(''); const pdOpen = ref(false);
const pdMatch = computed(() => { if (!item.value || item.value.pardatId) return null; const m = bestMatch(item.value.name, partners.value || []); return m.verdict === 'new' ? null : m.item; });
const pdOptions = computed(() => { const q = pdSearch.value.trim().toLowerCase(); return [...(partners.value || [])].filter((p) => !p.deletedAt && (!q || p.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200); });
const link = (id) => { pdSearch.value = ''; pdOpen.value = false; meta({ pardatId: id }); };
const copying = ref(null); // ids of contacts to copy
async function copyToPardat() {
  const ids = copying.value || [];
  let contacts = [];
  try { if (ids.length) contacts = (await api(`/mr/${props.id}/contacts/reveal`, { body: { ids, why: 'copy to Pardat', user: me() } })).contacts; }
  catch (e) { note.value = e.message; return; }
  copying.value = null;
  pardatPrefill.value = { name: item.value.name, contacts };
  await close(); navTo.value = 'partners';
}

/* ---------- contacts ---------- */
const shown = reactive({}); // id → full contact, after Show
const cForm = ref(null);
async function reveal(c) {
  try { const out = await api(`/mr/${props.id}/contacts/reveal`, { body: { ids: [c.id], user: me() } }); shown[c.id] = out.contacts[0]; data.value.revealLog = out.revealLog; }
  catch (e) { note.value = e.message; }
}
async function editContact(c) { if (c && !shown[c.id]) await reveal(c); cForm.value = c ? { ...shown[c.id] } : cleanContact({}); cForm.value.isNew = !c; }
// hierarchy: heads with their staff indented under them; one click adds staff under a head, or a head above someone
function addStaff(head) { cForm.value = { ...cleanContact({ head: head.id }), isNew: true, under: head.name }; }
function addHead(staff) { cForm.value = { ...cleanContact({ head: staff.head || '' }), isNew: true, headOf: staff.id, above: staff.name }; }
const contactTree = computed(() => {
  const all = data.value?.contacts || []; const ids = new Set(all.map((c) => c.id)); const out = []; const seen = new Set();
  const walk = (c, depth) => { if (seen.has(c.id)) return; seen.add(c.id); out.push({ c, depth }); for (const k of all.filter((x) => x.head === c.id)) walk(k, Math.min(depth + 1, 4)); };
  for (const c of all.filter((x) => !x.head || !ids.has(x.head))) walk(c, 0);
  for (const c of all) walk(c, 0);
  return out;
});
async function saveContact() {
  const c = cForm.value;
  try {
    const out = c.isNew ? await api(`/mr/${props.id}/contacts`, { body: { contact: c, headOf: c.headOf || '', user: me() } }) : await api(`/mr/${props.id}/contacts/${c.id}`, { method: 'PUT', body: { contact: c, user: me() } });
    data.value.contacts = out.contacts; if (!c.isNew) shown[c.id] = { ...c }; cForm.value = null;
  } catch (e) { note.value = e.message; }
}
async function delContact(c) {
  if (!confirm(`Remove ${c.name}?`)) return;
  try { data.value.contacts = (await api(`/mr/${props.id}/contacts/${c.id}?user=${encodeURIComponent(user.value.name)}`, { method: 'DELETE' })).contacts; } catch (e) { note.value = e.message; }
}
const view = (c) => shown[c.id] || c;
const waLink = (p) => `https://wa.me/${String(p).replace(/\D/g, '').replace(/^0/, '62')}`;

/* ---------- versions ---------- */
const versions = ref([]); const previewing = ref(null);
async function loadVersions() { try { versions.value = (await api(`/mr/${props.id}/versions`)).versions; } catch { /* later */ } }
async function preview(v) {
  try {
    const full = await api(`/mr/${props.id}/versions/${v.id}`);
    previewing.value = { ...v, current: boardJson() };
    setBoard(full.board); canvas.value?.reset(true);
  } catch (e) { note.value = e.message; }
}
function endPreview() { const cur = JSON.parse(previewing.value.current); previewing.value = null; setBoard(cur); canvas.value?.reset(true); }
async function restore() {
  const restored = boardJson();
  endPreview();
  if (!editing.value) await startEdit();
  if (!editing.value) return;
  setBoard(JSON.parse(restored)); canvas.value?.reset(true);
  dirty.value = true; await save(); note.value = 'Version restored.';
}
const fmt = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const sOf = statusOf;
const deptColor = (d) => DEPT_COLORS[d] || '#78909c';
// every connection to an AIESEC product / initiative on this board's program cards
const linksOpen = ref(false);
const connections = computed(() => {
  const els = board.elements; const byId = new Map(els.map((e) => [e.id, e]));
  // project cards joined to a program by an arrow (v1.38), and older connections written on the card
  // the nearest program card, following lines back through ideas, notes and shapes (not through other AIESEC cards);
  // none found: the card is listed on its own, without a program
  const near = (c) => {
    const seen = new Set([c.id]); let front = [{ id: c.id, via: [] }];
    for (let depth = 0; depth < 8 && front.length; depth++) {
      const next = [];
      for (const { id, via } of front) {
        for (const x of els) {
          if (x.type !== 'arrow' || (x.from !== id && x.to !== id)) continue;
          const o = byId.get(x.from === id ? x.to : x.from); if (!o || seen.has(o.id)) continue; seen.add(o.id);
          if (o.type === 'program') return { program: o, via };
          if (o.type !== 'project' && o.type !== 'frame') next.push({ id: o.id, via: [...via, o] });
        }
      }
      front = next;
    }
    return null;
  };
  const short = (t) => { const s1 = String(t || '').replace(/\s+/g, ' ').trim(); return s1.length > 48 ? `${s1.slice(0, 46)}…` : s1; };
  const cards = els.filter((e) => e.type === 'project').map((c) => {
    const pj = projectById.value.get(c.projectId); const live = pj?.plans.find((x) => x.weeks === c.weeks)?.plan[c.week];
    const act = live?.activities[c.act]; const same = act && (!c.actText || act.text === c.actText);
    const hit = near(c); const idea = hit?.via.find((v) => String(v.text || '').trim());
    return { id: c.id, product: c.product, program: hit ? hit.program.name || 'Untitled program' : '', via: idea ? short(idea.text) : '',
      label: `${productById.value.get(c.product)?.short || c.prodShort || '?'}: ${pj?.name || c.name} · ${Number.isInteger(c.act) ? `${(same && live?.title) || c.weekTitle}: ${(same && act.text) || c.actText}` : `${c.weeks} weeks`}`, note: c.note };
  });
  const old = els.filter((e) => e.type === 'program').flatMap((e) => (e.links || []).map((l) => ({ ...l, program: e.name || 'Untitled program', label: linkLabel(l, productById.value.get(l.product)) })));
  return [...cards, ...old];
});
const byYear = computed(() => {
  const g = {};
  for (const c of item.value?.contributors || []) { const y = c.year || Number(String(c.at || '').slice(0, 4)) || ''; (g[y] ||= []).push(c); }
  return Object.entries(g).sort((a, b) => Number(b[0]) - Number(a[0])).map(([year, people]) => ({ year, people }));
});
// the timeline as a flow: one line per approach; it ends after Partnered / Contract ended / Rejected,
// and a new line starts when the partner is researched or approached again
const isStatusEntry = (l) => l.kind === 'status' || (l.kind !== 'meta' && ('reason' in l || l.note === 'Added to Market Research'));
const flows = computed(() => {
  const chron = [...(data.value?.statusLog || [])].reverse();
  const out = []; let cur = null;
  for (const l of chron) {
    const st = isStatusEntry(l);
    if (!cur || (cur.closed && st && ['researching', 'approached'].includes(l.status))) { cur = { items: [], closed: false }; out.push(cur); }
    cur.items.push({ ...l, st });
    if (st) cur.closed = ['partnered', 'ended', 'rejected'].includes(l.status);
  }
  return out.reverse().map((f) => ({ ...f, items: f.items.reverse() }));
});
</script>

<template>
  <div class="mr-overlay" id="mrOverlay" @pointerdown.self="close">
    <div class="mr-card" :class="{ 'panel-closed': !panelOpen }" id="mrCard" role="dialog" aria-modal="true" :aria-label="item?.name || 'Market Research'">
      <header class="mr-headbar" id="mrHead">
        <div class="mr-titlewrap">
          <input v-if="item" v-model="nameDraft" class="mr-name" id="mrName" maxlength="120" aria-label="Partner name" :size="Math.max(6, Math.min(70, nameDraft.length + 1))" @change="nameDraft.trim() !== item.name && meta({ name: nameDraft })">
        </div>
        <span class="spacer" />
        <div class="mr-topright">
          <button v-if="!editing && !previewing" type="button" class="btn small" id="mrEdit" :disabled="!data || !!data.lock" :title="data?.lock ? `${data.lock.by} is editing. It frees up 2 minutes after their last change.` : 'Edit this board'" @click="startEdit">Edit</button>
          <button v-else-if="editing" type="button" class="btn small" id="mrDone" @click="stopEdit">Done</button>
          <MkRefresh id="mrRefresh" title="Refresh" :run="() => load(false)" />
          <button type="button" class="icon-btn" title="Close" aria-label="Close" id="mrClose" @click="close">×</button>
        </div>
      </header>
      <div class="mr-body">
      <!-- opening: the Makara loader over the whole card until the board arrives -->
      <div v-if="!data && !err" class="mr-loading" id="mrLoading" role="status" aria-live="polite">
        <div class="mr-loading-mk" aria-hidden="true"><makara-page contained clear instant :loading="true" :year="loaderYear" /></div>
        <b>Opening the market research canvas…</b><small class="hint">The board, its status and timeline</small>
      </div>
      <!-- open: at the panel's top-right corner; folded: at the board's top-left -->
      <button type="button" class="mr-sidebtn" :class="{ on: panelOpen }" id="mrPanelToggle" :title="panelOpen ? 'Hide the side panel' : 'Show the side panel'" :aria-label="panelOpen ? 'Hide the side panel' : 'Show the side panel'" :aria-pressed="panelOpen" @click="panelOpen = !panelOpen">
          <svg viewBox="0 0 24 24" width="20" height="20"><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M9.5 4.5v15" /></svg></button>
      <aside v-if="panelOpen" class="mr-panel" id="mrPanel">
        <template v-if="item">
          <div v-if="item" class="mr-aka" id="mrAka">
            <label for="mrAkaInput">also known as:</label>
            <input v-model="akaDraft" id="mrAkaInput" class="mr-akain" maxlength="120" :placeholder="item.aliases?.length ? 'another…' : 'type and press Enter'" :size="Math.max(10, akaDraft.length + 1)" @keydown.enter.prevent="addAlias">
            <span v-if="item.aliases?.length" class="mr-akalist" :class="{ open: akaOpen }" :title="akaOpen ? '' : item.aliases.join(', ')" @click="akaOpen = !akaOpen"><span v-for="(n, i) in item.aliases" :key="n" class="mr-akan">{{ n }}<button v-if="isDeveloper" type="button" class="mr-akax" :title="`Remove “${n}” (developers only)`" :aria-label="`Remove ${n}`" @click="dropAlias(n)">×</button>{{ i < item.aliases.length - 1 ? ',' : '' }}</span></span>
          </div>
          <section v-if="item.warning || warnOpen" class="mr-warn" id="mrWarn">
            <b>⚠ Heads-up</b>
            <textarea v-if="warnOpen" v-model="warnDraft" id="mrWarnInput" rows="3" maxlength="1000" placeholder="Problems we had with them before: late payment, cancelled at the last minute, asked for things we couldn’t give…" @blur="saveWarn" @keydown.enter.exact.prevent="saveWarn"></textarea>
            <p v-else @click="openWarn">{{ item.warning }}</p>
          </section>
          <button v-else type="button" class="mr-warnadd" id="mrWarnAdd" title="Add a heads-up (problems we had with them)" aria-label="Add a heads-up (problems we had with them)" @click="openWarn"><span aria-hidden="true">⚠</span><b aria-hidden="true">+</b></button>

          <section class="mr-statuscard" id="mrStatusCard" :class="{ dna: shownStatus === 'dna' }" :style="{ '--c': sOf(shownStatus).color }">
            <div class="mr-status-pick">
              <div class="mr-status-big" id="mrStatusPill"><i v-if="shownStatus === 'dna'" class="mr-status-warn" aria-hidden="true">⚠</i><i v-else class="mr-status-dot" />{{ sOf(shownStatus).label }}<svg class="mr-status-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></div>
              <select id="mrStatusSel" class="mr-status-native" :value="shownStatus" aria-label="Status" @change="pickStatus($event.target.value)">
                <option v-for="x in MR_STATUSES.filter((y) => !y.hidden || y.id === item.status)" :key="x.id" :value="x.id">{{ x.label }}</option>
              </select>
              <span v-if="isStale(item)" class="mr-pill stale" title="No update in 60 days">Stale</span>
            </div>
            <ol class="mr-journey" :class="{ off: journeyAt(shownStatus) < 0 }" aria-label="Where this partner is">
              <li v-for="(k, n) in JOURNEY" :key="k" :class="{ done: n < journeyAt(shownStatus) || shownStatus === 'ended', now: n === journeyAt(shownStatus) && shownStatus !== 'ended' }" :title="sOf(k).label" />
            </ol>
            <div v-if="st.status" class="mr-statusnote">
              <input v-model="st.note" id="mrReasonNote" maxlength="500" :placeholder="st.status === 'dna' ? 'Why shouldn’t we approach them?' : 'Why? e.g. timeline clash, didn’t match supply & demand, no budget, AIESEC can’t support what they asked (what?)'"
                @keydown.enter.prevent="saveStatus" @blur="st.note.trim().length >= 3 && saveStatus()">
              <span class="hint">Write why and press Enter to save. <button type="button" class="linkish" @click="st.status = ''; st.note = ''">Cancel</button></span>
            </div>
            <p v-else-if="item.reasonNote || item.reason" class="mr-reason" id="mrReason"><b v-if="reasonLabel(item.reason)">{{ reasonLabel(item.reason) }}<template v-if="item.reasonNote">: </template></b>{{ item.reasonNote }}</p>
            <div v-if="!st.status && item.status === 'partnered'" class="mr-exp" id="mrExp">
              <span class="hint">How was the experience?</span>
              <input v-model="expDraft" id="mrExpNote" maxlength="500" placeholder="A note on how it went" @change="meta({ expNote: expDraft })">
            </div>
            <p class="hint">by {{ item.statusBy }} · {{ fmt(item.statusAt) }}</p>
          </section>

          <section class="mr-sec">
            <label class="mr-lab">PIC <span class="hint">(handling it now)</span></label>
            <input v-model="picDraft" id="mrPic" maxlength="40" placeholder="Who’s handling it?" @change="picDraft.trim() !== item.pic && meta({ pic: picDraft })">
          </section>

          <section class="mr-sec" id="mrPardat">
            <h4>Partner Database</h4>
            <template v-if="item.pardat">
              <div class="mr-linked"><b>{{ item.pardat.name }}</b><span class="hint">Contract {{ item.pardat.contractStart || '?' }} – {{ item.pardat.contractEnd || '?' }}</span></div>
              <button type="button" class="btn ghost small" @click="meta({ pardatId: '' })">Unlink</button>
            </template>
            <template v-else>
              <p v-if="pdMatch" class="mr-suggest">Looks like <b>{{ pdMatch.name }}</b> in the Partner Database. <button type="button" class="btn small" id="mrLinkMatch" @click="link(pdMatch.id)">Link</button></p>
              <div class="mr-picker">
                <button type="button" class="mr-pick-btn" id="mrPardatPick" @click="pdOpen = !pdOpen">Choose <span>▾</span></button>
                <div v-if="pdOpen" class="mr-pick-list" id="mrPardatList">
                  <input v-model="pdSearch" id="mrPardatSearch" placeholder="Search…" autofocus>
                  <button v-for="p in pdOptions" :key="p.id" type="button" class="mr-opt" :data-id="p.id" @click="link(p.id)">{{ p.name }}<span v-if="p.contractEnd" class="hint"> · until {{ p.contractEnd }}</span></button>
                  <p v-if="!pdOptions.length" class="hint">No partner matches.</p>
                </div>
              </div>
              <div v-if="!pdMatch" class="mr-copywrap">
                <p class="hint">Not in the Partner Database yet?</p>
                <button v-if="!copying" type="button" class="btn ghost small" id="mrCopyPardat" @click="copying = []">Copy to Partner Database</button>
                <div v-else class="mr-copy" id="mrCopyBox">
                  <p class="hint">Starts a new partner there with this name. Tick the contacts to bring (opening them is logged).</p>
                  <label v-for="c in data.contacts" :key="c.id" class="check"><input v-model="copying" type="checkbox" :value="c.id"> {{ c.name }}<span v-if="c.role" class="hint"> · {{ c.role }}</span></label>
                  <div class="actions"><button type="button" class="btn small" id="mrCopyGo" @click="copyToPardat">Open in Partner Database</button><button type="button" class="btn ghost small" @click="copying = null">Cancel</button></div>
                </div>
              </div>
            </template>
          </section>

          <section class="mr-sec" id="mrContacts">
            <div class="mr-sec-head"><h4>Contacts</h4><button type="button" class="btn ghost small" id="mrAddContact" @click="editContact(null)">+ Add</button></div>
            <form v-if="cForm" class="mr-cform" id="mrContactForm" @submit.prevent="saveContact">
              <p v-if="cForm.under" class="hint mr-under">Staff under <b>{{ cForm.under }}</b></p>
              <p v-if="cForm.above" class="hint mr-under">Head of <b>{{ cForm.above }}</b></p>
              <input v-model="cForm.name" placeholder="Name" maxlength="80" id="mrcName">
              <input v-model="cForm.role" placeholder="Role / division" maxlength="80" id="mrcRole">
              <input v-model="cForm.phone" placeholder="Phone / WhatsApp" maxlength="40" id="mrcPhone">
              <input v-model="cForm.email" placeholder="E-mail" maxlength="120" id="mrcEmail">
              <input v-model="cForm.line" placeholder="LINE" maxlength="60">
              <input v-model="cForm.instagram" placeholder="Instagram" maxlength="60">
              <textarea v-model="cForm.note" rows="2" maxlength="300" placeholder="Note, e.g. met at career fair 2026"></textarea>
              <div class="actions"><button class="btn small" type="submit" id="mrcSave">Save</button><button type="button" class="btn ghost small" @click="cForm = null">Cancel</button></div>
            </form>
            <p v-if="!data.contacts.length && !cForm" class="hint">No contacts yet.</p>
            <div v-for="{ c, depth } in contactTree" :key="c.id" class="mr-contact" :class="{ staff: depth > 0 }" :style="{ marginLeft: `${depth * 20}px` }" :data-id="c.id" :data-depth="depth">
              <b class="mr-cname">{{ c.name }}</b>
              <div v-if="c.role" class="mr-crole">{{ c.role }}</div>
              <div class="mr-cline">
                <template v-if="shown[c.id]">
                  <a v-if="view(c).phone" :href="waLink(view(c).phone)" target="_blank" rel="noopener" class="mrc-phone">{{ view(c).phone }}</a>
                  <a v-if="view(c).email" :href="`mailto:${view(c).email}`" class="mr-cmail">{{ view(c).email }}</a>
                  <span v-if="view(c).line">LINE {{ view(c).line }}</span>
                  <a v-if="view(c).instagram" :href="`https://instagram.com/${view(c).instagram}`" target="_blank" rel="noopener">@{{ view(c).instagram }}</a>
                </template>
                <template v-else><span class="masked">{{ [c.phone, c.email, c.line && `LINE ${c.line}`, c.instagram && `IG ${c.instagram}`].filter(Boolean).join(' · ') || 'No contact details' }}</span>
                  <button v-if="c.phone || c.email || c.line || c.instagram" type="button" class="btn ghost small mr-show" @click="reveal(c)">Show</button></template>
              </div>
              <p v-if="c.note" class="hint">{{ c.note }}</p>
              <div class="mr-cacts"><button type="button" class="link-btn" @click="editContact(c)">Edit</button>
                <button type="button" class="link-btn mr-addstaff" @click="addStaff(c)">+ Add staff</button>
                <button v-if="!c.head" type="button" class="link-btn mr-addhead" @click="addHead(c)">+ Add their head</button>
                <button type="button" class="link-btn danger" @click="delContact(c)">Remove</button></div>
            </div>
            <details v-if="data.revealLog.length" class="mr-log"><summary>Who opened contacts ({{ data.revealLog.length }})</summary>
              <div v-for="(r, i) in data.revealLog" :key="i" class="hint">{{ r.by }}{{ r.dept ? ` (${r.dept})` : '' }} · {{ r.contact }}{{ r.why ? ` · ${r.why}` : '' }} · {{ fmt(r.at) }}</div></details>
          </section>

          <section v-if="connections.length" class="mr-sec" id="mrConnections">
            <h4>Connected to AIESEC</h4>
            <div class="mr-links" :class="{ folded: connections.length > 2 && !linksOpen }">
              <div v-for="l in connections" :key="l.id" class="mr-linkrow" :style="{ '--c': productById.get(l.product)?.color || '#607d8b' }">
                <template v-if="l.program"><b>{{ l.program }}</b> → </template>{{ l.label }}<div v-if="l.via" class="hint">via “{{ l.via }}”</div><div v-if="l.activity" class="hint">{{ l.activity }}</div><div v-if="l.note" class="mr-linknote"><b>how we’d work together</b>{{ l.note }}</div></div>
            </div>
            <button v-if="connections.length > 2" type="button" class="link-btn mr-more" id="mrLinksMore" @click="linksOpen = !linksOpen">{{ linksOpen ? 'Show less' : `Show all ${connections.length}` }}</button>
          </section>

          <section class="mr-sec">
            <h4>Contributors</h4>
            <div v-for="g in byYear" :key="g.year" class="mr-year" :data-year="g.year"><span class="mr-year-label">{{ g.year }}</span>
              <div class="mr-people"><span v-for="c in g.people" :key="c.name" class="mr-person" :style="{ '--c': deptColor(c.dept) }" :title="c.dept || 'Department unknown'">{{ c.name }}</span></div></div>
            <div class="mr-legend"><span v-for="d in [...new Set(item.contributors.map((c) => c.dept).filter(Boolean))]" :key="d"><i :style="{ background: deptColor(d) }" />{{ d }}</span></div>
          </section>

          <section v-if="data.documents.length || item.pardat" class="mr-sec" id="mrPrevious">
            <h4>Previous partnerships</h4>
            <p v-if="item.pardat" class="hint">Partner Database: {{ item.pardat.contractStart || '?' }} – {{ item.pardat.contractEnd || '?' }}</p>
            <div v-for="d in data.documents" :key="d.id" class="mr-doc"><b>{{ d.title }}</b><span class="hint"> · {{ d.number || d.kind }} · {{ fmt(d.at) }}{{ d.by ? ` · ${d.by}` : '' }}</span></div>
          </section>

          <section class="mr-sec">
            <h4>Timeline</h4>
            <div id="mrTimeline">
              <div v-for="(f, fi) in flows" :key="fi" class="mr-flow">
                <div v-for="(l, i) in f.items" :key="i" class="mr-step" :class="{ meta: !l.st, last: i === f.items.length - 1 }" :style="{ '--c': sOf(l.status).color }">
                  <span class="mr-knob" />
                  <div class="mr-step-body"><b>{{ l.st ? sOf(l.status).label : l.note }}</b><template v-if="l.st && l.reason"> · {{ reasonLabel(l.reason) }}{{ l.note ? `: ${l.note}` : '' }}</template>
                    <template v-else-if="l.st && l.note && !l.reason && l.note !== 'Added to Market Research'"> · {{ l.note }}</template>
                    <div class="hint">{{ l.by }}{{ l.dept ? ` (${l.dept})` : '' }} · {{ fmt(l.at) }}</div></div>
                </div>
                <p v-if="fi < flows.length - 1" class="mr-flow-gap">Earlier approach</p>
              </div>
            </div>
          </section>

          <section class="mr-sec" id="mrVersions">
            <h4>Version history</h4>
            <p v-if="!versions.length" class="hint">Saved every 10 minutes while someone edits, and when they finish.</p>
            <div v-for="v in versions" :key="v.id" class="mr-ver" :class="{ on: previewing?.id === v.id }">
              <span>{{ fmt(v.at) }} <span class="hint">· {{ v.by }} · {{ v.count }} items</span></span>
              <button type="button" class="link-btn" @click="preview(v)">View</button></div>
          </section>

          <section class="mr-sec mr-danger">
            <button v-if="!item.archived" type="button" class="btn ghost small" id="mrArchive" @click="archive(true)">Archive</button>
            <button v-else type="button" class="btn small" id="mrUnarchive" @click="archive(false)">Bring back from the archive</button>
            <button v-if="isDeveloper" type="button" class="btn ghost small danger" id="mrDelete" @click="destroy">Delete for good</button>
          </section>
        </template>
        <p v-else-if="err" class="msg err">{{ err }}</p>
      </aside>

      <div class="mr-main">
        <div v-if="previewing" class="mr-preview-bar" id="mrPreviewBar">Viewing the version from {{ fmt(previewing.at) }} ({{ previewing.by }})
          <button type="button" class="btn small" id="mrRestore" @click="restore">Restore this version</button><button type="button" class="btn ghost small" @click="endPreview">Back to now</button></div>
        <p v-if="note" class="mr-note" id="mrNote" @click="note = ''">{{ note }}</p>
        <MrCanvas v-if="data" ref="canvas" :board="board" :user="me()" :editable="editing && !previewing" :partner-id="id" :name="item?.name" :status="statusLine" @change="onChange" />
      </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Partner Database: the logo wall for marketing ("Our 2027 Partners", downloadable as PNG),
// then every partner as a card. Anyone signed in can add partners and add or replace logos;
// only developers remove logos or partners and set the partnership year.
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { api } from '../api.js';
import { partners, loadPartners, isDeveloper, sessionTick, config } from '../store.js';
import { CONTACT_ROLES, CATEGORIES, EXCLUSIVE_SUGGESTIONS, LOGO_VARIANTS, STAKEHOLDER_GROUPS, OUTREACH, emptyContact, emptyPartner, contractStatus, todayJakarta, checkPeriod, cleanPartner } from '@shared/partners.js';
import { stage as queue, unstage, isPending, pendingOf, pending, diffCount, appliedTick } from '../devChanges.js';
import LogoSlot from '../partners/LogoSlot.vue';
import CatIcon from '../partners/CatIcon.vue';
import { logoUrl, uploadLogo } from '../partners/logo.js';
import { wallSections, wallTitle, wallLogo, renderWall, titleScale } from '../partners/wall.js';

const props = defineProps({ active: Boolean });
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
const shown = computed(() => {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = showRemoved.value ? removed.value : withPending.value;
  const out = list.filter((p) => {
    if (cat.value !== 'all' && (cat.value === 'none' ? p.category : p.category !== cat.value)) return false;
    if (!showRemoved.value && status.value !== 'all' && (contractStatus(p) === 'ended') !== (status.value === 'inactive')) return false;
    if (reach.value !== 'all' && p.outreach !== reach.value) return false;
    const hay = [p.name, p.address, p.sectorEn, p.sectorId, p.exclusiveType, ...p.contacts.flatMap((c) => [c.name, c.email])].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  // Ended partners go to the end of the list.
  return out.sort((a, b) => (contractStatus(a) === 'ended') - (contractStatus(b) === 'ended'));
});
const statusCounts = computed(() => {
  const ended = partners.value.filter((p) => contractStatus(p) === 'ended').length;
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
  if (st === 'ended') return { st, full, text: `Ended ${fmtDay(p.contractEnd)}` };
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
const current = computed(() => partners.value.filter((p) => contractStatus(p) !== 'ended'));
const sections = computed(() => wallSections(current.value, wallShown.value.year));
const missing = computed(() => current.value.filter((p) => p.category && !p.noLogoObligation && Number(p.year) === Number(wallShown.value.year) && !p.logos?.color));
const style = ref('color');          // logos: color | dark | mono
const background = ref('white');     // white | dark | transparent
const headings = ref(true);
const exporting = ref(false);
const exportTarget = ref('all');   // 'all' or a section key (media, sponsor, ex-<type>)
watch(sections, (secs) => { if (exportTarget.value !== 'all' && !secs.some((x) => x.key === exportTarget.value)) exportTarget.value = 'all'; });
// Columns of the board: media | sponsors | exclusive types stacked
const wallCount = computed(() => sections.value.reduce((a, x) => a + x.items.filter((p) => wallLogo(p, style.value)).length, 0));
const boardCols = computed(() => {
  const by = (k) => sections.value.filter((x) => x.kind === k);
  return [{ kind: 'media', sections: by('media') }, { kind: 'sponsor', sections: by('sponsor') }, { kind: 'exclusive', sections: by('exclusive') }]
    .filter((c) => c.sections.length);
});
const wallBg = computed(() => (background.value === 'dark' || (background.value === 'transparent' && style.value === 'dark') ? 'dark' : 'light'));
async function downloadWall() {
  exporting.value = true;
  try {
    const only = sections.value.find((x) => x.key === exportTarget.value);
    const blob = await renderWall({ sections: only ? [only] : sections.value, title: only ? '' : wallTitle(wall.value), style: style.value, background: background.value, headings: headings.value });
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
const periodOf = (p) => (periods.value[p.id] ||= { start: todayJakarta(), end: plusYear(todayJakarta()) });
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
function startNew() { tried.value = false; reraising.value = false; editing.value = emptyPartner(); staged.value = {}; msg.value = null; conflict.value = false; window.scrollTo({ top: 0 }); }
const original = ref(null); // the applied version, to count a developer's changes
function startEdit(p) {
  tried.value = false; reraising.value = false; msg.value = null; conflict.value = false;
  const waiting = pendingSave(p);
  editing.value = copy(p);
  staged.value = waiting ? { ...waiting.payload.logos } : {};
  original.value = partners.value.find((x) => x.id === p.id) || null;
  window.scrollTo({ top: 0 });
}
function cancel() { editing.value = null; staged.value = {}; conflict.value = false; }
function addContact() {
  const has = (r) => editing.value.contacts.some((c) => c.role === r);
  editing.value.contacts.push(emptyContact(!has('representative') ? 'representative' : !has('coordinator') ? 'coordinator' : 'other'));
}
const stage = (variant, v) => { staged.value = { ...staged.value, [variant]: v }; };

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
        <label>Partner type</label>
        <div class="cat-pick" id="pCategory" role="radiogroup" aria-label="Partner type">
          <button v-for="c in CATEGORIES" :key="c.id" type="button" role="radio" :aria-checked="editing.category === c.id"
            class="cat-opt" :class="[`chip-${c.id}`, { on: editing.category === c.id }]" @click="editing.category = c.id"><span class="cat-ic"><CatIcon :name="c.id" /></span><span>{{ c.label }}</span><span class="cat-check" aria-hidden="true">✓</span></button>
        </div>
        <div class="grid4" style="margin-top:14px">
          <div class="s2"><label>Legal name <span class="req">*</span></label><input v-model="editing.name" placeholder="PT Contoh Sejahtera" id="pName"></div>
          <div><label>Stakeholder group <span class="req">*</span></label>
            <select v-model="editing.stakeholderGroup" id="pGroup" :class="{ bad: tried && !editing.stakeholderGroup }">
              <option value="" disabled>Choose…</option>
              <option v-for="g in STAKEHOLDER_GROUPS" :key="g.id" :value="g.id">{{ g.label }}</option>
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

      <div class="card" id="logoCard">
        <h2>Logos</h2>
        <div class="logo-slots">
          <LogoSlot v-for="v in LOGO_VARIANTS" :key="v.id" :variant="v.id" :label="v.label" :current="isPending(logoKey(v.id)) ? '' : logoUrl(editing, v.id)"
            :staged="staged[v.id]" :can-remove="isDeveloper" @stage="stage(v.id, $event)" @remove="removeLogo(v.id)" />
        </div>
        <div v-for="v in LOGO_VARIANTS.filter((x) => editing.id && isPending(logoKey(x.id)))" :key="v.id" class="pending-note">
          {{ v.label }} logo will be removed when you apply. <button type="button" class="linkish" @click="unstage(logoKey(v.id))">Undo</button></div>
      </div>

      <div class="card">
        <h2>Contacts</h2>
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
    </template>

    <!-- ================= re-raise (its own page) ================= -->
    <template v-else-if="reraising">
      <div class="card" id="reraisePage">
        <button type="button" class="back-link" id="reraiseBack" @click="closeReraise">‹ Partner Database</button>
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

    <!-- ================= wall + database ================= -->
    <template v-else>
      <div class="card wall-card" id="logoWall">
        <div class="wall-head">
          <h2 class="wall-title">{{ wallTitle(wallShown) }} <span v-if="isPending('wall')" class="pill waiting-pill">Not applied</span></h2>
          <button v-if="isDeveloper && !wallEdit" class="btn ghost small" id="editWall" @click="wallEdit = { title: wallShown.title, year: wallShown.year }">Edit heading &amp; year</button>
        </div>
        <form v-if="wallEdit" class="grid wall-edit" @submit.prevent="saveWall">
          <div><label>Heading <span class="opt">({year} is replaced)</span></label><input v-model="wallEdit.title" id="wallTitle"></div>
          <div><label>Year shown</label><input v-model.number="wallEdit.year" type="number" min="2000" max="2100" id="wallYear"></div>
          <div class="full actions"><button class="btn small" type="submit">Done</button><button class="btn ghost small" type="button" @click="wallEdit = null">Cancel</button></div>
        </form>
        <div class="wall-board" :class="[wallBg, `cols-${boardCols.length}`]" id="wallBoard" :style="{ '--wt': titleScale(wallCount) }">
          <template v-if="boardCols.length">
            <div v-for="c in boardCols" :key="c.kind" class="wall-col" :class="[`col-${c.kind}`, { many: c.kind === 'exclusive' && c.sections.length > 2 }]">
              <section v-for="sec in c.sections" :key="sec.key" class="wall-panel" :class="`panel-${sec.kind}`" :data-key="sec.key">
                <h3 v-if="headings">{{ sec.title }}</h3>
                <div class="wall-logos">
                  <template v-for="p in sec.items" :key="p.id">
                    <img v-if="wallLogo(p, style)" :src="wallLogo(p, style).url" :alt="p.name" :title="p.name" :class="{ gray: wallLogo(p, style).gray }">
                  </template>
                </div>
              </section>
            </div>
          </template>
          <div v-else class="hint wall-empty">No {{ wallShown.year }} partners with a logo yet.</div>
        </div>
        <div v-if="missing.length" class="hint" id="wallMissing">Still need a logo: {{ missing.map((p) => p.name).join(', ') }}</div>
        <div class="wall-export">
          <div class="seg"><button v-for="o in [['color','Colour'],['dark','Dark-mode logos'],['mono','Black & white']]" :key="o[0]" type="button"
            :class="{ on: style === o[0] }" @click="style = o[0]">{{ o[1] }}</button></div>
          <div class="seg"><button v-for="o in [['white','White'],['dark','Dark'],['transparent','Transparent']]" :key="o[0]" type="button"
            :class="{ on: background === o[0] }" @click="background = o[0]">{{ o[1] }}</button></div>
          <label class="check"><input type="checkbox" v-model="headings"> Titles</label>
          <div class="dl-group">
            <select v-model="exportTarget" id="wallTarget" aria-label="What to download">
              <option value="all">Download all</option>
              <option v-for="sec in sections" :key="sec.key" :value="sec.key">{{ sec.kind === 'exclusive' ? sec.title : sec.title.replace('Partners', 'partners') }} only</option>
            </select>
            <button class="btn" id="downloadWall" :disabled="!sections.length || exporting" @click="downloadWall">{{ exporting ? 'Drawing…' : 'Download PNG' }}</button>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>Partner Database</h2>
        <div class="grid" style="grid-template-columns: 1fr auto; align-items:start">
          <div class="search"><input v-model="q" type="search" placeholder="Search partners, contacts, emails…" aria-label="Search partners" id="partnerSearch"></div>
          <div class="actions" style="margin:0">
            <button class="btn ghost reraise-btn" id="openReraise" @click="openReraise()"><CatIcon name="reraise" /> Re-raise<span v-if="ended.length" class="count">{{ ended.length }}</span></button>
            <button class="btn" id="newPartner" @click="startNew">+ New partner</button>
            <button class="btn ghost" @click="refresh" title="Load changes made by others">Refresh</button>
          </div>
        </div>
        <div class="filter-row">
        <div class="seg status-filter" id="statusFilter">
          <button type="button" :class="{ on: status === 'all' }" @click="status = 'all'">All</button>
          <button type="button" :class="{ on: status === 'active' }" @click="status = 'active'"><CatIcon name="active" />Active {{ statusCounts.active }}</button>
          <button type="button" :class="{ on: status === 'inactive' }" @click="status = 'inactive'"><CatIcon name="ended" />Inactive {{ statusCounts.inactive }}</button>
        </div>
        <div class="seg cat-filter">
          <button type="button" :class="{ on: cat === 'all' }" @click="cat = 'all'">All {{ partners.length }}</button>
          <button type="button" :class="{ on: cat === 'media' }" @click="cat = 'media'"><CatIcon name="media" />Media partners {{ counts.media }}</button>
          <button type="button" :class="{ on: cat === 'sponsor' }" @click="cat = 'sponsor'"><CatIcon name="sponsor" />Sponsors {{ counts.sponsor }}</button>
          <button type="button" :class="{ on: cat === 'exclusive' }" @click="cat = 'exclusive'"><CatIcon name="exclusive" />Exclusive {{ counts.exclusive }}</button>
          <button type="button" :class="{ on: cat === 'none' }" @click="cat = 'none'">No category</button>
        </div>
        <div class="seg reach-filter" id="reachFilter">
          <button type="button" :class="{ on: reach === 'all' }" @click="reach = 'all'">Any outreach</button>
          <button type="button" :class="{ on: reach === 'active' }" @click="reach = 'active'"><CatIcon name="out" />Active</button>
          <button type="button" :class="{ on: reach === 'passive' }" @click="reach = 'passive'"><CatIcon name="in" />Passive</button>
        </div>
        </div>
        <label v-if="isDeveloper" class="check" style="margin-top:10px"><input type="checkbox" v-model="showRemoved"> Show removed partners</label>
        <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>

        <div class="pgrid" id="partnerGrid" v-if="shown.length">
          <article v-for="p in shown" :key="p.id || p._tmp" class="pcard" :class="{ ended: contractStatus(p) === 'ended', unapplied: isUnapplied(p), removing: willRemove(p) || removedAction(p) }" :data-name="p.name" tabindex="0"
            @click="!showRemoved && startEdit(p)" @keydown.enter="!showRemoved && startEdit(p)">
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
              <dl class="pcard-facts">
                <template v-if="p.outreach"><dt>Outreach</dt><dd class="pf-reach">{{ p.outreach === 'active' ? 'Active' : 'Passive' }}</dd></template>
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
    </template>
  </div>
</template>

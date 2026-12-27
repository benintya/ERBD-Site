<script setup>
// Physical Marketing Opportunities: ER adds info session / info booth chances (an event, or a general one over a
// contract period with a number of slots); functionals and OCs book one date for their projects.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, userForServer, isDeveloper } from '../store.js';
import { PM_KINDS, PM_SEGMENTS, PM_PROJECTS, PM_DEPTS, projectColor, oppMissing, bookingMissing, dateAllowed, timeOn, activeBookings, slotsLeft,
  lastDay, firstDay, dateText, audienceText, segmentText, facilitiesText, deptColor, locationText, kindLabel, PM_FACILITY_IDEAS, isUrl } from '@shared/physmar.js';
import SIcon from './SIcon.vue';

const props = defineProps({ active: Boolean });
const opps = ref([]); const kinds = ref([]); const busy = ref(false); const err = ref(''); const me = ref(null);
async function load() { busy.value = true; try { const r = await api('/physmar'); opps.value = r.opps; kinds.value = r.kinds || []; me.value = r.me || null; err.value = ''; } catch (e) { err.value = e.message; } finally { busy.value = false; } }
watch(() => props.active, (a) => a && load(), { immediate: true });

const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const daysTo = (d) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 864e5);
const leftText = (d) => { const x = daysTo(d); return x < 0 ? 'done' : x === 0 ? 'today' : x === 1 ? '1 day left' : `${x} days left`; };
const fmt = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const current = computed(() => opps.value.filter((o) => lastDay(o) >= today()).sort((a, b) => nextDay(a).localeCompare(nextDay(b))));
const past = computed(() => opps.value.filter((o) => lastDay(o) < today()));
const all = ref(false);
const shown = computed(() => (all.value ? current.value : current.value.slice(0, 5)));
/** The next day the opportunity is open (today if a period is running). */
function nextDay(o) { const t = today(); const ds = (o.dates || []).map((d) => (d.to ? (d.to >= t ? (d.from > t ? d.from : t) : '') : (d.from >= t ? d.from : ''))).filter(Boolean).sort(); return ds[0] || firstDay(o); }
// Reminders on the site (whether or not an e-mail went out): my bookings, as booker or PIC, in the next 3 days
const isMe = (name, email) => { const n = (me.value?.name || user.value.name || '').trim().toLowerCase(); const e = (me.value?.email || '').toLowerCase();
  return (!!n && String(name || '').trim().toLowerCase() === n) || (!!e && String(email || '').toLowerCase() === e); };
const soon = computed(() => opps.value.flatMap((o) => activeBookings(o).filter((b) => daysTo(b.date) >= 0 && daysTo(b.date) <= 3 && (isMe(b.name, b.email) || isMe(o.pic, o.picEmail)))
  .map((b) => ({ o, b, asPic: !isMe(b.name, b.email) }))).sort((a, b) => a.b.date.localeCompare(b.b.date)));
const soonIds = computed(() => new Set(soon.value.map((x) => x.o.id)));
const whenText = (d) => { const x = daysTo(d); return x === 0 ? 'today' : x === 1 ? 'tomorrow' : `in ${x} days`; };
const upcoming = (o) => activeBookings(o).filter((b) => b.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
const chipStyle = (p) => ({ background: projectColor(p) });
const canAdd = computed(() => user.value.dept === 'ER' || isDeveloper.value);
const deptChip = (d) => ({ '--c': deptColor(d) });

// ---- the calendar: swipe or ‹ › through months; a day with an opportunity is clicked to book it ----
const calYm = ref(today().slice(0, 7));
const calTitle = computed(() => new Date(`${calYm.value}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }));
function shiftMonth(k) { const [y, m] = calYm.value.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); calYm.value = d.toISOString().slice(0, 7); }
const calCells = computed(() => {
  const [y, m] = calYm.value.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${calYm.value}-${String(i + 1).padStart(2, '0')}`)];
});
const openOn = (iso) => current.value.filter((x) => dateAllowed(x, iso) && slotsLeft(x) > 0);
const anyOn = (iso) => opps.value.filter((x) => dateAllowed(x, iso));
const bookedOn = (iso) => opps.value.flatMap((x) => activeBookings(x).filter((b) => b.date === iso));
function clickDay(iso) { if (iso < today()) return; const os = openOn(iso); if (!os.length) return; openBook(os.length === 1 ? os[0] : null, iso); }
let swipeX = null;
const swStart = (e) => { swipeX = e.clientX ?? e.touches?.[0]?.clientX; };
const swEnd = (e) => { const x = e.clientX ?? e.changedTouches?.[0]?.clientX; if (swipeX != null && x != null && Math.abs(x - swipeX) > 50) shiftMonth(x < swipeX ? 1 : -1); swipeX = null; };

// ---- the detail view ----
const viewId = ref(''); const viewed = computed(() => opps.value.find((o) => o.id === viewId.value) || null);
const mineOpp = (o) => [o.by, o.pic].some((x) => String(x || '').toLowerCase() === String(user.value.name || '').trim().toLowerCase()) || isDeveloper.value;
const mineBk = (o, b) => b.name.toLowerCase() === String(user.value.name || '').trim().toLowerCase() || mineOpp(o);
async function cancelBk(o, b) {
  if (!window.confirm(`Cancel ${b.dept}’s booking on ${fmt(b.date)}?`)) return;
  try { await api(`/physmar/${o.id}/book/${b.id}/cancel`, { body: { user: userForServer() } }); await load(); } catch (e) { window.alert(e.message); }
}
async function removeOpp(o) {
  if (!window.confirm(`Remove “${o.eventName}”?`)) return;
  try { await api(`/physmar/${o.id}?by=${encodeURIComponent(user.value.name || '')}`, { method: 'DELETE' }); viewId.value = ''; await load(); } catch (e) { window.alert(e.message); }
}

// ---- adding an opportunity (ER) ----
const adding = ref(false);
const blankOpp = () => ({ kind: 'event', pic: user.value.name || '', picEmail: (() => { try { return localStorage.getItem('erbd.picEmail') || ''; } catch { return ''; } })(),
  eventName: '', organizer: '', locPlace: '', locBuilding: '', locFloor: '', locCity: '', dates: [{ from: '', to: '', time: '' }], slots: 1, torLink: '', audienceMin: '', audienceMax: '', segments: [], faculty: '',
  ageMin: '', ageMax: '', audienceNote: '', facilities: { items: [], other: '' } });
// facilities: added one by one, with a number or without
const facName = ref(''); const facQty = ref('');
function addFacility(name = facName.value, qty = facQty.value) {
  const n = String(name || '').trim(); if (!n) return;
  const items = o.value.facilities.items; const has = items.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (has) has.qty = Number(qty) || has.qty; else items.push({ name: n, qty: Number(qty) || 0 });
  facName.value = ''; facQty.value = '';
}
// a suggestion: things you count (tables, chairs) ask for a number; the rest are added as they are
const COUNTED = ['Table', 'Chair'];
function pickIdea(x) { if (COUNTED.includes(x)) { facName.value = x; nextTick(() => document.getElementById('pmFacQty')?.focus()); } else addFacility(x, 0); }
// kinds of opportunity: event-based, general, and any kind someone adds
const allKinds = computed(() => [...PM_KINDS, ...kinds.value.map((k) => [k, k])]);
const newKind = ref(''); const addingKind = ref(false); const kindErr = ref('');
async function addKind() {
  kindErr.value = '';
  try { kinds.value = (await api('/physmar/kinds', { body: { name: newKind.value } })).kinds; o.value.kind = newKind.value.trim(); newKind.value = ''; addingKind.value = false; } catch (e) { kindErr.value = e.message; }
}
const o = ref(blankOpp()); const oTor = ref(null); const oTried = ref(false); const oBusy = ref(false); const oErr = ref('');
const oMiss = computed(() => oppMissing(o.value));
const oBad = (k) => oTried.value && oMiss.value.some((m) => (k === 'the PIC' ? m === k : m.includes(k))); // “the PIC” alone isn’t “the PIC’s e-mail”
const togSeg = (x) => { const a = o.value.segments; const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); else a.push(x); };
function openAdd() { o.value = blankOpp(); oTor.value = null; oTried.value = false; oErr.value = ''; adding.value = true; }
function takeOTor(e) { const f = e.target.files?.[0]; if (f && !/\.(pdf|docx?)$/i.test(f.name)) { oErr.value = 'Upload the ToR as a PDF or Word file.'; return; } oTor.value = f || null; }
// the first empty field: scroll to it and put the cursor there
async function toFirstBad(formId) {
  await nextTick();
  const el = document.querySelector(`#${formId} .bad`); if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const f = el.matches('input, select, textarea, button') ? el : el.querySelector('input, select, textarea, button');
  f?.focus({ preventScroll: true });
}
async function saveOpp() {
  oTried.value = true; oErr.value = '';
  if (oMiss.value.length) { toFirstBad('pmAddForm'); return; }
  oBusy.value = true;
  try {
    try { localStorage.setItem('erbd.picEmail', o.value.picEmail.trim()); } catch { /* private mode */ }
    const fd = new FormData(); fd.append('payload', JSON.stringify({ ...o.value, user: userForServer() })); if (oTor.value) fd.append('tor', oTor.value, oTor.value.name);
    await api('/physmar', { method: 'POST', body: fd });
    adding.value = false; await load();
  } catch (e) { oErr.value = e.message; } finally { oBusy.value = false; }
}

// ---- booking ----
const booking = ref(false); const bOpp = ref(''); const bDone = ref(null);
const blankBk = () => ({ name: user.value.name || '', dept: user.value.dept || '', email: me.value?.email || '', projects: [], date: '', manpower: '', materials: '', notes: '' });
const bk = ref(blankBk()); const bTried = ref(false); const bBusy = ref(false); const bErr = ref(''); const copied = ref(false);
const bookOpp = computed(() => opps.value.find((x) => x.id === bOpp.value) || null);
const bMiss = computed(() => { const m = bookingMissing(bk.value, bookOpp.value); if (!bookOpp.value) m.unshift('the opportunity'); return m; });
const bBad = (k) => bTried.value && bMiss.value.some((m) => m.includes(k));
const togProj = (p) => { const a = bk.value.projects; const i = a.indexOf(p); if (i >= 0) a.splice(i, 1); else a.push(p); };
const presetDay = ref('');
const openToBook = computed(() => current.value.filter((x) => slotsLeft(x) > 0 && (!presetDay.value || dateAllowed(x, presetDay.value))));
function openBook(opp, day = '') { presetDay.value = day; bk.value = { ...blankBk(), date: day }; bOpp.value = opp?.id || (openToBook.value.length === 1 ? openToBook.value[0].id : ''); bTried.value = false; bErr.value = ''; bDone.value = null; viewId.value = ''; booking.value = true; }
watch(bOpp, () => { if (bookOpp.value && bk.value.date && !dateAllowed(bookOpp.value, bk.value.date)) bk.value.date = ''; });
const takenOn = (d) => activeBookings(bookOpp.value || {}).filter((x) => x.date === d);
async function book() {
  bTried.value = true; bErr.value = '';
  if (bMiss.value.length) { toFirstBad('pmBookForm'); return; }
  bBusy.value = true;
  try {
    const r = await api(`/physmar/${bOpp.value}/book`, { body: bk.value });
    bDone.value = r; await load();
  } catch (e) { bErr.value = e.message; } finally { bBusy.value = false; }
}
async function copyMsg() { try { await navigator.clipboard.writeText(bDone.value.message); } catch { /* old browsers */ } copied.value = true; setTimeout(() => { copied.value = false; }, 1500); }
const waLink = computed(() => (bDone.value ? `https://wa.me/?text=${encodeURIComponent(bDone.value.message)}` : ''));
const lineShare = computed(() => (bDone.value ? `https://line.me/R/msg/text/?${encodeURIComponent(bDone.value.message)}` : ''));

const onKey = (e) => { if (e.key === 'Escape') { viewId.value = ''; adding.value = false; booking.value = false; } };
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
defineExpose({ load });
</script>

<template>
  <div class="card pm-card" id="physmar" data-sec="physmar">
    <div class="tr-head"><div><h2>Physical Marketing Opportunities</h2>
      <p class="sub">Info sessions and info booths ER has found. Book a date for your project.</p></div>
      <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" title="Refresh" aria-label="Refresh" @click="load"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button></div>
    <div v-if="err" class="msg err">{{ err }}</div>
    <div v-if="soon.length" class="pm-soon" id="pmSoon" role="status">
      <div v-for="x in soon" :key="x.b.id" class="pm-soon-row" :data-id="x.o.id" @click="viewId = x.o.id">
        <SIcon name="bell" :size="16" /><span>{{ x.asPic ? `${x.b.dept} (${x.b.name}) is booked` : 'Your booking' }} at <b>{{ locationText(x.o) || x.o.eventName }}</b> is <b>{{ whenText(x.b.date) }}</b>
          <span class="hint">· {{ x.b.projects.join(', ') }} · {{ x.o.eventName }} · {{ x.b.date }}{{ x.b.reminded === 'mail' ? ' · reminder e-mailed' : '' }}</span></span></div>
    </div>
    <p v-if="!busy && !current.length" class="hint">No opportunities right now.</p>
    <div class="pm-cal" id="pmCal" @pointerdown="swStart" @pointerup="swEnd" @touchstart.passive="swStart" @touchend="swEnd">
      <div class="pm-cal-head"><button type="button" class="icon-btn sm" aria-label="Previous month" @click="shiftMonth(-1)">‹</button><b id="pmCalTitle">{{ calTitle }}</b><button type="button" class="icon-btn sm" aria-label="Next month" @click="shiftMonth(1)">›</button></div>
      <div class="pm-cal-grid"><span v-for="d in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']" :key="d" class="pm-cal-dow">{{ d }}</span>
        <template v-for="(iso, i) in calCells" :key="i">
          <span v-if="!iso" class="pm-cal-blank" />
          <button v-else type="button" class="pm-day" :data-day="iso" :class="{ past: iso < today(), open: openOn(iso).length, has: anyOn(iso).length, today: iso === today() }"
            :disabled="iso < today() || !openOn(iso).length" :title="anyOn(iso).map((x) => x.eventName).join(', ')" @click="clickDay(iso)">
            <span class="pm-dnum">{{ Number(iso.slice(8)) }}</span>
            <span v-if="openOn(iso).length" class="pm-dopen">{{ openOn(iso).length }} open</span>
            <span class="pm-dbk"><span v-for="b in bookedOn(iso).slice(0, 2)" :key="b.id" class="chip bc-chip mini" :style="deptChip(b.dept)"><span class="chip-ic"><span class="bc-dot" /></span><span class="chip-t">{{ b.dept }}</span></span></span>
          </button>
        </template></div>
      <p class="hint pm-cal-hint">Click a day with an opening to book it. Swipe or use ‹ › for other months.</p>
    </div>
    <div class="pm-list" :class="{ fades: !all && current.length > 5 }" id="pmList">
      <button v-for="x in shown" :key="x.id" type="button" class="pm-item" :data-id="x.id" :class="{ full: !slotsLeft(x), soon: soonIds.has(x.id) }" @click="viewId = x.id">
        <span class="pm-top"><b class="pm-loc"><SIcon name="venue" :size="15" />{{ locationText(x) || 'Location not given' }}</b><span class="pm-slots" :class="{ none: !slotsLeft(x) }">{{ slotsLeft(x) ? `${slotsLeft(x)} of ${x.slots} left` : 'Full' }}</span></span>
        <span class="pm-row"><i>Segment</i>{{ segmentText(x) }}</span>
        <span class="pm-row"><i>Audience</i>{{ audienceText(x) }} · {{ x.audienceNote }}</span>
        <span class="pm-row pm-ev"><i>Event</i><b>{{ x.eventName }}</b><span class="pm-kind">{{ kindLabel(x.kind) }}</span></span>
        <span class="pm-row"><i>Partner</i>{{ x.organizer }}</span>
        <span class="pm-row"><i>When</i>{{ x.dates.length > 1 ? `${dateText(x.dates[0])} +${x.dates.length - 1} more` : dateText(x.dates[0]) }}</span>
        <span class="pm-row pm-pic"><i>PIC</i>{{ x.pic }}</span>
        <span v-if="upcoming(x).length" class="pm-bks"><span v-for="b in upcoming(x).slice(0, 3)" :key="b.id" class="pm-bk">
          <span class="chip bc-chip mini" :style="deptChip(b.dept)"><span class="chip-ic"><span class="bc-dot" /></span><span class="chip-t">{{ b.dept }}</span></span>
          {{ b.projects.join(', ') }} · {{ fmt(b.date) }} · <b :class="{ soon: daysTo(b.date) <= 7 }">{{ leftText(b.date) }}</b></span></span>
      </button>
    </div>
    <div class="actions pm-foot">
      <button v-if="current.length > 5" type="button" class="btn ghost small" @click="all = !all">{{ all ? 'Show less' : `Show all ${current.length}` }}</button>
      <button type="button" class="btn ghost" id="pmAdd" :disabled="!canAdd" :title="canAdd ? '' : 'ER adds opportunities'" @click="openAdd">+ Add an opportunity</button>
      <button type="button" class="btn" id="pmBook" :disabled="!openToBook.length" @click="openBook()">Book a slot</button>
    </div>
    <details v-if="past.length" class="sup-donebox"><summary>Past ({{ past.length }})</summary>
      <div v-for="x in past" :key="x.id" class="pm-item past" role="button" tabindex="0" @click="viewId = x.id"><b class="pm-name">{{ x.eventName }}</b><span class="pm-meta">{{ x.organizer }} · {{ activeBookings(x).length }} booked</span></div></details>
  </div>

  <Teleport to="body">
    <!-- details -->
    <div v-if="viewed" class="sd-overlay" @click.self="viewId = ''">
      <div class="sd pm-detail" id="pmDetail" role="dialog" aria-modal="true" style="--c: #2f8f3a">
        <header class="sd-hero"><button type="button" class="sd-close" aria-label="Close" @click="viewId = ''">×</button>
          <span class="sd-ico"><SIcon name="venue" :size="30" /></span>
          <div class="sd-hero-t"><span class="sd-kicker">{{ locationText(viewed) || 'Physical marketing' }}</span><h2>{{ viewed.eventName }}</h2>
            <span class="sd-by">{{ viewed.organizer }}</span></div>
          <div class="sd-due" :class="{ late: !slotsLeft(viewed) }"><b>{{ slotsLeft(viewed) }}</b><span>slot{{ slotsLeft(viewed) === 1 ? '' : 's' }} left</span><small>of {{ viewed.slots }}</small></div></header>
        <div class="sd-body">
          <div class="pm-dfacts">
            <div><span class="sd-fl"><SIcon name="venue" :size="15" />Location</span><b id="pmDetailLoc">{{ locationText(viewed) || 'Not given' }}</b></div>
            <div><span class="sd-fl"><SIcon name="target" :size="15" />Market segment</span><b>{{ segmentText(viewed) }}</b></div>
            <div><span class="sd-fl"><SIcon name="user" :size="15" />Target audience</span><b>{{ audienceText(viewed) }}</b><small>{{ viewed.audienceNote }}</small></div>
            <div><span class="sd-fl"><SIcon name="agenda" :size="15" />Event</span><b>{{ viewed.eventName }}</b><small>{{ kindLabel(viewed.kind) }}</small></div>
            <div><span class="sd-fl"><SIcon name="company" :size="15" />Partner / organizer</span><b>{{ viewed.organizer }}</b></div>
            <div><span class="sd-fl"><SIcon name="note" :size="15" />Facilities</span><b>{{ facilitiesText(viewed.facilities) || 'None given' }}</b></div>
            <div><span class="sd-fl"><SIcon name="user" :size="15" />PIC</span><b>{{ viewed.pic }}</b><small>{{ viewed.dept }}</small></div>
          </div>
          <section class="sd-sec"><h3>When</h3><div class="pm-dates"><span v-for="(d, i) in viewed.dates" :key="i" class="pm-date">{{ dateText(d) }}<small v-if="d.to">pick a day in this period</small></span></div></section>
          <section v-if="viewed.tor || viewed.torLink" class="sd-sec"><h3>Terms of reference</h3><div class="sd-files">
            <a v-if="viewed.tor" :href="viewed.tor.url" target="_blank" rel="noopener" class="sd-file"><span class="sd-fi"><SIcon name="file" :size="22" /></span><span><b>{{ viewed.tor.name }}</b><small>ToR · file</small></span></a>
            <a v-if="viewed.torLink" :href="viewed.torLink" target="_blank" rel="noopener" class="sd-file"><span class="sd-fi"><SIcon name="link" :size="22" /></span><span><b>Terms of reference</b><small>link</small></span></a></div></section>
          <section class="sd-sec"><h3>Booked</h3>
            <p v-if="!activeBookings(viewed).length" class="hint">No bookings yet.</p>
            <div v-for="b in activeBookings(viewed).slice().sort((a, c) => a.date.localeCompare(c.date))" :key="b.id" class="pm-bkrow">
              <span class="pm-bkchips"><span class="chip bc-chip mini" :style="deptChip(b.dept)"><span class="chip-ic"><span class="bc-dot" /></span><span class="chip-t">{{ b.dept }}</span></span><span v-for="p in b.projects" :key="p" class="pm-pchip" :style="chipStyle(p)">{{ p }}</span></span>
              <span class="pm-bkmain"><b class="pm-bkdate">{{ fmt(b.date) }}{{ timeOn(viewed, b.date) ? `, ${timeOn(viewed, b.date)}` : '' }}</b>
                <dl class="pm-bkdl"><dt>Booker</dt><dd>{{ b.name }} ({{ b.dept }})</dd><dt>Manpower</dt><dd>{{ b.manpower }}</dd><dt>Materials</dt><dd>{{ b.materials }}</dd><dt>Notes</dt><dd>{{ b.notes }}</dd></dl></span>
              <span class="pm-left" :class="{ soon: daysTo(b.date) >= 0 && daysTo(b.date) <= 3 }">{{ leftText(b.date) }}</span>
              <button v-if="mineBk(viewed, b) && daysTo(b.date) >= 0" type="button" class="btn ghost small" @click="cancelBk(viewed, b)">Cancel</button>
            </div></section>
        </div>
        <footer class="sd-foot"><button v-if="slotsLeft(viewed) && lastDay(viewed) >= today()" type="button" class="btn small" id="pmBookThis" @click="openBook(viewed)">Book a slot</button><span class="spacer" />
          <button v-if="mineOpp(viewed)" type="button" class="btn ghost small sd-remove" @click="removeOpp(viewed)">Remove</button>
          <button type="button" class="btn ghost small" @click="viewId = ''">Close</button></footer>
      </div>
    </div>

    <!-- adding an opportunity -->
    <div v-if="adding && active" class="sd-overlay keep-head" @click.self="adding = false">
      <div class="sd pm-form" id="pmAddForm" role="dialog" aria-modal="true" aria-label="New physical marketing opportunity">
        <div class="pm-form-head"><h2>New physical marketing opportunity</h2><button type="button" class="sd-close dark" aria-label="Close" @click="adding = false">×</button></div>
        <div class="sd-body">
          <div class="pm-kinds"><div class="seg pm-kindseg" id="pmKind"><button v-for="[k, l] in allKinds" :key="k" type="button" :data-k="k" :class="{ on: o.kind === k }" @click="o.kind = k">{{ l }}</button>
            <button type="button" class="pm-kind-add" id="pmKindAdd" title="Add a new kind (for everyone)" @click="addingKind = !addingKind">+ Add new</button></div>
            <span v-if="addingKind" class="pm-kind-new"><input v-model="newKind" id="pmKindNew" placeholder="e.g. Info session series" @keydown.enter.prevent="addKind"><button type="button" class="btn small" id="pmKindSave" @click="addKind">Add</button></span>
            <span v-if="kindErr" class="hint err-hint">{{ kindErr }}</span></div>
          <div class="grid">
            <div><label>PIC <span class="req">*</span></label><input v-model="o.pic" id="pmPic" :class="{ bad: oBad('the PIC') }"></div>
            <div><label>Department</label><input :value="user.dept || 'ER'" readonly></div>
            <div class="full"><label>PIC’s e-mail <span class="req">*</span> <span class="opt">(bookings are e-mailed here)</span></label><input v-model="o.picEmail" id="pmPicEmail" type="email" placeholder="name@aiesec.net" :class="{ bad: oBad('e-mail') }"></div>
            <div><label>Event name <span class="req">*</span></label><input v-model="o.eventName" id="pmEvent" placeholder="e.g. Career Fair FTUI 2027" :class="{ bad: oBad('event name') }"></div>
            <div><label>Partner / organizer <span class="req">*</span></label><input v-model="o.organizer" id="pmOrganizer" placeholder="e.g. BEM FTUI" :class="{ bad: oBad('organizer') }"></div>
            <div class="full pm-locgrid"><label>Location</label>
              <div class="pm-loc4">
                <span><small>Campus / venue <span class="req">*</span></small><input v-model="o.locPlace" id="pmLocPlace" placeholder="Universitas Bakrie" :class="{ bad: oBad('the place') }"></span>
                <span><small>Building</small><input v-model="o.locBuilding" id="pmLocBuilding" placeholder="Gedung A"></span>
                <span><small>Floor / room</small><input v-model="o.locFloor" id="pmLocFloor" placeholder="Lt. 4"></span>
                <span><small>City <span class="req">*</span></small><input v-model="o.locCity" id="pmLocCity" placeholder="Jakarta Pusat" :class="{ bad: oBad('the city') }"></span>
              </div></div>
          </div>
          <label>Dates <span class="req">*</span> <span class="opt">(a day, or a period people pick a day from; add more for breaks)</span></label>
          <div class="pm-daterows" :class="{ bad: oBad('date') }">
            <div v-for="(d, i) in o.dates" :key="i" class="pm-daterow">
              <input v-model="d.from" type="date" :id="`pmFrom${i}`" aria-label="From"><span class="pm-dash">–</span>
              <input v-model="d.to" type="date" :min="d.from" :id="`pmTo${i}`" aria-label="Until (for a period)" title="Leave empty for one day">
              <input v-model="d.time" :id="`pmTime${i}`" placeholder="Time, e.g. 09.00–15.00" aria-label="Time">
              <button v-if="o.dates.length > 1" type="button" class="x" title="Remove" @click="o.dates.splice(i, 1)">×</button></div>
            <button type="button" class="btn ghost small" id="pmAddDate" @click="o.dates.push({ from: '', to: '', time: '' })">+ Add a date or period</button>
          </div>
          <div class="grid">
            <div><label>Slots available <span class="req">*</span></label><input v-model.number="o.slots" type="number" min="1" id="pmSlots" :class="{ bad: oBad('slots') }"></div>
            <div><label>Estimated audience <span class="req">*</span></label><div class="pm-range"><input v-model="o.audienceMin" type="number" min="1" id="pmAudMin" placeholder="e.g. 100" :class="{ bad: oBad('audience') }"><span>–</span><input v-model="o.audienceMax" type="number" min="1" id="pmAudMax" placeholder="(up to)"></div></div>
            <div class="full"><label>Audience segment <span class="req">*</span></label>
              <div class="chip-picks" id="pmSegs" :class="{ bad: oBad('segment') }"><button v-for="x in PM_SEGMENTS" :key="x" type="button" class="chip-pick" :class="{ on: o.segments.includes(x) }" @click="togSeg(x)">{{ x }}</button></div></div>
            <div v-if="o.segments.includes('Faculty / major students')" class="full"><label>Which faculty / major (and campus) <span class="req">*</span></label><input v-model="o.faculty" id="pmFaculty" placeholder="e.g. Electrical Engineering, UI" :class="{ bad: oBad('faculty') }"></div>
            <div><label>Age <span class="opt">(optional)</span></label><div class="pm-range"><input v-model="o.ageMin" type="number" min="1" placeholder="from"><span>–</span><input v-model="o.ageMax" type="number" min="1" placeholder="to"></div></div>
            <div class="full"><label>About the audience <span class="req">*</span></label><textarea v-model="o.audienceNote" rows="2" id="pmNote" placeholder="e.g. Teknik students looking for career opportunities, especially in the electrical field" :class="{ bad: oBad('note') }" /></div>
            <div class="full"><label>Facilities provided</label>
              <div class="pm-facs" id="pmFacs">
                <span v-for="(x, i) in o.facilities.items" :key="i" class="pm-fac-chip">{{ x.qty ? `${x.qty} × ` : '' }}{{ x.name }}<button type="button" class="x" title="Remove" @click="o.facilities.items.splice(i, 1)">×</button></span>
                <span v-if="!o.facilities.items.length" class="hint">None yet.</span></div>
              <div class="pm-fac-add"><input v-model="facName" id="pmFacName" list="pmFacIdeas" placeholder="Add a facility (e.g. Table)" @keydown.enter.prevent="addFacility()"><datalist id="pmFacIdeas"><option v-for="x in PM_FACILITY_IDEAS" :key="x" :value="x" /></datalist>
                <input v-model="facQty" id="pmFacQty" type="number" min="0" placeholder="How many (optional)" @keydown.enter.prevent="addFacility()">
                <button type="button" class="btn ghost small" id="pmFacAdd" @click="addFacility()">+ Add facility</button></div>
              <div class="pm-fac-ideas"><button v-for="x in PM_FACILITY_IDEAS.filter((y) => !o.facilities.items.some((z) => z.name === y))" :key="x" type="button" class="chip-pick" @click="pickIdea(x)">+ {{ x }}</button></div>
              <label class="pm-sub">Anything else</label><textarea v-model="o.facilities.other" rows="2" id="pmFacOther" placeholder="e.g. we bring our own X-banner; the booth is shared with another org" /></div>
            <div><label>ToR <span class="opt">(if any)</span></label><label class="sup-file"><input type="file" class="sr-only" accept=".pdf,.doc,.docx" @change="takeOTor"><SIcon name="file" :size="18" /><span>{{ oTor ? oTor.name : 'Upload (PDF or Word)' }}</span></label></div>
            <div><label>…or a link to it</label><input v-model="o.torLink" placeholder="https://…" :class="{ bad: oTried && o.torLink && !isUrl(o.torLink) }"></div>
          </div>
          <div v-if="oTried && oMiss.length" class="msg err" id="pmMissing">Still needed: {{ oMiss.join(', ') }}.</div>
          <div v-if="oErr" class="msg err">{{ oErr }}</div>
        </div>
        <footer class="sd-foot"><span class="spacer" /><button type="button" class="btn ghost small" @click="adding = false">Cancel</button><button type="button" class="btn" id="pmSave" :disabled="oBusy" @click="saveOpp">{{ oBusy ? 'Adding…' : 'Add the opportunity' }}</button></footer>
      </div>
    </div>

    <!-- booking -->
    <div v-if="booking && active" class="sd-overlay keep-head" @click.self="booking = false">
      <div class="sd pm-form" id="pmBookForm" role="dialog" aria-modal="true" aria-label="Book a physical marketing slot">
        <div class="pm-form-head"><h2>{{ bDone ? 'Booked ✓' : 'Book a slot' }}</h2><button type="button" class="sd-close dark" aria-label="Close" @click="booking = false">×</button></div>
        <div v-if="bDone" class="sd-body" id="pmBooked">
          <p>{{ bDone.mailed ? `The PIC was e-mailed${bDone.mailed > 1 ? ' (and you got a copy)' : ''}.` : (/^(ERBD Site just hit|E-mails from ERBD Site)/.test(bDone.mailError || '') ? `Saved. ${bDone.mailError}` : `Saved${bDone.mailError ? `, but the e-mail didn’t go out (${bDone.mailError})` : ''}.`) }} Send this to the PIC too:</p>
          <pre class="pm-msg" id="pmMsg">{{ bDone.message }}</pre>
          <details class="pm-sent" id="pmSent"><summary>What I booked</summary>
            <dl><dt>Opportunity</dt><dd>{{ bookOpp?.title || bookOpp?.name || '' }}</dd><dt>Date</dt><dd>{{ fmt(bk.date) }}</dd><dt>Department</dt><dd>{{ bk.dept }}</dd>
              <dt>Projects</dt><dd>{{ bk.projects.join(', ') || '—' }}</dd><dt>Manpower</dt><dd>{{ bk.manpower || '—' }}</dd><dt>Materials</dt><dd>{{ bk.materials || '—' }}</dd><dt>Notes</dt><dd>{{ bk.notes || '—' }}</dd></dl>
            <p class="hint">Something wrong? Cancel this booking from the opportunity (it’s under its bookings) and book again.</p></details>
          <div class="actions"><button type="button" class="btn small" id="pmCopy" @click="copyMsg">{{ copied ? 'Copied ✓' : 'Copy the message' }}</button>
            <a class="btn ghost small" :href="lineShare" target="_blank" rel="noopener" id="pmOpenLine">Open in LINE</a>
            <a class="btn ghost small wa-btn" :href="waLink" target="_blank" rel="noopener" id="pmOpenWa">Open in WhatsApp</a></div>
        </div>
        <div v-else class="sd-body">
          <label>Opportunity <span class="req">*</span></label>
          <select v-model="bOpp" id="pmBookOpp" :class="{ bad: bBad('opportunity') }"><option value="" disabled>Pick one</option><option v-for="x in openToBook" :key="x.id" :value="x.id">{{ x.eventName }} ({{ x.organizer }}) · {{ slotsLeft(x) }} left</option></select>
          <p v-if="presetDay" class="hint">Opportunities open on {{ fmt(presetDay) }}.</p>
          <div class="grid">
            <div><label>Your name <span class="req">*</span></label><input v-model="bk.name" id="pmBkName" :class="{ bad: bBad('your name') }"></div>
            <div><label>Department <span class="req">*</span></label><input v-model="bk.dept" id="pmBkDept" list="pmDepts" placeholder="e.g. iCX, OC LeadSeries" :class="{ bad: bBad('department') }"><datalist id="pmDepts"><option v-for="d in PM_DEPTS" :key="d" :value="d" /></datalist></div>
            <div class="full"><label>For which project(s) <span class="req">*</span></label>
              <div class="pm-projs" id="pmProjects" :class="{ bad: bBad('project') }"><button v-for="[p] in PM_PROJECTS" :key="p" type="button" class="pm-proj" :class="{ on: bk.projects.includes(p) }" :style="{ '--pc': projectColor(p) }" :data-p="p" @click="togProj(p)">{{ p }}</button></div></div>
            <div v-if="bookOpp" class="full"><label>Date <span class="req">*</span></label>
              <div class="pm-pick" :class="{ bad: bBad('date') }">
                <template v-for="(d, i) in bookOpp.dates" :key="i">
                  <button v-if="!d.to" type="button" class="pm-daybtn" :class="{ on: bk.date === d.from }" :disabled="d.from < today()" :data-day="d.from" @click="bk.date = d.from">{{ dateText(d) }}<small v-if="takenOn(d.from).length">{{ takenOn(d.from).length }} booked</small></button>
                  <label v-else class="pm-period">{{ dateText(d) }}<input type="date" :min="d.from < today() ? today() : d.from" :max="d.to" :value="dateAllowed({ dates: [d] }, bk.date) ? bk.date : ''" :id="`pmBkDay${i}`" @change="bk.date = $event.target.value"></label>
                </template></div></div>
            <div class="full"><label>Manpower needed <span class="req">*</span> <span class="opt">(MKT × FO note)</span></label><textarea v-model="bk.manpower" rows="2" id="pmManpower" placeholder="e.g. 3 people to guard the booth, 1 presenter" :class="{ bad: bBad('manpower') }" /></div>
            <div class="full"><label>Materials needed <span class="req">*</span> <span class="opt">(MKT × FO note)</span></label><textarea v-model="bk.materials" rows="2" id="pmMaterials" placeholder="e.g. X-banner, 100 flyers, a QR code to the sign-up form" :class="{ bad: bBad('materials') }" /></div>
            <div class="full"><label>Evaluation / notes <span class="req">*</span></label><textarea v-model="bk.notes" rows="2" id="pmNotes" placeholder="What you want from it, and anything to keep in mind" :class="{ bad: bBad('notes') }" /></div>
            <div class="full"><label>Your e-mail <span class="opt">(optional, for a copy)</span></label><input v-model="bk.email" type="email" id="pmBkEmail"></div>
          </div>
          <div v-if="bTried && bMiss.length" class="msg err" id="pmBkMissing">Still needed: {{ bMiss.join(', ') }}.</div>
          <div v-if="bErr" class="msg err">{{ bErr }}</div>
        </div>
        <footer class="sd-foot"><span class="spacer" /><button type="button" class="btn ghost small" @click="booking = false">{{ bDone ? 'Done' : 'Cancel' }}</button>
          <button v-if="!bDone" type="button" class="btn" id="pmBookSend" :disabled="bBusy" @click="book">{{ bBusy ? 'Booking…' : 'Book it' }}</button></footer>
      </div>
    </div>
  </Teleport>
</template>

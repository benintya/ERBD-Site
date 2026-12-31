<script setup>
// BC Book: the Infoblasting Tracker as a calendar. Everyone sees what's booked (coloured by department);
// clicking an empty, upcoming hour books it in the tracker as "Dept - Event (Name)". Others' bookings are never changed.
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';

const props = defineProps({ active: Boolean });
const COLORS = { FGL: '#e53935', TM: '#64b5f6', ER: '#43a047', BD: '#8e24aa', MKT: '#1a3a8f', EwA: '#fbc02d', iCX: '#1e88e5', oGTa: '#00acc1', oGV: '#fb8c00' };
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nowJkt = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const thisMonth = nowJkt().slice(0, 7);
const month = ref(thisMonth);
const data = ref(null);
const busy = ref(false);
const err = ref('');
const shift = (ym, n) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const label = (ym) => `${MONTH[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

async function load() {
  busy.value = true; err.value = '';
  try { data.value = await api(`/infoblast?month=${month.value}`); if (!data.value.ok) err.value = data.value.error; }
  catch (e) { err.value = e.message; data.value = null; } finally { busy.value = false; }
  // weeks sit side by side; this week (or the first week of another month) is the one shown
  const ws = weeks.value;
  const now = ws.findIndex((w) => w.days.includes(today));
  if (foldsFor !== month.value) { foldsFor = month.value; sel.value = now >= 0 ? now : 0; }
  if (sel.value >= ws.length) sel.value = 0;
  await nextTick(); document.querySelector('#bcWeeks .bc-wtab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
let loaded = '';
const sel = ref(0);
const weeksEl = ref(null); const weeksMore = ref(false);
const onWeeksScroll = () => { const el = weeksEl.value; weeksMore.value = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 6; };
let foldsFor = '';
const shown = computed(() => weeks.value[sel.value] || null);
const today = nowJkt().slice(0, 10);
watch(() => props.active, (a) => { if (a && loaded !== month.value) { loaded = month.value; load(); } }, { immediate: true });
watch(month, () => { loaded = month.value; load(); });

// weeks → days → hours, from the tracker's own slots
const weeks = computed(() => {
  const slots = data.value?.slots || [];
  if (!slots.length) return [];
  const times = [...new Set(slots.map((s) => s.time))].sort();
  const by = new Map(slots.map((s) => [`${s.date} ${s.time}`, s]));
  const dates = [...new Set(slots.map((s) => s.date))].sort();
  const out = [];
  let week = null;
  for (const d of dates) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (!week || wd === 0) { week = { days: Array(7).fill(null) }; out.push(week); }
    week.days[wd] = d;
  }
  return out.map((w) => ({ ...w, rows: times.map((t) => ({ time: t, cells: w.days.map((d) => (d ? by.get(`${d} ${t}`) || null : null)) })) }));
});
// (after `weeks` exists: watching it any earlier stopped the whole site from drawing its tabs, v1.49.0)
watch(() => weeks.value.length, () => nextTick(onWeeksScroll));

const words = (t, n = 20) => { const w = String(t || '').split(/\s+/); return w.length > n ? `${w.slice(0, n).join(' ')}…` : t; };
const past = (s) => `${s.date} ${s.time}` < nowJkt();
const tint = (dept) => (COLORS[dept] ? { '--c': COLORS[dept] } : {});

// booking
const pick = ref(null);
const event = ref('');
const booking = ref(false);
const bookErr = ref('');
const booked = ref('');
function open(s) {
  if (!s || s.text || past(s)) return;
  pick.value = s; event.value = ''; bookErr.value = ''; booked.value = '';
}
const myDept = computed(() => user.value.dept || '');
const preview = computed(() => `${myDept.value} - ${event.value.trim() || '…'}${user.value.name ? ` (${user.value.name})` : ''}`);
async function book() {
  if (!event.value.trim()) { bookErr.value = 'What’s the broadcast about?'; return; }
  booking.value = true; bookErr.value = '';
  try {
    const out = await api('/infoblast', { body: { date: pick.value.date, time: pick.value.time, event: event.value, user: { name: user.value.name, dept: user.value.dept } } });
    Object.assign(pick.value, { text: out.text, dept: myDept.value });
    booked.value = out.text;
    setTimeout(() => { if (booked.value) pick.value = null; }, 1600);
  } catch (e) { bookErr.value = e.message; if (/taken/.test(e.message)) load(); } finally { booking.value = false; }
}
const weekRange = (w) => { const ds = w.days.filter(Boolean); const a = Number(ds[0].slice(8)), b = Number(ds.at(-1).slice(8)); return `${a}${b !== a ? `–${b}` : ''} ${MONTH[Number(ds[0].slice(5, 7)) - 1].slice(0, 3)}`; };
const weekBooked = (w) => w.rows.reduce((n, r) => n + r.cells.filter((c) => c?.text).length, 0);
const weekDepts = (w) => [...new Set(w.rows.flatMap((r) => r.cells.filter((c) => c?.text && c.dept).map((c) => c.dept)))];
const fmtDay = (d) => `${DAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}, ${Number(d.slice(8))} ${MONTH[Number(d.slice(5, 7)) - 1]}`;
</script>

<template>
  <div class="card bc-card" id="bcBook">
    <div class="bc-head">
      <div><h2>Infoblasting Tracker</h2>
        <p class="sub">Book your AIESEC in UI Internal Group Broadcast schedule. Click an empty hour to book it for your department’s broadcast.</p></div>
      <div class="bc-month">
        <button type="button" class="btn ghost small" id="bcPrev" @click="month = shift(month, -1)" aria-label="Previous month">‹</button>
        <b id="bcMonth">{{ label(month) }}</b>
        <button type="button" class="btn ghost small" id="bcNext" @click="month = shift(month, 1)" aria-label="Next month">›</button>
        <a v-if="data?.sheetUrl" :href="data.sheetUrl" target="_blank" rel="noopener" class="btn ghost small">Open the tracker ↗</a>
        <makara-refresh icon class="mk-icon bc-refresh" id="bcRefresh" busy-label="Loading" title="Refresh" :loading="busy" @click="load">Refresh</makara-refresh>
      </div>
    </div>
    <p class="bc-hint">Striped hours have passed. Hover an event to see all of it. Pick another week here:</p>
    <div v-if="err" class="msg err" id="bcErr">{{ err }}</div>
    <div v-else-if="busy && !weeks.length" class="hint">Reading the tracker…</div>

    <div v-if="weeks.length" ref="weeksEl" class="bc-weeks" :class="{ 'fade-r': weeksMore }" id="bcWeeks" role="tablist" aria-label="Weeks" @scroll.passive="onWeeksScroll">
      <button v-for="(w, wi) in weeks" :key="wi" type="button" role="tab" class="bc-wtab" :class="{ now: w.days.includes(today), on: sel === wi }"
        :aria-selected="sel === wi" :data-week="wi + 1" @click="sel = wi">
        <span class="bc-wtab-top"><b>Week {{ wi + 1 }}</b><span v-if="w.days.includes(today)" class="bc-now" title="This week" role="img" aria-label="This week"></span></span>
        <span class="bc-wtab-range">{{ weekRange(w) }}</span>
      </button>
    </div>

    <div v-if="shown" class="bc-week open" :class="{ now: shown.days.includes(today) }" :data-week="sel + 1">
      <div class="bc-scroll"><div class="bc-grid">
        <div class="bc-corner" />
        <div v-for="(d, i) in shown.days" :key="i" class="bc-dayhead" :class="{ empty: !d, today: d === nowJkt().slice(0, 10) }">
          <template v-if="d"><span>{{ DAY[i] }}</span><b>{{ Number(d.slice(8)) }}</b></template></div>
        <template v-for="r in shown.rows" :key="r.time">
          <div class="bc-time">{{ r.time }}</div>
          <button v-for="(s, i) in r.cells" :key="i" type="button" class="bc-slot"
            :class="{ none: !s, taken: s && s.text, past: s && !s.text && past(s), open: s && !s.text && !past(s) }"
            :style="s && s.text ? tint(s.dept) : {}" :title="s?.text || (s && !past(s) ? `Book ${fmtDay(s.date)}, ${s.time}` : '')"
            :data-slot="s ? `${s.date} ${s.time}` : ''" :disabled="!s || !!s.text || past(s)" @click="open(s)">
            <span v-if="s?.text" class="bc-text">{{ words(s.text) }}</span>
            <span v-else-if="s && !past(s)" class="bc-plus">+</span>
          </button>
        </template>
      </div></div>
    </div>

    <Teleport to="body"><div v-if="pick" class="overlay bc-overlay" @click.self="pick = null">
      <div class="card bc-dialog" id="bcDialog" role="dialog" aria-modal="true">
        <h2>Book {{ fmtDay(pick.date) }}, {{ pick.time }}</h2>
        <template v-if="!booked">
          <div class="grid">
            <div><label>Name</label><div class="readonly-field">{{ user.name || '–' }}</div></div>
            <div><label>Department</label><div class="readonly-field bc-dept-field"><span v-if="myDept" class="chip bc-chip" :style="tint(myDept)"><span class="chip-ic"><span class="bc-dot" /></span><span class="chip-t">{{ myDept }}</span></span><span v-else class="hint">Set it in Settings</span></div></div>
            <div class="full"><label>Event <span class="req">*</span></label><input v-model="event" id="bcEvent" maxlength="200" :class="{ bad: bookErr && !event.trim() }" placeholder="e.g. HR Tools Reminder" autofocus @keydown.enter="book"></div>
          </div>
          <p class="hint">In the tracker: <b>{{ preview }}</b></p>
          <div v-if="bookErr" class="msg err" id="bcBookErr">{{ bookErr }}</div>
          <div class="actions"><button type="button" class="btn" id="bcBookBtn" :disabled="booking || !myDept" @click="book">{{ booking ? 'Booking…' : 'Book this hour' }}</button>
            <button type="button" class="btn ghost" @click="pick = null">Cancel</button></div>
        </template>
        <p v-else class="msg ok" id="bcBooked">Booked: {{ booked }}</p>
      </div>
    </div></Teleport>
  </div>
</template>

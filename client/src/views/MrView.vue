<script setup>
// Market Research: every partner someone has researched or approached, so nobody does it twice.
import FilterMenu from '../components/FilterMenu.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, useLocal } from '../store.js';
import { MR_STATUSES, statusOf, reasonLabel, isStale } from '@shared/mr.js';
import { loadMrFonts } from '../mr/fonts.js';
import MrBoard from '../mr/MrBoard.vue';
import MrNew from '../mr/MrNew.vue';

const props = defineProps({ active: Boolean });
const items = ref([]); const archivedCount = ref(0); const err = ref(''); const busy = ref(false);
const q = ref(''); const fDept = ref(''); const showArchived = ref(false);
const openId = ref('');
const seen = useLocal('mrSeen', {}); // partner id → the status change you last saw (for "changed by someone else")

async function load() {
  busy.value = true;
  try { const out = await api(`/mr${showArchived.value ? '?archived=1' : ''}`); items.value = out.items; archivedCount.value = out.archivedCount; err.value = ''; }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
}
watch(() => props.active, (on) => { if (on) { load(); loadMrFonts(); } }, { immediate: true });
watch(showArchived, load);

const depts = computed(() => [...new Set(items.value.flatMap((i) => (i.contributors || []).map((c) => c.dept)).filter(Boolean))].sort());
const words = computed(() => q.value.trim().toLowerCase().split(/\s+/).filter(Boolean));
// sort (the filter button): A–Z, Z–A or latest added
const SORTS = [{ id: 'az', label: 'A–Z' }, { id: 'za', label: 'Z–A' }, { id: 'latest', label: 'Latest added' }];
const sortBy = ref('latest');
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
// "last added": when it was added (older entries without a date: their first contributor, else last change)
const addedAt = (e) => e.createdAt || (e.contributors || []).map((c) => c.at).filter(Boolean).sort()[0] || e.statusAt || e.updatedAt || '';
const sortFn = (by) => (by === 'az' ? byName : by === 'za' ? (a, b) => byName(b, a) : (a, b) => String(addedAt(b)).localeCompare(String(addedAt(a))));
const shown = computed(() => [...shownRaw.value].sort(sortFn(sortBy.value)));
const shownRaw = computed(() => items.value.filter((i) => (!fDept.value || (i.contributors || []).some((c) => c.dept === fDept.value))
  && words.value.every((w) => `${i.name} ${(i.aliases || []).join(' ')} ${i.pic} ${statusOf(i.status).label} ${reasonLabel(i.reason)} ${i.reasonNote} ${(i.contributors || []).map((c) => `${c.name} ${c.dept}`).join(' ')} ${i.searchText || ''}`.toLowerCase().includes(w))));
// on the site only: your partners (as PIC) whose status someone else changed
const mine = (i) => !!user.value.name && i.pic?.toLowerCase() === user.value.name.trim().toLowerCase();
const changedForMe = (i) => mine(i) && i.statusBy && i.statusBy.toLowerCase() !== user.value.name.trim().toLowerCase() && (seen.value[i.id] || '') < i.statusAt;
const myChanges = computed(() => items.value.filter(changedForMe));
function openItem(i) { if (changedForMe(i)) seen.value = { ...seen.value, [i.id]: i.statusAt }; openId.value = i.id; }
// how many said no, and how many we shouldn't approach (the reasons are notes now, read on each partner)
const rejections = computed(() => ['rejected', 'dna'].map((k) => [k, items.value.filter((i) => i.status === k).length]).filter(([, n]) => n));

/* ---------- a new partner: straight into a canvas, the name typed at the top ---------- */
const newOpen = ref(false); const newStart = ref('');
function startNew() { newStart.value = q.value.trim(); newOpen.value = true; }
async function created(id) { newOpen.value = false; await load(); openId.value = id; }
const ago = (iso) => { const d = (Date.now() - Date.parse(iso)) / 86400e3; return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 31 ? `${Math.floor(d)} days ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
onMounted(() => { const m = location.hash.match(/^#mr=(\w+)/); if (m) openId.value = m[1]; });
</script>

<template>
  <div class="mr-view">
  <div class="card mr-dash" id="mrDash">
    <h2>Market Research</h2>
    <p class="sub">Check here before approaching a partner. Add it (a name is enough) so others know it’s taken.</p>
    <div v-if="err" class="msg err">{{ err }}</div>
    <div v-if="myChanges.length" class="mr-mine" id="mrMine" role="status">
      <b>{{ myChanges.length }} of your partners changed status:</b>
      <button v-for="i in myChanges" :key="i.id" type="button" class="link-btn" @click="openItem(i)">{{ i.name }} → {{ statusOf(i.status).label }} ({{ i.statusBy }})</button>
    </div>

    <div class="mr-bar">
      <input v-model="q" id="mrSearch" placeholder="Search partners, programs, notes, people…" @keydown.enter="!shown.length && q.trim() && startNew()">
      <FilterMenu id="mrFilterBtn" panel-id="mrFilterPanel">
        <b class="fp-lab">Sort by</b>
        <div class="seg" id="mrSort"><button v-for="o in SORTS" :key="o.id" type="button" :class="{ on: sortBy === o.id }" :data-sort="o.id" @click="sortBy = o.id">{{ o.label }}</button></div>
      </FilterMenu>
      <makara-refresh icon class="mk-icon mr-refresh" title="Refresh" id="mrListRefresh" :loading="busy" @click="load">Refresh</makara-refresh>
      <button type="button" class="btn" id="mrNew" @click="startNew">+ New research</button>
    </div>

    <div class="mr-filters">
      <label class="check"><input v-model="showArchived" type="checkbox" id="mrShowArchived"> Archived ({{ archivedCount }})</label>
      <span v-if="rejections.length" class="mr-rejstats" id="mrRejectStats"><span v-for="[k, n] in rejections" :key="k" class="mr-rejstat" :class="k" :style="{ '--c': statusOf(k).color }" :title="`${n} ${statusOf(k).label.toLowerCase()}`">
        <svg v-if="k === 'dna'" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.8 5.8l12.4 12.4" /></svg>
        <svg v-else viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></svg>
        <span>{{ statusOf(k).label }}</span> <b>{{ n }}</b></span></span>
    </div>

    <p v-if="!busy && !shown.length" class="hint">{{ items.length ? 'No partner matches.' : 'No partners yet. Add the first one.' }}</p>
    <ul class="mr-grid" id="mrList">
      <li v-for="i in shown" :key="i.id" class="mr-tile" :class="{ changed: changedForMe(i), stale: isStale(i) }" :data-name="i.name" :data-id="i.id" :style="{ '--c': statusOf(i.status).color }" tabindex="0"
        :title="`${i.name}: ${statusOf(i.status).label}${i.pic ? ` · PIC ${i.pic}` : ''}${isStale(i) ? ' · no update in 60 days' : ''}`" @click="openItem(i)" @keydown.enter="openItem(i)">
        <b class="mr-tile-name">{{ i.name }}</b>
        <span class="mr-pill"><template v-if="i.status === 'dna'">⚠ </template>{{ statusOf(i.status).label }}</span>
        <span v-if="i.warning" class="mr-tile-warn" :title="`Heads-up: ${i.warning}`">⚠ heads-up</span>
      </li>
    </ul>
  </div>
  <Teleport to="body"><MrBoard v-if="openId" :id="openId" @close="openId = ''; load()" @changed="load" /><MrNew v-if="newOpen" :start="newStart" @close="newOpen = false" @created="created" @open="(id) => { newOpen = false; openId = id; }" /></Teleport>
  </div>
</template>

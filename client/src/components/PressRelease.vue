<script setup>
// Press release requests: media slots (national's, synergy with AIESEC in Indonesia, or someone's own), drafts in tabs
// (each written on our letterhead and sent as a Google Doc + a row in national's Press Release Request tab), and our requests.
import { provide, ref, shallowRef, watch } from 'vue';
import { api } from '../api.js';
import { user, userForServer, isDeveloper } from '../store.js';
import LogoTools from '../partners/LogoTools.vue';
import DraftTabs from './DraftTabs.vue';
import PrWriter from './PrWriter.vue';
import StatusBadge from './StatusBadge.vue';

const props = defineProps({ active: Boolean });
const slots = ref([]); const slotLog = ref([]); const contact = ref(null); const err = ref('');
const requests = ref(null); const reqErr = ref('');
async function loadSlots() { try { const r = await api('/press-release/slots'); slots.value = r.slots; contact.value = r.contact; slotLog.value = r.log || []; } catch (e) { err.value = e.message; } }
async function loadRequests() { try { const r = await api('/press-release/requests'); requests.value = r.items || []; reqErr.value = r.error || ''; } catch (e) { reqErr.value = e.message; } }
let done = false;
watch(() => props.active, (a) => { if (a && !done) { done = true; loadSlots(); loadRequests(); } }, { immediate: true });

// add a slot (the person adding it is its PIC; developers can add national ones)
const ns = ref({ media: '', type: 'Press Release', deadline: '', note: '', picLine: user.value.line || '', national: false, quota: { kind: 'unlimited', n: 1 } });
const addMsg = ref(null); const addOpen = ref(false);
// one form for adding a slot and for editing one (anyone can edit a slot's details)
const editId = ref('');
const blankSlot = () => ({ media: '', type: 'Press Release', deadline: '', note: '', picName: '', picLine: user.value.line || '', national: false, quota: { kind: 'unlimited', n: 1 } });
function editSlot(s) {
  editId.value = s.id; addMsg.value = null; addOpen.value = true;
  ns.value = { media: s.media, type: s.type, deadline: s.deadline || '', note: s.note || '', picName: s.picName || '', picLine: s.picLine || '', picWa: s.picWa || '', national: !!s.national, quota: { kind: s.quota?.kind || 'unlimited', n: s.quota?.n || 1 } };
}
function toggleAdd() { if (addOpen.value && !editId.value) { addOpen.value = false; return; } editId.value = ''; ns.value = blankSlot(); addMsg.value = null; addOpen.value = true; }
async function addSlot() {
  addMsg.value = null;
  try {
    if (editId.value) { await api(`/press-release/slots/${editId.value}`, { method: 'PUT', body: { ...ns.value, user: userForServer() } }); addMsg.value = { ok: true, text: 'Slot saved.' }; editId.value = ''; addOpen.value = false; }
    else { await api('/press-release/slots', { body: { ...ns.value, user: userForServer() } }); ns.value = blankSlot(); addMsg.value = { ok: true, text: 'Slot added.' }; }
    loadSlots();
  }
  catch (e) { addMsg.value = { ok: false, text: e.message }; }
}
const quotaText = (q) => (!q || q.kind === 'unlimited' ? 'Unlimited' : q.kind === 'month' ? `${q.n}× a month` : `${q.n}× in total`);
const useText = (s) => (s.quota?.kind === 'unlimited' || !s.quota ? '' : s.full ? (s.quota.kind === 'month' ? 'Full this month' : 'Used up') : `${s.used} of ${s.quota.n} used${s.quota.kind === 'month' ? ' this month' : ''}`);
// a slot's logo: anyone can set or change it
const logoTick = ref(0);
async function setLogo(s, e) {
  const file = e.target.files?.[0]; e.target.value = '';
  if (file) await uploadLogo(s, file, file.name);
}
// the background remover, for a slot's logo
const bgFor = ref(null);
async function useCleaned({ blob }) { const s = bgFor.value; bgFor.value = null; if (s && blob) await uploadLogo(s, blob, `${s.media}.png`); }
async function uploadLogo(s, file, name) {
  const fd = new FormData(); fd.append('file', file, name);
  try { await api(`/press-release/slots/${s.id}/logo?by=${encodeURIComponent(user.value.name || '')}`, { method: 'PUT', body: fd }); logoTick.value++; loadSlots(); } catch (x) { err.value = x.message; }
}
// a slot in the last month before its "open until" date
const ending = (s) => { if (!s.deadline) return false; const left = (Date.parse(`${s.deadline}T23:59:59+07:00`) - Date.now()) / 864e5; return left >= 0 && left <= 31; };
const canRemove = (s) => isDeveloper.value || (!s.national && s.createdBy?.toLowerCase() === String(user.value.name).toLowerCase());
async function removeSlot(s) {
  if (!confirm(`Remove the ${s.media} slot?`)) return;
  try { await api(`/press-release/slots/${s.id}?by=${encodeURIComponent(user.value.name)}`, { method: 'DELETE' }); loadSlots(); } catch (e) { err.value = e.message; }
}

const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const idDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
// the draft in the open tab: picking a slot here sets its slot
const current = shallowRef(null);
const pickSlot = (s) => { if (current.value && !s.full) current.value.slotId = s.id; };
provide('pr', { slots, contact, current, reload: () => { loadSlots(); loadRequests(); } });
const STATUS_CLASS = (x) => (/published|finished/i.test(`${x.update} ${x.status}`) ? 'done' : /reject|decline/i.test(`${x.update} ${x.status}`) ? 'bad' : /revision/i.test(`${x.update} ${x.status}`) ? 'rev' : 'wait');
</script>


<template>
  <div id="pressRelease">
    <div class="card" data-sec="pr-slots">
      <h2>Media slots</h2>
      <p class="sub">Pick a slot to request. National slots are our synergy with AIESEC in Indonesia: national checks the release and coordinates with the media. Other slots belong to whoever added them; contact them.</p>
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="pr-slots">
        <label v-for="s in slots" :key="s.id" class="pr-slot" :class="{ on: current?.slotId === s.id, national: s.national, full: s.full, ending: ending(s) }" :data-slot="s.media">
          <input type="radio" name="prSlot" :value="s.id" :checked="current?.slotId === s.id" class="sr-only" :disabled="s.full" @change="pickSlot(s)">
          <div class="rr-ribbon pr-ribbon" :class="s.quota?.kind || 'unlimited'"><span>{{ quotaText(s.quota) }}</span></div>
          <span class="pr-logo" :title="s.logoV ? 'Change the logo' : 'Add a logo'" @click.stop>
            <label class="pr-logo-pick"><img v-if="s.logoV" :src="`/api/press-release/slots/${s.id}/logo?v=${s.logoV}`" :alt="s.media"><span v-else class="pr-logo-add">+ logo</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="setLogo(s, $event)"></label>
            <button type="button" class="pr-wand" title="Background remover: clean up a logo for this slot" @click.prevent="bgFor = s">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 20 15 9M14 4v2M19 9h2M17.5 5.5 19 4M17.5 12.5 19 14M10 5.5 8.5 4" /><path d="m13 7 4 4" /></svg></button></span>
          <b class="pr-media">{{ s.media }}</b>
          <span v-if="s.national" class="nat-badge" title="A national slot, through AIESEC in Indonesia"><span class="nat-l"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>National</span><span class="nat-r">AIDN</span></span>
          <dl class="pr-meta">
            <div><dt><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>Type</dt><dd>{{ s.type }}</dd></div>
            <div><dt><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>PIC</dt><dd class="pr-pic">{{ s.national ? `Kak ${contact?.name || 'Kikur'}` : s.picName }}</dd></div>
            <div v-if="!s.national && s.picLine" class="pr-line-row"><dt /><dd><span class="pr-line">LINE: {{ s.picLine }}</span></dd></div>
            <div v-if="s.deadline"><dt><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>Until</dt><dd :class="{ 'bad-t': ending(s) }">{{ idDate(s.deadline) }}<span v-if="ending(s)" class="pr-last">Contract ends soon</span></dd></div>
          </dl>
          <span v-if="useText(s)" class="pr-use" :class="{ full: s.full }">{{ useText(s) }}</span>
          <span v-if="s.note && !/^National media partner/i.test(s.note)" class="hint pr-note">{{ s.note }}</span>
          <span class="pr-tools"><button type="button" class="pr-edit" title="Edit this slot" @click.prevent="editSlot(s)"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg></button>
            <button v-if="canRemove(s)" type="button" class="x pr-x" title="Remove this slot" @click.prevent="removeSlot(s)">×</button></span>
        </label>
        <button type="button" class="pr-slot-add" id="prAddTile" :class="{ on: addOpen }" @click="toggleAdd"><span class="pr-plus">{{ addOpen && !editId ? '−' : '+' }}</span><b>{{ addOpen && !editId ? 'Close' : 'Add a media slot' }}</b></button>
      </div>
      <div v-if="addOpen" class="pr-add" id="prAdd">
        <h3 class="list-title">{{ editId ? `Edit ${ns.media || 'slot'}` : 'New media slot' }}</h3>
        <div class="grid3" style="margin-top:10px">
          <div><label>Media <span class="req">*</span></label><input v-model="ns.media" id="prSlotMedia" placeholder="Kompasiana"></div>
          <div><label>Type</label><select v-model="ns.type"><option>Press Release</option><option>Article</option></select></div>
          <div><label>How often</label><div class="pr-quota"><select v-model="ns.quota.kind" id="prSlotQuota"><option value="unlimited">Unlimited</option><option value="month">… times a month</option><option value="total">… times in total</option></select>
            <input v-if="ns.quota.kind !== 'unlimited'" v-model.number="ns.quota.n" type="number" min="1" max="99" id="prSlotQuotaN" aria-label="How many times"></div></div>
          <div><label>Open until <span class="opt">(optional)</span></label><input v-model="ns.deadline" type="date" id="prSlotUntil"></div>
          <div v-if="editId && !ns.national"><label>PIC</label><input v-model="ns.picName" id="prSlotPic"></div>
          <div><label>{{ editId ? 'PIC’s LINE ID' : 'Your LINE ID' }} <span class="req">*</span> <span v-if="!editId" class="opt">(you’re the PIC)</span></label><input v-model="ns.picLine" id="prSlotLine" :disabled="ns.national"></div>
          <div><label>{{ editId ? 'PIC’s WhatsApp' : 'Your WhatsApp' }} <span class="opt">(optional)</span></label><input v-model="ns.picWa" id="prSlotWa" inputmode="tel" :disabled="ns.national" placeholder="0812…"></div>
          <div class="s2"><label>Note <span class="opt">(optional)</span></label><input v-model="ns.note" placeholder="e.g. 2 slots a month, Indonesian only"></div>
        </div>
        <label v-if="isDeveloper" class="check"><input v-model="ns.national" type="checkbox" id="prSlotNational"> National slot (PIC: national)</label>
        <div v-if="addMsg" class="msg" :class="addMsg.ok ? 'ok' : 'err'">{{ addMsg.text }}</div>
        <div class="actions"><button type="button" class="btn small" id="prSlotAdd" @click="addSlot">{{ editId ? 'Save changes' : 'Add slot' }}</button>
          <button v-if="editId" type="button" class="btn ghost small" @click="editId = ''; addOpen = false">Cancel</button></div>
      </div>
      <div class="history-quiet" id="prSlotHistory">
        <h3 class="list-title">Changes</h3>
        <p v-if="!slotLog.length" class="hint">No changes recorded yet.</p>
        <ul v-else class="history-list" :class="{ fades: slotLog.length > 4 }">
          <li v-for="(h, i) in slotLog" :key="i"><b>{{ h.by }}</b><span v-if="h.dev" class="pill dev">dev</span>
            <span class="hist-what">{{ h.text }}</span><span class="hint">{{ fmtWhen(h.at) }}</span></li>
        </ul>
      </div>
    </div>

    <DraftTabs kind="pr" :comp="PrWriter" storage-key="prDraft" label="press release" :active="active" />
    <Teleport to="body">
      <div v-if="bgFor" class="overlay cmp-overlay" @click.self="bgFor = null">
        <div class="card cmp-dialog pr-bg-dialog" id="prBgDialog" role="dialog" aria-modal="true" aria-label="Background remover">
          <button type="button" class="cmp-x" aria-label="Close" title="Close" @click="bgFor = null">×</button>
          <h2>Logo for {{ bgFor.media }}</h2><p class="sub">Upload a logo, take its background off, then use it for this slot.</p>
          <LogoTools :targets="[{ id: 'slot', label: 'Slot logo' }]" @use="useCleaned" />
        </div></div>
    </Teleport>
    <div class="card" data-sec="pr-requests">
      <div class="tr-head"><h2>Our requests at national</h2><button type="button" class="btn ghost small" @click="loadRequests">Refresh</button></div>
      <div v-if="reqErr" class="msg err">{{ reqErr }}</div>
      <div v-else-if="requests && !requests.length" class="hint">None yet.</div>
      <div class="pr-reqs">
      <div v-for="x in requests || []" :key="x.row" class="tr-card pr-req" :class="STATUS_CLASS(x)">
        <div class="tr-board">
        <div class="pr-req-main">
          <StatusBadge :tone="{ done: 'ok', rev: 'warn', wait: 'info', bad: 'bad' }[STATUS_CLASS(x)]" :label="x.update || x.status || 'Waiting'" />
          <b class="tr-title">{{ x.type || 'Request' }} on {{ x.platform || '—' }}</b>
          <div class="pr-req-meta">
            <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>Asked {{ x.date }}</span>
            <span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>Due {{ x.deadline }}</span>
            <span v-if="x.published" class="ok-t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8" /></svg>Published {{ x.published }}</span>
            <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>{{ x.email }}</span>
          </div>
          <p v-if="x.note" class="tr-note">National: {{ x.note }}</p>
        </div>
        <div class="pr-req-links">
          <a v-if="x.docLink" :href="x.docLink" target="_blank" rel="noopener" class="pr-link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>Doc</a>
          <a v-if="x.pubUrl" :href="x.pubUrl" target="_blank" rel="noopener" class="pr-link live"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>See it live ↗</a>
        </div>
        </div>
      </div>
      </div>
    </div>
  </div>
</template>

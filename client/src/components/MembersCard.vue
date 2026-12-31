<script setup>
import MkRefresh from './MkRefresh.vue';
// Developers: the term's member list and member keys (v1.41).
// Add everyone, make each person's key (shown once: send it to them), then switch member keys on: the site password
// stops working and everyone signs in with their own key. Chrome offers to save it, so they type it only once.
import { computed, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, config } from '../store.js';
import { DEPARTMENTS, DEFAULT_FUNCTIONALS } from '@shared/logic.js';
const props = defineProps({ active: Boolean });
const data = ref(null); const err = ref(''); const msg = ref(''); const busy = ref(false);
const text = ref(''); const filter = ref('all'); const q = ref('');
const editing = ref(null); const form = ref({});
// adding one person: each detail in its own box
const blank = () => ({ nickname: '', fullName: '', email: '', dept: '', func: '' });
const nw = ref(blank());
const addOne = () => run(() => api('/members', { body: nw.value }), () => { const n = nw.value.nickname; nw.value = blank(); return `${n} is on the list.`; });
const funcs = computed(() => config.functionals || DEFAULT_FUNCTIONALS);
async function load() { try { data.value = await api('/members'); err.value = ''; } catch (e) { err.value = e.message; } }
watch(() => props.active, (on) => on && load(), { immediate: true });
async function run(fn, done) {
  busy.value = true; err.value = ''; msg.value = '';
  try { const out = await fn(); data.value = out; if (done) msg.value = done(out); } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
const importList = () => run(() => api('/members/import', { body: { text: text.value } }), (o) => {
  text.value = '';
  return `Added ${o.added}, updated ${o.updated}.${o.skipped.length ? ` Skipped ${o.skipped.length}: ${o.skipped.join('; ')}` : ''}`;
});
const approve = (m) => run(() => api(`/members/${m.id}/approve`, { method: 'POST' }), (o) => `${m.nickname} is approved${o.mailed ? ' (e-mailed)' : ''}.`);
const reset = (m) => { if (confirm(`Turn ${m.nickname}'s key off? They're signed out and can't sign in until you make a new key.`)) run(() => api(`/members/${m.id}/reset`, { method: 'POST' }), () => `${m.nickname}’s key is off.`); };
// a new key: shown once (only its fingerprint is kept), then gone
const shownKey = ref(null); const copied = ref(false);
// making a key asks what they may see first: ERBD member (everything) or Non-ERBD member (no contact details
// anywhere, except in Market Research)
const askAccess = ref(null); const accessPick = ref('erbd');
function makeKey(m) { askAccess.value = m.id; accessPick.value = m.access || 'erbd'; }
function confirmKey(m) {
  if (m.hasKey && !confirm(`Make a new key for ${m.nickname}? Their old key stops working and they're signed out everywhere.`)) return;
  copied.value = false; askAccess.value = null;
  run(() => api(`/members/${m.id}/key`, { method: 'POST', body: { access: accessPick.value } }), (o) => { shownKey.value = { nickname: o.nickname, key: o.key, access: accessPick.value }; return ''; });
}
const ACCESS = { erbd: 'ERBD member', other: 'Non-ERBD member' };
const setAccess = (m, a) => { if (a !== (m.access || 'erbd') && confirm(`Make ${m.nickname} a${a === 'other' ? ' Non-ERBD member? They stop seeing contact details everywhere except Market Research.' : 'n ERBD member? They can see contact details again.'}`)) run(() => api(`/members/${m.id}/access`, { method: 'PUT', body: { access: a } }), () => `${m.nickname} is now ${a === 'other' ? 'a Non-ERBD member' : 'an ERBD member'}.`); };
async function copyKey() { try { await navigator.clipboard.writeText(shownKey.value.key); copied.value = true; } catch { window.prompt('Copy this key:', shownKey.value.key); } }
const keyMessage = computed(() => (shownKey.value ? `Hi ${shownKey.value.nickname}! Your ERBD Site key: ${shownKey.value.key}\nType it on the sign-in page once and let Chrome save it. Keep it to yourself.` : ''));
async function copyMessage() { try { await navigator.clipboard.writeText(keyMessage.value); copied.value = true; } catch { window.prompt('Copy this message:', keyMessage.value); } }
const remove = (m) => { if (confirm(m.status === 'pending' ? `Reject ${m.nickname}?` : `Remove ${m.nickname} from the list?`)) run(() => api(`/members/${m.id}`, { method: 'DELETE' }), () => `${m.nickname} ${m.status === 'pending' ? 'rejected' : 'removed'}.`); };
function openEdit(m) { editing.value = m ? m.id : 'new'; form.value = m ? { nickname: m.nickname, fullName: m.fullName, email: m.email, dept: m.dept, func: m.func } : { nickname: '', fullName: '', email: '', dept: '', func: '' }; }
const saveEdit = () => run(() => (editing.value === 'new' ? api('/members', { body: form.value }) : api(`/members/${editing.value}`, { method: 'PUT', body: form.value })), () => { editing.value = null; return 'Saved.'; });
const toggle = () => {
  const on = !data.value.on;
  if (on && !confirm('Turn member keys on? The site password stops working: everyone, you included, signs in with their own key. Make sure people without a key get theirs.')) return;
  run(() => api('/members/switch', { method: 'PUT', body: { on, me: user.value.name } }), () => (on ? 'Member keys are on.' : 'Member keys are off: the site password and a nickname work again.'));
};
const counts = computed(() => { const l = data.value?.list || []; return { all: l.length, active: l.filter((m) => m.status === 'active').length, listed: l.filter((m) => m.status === 'listed').length, pending: l.filter((m) => m.status === 'pending').length }; });
const shown = computed(() => (data.value?.list || []).filter((m) => (filter.value === 'all' || m.status === filter.value)
  && (!q.value.trim() || `${m.nickname} ${m.fullName} ${m.email} ${m.dept} ${m.func}`.toLowerCase().includes(q.value.trim().toLowerCase())))
  .sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0) || a.nickname.localeCompare(b.nickname)));
const STATUS = { active: 'Has a key', listed: 'No key yet', pending: 'Waiting for approval' };
const meListed = computed(() => (data.value?.list || []).some((m) => m.nickname.toLowerCase() === user.value.name.trim().toLowerCase() && m.hasKey));
const ago = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '');
</script>
<template>
  <div class="card" id="membersCard">
    <div class="tr-head"><h2>Members &amp; keys</h2><MkRefresh :run="load" /></div>
    <p class="sub">With member keys on, everyone signs in with <b>their own key</b> (no site password), so nobody can act under someone else’s name.
      Make each person’s key here and send it to them: it shows <b>once</b>. Chrome offers to save it, so they type it only once. A sign-in lasts 3 months; 3 wrong keys lock that device for 15 minutes.</p>
    <div v-if="err" class="msg err" id="membersErr">{{ err }}</div>
    <div v-if="msg" class="msg ok" id="membersMsg">{{ msg }}</div>
    <template v-if="data">
      <div class="mem-switch">
        <label class="switch"><input type="checkbox" id="pinsSwitch" :checked="data.on" :disabled="busy" @click.prevent="toggle"><span class="track" />
          {{ data.on ? 'Member keys are on' : 'Member keys are off (site password + nickname)' }}</label>
        <p v-if="!data.on && !meListed" class="hint" id="meNotListed">Make your own key ({{ user.name || 'your nickname' }}) before turning member keys on.</p>
      </div>
      <div v-if="shownKey" class="mem-newkey" id="memNewKey" role="status">
        <div><b>{{ shownKey.nickname }}’s key</b> <span class="hint">(shown only now: copy it before you close this)</span></div>
        <code id="memKeyValue">{{ shownKey.key }}</code>
        <div class="actions"><button type="button" class="btn small" id="memKeyCopy" @click="copyKey">Copy key</button>
          <button type="button" class="btn ghost small" id="memKeyCopyMsg" @click="copyMessage">Copy as a message</button>
          <button type="button" class="btn ghost small" id="memKeyClose" @click="shownKey = null">Done</button>
          <span v-if="copied" class="hint">Copied.</span></div>
      </div>

      <h3 class="list-title">Add the term’s members</h3>
      <p class="hint">Someone already on the list (same nickname or e-mail) is updated, not added twice.</p>
      <form class="mem-add" id="memberAdd" @submit.prevent="addOne">
        <div><label>Nickname</label><input v-model="nw.nickname" id="addNick" maxlength="40" placeholder="Ben"></div>
        <div><label>Full name</label><input v-model="nw.fullName" id="addFull" maxlength="80" placeholder="Benintya Farrel Armaya"></div>
        <div><label>Gmail</label><input v-model="nw.email" id="addEmail" type="email" maxlength="120" placeholder="ben@gmail.com"></div>
        <div><label>Department</label><select v-model="nw.dept" id="addDept"><option value="" disabled>Choose…</option><option v-for="d in DEPARTMENTS" :key="d">{{ d }}</option></select></div>
        <div><label>Functional</label><select v-model="nw.func" id="addFunc"><option value="">—</option><option v-for="f in funcs" :key="f">{{ f }}</option></select></div>
        <button type="submit" class="btn small" id="memberAddBtn" :disabled="busy || !nw.nickname.trim() || !nw.fullName.trim() || !nw.email.trim() || !nw.dept">Add</button>
      </form>
      <details class="mem-paste">
        <summary>Paste many people at once (from a spreadsheet)</summary>
        <p class="hint">One person per line: <b>nickname, full name, e-mail, department, functional</b>. Departments: {{ DEPARTMENTS.join(', ') }}.</p>
        <textarea v-model="text" id="memberImport" rows="4" placeholder="Ben, Benintya Farrel Armaya, ben@gmail.com, ER, External Relations & Marketing"></textarea>
        <div class="actions"><button type="button" class="btn small" id="memberImportBtn" :disabled="busy || !text.trim()" @click="importList">Add to the list</button></div>
      </details>

      <div v-if="editing" class="mem-edit" id="memberEdit">
        <div class="grid">
          <div><label>Nickname</label><input v-model="form.nickname" id="memNick" maxlength="40"></div>
          <div><label>Full name</label><input v-model="form.fullName" id="memFull" maxlength="80"></div>
          <div><label>E-mail</label><input v-model="form.email" id="memEmail" type="email" maxlength="120"></div>
          <div><label>Department</label><select v-model="form.dept" id="memDept"><option value="" disabled>Choose…</option><option v-for="d in DEPARTMENTS" :key="d">{{ d }}</option></select></div>
          <div><label>Functional</label><select v-model="form.func" id="memFunc"><option value="">—</option><option v-for="f in funcs" :key="f">{{ f }}</option></select></div>
        </div>
        <div class="actions"><button type="button" class="btn small" id="memSave" :disabled="busy" @click="saveEdit">Save</button><button type="button" class="btn ghost small" @click="editing = null">Cancel</button></div>
      </div>

      <div class="mem-tools">
        <div class="seg" id="memFilter">
          <button v-for="k in ['all', 'listed', 'active', ...(counts.pending ? ['pending'] : [])]" :key="k" type="button" :class="{ on: filter === k }" :data-f="k" @click="filter = k">
            {{ { all: 'All', pending: 'Waiting', listed: 'No key yet', active: 'Has a key' }[k] }} <span class="hint">{{ counts[k] }}</span></button>
        </div>
        <input v-model="q" id="memSearch" placeholder="Search name, e-mail, functional…">
      </div>
      <p v-if="!shown.length" class="hint">{{ data.list.length ? 'No one matches.' : 'No one on the list yet.' }}</p>
      <ul class="mem-list" id="memList">
        <li v-for="m in shown" :key="m.id" class="mem-row" :class="m.status" :data-nick="m.nickname">
          <div class="mem-who"><b>{{ m.nickname }}</b> <span class="hint">{{ m.fullName }}</span>
            <div class="hint">{{ m.email }} · {{ m.dept }}{{ m.func ? ` · ${m.func}` : '' }}</div></div>
          <div class="mem-actions">
            <button v-if="m.hasKey" type="button" class="pill mem-access" :class="m.access === 'other' ? 'other' : 'erbd'" :title="m.access === 'other' ? 'Non-ERBD member: no contact details (click to make them an ERBD member)' : 'ERBD member: sees contact details (click to make them a Non-ERBD member)'" :disabled="busy" @click="setAccess(m, m.access === 'other' ? 'erbd' : 'other')">{{ m.access === 'other' ? 'Non-ERBD' : 'ERBD' }}</button>
            <span class="pill mem-status" :class="m.hasKey ? 'active' : m.status" :title="m.hasKey ? `Key made ${ago(m.keyAt)}${m.lastSignIn ? ` · last sign-in ${ago(m.lastSignIn)}` : ''}` : ''">{{ m.hasKey ? 'Has a key' : STATUS[m.status] }}</span>
            <button v-if="m.status === 'pending'" type="button" class="btn small mem-approve" :disabled="busy" @click="approve(m)">Approve</button>
            <button v-if="m.status !== 'pending'" type="button" class="btn small mem-key" :class="{ ghost: m.hasKey }" :disabled="busy" @click="makeKey(m)">{{ m.hasKey ? 'New key' : 'Make key' }}</button>
            <button v-if="m.hasKey" type="button" class="btn ghost small mem-reset" :disabled="busy" @click="reset(m)">Turn off</button>
            <button type="button" class="btn ghost small mem-edit" :disabled="busy" @click="openEdit(m)">Edit</button>
            <button type="button" class="btn ghost small danger mem-remove" :disabled="busy" @click="remove(m)">{{ m.status === 'pending' ? 'Reject' : 'Remove' }}</button>
          </div>
          <div v-if="askAccess === m.id" class="mem-access-ask" :id="`memAccess_${m.nickname}`">
            <b>What can {{ m.nickname }} see?</b>
            <div class="seg"><button v-for="(l, k) in ACCESS" :key="k" type="button" :class="{ on: accessPick === k }" :data-access="k" @click="accessPick = k">{{ l }}</button></div>
            <span class="hint">{{ accessPick === 'other' ? 'No contact details anywhere (partners, speakers, documents), except in Market Research.' : 'Everything, including contact details.' }}</span>
            <div class="actions"><button type="button" class="btn small mem-key-go" :disabled="busy" @click="confirmKey(m)">{{ m.hasKey ? 'Make a new key' : 'Make the key' }}</button><button type="button" class="btn ghost small" @click="askAccess = null">Cancel</button></div>
          </div>
        </li>
      </ul>
      <p class="hint">Support request e-mails also go to everyone here whose functional is Network Maintenance, Public Relations, Outreach or Strategic Business Growth.</p>
    </template>
  </div>
</template>

<script setup>
// The two site-wide switches, floating in the developer panel above the changes and Exit developer mode:
// Development mode (for you: nothing is sent anywhere) and Maintenance (for everyone: only developers can sign in).
import { onMounted, ref } from 'vue';
import { api } from '../api.js';
import { auth, setDevMode } from '../store.js';

const toLocal = (iso) => { const d = new Date(iso || ''); if (Number.isNaN(+d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const on = ref(false); const until = ref(''); const msg = ref(null); const busy = ref(false); const open = ref(false);
async function load() { try { const d = await api('/maintenance'); on.value = !!d.on; until.value = toLocal(d.until); } catch (e) { msg.value = { ok: false, text: e.message }; } }
onMounted(load);
async function save(next) {
  if (next && !confirm('Put ERBD Site under maintenance? Everyone except developers is signed out and can’t sign in until you switch it off.')) return;
  busy.value = true;
  try {
    const d = await api('/maintenance', { method: 'PUT', body: { on: next, until: until.value ? new Date(until.value).toISOString() : '' } });
    on.value = d.on; msg.value = { ok: true, text: d.on ? 'Under maintenance: only developers can sign in.' : 'Maintenance is over: everyone can sign in again.' };
    setTimeout(() => { msg.value = null; }, 4000);
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
</script>

<template>
  <div class="dd-modes" id="devModes">
    <div class="dd-mode">
      <span class="dd-mode-l"><b>Development mode</b><span class="hint">{{ auth.devMode ? 'On: nothing is sent, for you only' : 'Off: integrations live' }}</span></span>
      <label class="switch small" :title="auth.devModeLocked ? 'Locked by the server’s DEV_MODE setting' : ''"><input type="checkbox" id="devSwitch" :checked="auth.devMode" :disabled="auth.devModeLocked" @change="setDevMode($event.target.checked)"><span class="track" /></label>
    </div>
    <div class="dd-mode" id="maintCard">
      <span class="dd-mode-l"><b>Maintenance</b><span class="hint">{{ on ? 'On: only developers can sign in' : 'Off: everyone can sign in' }}
        · <button type="button" class="linkish" id="maintMore" :aria-expanded="open" @click="open = !open">{{ open ? 'hide' : 'until…' }}</button></span></span>
      <label class="switch small"><input type="checkbox" id="maintSwitch" :checked="on" :disabled="busy" @click.prevent="save(!on)"><span class="track" /></label>
    </div>
    <div v-if="open" class="dd-until"><label for="maintUntil">Under maintenance until <span class="opt">(optional, shown on the sign-in screen)</span></label><input v-model="until" type="datetime-local" id="maintUntil"></div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="maintMsg">{{ msg.text }}</div>
  </div>
</template>

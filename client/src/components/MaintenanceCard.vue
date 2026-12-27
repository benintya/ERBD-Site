<script setup>
// Developers: put the site under maintenance. While it's on, only developers can sign in or stay signed in; everyone
// else sees "Sorry! For your better experience, ERBD Site is under maintenance until …" on the sign-in screen.
import { ref, watch } from 'vue';
import { api } from '../api.js';
const props = defineProps({ active: Boolean });
// the box holds local time; the server gets the exact moment (ISO), so the message shows the right WIB time
const toLocal = (iso) => { const d = new Date(iso || ''); if (Number.isNaN(+d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const on = ref(false); const until = ref(''); const msg = ref(null); const busy = ref(false);
async function load() { try { const d = await api('/maintenance'); on.value = !!d.on; until.value = toLocal(d.until); } catch (e) { msg.value = { ok: false, text: e.message }; } }
watch(() => props.active, (a) => a && load(), { immediate: true });
async function save(next) {
  if (next && !confirm('Put ERBD Site under maintenance? Everyone except developers is signed out and can’t sign in until you switch it off.')) return;
  busy.value = true;
  try { const d = await api('/maintenance', { method: 'PUT', body: { on: next, until: until.value ? new Date(until.value).toISOString() : '' } }); on.value = d.on; msg.value = { ok: true, text: d.on ? 'Under maintenance: only developers can sign in.' : 'Maintenance is over: everyone can sign in again.' }; }
  catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
</script>
<template>
  <div class="card" id="maintCard">
    <h2>Maintenance</h2>
    <p class="sub">While it’s on, members can’t sign in (and are signed out). They see: “Sorry! For your better experience, ERBD Site is under maintenance until …”. Developers still get in with the developer key.</p>
    <div class="maint-row">
      <div><label for="maintUntil">Until <span class="opt">(optional)</span></label><input v-model="until" type="datetime-local" id="maintUntil"></div>
      <label class="switch"><input type="checkbox" id="maintSwitch" :checked="on" :disabled="busy" @click.prevent="save(!on)"><span class="track" /> {{ on ? 'Under maintenance' : 'Off' }}</label>
    </div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="maintMsg">{{ msg.text }}</div>
  </div>
</template>

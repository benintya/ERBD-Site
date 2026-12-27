<script setup>
// Developers: the Instagram account whose tagged posts show as potential media appearances (MedApp).
import { ref, watch } from 'vue';
import { api } from '../api.js';
import { config } from '../store.js';
const props = defineProps({ active: Boolean });
const f = ref({ handle: '', userId: '', token: '' }); const has = ref(false); const msg = ref(null);
async function load() { try { const d = await api('/instagram/settings'); f.value = { handle: d.handle, userId: d.userId, token: '' }; has.value = d.hasToken; } catch (e) { msg.value = { ok: false, text: e.message }; } }
watch(() => props.active, (on) => on && load(), { immediate: true });
async function save(clearToken = false) {
  try { const d = await api('/instagram/settings', { method: 'PUT', body: { ...f.value, clearToken } }); has.value = d.hasToken; f.value.token = ''; msg.value = { ok: true, text: 'Saved.' }; }
  catch (e) { msg.value = { ok: false, text: e.message }; }
}
async function setShow(on) {
  try { const d = await api('/instagram/show', { method: 'PUT', body: { show: on } }); config.igMentionsShow = d.show; msg.value = { ok: true, text: d.show ? 'MedApp shows potential media appearances (below the leaderboard).' : 'Hidden in MedApp.' }; }
  catch (e) { msg.value = { ok: false, text: e.message }; }
}
</script>
<template>
  <div class="card" id="igSettings">
    <h2>Instagram (potential media appearances)</h2>
    <p class="sub">MedApp shows the latest posts that tag this account, through Instagram’s official Graph API. The account must be a Business or Creator account linked to a Facebook Page; make an app in Meta for Developers with <b>instagram_basic</b>, get the account’s IG user ID and a long-lived access token (it expires after about 60 days; paste a new one then). The token is never shown again or sent to visitors.</p>
    <label class="check ig-show"><input type="checkbox" id="igShow" :checked="!!config.igMentionsShow" @change="setShow($event.target.checked)"> Show potential media appearances in MedApp <span class="opt">(below the leaderboard; hidden for now)</span></label>
    <div class="grid3">
      <div><label>Account</label><input v-model="f.handle" id="igHandle" placeholder="besignificant.ui"></div>
      <div><label>IG user ID</label><input v-model="f.userId" id="igUserId" placeholder="17841400000000000"></div>
      <div><label>Access token <span class="opt">{{ has ? '(saved; paste to replace)' : '' }}</span></label><input v-model="f.token" id="igToken" type="password" autocomplete="off" placeholder="EAAG…"></div>
    </div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>
    <div class="actions"><button type="button" class="btn small" id="igSave" @click="save()">Save</button>
      <button v-if="has" type="button" class="btn ghost small" @click="save(true)">Remove the token</button></div>
  </div>
</template>

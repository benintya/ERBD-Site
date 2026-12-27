<script setup>
// Developers: who gets the e-mail when someone asks a team for support, what the e-mail says, and the ToR template.
import { computed, ref, watch } from 'vue';
import { api } from '../api.js';
import { ASSIGNEES, MAIL_KEYS, fillMail } from '@shared/support.js';
const props = defineProps({ active: Boolean });
const KEYS = ASSIGNEES.map((a) => a[0]);
const team = ref(Object.fromEntries(KEYS.map((k) => [k, []]))); const msg = ref(null); const saving = ref(false);
const mail = ref({ subject: '', body: '' }); const mailDefault = ref(null); const mailMsg = ref(null);
const tpl = ref(null); const tplLink = ref(''); const tplFile = ref(null); const tplMsg = ref(null);
async function load() {
  try {
    const d = await api('/support');
    team.value = Object.fromEntries(KEYS.map((k) => [k, [...(d.teamFull?.[k] || [])]]));
    if (d.mail) mail.value = { ...d.mail }; mailDefault.value = d.mailDefault || null;
    tpl.value = d.template; tplLink.value = d.template?.link || '';
  } catch (e) { msg.value = { ok: false, text: e.message }; }
}
watch(() => props.active, (on) => on && load(), { immediate: true });
async function save() {
  saving.value = true; msg.value = null;
  try { team.value = await api('/support/team', { method: 'PUT', body: team.value }); msg.value = { ok: true, text: 'Saved.' }; }
  catch (e) { msg.value = { ok: false, text: e.message }; } finally { saving.value = false; }
}
async function saveMail(reset = false) {
  mailMsg.value = null;
  try { mail.value = await api('/support/mail', { method: 'PUT', body: reset ? { reset: true } : mail.value }); mailMsg.value = { ok: true, text: reset ? 'Back to the default.' : 'Saved.' }; }
  catch (e) { mailMsg.value = { ok: false, text: e.message }; }
}
async function saveTpl(removeFile = false) {
  tplMsg.value = null;
  try {
    const fd = new FormData(); fd.append('link', tplLink.value.trim()); if (removeFile) fd.append('removeFile', '1'); if (tplFile.value) fd.append('file', tplFile.value, tplFile.value.name);
    tpl.value = (await api('/support/template', { method: 'POST', body: fd })).template; tplFile.value = null;
    tplMsg.value = { ok: true, text: 'Saved.' };
  } catch (e) { tplMsg.value = { ok: false, text: e.message }; }
}
const braces = (k) => `{${k}}`;
const sample = { to: 'Ana', from: 'Ben', contact: 'LINE: ben.er', dept: 'OC LeadSeries', brief: 'transportation for 12 people from FT UI, Depok to Kebun Raya Bogor', type: 'transportation', neededBy: '10 January 2027', partner: 'Teh Botol Sosro', details: 'People: 12\nFrom: FT UI, Depok\nTo: Kebun Raya Bogor', notes: '', tor: 'https://docs.google.com/document/d/…', link: location.origin };
const preview = computed(() => `${fillMail(mail.value.subject, sample)}\n\n${fillMail(mail.value.body, sample)}`);
</script>
<template>
  <div class="card" id="supportTeam">
    <h2>Support requests</h2>
    <p class="sub">When a functional or OC asks for support, everyone on the chosen teams gets an e-mail (through the Google web app).
      People on the member list with that functional are included by themselves (marked “member list”); add anyone else here.</p>
    <div class="grid">
      <div v-for="[k, dpt, l] in ASSIGNEES" :key="k"><label>({{ dpt }}) {{ l }}</label>
        <template v-for="(m, i) in team[k]" :key="i">
          <div v-if="m.fromList" class="st-row st-listed" :data-k="k"><span class="st-name">{{ m.name }}</span><span class="hint">{{ m.email }}</span><span class="pill" title="From Settings → Members (their functional)">member list</span></div>
          <div v-else class="st-row"><input v-model="m.name" placeholder="Name" :id="`st_${k}_${i}_n`"><input v-model="m.email" type="email" placeholder="name@aiesec.net" :id="`st_${k}_${i}_e`">
            <button type="button" class="x" title="Remove" @click="team[k].splice(i, 1)">×</button></div>
        </template>
        <p v-if="!team[k].some((m) => m.fromList)" class="hint st-auto">Members whose functional is {{ l }} show up here by themselves once they’re in Members &amp; personal PINs.</p>
        <button type="button" class="btn ghost small" :id="`st_add_${k}`" @click="team[k].push({ name: '', email: '' })">+ Add someone</button></div>
    </div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>
    <div class="actions"><button type="button" class="btn small" id="stSave" :disabled="saving" @click="save">{{ saving ? 'Saving…' : 'Save the teams' }}</button></div>

    <h3 class="st-h">The e-mail</h3>
    <p class="hint">Use <code v-for="k in MAIL_KEYS" :key="k" class="st-key" v-text="braces(k)" />. A line whose placeholders are all empty is left out.</p>
    <div class="grid">
      <div class="full"><label>Subject</label><input v-model="mail.subject" id="stMailSubject"></div>
      <div><label>Body</label><textarea v-model="mail.body" rows="12" id="stMailBody" /></div>
      <div><label>Preview</label><pre class="st-preview" id="stMailPreview">{{ preview }}</pre></div>
    </div>
    <div v-if="mailMsg" class="msg" :class="mailMsg.ok ? 'ok' : 'err'">{{ mailMsg.text }}</div>
    <div class="actions"><button type="button" class="btn ghost small" @click="saveMail(true)">Reset to default</button><button type="button" class="btn small" id="stMailSave" @click="saveMail()">Save the e-mail</button></div>

    <h3 class="st-h">ToR template</h3>
    <p class="hint">Shown with “See a template” next to the ToR upload. Upload a PDF or Word file, give a link, or both. With a Support folder set, the file is also put in Drive.</p>
    <div class="grid">
      <div><label>File</label><label class="sup-file"><input type="file" class="sr-only" id="stTplFile" accept=".pdf,.doc,.docx" @change="tplFile = $event.target.files?.[0] || null"><span>{{ tplFile ? tplFile.name : tpl?.file ? `${tpl.name} (click to replace)` : 'Upload the template (PDF or Word)' }}</span></label>
        <button v-if="tpl?.file" type="button" class="btn ghost small" @click="saveTpl(true)">Remove the file</button></div>
      <div><label>Link <span class="opt">(optional)</span></label><input v-model="tplLink" id="stTplLink" placeholder="https://docs.google.com/document/d/…"></div>
    </div>
    <div v-if="tplMsg" class="msg" :class="tplMsg.ok ? 'ok' : 'err'">{{ tplMsg.text }}</div>
    <div class="actions"><button type="button" class="btn small" id="stTplSave" @click="saveTpl()">Save the template</button></div>
  </div>
</template>

<script setup>
// Developers: after the partnership. Survey links (ER, BD, speaker), the ready messages, each quarter's newsletter
// (Feb–Apr, May–Jul, Aug–Oct, Nov–Jan), the Drive folders and ESSM's tab names.
import { ref, watch, computed } from 'vue';
import { api } from '../api.js';
import { loadConfig } from '../partners/postexp.js';
import FileDrop from '../partners/FileDrop.vue';
const props = defineProps({ active: Boolean });
const d = ref(null); const msg = ref(null); const busy = ref(false);
const nlUrl = ref(''); const nlQuarter = ref('');
async function load() { try { d.value = await api('/postexp/settings'); nlQuarter.value = d.value.quarter.key; } catch (e) { msg.value = { ok: false, text: e.message }; } }
watch(() => props.active, (a) => a && !d.value && load(), { immediate: true });
// the quarter picked here is the one everyone uses (messages, reminders, SnD checklist) until it's changed again
async function useQuarter(key) {
  try {
    const r = await api('/postexp/settings', { method: 'PUT', body: { ...d.value, nlQuarter: key } });
    d.value = { ...d.value, ...r, quarter: r.nlQuarter ? { key: r.nlQuarter, label: qLabel(r.nlQuarter) } : d.value.calendarQuarter };
    nlQuarter.value = d.value.quarter.key; loadConfig();
    msg.value = { ok: true, text: key ? `Everyone now uses the ${qLabel(key)} newsletter.` : `Back to the calendar: ${d.value.calendarQuarter.label}.` };
  } catch (e) { msg.value = { ok: false, text: e.message }; }
}
const quarters = computed(() => { if (!d.value) return []; const y = Number(d.value.quarter.key.slice(0, 4)); return [y - 1, y, y + 1].flatMap((yy) => [1, 2, 3, 4].map((q) => `${yy}-Q${q}`)); });
const qLabel = (k) => { const y = Number(k.slice(0, 4)), q = Number(k.slice(-1)); return `Q${q} ${['Feb–Apr', 'May–Jul', 'Aug–Oct', 'Nov–Jan'][q - 1]} ${y}${q === 4 ? `/${String(y + 1).slice(2)}` : ''}`; };
async function save() {
  busy.value = true; msg.value = null;
  try { d.value = { ...(await api('/postexp/settings', { method: 'PUT', body: d.value })), quarter: d.value.quarter }; msg.value = { ok: true, text: 'Saved.' }; loadConfig(); }
  catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
async function saveNlLink() {
  try { await api('/postexp/newsletter', { body: { url: nlUrl.value, quarter: nlQuarter.value } }); await load(); loadConfig(); msg.value = { ok: true, text: `${qLabel(nlQuarter.value)} newsletter saved.` }; }
  catch (e) { msg.value = { ok: false, text: e.message }; }
}
async function afterUpload(url) { if (url) { await load(); loadConfig(); msg.value = { ok: true, text: `${qLabel(nlQuarter.value)} newsletter saved in Drive.` }; } }
const TABS = [['speakerTab', 'Speakers Database'], ['erSurveyTab', 'ER post-partnership survey'], ['bdSurveyTab', 'BD post-partnership survey'], ['speakerSurveyTab', 'Speaker survey'], ['erXpTab', 'ER During & Post-Experience'], ['bdXpTab', 'BD During & Post-Experience']];
</script>
<template>
  <div class="card" id="postexpCard">
    <h2>After the partnership</h2>
    <p class="sub">Survey links and the ready messages for SnD &amp; finished partners and speakers, each quarter’s newsletter, and where ESSM keeps these.</p>
    <template v-if="d">
      <h3 class="list-title">Survey links</h3>
      <div class="grid3">
        <div><label>ER partners</label><input v-model="d.links.er" id="pxLinkEr"></div>
        <div><label>BD partners</label><input v-model="d.links.bd" id="pxLinkBd"></div>
        <div><label>Speakers</label><input v-model="d.links.speaker" id="pxLinkSp"></div>
      </div>
      <h3 class="list-title">Newsletter <span class="hint" id="pxNlNow">(everyone uses: {{ d.quarter.label }})</span></h3>
      <p class="hint">The quarter you pick here is the one used in the messages, reminders and the SnD checklist, until you pick another.
        <button v-if="d.nlQuarter" type="button" class="linkish" id="pxNlCalendar" @click="useQuarter('')">Follow the calendar ({{ d.calendarQuarter?.label }})</button></p>
      <div class="grid">
        <div><label>Quarter</label><select v-model="nlQuarter" id="pxNlQuarter" @change="useQuarter(nlQuarter)"><option v-for="k in quarters" :key="k" :value="k">{{ qLabel(k) }}{{ d.newsletters[k] ? ' ✓' : '' }}</option></select></div>
        <div><label>The newsletter (PDF)</label>
          <FileDrop v-model="nlUrl" endpoint="/postexp/newsletter" :fields="{ quarter: nlQuarter }" input-id="pxNl" placeholder="…or paste its link" @update:model-value="afterUpload" />
          <button type="button" class="btn ghost small" id="pxNlLink" :disabled="!nlUrl" @click="saveNlLink">Save this link</button></div>
      </div>
      <ul class="px-nl"><li v-for="(v, k) in d.newsletters" :key="k"><b>{{ qLabel(k) }}</b> · <a :href="v.url" target="_blank" rel="noopener">open</a> <span class="hint">by {{ v.by }}</span></li></ul>
      <h3 class="list-title">Ready messages</h3>
      <p class="hint">{time} becomes pagi / siang / sore / malam; {title} Bapak / Ibu / Kak; also {name}, {partner}, {link}, {event}, {quarter}, {sender}.</p>
      <label>Post-partnership survey</label><textarea v-model="d.templates.survey" id="pxTplSurvey" rows="5" />
      <label>Speaker survey</label><textarea v-model="d.templates.speaker" id="pxTplSpeaker" rows="5" />
      <label>Newsletter</label><textarea v-model="d.templates.newsletter" id="pxTplNl" rows="5" />
      <h3 class="list-title">Drive folders</h3>
      <div class="grid">
        <div><label>Speaker files (MoM briefing, speaker LoA)</label><input v-model="d.speakerFolder" id="pxSpFolder"></div>
        <div><label>SnD proofs (when a partner has no contract file to sit next to)</label><input v-model="d.sndFolder" id="pxSndFolder"></div>
      </div>
      <h3 class="list-title">ESSM tabs</h3>
      <div class="grid3"><div v-for="[k, l] in TABS" :key="k"><label>{{ l }}</label><input v-model="d[k]" :id="`px_${k}`"></div></div>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="pxMsg">{{ msg.text }}</div>
      <div class="actions"><button type="button" class="btn" id="pxSave" :disabled="busy" @click="save">Save</button></div>
    </template>
    <div v-else-if="msg" class="msg err">{{ msg.text }}</div>
  </div>
</template>

<script>
// one form for both parts of this card (the required setup, and the spreadsheets & folders)
import { ref as sharedRef } from 'vue';
const sharedInfo = sharedRef(null);
const sharedForm = sharedRef(null);
</script>
<script setup>
import DriveTree from './DriveTree.vue';
// Developers: back up the Partner Database to a Google Sheet (site → sheet). Setting changes wait in the floating panel.
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, isPending, appliedTick, cancelTick } from '../devChanges.js';

const props = defineProps({ part: { type: String, default: 'setup' } }); // 'setup' (web app) or 'sheets'
const info = sharedInfo;
const KEYS = ['scriptUrl', 'sheetUrl', 'essmUrl', 'essmTab', 'essmBdTab', 'synergyUrl', 'synergyTab', 'designTab', 'driveFolder', 'loaFolder', 'ewaFolder', 'icxFolder', 'bdFolder', 'briefFolder', 'infoblastUrl', 'prFolder', 'nmFolder', 'orFolder', 'jaFolder', 'lsFolder', 'gvsFolder', 'gvwFolder', 'exrepUrl', 'exrepTab', 'proofFolder', 'supportFolder', 'mrFolder', 'medappUrl', 'medappTab', 'prTab', 'collabTab'];
// the functional and project folders, in the order shown
const FN_FOLDERS = [['prFolder', 'PR', 'Public Relations'], ['nmFolder', 'NM', 'Network Maintenance'], ['orFolder', 'OR', 'Outreach'],
  ['bdFolder', 'SBG', 'Strategic Business Growth'], ['ewaFolder', 'EwA', 'Partnership (EwA)'], ['icxFolder', 'iCX', 'Partnership (iCX)']];
const PJ_FOLDERS = [['jaFolder', 'Join AIESEC', 'Communications'], ['lsFolder', 'LeadSeries', 'Outreach'], ['gvsFolder', 'Global Village summer', 'Feb–Jul'], ['gvwFolder', 'Global Village winter', 'Aug–Jan']];
if (!sharedForm.value) sharedForm.value = Object.fromEntries(KEYS.map((k) => [k, '']));
const form = sharedForm;
const ping = ref(null);
const busy = ref(false);
const err = ref('');
const copied = ref(false);
const showScript = ref(false);
const copiedManifest = ref(false);

async function load() {
  try {
    info.value = await api('/sheet-sync'); err.value = '';
    if (!isPending('sheetSync')) form.value = Object.fromEntries(KEYS.map((k) => [k, info.value[k] || '']));
  }
  catch (e) { err.value = e.message; }
}
onMounted(load);
watch([appliedTick, cancelTick], load);
watch(form, (f) => {
  if (!info.value) return;
  const n = KEYS.filter((k) => (f[k] || '').trim() !== (info.value[k] || '')).length;
  if (n) queue({ key: 'sheetSync', kind: 'sheetSync', label: 'Google connection settings', count: n, payload: Object.fromEntries(KEYS.map((k) => [k, (f[k] || '').trim()])) });
  else unstage('sheetSync');
}, { deep: true });

async function syncNow() {
  busy.value = true; err.value = '';
  try { info.value = await api('/sheet-sync/run', { method: 'POST' }); } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
// how many e-mails the Google account can still send today (Apps Script's daily quota)
const quota = ref(null); const remind = ref(null);
const mailSet = ref({ mailOn: true, postMail: true }); const postRun = ref(null);
async function loadMail() { try { mailSet.value = await api('/mail-settings'); } catch { /* not a developer */ } }
async function saveMail(b) { mailSet.value = { ...mailSet.value, busy: true }; try { mailSet.value = await api('/mail-settings', { method: 'PUT', body: b }); } catch { mailSet.value = { ...mailSet.value, busy: false }; } }
async function sendPost() { postRun.value = { busy: true }; try { postRun.value = await api('/postexp/reminders', { method: 'POST', body: {} }); } catch (e) { postRun.value = { error: e.message }; } }
loadMail();
async function loadQuota() {
  quota.value = { busy: true };
  try { quota.value = await api('/google/quota'); } catch (e) { quota.value = { remaining: null, reason: e.message }; }
}
watch(() => info.value?.scriptUrl, (u) => { if (u) loadQuota(); }, { immediate: true });
// green above two thirds, yellow above one third, red below
const quotaLevel = computed(() => { const q = quota.value; if (!q || q.remaining == null) return ''; const f = q.remaining / (q.max || 100); return f > 2 / 3 ? 'good' : f > 1 / 3 ? 'mid' : 'bad'; });
const now = ref(Date.now()); setInterval(() => { now.value = Date.now(); }, 60000);
const resetText = computed(() => {
  const q = quota.value; if (!q || q.remaining == null) return '';
  if (!q.resetAt) return q.remaining >= (q.max || 100) ? 'Full' : 'Refills within 24 hours';
  const m = Math.max(0, Math.round((Date.parse(q.resetAt) - now.value) / 60000));
  return m <= 0 ? 'Refilling now' : `Resets in about ${Math.floor(m / 60)} h ${m % 60} min`;
});
async function sendReminders() {
  remind.value = { busy: true };
  try { remind.value = await api('/physmar/reminders', { method: 'POST' }); loadQuota(); } catch (e) { remind.value = { error: e.message }; }
}
async function testConnection() {
  ping.value = { busy: true };
  try { ping.value = await api('/sheet-sync/ping', { method: 'POST' }); } catch (e) { ping.value = { ok: false, error: e.message }; }
}
async function copyScript() {
  try { await navigator.clipboard.writeText(info.value.script); copied.value = true; setTimeout(() => (copied.value = false), 2000); }
  catch { showScript.value = true; }
}
async function copyManifest() {
  try { await navigator.clipboard.writeText(info.value.manifest); copiedManifest.value = true; setTimeout(() => (copiedManifest.value = false), 2000); }
  catch { window.prompt('Copy this into appsscript.json:', info.value.manifest); }
}
const st = computed(() => info.value?.status);
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<template>
  <div v-if="props.part === 'setup'" class="card" id="sheetSync">
    <h2>Google connection <span class="req-tag">Required setup</span></h2>
    <p class="sub">One Apps Script, deployed from the ER Google account, does the Google work: the Partner Database backup (tabs “Partners” and “Contacts”,
      overwritten on every change), feedback emails, LoA drafts and Content Briefs in Drive, ESSM rows and IG content requests.</p>
    <div v-if="st" class="sync-status" :class="st.ok ? 'ok' : 'bad'" id="syncStatus">
      <template v-if="st.ok">Last synced {{ when(st.at) }} · {{ st.count }} partner{{ st.count === 1 ? '' : 's' }}</template>
      <template v-else>Last sync failed ({{ when(st.at) }}): {{ st.error }}</template>
    </div>
    <div v-else-if="info && !info.scriptUrl" class="sync-status" id="syncStatus">Not set up yet.</div>

    <ol v-if="info" class="steps">
      <li><b>Open the spreadsheet</b>, then <b>Extensions → Apps Script</b>.
        <div class="actions" style="margin-top:8px"><a class="btn ghost small" :href="form.sheetUrl || info.sheetUrl" target="_blank" rel="noopener">Open spreadsheet ↗</a></div></li>
      <li><b>Replace the code with this script</b> and save. It holds this site’s secret key, so keep it in that sheet only.
        <div class="actions" style="margin-top:8px">
          <button type="button" class="btn small" id="copyScript" @click="copyScript">{{ copied ? 'Copied ✓' : 'Copy script' }}</button>
          <button type="button" class="btn ghost small" @click="showScript = !showScript">{{ showScript ? 'Hide script' : 'Show script' }}</button>
        </div>
        <pre v-if="showScript" class="script-box">{{ info.script }}</pre></li>
      <li><b>Set the permissions.</b> Project Settings (⚙) → tick <b>Show “appsscript.json” manifest file in editor</b>.
        Back in the editor, open <b>appsscript.json</b>, replace everything with this and save.
        <div class="actions" style="margin-top:8px">
          <button type="button" class="btn small" id="copyManifest" @click="copyManifest">{{ copiedManifest ? 'Copied ✓' : 'Copy manifest' }}</button>
        </div></li>
      <li><b>Allow it.</b> In the function menu at the top (next to ▶ Run) pick <b>authorize</b> and press <b>Run</b>.
        On Google’s screen tick <b>Select all</b> → Continue. The log should end with “Sheets, Drive and email all OK”.</li>
      <li><b>Deploy → New deployment</b>, type <b>Web app</b>, execute as <b>Me</b>, who has access <b>Anyone</b>. Copy the web app URL.
        <span class="hint">Already deployed? Deploy → Manage deployments → ✏️ → Version: <b>New version</b> → Deploy (same URL).</span></li>
      <li><b>Paste the web app URL here</b> and apply. The first backup runs right away.
        <div class="url-rows" style="margin-top:8px">
          <div class="url-row c1"><div><label>Web app URL</label><input v-model="form.scriptUrl" id="syncScriptUrl" placeholder="https://script.google.com/macros/s/…/exec"></div></div>
          <div class="url-row c1"><div><label>Backup spreadsheet</label><input v-model="form.sheetUrl" id="syncSheetUrl"></div></div>
        </div>
        <div v-if="isPending('sheetSync')" class="pending-note">Waiting in the panel at the bottom right.</div></li>
    </ol>
    <div v-if="err" class="msg err" id="syncError">{{ err }}</div>
    <div class="actions" style="margin-top:10px">
      <button v-if="info?.scriptUrl" type="button" class="btn ghost small" id="syncNow" :disabled="busy" @click="syncNow">{{ busy ? 'Syncing…' : 'Back up now' }}</button>
      <button v-if="info?.scriptUrl" type="button" class="btn ghost small" id="testGoogle" @click="testConnection">Test connection</button>
      <span v-if="ping?.busy" class="hint">Testing…</span>
      <span v-else-if="ping?.ok && ping.version === ping.expected" class="hint ok-text" id="pingResult">Connected{{ ping.account ? ' as ' + ping.account : '' }} (script version {{ ping.version }})</span>
      <span v-else-if="ping?.ok" class="hint err-text" id="pingResult">Connected, but the script is out of date: copy it again and deploy a new version.</span>
      <span v-else-if="ping" class="hint err-text" id="pingResult">{{ /Unknown action/.test(ping.error) ? 'The script is out of date: copy it again and deploy a new version.' : ping.error }}</span>
    </div>
    <div v-if="info?.scriptUrl" class="quota-box" id="mailQuota">
      <div class="quota-head"><b>E-mails left today</b>
        <span v-if="quota?.busy" class="hint">Checking…</span>
        <span v-else-if="quota && quota.remaining !== null" class="quota-num" :class="quotaLevel" id="quotaLeft">{{ quota.remaining }}<small>/{{ quota.max || 100 }}</small></span>
        <span v-if="quota && quota.remaining !== null" class="hint" id="quotaReset">{{ resetText }}</span>
        <span v-else-if="quota" class="hint err-text" id="quotaLeft">{{ quota.reason }}</span>
        <button type="button" class="btn ghost small" id="quotaRefresh" @click="loadQuota">Refresh</button></div>
      <p class="hint">Google lets this account send about 100 e-mails a day on a free Gmail account (about 1,500 on Google Workspace), counting each recipient; used ones come back over the next 24 hours.
        Bookings, support requests, approvals and feedback always send. The 3-day reminders and post-partnership e-mails only go out while more than {{ quota?.reserve || 20 }} are left; otherwise they show on the site only.
        When the limit is hit, whoever books or asks sees “ERBD Site just hit its e-mail limit for today… please contact the person directly”.</p>
      <div class="mail-switches" id="mailSwitches">
        <label class="switch"><input type="checkbox" id="mailOn" :checked="mailSet.mailOn" :disabled="mailSet.busy" @change="saveMail({ mailOn: $event.target.checked })"><span class="track" /> Send e-mails <span class="hint">(on by default: bookings, requests, approvals, reminders)</span></label>
        <label class="switch"><input type="checkbox" id="postMailOn" :checked="mailSet.postMail" :disabled="mailSet.busy || !mailSet.mailOn" @change="saveMail({ postMail: $event.target.checked })"><span class="track" /> E-mail the PIC when it’s time to send the survey &amp; newsletter <span class="hint">(every morning, 08:00 WIB)</span></label>
      </div>
      <div class="actions mail-actions">
        <button type="button" class="btn small" id="sendPostReminders" :disabled="postRun?.busy || !mailSet.mailOn" @click="sendPost">Send today’s post-partnership e-mails now</button>
        <button type="button" class="btn small" id="sendReminders" :disabled="remind?.busy" @click="sendReminders">Send today’s 3-day reminders now</button>
        <span v-if="remind?.busy" class="hint">Sending…</span>
        <span v-else-if="remind?.error" class="hint err-text">{{ remind.error }}</span>
        <span v-else-if="remind" class="hint" id="remindResult">{{ remind.due ? `${remind.due} booking${remind.due === 1 ? '' : 's'} in 3 days: ${remind.mailed} e-mailed, ${remind.siteOnly} on the site only.` : 'No bookings 3 days from now (or they were already reminded).' }}</span>
        <span v-if="postRun?.busy" class="hint">Sending…</span><span v-else-if="postRun?.error" class="hint err-text">{{ postRun.error }}</span>
        <span v-else-if="postRun" class="hint" id="postRunOut">{{ postRun.skipped || `${postRun.due} due · ${postRun.mailed} e-mailed · ${postRun.siteOnly || 0} on the site only` }}</span></div>
    </div>
  </div>
  <div v-if="props.part === 'sheets'" class="card" id="sheetLinks">
    <h2>Spreadsheets &amp; folders</h2>
    <p class="sub">Where the site reads and writes, through the web app above. Changes wait in the panel at the bottom right.</p>
    <div class="url-rows" style="margin-top:8px">
          <div class="url-row c3"><div><label>ESSM spreadsheet</label><input v-model="form.essmUrl" id="syncEssmUrl"></div>
            <div><label>ESSM tab: ER groups</label><input v-model="form.essmTab" id="syncEssmTab"></div>
            <div><label>ESSM tab: BD groups</label><input v-model="form.essmBdTab" id="syncEssmBdTab"></div></div>
          <div class="url-row c3"><div><label>Marketing synergy spreadsheet</label><input v-model="form.synergyUrl" id="syncSynergyUrl"></div>
            <div><label>Tab: content request (IG Feed)</label><input v-model="form.designTab" id="syncDesignTab"></div>
            <div><label>Tab: IG Story &amp; Feed requests</label><input v-model="form.synergyTab" id="syncSynergyTab"></div></div>
          <div class="url-row c2"><div><label>Content Brief folder (briefs as Google Docs)</label><input v-model="form.briefFolder" id="syncBriefFolder" placeholder="https://drive.google.com/drive/folders/…"></div>
            <div><label>Drive folder name (backups)</label><input v-model="form.driveFolder" id="syncDrive"></div></div>
          <div class="url-row c1"><div><label>Infoblasting Tracker (BC Book; tabs named like “DECEMBER 26”)</label><input v-model="form.infoblastUrl" id="syncInfoblastUrl" placeholder="https://docs.google.com/spreadsheets/d/…"></div></div>
          <h4 class="url-head">Trackers</h4>
          <div class="url-row c2"><div><label>ExRep tracker (national)</label><input v-model="form.exrepUrl" id="syncExrepUrl"></div>
            <div><label>Our tab</label><input v-model="form.exrepTab" id="syncExrepTab"></div></div>
          <div class="url-row c3"><div><label>MedApp tracker (national)</label><input v-model="form.medappUrl" id="syncMedappUrl"></div>
            <div><label>Our tab</label><input v-model="form.medappTab" id="syncMedappTab"></div>
            <div><label>Press release requests tab</label><input v-model="form.prTab" id="syncPrTab"></div></div>
          <div class="url-row c2"><div><label>Proof photos folder <span class="opt">(ExRep / MedApp uploads)</span></label><input v-model="form.proofFolder" id="syncProofFolder" placeholder="https://drive.google.com/drive/folders/…"></div>
            <div><label>Support requests folder <span class="opt">(terms of reference)</span></label><input v-model="form.supportFolder" id="syncSupportFolder" placeholder="https://drive.google.com/drive/folders/…"></div>
            <div><label>Market Research folder <span class="opt">(pictures on the boards)</span></label><input v-model="form.mrFolder" id="syncMrFolder" placeholder="https://drive.google.com/drive/folders/…"></div></div>
          <div class="url-row c1"><div><label>Collabs: ESSM tab <span class="opt">(in the ESSM spreadsheet above)</span></label><input v-model="form.collabTab" id="syncCollabTab"></div></div>
          <h4 class="url-head">Where files go in Drive</h4>
          <p class="hint url-note">ERBD Site makes the folders inside the ones you set below. A letter goes to the folder of the department it’s numbered under.</p>
          <DriveTree />
          <h4 class="url-head">Functional folders</h4>
          <p class="hint url-note">LoA drafts and MoMs go to <b>TEMPLATE</b> as Google Docs; PDFs to <b>FEB-JUL / AUG-JAN › Q1–Q2 Signed … › AIESEC in UI x Partner</b>. The site makes these folders.</p>
          <div class="url-cards">
            <div v-for="[k, abbr, name] in FN_FOLDERS" :key="k" class="url-card"><b>{{ abbr }}</b><span class="hint">{{ name }}</span>
              <input v-model="form[k]" :id="`sync_${k}`" placeholder="https://drive.google.com/drive/folders/…"></div>
          </div>
          <h4 class="url-head">Project folders</h4>
          <p class="hint url-note">One folder per project (not split by semester): TEMPLATE and AIESEC in UI x Partner inside.</p>
          <div class="url-cards c4">
            <div v-for="[k, name, sub] in PJ_FOLDERS" :key="k" class="url-card"><b>{{ name }}</b><span class="hint">{{ sub }}</span>
              <input v-model="form[k]" :id="`sync_${k}`" placeholder="https://drive.google.com/drive/folders/…"></div>
          </div>
          <div class="url-row c1"><div><label>Everyone else <span class="opt">(their department’s folder above, else this one; by quarter)</span></label><input v-model="form.loaFolder" id="syncLoaFolder" placeholder="https://drive.google.com/drive/folders/…"></div></div>
    </div>
    <p class="hint">The ER account needs edit access to the ESSM, marketing synergy, ExRep and MedApp sheets, and to the Drive folders above.</p>
    <div v-if="isPending('sheetSync')" class="pending-note">Waiting in the panel at the bottom right.</div>
  </div>
</template>

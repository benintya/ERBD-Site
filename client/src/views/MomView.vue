<script setup>
import CustomFields from '../custom/CustomFields.vue';
import CustomSections from '../custom/CustomSections.vue';
import { customMissing } from '../custom/state.js';
import WithPreview from '../components/WithPreview.vue';
import { momPreviewData } from '../preview/data.js';
import { ref, computed, markRaw, watch } from 'vue';
const props = defineProps({ active: Boolean, draftKey: { type: String, default: 'momDraft' } });
const emit = defineEmits(['title']);
import { missingMom, MOM_MISSING_TEXT, DEFAULT_MOM_ROLES } from '@shared/logic.js';
import { download, api } from '../api.js';
import { useLocal, user, userForServer, links, today, profileBlocks, config, partners } from '../store.js';
import StampCard from '../components/StampCard.vue';
import MomTracker from '../components/MomTracker.vue';
import BulletList from '../components/BulletList.vue';
import ExampleCarousel from '../components/ExampleCarousel.vue';
import { MOM_RESULTS } from '../examples.js';

const resultsList = ref(null);
// examples follow the partner's name; with none yet, “[Partner]” stays and has to be replaced before the download
const partnerName = () => String(f.value.partner || '').trim();
const results = computed(() => MOM_RESULTS.map((x) => ({ ...x, text: x.text.replaceAll('{Partner}', partnerName() || '[Partner]') })));
const namePlaceholder = computed(() => `AIESEC in UI x ${partnerName() || '{Partner}'} Introduction Meeting / Speaker Briefing / Alignment Meeting #1`);
const roles = computed(() => config.momRoles || DEFAULT_MOM_ROLES);
const partnerNames = computed(() => partners.value.map((p) => p.name));
// presenter and note taker can't be the same person
const roleNote = ref(-1);
function setRole(k, i) {
  if ((k === 'chairIdx' && f.value.noteIdx === i) || (k === 'noteIdx' && f.value.chairIdx === i)) { roleNote.value = i; return; }
  roleNote.value = -1; f.value[k] = i;
}

const person = (external = false) => ({ name: '', role: '', external });
const blank = {
  custom: {}, partner: '', meetingName: '', date: today(), start: '', end: '', mode: 'physical',
  building: '', room: '', platform: '', link: '',
  attendees: [person(), person(), person()], chairIdx: -1, noteIdx: -1, repIdx: -1,
  agenda: [{ topic: 'Opening', details: '' }, { topic: '', details: '' }], results: '',
};
const f = useLocal(props.draftKey, blank);
watch(() => f.value.meetingName, (n) => emit('title', String(n || '').trim()), { immediate: true });
const missing = ref([]);
const bad = (k) => missing.value.includes(k);
const attMsg = computed(() => ['attendeeRoles', 'presenter', 'noteTaker', 'presenterNote'].filter((k) => missing.value.includes(k)).map((k) => MOM_MISSING_TEXT[k]).join(' '));
const msg = ref(null);
const busy = ref(false);
const photos = ref([]); // { blob, url, name }

// Attendance is one list; external people are shown in their own section above AIESEC members.
const rows = (external) => f.value.attendees.map((a, i) => ({ a, i })).filter(({ a }) => !!a.external === external);
function addPerson(external) { f.value.attendees.push(person(external)); }
function removeAttendee(i) {
  f.value.attendees.splice(i, 1);
  for (const k of ['chairIdx', 'noteIdx', 'repIdx']) {
    if (f.value[k] === i) f.value[k] = -1; else if (f.value[k] > i) f.value[k]--;
  }
}

/* Proof of meeting: up to 6 photos/screenshots, added by picking or dropping, each removable.
   Resized to max 1600px JPEG before upload: keeps the .docx small, converts HEIC/WebP when the browser can decode it. */
const MAX_PHOTOS = 6;
const dragging = ref(false);
async function addPhotos(files) {
  for (const file of files) {
    if (photos.value.length >= MAX_PHOTOS) { msg.value = { ok: false, text: `Up to ${MAX_PHOTOS} photos per MoM.` }; break; }
    if (!file.type.startsWith('image/')) { msg.value = { ok: false, text: `${file.name} isn't an image.` }; continue; }
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; })
      .catch(() => null);
    if (!img) { URL.revokeObjectURL(url); msg.value = { ok: false, text: `Can't read ${file.name}. Use JPG or PNG.` }; continue; }
    const s = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    photos.value.push({ blob, url, name: file.name.replace(/\.[^.]+$/, '') + '.jpg', doc: markRaw({ bytes, ext: 'jpeg', w: c.width, h: c.height }) });
  }
}
function onPhotos(e) { addPhotos([...e.target.files]); e.target.value = ''; }
function onDrop(e) { dragging.value = false; addPhotos([...(e.dataTransfer?.files || [])]); }
function removePhoto(i) { URL.revokeObjectURL(photos.value[i].url); photos.value.splice(i, 1); }

/* ---------- live preview ---------- */
const focusSec = ref('');
const activeField = ref(null);
const withFlags = () => f.value.attendees.map((a, i) => ({
  ...a, chair: i === f.value.chairIdx, noteTaker: i === f.value.noteIdx, rep: i === f.value.repIdx,
}));
const buildPreview = () => { const { isExternal, ...rest } = f.value; return momPreviewData({ ...rest, attendees: withFlags() }, focusSec.value, photos.value.length > 0, activeField.value); };
const previewPhotos = computed(() => photos.value.map((p) => p.doc).filter(Boolean));
const previewDeps = computed(() => ({ f: f.value, focus: focusSec.value, active: activeField.value }));

async function generate() {
  msg.value = null;
  const gate = profileBlocks();
  if (gate) { msg.value = { ok: false, text: gate }; return; }
  missing.value = [...missingMom(f.value), ...customMissing('mom', f.value.custom)];
  if (missing.value.length) { msg.value = { ok: false, text: missing.value.map((k) => MOM_MISSING_TEXT[k]).find(Boolean) || 'Please fill in the fields marked in red.' }; return; }
  if (!photos.value.length) { msg.value = { ok: false, text: 'Attach at least one proof-of-meeting photo or screenshot.' }; return; }
  const { isExternal, ...rest } = f.value; // derived from the attendee list now
  const form = {
    ...rest,
    attendees: f.value.attendees.map((a, i) => ({
      ...a, chair: i === f.value.chairIdx, noteTaker: i === f.value.noteIdx, rep: i === f.value.repIdx,
    })),
  };
  const fd = new FormData();
  fd.append('payload', JSON.stringify({ form, user: userForServer() }));
  photos.value.forEach((p) => fd.append('photos', p.blob, p.name));
  busy.value = true;
  try {
    const name = await download('/mom', fd);
    downloaded.value = true;
    msg.value = { ok: true, text: `Downloaded "${name}". It’s being saved in Drive too; then submit it to FGL for QC (step 2).` };
    saveDrive(fd);
  } catch (e) {
    missing.value = e.missing || [];
    msg.value = { ok: false, text: e.message };
  } finally { busy.value = false; }
}
/* ---------- after the download: Drive (Google Doc for FGL + PDF), pre-filled QC form, the tracker ---------- */
const downloaded = ref(false);
const drive = ref(null); const driveBusy = ref(false); const driveErr = ref(''); const copied = ref('');
async function saveDrive(fd) {
  if (!links.value) return; // development mode: nothing is sent
  driveBusy.value = true; driveErr.value = '';
  try { const r = await api('/mom/drive', { body: fd }); drive.value = r.off ? null : r; }
  catch (e) { driveErr.value = e.message; } finally { driveBusy.value = false; }
}
async function copy(k, v) { await navigator.clipboard?.writeText(v); copied.value = k; setTimeout(() => { if (copied.value === k) copied.value = ''; }, 1500); }
const qc = ref(null); const qcBusy = ref(false);
const DEPT_NAMES = { FGL: 'Finance, Governance, and Legality', TM: 'Talent Management', ER: 'External Relations', BD: 'Business Development', MKT: 'Marketing',
  EwA: 'Engagement with AIESEC', iCX: 'Incoming Global Exchange', oGTa: 'Outgoing Global Talent', oGV: 'Outgoing Global Volunteer' };
async function openQc() {
  const w = window.open('', '_blank');
  qcBusy.value = true;
  const note = f.value.attendees[f.value.noteIdx]?.name || '';
  const title = String(f.value.meetingName || '').trim();
  const answers = { 'Note Taker': note, 'MoM Title': title, 'Meeting Title': title, 'Meeting Date': f.value.date, 'Full Name': user.value.fullName || user.value.name,
    Department: DEPT_NAMES[user.value.dept] || user.value.dept, Functional: user.value.func, 'LINE ID': user.value.line, WhatsApp: user.value.whatsapp, Partner: partnerName(), Name: user.value.fullName || user.value.name };
  try {
    qc.value = await api('/mom/qc-link', { body: { answers, docLink: drive.value?.docUrl || '' } });
    if (w) w.location = qc.value.url; else window.location.href = qc.value.url;
  } catch (e) { if (w) w.location = links.value.momForm; qc.value = { filled: [], skipped: [], error: e.message }; }
  finally { qcBusy.value = false; }
}
function reset() { if (confirm('Clear this MoM form?')) { f.value = structuredClone({ ...blank, date: today() }); photos.value = []; missing.value = []; msg.value = null; drive.value = null; qc.value = null; } }
</script>

<template>
  <WithPreview v-model:focus="focusSec" v-model:active="activeField" :template="'mom'" :build="buildPreview" :deps="previewDeps" :photos="previewPhotos">
    <div class="card" data-sec="meeting">
      <h2>Meeting</h2>
      <div class="grid">
        <div class="full"><label>Partner <span class="opt">(leave empty for an internal meeting)</span></label>
          <input data-k="partner" v-model="f.partner" list="momPartners" id="momPartner" placeholder="My Digital Academy">
          <datalist id="momPartners"><option v-for="n in partnerNames" :key="n" :value="n" /></datalist></div>
        <div class="full"><label>Meeting name <span class="req">*</span></label>
          <input data-k="meetingName" v-model="f.meetingName" :placeholder="namePlaceholder" :class="{ bad: bad('meetingName') }"></div>
        <div class="full grid3 mom-when">
          <div><label>Date <span class="req">*</span></label><input type="date" data-k="date" v-model="f.date" :class="{ bad: bad('date') }"></div>
          <div><label>Start <span class="req">*</span></label><input type="time" data-k="start" v-model="f.start" :class="{ bad: bad('start') }"></div>
          <div><label>End <span class="req">*</span></label><input type="time" data-k="end" v-model="f.end" :class="{ bad: bad('end') }"></div>
        </div>
        <div class="full"><label>Held</label>
          <div class="seg">
            <button type="button" :class="{ on: f.mode === 'physical' }" @click="f.mode = 'physical'">Offline</button>
            <button type="button" :class="{ on: f.mode === 'virtual' }" @click="f.mode = 'virtual'">Online</button>
          </div></div>
        <template v-if="f.mode === 'physical'">
          <div><label>Building <span class="req">*</span></label><input data-k="building" v-model="f.building" placeholder="Gedung Pusgiwa UI" :class="{ bad: bad('building') }"></div>
          <div><label>Room <span class="opt">(optional)</span></label><input data-k="room" v-model="f.room"></div>
        </template>
        <template v-else>
          <div><label>Platform <span class="req">*</span></label><input data-k="platform" v-model="f.platform" list="platforms" placeholder="Zoom Meeting" :class="{ bad: bad('platform') }">
            <datalist id="platforms"><option>Zoom Meeting</option><option>Google Meet</option><option>Microsoft Teams</option></datalist></div>
          <div><label>Meeting link <span class="req">*</span></label><input data-k="link" v-model="f.link" :class="{ bad: bad('link') }"></div>
        </template>
      </div>
          <CustomFields v-model="f.custom" doc="mom" sec="meeting" :missing="missing" />
    </div>

    <div class="card" data-sec="attendance">
      <h2>Attendance</h2>
      <div class="att-list att">
        <div class="att-group ext">External party</div>
        <div v-for="{ a, i } in rows(true)" :key="'e' + i" class="att-row ext-row" data-k="attendee" :data-row="i">
          <div class="att-fields">
            <div><span class="att-lbl">Name</span><input v-model="a.name" class="a-name" placeholder="Rina Pratiwi"></div>
            <div><span class="att-lbl">Position <span class="req">*</span></span><input v-model="a.role" class="a-role" placeholder="Head of Partnerships of PT Contoh" :class="{ bad: bad('attendeeRoles') && a.name && !a.role }"></div>
          </div>
          <div class="att-roles"><label class="role-tog" :class="{ on: f.repIdx === i }"><input type="radio" :checked="f.repIdx === i" @change="f.repIdx = i" class="a-rep" :aria-label="`Member representative: ${a.name || 'this person'}`"><span class="rt-dot" />Member representative</label></div>
          <button type="button" class="x" title="Remove this person" aria-label="Remove this person" @click="removeAttendee(i)">×</button>
        </div>
        <button type="button" class="btn ghost small" id="addExternal" @click="addPerson(true)">+ Add external person</button>

        <div class="att-group">AIESEC in UI</div>
        <div v-for="{ a, i } in rows(false)" :key="'a' + i" class="att-row" data-k="attendee" :data-row="i">
          <div class="att-fields">
            <div><span class="att-lbl">Name</span><input v-model="a.name" class="a-name"></div>
            <div><span class="att-lbl">Full role <span class="req">*</span></span><input v-model="a.role" list="roles" class="a-role" placeholder="Team Member of Outreach" :class="{ bad: bad('attendeeRoles') && a.name && !a.role }"></div>
          </div>
          <div class="att-roles"><label class="role-tog" :class="{ on: f.chairIdx === i }"><input type="radio" :checked="f.chairIdx === i" @change="setRole('chairIdx', i); $event.target.checked = f.chairIdx === i" class="a-chair" :aria-label="`Presenter: ${a.name || 'this person'}`"><span class="rt-dot" />Presenter</label><label class="role-tog" :class="{ on: f.noteIdx === i }"><input type="radio" :checked="f.noteIdx === i" @change="setRole('noteIdx', i); $event.target.checked = f.noteIdx === i" class="a-note" :aria-label="`Note taker: ${a.name || 'this person'}`"><span class="rt-dot" />Note taker</label><label class="role-tog" :class="{ on: f.repIdx === i }"><input type="radio" :checked="f.repIdx === i" @change="f.repIdx = i" class="a-rep" :aria-label="`Member representative: ${a.name || 'this person'}`"><span class="rt-dot" />Member representative</label></div>
          <p v-if="roleNote === i" class="hint err-hint role-note">Presenter may not have the same role of a notetaker.</p>
          <button type="button" class="x" title="Remove this person" aria-label="Remove this person" @click="removeAttendee(i)">×</button>
        </div>
        <button type="button" class="btn ghost small" id="addAiesec" @click="addPerson(false)">+ Add AIESEC member</button>
      </div>
      <div v-if="attMsg" class="msg err" id="attMsg">{{ attMsg }}</div>
      <datalist id="roles"><option v-for="r in roles" :key="r" :value="r" /></datalist>
          <CustomFields v-model="f.custom" doc="mom" sec="attendance" :missing="missing" />
    </div>

    <div class="card" data-sec="agenda">
      <h2>Meeting process</h2>
      <table class="rows agenda">
        <thead><tr><th style="width:28%">Agenda</th><th>Details</th><th /></tr></thead>
        <tbody>
          <tr v-for="(g, i) in f.agenda" :key="i" data-k="agenda" :data-row="i">
            <td><input v-model="g.topic" class="g-topic" :placeholder="i === 0 ? 'Opening' : 'Partnership benefits'"></td>
            <td class="g-det"><BulletList v-model="g.details" :placeholder="i === 0 ? 'Budi: opened the meeting and introduced both teams' : 'Rina: explained the benefit packages'" /></td>
            <td><button type="button" class="x" title="Remove agenda item" @click="f.agenda.splice(i, 1)">×</button></td>
          </tr>
        </tbody>
      </table>
      <button class="btn ghost small" @click="f.agenda.push({ topic: '', details: '' })">+ Add agenda item</button>
          <CustomFields v-model="f.custom" doc="mom" sec="agenda" :missing="missing" />
    </div>

    <div class="card" data-sec="results">
      <h2>Meeting result & proof</h2>
      <label>Conclusions <span class="req">*</span></label>
      <ExampleCarousel :items="results" title="Examples" start-open @add="resultsList.add($event.text)" />
      <p v-if="!partnerName()" class="hint">Examples say “[Partner]” until you fill in the partner above; replace it before downloading.</p>
      <BulletList ref="resultsList" data-k="results" v-model="f.results" numbered :bad="bad('results')" id="results"
        placeholder="Both parties agreed to continue the discussion and sign an LoA." />
      <label style="margin-top:12px">Proof of meeting <span class="req">*</span> <span class="opt">(screenshots or photos)</span></label>
      <div class="dropzone" :class="{ over: dragging }" data-k="photos" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
        <div class="photos">
          <figure v-for="(p, i) in photos" :key="p.url" class="photo">
            <img :src="p.url" :alt="p.name">
            <button type="button" class="photo-x" :title="`Remove ${p.name}`" @click="removePhoto(i)">×</button>
          </figure>
          <label v-if="photos.length < MAX_PHOTOS" class="photo-add" for="proof"><span>+</span>{{ photos.length ? 'Add more' : 'Add photos' }}</label>
        </div>
        <input type="file" id="proof" accept="image/*" multiple class="sr-only" @change="onPhotos">
        <div class="hint">{{ photos.length }} / {{ MAX_PHOTOS }} · drop images here</div>
      </div>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="momMsg">{{ msg.text }}</div>
      <h3 class="list-title" style="margin-top:18px">Next steps</h3>
      <ol class="steps" id="momSteps">
        <li><b>Download the MoM</b> and check it. It’s also saved in Drive: a Google Doc FGL can comment on, and a PDF in the partner’s folder.
          <div class="actions" style="margin-top:8px"><button class="btn" id="momGo" :disabled="busy" @click="generate">{{ busy ? 'Making…' : 'Download MoM (.docx)' }}</button></div>
          <div v-if="driveBusy || drive || driveErr" class="drive-row" id="momDrive">
            <span v-if="driveBusy" class="hint">Saving in Drive…</span>
            <template v-else-if="drive">
              <a :href="drive.docUrl" target="_blank" rel="noopener" class="linkish" id="momDocLink">Open the Google Doc ↗</a>
              <button type="button" class="btn ghost small" id="copyMomDoc" @click="copy('doc', drive.docUrl)">{{ copied === 'doc' ? 'Copied ✓' : 'Copy doc link' }}</button>
              <template v-if="drive.pdfUrl"><a :href="drive.pdfUrl" target="_blank" rel="noopener" class="linkish" id="momPdfLink">Open the PDF ↗</a>
                <button type="button" class="btn ghost small" @click="copy('pdf', drive.pdfUrl)">{{ copied === 'pdf' ? 'Copied ✓' : 'Copy PDF link' }}</button></template>
              <span class="hint">In {{ drive.folder }}{{ drive.pdfFolder ? ` and ${drive.pdfFolder}` : '' }}.</span>
            </template>
            <span v-else class="msg err">{{ driveErr }}</span>
          </div>
          <p v-else-if="downloaded && !links" class="off">Downloaded. Drive links are off in development mode.</p></li>
        <li><b>Submit it to FGL for QC.</b> The form opens filled in with the Google Doc link and the meeting’s details.
          <div v-if="links" class="actions" style="margin-top:8px">
            <button v-if="links.momForm" type="button" class="btn red" id="openQc" :disabled="qcBusy" @click="openQc">{{ qcBusy ? 'Preparing…' : 'Open pre-filled QC form ↗' }}</button>
          </div>
          <span v-else class="off">The QC form is off in development mode.</span>
          <p v-if="qc" class="hint" id="qcInfo">
            <template v-if="qc.filled.length">Filled in for you: {{ qc.filled.map((x) => x.question).join(', ') }}. </template>
            <template v-if="qc.skipped.length">Check these yourself: {{ qc.skipped.join(', ') }}. </template>
            <template v-if="qc.error">{{ qc.error }}</template> Then press Submit on the form.</p></li>
        <li><b>Follow it on the MoM Tracker</b> until FGL approves it.
          <template v-if="links">
            <div v-if="links.momTracker" class="actions" style="margin-top:8px"><a class="btn red" :href="links.momTracker" target="_blank" rel="noopener">Open the MoM Tracker ↗</a></div>
            <MomTracker v-if="links.momTracker" />
          </template>
          <span v-else class="off">The tracker is off in development mode.</span></li>
        <li><b>Once FGL approves it, sign it on Sign.com.</b> Upload the PDF and send it to the signers.
          <div v-if="links" class="actions" style="margin-top:8px">
            <a class="btn red" id="momSignCom" :href="links.signCom || 'https://sign.com/'" target="_blank" rel="noopener">Open Sign.com (request signatures) ↗</a>
          </div>
          <span v-else class="off">The Sign.com link is off in development mode.</span>
          <div v-if="drive" class="drive-row" id="momSignFiles">
            <span class="hint">The file to upload:</span>
            <a v-if="drive.pdfUrl" :href="drive.pdfUrl" target="_blank" rel="noopener" class="linkish">Open the PDF ↗</a>
            <button v-if="drive.pdfUrl" type="button" class="btn ghost small" @click="copy('pdf2', drive.pdfUrl)">{{ copied === 'pdf2' ? 'Copied ✓' : 'Copy PDF link' }}</button>
            <a :href="drive.docUrl" target="_blank" rel="noopener" class="linkish">Open the Google Doc ↗</a>
            <button type="button" class="btn ghost small" @click="copy('doc2', drive.docUrl)">{{ copied === 'doc2' ? 'Copied ✓' : 'Copy doc link' }}</button>
          </div>
          <StampCard prefix="mom" /></li>
      </ol>
      <div class="actions"><button class="btn ghost small" style="margin-left:auto" @click="reset">Clear form</button></div>

          <CustomFields v-model="f.custom" doc="mom" sec="results" :missing="missing" />
    </div>
    <CustomSections v-model="f.custom" doc="mom" :missing="missing" />
  </WithPreview>
</template>

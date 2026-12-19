<script setup>
import WithPreview from '../components/WithPreview.vue';
import { momPreviewData } from '../preview/data.js';
import { ref, computed, markRaw } from 'vue';
import { missingMom } from '@shared/logic.js';
import { download } from '../api.js';
import { useLocal, user, userForServer, links, today, profileBlocks } from '../store.js';
import BulletList from '../components/BulletList.vue';
import ExampleCarousel from '../components/ExampleCarousel.vue';
import { MOM_RESULTS } from '../examples.js';

const resultsList = ref(null);

const person = (external = false) => ({ name: '', role: '', external });
const blank = {
  meetingName: '', date: today(), start: '', end: '', mode: 'physical',
  building: '', room: '', platform: '', link: '',
  attendees: [person(), person(), person()], chairIdx: -1, noteIdx: -1, repIdx: -1,
  agenda: [{ topic: 'Opening', details: '' }, { topic: '', details: '' }], results: '',
};
const f = useLocal('momDraft', blank);
const missing = ref([]);
const bad = (k) => missing.value.includes(k);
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
  missing.value = missingMom(f.value);
  if (missing.value.length) { msg.value = { ok: false, text: 'Please fill in the fields marked in red.' }; return; }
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
    msg.value = { ok: true, text: `Downloaded "${name}". Review it, then submit it to FGL for QC.` };
  } catch (e) {
    missing.value = e.missing || [];
    msg.value = { ok: false, text: e.message };
  } finally { busy.value = false; }
}
function reset() { if (confirm('Clear this MoM form?')) { f.value = structuredClone({ ...blank, date: today() }); photos.value = []; missing.value = []; msg.value = null; } }
</script>

<template>
  <WithPreview v-model:focus="focusSec" v-model:active="activeField" :template="'mom'" :build="buildPreview" :deps="previewDeps" :photos="previewPhotos">
    <div class="card" data-sec="meeting">
      <h2>Meeting</h2>
      <div class="grid">
        <div class="full"><label>Meeting name <span class="req">*</span></label>
          <input data-k="meetingName" v-model="f.meetingName" placeholder="AIESEC in UI x Company XYZ Meeting" :class="{ bad: bad('meetingName') }"></div>
        <div><label>Date <span class="req">*</span></label><input type="date" data-k="date" v-model="f.date" :class="{ bad: bad('date') }"></div>
        <div><label>Start <span class="req">*</span></label><input type="time" data-k="start" v-model="f.start" :class="{ bad: bad('start') }"></div>
        <div><label>End <span class="req">*</span></label><input type="time" data-k="end" v-model="f.end" :class="{ bad: bad('end') }"></div>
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
    </div>

    <div class="card" data-sec="attendance">
      <h2>Attendance</h2>
      <div class="att-list att">
        <div class="att-group ext">External party</div>
        <div v-for="{ a, i } in rows(true)" :key="'e' + i" class="att-row ext-row" data-k="attendee" :data-row="i">
          <div class="att-fields">
            <div><span class="att-lbl">Name</span><input v-model="a.name" class="a-name" placeholder="Rina Pratiwi"></div>
            <div><span class="att-lbl">Position</span><input v-model="a.role" class="a-role" placeholder="Head of Partnerships of PT Contoh"></div>
          </div>
          <div class="att-roles"><label class="role-tog" :class="{ on: f.repIdx === i }"><input type="radio" :checked="f.repIdx === i" @change="f.repIdx = i" class="a-rep" :aria-label="`Member representative: ${a.name || 'this person'}`"><span class="rt-dot" />Member representative</label></div>
          <button type="button" class="x" title="Remove this person" aria-label="Remove this person" @click="removeAttendee(i)">×</button>
        </div>
        <button type="button" class="btn ghost small" id="addExternal" @click="addPerson(true)">+ Add external person</button>

        <div class="att-group">AIESEC in UI</div>
        <div v-for="{ a, i } in rows(false)" :key="'a' + i" class="att-row" data-k="attendee" :data-row="i">
          <div class="att-fields">
            <div><span class="att-lbl">Name</span><input v-model="a.name" class="a-name"></div>
            <div><span class="att-lbl">Full role</span><input v-model="a.role" list="roles" class="a-role" placeholder="Team Member of Outreach"></div>
          </div>
          <div class="att-roles"><label class="role-tog" :class="{ on: f.chairIdx === i }"><input type="radio" :checked="f.chairIdx === i" @change="f.chairIdx = i" class="a-chair" :aria-label="`Chair: ${a.name || 'this person'}`"><span class="rt-dot" />Chair</label><label class="role-tog" :class="{ on: f.noteIdx === i }"><input type="radio" :checked="f.noteIdx === i" @change="f.noteIdx = i" class="a-note" :aria-label="`Note taker: ${a.name || 'this person'}`"><span class="rt-dot" />Note taker</label><label class="role-tog" :class="{ on: f.repIdx === i }"><input type="radio" :checked="f.repIdx === i" @change="f.repIdx = i" class="a-rep" :aria-label="`Member representative: ${a.name || 'this person'}`"><span class="rt-dot" />Member representative</label></div>
          <button type="button" class="x" title="Remove this person" aria-label="Remove this person" @click="removeAttendee(i)">×</button>
        </div>
        <button type="button" class="btn ghost small" id="addAiesec" @click="addPerson(false)">+ Add AIESEC member</button>
      </div>
      <datalist id="roles">
        <option>Local Committee President</option>
        <option v-for="d in ['External Relations','Business Development','Finance, Governance, and Legality','Talent Management','Marketing','Engagement with AIESEC','Incoming Global Exchange','Outgoing Global Talent','Outgoing Global Volunteer']" :key="d">Local Committee Vice President of {{ d }}</option>
        <option>Legal and Risk Manager</option><option>Team Leader of </option><option>Team Member of </option>
      </datalist>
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
    </div>

    <div class="card" data-sec="results">
      <h2>Meeting result & proof</h2>
      <label>Conclusions <span class="req">*</span></label>
      <ExampleCarousel :items="MOM_RESULTS" title="Examples" @add="resultsList.add($event.text)" />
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
      <div class="actions" style="margin-top:16px">
        <button class="btn" id="momGo" :disabled="busy" @click="generate">Download MoM (.docx)</button>
        <template v-if="links">
          <a v-if="links.momForm" class="btn red" :href="links.momForm" target="_blank" rel="noopener">Submit for FGL QC ↗</a>
          <a v-if="links.momTracker" class="btn red" :href="links.momTracker" target="_blank" rel="noopener">MoM Tracker ↗</a>
        </template>
        <span v-else class="off">QC form and tracker links are off in development mode.</span>
        <button class="btn ghost small" style="margin-left:auto" @click="reset">Clear form</button>
      </div>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>
    </div>
  </WithPreview>
</template>

<script setup>
import CustomFields from '../custom/CustomFields.vue';
import CustomSections from '../custom/CustomSections.vue';
import { customMissing } from '../custom/state.js';
import StampCard from '../components/StampCard.vue';
import RecentLetters from '../components/RecentLetters.vue';
import WithPreview from '../components/WithPreview.vue';
import { loaPreviewData } from '../preview/data.js';
import { computed, ref, watch } from 'vue';
const props = defineProps({ active: Boolean, draftKey: { type: String, default: 'loaDraft' } });
const emit = defineEmits(['title']);
import { duration, numberRequest, missingLoa, checkLoaPairs, NUMBER_RE, contactText, DEPARTMENTS, isSpeaker, isPaid, loaTemplate, rupiahText } from '@shared/logic.js';
import { download, api } from '../api.js';
import { loaFieldsFromPartner } from '@shared/partners.js';
import * as PK from '@shared/packages.js';
import { useLocal, user, userForServer, config, links, partners, loadPartners, today, profileBlocks } from '../store.js';
import PairList from '../components/PairList.vue';
import ExampleCarousel from '../components/ExampleCarousel.vue';
import { OBLIGATIONS_FIRST, OBLIGATIONS_SECOND, SPEAKER_FIRST, SPEAKER_SECOND, LOA_PURPOSES, LETTER_TYPES, } from '../examples.js';

const obl1 = ref(null), obl2 = ref(null);
const otherPurpose = ref(false);

const blank = {
  category: 'partnership', speakerPay: 'vol', // partnership LoA (monetary / non-monetary) or speaker LoA (voluntary / paid)
  kind: 'non', signerDept: 'ER', loaPurpose: 'Partnership', signDate: today(),
  partnerOrg: '', eventName: '', eventDate: '', eventTime: '', eventPlace: '', surveyDays: '3', // speaker LoAs
  reqAmount: '', reqConsult: '', // FGL's number request: amount and consultation, if changed by hand
  partnerName: '', partnerAddress: '', partnerSectorId: '', partnerSectorEn: '',
  partnerRep: '', partnerRepGender: 'f', partnerRepTitleId: '', partnerRepTitleEn: '',
  coordSame: true, coordName: '', coordTitleId: '', coordTitleEn: '', coordPhone: '', coordEmail: '', coordAddress: '',
  obl1Id: '', obl1En: '', obl2Id: '', obl2En: '', planFixed: false, plansId: '', plansEn: '',
  monetaryKind: 'cash', receiver: 'PERTAMA', amount: '', bankName: '', bankAccount: '', bankHolder: '',
  itemId: '', itemEn: '', itemQty: '', itemValue: '', handoverPlace: '', deliverer: 'KEDUA',
  startDate: '', endDate: '', number: '',
  pkgSet: '', pkg: '', pkgBase: '', pkgBaseSet: '', pkgSnap: '', // package set shown; tier picked ('' | tier id | personal) and its set
  custom: {}, // fields developers added ({x_tag: value})
  reqRecipient: '', reqPurpose: '', // hand edits to FGL's number request ('' = from the form)
  proker: false, // proker partner: no logo placement in any obligation or package
  mirror: false, mirrorSnap: '', // Second Party "Same as package" (kept in sync with the First Party numbers)
};
const f = useLocal(props.draftKey, blank);
watch(() => f.value.partnerName, (n) => emit('title', String(n || '').trim()), { immediate: true });
const missing = ref([]);
const bad = (k) => missing.value.includes(k);
const msg = ref(null);
const busy = ref(false);
const pairErr = ref(false);

const signer = computed(() => config.signers[f.value.signerDept] || {});
const speaker = computed(() => isSpeaker(f.value));
const paidMoney = computed(() => isPaid(f.value)); // a Pasal 5 money section (monetary LoA, or a paid speaker)
const moneyOff = () => (paidMoney.value ? [] : ['money']);
// The written duration shows in the preview; only a problem (e.g. end before start) is shown here.
const durError = computed(() => {
  if (!f.value.startDate || !f.value.endDate) return '';
  try { duration(f.value.startDate, f.value.endDate); return ''; } catch (e) { return e.message; }
});
// LoA purpose: preset list, or "Other…" with free text
const purposeSelect = computed({
  get: () => (otherPurpose.value || !LOA_PURPOSES.includes(f.value.loaPurpose) ? '__other' : f.value.loaPurpose),
  set: (v) => { if (v === '__other') { otherPurpose.value = true; f.value.loaPurpose = ''; } else { otherPurpose.value = false; f.value.loaPurpose = v; } },
});
const baseRequest = computed(() => numberRequest(f.value, {
  name: user.value.fullName || user.value.name || '(set in Settings)', contact: contactText(user.value) || '(set in Settings)',
  dept: user.value.dept === 'OC/CC' ? 'LS' : user.value.dept, func: user.value.func || '(set in Settings)',
}));
// Second Party and Purpose can be changed by hand for FGL's form (Reset goes back to what the LoA says).
const R_REC = 'Second Party/Recipient', R_PUR = 'Purpose/Type of Letter', R_DEP = 'Department';
const R_AMT = 'Amount of money involved (if any)', R_CON = 'Do you need consultation for the contents of this documents?';
const request = computed(() => ({ ...baseRequest.value, [R_DEP]: f.value.reqDept || baseRequest.value[R_DEP],
  [R_REC]: f.value.reqRecipient || baseRequest.value[R_REC], [R_PUR]: f.value.reqPurpose || baseRequest.value[R_PUR],
  // the amount is typed by hand (v1.40.4): it isn't filled in from the LoA; a money letter can't go without it
  [R_AMT]: f.value.reqAmount ? rupiahText(String(f.value.reqAmount).replace(/,\d{0,2}$/, '').replace(/\D/g, '')) : (paidMoney.value ? '' : 'Rp0,00'),
  [R_CON]: f.value.reqConsult || 'No' }));
const editableReq = (k) => [R_REC, R_PUR, R_DEP, R_AMT, R_CON].includes(k);
const REQ_FIELD = { [R_DEP]: 'reqDept', [R_REC]: 'reqRecipient', [R_PUR]: 'reqPurpose', [R_AMT]: 'reqAmount' };
const overriddenReq = (k) => !!REQ_FIELD[k] && !!f.value[REQ_FIELD[k]] && request.value[k] !== baseRequest.value[k];
function resetReq(k) { if (REQ_FIELD[k]) f.value[REQ_FIELD[k]] = ''; }
// Amount: from Pasal 5 (or what Pasal 2 and 3 mention, else Rp0,00); can be changed by hand
const amountReq = computed({ get: () => f.value.reqAmount, set: (v) => { f.value.reqAmount = v; } });
const fixAmount = () => { if (f.value.reqAmount) f.value.reqAmount = request.value[R_AMT]; };
const amountNeeded = computed(() => paidMoney.value && !String(f.value.reqAmount || '').replace(/\D/g, '').replace(/^0+/, ''));
const amountTried = ref(false);
// the department FGL sees can differ from yours (e.g. you're in an event's OC for this letter)
const deptReq = computed({ get: () => request.value[R_DEP], set: (v) => { f.value.reqDept = v === baseRequest.value[R_DEP] ? '' : v; } });
// FGL numbers OC letters as LS; anything else can be typed in
const REQ_DEPTS = DEPARTMENTS.map((d) => (d === 'OC/CC' ? 'LS' : d));
const otherDept = ref(false);
const deptSelect = computed({
  get: () => (otherDept.value || !REQ_DEPTS.includes(deptReq.value) ? '__other' : deptReq.value),
  set: (v) => { if (v === '__other') { otherDept.value = true; } else { otherDept.value = false; deptReq.value = v; } },
});
const recipientReq = computed({ get: () => request.value[R_REC], set: (v) => { f.value.reqRecipient = v; } });
const purposeReq = computed({ get: () => request.value[R_PUR], set: (v) => { f.value.reqPurpose = v === baseRequest.value[R_PUR] ? '' : v; } });
const purposeOptions = computed(() => {
  const names = [...new Set([...LOA_PURPOSES, speaker.value ? '' : f.value.loaPurpose?.trim()].filter(Boolean))];
  const opts = names.flatMap((n) => [`LoA - ${n} (Monetary)`, `LoA - ${n} (Non-Monetary)`]);
  return [...new Set([baseRequest.value[R_PUR], ...opts])];
});
// the person, with the department chosen for this letter (decides the Drive folder)
const docUser = () => ({ ...userForServer(), docDept: request.value[R_DEP] });
// Number request: the draft in Drive (for FGL's form) and a pre-filled form link
const driveUrl = ref(''); const driveFolder = ref(''); const driveWhere = ref(''); const driveBusy = ref(false); const driveErr = ref(''); const driveCopied = ref(false);
async function saveToDrive() {
  driveErr.value = ''; driveBusy.value = true;
  missing.value = [...missingLoa(f.value), ...customMissing('loa', f.value.custom, moneyOff())];
  try {
    if (missing.value.length) throw new Error(`Fill in the ${missing.value.length} field(s) marked in red first.`);
    const r = await api('/loa/drive', { body: { form: f.value, user: docUser() } });
    driveUrl.value = r.url; driveFolder.value = r.folder || ''; driveWhere.value = r.where || '';
  } catch (e) { driveErr.value = e.message; } finally { driveBusy.value = false; }
}
// the numbered LoA as a PDF in Drive (made when the final file is downloaded)
const pdfUrl = ref(''); const pdfBusy = ref(false); const pdfErr = ref(''); const pdfCopied = ref(false);
async function finalPdf() {
  pdfErr.value = ''; pdfBusy.value = true;
  try { pdfUrl.value = (await api('/loa/drive', { body: { form: f.value, final: true, user: docUser() } })).url; }
  catch (e) { pdfErr.value = e.message; } finally { pdfBusy.value = false; }
}
async function copyPdf() { await navigator.clipboard?.writeText(pdfUrl.value); pdfCopied.value = true; setTimeout(() => (pdfCopied.value = false), 1500); }
async function copyDrive() { await navigator.clipboard?.writeText(driveUrl.value); driveCopied.value = true; setTimeout(() => (driveCopied.value = false), 1500); }
const prefill = ref(null); const prefillBusy = ref(false);
async function openPrefilled() {
  if (amountNeeded.value) { amountTried.value = true; document.getElementById('reqAmount')?.focus(); return; }
  const w = window.open('', '_blank'); // opened now, so the browser doesn't block it
  prefillBusy.value = true;
  try {
    prefill.value = await api('/loa/number-link', { body: { answers: request.value, docLink: driveUrl.value } });
    if (w) w.location = prefill.value.url; else window.location.href = prefill.value.url;
  } catch (e) { if (w) w.location = links.value.numberForm; prefill.value = { filled: [], skipped: [], error: e.message }; }
  finally { prefillBusy.value = false; }
}
const partnerNames = computed(() => partners.value.map((p) => p.name));

// Picking a partner from the shared database fills in their details.
const matched = computed(() => {
  const n = f.value.partnerName.trim().toLowerCase();
  return n ? partners.value.find((p) => p.name.toLowerCase() === n) : null;
});
// Only when the name is typed/picked, so reopening a draft doesn't overwrite what was edited.
watch(() => f.value.partnerName, () => { if (matched.value && !speaker.value) Object.assign(f.value, loaFieldsFromPartner(matched.value)); });
// a speaker LoA: no partner details or package mixing; a partnership LoA keeps its own
// each kind keeps its own obligation lists: switching puts the other kind's lists away (and back)
watch(() => f.value.category, (c, was) => {
  if (!was || c === was) return;
  const keys = ['obl1Id', 'obl1En', 'obl2Id', 'obl2En'];
  const stash = { ...(f.value.oblStash || {}) };
  stash[was] = Object.fromEntries(keys.map((k) => [k, f.value[k]]));
  const back = stash[c] || (c === 'speaker' ? { obl1Id: SPEAKER_FIRST[0].id, obl1En: SPEAKER_FIRST[0].en } : {});
  for (const k of keys) f.value[k] = back[k] || '';
  f.value.oblStash = stash;
  if (c === 'speaker') { f.value.pkg = ''; f.value.mirror = false; }
});
const fmtDate = (s) => new Date(s).toLocaleDateString('id-ID', { dateStyle: 'medium' });

/* ---------- ER / BD packages (templates editable by developers in Settings) ---------- */
const sets = computed(() => config.packages?.sets || PK.DEFAULT_PACKAGES.sets);
const findSet = (id) => sets.value.find((x) => x.id === id);
// The package set shown: the one picked, else the signer's department (any signer can pick any set).
const pkgSet = computed(() => findSet(f.value.pkgSet) || sets.value.find((x) => x.dept === f.value.signerDept) || sets.value[0]);
const baseSet = computed(() => findSet(f.value.pkgBaseSet || 'er-media'));
watch(() => f.value.signerDept, (d) => {
  if (!f.value.pkg) { const x = sets.value.find((y) => y.dept === d); if (x) f.value.pkgSet = x.id; }
}, { immediate: true });
// ER sets and BD sets are shown as separate groups; "ER · Media partner" is shown as "Media partner" inside the ER group.
const setGroups = computed(() => ['ER', 'BD'].map((dept) => ({ dept, sets: sets.value.filter((x) => x.dept === dept) })).filter((g) => g.sets.length));
const shortSet = (label) => label.replace(/^(ER|BD)\s*[·:-]\s*/i, '');
const showSupply = ref(false); // what each package includes, folded away by default
// Proker partners can't have their logo on our materials: logo points leave the packages and the obligations.
const shownSet = computed(() => (f.value.proker ? PK.withoutLogo(pkgSet.value) : pkgSet.value));
const prokerLogo = computed(() => f.value.proker && PK.LOGO_RE.test(`${f.value.obl1Id} ${f.value.obl1En}`));
let logoStash = []; // logo points taken out when "Proker" was ticked, put back if it's unticked
watch(() => f.value.proker, (on) => {
  const wasPkg = f.value.pkg && f.value.pkg !== 'personal' && snap() === f.value.pkgSnap;
  if (on) {
    const { kept, removed } = PK.splitLogo(f.value.obl1Id, f.value.obl1En);
    if (!removed.length) return;
    logoStash = removed; f.value.obl1Id = kept.id; f.value.obl1En = kept.en;
    if (wasPkg) f.value.pkgSnap = snap();
  } else if (wasPkg) {
    choosePackage(f.value.pkg); // brings the package's logo point back
    const next = PK.appendRows(f.value.obl1Id, f.value.obl1En, logoStash, sets.value);
    f.value.obl1Id = next.id; f.value.obl1En = next.en; f.value.pkgSnap = snap(); logoStash = [];
  } else if (logoStash.length) {
    const next = PK.appendRows(f.value.obl1Id, f.value.obl1En, logoStash, []);
    f.value.obl1Id = next.id; f.value.obl1En = next.en; logoStash = [];
  }
});
const firstExamples = computed(() => (f.value.proker ? OBLIGATIONS_FIRST.filter((x) => !PK.LOGO_RE.test(JSON.stringify(x))) : OBLIGATIONS_FIRST));
const tierOn = (tierId) => f.value.pkg === tierId && (f.value.pkgBaseSet || 'er-media') === pkgSet.value.id;

const snap = () => JSON.stringify([f.value.obl1Id, f.value.obl1En]); // no control characters: the form is stored as JSON in Postgres
function choosePackage(tierId) {
  const set = f.value.proker ? shownSet.value : pkgSet.value;
  const next = PK.applyPackage(f.value.obl1Id, f.value.obl1En, set, tierId, f.value.startDate, sets.value);
  f.value.obl1Id = next.id; f.value.obl1En = next.en;
  f.value.pkg = tierId; f.value.pkgBase = tierId; f.value.pkgBaseSet = set.id; f.value.pkgSnap = snap();
  if (set.monetary) { // e.g. BD packages: a Monetary LoA with the investment fee
    const tier = set.tiers.find((x) => x.id === tierId);
    Object.assign(f.value, { kind: 'mon', monetaryKind: 'cash', receiver: 'PERTAMA' });
    if (tier?.fee) f.value.amount = String(tier.fee);
  }
}
function choosePersonal() { f.value.pkg = 'personal'; }
// Any change after picking a package (another point, a different number) makes it "Personalized".
watch(() => [f.value.obl1Id, f.value.obl1En], () => {
  if (f.value.pkg && f.value.pkg !== 'personal' && snap() !== f.value.pkgSnap) f.value.pkg = 'personal';
  if (f.value.mirror) syncMirror();
});
// Package points picked before the start date was set say "[bulan tahun]"; fill it in once the date is known.
watch(() => f.value.startDate, (d) => {
  if (!d) return;
  const blank = /\[(bulan tahun|month year)\]/;
  if (blank.test(f.value.obl1Id + f.value.obl1En)) {
    const wasPkg = f.value.pkg && f.value.pkg !== 'personal' && snap() === f.value.pkgSnap;
    const next = PK.fillMonth(f.value.obl1Id, f.value.obl1En, d, sets.value);
    f.value.obl1Id = next.id; f.value.obl1En = next.en; // a synced "Same as package" list follows via the obl1 watcher
    if (wasPkg) f.value.pkgSnap = snap();
  }
  if (!f.value.mirror && blank.test(f.value.obl2Id + f.value.obl2En)) {
    const next = PK.fillMonth(f.value.obl2Id, f.value.obl2En, d, sets.value);
    f.value.obl2Id = next.id; f.value.obl2En = next.en;
  }
});
/* ---------- Second Party: "Same as package" (mutually equal benefit; points without a mirror text, like logos, are left out) ---------- */
const mirrorSig = () => JSON.stringify(PK.currentMirror(f.value.obl2Id, f.value.obl2En, sets.value));
const canMirror = computed(() => !!baseSet.value && PK.mirrorPoints(f.value.obl1Id, f.value.obl1En, baseSet.value).length > 0);
function writeMirror() {
  const pts = baseSet.value ? PK.mirrorPoints(f.value.obl1Id, f.value.obl1En, baseSet.value) : [];
  const next = PK.applyMirror(f.value.obl2Id, f.value.obl2En, pts, sets.value);
  f.value.obl2Id = next.id; f.value.obl2En = next.en;
  f.value.mirrorSnap = mirrorSig();
}
function sameAsPackage() { writeMirror(); f.value.mirror = true; }
// Follow the First Party's numbers, until someone edits the mirrored points by hand.
function syncMirror() { if (mirrorSig() !== f.value.mirrorSnap) f.value.mirror = false; else writeMirror(); }
watch(() => [f.value.obl2Id, f.value.obl2En], () => { if (f.value.mirror && mirrorSig() !== f.value.mirrorSnap) f.value.mirror = false; });

const pkgMarks = (line, lang) => (f.value.pkgBase && baseSet.value ? PK.packageMarks(line, lang, baseSet.value, f.value.pkgBase) : []);
const baseMetal = computed(() => baseSet.value?.tiers.find((x) => x.id === f.value.pkgBase)?.metal || 'none');

/* ---------- live preview ---------- */
const focusSec = ref('');
const activeField = ref(null); // { k, row } of the field being typed in
const buildPreview = () => loaPreviewData(f.value, config.signers, focusSec.value, { set: baseSet.value, tier: f.value.pkgBase }, activeField.value);
const previewDeps = computed(() => ({ f: f.value, focus: focusSec.value, active: activeField.value, signers: config.signers, packages: config.packages }));

// how a number from FGL looks for you now (department from the request, month and year of today)
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const numberDept = computed(() => String(request.value[R_DEP] || user.value.dept || 'DEPT').replace(/[^A-Za-z]/g, '').toUpperCase() || 'DEPT');
const numberMonth = computed(() => ROMAN[new Date(Date.now() + 7 * 3600e3).getUTCMonth()]);
const numberYear = computed(() => new Date(Date.now() + 7 * 3600e3).getUTCFullYear());
const copied = ref('');
function copy(k, v) { navigator.clipboard?.writeText(v); copied.value = k; setTimeout(() => (copied.value = ''), 1200); }

async function generate(final) {
  msg.value = null;
  const gate = profileBlocks();
  if (gate) { msg.value = { ok: false, text: gate }; return; }
  pairErr.value = false;
  missing.value = [...missingLoa(f.value), ...customMissing('loa', f.value.custom, moneyOff())];
  if (final && !NUMBER_RE.test(f.value.number.trim())) missing.value.push('number');
  if (missing.value.length) {
    msg.value = { ok: false, text: final && bad('number') && missing.value.length === 1
      ? 'Paste the number FGL gave in the Letter Tracker (it’s empty until they do).'
      : `Please fill in the ${missing.value.length} field(s) marked in red.` };
    return;
  }
  const pairMsg = checkLoaPairs(f.value);
  if (pairMsg) { pairErr.value = true; msg.value = { ok: false, text: pairMsg }; return; }
  busy.value = true;
  try {
    const name = await download('/loa', { form: f.value, final, user: docUser() });
    msg.value = { ok: true, text: final
      ? `Downloaded "${name}". Next: request the signatures on Sign.com (step 4).`
      : `Downloaded "${name}". Next: submit the Letter Number Request (step 2).` };
    loadPartners();
    if (final && links.value) finalPdf();
  } catch (e) {
    missing.value = e.missing || [];
    pairErr.value = /point \d+: the/.test(e.message);
    msg.value = { ok: false, text: e.message };
  } finally { busy.value = false; }
}
function reset() { if (confirm('Clear this LoA form?')) { f.value = { ...blank, signDate: today() }; missing.value = []; msg.value = null; } }
</script>

<template>
  <WithPreview v-model:focus="focusSec" v-model:active="activeField" :template="loaTemplate(f)" :build="buildPreview" :deps="previewDeps">
    <div class="card" data-sec="type">
      <h2>Agreement type</h2>
      <div class="grid">
        <div>
          <label>Agreement</label>
          <div class="seg" id="loaCategory">
            <button type="button" data-cat="partnership" :class="{ on: !speaker }" @click="f.category = 'partnership'">Partnership</button>
            <button type="button" data-cat="speaker" :class="{ on: speaker }" @click="f.category = 'speaker'">Speaker</button>
          </div>
        </div>
        <div v-if="speaker">
          <label>Speaker</label>
          <div class="seg" id="speakerPay">
            <button type="button" data-pay="vol" :class="{ on: f.speakerPay !== 'paid' }" @click="f.speakerPay = 'vol'">Voluntary</button>
            <button type="button" data-pay="paid" :class="{ on: f.speakerPay === 'paid' }" @click="f.speakerPay = 'paid'">Paid</button>
          </div>
        </div>
        <div v-else>
          <label>Template</label>
          <div class="seg" id="loaKind">
            <button type="button" :class="{ on: f.kind === 'non' }" @click="f.kind = 'non'">Non-monetary</button>
            <button type="button" :class="{ on: f.kind === 'mon' }" @click="f.kind = 'mon'">Monetary</button>
          </div>
        </div>
        <div>
          <label>Signed by (First Party)</label>
          <div class="seg" id="loaSigner">
            <button type="button" title="External Relations" :class="{ on: f.signerDept === 'ER' }" @click="f.signerDept = 'ER'">VP of ER</button>
            <button type="button" title="Business Development" :class="{ on: f.signerDept === 'BD' }" @click="f.signerDept = 'BD'">VP of BD</button>
          </div>
          <div v-if="!signer.name" class="hint">Set the signatory in Settings</div>
        </div>
        <div v-if="!speaker">
          <label>LoA purpose</label>
          <select v-model="purposeSelect" id="purposeSelect">
            <option v-for="p in LOA_PURPOSES" :key="p" :value="p">{{ p }}</option>
            <option value="__other">Other…</option>
          </select>
          <input v-if="purposeSelect === '__other'" data-k="loaPurpose" v-model="f.loaPurpose" placeholder="e.g. Venue Partner" style="margin-top:6px" id="purposeOther">
        </div>
        <div><label>Signing date <span class="req">*</span></label><input type="date" data-k="signDate" v-model="f.signDate" :class="{ bad: bad('signDate') }"></div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="type" :missing="missing" />
    </div>

    <div v-if="speaker" class="card" data-sec="partner" id="speakerCard">
      <h2>Speaker (Second Party)</h2>
      <div class="grid">
        <div class="full"><label>Speaker’s full name <span class="req">*</span></label><input data-k="partnerName" v-model="f.partnerName" id="spkName" placeholder="Dr. Siti Rahmawati, M.Si." :class="{ bad: bad('partnerName') }"></div>
        <div class="full"><label>Address <span class="req">*</span></label><input data-k="partnerAddress" v-model="f.partnerAddress" id="spkAddress" placeholder="Jl. Margonda Raya No. 1, Depok, Jawa Barat 16424" :class="{ bad: bad('partnerAddress') }"></div>
        <div><label>Role / title (ID) <span class="req">*</span></label><input data-k="partnerRepTitleId" v-model="f.partnerRepTitleId" id="spkTitleId" placeholder="Dosen Fakultas Ekonomi" :class="{ bad: bad('partnerRepTitleId') }"></div>
        <div><label>Role / title (EN) <span class="req">*</span></label><input data-k="partnerRepTitleEn" v-model="f.partnerRepTitleEn" id="spkTitleEn" placeholder="Lecturer, Faculty of Economics" :class="{ bad: bad('partnerRepTitleEn') }"></div>
        <div class="full"><label>Institution <span class="opt">(optional; under their name where they sign)</span></label><input data-k="partnerOrg" v-model="f.partnerOrg" id="spkOrg" placeholder="Universitas Indonesia"></div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="partner" :missing="missing" />
    </div>

    <div v-if="speaker" class="card" data-sec="event" id="speakerEvent">
      <h2>The event (Pasal 1 and 2)</h2>
      <div class="grid">
        <div class="full"><label>Event name <span class="req">*</span></label><input data-k="eventName" v-model="f.eventName" id="spkEvent" placeholder="LeadSeries 2027: Leading with Purpose" :class="{ bad: bad('eventName') }"></div>
        <div><label>Date <span class="req">*</span></label><input type="date" data-k="eventDate" v-model="f.eventDate" id="spkEventDate" :class="{ bad: bad('eventDate') }"></div>
        <div><label>Time <span class="req">*</span></label><input data-k="eventTime" v-model="f.eventTime" id="spkEventTime" placeholder="09.00–12.00 WIB" :class="{ bad: bad('eventTime') }"></div>
        <div><label>Place <span class="req">*</span></label><input data-k="eventPlace" v-model="f.eventPlace" id="spkEventPlace" placeholder="Auditorium FT UI, Depok (or Zoom Meeting)" :class="{ bad: bad('eventPlace') }"></div>
        <div><label>Partnership Survey due <span class="req">*</span></label><div class="with-unit"><input type="number" min="0" data-k="surveyDays" v-model="f.surveyDays" id="spkSurvey" :class="{ bad: bad('surveyDays') }"><span>days before the event</span></div></div>
      </div>
    </div>

    <div v-if="!speaker" class="card" data-sec="partner">
      <h2>Second Party</h2>
      <div class="grid">
        <div class="full"><label>Partner's legal name <span class="req">*</span></label>
          <input data-k="partnerName" v-model="f.partnerName" list="savedPartners" placeholder="PT Contoh Sejahtera" :class="{ bad: bad('partnerName') }">
          <datalist id="savedPartners"><option v-for="n in partnerNames" :key="n" :value="n" /></datalist>
          <div v-if="matched" class="hint ok-hint" id="partnerMatched">Filled in from the Partners database<span v-if="matched.updatedBy"> (last updated by {{ matched.updatedBy }}, {{ fmtDate(matched.updatedAt) }})</span>.</div></div>
        <div class="full"><label class="check proker-check" id="prokerCheck"><input type="checkbox" v-model="f.proker" data-k="proker">
          <span><b>Proker</b> <span class="hint">· proker partners can’t have their logo placed on our materials, so logo points are left out</span></span></label></div>
        <div class="full"><label>Registered address <span class="req">*</span></label><input data-k="partnerAddress" v-model="f.partnerAddress" placeholder="Jl. Jend. Sudirman Kav. 52-53, Senayan, Kebayoran Baru, Jakarta Selatan 12190" :class="{ bad: bad('partnerAddress') }"></div>
        <div><label>Business sector (ID) <span class="req">*</span></label><input data-k="partnerSectorId" v-model="f.partnerSectorId" placeholder="bidang teknologi pendidikan" :class="{ bad: bad('partnerSectorId') }"></div>
        <div><label>Business sector (EN) <span class="req">*</span></label><input data-k="partnerSectorEn" v-model="f.partnerSectorEn" placeholder="the education technology industry" :class="{ bad: bad('partnerSectorEn') }"></div>
        <div><label>Representative (signer) name <span class="req">*</span></label><input data-k="partnerRep" v-model="f.partnerRep" placeholder="Rina Pratiwi" :class="{ bad: bad('partnerRep') }"></div>
        <div><label>Representative is</label>
          <select data-k="partnerRepGender" v-model="f.partnerRepGender"><option value="f">female (her)</option><option value="m">male (his)</option><option value="x">not specified (their)</option></select></div>
        <div><label>Representative title (ID) <span class="req">*</span></label><input data-k="partnerRepTitleId" v-model="f.partnerRepTitleId" placeholder="Manajer Pemasaran" :class="{ bad: bad('partnerRepTitleId') }"></div>
        <div><label>Representative title (EN) <span class="req">*</span></label><input data-k="partnerRepTitleEn" v-model="f.partnerRepTitleEn" placeholder="Marketing Manager" :class="{ bad: bad('partnerRepTitleEn') }"></div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="partner" :missing="missing" />
    </div>

    <div class="card" data-sec="coord">
      <h2>Partner coordinator (Pasal Koordinator)</h2>
      <label class="check" style="margin-bottom:10px"><input type="checkbox" data-k="coordSame" v-model="f.coordSame"> Same person as the {{ speaker ? 'speaker' : 'representative' }}</label>
      <div class="grid">
        <template v-if="!f.coordSame">
          <div><label>Name <span class="req">*</span></label><input data-k="coordName" v-model="f.coordName" placeholder="Dimas Prasetyo" :class="{ bad: bad('coordName') }"></div>
          <div><label>Title (ID) <span class="req">*</span></label><input data-k="coordTitleId" v-model="f.coordTitleId" placeholder="Staf Kemitraan" :class="{ bad: bad('coordTitleId') }"></div>
          <div><label>Title (EN) <span class="req">*</span></label><input data-k="coordTitleEn" v-model="f.coordTitleEn" placeholder="Partnership Officer" :class="{ bad: bad('coordTitleEn') }"></div>
        </template>
        <div><label>Phone <span class="req">*</span></label><input data-k="coordPhone" v-model="f.coordPhone" type="tel" placeholder="+62 812 3456 7890" :class="{ bad: bad('coordPhone') }"></div>
        <div><label>Email <span class="req">*</span></label><input type="email" data-k="coordEmail" v-model="f.coordEmail" placeholder="rina.pratiwi@contoh.co.id" :class="{ bad: bad('coordEmail') }"></div>
        <div class="full"><label>Address</label><input data-k="coordAddress" v-model="f.coordAddress" placeholder="Gedung Contoh Lt. 5, Jl. M.H. Thamrin No. 1, Menteng, Jakarta Pusat 10310"></div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="coord" :missing="missing" />
    </div>

    <div v-if="speaker" class="card" data-sec="obl1" id="speakerObl">
      <h2>What AIESEC provides (Pasal 3) <span class="req">*</span></h2>
      <p class="hint">E.g. the Zoom Meeting or venue, the Terms of Reference, a certificate.{{ f.speakerPay === 'paid' ? ' The fee is added after these points.' : '' }}</p>
      <ExampleCarousel :items="SPEAKER_FIRST" list-key="speaker-first" title="Examples from past LoAs" @add="obl1.add($event)" />
      <PairList ref="obl1" data-k="obl1" v-model:id="f.obl1Id" v-model:en="f.obl1En" :check="bad('obl1Id') || bad('obl1En') || pairErr"
        placeholder-id="Menyediakan Terms of Reference (ToR) acara…" placeholder-en="Provide the event’s Terms of Reference (ToR)…" />
    </div>

    <div v-if="speaker" class="card" data-sec="obl2" id="speakerObl2">
      <h2>The speaker’s extra obligations (Pasal 4) <span class="opt">(optional)</span></h2>
      <p class="hint">Already in the template: arriving on time, preparing the material from the ToR, and filling in the Partnership Survey. Add anything else you agreed on.</p>
      <ExampleCarousel :items="SPEAKER_SECOND" list-key="speaker-second" title="Examples from past LoAs" @add="obl2.add($event)" />
      <PairList ref="obl2" data-k="obl2" v-model:id="f.obl2Id" v-model:en="f.obl2En" :check="pairErr"
        placeholder-id="PIHAK KEDUA mengizinkan dokumentasi sesi…" placeholder-en="THE SECOND PARTY allows the session to be documented…" />
          <CustomFields v-model="f.custom" doc="loa" sec="obl" :missing="missing" />
    </div>

    <div v-if="!speaker" class="card" data-sec="obl1" id="oblFirst">
      <h2>First Party (AIESEC) obligations (Pasal 2) <span class="req">*</span></h2>
      <div class="pkg-groups" role="tablist" aria-label="Package set">
        <div v-for="g in setGroups" :key="g.dept" class="pkg-group" :class="`dept-${g.dept.toLowerCase()}`">
          <span class="dept-tag">{{ g.dept }}</span>
          <div class="seg pkg-sets">
            <button v-for="x in g.sets" :key="x.id" type="button" role="tab" :aria-selected="pkgSet.id === x.id" :class="{ on: pkgSet.id === x.id }"
              :title="x.label" @click="f.pkgSet = x.id">{{ shortSet(x.label) }}</button>
          </div>
        </div>
      </div>
      <div class="pkg" id="packages" role="group" :aria-label="pkgSet.label">
        <button v-for="tr in pkgSet.tiers" :key="tr.id" type="button" class="pkg-btn tier-card" :class="[`pkg-${tr.metal}`, { on: tierOn(tr.id) }]"
          :aria-pressed="tierOn(tr.id)" @click="choosePackage(tr.id)">
          <span class="tc-name">{{ tr.label }}</span>
          <span v-if="tr.fee" class="tc-fee">Rp{{ Number(tr.fee).toLocaleString('id-ID') }}</span>
          <span v-show="showSupply" class="tc-meta"><span v-for="(l, k) in PK.tierLines(shownSet, tr.id).slice(tr.fee ? 1 : 0)" :key="k" class="tc-line">{{ l }}</span></span>
          <span class="tc-check" aria-hidden="true">✓</span>
        </button>
        <button type="button" class="pkg-btn tier-card pkg-personal" :class="{ on: f.pkg === 'personal' }" :aria-pressed="f.pkg === 'personal'" @click="choosePersonal">
          <span class="tc-name">Personalized</span>
          <span v-show="showSupply" class="tc-meta"><span class="tc-line">Your own mix</span></span>
          <span class="tc-check" aria-hidden="true">✓</span>
        </button>
      </div>
      <button type="button" class="supply-toggle" id="showSupply" :aria-expanded="showSupply" @click="showSupply = !showSupply">
        {{ showSupply ? 'Hide supply' : 'Show supply' }} <span class="chev" :class="{ up: showSupply }" aria-hidden="true">⌄</span></button>
      <div v-if="prokerLogo" class="msg err" id="prokerLogoWarn">A First Party point mentions a logo. Proker partners can’t have their logo placed, so remove it before downloading.</div>
      <ExampleCarousel :items="firstExamples" list-key="loa-first" title="Examples from past LoAs" @add="obl1.add($event)" />
      <PairList ref="obl1" data-k="obl1" v-model:id="f.obl1Id" v-model:en="f.obl1En" :marks="pkgMarks" :check="bad('obl1Id') || bad('obl1En') || pairErr"
        placeholder-id="Tulis kewajiban PIHAK PERTAMA…" placeholder-en="Write the FIRST PARTY’s obligation…" />
    </div>

    <div v-if="!speaker" class="card" data-sec="obl2" id="oblSecond">
      <div class="list-head">
        <h2>Second Party (partner) obligations (Pasal 3) <span class="req">*</span></h2>
        <button type="button" role="checkbox" :aria-checked="f.mirror" class="mirror-btn" :class="[`m-${baseMetal}`, { on: f.mirror }]" id="sameAsPackage"
          :disabled="!canMirror && !f.mirror" :title="canMirror ? '' : 'Pick a package with points the partner can give back'" @click="sameAsPackage">
          <span class="mirror-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>Same as package</button>
      </div>
      <ExampleCarousel :items="OBLIGATIONS_SECOND" list-key="loa-second" title="Examples from past LoAs" @add="obl2.add($event)" />
      <PairList ref="obl2" data-k="obl2" v-model:id="f.obl2Id" v-model:en="f.obl2En" :marks="pkgMarks" :check="bad('obl2Id') || bad('obl2En') || pairErr"
        placeholder-id="Tulis kewajiban PIHAK KEDUA…" placeholder-en="Write the SECOND PARTY’s obligation…" />
          <CustomFields v-model="f.custom" doc="loa" sec="obl" :missing="missing" />
    </div>

    <div v-if="!speaker" class="card" data-sec="plans">
      <h2>Cooperation plans (Pasal 4)</h2>
      <label class="check"><input type="checkbox" data-k="planFixed" v-model="f.planFixed"> The schedule / activities are already agreed</label>
      <div v-if="f.planFixed" style="margin-top:12px">
        <PairList data-k="plans" v-model:id="f.plansId" v-model:en="f.plansEn" :check="bad('plansId') || bad('plansEn') || pairErr"
          placeholder-id="Unggahan feeds Instagram tentang acara X pada 5 Desember 2026." placeholder-en="Instagram feed post about event X on 5th December 2026." />
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="plans" :missing="missing" />
    </div>

    <div v-if="speaker && f.speakerPay === 'paid'" class="card" data-sec="money" id="speakerFee">
      <h2>The speaker’s fee (Pasal 3 and 5)</h2>
      <div class="grid">
        <div><label>Amount (Rp) <span class="req">*</span></label><input data-k="amount" v-model="f.amount" id="spkAmount" inputmode="numeric" placeholder="1500000" :class="{ bad: bad('amount') }"></div>
        <div><label>Bank name <span class="req">*</span></label><input data-k="bankName" v-model="f.bankName" :class="{ bad: bad('bankName') }"></div>
        <div><label>Account number <span class="req">*</span></label><input data-k="bankAccount" v-model="f.bankAccount" :class="{ bad: bad('bankAccount') }"></div>
        <div><label>Account holder <span class="req">*</span></label><input data-k="bankHolder" v-model="f.bankHolder" :class="{ bad: bad('bankHolder') }"></div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="money" :missing="missing" />
    </div>

    <div v-if="!speaker && f.kind === 'mon'" class="card" data-sec="money">
      <h2>Transaction (Pasal 5)</h2>
      <div class="grid">
        <div><label>Contribution type</label>
          <div class="seg">
            <button type="button" :class="{ on: f.monetaryKind === 'cash' }" @click="f.monetaryKind = 'cash'">Funds</button>
            <button type="button" :class="{ on: f.monetaryKind === 'inkind' }" @click="f.monetaryKind = 'inkind'">In-kind (goods)</button>
          </div></div>
        <div><label>Who receives it</label>
          <select data-k="receiver" v-model="f.receiver"><option value="PERTAMA">First Party (AIESEC)</option><option value="KEDUA">Second Party (partner)</option></select></div>
        <template v-if="f.monetaryKind === 'cash'">
          <div><label>Amount (Rp) <span class="req">*</span></label><input data-k="amount" v-model="f.amount" inputmode="numeric" placeholder="2500000" :class="{ bad: bad('amount') }"></div>
          <div><label>Bank name <span class="req">*</span></label><input data-k="bankName" v-model="f.bankName" :class="{ bad: bad('bankName') }"></div>
          <div><label>Account number <span class="req">*</span></label><input data-k="bankAccount" v-model="f.bankAccount" :class="{ bad: bad('bankAccount') }"></div>
          <div><label>Account holder <span class="req">*</span></label><input data-k="bankHolder" v-model="f.bankHolder" :class="{ bad: bad('bankHolder') }"></div>
        </template>
        <template v-else>
          <div><label>Item (ID) <span class="req">*</span></label><input data-k="itemId" v-model="f.itemId" placeholder="tumbler" :class="{ bad: bad('itemId') }"></div>
          <div><label>Item (EN) <span class="req">*</span></label><input data-k="itemEn" v-model="f.itemEn" placeholder="tumblers" :class="{ bad: bad('itemEn') }"></div>
          <div><label>Quantity (pcs) <span class="req">*</span></label><input data-k="itemQty" v-model="f.itemQty" type="number" min="1" :class="{ bad: bad('itemQty') }"></div>
          <div><label>Total value (Rp) <span class="req">*</span></label><input data-k="itemValue" v-model="f.itemValue" inputmode="numeric" :class="{ bad: bad('itemValue') }"></div>
          <div><label>Handover place <span class="req">*</span></label><input data-k="handoverPlace" v-model="f.handoverPlace" :class="{ bad: bad('handoverPlace') }"></div>
          <div><label>Delivered by</label>
            <select data-k="deliverer" v-model="f.deliverer"><option value="KEDUA">Second Party (partner)</option><option value="PERTAMA">First Party (AIESEC)</option></select></div>
        </template>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="money" :missing="missing" />
    </div>

    <div class="card" data-sec="period">
      <h2>Agreement period</h2>
      <div class="grid">
        <div><label>Start date <span class="req">*</span></label><input type="date" data-k="startDate" v-model="f.startDate" :class="{ bad: bad('startDate') }"></div>
        <div><label>End date <span class="req">*</span></label><input type="date" data-k="endDate" v-model="f.endDate" :class="{ bad: bad('endDate') }"></div>
        <div v-if="durError" class="full hint err-hint">{{ durError }}</div>
      </div>
          <CustomFields v-model="f.custom" doc="loa" sec="period" :missing="missing" />
    </div>

    <CustomSections v-model="f.custom" doc="loa" :missing="missing" />
    <div class="card" data-sec="number">
      <h2>Letter number</h2>
      <ol class="steps">
        <li><b>Download the draft</b> and check it. The number shows as <span class="pill">[NUMBER BY FGL]</span>.
          <div class="actions" style="margin-top:8px"><button class="btn ghost" :disabled="busy" @click="generate(false)">Download draft (.docx)</button></div>
          <template v-if="links">
            <div class="drive-row">
              <button type="button" class="btn ghost" id="saveDrive" :disabled="driveBusy" @click="saveToDrive">{{ driveBusy ? 'Saving to Drive…' : driveUrl ? 'Save again to Drive' : 'Save draft to Drive' }}</button>
              <template v-if="driveUrl">
                <a :href="driveUrl" target="_blank" rel="noopener" class="linkish" id="driveLink">Open the draft ↗</a>
                <button type="button" class="btn ghost small" id="copyDrive" @click="copyDrive">{{ driveCopied ? 'Copied ✓' : 'Copy doc link' }}</button>
              </template>
              <span class="hint" id="driveWhere">{{ driveUrl ? `Saved in ${driveWhere || request.Department} → ${driveFolder}` : `Goes to ${request.Department}’s Drive folder (or ER’s LoA folder if ${request.Department} has none)` }}; anyone with the link can view. Every downloaded draft goes there too.</span>
            </div>
            <div v-if="driveErr" class="msg err" id="driveErr">{{ driveErr }}</div>
          </template></li>
        <li><b>Request the number from FGL.</b> Click a value to copy it, then paste it into the form.
          <div class="req-grid" id="fglRequest">
            <div v-for="(v, k) in request" :key="k" class="req-item" :class="{ copied: copied === k, wide: !k.startsWith('Full') && !k.startsWith('Contact') && !k.startsWith('Dep') && !k.startsWith('Func') && k !== R_CON && k !== R_AMT, editable: editableReq(k) }"
              :title="editableReq(k) ? '' : `Copy ${k}`" :data-req="k" @click="!editableReq(k) && copy(k, v)">
              <span class="req-k">{{ k }}<button v-if="overriddenReq(k)" type="button" class="req-reset" title="Back to the value from the form" @click.stop="resetReq(k)">Reset</button></span>
              <input v-if="k.startsWith('Second')" v-model="recipientReq" class="req-input" id="reqRecipient" aria-label="Second Party/Recipient">
              <span v-else-if="k === 'Department'" class="req-dept"><select v-model="deptSelect" class="req-input" id="reqDept" aria-label="Department"><option v-for="d in REQ_DEPTS" :key="d" :value="d">{{ d }}</option><option value="__other">Other…</option></select>
                <input v-if="deptSelect === '__other'" v-model="deptReq" class="req-input" id="reqDeptOther" placeholder="e.g. EB" aria-label="Other department"></span>
              <select v-else-if="k.startsWith('Purpose')" v-model="purposeReq" class="req-input" id="reqPurpose" aria-label="Purpose/Type of Letter">
                <option v-for="o in purposeOptions" :key="o" :value="o">{{ o }}</option></select>
              <template v-else-if="k === R_AMT"><input  v-model="amountReq" class="req-input" id="reqAmount" inputmode="numeric" aria-label="Amount of money involved" :placeholder="paidMoney ? 'e.g. Rp5.000.000,00' : 'Rp0,00'" :class="{ bad: amountTried && amountNeeded }" @blur="fixAmount"><span v-if="amountTried && amountNeeded" class="field-note bad-note" id="reqAmountNeed">Type the amount: this letter involves money.</span></template>
              <span v-else-if="k === R_CON" class="seg mini req-yn" id="reqConsult"><button v-for="o in ['Yes', 'No']" :key="o" type="button" :data-v="o" :class="{ on: v === o }" @click.stop="f.reqConsult = o === 'No' ? '' : o">{{ o }}</button></span>
              <span v-else class="req-v">{{ v }}</span>
              <button type="button" class="req-copy" :aria-label="`Copy ${k}`" @click.stop="copy(k, v)">
                <svg v-if="copied !== k" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
                <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </button>
            </div>
          </div>
          <template v-if="links">
            <div class="actions">
              <button type="button" class="btn red" id="openPrefilled" :disabled="prefillBusy" @click="openPrefilled">{{ prefillBusy ? 'Preparing…' : 'Open pre-filled request form ↗' }}</button>
              <a class="btn red" :href="links.letterTracker" target="_blank" rel="noopener">Check the Letter Tracker ↗</a>
            </div>
            <p v-if="prefill" class="hint" id="prefillInfo">
              <template v-if="prefill.filled.length">Filled in for you: {{ prefill.filled.map((x) => x.question).join(', ') }}. </template>
              <template v-if="prefill.skipped.length">Check these yourself: {{ prefill.skipped.join(', ') }}. </template>
              <template v-if="prefill.error">{{ prefill.error }}</template> Then press Submit on the form.</p>
            <RecentLetters />
          </template>
          <span v-else class="off">Form and tracker links are off in development mode.</span></li>
        <li><b>Paste the number from the Letter Tracker</b> and download the final file.
          <div class="grid" style="margin-top:8px">
            <div><input data-k="number" v-model="f.number" placeholder="Empty until FGL gives the number" :class="{ bad: bad('number') }">
              <div class="hint">Paste it exactly as FGL wrote it in the Letter Tracker. It looks like 000/UI/{{ numberDept }}/LOA/{{ numberMonth }}/{{ numberYear }}, with FGL’s number at the front.</div></div>
            <div><button class="btn" :disabled="busy" @click="generate(true)">Download final (.docx)</button></div>
          </div>
          <div v-if="pdfBusy || pdfUrl || pdfErr" class="drive-row" id="pdfRow">
            <span v-if="pdfBusy" class="hint">Saving the PDF in the ER Drive…</span>
            <template v-else-if="pdfUrl">
              <a :href="pdfUrl" target="_blank" rel="noopener" class="linkish" id="pdfLink">Open the PDF in Drive ↗</a>
              <button type="button" class="btn ghost small" id="copyPdf" @click="copyPdf">{{ pdfCopied ? 'Copied ✓' : 'Copy PDF link' }}</button>
            </template>
            <span v-else class="msg err">{{ pdfErr }}</span>
          </div></li>
        <li><b>Request the signatures on Sign.com.</b> Upload the final file and send it to the signers.
          <div v-if="links" class="actions" style="margin-top:8px">
            <a class="btn red" id="openSignCom" :href="links.signCom || 'https://sign.com/'" target="_blank" rel="noopener">Open Sign.com (request signatures) ↗</a>
          </div>
          <span v-else class="off">The Sign.com link is off in development mode.</span>
          <StampCard /></li>
      </ol>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>
      <button class="btn ghost small" @click="reset">Clear form</button>
    </div>
  </WithPreview>
</template>

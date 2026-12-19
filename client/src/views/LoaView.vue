<script setup>
import StampCard from '../components/StampCard.vue';
import WithPreview from '../components/WithPreview.vue';
import { loaPreviewData } from '../preview/data.js';
import { computed, ref, watch } from 'vue';
import { duration, numberRequest, missingLoa, checkLoaPairs, NUMBER_RE, contactText } from '@shared/logic.js';
import { download } from '../api.js';
import { loaFieldsFromPartner } from '@shared/partners.js';
import * as PK from '@shared/packages.js';
import { useLocal, user, userForServer, config, links, partners, loadPartners, today, profileBlocks } from '../store.js';
import PairList from '../components/PairList.vue';
import ExampleCarousel from '../components/ExampleCarousel.vue';
import { OBLIGATIONS_FIRST, OBLIGATIONS_SECOND, LOA_PURPOSES, LETTER_TYPES, } from '../examples.js';

const obl1 = ref(null), obl2 = ref(null);
const otherPurpose = ref(false);

const blank = {
  kind: 'non', signerDept: 'ER', loaPurpose: 'Partnership', signDate: today(),
  partnerName: '', partnerAddress: '', partnerSectorId: '', partnerSectorEn: '',
  partnerRep: '', partnerRepGender: 'f', partnerRepTitleId: '', partnerRepTitleEn: '',
  coordSame: true, coordName: '', coordTitleId: '', coordTitleEn: '', coordPhone: '', coordEmail: '', coordAddress: '',
  obl1Id: '', obl1En: '', obl2Id: '', obl2En: '', planFixed: false, plansId: '', plansEn: '',
  monetaryKind: 'cash', receiver: 'PERTAMA', amount: '', bankName: '', bankAccount: '', bankHolder: '',
  itemId: '', itemEn: '', itemQty: '', itemValue: '', handoverPlace: '', deliverer: 'KEDUA',
  startDate: '', endDate: '', number: '',
  pkgSet: '', pkg: '', pkgBase: '', pkgBaseSet: '', pkgSnap: '', // package set shown; tier picked ('' | tier id | personal) and its set
  reqRecipient: '', reqPurpose: '', // hand edits to FGL's number request ('' = from the form)
  proker: false, // proker partner: no logo placement in any obligation or package
  mirror: false, mirrorSnap: '', // Second Party "Same as package" (kept in sync with the First Party numbers)
};
const f = useLocal('loaDraft', blank);
const missing = ref([]);
const bad = (k) => missing.value.includes(k);
const msg = ref(null);
const busy = ref(false);
const pairErr = ref(false);

const signer = computed(() => config.signers[f.value.signerDept] || {});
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
  dept: user.value.dept, func: user.value.func || '(set in Settings)',
}));
// Second Party and Purpose can be changed by hand for FGL's form (Reset goes back to what the LoA says).
const R_REC = 'Second Party/Recipient', R_PUR = 'Purpose/Type of Letter';
const request = computed(() => ({ ...baseRequest.value,
  [R_REC]: f.value.reqRecipient || baseRequest.value[R_REC], [R_PUR]: f.value.reqPurpose || baseRequest.value[R_PUR] }));
const editableReq = (k) => k === R_REC || k === R_PUR;
const overriddenReq = (k) => (k === R_REC && f.value.reqRecipient && f.value.reqRecipient !== baseRequest.value[R_REC])
  || (k === R_PUR && f.value.reqPurpose && f.value.reqPurpose !== baseRequest.value[R_PUR]);
function resetReq(k) { if (k === R_REC) f.value.reqRecipient = ''; else f.value.reqPurpose = ''; }
const recipientReq = computed({ get: () => request.value[R_REC], set: (v) => { f.value.reqRecipient = v; } });
const purposeReq = computed({ get: () => request.value[R_PUR], set: (v) => { f.value.reqPurpose = v === baseRequest.value[R_PUR] ? '' : v; } });
const purposeOptions = computed(() => {
  const names = [...new Set([...LOA_PURPOSES, f.value.loaPurpose?.trim()].filter(Boolean))];
  const opts = names.flatMap((n) => [`LoA - ${n} (Monetary)`, `LoA - ${n} (Non-Monetary)`]);
  return [...new Set([baseRequest.value[R_PUR], ...opts])];
});
const partnerNames = computed(() => partners.value.map((p) => p.name));

// Picking a partner from the shared database fills in their details.
const matched = computed(() => {
  const n = f.value.partnerName.trim().toLowerCase();
  return n ? partners.value.find((p) => p.name.toLowerCase() === n) : null;
});
// Only when the name is typed/picked, so reopening a draft doesn't overwrite what was edited.
watch(() => f.value.partnerName, () => { if (matched.value) Object.assign(f.value, loaFieldsFromPartner(matched.value)); });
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

const copied = ref('');
function copy(k, v) { navigator.clipboard?.writeText(v); copied.value = k; setTimeout(() => (copied.value = ''), 1200); }

async function generate(final) {
  msg.value = null;
  const gate = profileBlocks();
  if (gate) { msg.value = { ok: false, text: gate }; return; }
  pairErr.value = false;
  missing.value = missingLoa(f.value);
  if (final && !NUMBER_RE.test(f.value.number.trim())) missing.value.push('number');
  if (missing.value.length) {
    msg.value = { ok: false, text: final && bad('number') && missing.value.length === 1
      ? 'Paste the number FGL assigned in the Letter Tracker, e.g. 041/UI/ER/LOA/XII/2026.'
      : `Please fill in the ${missing.value.length} field(s) marked in red.` };
    return;
  }
  const pairMsg = checkLoaPairs(f.value);
  if (pairMsg) { pairErr.value = true; msg.value = { ok: false, text: pairMsg }; return; }
  busy.value = true;
  try {
    const name = await download('/loa', { form: f.value, final, user: userForServer() });
    msg.value = { ok: true, text: final
      ? `Downloaded "${name}". Next: request the signatures on Sign.com (step 4).`
      : `Downloaded "${name}". Next: submit the Letter Number Request (step 2).` };
    loadPartners();
  } catch (e) {
    missing.value = e.missing || [];
    pairErr.value = /point \d+: the/.test(e.message);
    msg.value = { ok: false, text: e.message };
  } finally { busy.value = false; }
}
function reset() { if (confirm('Clear this LoA form?')) { f.value = { ...blank, signDate: today() }; missing.value = []; msg.value = null; } }
</script>

<template>
  <WithPreview v-model:focus="focusSec" v-model:active="activeField" :template="f.kind === 'mon' ? 'loa_monetary' : 'loa_nonmonetary'" :build="buildPreview" :deps="previewDeps">
    <div class="card" data-sec="type">
      <h2>Agreement type</h2>
      <div class="grid">
        <div>
          <label>Template</label>
          <div class="seg">
            <button type="button" :class="{ on: f.kind === 'non' }" @click="f.kind = 'non'">Non-Monetary</button>
            <button type="button" :class="{ on: f.kind === 'mon' }" @click="f.kind = 'mon'">Monetary</button>
          </div>
        </div>
        <div>
          <label>Signed by (First Party)</label>
          <div class="seg">
            <button type="button" :class="{ on: f.signerDept === 'ER' }" @click="f.signerDept = 'ER'">External Relations</button>
            <button type="button" :class="{ on: f.signerDept === 'BD' }" @click="f.signerDept = 'BD'">Business Development</button>
          </div>
          <div v-if="!signer.name" class="hint">Set the signatory in Settings</div>
        </div>
        <div>
          <label>LoA purpose</label>
          <select v-model="purposeSelect" id="purposeSelect">
            <option v-for="p in LOA_PURPOSES" :key="p" :value="p">{{ p }}</option>
            <option value="__other">Other…</option>
          </select>
          <input v-if="purposeSelect === '__other'" data-k="loaPurpose" v-model="f.loaPurpose" placeholder="e.g. Venue Partner" style="margin-top:6px" id="purposeOther">
        </div>
        <div><label>Signing date <span class="req">*</span></label><input type="date" data-k="signDate" v-model="f.signDate" :class="{ bad: bad('signDate') }"></div>
      </div>
    </div>

    <div class="card" data-sec="partner">
      <h2>Second Party</h2>
      <div class="grid">
        <div class="full"><label>Partner's legal name <span class="req">*</span></label>
          <input data-k="partnerName" v-model="f.partnerName" list="savedPartners" placeholder="PT Contoh Sejahtera" :class="{ bad: bad('partnerName') }">
          <datalist id="savedPartners"><option v-for="n in partnerNames" :key="n" :value="n" /></datalist>
          <div v-if="matched" class="hint ok-hint" id="partnerMatched">Filled in from the Partners database<span v-if="matched.updatedBy"> (last updated by {{ matched.updatedBy }}, {{ fmtDate(matched.updatedAt) }})</span>.</div></div>
        <div class="full"><label>Registered address <span class="req">*</span></label><input data-k="partnerAddress" v-model="f.partnerAddress" placeholder="Jl. Jend. Sudirman Kav. 52-53, Senayan, Kebayoran Baru, Jakarta Selatan 12190" :class="{ bad: bad('partnerAddress') }"></div>
        <div><label>Business sector (ID) <span class="req">*</span></label><input data-k="partnerSectorId" v-model="f.partnerSectorId" placeholder="bidang teknologi pendidikan" :class="{ bad: bad('partnerSectorId') }"></div>
        <div><label>Business sector (EN) <span class="req">*</span></label><input data-k="partnerSectorEn" v-model="f.partnerSectorEn" placeholder="the education technology industry" :class="{ bad: bad('partnerSectorEn') }"></div>
        <div><label>Representative (signer) name <span class="req">*</span></label><input data-k="partnerRep" v-model="f.partnerRep" placeholder="Rina Pratiwi" :class="{ bad: bad('partnerRep') }"></div>
        <div><label>Representative is</label>
          <select data-k="partnerRepGender" v-model="f.partnerRepGender"><option value="f">female (her)</option><option value="m">male (his)</option><option value="x">not specified (their)</option></select></div>
        <div><label>Representative title (ID) <span class="req">*</span></label><input data-k="partnerRepTitleId" v-model="f.partnerRepTitleId" placeholder="Manajer Pemasaran" :class="{ bad: bad('partnerRepTitleId') }"></div>
        <div><label>Representative title (EN) <span class="req">*</span></label><input data-k="partnerRepTitleEn" v-model="f.partnerRepTitleEn" placeholder="Marketing Manager" :class="{ bad: bad('partnerRepTitleEn') }"></div>
      </div>
    </div>

    <div class="card" data-sec="coord">
      <h2>Partner coordinator (Pasal Koordinator)</h2>
      <label class="check" style="margin-bottom:10px"><input type="checkbox" data-k="coordSame" v-model="f.coordSame"> Same person as the representative</label>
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
    </div>

    <div class="card" data-sec="obl">
      <h2>Obligations</h2>
      <h3 class="list-title">First Party (AIESEC) obligations <span class="req">*</span></h3>
      <div class="pkg-groups" role="tablist" aria-label="Package set">
        <div v-for="g in setGroups" :key="g.dept" class="pkg-group" :class="`dept-${g.dept.toLowerCase()}`">
          <span class="dept-tag">{{ g.dept }}</span>
          <div class="seg pkg-sets">
            <button v-for="x in g.sets" :key="x.id" type="button" role="tab" :aria-selected="pkgSet.id === x.id" :class="{ on: pkgSet.id === x.id }"
              :title="x.label" @click="f.pkgSet = x.id">{{ shortSet(x.label) }}</button>
          </div>
        </div>
      </div>
      <label class="check proker-check" id="prokerCheck"><input type="checkbox" v-model="f.proker" data-k="proker">
        <span><b>Proker</b> <span class="hint">· proker partners can’t have their logo placed on our materials, so logo points are left out</span></span></label>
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
      <ExampleCarousel :items="firstExamples" title="Examples from past LoAs" @add="obl1.add($event)" />
      <PairList ref="obl1" data-k="obl1" v-model:id="f.obl1Id" v-model:en="f.obl1En" :marks="pkgMarks" :check="bad('obl1Id') || bad('obl1En') || pairErr"
        placeholder-id="Tulis kewajiban PIHAK PERTAMA…" placeholder-en="Write the FIRST PARTY’s obligation…" />
      <div class="list-head" style="margin-top:22px">
        <h3 class="list-title">Second Party (partner) obligations <span class="req">*</span></h3>
        <button type="button" role="checkbox" :aria-checked="f.mirror" class="mirror-btn" :class="[`m-${baseMetal}`, { on: f.mirror }]" id="sameAsPackage"
          :disabled="!canMirror && !f.mirror" :title="canMirror ? '' : 'Pick a package with points the partner can give back'" @click="sameAsPackage">
          <span class="mirror-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>Same as package</button>
      </div>
      <ExampleCarousel :items="OBLIGATIONS_SECOND" title="Examples from past LoAs" @add="obl2.add($event)" />
      <PairList ref="obl2" data-k="obl2" v-model:id="f.obl2Id" v-model:en="f.obl2En" :marks="pkgMarks" :check="bad('obl2Id') || bad('obl2En') || pairErr"
        placeholder-id="Tulis kewajiban PIHAK KEDUA…" placeholder-en="Write the SECOND PARTY’s obligation…" />
    </div>

    <div class="card" data-sec="plans">
      <h2>Cooperation plans (Pasal 4)</h2>
      <label class="check"><input type="checkbox" data-k="planFixed" v-model="f.planFixed"> The schedule / activities are already agreed</label>
      <div v-if="f.planFixed" style="margin-top:12px">
        <PairList data-k="plans" v-model:id="f.plansId" v-model:en="f.plansEn" :check="bad('plansId') || bad('plansEn') || pairErr"
          placeholder-id="Unggahan feeds Instagram tentang acara X pada 5 Desember 2026." placeholder-en="Instagram feed post about event X on 5th December 2026." />
      </div>
    </div>

    <div v-if="f.kind === 'mon'" class="card" data-sec="money">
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
    </div>

    <div class="card" data-sec="period">
      <h2>Agreement period</h2>
      <div class="grid">
        <div><label>Start date <span class="req">*</span></label><input type="date" data-k="startDate" v-model="f.startDate" :class="{ bad: bad('startDate') }"></div>
        <div><label>End date <span class="req">*</span></label><input type="date" data-k="endDate" v-model="f.endDate" :class="{ bad: bad('endDate') }"></div>
        <div v-if="durError" class="full hint err-hint">{{ durError }}</div>
      </div>
    </div>

    <div class="card" data-sec="number">
      <h2>Letter number</h2>
      <ol class="steps">
        <li><b>Download the draft</b> and check it. The number shows as <span class="pill">[NUMBER BY FGL]</span>.
          <div class="actions" style="margin-top:8px"><button class="btn ghost" :disabled="busy" @click="generate(false)">Download draft (.docx)</button></div></li>
        <li><b>Request the number from FGL.</b> Click a value to copy it, then paste it into the form.
          <div class="req-grid" id="fglRequest">
            <div v-for="(v, k) in request" :key="k" class="req-item" :class="{ copied: copied === k, wide: !k.startsWith('Full') && !k.startsWith('Contact') && !k.startsWith('Dep') && !k.startsWith('Func'), editable: editableReq(k) }"
              :title="editableReq(k) ? '' : `Copy ${k}`" :data-req="k" @click="!editableReq(k) && copy(k, v)">
              <span class="req-k">{{ k }}<button v-if="overriddenReq(k)" type="button" class="req-reset" title="Back to the value from the form" @click.stop="resetReq(k)">Reset</button></span>
              <input v-if="k.startsWith('Second')" v-model="recipientReq" class="req-input" id="reqRecipient" aria-label="Second Party/Recipient">
              <select v-else-if="k.startsWith('Purpose')" v-model="purposeReq" class="req-input" id="reqPurpose" aria-label="Purpose/Type of Letter">
                <option v-for="o in purposeOptions" :key="o" :value="o">{{ o }}</option></select>
              <span v-else class="req-v">{{ v }}</span>
              <button type="button" class="req-copy" :aria-label="`Copy ${k}`" @click.stop="copy(k, v)">
                <svg v-if="copied !== k" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
                <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </button>
            </div>
          </div>
          <div v-if="links" class="actions">
            <a class="btn red" :href="links.numberForm" target="_blank" rel="noopener">Open Letter Number Request form ↗</a>
            <a class="btn red" :href="links.letterTracker" target="_blank" rel="noopener">Check the Letter Tracker ↗</a>
          </div>
          <span v-else class="off">Form and tracker links are off in development mode.</span></li>
        <li><b>Paste the number from the Letter Tracker</b> and download the final file.
          <div class="grid" style="margin-top:8px">
            <div><input data-k="number" v-model="f.number" placeholder="041/UI/ER/LOA/XII/2026" :class="{ bad: bad('number') }">
              <div class="hint">Format: 000/UI/DEPT/LOA/ROMAN-MONTH/YEAR</div></div>
            <div><button class="btn" :disabled="busy" @click="generate(true)">Download final (.docx)</button></div>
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

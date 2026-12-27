<script setup>
// Settings → Information: how ERBD Site works, for everyone. Developers can add their own entries ("+ New info").
import { ref } from 'vue';
import { api } from '../api.js';
import { isDeveloper } from '../store.js';

const QA = [
  { q: 'Sign-in and the Terms & Conditions', a: [
    'Everyone uses the site password and agrees to the Terms & Conditions with their nickname; developers can see who agreed and when. You stay signed in for 30 days in a browser. When the password changes, everyone signs in again.',
    'Five wrong passwords lock that connection for 15 minutes.',
    'Developer access (the developer key in Settings) lasts 3 hours per browser.'] },
  { q: 'Who has the developer key, and who can change what?', a: [
    'VP of External Relations, VP of Business Development, Stakeholder Manager and LCP have the developer key.',
    'Everyone: partners, LoAs, MoMs, press releases, MKT requests, Infoblasting bookings, support requests, physical marketing bookings, tracker submissions, LoA examples and feedback.',
    'ER: adds physical marketing opportunities.',
    'Developers only: signatories, FGL links, passwords, functionals, packages, document templates, the Google connection and spreadsheets, ESSM automation, support e-mail lists and the e-mail wording, the ToR template, Instagram, MKT messages and key, themes, the site logo, targets and this Information list.',
    'Nicknames can’t be changed after the first step; ask a developer. Note that the site trusts the nickname you give: please use your own.'] },
  { q: 'Letter of Agreement', a: [
    'Pick Partnership (non-monetary or monetary) or Speaker (voluntary or paid). Each kind keeps its own obligation lists. Speaker LoAs are named “[Speaker LoA] AIESEC in UI x {speaker}”, partnership LoAs “[LoA] AIESEC in UI x {partner}”.',
    'Examples from past LoAs are folded until you click them. “+ New example” adds one for everyone (in both languages).',
    'Step 1: download the draft and save it to Drive. Step 2: request the number from FGL (click a value to copy it; the department, purpose, recipient, amount and consultation can be changed). Step 3: paste the number and download the final file.',
    'The amount for FGL’s form comes from Pasal 5, else the Rupiah amounts in Pasal 2–3, else Rp0,00.',
    '“Latest in the Letter Tracker” reads FGL’s tracker (LoA or Letters tab) for your department.'] },
  { q: 'Where do files go in Drive?', a: [
    'By the department a letter is numbered under: PR, NM, OR, SBG, EwA and iCX have their own folder (drafts as Google Docs in TEMPLATE; numbered PDFs in FEB-JUL or AUG-JAN › Q1/Q2 Signed … › AIESEC in UI x Partner). LS goes to LeadSeries; Join AIESEC and Global Village have one folder each. Anyone else: ER’s LoA folder, by quarter.',
    'Proof photos (ExRep, MedApp, Collabs) go to the proof folder, one folder a month. Support request ToRs and files go to the support folder.',
    'Settings (developers) shows the whole structure as a diagram.'] },
  { q: 'Where are my drafts?', a: [
    'LoA, MoM and press release drafts (the tabs) are kept in your browser and copied to the server every couple of minutes, so a developer can bring one back from Settings → Draft backups if your browser loses it. They’re also mirrored to the backup spreadsheet.',
    'Finished documents are in History and in Drive.'] },
  { q: 'Product Support: support requests', a: [
    'A functional or an OC asks ER’s teams (Network Maintenance, Public Relations, Outreach) and/or BD’s SBG. Company visits, agendas, transportation, speaking sessions and venues need terms of reference: a PDF/Word file, a link, or both (make it accessible to commenters). “See a template” has the ToR template.',
    'Everyone on the chosen teams gets an e-mail. Anyone can move a request along (Sent → In progress → In discussion → Secured, or Rejected, finding another). Only who asked can edit or remove it; removing tells the teams it’s cancelled.',
    'A secured request can be logged in Collabs as an initiative.'] },
  { q: 'Product Support: physical marketing opportunities', a: [
    'ER adds info session and info booth opportunities: event-based (fixed days) or general (a period to pick a day from, with a number of slots).',
    'Book from the calendar (click a day with an opening) or with “Book a slot”: your department, the project(s), the date, manpower and materials needed (for MKT and FO), and your evaluation / notes.',
    'The opportunity’s PIC is e-mailed, and you get a ready message to send them. Who booked and the PIC can cancel a booking.'] },
  { q: 'ExRep, MedApp and Collabs', a: [
    'Pick the month at the top. The leaderboard shows valid entries against the month’s target, plus invalid ones and those still waiting for national. The podium counts each person’s valid entries; first place gets the certificate.',
    'Proof: drop a photo (saved to Drive) or paste a link. ExRep proof must show an AIESEC attribute: a lanyard, a jacket or another AIESEC logo.',
    'MedApp shows posts that tag @besignificant.ui (when Instagram is connected): “Use” fills the form.',
    '“Compare with other LCs” reads every LC’s tab one by one and says which it’s checking; the result is kept for 5 minutes.'] },
  { q: 'When are the trackers and sheets updated?', a: [
    'ESSM: in automatic mode, a few seconds after a partner is added, changed or re-raised. Contacts only go from the site to ESSM, never back.',
    'Every morning at 08:00 WIB: the partner backup sheet and draft backups are refreshed, and ESSM is checked again in automatic mode.',
    'Marketing synergy and the Infoblasting Tracker: the moment a request or booking is sent.',
    'ExRep, MedApp and Collabs: written the moment a submission is sent; national’s verdicts and comments are read each time the page opens or is refreshed. National locks their trackers while checking; a locked tracker is reported and nothing is lost.',
    'FGL’s Letter and MoM Trackers: read each time the LoA or MoM page shows them.'] },
  { q: 'Press release slots', a: [
    'Anyone can add or edit a media slot (changes are listed under the slots); national slots can only be added by developers. A slot can be unlimited, a number of times a month, or in total; a used-up slot can’t be picked until it frees up.',
    'National slots use national’s format; other slots get the release on our letterhead.'] },
  { q: 'Who can delete a partner?', a: [
    'Only developers. A removed partner goes to “Removed” and can be restored. Every change is recorded under the partner.'] },
  { q: 'Deadlines for MKT requests', a: [
    'IG Story: at least 3 days before posting. IG Feed: the Content Brief at least 7 days before (under 14 days, check with MKT first). Under 7 days only with MKT’s permission key.'] },
  { q: 'Why isn’t a partner on the logo wall?', a: [
    'Only partners of the wall’s year, with a category, a logo, and a contract that hasn’t ended are shown. “No logo placement obligation” also keeps a partner off.'] },
];

// entries developers add
const extra = ref([]); const editing = ref(-1); const draft = ref({ q: '', a: '' }); const err = ref(''); const saving = ref(false);
api('/info').then((r) => { extra.value = r.items || []; }).catch(() => {});
function startNew() { draft.value = { q: '', a: '' }; editing.value = extra.value.length; err.value = ''; }
function startEdit(i) { draft.value = { q: extra.value[i].q, a: extra.value[i].a.join('\n') }; editing.value = i; err.value = ''; }
async function save(list) {
  saving.value = true; err.value = '';
  try { extra.value = (await api('/info', { method: 'PUT', body: { items: list } })).items; editing.value = -1; } catch (e) { err.value = e.message; } finally { saving.value = false; }
}
function saveDraft() {
  if (!draft.value.q.trim() || !draft.value.a.trim()) { err.value = 'Write the question and the answer.'; return; }
  const list = [...extra.value]; list[editing.value] = { q: draft.value.q, a: draft.value.a.split(/\n+/) };
  save(list);
}
function remove(i) { if (window.confirm(`Remove “${extra.value[i].q}”?`)) save(extra.value.filter((_, j) => j !== i)); }
</script>

<template>
  <div class="card" id="infoCard">
    <div class="tr-head"><div><h2>Information</h2>
      <p class="sub">How ERBD Site works: who can do what, and when things update.</p></div>
      <button v-if="isDeveloper" type="button" class="btn small" id="infoNew" @click="startNew">+ New info</button></div>
    <div v-if="isDeveloper && editing >= 0" class="info-edit" id="infoEdit">
      <label>Question or title</label><input v-model="draft.q" id="infoQ" placeholder="e.g. Who to contact for the Google connection?">
      <label>Answer <span class="opt">(each line becomes a point)</span></label><textarea v-model="draft.a" id="infoA" rows="4" />
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="actions"><button type="button" class="btn ghost small" @click="editing = -1">Cancel</button><button type="button" class="btn small" id="infoSave" :disabled="saving" @click="saveDraft">{{ saving ? 'Saving…' : 'Save' }}</button></div>
    </div>
    <details v-for="(x, i) in extra" :key="`x${i}`" class="info-qa info-added">
      <summary>{{ x.q }}<span v-if="isDeveloper" class="info-tools"><button type="button" class="linkish" @click.prevent="startEdit(i)">Edit</button><button type="button" class="linkish" @click.prevent="remove(i)">Remove</button></span></summary>
      <ul><li v-for="(a, j) in x.a" :key="j">{{ a }}</li></ul>
    </details>
    <details v-for="(x, i) in QA" :key="i" class="info-qa">
      <summary>{{ x.q }}</summary>
      <ul><li v-for="(a, j) in x.a" :key="j">{{ a }}</li></ul>
    </details>
  </div>
</template>

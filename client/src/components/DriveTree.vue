<script setup>
// Where ERBD Site puts files in Drive: one tree per kind of folder set in Settings.
const TREES = [
  { root: 'Functional folder', eg: 'PR, NM, OR, SBG, EwA, iCX', tint: '#1a73e8', rows: [
    { d: 0, n: 'TEMPLATE', note: 'LoA drafts and MoMs, as Google Docs', file: true },
    { d: 0, n: 'FEB-JUL / AUG-JAN', note: 'the semester' },
    { d: 1, n: 'Q1 Signed PR / Q2 Signed PR', note: 'the quarter of the semester' },
    { d: 2, n: 'AIESEC in UI x Partner', note: 'numbered LoA and MoM, as PDFs', file: true },
  ] },
  { root: 'Project folder', eg: 'Join AIESEC, LeadSeries, Global Village', tint: '#8e24aa', rows: [
    { d: 0, n: 'TEMPLATE', note: 'drafts, as Google Docs', file: true },
    { d: 0, n: 'AIESEC in UI x Partner', note: 'the PDFs (not split by semester)', file: true },
  ] },
  { root: 'Everyone else', eg: 'departments with no folder of their own', tint: '#5f6368', rows: [
    { d: 0, n: 'Q1 (Feb-Apr) … Q4 (Nov-Jan)', note: 'drafts and PDFs, by quarter', file: true },
  ] },
  { root: 'A partner’s folder', eg: 'AIESEC in UI x Partner (where the contract is)', tint: '#f2a900', rows: [
    { d: 0, n: 'LoA and MoM', note: 'the signed PDFs', file: true },
    { d: 0, n: 'SnD', note: 'every SnD proof: IG Story, Broadcast, Adlibs…', file: true },
    { d: 0, n: 'Post-partnership', note: 'the newsletter and survey screenshots (one each)', file: true },
  ] },
  { root: 'SnD folder', eg: 'for partners with no contract link in the Database', tint: '#b38600', rows: [
    { d: 0, n: 'AIESEC in UI x Partner', note: 'same as above' },
    { d: 1, n: 'SnD / Post-partnership', note: 'the proofs', file: true },
    { d: 0, n: 'Newsletters', note: 'each quarter’s newsletter PDF', file: true },
  ] },
  { root: 'Speaker files folder', eg: 'MoM speaker briefing and speaker LoA', tint: '#0b8f8a', rows: [
    { d: 0, n: 'Speaker name', note: 'their MoM and LoA PDFs (not sent to ESSM)', file: true },
  ] },
  { root: 'Proof photos folder', eg: 'ExRep, MedApp, Collabs uploads', tint: '#2f8f3a', rows: [
    { d: 0, n: 'ExRep 2026-12 / MedApp 2026-12 / Collabs 2026-12', note: 'one folder a month', file: true },
  ] },
  { root: 'Support requests folder', eg: 'ToRs and files people attach', tint: '#e8710a', rows: [
    { d: 0, n: 'Terms of reference {dept} {date}', note: 'and files added to a request', file: true },
    { d: 0, n: 'Templates', note: 'the ToR template', file: true },
  ] },
];
</script>
<template>
  <div class="dtree" id="driveTree" aria-label="Where ERBD Site saves files in Drive">
    <div v-for="t in TREES" :key="t.root" class="dtree-box" :style="{ '--t': t.tint }">
      <div class="dtree-root"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></svg>
        <span><b>{{ t.root }}</b><small>{{ t.eg }}</small></span></div>
      <ul class="dtree-list">
        <li v-for="(r, i) in t.rows" :key="i" :style="{ '--d': r.d }">
          <span class="dtree-name" :class="{ leaf: r.file }"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></svg>{{ r.n }}</span>
          <small>{{ r.note }}</small></li>
      </ul>
    </div>
  </div>
</template>

<script setup>
// Developers: the logo in the top bar and on the sign-in page. Waits in the floating panel until applied.
import { computed, ref } from 'vue';
import { config, loaderYear } from '../store.js';
import { stage, unstage, pendingOf } from '../devChanges.js';
import { siteLogoSrc } from '../siteLogo.js';

const waiting = computed(() => pendingOf('siteLogo'));
const src = computed(() => (waiting.value ? (waiting.value.payload.reset ? '/logo.png' : waiting.value.payload.url) : siteLogoSrc.value));
const err = ref('');
const input = ref(null);
function pick(e) {
  const file = e.target.files?.[0]; e.target.value = '';
  err.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { err.value = 'Use a PNG, JPG or WebP image.'; return; }
  if (file.size > 2 * 1024 * 1024) { err.value = 'Keep the logo under 2 MB.'; return; }
  stage({ key: 'siteLogo', kind: 'siteLogo', label: 'Replace the site logo', count: 1, payload: { blob: file, url: URL.createObjectURL(file) } });
}
// the year on the Makara loading animation
const yearWaiting = computed(() => pendingOf('loaderYear'));
const yearShown = computed(() => yearWaiting.value?.payload.year || loaderYear.value);
const yearDraft = ref('');
const yearErr = computed(() => (yearDraft.value && !/^\d{4}$/.test(yearDraft.value.trim()) ? 'Give a 4-digit year, e.g. 2027.' : ''));
function stageYear() {
  const y = yearDraft.value.trim(); if (!/^\d{4}$/.test(y)) return;
  if (y === loaderYear.value) unstage('loaderYear');
  else stage({ key: 'loaderYear', kind: 'loaderYear', label: `Loading animation year: ${y}`, count: 1, payload: { year: y } });
  yearDraft.value = '';
}
const useBuiltIn = () => stage({ key: 'siteLogo', kind: 'siteLogo', label: 'Use the built-in logo', count: 1, payload: { reset: true } });
</script>

<template>
  <div class="card" id="siteLogoCard">
    <h2>Site logo</h2>
    <p class="sub">Shown in the top bar and on the sign-in page. A square PNG with a transparent background looks best.</p>
    <div class="logo-row">
      <div class="logo-prev"><img :src="src" alt="Site logo" id="siteLogoPreview"></div>
      <div class="actions">
        <button type="button" class="btn small" id="replaceSiteLogo" @click="input.click()">Upload a new logo</button>
        <button v-if="config.siteLogo" type="button" class="btn ghost small" id="siteLogoReset" @click="useBuiltIn">Use the built-in logo</button>
        <input ref="input" type="file" accept="image/png,image/jpeg,image/webp" hidden id="siteLogoFile" @change="pick">
      </div>
    </div>
    <div v-if="waiting" class="pending-tag">Not applied yet · <button type="button" class="linkish" @click="unstage('siteLogo')">Undo</button></div>
    <div v-if="err" class="msg err">{{ err }}</div>

    <h3 class="mk-year-h">Loading animation year</h3>
    <p class="sub">The year under “makara” in the loading animation (sign-in, signing in, tabs loading).</p>
    <div class="mk-year-row">
      <div class="mk-year-prev" aria-hidden="true"><makara-page contained clear :loading="true" :year="yearShown" /></div>
      <div>
        <div class="actions"><input v-model="yearDraft" id="loaderYearInput" inputmode="numeric" maxlength="4" :placeholder="yearShown" style="width:90px" @keydown.enter.prevent="stageYear">
          <button type="button" class="btn small" id="loaderYearSet" :disabled="!yearDraft || !!yearErr" @click="stageYear">Change year</button></div>
        <p class="hint">Now: <b id="loaderYearNow">{{ loaderYear }}</b></p>
        <div v-if="yearWaiting" class="pending-tag">Not applied yet ({{ yearWaiting.payload.year }}) · <button type="button" class="linkish" @click="unstage('loaderYear')">Undo</button></div>
        <div v-if="yearErr" class="msg err">{{ yearErr }}</div>
      </div>
    </div>
  </div>
</template>

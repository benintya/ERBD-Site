<script setup>
// Developers: the logo in the top bar and on the sign-in page. Waits in the floating panel until applied.
import { computed, ref } from 'vue';
import { config } from '../store.js';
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
  </div>
</template>

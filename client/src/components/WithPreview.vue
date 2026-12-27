<script setup>
// Two columns: the form (slot) on the left, the live document on the right.
// The card being edited (data-sec="…") is highlighted in the document. On narrow screens the
// preview opens full screen from a button.
import { ref, defineAsyncComponent } from 'vue';
// Loaded only when the preview is first shown (docx-preview + docxtemplater are ~400 KB).
const DocPreview = defineAsyncComponent(() => import('./DocPreview.vue'));
import { previewOn } from '../store.js';

defineProps({ template: String, build: Function, photos: Array, deps: { default: null } });
const focus = defineModel('focus', { default: '' });
const active = defineModel('active', { default: null }); // { k, row } of the field being typed in
const mobileOpen = ref(false);
const hide = () => { if (mobileOpen.value) mobileOpen.value = false; else previewOn.value = false; };
const show = () => { previewOn.value = true; };
function track(e) {
  const t = e.target;
  const sec = t.closest?.('[data-sec]')?.dataset.sec;
  if (sec && sec !== focus.value) focus.value = sec;
  const k = t.closest?.('[data-k]')?.dataset.k || null;
  const r = t.closest?.('[data-row]')?.dataset.row;
  const row = r === undefined ? null : Number(r);
  if (k !== active.value?.k || row !== active.value?.row) active.value = k ? { k, row } : null;
}
</script>

<template>
  <div class="split" :class="{ on: previewOn, rail: !previewOn, open: mobileOpen }">
    <div class="split-form" @focusin="track" @pointerdown="track"><slot /></div>
    <aside v-if="previewOn || mobileOpen" class="split-preview" aria-label="Document preview">
      <div class="pv-bar">
        <span><b>Preview</b></span>
        <button class="btn ghost small pv-hide" @click="hide">{{ mobileOpen ? 'Close' : 'Hide' }} <span aria-hidden="true">›</span></button>
      </div>
      <DocPreview :template="template" :build="build" :photos="photos || []" :deps="deps" />
    </aside>
    <!-- hidden preview: a full-height rail on the right that pulls the page open again -->
    <button v-if="!previewOn" type="button" class="pv-rail" id="showPreview" aria-label="Show the document preview" title="Show the document preview" @click="show">
      <span class="pv-rail-chev" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7" /></svg></span><span class="pv-rail-t">Preview</span>
    </button>
    <button class="btn pv-fab mobile" @click="mobileOpen = true">Preview</button>
  </div>
</template>

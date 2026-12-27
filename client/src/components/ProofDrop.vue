<script setup>
// Proof: drop a photo (saved in the proof folder in Drive; its link goes into the field) or paste a link.
import { ref } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';
const link = defineModel({ type: String });
const props = defineProps({ kind: String, title: String, inputId: String, bad: Boolean, placeholder: { type: String, default: 'https://drive.google.com/…' } });
const preview = ref(''); const busy = ref(false); const err = ref(''); const over = ref(false); const ok = ref(false);
async function take(file) {
  err.value = ''; ok.value = false;
  if (!file) return;
  if (!/^image\/(jpeg|png|webp|heic)$/.test(file.type)) { err.value = 'Use a JPG, PNG or WebP photo.'; return; }
  if (file.size > 8 * 1024 * 1024) { err.value = 'That photo is over 8 MB.'; return; }
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = URL.createObjectURL(file);
  busy.value = true;
  try {
    const fd = new FormData(); fd.append('file', file, file.name); fd.append('kind', props.kind); fd.append('by', user.value.name || ''); fd.append('title', props.title || '');
    const r = await api('/proof', { method: 'POST', body: fd });
    link.value = r.url; ok.value = true;
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
const onDrop = (e) => { over.value = false; take(e.dataTransfer?.files?.[0]); };
const onPick = (e) => { take(e.target.files?.[0]); e.target.value = ''; };
</script>
<template>
  <div class="proof-row">
    <label class="proof-drop" :class="{ over, busy, has: preview }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
      <img v-if="preview" :src="preview" alt="Proof photo">
      <span v-else class="pd-empty"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-8 8" /></svg>
        <b>Drop a photo</b><small>or click to choose</small></span>
      <span v-if="busy" class="pd-state">Uploading…</span><span v-else-if="ok" class="pd-state ok">Saved in Drive ✓</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :id="inputId ? `${inputId}File` : undefined" @change="onPick">
    </label>
    <div class="proof-link"><input v-model="link" :id="inputId" :placeholder="placeholder" :class="{ bad }">
      <p class="hint">A photo you drop is saved in the proof folder in Drive (anyone with the link can view it) and its link goes here.</p>
      <p v-if="err" class="hint err-hint">{{ err }}</p></div>
  </div>
</template>

<script setup>
// Drop a file (saved in Drive by `endpoint`; its link goes in the box) or paste a link.
import { ref, computed } from 'vue';
import { api } from '../api.js';
const link = defineModel({ type: String });
const props = defineProps({ endpoint: String, fields: Object, accept: { type: String, default: 'application/pdf' }, kinds: { type: String, default: 'PDF' }, inputId: String, bad: Boolean,
  placeholder: { type: String, default: 'https://drive.google.com/…' }, hint: String, maxMb: { type: Number, default: 8 } });
const busy = ref(false); const err = ref(''); const over = ref(false); const ok = ref(''); const fname = ref('');
async function take(file) {
  err.value = ''; ok.value = '';
  if (!file) return;
  const types = props.accept.split(',').map((x) => x.trim());
  if (!types.includes(file.type)) { err.value = `Only ${props.kinds}.`; return; }
  if (file.size > props.maxMb * 1024 * 1024) { err.value = `That file is over ${props.maxMb} MB.`; return; }
  busy.value = true; fname.value = file.name;
  try {
    const fd = new FormData(); fd.append('file', file, file.name);
    for (const [k, v] of Object.entries(props.fields || {})) fd.append(k, v ?? '');
    const r = await api(props.endpoint, { method: 'POST', body: fd });
    link.value = r.url; ok.value = r.folder ? `Saved in Drive (${r.folder}) ✓` : 'Saved in Drive ✓';
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
const openUrl = computed(() => { const u = String(link.value || '').trim(); return /^https?:\/\/\S+$/.test(u) ? u : ''; });
const onDrop = (e) => { over.value = false; take(e.dataTransfer?.files?.[0]); };
const onPick = (e) => { take(e.target.files?.[0]); e.target.value = ''; };
</script>
<template>
  <div class="fdrop">
    <label class="fdrop-zone" :class="{ over, busy, done: ok }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V4M7 8.5l5-4.5 5 4.5M5 15v4h14v-4" /></svg>
      <span>{{ busy ? 'Uploading…' : ok ? fname : `Drop a ${kinds} or click` }}</span>
      <input type="file" :accept="accept" class="sr-only" :id="inputId ? `${inputId}File` : undefined" @change="onPick">
    </label>
    <div class="fdrop-linkrow">
      <input v-model="link" class="fdrop-link" :id="inputId" :placeholder="placeholder" :class="{ bad }">
      <a class="icon-btn fdrop-open" :class="{ off: !openUrl }" :href="openUrl || undefined" target="_blank" rel="noopener" :aria-disabled="!openUrl" :tabindex="openUrl ? 0 : -1"
        :title="openUrl ? 'Open the link (Drive)' : 'Paste or drop a file first'" aria-label="Open the link" @click="!openUrl && $event.preventDefault()">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg></a>
    </div>
    <p v-if="err" class="hint err-hint">{{ err }}</p><p v-else-if="ok" class="hint ok-hint">{{ ok }}</p><p v-else-if="hint" class="hint">{{ hint }}</p>
  </div>
</template>

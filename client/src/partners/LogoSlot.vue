<script setup>
// One logo version of a partner (main / dark-mode / black & white): drop or pick an image, or paste a link.
// The new image is staged until the partner is saved. Only developers can remove a stored logo.
import { ref, computed } from 'vue';
import { toLogoPng, logoFromLink } from './logo.js';

const props = defineProps({
  variant: { type: String, required: true },
  label: { type: String, required: true },
  current: { type: String, default: '' },   // URL of the stored logo
  staged: { type: Object, default: null },  // { blob, url, sourceUrl }
  canRemove: Boolean,
});
const emit = defineEmits(['stage', 'remove']);
const over = ref(false);
const busy = ref(false);
const err = ref('');
const link = ref('');
const shown = computed(() => props.staged?.url || props.current);
const dark = computed(() => props.variant === 'dark');

async function take(blob, sourceUrl = '') {
  err.value = ''; busy.value = true;
  try {
    const png = sourceUrl ? blob : await toLogoPng(blob);
    emit('stage', { blob: png, url: URL.createObjectURL(png), sourceUrl });
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
function onFile(e) { const f = e.target.files?.[0]; if (f) take(f); e.target.value = ''; }
async function onDrop(e) {
  over.value = false;
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) return take(f);
  const url = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain');
  if (url && /^https?:\/\//i.test(url.trim())) { link.value = url.trim(); useLink(); } else err.value = 'Drop an image file or an image link.';
}
async function useLink() {
  if (!link.value.trim()) return;
  err.value = ''; busy.value = true;
  try { const r = await logoFromLink(link.value.trim()); emit('stage', { blob: r.blob, url: URL.createObjectURL(r.blob), sourceUrl: r.sourceUrl }); link.value = ''; }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <div class="logo-slot" :class="[`ls-${variant}`, { over }]" :data-variant="variant"
    @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
    <div class="ls-head"><b>{{ label }}</b><span v-if="staged" class="pill">new, saved with the partner</span></div>
    <label class="ls-stage" :class="{ dark }">
      <img v-if="shown" :src="shown" :alt="label">
      <span v-else class="ls-empty">{{ busy ? 'Reading…' : 'Drop an image here or click to choose' }}</span>
      <input type="file" accept="image/*" class="sr-only" @change="onFile">
    </label>
    <form class="ls-link" @submit.prevent="useLink">
      <input v-model="link" type="url" placeholder="…or paste an image link" :aria-label="`${label}: image link`">
      <button class="btn ghost small" type="submit" :disabled="!link || busy">Use link</button>
    </form>
    <div v-if="err" class="msg err">{{ err }}</div>
    <button v-if="canRemove && current && !staged" type="button" class="btn ghost small danger" @click="emit('remove')">Remove logo</button>
  </div>
</template>

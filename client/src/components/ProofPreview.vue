<script setup>
// The proof behind a row, shown as a picture when it's a Google Drive file (its thumbnail) or an image link,
// otherwise as a link card. Clicking opens it.
import { computed, ref } from 'vue';
const props = defineProps({ url: String });
const failed = ref(false);
const driveId = computed(() => String(props.url || '').match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/)?.[1]);
const src = computed(() => (driveId.value ? `https://drive.google.com/thumbnail?id=${driveId.value}&sz=w480` : /\.(png|jpe?g|webp|gif)(\?|$)/i.test(props.url || '') ? props.url : ''));
const host = computed(() => { try { return new URL(props.url).hostname.replace(/^www\./, ''); } catch { return 'link'; } });
const kind = computed(() => (/drive\.google\.com\/drive\/folders/.test(props.url || '') ? 'Drive folder' : /docs\.google\.com\/(document|presentation)/.test(props.url || '') ? 'Google file' : host.value));
</script>
<template>
  <a v-if="url" :href="url" target="_blank" rel="noopener" class="proof" :class="{ pic: src && !failed }">
    <img v-if="src && !failed" :src="src" alt="Proof" loading="lazy" referrerpolicy="no-referrer" @error="failed = true">
    <span v-else class="proof-chip"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg><span class="proof-t">{{ kind }}</span><span class="proof-arr">↗</span></span>
  </a>
</template>

<script setup>
// The AIESEC in UI stamp under the Sign.com step: everyone downloads it; only developers replace it (PNG only).
// A developer's replacement waits in the floating panel until applied.
import { computed, ref, watch } from 'vue';
const props = defineProps({ prefix: { type: String, default: '' } }); // a second copy on the page (MoM) gets other ids
const pid = (x) => (props.prefix ? `${props.prefix}${x[0].toUpperCase()}${x.slice(1)}` : x);
import { isDeveloper } from '../store.js';
import { stage, unstage, pendingOf, appliedTick } from '../devChanges.js';

const bust = ref(Date.now());
watch(appliedTick, () => (bust.value = Date.now()));
const waiting = computed(() => pendingOf('stamp'));
const src = computed(() => waiting.value?.payload.url || `/api/stamp?v=${bust.value}`);
const err = ref('');
const input = ref(null);

async function pick(e) {
  const file = e.target.files?.[0]; e.target.value = '';
  err.value = '';
  if (!file) return;
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isPng = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => head[i] === b);
  if (!isPng) { err.value = 'The stamp has to be a PNG.'; return; }
  if (file.size > 3 * 1024 * 1024) { err.value = 'Keep the stamp under 3 MB.'; return; }
  stage({ key: 'stamp', kind: 'stamp', label: 'Replace the AIESEC stamp', count: 1, payload: { blob: file, url: URL.createObjectURL(file) } });
}
</script>

<template>
  <div class="stamp-card" :id="pid('stampCard')">
    <div class="stamp-img"><img :src="src" alt="AIESEC in UI stamp"></div>
    <div class="stamp-body">
      <strong>AIESEC in UI stamp</strong>
      <span class="hint">PNG with a transparent background, to put on the LoA in Sign.com.</span>
      <div class="actions">
        <a class="btn small" :id="pid('downloadStamp')" href="/api/stamp?download=1" download="AIESEC in UI stamp.png">Download stamp (PNG)</a>
        <template v-if="isDeveloper">
          <button type="button" class="btn ghost small" :id="pid('replaceStamp')" @click="input.click()">Replace stamp</button>
          <input ref="input" type="file" accept="image/png" hidden :id="pid('stampFile')" @change="pick">
        </template>
      </div>
      <div v-if="waiting" class="pending-tag">New stamp, not applied · <button type="button" class="linkish" @click="unstage('stamp')">Undo</button></div>
      <div v-if="err" class="msg err">{{ err }}</div>
    </div>
  </div>
</template>

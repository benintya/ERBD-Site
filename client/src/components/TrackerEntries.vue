<script setup>
// The month's rows, one card each, newest first: verdict, title, who sent it, national's note and comments, the proof.
// Beside the leaderboard the list is as tall as the leaderboard and fades out; "Show all" opens it.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ProofPreview from './ProofPreview.vue';
import StatusBadge from './StatusBadge.vue';
const TONE = { valid: 'ok', invalid: 'bad', waiting: 'info', logged: 'info' };
const props = defineProps({ entries: Array, comments: Array, title: Function, showStatus: { type: Boolean, default: true } });
const all = ref(false);
const box = ref(null);
const overflow = ref(false);
const latest = computed(() => [...(props.entries || [])].reverse());
const LABEL = { valid: 'Valid', invalid: 'Invalid', waiting: 'Waiting', logged: 'Logged' };
const measure = () => { const el = box.value; overflow.value = !!el && el.scrollHeight > el.clientHeight + 4; };
let ro = null;
onMounted(() => { ro = new ResizeObserver(measure); if (box.value) ro.observe(box.value); measure(); });
onBeforeUnmount(() => ro?.disconnect());
watch(() => props.entries, async () => { all.value = false; await nextTick(); measure(); });
const hidden = computed(() => {
  if (!overflow.value || !box.value) return 0;
  const lim = box.value.getBoundingClientRect().bottom - 60;
  return [...box.value.children].filter((c) => c.getBoundingClientRect().top > lim).length || 1;
});
</script>

<template>
  <div class="tr-entries" :class="{ open: all, fits: !overflow }">
    <div class="tr-scroll" ref="box">
      <div v-if="!entries?.length" class="hint">Nothing in this month yet.</div>
      <div v-for="e in latest" :key="e.row" class="tr-card" :class="showStatus ? e.status : 'logged'" :data-row="e.row">
        <div class="tr-board">
          <div class="tr-card-main">
            <StatusBadge :tone="showStatus ? TONE[e.status] : 'info'" :label="showStatus ? LABEL[e.status] : 'Collab'" />
            <b class="tr-title">{{ title(e) }}</b>
            <span v-if="e.by" class="tr-by"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>{{ e.by }}</span>
            <div v-if="e.note || e.feedback?.length" class="tr-fb">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
              <div><p v-if="e.note" class="tr-note"><b>NST:</b> {{ e.note }}</p>
                <p v-for="(f, i) in e.feedback || []" :key="i" class="tr-note tr-cmt">{{ f }}</p></div>
            </div>
          </div>
          <ProofPreview :url="e.link" />
        </div>
      </div>
    </div>
    <button v-if="overflow && !all" type="button" class="tr-more" @click="all = true">Show all {{ latest.length }} ▾</button>
    <button v-else-if="all" type="button" class="tr-more less" @click="all = false">Show less ▴</button>
    <details v-if="comments?.length" class="tr-comments">
      <summary>Comments from NST in the tracker ({{ comments.length }})</summary>
      <div v-for="(c, i) in comments" :key="i" class="tr-comment">
        <b>{{ c.author || 'Someone' }}</b><span v-if="c.quoted" class="hint"> on “{{ c.quoted }}”</span>: {{ c.content }}
        <div v-for="(r, j) in c.replies" :key="j" class="hint">↳ {{ r.author }}: {{ r.content }}</div>
      </div>
    </details>
  </div>
</template>

<script setup>
// Blog article requests: who checks articles on which day (national's marketing team), drafts in tabs, and our requests.
import { provide, ref, watch } from 'vue';
import { api } from '../api.js';
import DraftTabs from './DraftTabs.vue';
import BlogWriter from './BlogWriter.vue';
import { scheduleText, lineUrl, waUrl } from '@shared/blog.js';

const props = defineProps({ active: Boolean });
const cfg = ref(null); const items = ref([]); const err = ref('');
async function load() {
  try { const [c, r] = await Promise.all([api('/blog/config'), api('/blog/requests')]); cfg.value = c; items.value = r.items; } catch (e) { err.value = e.message; }
}
let done = false;
watch(() => props.active, (a) => { if (a && !done) { done = true; load(); } }, { immediate: true });
provide('blog', { reload: load });
const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
</script>

<template>
  <div class="blog-page" id="blogRequest">
    <div v-if="err" class="msg err">{{ err }}</div>
    <div v-if="cfg" class="card blog-pics" data-sec="blog-pics">
      <h2>Blog PICs <span class="hint">· national marketing team, SEO check</span></h2>
      <div class="blog-pic-row">
        <div v-for="p in cfg.pics" :key="p.name" class="blog-pic" :class="{ on: cfg.onDuty && cfg.onDuty.name === p.name }">
          <b>{{ p.name }}</b><span v-if="cfg.onDuty && cfg.onDuty.name === p.name" class="badge">{{ cfg.onDuty.later ? 'Next' : 'Today' }}</span>
          <span class="hint">{{ scheduleText(p) }}</span>
          <span class="blog-pic-links"><a v-if="p.line" :href="lineUrl(p.line)" target="_blank" rel="noopener">LINE {{ p.line }}</a><a v-if="p.wa" :href="waUrl(p.wa)" target="_blank" rel="noopener">WhatsApp {{ p.wa }}</a></span>
        </div>
      </div>
    </div>
    <DraftTabs kind="blog" :comp="BlogWriter" :active="active" label="article" storage-key="blogDraft" />
    <div class="card" data-sec="blog-requests"><h2>Our blog requests</h2>
      <p v-if="!items.length" class="hint">None yet.</p>
      <div v-for="(r, i) in items" :key="i" class="blog-req"><a :href="r.docUrl" target="_blank" rel="noopener">{{ r.title }}</a>
        <span class="hint">{{ r.by }}{{ r.dept ? ` (${r.dept})` : '' }} · to {{ r.pic }} · {{ when(r.at) }}</span></div>
    </div>
  </div>
</template>

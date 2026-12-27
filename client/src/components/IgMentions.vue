<script setup>
// Potential media appearances: the latest Instagram posts that tag our account (official Graph API). Copy a post's
// link, or use it to fill the form.
import { ref, watch } from 'vue';
import { api } from '../api.js';
const props = defineProps({ active: Boolean });
const emit = defineEmits(['use']);
const data = ref(null); const busy = ref(false); const copied = ref('');
async function load(fresh = false) { busy.value = true; try { data.value = await api(`/instagram/tags${fresh ? '?fresh=1' : ''}`); } catch (e) { data.value = { error: e.message, posts: [] }; } finally { busy.value = false; } }
watch(() => props.active, (a) => { if (a && !data.value) load(); }, { immediate: true });
async function copy(p) { try { await navigator.clipboard.writeText(p.link); copied.value = p.id; setTimeout(() => (copied.value = ''), 1500); } catch { window.prompt('Copy this link:', p.link); } }
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }) : '');
</script>
<template>
  <div class="ig-panel" id="igMentions">
    <div class="tr-head"><div><h3 class="ig-title">Potential media appearances</h3>
      <p class="hint">@{{ data?.handle || 'besignificant.ui' }}’s latest tagged posts</p></div>
      <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" title="Refresh" aria-label="Refresh" @click="load(true)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button></div>
    <div v-if="data?.setup" class="ig-setup hint">Not connected yet. A developer adds the Instagram account’s user ID and access token in Settings → Instagram (the account must be a Business or Creator account linked to a Facebook Page).</div>
    <div v-else-if="data?.error" class="msg err">{{ data.error }}</div>
    <p v-else-if="data && !data.posts.length" class="hint">No tagged posts found.</p>
    <div v-else class="ig-grid" :class="{ fades: (data?.posts || []).length > 6 }">
      <div v-for="p in (data?.posts || []).slice(0, 9)" :key="p.id" class="ig-post" :title="p.caption">
        <img v-if="p.image" :src="p.image" :alt="`Post by @${p.by}`" loading="lazy" referrerpolicy="no-referrer">
        <span class="ig-by">@{{ p.by }} · {{ day(p.at) }}</span>
        <div class="ig-acts"><button type="button" class="ig-btn" @click="copy(p)">{{ copied === p.id ? 'Copied ✓' : 'Copy link' }}</button>
          <button type="button" class="ig-btn use" @click="emit('use', p)">Use</button></div>
      </div>
    </div>
    <a :href="`https://www.instagram.com/${data?.handle || 'besignificant.ui'}/tagged/`" target="_blank" rel="noopener" class="ig-open">Open @{{ data?.handle || 'besignificant.ui' }} ↗</a>
  </div>
</template>

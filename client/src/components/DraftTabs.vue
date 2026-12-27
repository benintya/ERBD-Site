<script setup>
// Browser-style draft tabs for documents (LoA, MoM, MKT request): each visitor keeps several drafts in this browser,
// one per tab. Each draft is saved on its own; the first tab keeps the draft from before tabs existed.
import { nextTick } from 'vue';
import { useLocal } from '../store.js';

const props = defineProps({ kind: String, comp: Object, active: Boolean, label: String, storageKey: String });
const MAX = 10;
const state = useLocal(`tabs.${props.kind}`, { list: [{ id: 'main', title: '' }], cur: 'main' });
if (!state.value.list?.length) state.value.list = [{ id: 'main', title: '' }];
if (!state.value.list.some((t) => t.id === state.value.cur)) state.value.cur = state.value.list[0].id;

const draftKey = (id) => (id === 'main' ? props.storageKey : `${props.storageKey}.${id}`);
const setTitle = (id, title) => { const t = state.value.list.find((x) => x.id === id); if (t && t.title !== title) t.title = title; };
function add() {
  if (state.value.list.length >= MAX) return;
  const id = Math.random().toString(36).slice(2, 9);
  state.value.list.push({ id, title: '' });
  state.value.cur = id;
}
async function close(id) {
  const t = state.value.list.find((x) => x.id === id);
  if (t?.title && !window.confirm(`Close “${t.title}”? This draft will be deleted.`)) return;
  const i = state.value.list.findIndex((x) => x.id === id);
  if (state.value.list.length === 1) { // the last tab: start it over
    const fresh = Math.random().toString(36).slice(2, 9);
    state.value.list = [{ id: fresh, title: '' }]; state.value.cur = fresh;
  } else {
    state.value.list.splice(i, 1);
    if (state.value.cur === id) state.value.cur = state.value.list[Math.max(0, i - 1)].id;
  }
  await nextTick(); // after the form has closed, so it doesn't save itself again
  try { localStorage.removeItem(`erbd.${draftKey(id)}`); } catch { /* private mode */ }
}
</script>

<template>
  <div class="dtabs" :data-kind="kind">
    <div class="dtab-strip" role="tablist" :aria-label="`${label} drafts`">
      <div v-for="t in state.list" :key="t.id" class="dtab" :class="{ on: t.id === state.cur }" role="tab" :aria-selected="t.id === state.cur"
        :title="t.title || `New ${label}`" tabindex="0" @click="state.cur = t.id" @keydown.enter="state.cur = t.id">
        <span class="dtab-t">{{ t.title || `New ${label}` }}</span>
        <button type="button" class="dtab-x" :aria-label="`Close ${t.title || `New ${label}`}`" @click.stop="close(t.id)">×</button>
      </div>
      <button type="button" class="dtab-add" :disabled="state.list.length >= MAX" :title="`New ${label}`" :aria-label="`New ${label}`" @click="add">+</button>
    </div>
    <div class="dtab-panel">
      <!-- each tab keeps its own form (photos, finished screens…) while you look at another one -->
      <KeepAlive :max="MAX"><component :is="comp" :key="state.cur" :draft-key="draftKey(state.cur)" :active="active" @title="(v) => setTitle(state.cur, v)" /></KeepAlive>
    </div>
  </div>
</template>

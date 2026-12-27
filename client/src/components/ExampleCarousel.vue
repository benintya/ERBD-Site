<script setup>
// Example cards, folded away until someone opens them. "Copy" puts the text on the clipboard, "+ Add" drops it into
// the list below. With a listKey, members can add their own examples (shared with everyone).
import { computed, ref } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';
import { sharedExamples, loadExamples } from '../examplesStore.js';

const props = defineProps({
  items: { type: Array, required: true }, // [{ id, en? }] or [{ text }]
  title: { type: String, default: 'Examples' },
  listKey: { type: String, default: '' },
  bilingual: { type: Boolean, default: true },
  startOpen: { type: Boolean, default: false },
});
const emit = defineEmits(['add']);
const strip = ref(null);
const copied = ref(-1);
const open = ref(props.startOpen);
if (props.listKey) loadExamples();
const added = computed(() => (props.listKey ? sharedExamples.value[props.listKey] || [] : []));
const all = computed(() => [...added.value, ...props.items]);
function toggle() { open.value = !open.value; if (open.value && props.listKey) loadExamples(); }

function copy(item, i) {
  const text = item.text ?? (item.en ? `${item.id}\n${item.en}` : item.id);
  navigator.clipboard?.writeText(text);
  copied.value = i; setTimeout(() => (copied.value = -1), 1000);
}
const scroll = (dir) => strip.value?.scrollBy({ left: dir * 300, behavior: 'smooth' });
// adding one
const adding = ref(false); const nid = ref(''); const nen = ref(''); const err = ref(''); const saving = ref(false);
async function save() {
  err.value = '';
  if (!nid.value.trim() || (props.bilingual && !nen.value.trim())) { err.value = props.bilingual ? 'Write it in both languages.' : 'Write the example.'; return; }
  saving.value = true;
  try {
    const r = await api('/examples', { body: { key: props.listKey, id: nid.value, en: nen.value, by: user.value.name || '' } });
    sharedExamples.value = r.examples; nid.value = ''; nen.value = ''; adding.value = false;
  } catch (e) { err.value = e.message; } finally { saving.value = false; }
}
</script>

<template>
  <div class="examples" :class="{ open }" :data-list="listKey || null">
    <div class="examples-head">
      <button type="button" class="ex-title ex-toggle" :aria-expanded="open" @click="toggle">
        <span class="ex-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h10l4 4v12H5z M15 4v4h4 M8.5 12h7 M8.5 15.5h7" /></svg></span>
        <span><b>{{ title }}</b><small>{{ all.length }} example{{ all.length === 1 ? '' : 's' }} · {{ open ? 'click to hide' : 'click to see' }}</small></span>
        <span class="ex-chev" aria-hidden="true">⌄</span>
      </button>
      <span v-if="open" class="examples-nav">
        <button v-if="listKey" type="button" class="btn ghost small ex-new" @click="adding = !adding">{{ adding ? 'Cancel' : '+ New example' }}</button>
        <button type="button" class="icon-btn sm" aria-label="Previous examples" @click="scroll(-1)">‹</button>
        <button type="button" class="icon-btn sm" aria-label="Next examples" @click="scroll(1)">›</button>
      </span>
    </div>
    <div v-if="open && adding" class="ex-form">
      <textarea v-model="nid" rows="2" :placeholder="bilingual ? 'Bahasa Indonesia' : 'The example'" class="ex-nid" />
      <textarea v-if="bilingual" v-model="nen" rows="2" placeholder="English" class="ex-nen" />
      <div class="ex-form-foot"><span class="hint">Shared with everyone making this kind of LoA. Use “# (angka)” / “# (number)” for numbers that change.</span>
        <button type="button" class="btn small ex-save" :disabled="saving" @click="save">{{ saving ? 'Saving…' : 'Add example' }}</button></div>
      <div v-if="err" class="hint err-hint">{{ err }}</div>
    </div>
    <div v-if="open" ref="strip" class="examples-strip">
      <div v-for="(it, i) in all" :key="i" class="example" :class="{ mine: it.by }">
        <p class="ex-main">{{ it.text ?? it.id }}</p>
        <p v-if="it.en" class="ex-sub">{{ it.en }}</p>
        <small v-if="it.by" class="ex-by">Added by {{ it.by }}</small>
        <div class="ex-actions">
          <button type="button" class="btn ghost small" @click="copy(it, i)">{{ copied === i ? 'Copied ✓' : 'Copy' }}</button>
          <button type="button" class="btn small ex-add" @click="emit('add', it)">+ Add</button>
        </div>
      </div>
    </div>
  </div>
</template>

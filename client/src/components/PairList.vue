<script setup>
// Numbered bilingual points: each row holds the Bahasa Indonesia text and its English translation side by side,
// so the two languages can never drift out of line. Bound to two multi-line strings (v-model:id / v-model:en).
import { ref, watch, computed } from 'vue';
import { toItems, stripMarker, vAutogrow, focusAt, segments, blankMarks } from './listUtils.js';

const props = defineProps({
  id: { type: String, default: '' },
  en: { type: String, default: '' },
  placeholderId: { type: String, default: '' },
  placeholderEn: { type: String, default: '' },
  check: Boolean, // highlight incomplete rows (after a failed generate)
  marks: { type: Function, default: null }, // (line, 'id'|'en') => [{ start, end, cls }] extra colouring, e.g. package numbers
});
const emit = defineEmits(['update:id', 'update:en']);
const root = ref(null);

function build(a, b) {
  const x = toItems(a), y = toItems(b), n = Math.max(x.length, y.length, 1);
  return Array.from({ length: n }, (_, i) => ({ id: x[i] ?? '', en: y[i] ?? '' }));
}
const rows = ref(build(props.id, props.en));
watch(() => [props.id, props.en], ([a, b]) => {
  if (a !== rows.value.map((r) => r.id).join('\n') || b !== rows.value.map((r) => r.en).join('\n')) rows.value = build(a, b);
});
const sync = () => { emit('update:id', rows.value.map((r) => r.id).join('\n')); emit('update:en', rows.value.map((r) => r.en).join('\n')); };
const segs = (text, lang) => segments(text, [...(props.marks ? props.marks(text, lang) : []), ...blankMarks(text)]);
const allEmpty = computed(() => rows.value.every((r) => !r.id.trim() && !r.en.trim()));
const incomplete = computed(() => rows.value.map((r) => !!r.id.trim() !== !!r.en.trim()));

const sel = (lang) => `textarea.${lang}`;
function onEnter(i, lang, e) {
  if (e.isComposing) return;
  rows.value.splice(i + 1, 0, { id: '', en: '' });
  sync(); focusAt(root.value, sel(lang), i + 1);
}
function onBackspace(i, lang, e) {
  const r = rows.value[i];
  if (rows.value.length > 1 && !r.id && !r.en) {
    e.preventDefault(); rows.value.splice(i, 1); sync(); focusAt(root.value, sel(lang), Math.max(0, i - 1), true);
  }
}
function onPaste(i, lang, e) {
  const text = e.clipboardData?.getData('text') || '';
  if (!text.includes('\n')) return;
  e.preventDefault();
  const lines = text.split(/\r?\n/).map(stripMarker).filter(Boolean);
  lines.forEach((line, k) => {
    const idx = i + k;
    if (!rows.value[idx]) rows.value.splice(idx, 0, { id: '', en: '' });
    rows.value[idx][lang] = line;
  });
  sync(); focusAt(root.value, sel(lang), i + lines.length - 1, true);
}
function remove(i) { rows.value.splice(i, 1); if (!rows.value.length) rows.value = [{ id: '', en: '' }]; sync(); }
/** Add a point from an example card. */
function add(item) {
  const last = rows.value[rows.value.length - 1];
  if (!last.id.trim() && !last.en.trim()) Object.assign(last, { id: item.id, en: item.en || '' });
  else rows.value.push({ id: item.id, en: item.en || '' });
  sync();
}
defineExpose({ add });
</script>

<template>
  <div ref="root" class="plist">
    <div class="plist-head"><span /><span class="lang">Bahasa Indonesia</span><span class="lang">English</span><span /></div>
    <div v-for="(r, i) in rows" :key="i" class="plist-row">
      <span class="marker">{{ i + 1 }}.</span>
      <div class="hl">
        <div class="hl-back" aria-hidden="true"><template v-for="(g, k) in segs(r.id, 'id')" :key="k"><mark v-if="g.cls" :class="g.cls">{{ g.t }}</mark><template v-else>{{ g.t }}</template></template>&#8203;</div>
        <textarea v-autogrow rows="1" class="id" :data-row="i" :class="{ bad: check && (allEmpty || (incomplete[i] && !r.id.trim())) }" :value="r.id"
        :placeholder="i === 0 ? placeholderId : ''" @input="r.id = $event.target.value; sync()"
        @keydown.enter.exact.prevent="onEnter(i, 'id', $event)" @keydown.backspace="onBackspace(i, 'id', $event)" @paste="onPaste(i, 'id', $event)" />
      </div>
      <div class="hl">
        <div class="hl-back" aria-hidden="true"><template v-for="(g, k) in segs(r.en, 'en')" :key="k"><mark v-if="g.cls" :class="g.cls">{{ g.t }}</mark><template v-else>{{ g.t }}</template></template>&#8203;</div>
        <textarea v-autogrow rows="1" class="en" :data-row="i" :class="{ bad: check && (allEmpty || (incomplete[i] && !r.en.trim())) }" :value="r.en"
        :placeholder="i === 0 ? placeholderEn : ''" @input="r.en = $event.target.value; sync()"
        @keydown.enter.exact.prevent="onEnter(i, 'en', $event)" @keydown.backspace="onBackspace(i, 'en', $event)" @paste="onPaste(i, 'en', $event)" />
      </div>
      <button v-if="rows.length > 1" type="button" class="x" title="Remove point" tabindex="-1" @click="remove(i)">×</button>
      <span v-else />
    </div>
  </div>
</template>

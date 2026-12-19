<script setup>
// A bullet / numbered list editor bound to a multi-line string (one item per line).
// Enter = new point, Backspace on an empty point = remove it, pasting several lines = several points.
import { ref, watch } from 'vue';
import { toItems, stripMarker, vAutogrow, focusAt } from './listUtils.js';

const props = defineProps({
  modelValue: { type: String, default: '' },
  numbered: Boolean,
  placeholder: { type: String, default: '' },
  bad: Boolean,
});
const emit = defineEmits(['update:modelValue']);
const root = ref(null);
const items = ref(toItems(props.modelValue));

watch(() => props.modelValue, (v) => { if (v !== items.value.join('\n')) items.value = toItems(v); });
const sync = () => emit('update:modelValue', items.value.join('\n'));

function onEnter(i, e) {
  if (e.isComposing) return;
  const el = e.target;
  const before = el.value.slice(0, el.selectionStart), after = el.value.slice(el.selectionEnd);
  items.value.splice(i, 1, before, after);
  sync(); focusAt(root.value, 'textarea', i + 1);
}
function onBackspace(i, e) {
  const el = e.target;
  if (el.selectionStart !== 0 || el.selectionEnd !== 0 || items.value.length < 2) return;
  if (i === 0) {
    if (!items.value[0]) { e.preventDefault(); items.value.splice(0, 1); sync(); focusAt(root.value, 'textarea', 0); }
    return;
  }
  e.preventDefault();
  const prev = items.value[i - 1];
  items.value.splice(i - 1, 2, prev + items.value[i]); // merge into the point above
  sync();
  focusAt(root.value, 'textarea', i - 1).then(() => root.value?.querySelectorAll('textarea')[i - 1]?.setSelectionRange(prev.length, prev.length));
}
function onPaste(i, e) {
  const text = e.clipboardData?.getData('text') || '';
  if (!text.includes('\n')) return;
  e.preventDefault();
  const lines = text.split(/\r?\n/).map(stripMarker).filter(Boolean);
  const cur = items.value[i];
  items.value.splice(i, 1, ...(cur.trim() ? [cur, ...lines] : lines));
  sync(); focusAt(root.value, 'textarea', i + lines.length - (cur.trim() ? 0 : 1), true);
}
function remove(i) { items.value.splice(i, 1); if (!items.value.length) items.value = ['']; sync(); }
/** Add a point (used by example cards): fills an empty last point or appends. */
function add(text) {
  const last = items.value.length - 1;
  if (!items.value[last].trim()) items.value[last] = text; else items.value.push(text);
  sync();
}
defineExpose({ add });
</script>

<template>
  <ol ref="root" class="blist" :class="{ numbered, bad }">
    <li v-for="(it, i) in items" :key="i">
      <span class="marker">{{ numbered ? `${i + 1}.` : '•' }}</span>
      <textarea v-autogrow rows="1" :value="it" :placeholder="i === 0 ? placeholder : ''"
        @input="items[i] = $event.target.value; sync()"
        @keydown.enter.exact.prevent="onEnter(i, $event)"
        @keydown.backspace="onBackspace(i, $event)"
        @paste="onPaste(i, $event)" />
      <button v-if="items.length > 1" type="button" class="x" title="Remove point" tabindex="-1" @click="remove(i)">×</button>
    </li>
  </ol>
</template>

<script setup>
// Swipeable example cards. "Copy" puts the text on the clipboard, "+ Add" drops it into the list below.
import { ref } from 'vue';

const props = defineProps({
  items: { type: Array, required: true }, // [{ id, en? }] or [{ text }]
  title: { type: String, default: 'Examples' },
});
const emit = defineEmits(['add']);
const strip = ref(null);
const copied = ref(-1);

function copy(item, i) {
  const text = item.text ?? (item.en ? `${item.id}\n${item.en}` : item.id);
  navigator.clipboard?.writeText(text);
  copied.value = i; setTimeout(() => (copied.value = -1), 1000);
}
const scroll = (dir) => strip.value?.scrollBy({ left: dir * 300, behavior: 'smooth' });
</script>

<template>
  <div class="examples">
    <div class="examples-head">
      <span class="ex-title">
        <span class="ex-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h10l4 4v12H5z M15 4v4h4 M8.5 12h7 M8.5 15.5h7" /></svg></span>
        <span><b>{{ title }}</b><small>{{ props.items.length }} ready to copy or add · drag or use the arrows</small></span>
      </span>
      <span class="examples-nav">
        <button type="button" class="icon-btn sm" aria-label="Previous examples" @click="scroll(-1)">‹</button>
        <button type="button" class="icon-btn sm" aria-label="Next examples" @click="scroll(1)">›</button>
      </span>
    </div>
    <div ref="strip" class="examples-strip">
      <div v-for="(it, i) in props.items" :key="i" class="example">
        <p class="ex-main">{{ it.text ?? it.id }}</p>
        <p v-if="it.en" class="ex-sub">{{ it.en }}</p>
        <div class="ex-actions">
          <button type="button" class="btn ghost small" @click="copy(it, i)">{{ copied === i ? 'Copied ✓' : 'Copy' }}</button>
          <button type="button" class="btn small ex-add" @click="emit('add', it)">+ Add</button>
        </div>
      </div>
    </div>
  </div>
</template>

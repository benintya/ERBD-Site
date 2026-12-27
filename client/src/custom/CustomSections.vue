<script setup>
// Whole sections developers added to the LoA / MoM form (shown as their own cards).
import { isDeveloper } from '../store.js';
import { sectionsOf, addSection, removeSection } from './state.js';
import CustomFields from './CustomFields.vue';

defineProps({ doc: { type: String, required: true }, missing: { type: Array, default: () => [] } });
const values = defineModel({ type: Object, default: () => ({}) });
function drop(s) { if (confirm(`Remove the section “${s.title}” and its fields?`)) removeSection(s); }
</script>

<template>
  <div v-for="s in sectionsOf(doc)" :key="s.id" class="card custom-section" :data-sec="s.id">
    <h2 v-if="!isDeveloper">{{ s.title }}</h2>
    <div v-else class="cs-head"><input v-model="s.title" class="cs-title" aria-label="Section title">
      <button type="button" class="btn ghost small danger" @click="drop(s)">Remove section</button></div>
    <CustomFields v-model="values" :doc="doc" :sec="s.id" :missing="missing" />
  </div>
  <div v-if="isDeveloper" class="cs-add"><button type="button" class="btn ghost small" :id="`addSection_${doc}`" @click="addSection(doc)">+ Add section</button>
    <span class="hint">Developers only. Added fields fill <code>{x_…}</code> blanks you put in the template.</span></div>
</template>

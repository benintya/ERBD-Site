<script setup>
// The fields developers added to one section of the LoA / MoM form (+ the "Add field" button for developers).
import { ref } from 'vue';
import { isDeveloper } from '../store.js';
import { FIELD_TYPES } from '@shared/custom.js';
import { vAutogrow } from '../components/listUtils.js';
import { fieldsIn, addField, renameField, removeField } from './state.js';

const props = defineProps({ doc: { type: String, required: true }, sec: { type: String, required: true }, missing: { type: Array, default: () => [] } });
const values = defineModel({ type: Object, default: () => ({}) });
const editing = ref('');
const set = (tag, v) => { values.value = { ...values.value, [tag]: v }; };
function add() { editing.value = addField(props.doc, props.sec).id; }
</script>

<template>
  <div v-if="fieldsIn(doc, sec).length || isDeveloper" class="custom-fields" :data-custom-sec="sec">
    <div v-if="fieldsIn(doc, sec).length" class="grid">
      <div v-for="f in fieldsIn(doc, sec)" :key="f.id" :class="{ full: f.type === 'textarea' }" class="cf-field" :data-tag="f.tag">
        <label>{{ f.label }} <span v-if="f.required" class="req">*</span>
          <button v-if="isDeveloper" type="button" class="cf-edit" :title="`Edit “${f.label}”`" @click="editing = editing === f.id ? '' : f.id">Edit</button></label>
        <textarea v-if="f.type === 'textarea'" v-autogrow rows="2" :value="values[f.tag] || ''" :class="{ bad: missing.includes('custom.' + f.tag) }" @input="set(f.tag, $event.target.value)" />
        <select v-else-if="f.type === 'select'" :value="values[f.tag] || ''" :class="{ bad: missing.includes('custom.' + f.tag) }" @change="set(f.tag, $event.target.value)">
          <option value="">Choose…</option><option v-for="o in f.options" :key="o" :value="o">{{ o }}</option></select>
        <input v-else :type="f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'" :value="values[f.tag] || ''"
          :class="{ bad: missing.includes('custom.' + f.tag) }" @input="set(f.tag, $event.target.value)">
        <span v-if="f.hint" class="hint">{{ f.hint }}</span>

        <div v-if="isDeveloper && editing === f.id" class="cf-editor">
          <div class="grid4">
            <div class="s2"><label>Field name</label><input :value="f.label" class="cf-label" @input="renameField(f, $event.target.value)"></div>
            <div><label>Type</label><select v-model="f.type" class="cf-type"><option v-for="t in FIELD_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option></select></div>
            <div class="check-cell"><label class="check"><input v-model="f.required" type="checkbox"> Required</label></div>
            <div v-if="f.type === 'select'" class="s2"><label>Choices <span class="opt">(comma-separated)</span></label>
              <input :value="f.options.join(', ')" class="cf-options" @change="f.options = $event.target.value.split(',').map((x) => x.trim()).filter(Boolean)"></div>
            <div class="s2"><label>Helper text <span class="opt">(optional)</span></label><input v-model="f.hint" maxlength="140"></div>
          </div>
          <p class="hint cf-tag">Put <code>{{ '{' + f.tag + '}' }}</code> in the template where this should appear<template v-if="f.type === 'date'"> (<code>{{ '{' + f.tag + '_en}' }}</code> for the English date)</template>.</p>
          <div class="actions"><button type="button" class="btn small" @click="editing = ''">Done</button>
            <button type="button" class="btn ghost small danger" @click="removeField(f)">Remove field</button></div>
        </div>
      </div>
    </div>
    <button v-if="isDeveloper" type="button" class="btn ghost small cf-add" @click="add">+ Add field</button>
  </div>
</template>

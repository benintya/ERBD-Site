<script setup>
// Make (or change) a custom request section: its name, who it goes to, and its fields.
import { ref } from 'vue';
import { api } from '../api.js';
import { userForServer } from '../store.js';
import { FIELD_TYPES, SECTION_AREAS, cleanSection, sectionError } from '@shared/sections.js';
const props = defineProps({ area: String, section: Object });
const emit = defineEmits(['close', 'saved', 'removed']);
const f = ref(props.section ? JSON.parse(JSON.stringify({ ...props.section, fields: props.section.fields.map((x) => ({ ...x, options: (x.options || []).join(', ') })) }))
  : { area: props.area, name: '', desc: '', to: { name: '', line: '', wa: '' }, fields: [{ label: 'Title', type: 'text', required: true, hint: '', options: '' }] });
const err = ref(''); const busy = ref(false);
const addField = (type = 'text') => f.value.fields.push({ label: '', type, required: false, hint: '', options: '' });
const move = (i, d) => { const l = f.value.fields; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; };
async function save() {
  const x = cleanSection(f.value); const e = sectionError(x); if (e) { err.value = e; return; }
  busy.value = true; err.value = '';
  try {
    const r = props.section ? await api(`/sections/${props.section.id}`, { method: 'PUT', body: { section: x, user: userForServer() } }) : await api('/sections', { body: { section: x, user: userForServer() } });
    emit('saved', r);
  } catch (e2) { err.value = e2.message; } finally { busy.value = false; }
}
async function remove() {
  if (!confirm(`Remove the “${props.section.name}” section for everyone?`)) return;
  try { const r = await api(`/sections/${props.section.id}?by=${encodeURIComponent(userForServer().name || '')}`, { method: 'DELETE' }); emit('removed', r); } catch (e) { err.value = e.message; }
}
</script>
<template>
  <div class="cn-back" @pointerdown.self="emit('close')">
    <div class="cn-card sb-card" id="sectionBuilder" role="dialog" aria-label="New section">
      <div class="cn-head"><b>{{ section ? `Edit “${section.name}”` : `New ${SECTION_AREAS[area]} section` }}</b><button type="button" class="icon-btn" aria-label="Close" @click="emit('close')">×</button></div>
      <p class="hint">A new kind of request, next to the others, for everyone. What people fill in becomes a Google Doc (uploads saved to Drive and linked), a line in the requests list and a ready message.</p>
      <div class="grid">
        <div><label>Section name <span class="req">*</span></label><input v-model="f.name" id="sbName" maxlength="40" placeholder="e.g. TikTok collab"></div>
        <div><label>What it’s for <span class="opt">(optional)</span></label><input v-model="f.desc" id="sbDesc" maxlength="400" placeholder="Shown at the top of the form"></div>
        <div><label>Goes to <span class="opt">(name; empty = {{ area === 'mkt' ? 'MKT team leader' : 'press release contact' }})</span></label><input v-model="f.to.name" id="sbToName"></div>
        <div><label>Their LINE ID</label><input v-model="f.to.line" id="sbToLine"></div>
        <div><label>Their WhatsApp</label><input v-model="f.to.wa" id="sbToWa" inputmode="tel"></div>
      </div>
      <h3 class="list-title">Fields</h3>
      <div class="sb-fields" id="sbFields">
        <div v-for="(x, i) in f.fields" :key="i" class="sb-field">
          <input v-model="x.label" class="sb-label" placeholder="Field name" maxlength="80">
          <select v-model="x.type" class="sb-type"><option v-for="[k, l] in FIELD_TYPES" :key="k" :value="k">{{ l }}</option></select>
          <label class="check sb-req"><input v-model="x.required" type="checkbox"> Required</label>
          <span class="sb-acts"><button type="button" class="icon-btn" title="Move up" @click="move(i, -1)">↑</button><button type="button" class="icon-btn" title="Move down" @click="move(i, 1)">↓</button>
            <button type="button" class="icon-btn danger" title="Remove" @click="f.fields.splice(i, 1)">×</button></span>
          <input v-if="x.type === 'choice'" v-model="x.options" class="sb-opts" placeholder="Choices, separated by commas">
          <input v-model="x.hint" class="sb-hint" placeholder="Hint (optional)" maxlength="160">
        </div>
      </div>
      <div class="sb-add"><span class="hint">Add:</span><button v-for="[k, l] in FIELD_TYPES" :key="k" type="button" class="pr-add-btn" :data-type="k" @click="addField(k)">+ {{ l }}</button></div>
      <p v-if="err" class="msg err" id="sbErr">{{ err }}</p>
      <div class="actions"><button type="button" class="btn" id="sbSave" :disabled="busy" @click="save">{{ section ? 'Save' : 'Add section' }}</button><button type="button" class="btn ghost" @click="emit('close')">Cancel</button>
        <span class="spacer" /><button v-if="section" type="button" class="btn ghost danger" id="sbRemove" @click="remove">Remove section</button></div>
    </div>
  </div>
</template>

<script setup>
// "+ New research": opens straight into a canvas; you type the partner's name in the header and press Enter (or Create).
// Nothing is saved until then, so closing it leaves no empty entry behind.
import { computed, onMounted, reactive, ref, watch } from 'vue';
import MrCanvas from './MrCanvas.vue';
import { api } from '../api.js';
import { user } from '../store.js';
import { MR_STATUSES, statusOf, templateBoard } from '@shared/mr.js';

const props = defineProps({ start: { type: String, default: '' } });
const emit = defineEmits(['close', 'created', 'open']);
const nf = ref({ name: props.start, status: 'researching', pic: user.value.name, blank: false });
const similar = ref(null); const err = ref(''); const busy = ref(false);
const nameEl = ref(null);
// the board as it will start: the template (with the name as you type it), or empty
const board = reactive({ elements: [] });
watch(() => [nf.value.name, nf.value.blank], () => { board.elements.splice(0, board.elements.length, ...(nf.value.blank ? [] : templateBoard(nf.value.name.trim() || 'Partner name').elements)); }, { immediate: true });
const START = MR_STATUSES.filter((x) => !x.hidden && !x.note);
onMounted(() => nameEl.value?.focus());
async function create(force = false) {
  if (nf.value.name.trim().length < 2 || busy.value) return;
  busy.value = true; err.value = '';
  try {
    const out = await api('/mr', { body: { ...nf.value, force, user: { name: user.value.name, dept: user.value.dept } } });
    emit('created', out.item.id);
  } catch (e) { if (e.code === 'similar') similar.value = e.info.match; else err.value = e.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="mr-overlay" id="mrNewOverlay" @pointerdown.self="emit('close')">
    <div class="mr-card mr-newcard" role="dialog" aria-modal="true" aria-label="New research">
      <header class="mr-headbar">
        <div class="mr-titlewrap">
          <input ref="nameEl" v-model="nf.name" class="mr-name" id="mrNewName" maxlength="120" placeholder="Type the partner’s name" aria-label="Partner name"
            :size="Math.max(22, Math.min(70, nf.name.length + 1))" @keydown.enter.prevent="create(false)" @keydown.esc="emit('close')">
        </div>
        <span class="hint mr-newtip">press Enter to create</span>
        <span class="spacer" />
        <div class="mr-topright">
          <button type="button" class="btn small" id="mrNewSave" :disabled="nf.name.trim().length < 2 || busy" @click="create(false)">Create</button>
          <button type="button" class="icon-btn" title="Close" aria-label="Close" @click="emit('close')">×</button>
        </div>
      </header>
      <div class="mr-body">
        <aside class="mr-panel">
          <div class="mr-aka"><label>also known as:</label><span class="mr-akain hint">after it’s created</span></div>
          <section class="mr-statuscard" :style="{ '--c': statusOf(nf.status).color }">
            <div class="mr-status-pick">
              <div class="mr-status-big"><i class="mr-status-dot" />{{ statusOf(nf.status).label }}<svg class="mr-status-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></div>
              <select v-model="nf.status" id="mrNewStatus" class="mr-status-native" aria-label="Status"><option v-for="x in START" :key="x.id" :value="x.id">{{ x.label }}</option></select>
            </div>
          </section>
          <section class="mr-sec"><label class="mr-lab">PIC <span class="hint">(handling it now)</span></label><input v-model="nf.pic" id="mrNewPic" maxlength="40"></section>
          <section class="mr-sec mr-later"><h4>Partner Database</h4><button type="button" class="mr-pick-btn" disabled>Choose <span>▾</span></button></section>
          <section class="mr-sec mr-later"><div class="mr-sec-head"><h4>Contacts</h4><button type="button" class="btn ghost small" disabled>+ Add</button></div><p class="hint">No contacts yet.</p></section>
          <section class="mr-sec"><label class="check"><input v-model="nf.blank" type="checkbox" id="mrNewBlank"> Start with an empty board, e.g. just to mark it as approached</label></section>
          <div v-if="similar" class="pending-note lookalike" id="mrSimilar">Looks like <b>{{ similar.name }}</b>, already here ({{ statusOf(similar.status).label }}{{ similar.pic ? `, PIC ${similar.pic}` : '' }}{{ similar.archived ? ', archived' : '' }}).
            <div class="actions"><button type="button" class="btn small" @click="emit('open', similar.id)">Open it</button>
              <button type="button" class="btn ghost small" id="mrNewAnyway" @click="create(true)">It’s a different partner</button></div></div>
          <p v-if="err" class="error">{{ err }}</p>
        </aside>
        <div class="mr-main"><MrCanvas :board="board" :user="user" :editable="false" partner-id="" :name="nf.name" status="" /></div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Functional, department, LINE and WhatsApp: needed for FGL's Letter Number Request (used in the first-login window and Settings).
import { computed } from 'vue';
import { user, config } from '../store.js';
import { DEPARTMENTS, DEFAULT_FUNCTIONALS } from '@shared/logic.js';

defineProps({ showNote: { type: Boolean, default: true }, check: { type: Boolean, default: false }, idp: { type: String, default: 'pf' } });
const list = computed(() => {
  const l = config.functionals || DEFAULT_FUNCTIONALS;
  return user.value.func && !l.includes(user.value.func) ? [...l, user.value.func] : l; // keep an older free-text value
});
</script>

<template>
  <div class="grid profile-fields">
    <div><label>Department</label><select v-model="user.dept" :id="`${idp}Dept`"><option v-for="d in DEPARTMENTS" :key="d">{{ d }}</option></select></div>
    <div><label>Functional <span class="req">*</span></label>
      <select v-model="user.func" :id="`${idp}Func`" :class="{ bad: check && !user.func }">
        <option value="" disabled>Choose your functional</option>
        <option v-for="x in list" :key="x" :value="x">{{ x }}</option>
      </select></div>
    <div><label>LINE ID <span class="req">*</span></label><input v-model.trim="user.line" :id="`${idp}Line`" placeholder="e.g. benfarrel" maxlength="60" :class="{ bad: check && !user.line }"></div>
    <div><label>WhatsApp number <span class="req">*</span></label><input v-model.trim="user.whatsapp" :id="`${idp}Wa`" inputmode="tel" placeholder="e.g. 0812 3456 7890" maxlength="30" :class="{ bad: check && !user.whatsapp }"></div>
    <div v-if="showNote" class="full privacy-note" :id="`${idp}Note`">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      <span>Your LINE and WhatsApp are only for FGL’s letter number request. They stay in this browser, aren’t saved on ERBD Site and won’t be shared with any other party.</span>
    </div>
  </div>
</template>

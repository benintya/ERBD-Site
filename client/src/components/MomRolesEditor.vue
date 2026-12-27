<script setup>
// Developers: the AIESEC in UI roles offered in the MoM attendance list. Edits wait in the floating panel.
import { ref, watch } from 'vue';
import { config } from '../store.js';
import { stage as queue, unstage, pendingOf, cancelTick } from '../devChanges.js';
import { DEFAULT_MOM_ROLES } from '@shared/logic.js';
import { vAutogrow } from './listUtils.js';

const applied = () => config.momRoles || DEFAULT_MOM_ROLES;
const lines = (t) => [...new Set(t.split('\n').map((x) => x.replace(/^\s+/, '').replace(/\s{2,}$/, ' ')).filter((x) => x.trim()))];
const text = ref(applied().join('\n'));
watch(() => config.momRoles, () => { if (!pendingOf('momRoles')) text.value = applied().join('\n'); });
watch(cancelTick, () => { text.value = applied().join('\n'); });
watch(text, (t) => {
  const next = lines(t); const before = applied();
  const n = next.filter((x) => !before.includes(x)).length + before.filter((x) => !next.includes(x)).length
    + (n0(next, before) ? 1 : 0);
  if (next.length && n) queue({ key: 'momRoles', kind: 'momRoles', label: 'MoM roles', count: n, payload: { roles: next } });
  else unstage('momRoles');
});
// order changed but same items: count it as one change
function n0(a, b) { return a.length === b.length && a.every((x) => b.includes(x)) && a.some((x, i) => x !== b[i]); }
</script>

<template>
  <div class="card" id="momRolesEditor">
    <h2>MoM roles (AIESEC in UI)</h2>
    <p class="sub">Suggestions for “Full role” in the MoM attendance list. One per line; end with a space (like “Team Member of ”) to let people finish it.</p>
    <textarea v-model="text" v-autogrow rows="8" id="momRolesText" class="mono-list"></textarea>
    <p v-if="!lines(text).length" class="hint err-hint">Keep at least one role.</p>
  </div>
</template>

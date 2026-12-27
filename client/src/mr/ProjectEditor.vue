<script setup>
// Edit an AIESEC project (for everyone): name, logo, description, and the weeks and activities of its 4-, 6- and 8-week
// plans (or another length: "Others").
// Each activity has a title, an aim, objectives and a resource link (shown when someone points at it on a card).
import { ref } from 'vue';
import { computed } from 'vue';
import { saveProject, productById } from './products.js';
import { api } from '../api.js';
import { projectColor } from '@shared/mr.js';
const props = defineProps({ project: Object, weeks: Number, user: Object });
const emit = defineEmits(['close', 'saved']);
const p = ref(JSON.parse(JSON.stringify(props.project)));
const tab = ref(props.weeks || 6);
const defColor = computed(() => projectColor({ ...p.value, color: '' }, productById.value.get(p.value.product)?.color));
const err = ref(''); const busy = ref(false);
const plan = () => p.value.plans.find((x) => x.weeks === tab.value) || { weeks: tab.value, plan: [] };
// the plan tabs: 4, 6, 8 and any other length this project has; "Others…" adds another length (1–16 weeks)
const tabs = computed(() => [...new Set([4, 6, 8, ...p.value.plans.map((x) => x.weeks)])].sort((a, b) => a - b));
const otherOpen = ref(false); const otherN = ref('');
function addOther() {
  const n = Number(otherN.value);
  if (!Number.isInteger(n) || n < 1 || n > 16) { err.value = 'Choose between 1 and 16 weeks.'; return; }
  err.value = '';
  if (!p.value.plans.some((x) => x.weeks === n)) p.value.plans.push({ weeks: n, plan: Array.from({ length: n }, (_, i) => ({ title: `Week ${i + 1}`, activities: [] })) });
  tab.value = n; otherOpen.value = false; otherN.value = '';
}
// the logo: a PNG (or JPG / WebP) anyone can upload; "Use the default" goes back to the built-in one
const logoBusy = ref(false);
async function onLogo(ev) {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  logoBusy.value = true; err.value = '';
  try { const fd = new FormData(); fd.append('file', f); p.value.logo = (await api('/mr-projects/logo', { body: fd })).src; } catch (e) { err.value = e.message; } finally { logoBusy.value = false; }
}
const addWeek = () => { const pl = plan(); pl.plan.push({ title: p.value.single ? 'New section' : `Week ${pl.plan.length + 1}`, activities: [] }); };
const addAct = (w) => w.activities.push({ text: '', aim: '', objectives: '', link: '' });
const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
function copyFrom(n) { const src = p.value.plans.find((x) => x.weeks === n); plan().plan = JSON.parse(JSON.stringify(src.plan)); }
async function save() {
  if (!p.value.name.trim()) { err.value = 'Give the project a name.'; return; }
  for (const pl of p.value.plans) for (const w of pl.plan) w.activities = w.activities.filter((a) => a.text.trim() || a.aim.trim() || a.objectives.trim() || a.link.trim());
  const bad = p.value.plans.flatMap((pl) => pl.plan.flatMap((w) => w.activities)).find((a) => !a.text.trim());
  if (bad) { err.value = 'Every activity needs a title.'; return; }
  busy.value = true;
  try { emit('saved', await saveProject(p.value, props.user)); } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
</script>
<template>
  <div class="cn-back" @pointerdown.self="emit('close')">
    <div class="cn-card pe-card" id="mrProjectEditor" role="dialog" aria-label="Edit project details">
      <div class="cn-head pe-head" :style="{ '--c': productById.get(p.product)?.color }"><div><b>Edit project details</b><p class="pe-sub" id="peSub">Changes show on every board.</p></div><button type="button" class="icon-btn" aria-label="Close" @click="emit('close')">×</button></div>
      <label>Project name</label><input v-model="p.name" id="peName" maxlength="120">
      <label>Logo <span class="opt">(PNG, JPG or WebP; a wide logo on a see-through background looks best)</span></label>
      <div class="pe-logo" id="peLogo">
        <span class="pe-logo-box" :style="{ background: p.color || defColor }"><img v-if="p.logo" :src="p.logo" alt="" id="peLogoImg"><span v-else class="hint">No logo</span></span>
        <label class="btn ghost small pe-logo-up" :class="{ busy: logoBusy }">{{ logoBusy ? 'Uploading…' : p.logo ? 'Change logo' : 'Upload logo' }}<input type="file" id="peLogoFile" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="onLogo"></label>
        <button v-if="p.logo && p.logo !== project.logo" type="button" class="link-btn" @click="p.logo = project.logo">Undo</button>
      </div>
      <label>Card colour <span class="opt">(by default its SDG’s colour, or its product’s)</span></label>
      <span class="pe-color"><input type="color" id="peColor" :value="p.color || defColor" @input="p.color = $event.target.value"><button v-if="p.color" type="button" class="link-btn" @click="p.color = ''">Use the default</button></span>
      <label>One sentence for its card <span class="opt">(put **stars** around the key words to make them bold)</span></label><input v-model="p.short" id="peShort" maxlength="300">
      <template v-if="p.single"><label>When | where | how many</label><input v-model="p.facts" id="peFacts" maxlength="200" placeholder="Main event | 6 Aug 2026 | Balai Purnomo | 500+ participants">
        <label>Theme</label><input v-model="p.theme" maxlength="200"></template>
      <label>About the project <span class="opt">(optional)</span></label><textarea v-model="p.desc" id="peDesc" rows="2" maxlength="2000" />
      <div v-if="!p.single" class="pe-tabrow"><div class="seg pe-tabs"><button v-for="w in tabs" :key="w" type="button" :class="{ on: tab === w }" :data-weeks="w" @click="tab = w">{{ w }}-week plan</button>
        <button type="button" id="peOthers" :class="{ on: otherOpen }" @click="otherOpen = !otherOpen">Others…</button></div>
        <span v-if="otherOpen" class="pe-other"><input v-model="otherN" id="peOtherN" type="number" min="1" max="16" placeholder="weeks" @keydown.enter.prevent="addOther"><button type="button" class="btn small" id="peOtherAdd" @click="addOther">Add plan</button></span></div>
      <p v-if="!plan().plan.length && p.plans.find((x) => x.weeks !== tab && x.plan.length)" class="hint">Empty. <button type="button" class="link-btn" @click="copyFrom(p.plans.find((x) => x.weeks !== tab && x.plan.length).weeks)">Start from the {{ p.plans.find((x) => x.weeks !== tab && x.plan.length).weeks }}-week plan</button></p>
      <div class="pe-weeks" id="peWeeks">
        <div v-for="(w, i) in plan().plan" :key="i" class="pe-week">
          <div class="pe-whead"><input v-model="w.title" class="pe-wtitle" maxlength="200" placeholder="Week title">
            <button type="button" class="icon-btn" title="Move up" @click="move(plan().plan, i, -1)">↑</button><button type="button" class="icon-btn" title="Move down" @click="move(plan().plan, i, 1)">↓</button>
            <button type="button" class="icon-btn danger" title="Remove this week" @click="plan().plan.splice(i, 1)">×</button></div>
          <div v-for="(a, j) in w.activities" :key="j" class="pe-act">
            <input v-model="a.text" class="pe-atitle" maxlength="600" placeholder="Activity title">
            <input v-model="a.aim" maxlength="600" placeholder="Aim">
            <textarea v-model="a.objectives" rows="2" maxlength="1200" placeholder="Objectives (one per line)" />
            <div class="pe-arow"><input v-model="a.link" maxlength="2000" placeholder="Resource link (https://…)"><button type="button" class="link-btn danger" @click="w.activities.splice(j, 1)">Remove</button></div>
          </div>
          <button type="button" class="link-btn pe-addact" @click="addAct(w)">+ Activity</button>
        </div>
        <button type="button" class="btn ghost small" id="peAddWeek" @click="addWeek">{{ p.single ? '+ Section' : '+ Week' }}</button>
      </div>
      <p v-if="err" class="msg err" id="peErr">{{ err }}</p>
      <div class="actions pe-actions"><button type="button" class="btn" id="peSave" :disabled="busy" @click="save">{{ busy ? 'Saving…' : 'Save' }}</button><button type="button" class="btn ghost" @click="emit('close')">Cancel</button></div>
    </div>
  </div>
</template>

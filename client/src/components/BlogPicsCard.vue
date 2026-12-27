<script setup>
// Developers: who checks blog article requests (national's marketing team; changes each term), on which days and hours,
// and the message people send them. Edits wait in the floating panel.
import { onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, cancelTick, appliedTick } from '../devChanges.js';
import { DAY_NAMES, DEFAULT_BLOG_MESSAGE } from '@shared/blog.js';

const applied = ref(null); const f = ref(null);
async function load() { try { const c = await api('/blog/config'); applied.value = { pics: c.pics, message: c.message }; f.value = JSON.parse(JSON.stringify(applied.value)); } catch { /* not ready */ } }
onMounted(load);
watch([cancelTick, appliedTick], load);
watch(f, (n) => {
  if (!applied.value || !n) return;
  if (JSON.stringify(n) !== JSON.stringify(applied.value)) queue({ key: 'blogPics', kind: 'blogPics', label: 'Blog PICs', count: 1, payload: n }); else unstage('blogPics');
}, { deep: true });
const togDay = (p, d) => { const i = p.days.indexOf(d); if (i >= 0) p.days.splice(i, 1); else { p.days.push(d); p.days.sort(); } };
const addPic = () => f.value.pics.push({ name: '', line: '', wa: '', days: [], from: '10:00', to: '17:00' });
</script>

<template>
  <div v-if="f" class="card" id="blogPicsCard">
    <h2>Blog PICs</h2>
    <p class="sub">National’s marketing team members who check blog article requests (SEO). A request goes to whoever is on duty that day; on a day nobody is (e.g. Sunday), to the next day’s PIC.</p>
    <div v-for="(p, i) in f.pics" :key="i" class="bp-row" :data-i="i">
      <div class="grid">
        <div><label>Name</label><input v-model="p.name" :id="i === 0 ? 'bpName' : undefined"></div>
        <div><label>LINE ID</label><input v-model="p.line" :id="i === 0 ? 'bpLine' : undefined"></div>
        <div><label>WhatsApp</label><input v-model="p.wa" inputmode="tel" :id="i === 0 ? 'bpWa' : undefined"></div>
        <div><label>Hours</label><span class="bp-hours"><input v-model="p.from" placeholder="10:00" size="5"> – <input v-model="p.to" placeholder="17:00" size="5"></span></div>
      </div>
      <div class="bp-days"><button v-for="(d, k) in DAY_NAMES" :key="k" type="button" class="chip" :class="{ on: p.days.includes(k) }" @click="togDay(p, k)">{{ d.slice(0, 3) }}</button>
        <button v-if="f.pics.length > 1" type="button" class="link-btn danger" @click="f.pics.splice(i, 1)">Remove</button></div>
    </div>
    <button type="button" class="btn ghost small" id="bpAdd" @click="addPic">+ Add a PIC</button>
    <label style="margin-top:12px">Message template <button type="button" class="linkish small" @click="f.message = DEFAULT_BLOG_MESSAGE">Reset</button></label>
    <textarea v-model="f.message" rows="3" class="line-msg" id="bpMessage" />
    <p class="hint">Blanks: {name} (theirs), {me}, {dept}, {title}, {link}.</p>
  </div>
</template>

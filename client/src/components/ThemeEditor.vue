<script setup>
// Developers: welcome greetings and special occasions (top bar colours + images). Edits wait in the floating panel.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { config } from '../store.js';
import { api } from '../api.js';
import { stage as queue, unstage, pendingOf, diffCount, cancelTick } from '../devChanges.js';
import { DEFAULT_THEME, SLOTS, PLACEMENTS, ICONS, occasionOn, jakartaNow, cleanColor } from '@shared/occasions.js';
import { iconUrl, imageUrl } from '../occasions/icons.js';
import { preview } from '../occasions/state.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
// off for everyone (saved straight away): people who chose for themselves keep their choice
const allBusy = ref(false);
async function setAllOff(off) {
  allBusy.value = true;
  try { const d = await api('/themes-off', { method: 'PUT', body: { off } }); config.themesOff = d.off; msg.value = { ok: true, text: d.off ? 'Occasion themes are off for everyone (unless they turn them on themselves).' : 'Occasion themes are back on for everyone.' }; }
  catch (e) { msg.value = { ok: false, text: e.message }; } finally { allBusy.value = false; }
}
const applied = () => config.theme || DEFAULT_THEME;
const draft = ref(clone(applied()));
const temps = ref({}); // temp:id → { blob, url } for images picked but not applied yet
const open = ref('');
const msg = ref(null);
const today = jakartaNow().date;

watch(() => config.theme, () => { if (!pendingOf('theme')) draft.value = clone(applied()); });
watch(cancelTick, () => { draft.value = clone(applied()); temps.value = {}; stopPreview(); });
watch(draft, (d) => {
  if (pendingOf('theme')?.payload.reset) return;
  const n = diffCount(applied(), d);
  if (n) queue({ key: 'theme', kind: 'theme', label: 'Greetings & occasions', count: n, payload: { theme: clone(d), temps: { ...temps.value } } });
  else unstage('theme');
}, { deep: true });

/* greetings */
const addGreeting = () => draft.value.greetings.push({ text: '', slot: 'any' });

/* occasions */
function addOccasion() {
  const id = `occasion-${Date.now().toString(36)}`;
  draft.value.occasions.push({ id, name: 'New occasion', greeting: 'Happy holidays, {name}!', start: today, end: today, yearly: true, enabled: true,
    colors: { bar: '#2b2d42', ink: '#ffffff', accent: '#ffd166' },
    placements: Object.fromEntries(PLACEMENTS.map((p) => [p.id, { on: true, images: p.id === 'corners' ? ['icon:star', 'icon:star'] : ['icon:star'] }])) });
  open.value = id;
}
function removeOccasion(o) {
  if (!confirm(`Remove ${o.name}?`)) return;
  draft.value.occasions = draft.value.occasions.filter((x) => x !== o);
  if (preview.value?.occasion === o) stopPreview();
}
function move(o, d) {
  const a = draft.value.occasions; const i = a.indexOf(o); const j = i + d;
  if (j < 0 || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]];
}
const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : '#000000');
const badColor = (c) => cleanColor(c, null) === null;
const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const when = (o) => `${fmt(o.start)} – ${fmt(o.end)}${o.yearly ? ', every year' : ` ${o.end.slice(0, 4)}`}`;
const src = (r) => imageUrl(r, temps.value);
const maxOf = (pid) => PLACEMENTS.find((p) => p.id === pid).max;

function addIcon(o, pid, name) { if (name) o.placements[pid].images.push(`icon:${name}`); }
function takeFile(e) {
  const file = e.target.files?.[0]; e.target.value = '';
  if (!file) return null;
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { msg.value = { ok: false, text: 'Use a PNG, JPG, WebP or GIF image.' }; return null; }
  if (file.size > 3 * 1024 * 1024) { msg.value = { ok: false, text: 'Keep images under 3 MB.' }; return null; }
  const id = `temp:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  temps.value = { ...temps.value, [id]: { blob: file, url: URL.createObjectURL(file) } };
  msg.value = null;
  return id;
}
function pickFile(o, pid, e) { const id = takeFile(e); if (id) o.placements[pid].images.push(id); }
function replaceAt(o, pid, i, e) { const id = takeFile(e); if (id) o.placements[pid].images.splice(i, 1, id); }

/* preview on the site (this tab only) */
const previewing = computed(() => preview.value?.occasion);
function startPreview(o) { preview.value = { occasion: o, temps: temps.value }; window.scrollTo({ top: 0, behavior: 'smooth' }); }
function stopPreview() { preview.value = null; }
watch(temps, (t) => { if (preview.value) preview.value = { ...preview.value, temps: t }; });
onBeforeUnmount(stopPreview);

function resetDefaults() {
  if (!confirm('Put back the default greetings and occasions? Your edits and uploaded images are dropped once you apply.')) return;
  draft.value = clone(DEFAULT_THEME);
  queue({ key: 'theme', kind: 'theme', label: 'Reset greetings & occasions', count: 1, payload: { reset: true } });
}
</script>

<template>
  <div class="card" id="themeEditor">
    <h2>Greetings &amp; occasions</h2>
    <p class="sub">Each visit gets one greeting for the time of day. During an occasion, its greeting, colours and images take over.
      Write <code>{name}</code> where the nickname goes (it shows in bold).</p>

    <div class="theme-all" id="themesAll">
      <label class="switch"><input type="checkbox" id="themesOffAll" :checked="!!config.themesOff" :disabled="allBusy" @change="setAllOff($event.target.checked)"><span class="track" />
        {{ config.themesOff ? 'Occasion themes are off for everyone' : 'Occasion themes are on for everyone' }}</label>
      <p class="hint">Off: nobody sees occasion colours and images unless they turn them back on for themselves in Settings.</p>
    </div>
    <h3 class="list-title">Greetings</h3>
    <div class="greet-list">
      <div v-for="(g, i) in draft.greetings" :key="i" class="greet-row">
        <input v-model="g.text" placeholder="What’s up, {name}?" class="g-text" maxlength="80">
        <select v-model="g.slot" class="g-slot"><option v-for="s in SLOTS" :key="s.id" :value="s.id">{{ s.label }}</option></select>
        <button type="button" class="x-btn" title="Remove" :disabled="draft.greetings.length < 2" @click="draft.greetings.splice(i, 1)">×</button>
      </div>
    </div>
    <button type="button" class="btn ghost small" id="addGreeting" @click="addGreeting">+ Greeting</button>

    <h3 class="list-title" style="margin-top:26px">Occasions</h3>
    <p class="hint">If two occasions overlap, the higher one in the list wins.</p>
    <div class="occ-list">
      <div v-for="(o, oi) in draft.occasions" :key="o.id" class="occ-item" :class="{ open: open === o.id }" :data-occ="o.id">
        <div class="occ-head" @click="open = open === o.id ? '' : o.id">
          <span class="occ-swatch" :style="{ background: badColor(o.colors.bar) ? '#999' : o.colors.bar, color: badColor(o.colors.ink) ? '#fff' : o.colors.ink }">
            <img v-if="o.placements.beside.images[0]" :src="src(o.placements.beside.images[0])" alt=""></span>
          <span class="occ-title"><strong>{{ o.name }}</strong><span class="hint">{{ when(o) }}</span></span>
          <span v-if="occasionOn(o, today)" class="pill on-now">On now</span>
          <span v-if="!o.enabled" class="pill">Off</span>
          <span class="chev" :class="{ up: open === o.id }" aria-hidden="true">⌄</span>
        </div>
        <div v-if="open === o.id" class="occ-body">
          <div class="grid4">
            <div><label>Name</label><input v-model="o.name" maxlength="40" class="o-name"></div>
            <div class="s2"><label>Greeting</label><input v-model="o.greeting" maxlength="80" placeholder="Merry Christmas, {name}!" class="o-greeting"></div>
            <div class="check-cell"><label class="check"><input v-model="o.enabled" type="checkbox"> Turned on</label></div>
            <div><label>Starts</label><input v-model="o.start" type="date" class="o-start"></div>
            <div><label>Ends</label><input v-model="o.end" type="date" class="o-end"></div>
            <div class="s2 check-cell"><label class="check"><input v-model="o.yearly" type="checkbox"> Every year on these dates
              <span class="hint">(untick for moving dates like Eid, and update them each year)</span></label></div>
          </div>
          <div class="grid4 occ-colors">
            <div v-for="c in [['bar', 'Top bar colour'], ['ink', 'Top bar text'], ['accent', 'Accent']]" :key="c[0]">
              <label>{{ c[1] }}</label>
              <div class="color-field"><input type="color" :value="hex(o.colors[c[0]])" @input="o.colors[c[0]] = $event.target.value">
                <input v-model="o.colors[c[0]]" :class="{ bad: badColor(o.colors[c[0]]) }" :data-color="c[0]" placeholder="#e0453f or rgb(…)"></div>
            </div>
            <div class="occ-mini" :style="{ background: badColor(o.colors.bar) ? '#999' : o.colors.bar, color: o.colors.ink }">
              <span class="mini-pill" :style="{ background: o.colors.ink, color: o.colors.bar, boxShadow: `inset 0 -2px 0 ${o.colors.accent}` }">LoA</span><span>MoM</span>
            </div>
          </div>

          <div v-for="p in PLACEMENTS" :key="p.id" class="placement" :data-place="p.id">
            <label class="check"><input v-model="o.placements[p.id].on" type="checkbox"> {{ p.label }}</label>
            <div class="img-row">
              <div v-for="(r, i) in o.placements[p.id].images" :key="i + r" class="img-chip">
                <span v-if="p.id === 'corners'" class="img-tag">{{ i ? 'Right' : 'Left' }}</span>
                <img :src="src(r)" alt="">
                <label class="img-replace" title="Replace with an image"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden @change="replaceAt(o, p.id, i, $event)">↺</label>
                <button type="button" class="img-x" title="Remove" @click="o.placements[p.id].images.splice(i, 1)">×</button>
              </div>
              <template v-if="o.placements[p.id].images.length < maxOf(p.id)">
                <select class="icon-pick" @change="addIcon(o, p.id, $event.target.value); $event.target.value = ''">
                  <option value="">+ Icon</option><option v-for="n in ICONS" :key="n" :value="n">{{ n }}</option></select>
                <label class="btn ghost small upload-img">+ Upload image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden @change="pickFile(o, p.id, $event)"></label>
              </template>
            </div>
          </div>

          <div class="actions">
            <button v-if="previewing !== o" type="button" class="btn small" @click="startPreview(o)">Preview on the site</button>
            <button v-else type="button" class="btn small" @click="stopPreview">Stop preview</button>
            <button type="button" class="btn ghost small" :disabled="oi === 0" @click="move(o, -1)">Move up</button>
            <button type="button" class="btn ghost small" :disabled="oi === draft.occasions.length - 1" @click="move(o, 1)">Move down</button>
            <button type="button" class="btn ghost small danger" @click="removeOccasion(o)">Remove occasion</button>
          </div>
          <p class="hint">The preview shows only in this tab and isn’t saved.</p>
        </div>
      </div>
    </div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'">{{ msg.text }}</div>
    <div class="actions" style="margin-top:12px">
      <button type="button" class="btn ghost small" id="addOccasion" @click="addOccasion">+ Occasion</button>
      <button type="button" class="btn ghost small" @click="resetDefaults">Reset to defaults</button>
    </div>
    <div class="hint" style="margin-top:6px">Icons available: <span v-for="n in ICONS" :key="n" class="icon-sample" :title="n"><img :src="iconUrl(n)" alt=""></span></div>
  </div>
</template>

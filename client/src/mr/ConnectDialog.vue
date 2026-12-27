<script setup>
// Connect a program or idea to AIESEC: pick a product (coloured chips), then one of its projects (small cards with the
// project's logo, its SDG and one sentence), then tick its activities (one or more): each becomes a card on the board.
import { computed, onMounted, ref, watch } from 'vue';
import { products, loadProducts, addProduct, updateProduct, projects, loadProjects, saveProject, PRODUCT_LOGOS } from './products.js';
import { projectColor, sdgGoal, boldParts, productBg } from '@shared/mr.js';
import ProjectEditor from './ProjectEditor.vue';
const props = defineProps({ program: Object, user: Object });
const emit = defineEmits(['close', 'add']);
const err = ref(''); const busy = ref(false);
const tab = ref('igv');
const adding = ref(null); const newOpen = ref(false); const newName = ref('');
const proj = ref(null); const weeks = ref(6); const picked = ref(new Set()); const editing = ref(false);
onMounted(() => { loadProducts(); loadProjects(); });
const product = computed(() => products.value.find((x) => x.id === tab.value) || products.value[0]);
const items = computed(() => projects.value.filter((p) => p.product === product.value?.id).sort((a, b) => (sdgGoal(a.sdg) - sdgGoal(b.sdg)) || 0));
const colorOf = (p) => projectColor(p, products.value.find((x) => x.id === p.product)?.color);
const shortOf = (p) => products.value.find((x) => x.id === p.product)?.short || '';
const what = computed(() => props.program.name || props.program.text || 'this');
const plan = computed(() => proj.value?.plans.find((x) => x.weeks === weeks.value)?.plan || []);
const key = (w, a) => `${w}:${a}`;
function open(p) {
  proj.value = projects.value.find((x) => x.id === p.id) || p; picked.value = new Set(); err.value = '';
  weeks.value = proj.value.single ? 6 : proj.value.plans.find((x) => x.weeks === 6)?.plan.length ? 6 : proj.value.plans.find((x) => x.plan.length)?.weeks || 6;
}
watch(weeks, () => { picked.value = new Set(); });
watch(tab, () => { newOpen.value = false; err.value = ''; });
watch(projects, () => { if (proj.value) proj.value = projects.value.find((x) => x.id === proj.value.id) || proj.value; });
function toggle(w, a) { const s = new Set(picked.value); const k = key(w, a); if (s.has(k)) s.delete(k); else s.add(k); picked.value = s; }
async function recolor(c) { try { await updateProduct(product.value.id, { color: c }); } catch (e) { err.value = e.message; } }
async function saveNew() { try { const it = await addProduct(adding.value); adding.value = null; tab.value = it.id; err.value = ''; } catch (e) { err.value = e.message; } }
async function newProject() {
  if (!newName.value.trim()) { err.value = 'Give the new project a name.'; return; }
  busy.value = true;
  try { const it = await saveProject({ product: product.value.id, name: newName.value.trim(), plans: [] }, props.user); newName.value = ''; newOpen.value = false; err.value = ''; open(it); }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
}
function add() {
  if (!picked.value.size) { err.value = 'Tick at least one activity.'; return; }
  const picks = [...picked.value].map((k) => k.split(':').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([w, a]) => ({ week: w, act: a, weekTitle: plan.value[w].title, actText: plan.value[w].activities[a].text }));
  emit('add', { product: proj.value.product, projectId: proj.value.id, name: proj.value.name, weeks: weeks.value, picks });
}
</script>
<template>
  <div class="cn-back" @pointerdown.self="emit('close')">
    <div class="cn-card cn-wide" id="mrConnect" role="dialog" aria-label="Connect to AIESEC">
      <div class="cn-head"><b v-if="!proj">Where does “{{ what }}” fit in AIESEC?</b>
        <b v-else><button type="button" class="link-btn" id="cnBack" @click="proj = null">← Projects</button></b>
        <button type="button" class="icon-btn" aria-label="Close" @click="emit('close')">×</button></div>

      <template v-if="!proj">
        <div class="cn-tabs" id="cnTabs" role="tablist">
          <button v-for="p in products" :key="p.id" type="button" role="tab" class="cn-tab" :class="{ on: tab === p.id }" :data-id="p.id" :style="{ '--c': p.color, background: productBg(p) }" :title="p.name" @click="tab = p.id">
            <span v-if="!PRODUCT_LOGOS[p.id] || PRODUCT_LOGOS[p.id][1]">{{ PRODUCT_LOGOS[p.id]?.[1] || p.short }}</span><img v-if="PRODUCT_LOGOS[p.id]" :src="PRODUCT_LOGOS[p.id][0]" alt="" class="cn-tablogo">
          </button>
          <button v-if="!adding" type="button" class="cn-tab cn-tabnew" id="cnNewProduct" title="New product or initiative" @click="adding = { name: '', short: '', color: '#607d8b', kind: 'initiative' }">+</button>
        </div>
        <div v-if="adding" class="cn-addform" id="cnAddForm">
          <input v-model="adding.name" placeholder="Name, e.g. Youth Speak Forum" maxlength="80" id="cnNewName">
          <input v-model="adding.short" placeholder="Short name" maxlength="20" id="cnNewShort">
          <input v-model="adding.color" type="color" title="Colour">
          <button type="button" class="btn small" id="cnNewSave" @click="saveNew">Add</button><button type="button" class="btn ghost small" @click="adding = null">Cancel</button>
        </div>
        <div v-if="product" class="cn-sub"><b>{{ product.name }}</b>
          <label class="cn-recolor" title="Change this product’s colour (for everyone)">Change colour<input type="color" :value="product.color" @change="recolor($event.target.value)"></label></div>
        <div class="cn-projects" id="cnProjects">
          <div v-for="p in items" :key="p.id" role="button" tabindex="0" class="cn-proj" :data-id="p.id" :style="{ '--c': colorOf(p) }" @click="open(p)" @keydown.enter.prevent="open(p)">
            <span class="cn-logos">
              <img v-if="p.logo" :src="p.logo" alt="" class="cn-plogo" :class="{ wide: p.single }">
              <img v-if="sdgGoal(p.sdg)" :src="`/sdg/${sdgGoal(p.sdg)}.png`" :alt="`SDG ${sdgGoal(p.sdg)}`" class="cn-sdg">
            </span>
            <span class="cn-pname">{{ p.name }}</span>
            <span v-if="p.short" class="cn-pshort"><template v-for="(x, i) in boldParts(p.short)" :key="i"><b v-if="x.b">{{ x.t }}</b><template v-else>{{ x.t }}</template></template></span>
          </div>
          <div class="cn-proj cn-projnew">
            <button v-if="!newOpen" type="button" class="link-btn" id="cnNewProject" @click="newOpen = true; newName = ''">+ New {{ product?.short }} project</button>
            <template v-else><input v-model="newName" class="cn-newname" maxlength="120" :placeholder="`${product?.short} project name`" @keydown.enter.prevent="newProject">
              <span><button type="button" class="btn small" :disabled="busy" @click="newProject">Add</button><button type="button" class="btn ghost small" @click="newOpen = false">Cancel</button></span></template>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="cn-phead" :style="{ '--c': colorOf(proj) }">
          <img v-if="proj.logo" :src="proj.logo" alt="" class="cn-plogo" :class="{ wide: proj.single }"><img v-if="sdgGoal(proj.sdg)" :src="`/sdg/${sdgGoal(proj.sdg)}.png`" alt="" class="cn-sdg">
          <div><b class="cn-ptitle">{{ shortOf(proj) }}: {{ proj.name }}</b>
            <p v-if="proj.facts" class="cn-facts">{{ proj.facts.replace(/\s+·\s+/g, ' | ') }}</p><p v-if="proj.theme" class="cn-facts"><i>“{{ proj.theme }}”</i></p></div>
        </div>
        <div class="cn-row"><div v-if="!proj.single" class="seg cn-weeks" id="cnWeeks"><button v-for="w in [...new Set([4, 6, 8, ...proj.plans.filter((x) => x.plan.length).map((x) => x.weeks)])].sort((a, b) => a - b)" :key="w" type="button" :class="{ on: weeks === w }" @click="weeks = w">{{ w }} weeks</button></div>
          <button type="button" class="link-btn" id="cnEditProject" @click="editing = true">Edit project details</button></div>
        <div class="cn-plan" id="cnPlan" :style="{ '--c': colorOf(proj) }">
          <p v-if="!plan.length" class="hint">No {{ proj.single ? 'agenda' : `${weeks}-week plan` }} yet. Use “Edit project details” to add it.</p>
          <div v-for="(wk, w) in plan" :key="w" class="cn-week">
            <div class="cn-wtitle">{{ wk.title }}</div>
            <label v-for="(a, i) in wk.activities" :key="i" class="cn-act" :class="{ on: picked.has(key(w, i)) }" :data-key="key(w, i)">
              <input type="checkbox" :checked="picked.has(key(w, i))" @change="toggle(w, i)"><span>{{ a.text }}</span>
            </label>
          </div>
        </div>
      </template>
      <p v-if="err" class="msg err" id="cnErr">{{ err }}</p>
      <div v-if="proj" class="actions"><button type="button" class="btn" id="cnAdd" @click="add">{{ picked.size ? `Connect ${picked.size}` : 'Connect' }}</button><button type="button" class="btn ghost" @click="emit('close')">Cancel</button></div>
    </div>
    <ProjectEditor v-if="editing" :project="proj" :weeks="weeks" :user="user" @close="editing = false" @saved="(it) => { editing = false; proj = it; }" />
  </div>
</template>

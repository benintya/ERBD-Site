<script setup>
// One support request, opened from the list: what's needed, the ToR and files, notes, its status and history.
// Anyone can update the status; only who asked can remove it.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { api } from '../api.js';
import { user, userForServer } from '../store.js';
import { DEPT_COLORS, STATUSES, supportLines, typeLabel, statusLabel, assignGroups, torFiles, torLinks } from '@shared/support.js';
import SIcon from './SIcon.vue';

const props = defineProps({ r: Object });
const emit = defineEmits(['close', 'changed', 'collab', 'edit']);
const busy = ref(''); const err = ref('');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const days = computed(() => Math.round((Date.parse(`${props.r.neededBy}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 864e5));
const dueBig = computed(() => (days.value < 0 ? `${-days.value}` : days.value === 0 ? '0' : `${days.value}`));
const dueWord = computed(() => (days.value < 0 ? `day${days.value === -1 ? '' : 's'} late` : days.value === 0 ? 'due today' : `day${days.value === 1 ? '' : 's'} left`));
const dueCls = computed(() => (props.r.status === 'secured' ? 'ok' : days.value < 0 ? 'late' : days.value <= 3 ? 'soon' : days.value <= 7 ? 'near' : ''));
const fmt = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const lines = computed(() => supportLines({ ...props.r, fields: (props.r.fields || []).filter((f) => f.kind !== 'file' && f.kind !== 'link') }));
const linkFields = computed(() => (props.r.fields || []).filter((f) => f.kind === 'link'));
const fileFields = computed(() => (props.r.fields || []).filter((f) => f.kind === 'file' && f.file));
const isImg = (f) => /^image\//.test(f.file?.mime || '') || /\.(png|jpe?g|webp|gif)$/i.test(f.file?.name || '');
const STEPS = ['sent', 'progress', 'discussion', 'secured'];
const stepAt = computed(() => (props.r.status === 'rejected' ? 2 : STEPS.indexOf(props.r.status)));
const mine = computed(() => props.r.by.toLowerCase() === String(user.value.name || '').trim().toLowerCase());
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const host = (u) => { try { return new URL(u, location.href).hostname.replace(/^www\./, ''); } catch { return u; } };
async function setStatus(k) {
  if (k === props.r.status) return;
  busy.value = k; err.value = '';
  try { await api(`/support/${props.r.id}/status`, { body: { status: k, user: userForServer() } }); emit('changed'); } catch (e) { err.value = e.message; } finally { busy.value = ''; }
}
async function remove() {
  if (!window.confirm(`Remove your request for ${props.r.brief}?`)) return;
  try { await api(`/support/${props.r.id}?by=${encodeURIComponent(user.value.name || '')}`, { method: 'DELETE' }); emit('changed'); emit('close'); } catch (e) { err.value = e.message; }
}
const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="sd-overlay" @click.self="emit('close')">
    <div class="sd" id="supDetail" role="dialog" aria-modal="true" :aria-label="typeLabel(r.type)" :style="{ '--c': DEPT_COLORS[String(r.byDept).split(' ')[0]] || DEPT_COLORS.OC }">
      <header class="sd-hero">
        <button type="button" class="sd-close" aria-label="Close" @click="emit('close')">×</button>
        <span class="sd-ico"><SIcon :name="r.type" :size="30" /></span>
        <div class="sd-hero-t"><span class="sd-kicker">{{ typeLabel(r.type) }} · {{ r.byDept }}</span>
          <h2>{{ cap(r.brief) }}</h2>
          <span class="sd-by">Asked by <b>{{ r.by }}</b> on {{ fmt(r.at) }}</span></div>
        <div class="sd-due" :class="dueCls"><b>{{ r.status === 'secured' ? '✓' : dueBig }}</b><span>{{ r.status === 'secured' ? 'secured' : dueWord }}</span><small>by {{ fmt(r.neededBy) }}</small></div>
      </header>

      <div class="sd-body">
        <div class="sd-track" :class="{ rejected: r.status === 'rejected' }">
          <div v-for="(k, i) in STEPS" :key="k" class="sd-step" :class="{ done: i < stepAt || r.status === 'secured', now: i === stepAt && r.status !== 'secured' }">
            <span class="sd-dot">{{ i < stepAt || r.status === 'secured' ? '✓' : i + 1 }}</span><small>{{ i === 2 && r.status === 'rejected' ? 'Rejected, finding another' : statusLabel(k) }}</small></div>
        </div>

        <div class="sd-requester" id="sdRequester"><SIcon name="user" :size="20" /><span><small>Requested by</small><b>{{ r.by }}</b><span v-if="r.contact" class="sd-contact">{{ r.contact }}</span></span></div>
        <div class="sd-facts">
          <div class="sd-ask"><span class="sd-fl"><SIcon name="user" :size="15" />Asked</span><b><i v-for="g in assignGroups(r.assign)" :key="g">{{ g }}</i></b></div>
          <div><span class="sd-fl"><SIcon name="target" :size="15" />Target partner</span><b>{{ r.partner || 'Open: anyone who fits' }}</b></div>
          <div><span class="sd-fl"><SIcon name="clock" :size="15" />Needed by</span><b>{{ fmt(r.neededBy) }}</b></div>
        </div>

        <section v-if="lines.length" class="sd-sec"><h3>What’s needed</h3>
          <dl class="sd-dl"><template v-for="([l, v], i) in lines" :key="i"><dt>{{ l }}</dt><dd>{{ v }}</dd></template></dl></section>

        <section v-if="torFiles(r).length || torLinks(r).length || linkFields.length || fileFields.length" class="sd-sec"><h3>Terms of reference and files</h3>
          <div class="sd-files">
            <a v-for="(x, i) in torFiles(r)" :key="`t${i}`" :href="x.url" target="_blank" rel="noopener" class="sd-file sd-tor"><span class="sd-fi"><SIcon name="file" :size="22" /></span><span><b>{{ x.name }}</b><small>ToR · file</small></span></a>
            <a v-for="(l, i) in torLinks(r)" :key="`l${i}`" :href="l" target="_blank" rel="noopener" class="sd-file sd-torlink"><span class="sd-fi"><SIcon name="link" :size="22" /></span><span><b>Terms of reference{{ torLinks(r).length > 1 ? ` ${i + 1}` : '' }}</b><small>{{ host(l) }}</small></span></a>
            <a v-for="(f, i) in linkFields" :key="`l${i}`" :href="f.value" target="_blank" rel="noopener" class="sd-file"><span class="sd-fi"><SIcon name="link" :size="22" /></span><span><b>{{ f.label }}</b><small>{{ host(f.value) }}</small></span></a>
            <a v-for="(f, i) in fileFields" :key="`f${i}`" :href="f.file.url" target="_blank" rel="noopener" class="sd-file" :class="{ pic: isImg(f) }">
              <img v-if="isImg(f) && f.file.url.startsWith('/')" :src="f.file.url" :alt="f.label"><span v-else class="sd-fi"><SIcon :name="isImg(f) ? 'image' : 'file'" :size="22" /></span>
              <span><b>{{ f.label }}</b><small>{{ f.file.name }}</small></span></a>
          </div></section>

        <section v-if="r.notes" class="sd-sec"><h3>Notes</h3><blockquote class="sd-note">{{ r.notes }}</blockquote></section>

        <section class="sd-sec"><h3>Status</h3>
          <div class="sd-status" id="sdStatus"><button v-for="[k, l] in STATUSES" :key="k" type="button" class="sd-sbtn" :class="[`st-${k}`, { on: r.status === k }]" :data-st="k" :disabled="!!busy" @click="setStatus(k)">{{ busy === k ? 'Saving…' : l }}</button></div>
          <div v-if="err" class="msg err">{{ err }}</div>
          <ol v-if="r.log?.length" class="sd-log"><li v-for="(x, i) in [...r.log].reverse()" :key="i"><span v-if="x.edited" class="sup-st">Edited</span><span v-else class="sup-st" :class="`st-${x.status}`">{{ statusLabel(x.status) }}</span> by <b>{{ x.by }}</b> <small>{{ when(x.at) }}</small></li></ol>
        </section>
      </div>

      <footer class="sd-foot">
        <button v-if="r.status === 'secured'" type="button" class="btn small" @click="emit('collab', r)">Log in Collabs →</button>
        <span class="spacer" />
        <button v-if="mine && r.status !== 'secured'" type="button" class="btn ghost small" id="sdEdit" @click="emit('edit', r)">Edit</button>
        <button v-if="mine" type="button" class="btn ghost small sd-remove" id="sdRemove" @click="remove">Remove my request</button>
        <button type="button" class="btn ghost small" @click="emit('close')">Close</button>
      </footer>
    </div>
  </div>
</template>

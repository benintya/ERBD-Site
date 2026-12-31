// Developer changes wait here until the developer applies them (the floating panel, bottom right).
// Only developer-only actions are queued: shared settings, package templates, the logo wall heading,
// passwords, adding / editing / re-raising / removing / restoring / deleting partners, removing logos, deleting documents.
// Each queued change: { key, kind, label, count, payload }. A later change with the same key replaces the earlier one.
import { ref, computed, watch } from 'vue';
import { api } from './api.js';
import { loadShared, auth } from './store.js';
import { uploadLogo } from './partners/logo.js';

export const pending = ref([]);
export const cancelTick = ref(0);   // editors reset their drafts when this changes
export const appliedTick = ref(0);  // lists reload when this changes
export const applying = ref(false);
export const applyError = ref('');
export const totalChanges = computed(() => pending.value.reduce((a, o) => a + (o.count || 1), 0));

export function stage(op) {
  applyError.value = '';
  const i = pending.value.findIndex((o) => o.key === op.key);
  if (i >= 0) pending.value.splice(i, 1, op); else pending.value.push(op);
}
export function unstage(key) { pending.value = pending.value.filter((o) => o.key !== key); }
export const isPending = (key) => pending.value.some((o) => o.key === key);
export const pendingOf = (key) => pending.value.find((o) => o.key === key) || null;

/** Number of values that differ between two plain objects (to count "8 changes"). */
export function diffCount(a, b) {
  if (a === b) return 0;
  const isObj = (x) => x && typeof x === 'object';
  if (!isObj(a) || !isObj(b)) return (a ?? '') === (b ?? '') ? 0 : 1;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let n = 0;
  for (const k of keys) n += diffCount(a[k], b[k]);
  return n;
}

const RUN = {
  config: (p) => api('/config', { method: 'PUT', body: p }),
  packages: (p) => api('/packages', { method: 'PUT', body: p }),
  wall: (p) => api('/wall', { method: 'PUT', body: p }),
  logoDelete: (p) => api(`/partners/${p.id}/logo/${p.variant}`, { method: 'DELETE' }),
  partnerSave: async (p) => {
    let saved = p.partner.id
      ? await api(`/partners/${p.partner.id}`, { method: 'PUT', body: { partner: p.partner, version: p.partner.version } })
      : await api('/partners', { body: { partner: p.partner } });
    for (const [variant, st] of Object.entries(p.logos || {})) saved = await uploadLogo(saved.id, variant, st.blob, st.sourceUrl);
    return saved;
  },
  reraise: (p) => api(`/partners/${p.id}/reraise`, { body: { start: p.start, end: p.end } }),
  partnerRestore: (p) => api(`/partners/${p.id}/restore`, { method: 'POST' }),
  partnerRemove: (p) => api(`/partners/${p.id}`, { method: 'DELETE' }),
  partnerPurge: (p) => api(`/partners/${p.id}?permanent=1`, { method: 'DELETE' }),
  docDelete: (p) => api(`/documents/${p.id}`, { method: 'DELETE' }),
  stamp: (p) => { const fd = new FormData(); fd.append('file', p.blob, 'stamp.png'); return api('/stamp', { method: 'PUT', body: fd }); },
  feedbackEmails: (p) => api('/feedback-emails', { method: 'PUT', body: p }),
  customForm: (p) => api('/custom-form', { method: 'PUT', body: p }),
  templates: async (p) => { // upload new versions first, then switch versions
    for (const [name, t] of Object.entries(p.uploads || {})) { const fd = new FormData(); fd.append('file', t.blob, t.filename); fd.append('filename', t.filename); await api(`/templates/${name}`, { method: 'PUT', body: fd }); }
    for (const [name, version] of Object.entries(p.activate || {})) await api(`/templates/${name}/activate`, { body: { version } });
  },
  essmMode: (p) => api('/essm/mode', { method: 'PUT', body: p }),
  functionals: (p) => api('/functionals', { method: 'PUT', body: p }),
  mktMessages: (p) => api('/mkt-messages', { method: 'PUT', body: p }),
  mktKey: (p) => api('/mkt-key', { method: 'PUT', body: p }),
  momRoles: (p) => api('/mom-roles', { method: 'PUT', body: p }),
  targets: (p) => api('/tracker-targets', { method: 'PUT', body: p }),
  prContact: (p) => api('/press-release/contact', { method: 'PUT', body: p }),
  blogPics: (p) => api('/blog/config', { method: 'PUT', body: p }),
  loaderYear: (p) => api('/loader-year', { method: 'PUT', body: p }),
  lbView: (p) => api('/leaderboard-view', { method: 'PUT', body: p }),
  siteLogo: (p) => { const fd = new FormData(); if (p.variant) fd.append('variant', p.variant); if (p.reset) fd.append('reset', '1'); else fd.append('file', p.blob, p.blob.name || 'logo.png'); return api('/site-logo', { method: 'PUT', body: fd }); },
  theme: async (p) => {
    // upload new images first, then save the occasions pointing at them
    const theme = JSON.parse(JSON.stringify(p.theme));
    const names = {};
    for (const [temp, t] of Object.entries(p.temps || {})) {
      if (!JSON.stringify(theme).includes(temp)) continue;
      const name = `occ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const fd = new FormData(); fd.append('file', t.blob, t.blob.name || 'image.png');
      await api(`/assets/${name}`, { method: 'PUT', body: fd });
      names[temp] = `asset:${name}`;
    }
    for (const o of theme.occasions) for (const pl of Object.values(o.placements)) pl.images = pl.images.map((x) => names[x] || x);
    return api('/theme', { method: 'PUT', body: p.reset ? { reset: true } : { theme } });
  },
  sheetSync: (p) => api('/sheet-sync', { method: 'PUT', body: p }),
  password: (p) => api('/auth/password', { method: 'PUT', body: p }), // last: it renews the session cookie
};
const ORDER = Object.keys(RUN); // sheetSync after partner changes, so its first sync includes them

/** Apply every queued change in a safe order; stops at the first error and keeps the rest queued. */
export async function applyAll() {
  applying.value = true; applyError.value = '';
  const ops = [...pending.value].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  try {
    for (const op of ops) {
      try { await RUN[op.kind](op.payload); unstage(op.key); }
      catch (e) { applyError.value = `${op.label}: ${e.message}`; break; }
    }
    await loadShared().catch(() => {});
    appliedTick.value++;
  } finally { applying.value = false; }
  return !applyError.value;
}
export function cancelAll() { pending.value = []; applyError.value = ''; cancelTick.value++; }

// Nothing queued survives leaving developer mode; warn before closing the page with changes queued.
watch(() => auth.role, (r) => { if (r !== 'developer' && pending.value.length) cancelAll(); });
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => { if (pending.value.length) { e.preventDefault(); e.returnValue = ''; } });
}

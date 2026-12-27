// AIESEC products & initiatives (shared by every board): names, short names and colours anyone can change.
import { computed, ref } from 'vue';
import { api } from '../api.js';
export const products = ref([]);
let loading = null;
export function loadProducts(force = false) {
  if (!loading || force) loading = api('/mr-products').then((r) => { products.value = r.items; }).catch(() => { loading = null; });
  return loading;
}
export const productById = computed(() => new Map(products.value.map((p) => [p.id, p])));
export async function addProduct(x) { const r = await api('/mr-products', { body: x }); products.value = r.items; return r.item; }
export async function updateProduct(id, x) { products.value = (await api(`/mr-products/${id}`, { method: 'PUT', body: x })).items; }
let portfolio = null;
/** The GV project portfolio, loaded only when someone connects to iGV. */
export const loadPortfolio = () => (portfolio ||= import('@shared/gvPortfolio.js').then((m) => m.GV_PORTFOLIO));
export const linkLabel = (l, p) => [p?.short || p?.name || '?', l.projectName, l.week && l.week.replace(/^weeks?\s*/i, 'Week ').replace(/:.*/, '')].filter(Boolean).join(' · ');

// AIESEC projects for project cards: the GV portfolio (as iGV) plus everyone's edits and new projects
import { mergeProjects } from '@shared/mr.js';
export const projects = ref([]);
let saved = [];
let loadingProjects = null;
export function loadProjects(force = false) {
  if (!loadingProjects || force) {
    loadingProjects = Promise.all([loadPortfolio(), api('/mr-projects')]).then(([gv, r]) => { saved = r.items; projects.value = mergeProjects(gv, saved); }).catch(() => { loadingProjects = null; });
  }
  return loadingProjects;
}
export const projectById = computed(() => new Map(projects.value.map((p) => [p.id, p])));
export async function saveProject(p, user) {
  const r = await api(`/mr-projects/${p.id}`, { method: 'PUT', body: { project: p, user } });
  saved = r.items; projects.value = mergeProjects(await loadPortfolio(), saved); return r.item;
}

// logos (white, for the coloured product chips) and the words shown beside them
export const PRODUCT_LOGOS = {
  igv: ['/products/gv-w.png', 'Incoming'], ogv: ['/products/gv-w.png', 'Outgoing'], ogta: ['/products/ogta-w.png', ''],
  afl: ['/products/afl-w.png', 'AFL'], ja: ['/products/ja-w.png', ''], ls: ['/products/ls.png', ''], gvil: ['/products/gvil-white.png', 'Global Village'],
};

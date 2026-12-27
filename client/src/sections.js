// Custom request sections for an area (MKT Request / MedApp), shared by that page's seg buttons and forms.
import { ref } from 'vue';
import { api } from './api.js';
export function useSections(area) {
  const items = ref([]); const requests = ref([]);
  const load = async () => { try { const r = await api(`/sections?area=${area}`); items.value = r.items; requests.value = r.requests; } catch { /* offline */ } };
  return { items, requests, load };
}

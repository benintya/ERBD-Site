// Examples members added themselves, by list ("loa-first", "speaker-second"…), shared by everyone.
import { ref } from 'vue';
import { api } from './api.js';
export const sharedExamples = ref({});
let loading = null;
export function loadExamples(force = false) {
  if (loading && !force) return loading;
  loading = api('/examples').then((r) => { sharedExamples.value = r.examples || {}; }).catch(() => { loading = null; });
  return loading;
}

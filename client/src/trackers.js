// Shared state for a tracker page: the month shown, its rows, the leaderboard, and sending a new row.
import { ref, watch } from 'vue';
import { api } from './api.js';
import { userForServer } from './store.js';

const thisYm = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
export function useTracker(kind, active) {
  const ym = ref(thisYm());
  const data = ref(null);
  const busy = ref(false);
  const err = ref('');
  async function load() {
    busy.value = true; err.value = '';
    try { data.value = await api(`/trackers/${kind}?month=${ym.value}`); if (!data.value.ok) err.value = data.value.error; }
    catch (e) { err.value = e.message; } finally { busy.value = false; }
  }
  let loaded = '';
  watch(active, (a) => { if (a && loaded !== ym.value) { loaded = ym.value; load(); } }, { immediate: true });
  watch(ym, () => { loaded = ym.value; load(); });
  const sending = ref(false); const sendMsg = ref(null);
  async function send(entry, reset) {
    sending.value = true; sendMsg.value = null;
    try {
      const r = await api(`/trackers/${kind}`, { body: { entry, user: userForServer() } });
      sendMsg.value = { ok: true, text: r.dev ? 'Development mode: nothing was written.' : 'Sent to the tracker. National checks it and marks it Valid or Not valid.' };
      reset?.();
      if (r.ym && r.ym !== ym.value) ym.value = r.ym; else load();
    } catch (e) { sendMsg.value = { ok: false, text: e.message }; } finally { sending.value = false; }
  }
  return { ym, data, busy, err, load, send, sending, sendMsg };
}

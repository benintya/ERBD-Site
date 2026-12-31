// Every LC's month in a national tracker (ExRep, MedApp), read LC by LC so the page can say which one it's on.
// Shared by the "Compare with other LCs" window and the National leaderboard.
import { computed, ref } from 'vue';
import { api } from '../api.js';

export function useNational(kind) {
  const data = ref(null); const busy = ref(false); const err = ref('');
  const names = ref([]); const checking = ref([]); const doneNames = ref([]);
  const done = computed(() => doneNames.value.length);
  const short = (n) => n.replace(/^AIESEC in /i, '').trim();
  const pct = computed(() => (names.value.length ? Math.round(5 + (90 * done.value) / names.value.length) : 0));
  const step = computed(() => (checking.value.length ? `Checking ${short(checking.value[0])}’s tab…` : names.value.length ? 'Putting the ranking together…' : 'Opening the tracker…'));
  let run = 0;
  async function load(ym) {
    const my = ++run;
    busy.value = true; err.value = ''; names.value = []; checking.value = []; doneNames.value = [];
    try {
      const t = await api(`/trackers/${kind}/compare/tabs`);
      if (!t.ok) throw new Error(t.error);
      if (!t.cached) {
        names.value = t.names;
        const queue = [...t.names];
        const worker = async () => {
          while (queue.length && my === run) {
            const n = queue.shift();
            checking.value = [...checking.value, n];
            const r = await api(`/trackers/${kind}/compare/lc?tab=${encodeURIComponent(n)}&month=${ym}`);
            checking.value = checking.value.filter((x) => x !== n);
            if (!r.ok) throw new Error(r.error);
            doneNames.value = [...doneNames.value, n];
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      }
      if (my !== run) return;
      checking.value = [];
      const d = await api(`/trackers/${kind}/compare?month=${ym}`);
      if (my !== run) return;
      data.value = d; if (!d.ok) err.value = d.error;
    } catch (e) { if (my === run) err.value = e.message; } finally { if (my === run) busy.value = false; }
  }
  return { data, busy, err, names, checking, doneNames, done, short, pct, step, load };
}

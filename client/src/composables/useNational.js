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
  // Each LC is its own short request (one tab), and the ranking is put together here. (Asking the server for all 26
  // at once could run past Vercel's 30-second limit and fail with 504.) A request that times out is tried again.
  const once = async (url) => { try { return await api(url); } catch (e) { if (/took too long|504/.test(e.message)) return api(url); throw e; } };
  async function load(ym) {
    const my = ++run;
    busy.value = true; err.value = ''; names.value = []; checking.value = []; doneNames.value = [];
    try {
      const t = await once(`/trackers/${kind}/compare/tabs`);
      if (!t.ok) throw new Error(t.error);
      names.value = t.names;
      const queue = [...t.names]; const lcs = [];
      const worker = async () => {
        while (queue.length && my === run) {
          const n = queue.shift();
          checking.value = [...checking.value, n];
          const r = await once(`/trackers/${kind}/compare/lc?tab=${encodeURIComponent(n)}&month=${ym}`);
          checking.value = checking.value.filter((x) => x !== n);
          if (!r.ok) throw new Error(r.error);
          lcs.push(r.lc); doneNames.value = [...doneNames.value, n];
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (my !== run) return;
      checking.value = [];
      lcs.sort((a, b) => b.valid - a.valid || b.total - a.total || a.short.localeCompare(b.short));
      data.value = { ok: true, ym, lcs };
    } catch (e) { if (my === run) err.value = e.message; } finally { if (my === run) busy.value = false; }
  }
  return { data, busy, err, names, checking, doneNames, done, short, pct, step, load };
}

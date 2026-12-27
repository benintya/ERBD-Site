// Which occasion is on now (or being previewed by a developer) and this visit's welcome greeting.
import { computed, ref, watch } from 'vue';
import { config, useLocal } from '../store.js';
import { DEFAULT_THEME, activeOccasion, pickGreeting, jakartaNow } from '@shared/occasions.js';
import { imageUrl } from './icons.js';

export const theme = computed(() => config.theme || DEFAULT_THEME);
/** Visitors can turn occasion themes on or off for themselves (Settings → You). Without a choice of their own they follow
 *  the developers' switch ("themes off for everyone"). */
const legacyOn = useLocal('occasionThemes', true); // before v1.41: false meant they turned it off
export const occasionChoice = useLocal('occasionChoice', legacyOn.value === false ? 'off' : '');
export const occasionsOn = computed({
  get: () => (occasionChoice.value ? occasionChoice.value === 'on' : !config.themesOff),
  set: (v) => { occasionChoice.value = v ? 'on' : 'off'; },
});
/** A developer's preview from Settings: { occasion, temps } (not saved, this browser tab only). */
export const preview = ref(null);
const tick = ref(Date.now());
setInterval(() => (tick.value = Date.now()), 10 * 60 * 1000); // an occasion can start while the site is open
const running = computed(() => activeOccasion(theme.value, jakartaNow(new Date(tick.value)).date));
export const occasion = computed(() => preview.value?.occasion || (occasionsOn.value ? running.value : null));
export const img = (ref_) => imageUrl(ref_, preview.value?.temps || {});
export const placed = (id) => {
  const p = occasion.value?.placements?.[id];
  return p?.on ? p.images.map(img).filter(Boolean) : [];
};

// One greeting per visit (this browser tab), different from the last visit's.
// An occasion's greeting ("Merry Christmas") is shown once per person per occasion; later visits get the usual ones.
const KEY = 'erbd.greeting', LAST = 'erbd.lastGreeting', SEEN = 'erbd.seenOccasions';
const read = (st, k) => { try { return JSON.parse(st.getItem(k)); } catch { return null; } };
const write = (st, k, v) => { try { st.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const seenKey = (o) => `${o.id}:${jakartaNow().date.slice(0, 4)}`;
export const greeting = ref('');
function choose() {
  if (preview.value?.occasion) { greeting.value = preview.value.occasion.greeting || greeting.value; return; }
  const saved = read(sessionStorage, KEY);
  const valid = saved && (saved.occasion
    ? occasionsOn.value && running.value?.id === saved.occasion && running.value.greeting === saved.text
    : theme.value.greetings.some((g) => g.text === saved.text));
  if (valid) { greeting.value = saved.text; return; }
  const seen = read(localStorage, SEEN) || [];
  const g = pickGreeting(theme.value, new Date(), read(localStorage, LAST) || '', Math.random,
    { occasionsOn: occasionsOn.value, seen: (o) => seen.includes(seenKey(o)) });
  greeting.value = g.text;
  write(sessionStorage, KEY, g);
  if (g.occasion) write(localStorage, SEEN, [...seen, seenKey(running.value)].slice(-40));
  else write(localStorage, LAST, g.text);
}
watch([() => config.loaded, theme, () => running.value?.id, () => preview.value, occasionsOn], () => { if (config.loaded) choose(); }, { immediate: true });

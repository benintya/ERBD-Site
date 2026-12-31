import { computed, reactive, ref, watch } from 'vue';
import { api, identity, hooks } from './api.js';
import { profileMissing } from '@shared/logic.js';

/** A ref persisted in this browser's localStorage. */
export function useLocal(key, initial) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(`erbd.${key}`)); } catch { saved = null; }
  const r = ref(saved && typeof saved === 'object' && !Array.isArray(saved)
    ? { ...structuredClone(initial), ...saved } : (saved ?? structuredClone(initial)));
  watch(r, (v) => { try { localStorage.setItem(`erbd.${key}`, JSON.stringify(v)); } catch { /* private mode */ } }, { deep: true });
  return r;
}

/* ---------- personal (this browser) ---------- */
export const user = useLocal('user', { name: '', fullName: '', contact: '', line: '', whatsapp: '', dept: 'ER', func: '' }); // name = nickname
// v1.9.1: "Contact (LINE/WhatsApp)" became two fields; an old number goes to WhatsApp, anything else to LINE.
if (user.value.contact && !user.value.line && !user.value.whatsapp) {
  const c = user.value.contact.trim();
  if (/^[+\d][\d\s-]{6,}$/.test(c)) user.value.whatsapp = c; else user.value.line = c;
}
user.value.contact = '';
/** What the server gets about the person: no LINE / WhatsApp (they only go into FGL's form, copied by hand). */
export const userForServer = () => ({ name: user.value.name, fullName: user.value.fullName, dept: user.value.dept, func: user.value.func });
watch(user, (u) => { identity.nickname = u.name.trim(); identity.fullName = u.fullName.trim(); }, { immediate: true, deep: true });

/** Functional, LINE and WhatsApp are needed before making documents (for FGL's number request). */
export const profileGate = reactive({
  missing: computed(() => profileMissing(user.value)),
  open: false, // the "Your details" window
  skipped: (() => { try { return sessionStorage.getItem('erbd.profileLater') === '1'; } catch { return false; } })(),
});
export function profileBlocks() {
  if (!profileGate.missing.length) return '';
  profileGate.open = true;
  return `Before making documents, fill in your ${profileGate.missing.join(', ')} (for FGL’s number request).`;
}

/** Show the live document preview beside the LoA / MoM forms (wide screens). */
export const previewOn = useLocal('preview', true);

/* ---------- theme: 'system' | 'light' | 'dark' ---------- */
export const themePref = useLocal('theme', 'system');
const media = window.matchMedia('(prefers-color-scheme: dark)');
const systemDark = ref(media.matches);
media.addEventListener?.('change', (e) => { systemDark.value = e.matches; });
export const isDark = computed(() => themePref.value === 'dark' || (themePref.value === 'system' && systemDark.value));
watch(isDark, (d) => { document.documentElement.dataset.theme = d ? 'dark' : 'light'; }, { immediate: true });
export function toggleTheme() { themePref.value = isDark.value ? 'light' : 'dark'; }

/* ---------- access: site password + developer key (session cookie, checked by the server) ---------- */
export const auth = reactive({ checked: false, role: null, devMode: false, devModeLocked: false, developerUntil: null, member: null, contacts: true });
const setAuth = (a) => Object.assign(auth, { checked: true, role: a?.role || null, devMode: !!a?.devMode,
  devModeLocked: !!a?.devModeLocked, developerUntil: a?.developerUntil || null, member: a?.member || null, contacts: a?.contacts !== false });
// personal PINs: the member list says who you are (nickname, full name, department, functional)
watch(() => auth.member, (m) => {
  if (!m) return;
  const u = user.value;
  u.name = m.nickname; if (m.fullName) u.fullName = m.fullName; if (m.dept) u.dept = m.dept; if (m.func) u.func = m.func;
}, { immediate: true });
hooks.onSignedOut = () => setAuth(null);
hooks.onRoleChanged = () => checkAuth().then(loadConfig).catch(() => {});
// Developer access lasts 3 hours: drop back to visitor when it ends, without waiting for a refused request.
let devTimer;
watch(() => auth.developerUntil, (until) => {
  clearTimeout(devTimer);
  if (until) devTimer = setTimeout(() => hooks.onRoleChanged(), Math.max(0, new Date(until) - Date.now()) + 1000);
});

export async function checkAuth() {
  try { setAuth(await api('/auth/me')); } catch (e) { if (e.status === 401) setAuth(null); else { auth.checked = true; throw e; } }
}
export async function login(password, name, terms) { setAuth(await api('/auth/login', { body: { password, name, terms } })); await loadShared(); }
// which sign-in the site uses; tries a few times (a sleeping server can fail the first request), null if it can't tell
// The year on the Makara loading animation: remembered on this device so the very first frame is right, then
// updated from the server (sign-in mode before signing in, the site settings after).
export const loaderYear = ref((() => { try { return localStorage.getItem('erbd.loaderYear') || '2026'; } catch { return '2026'; } })());
export function setLoaderYear(y) { if (!/^\d{4}$/.test(String(y || ''))) return; loaderYear.value = String(y); try { localStorage.setItem('erbd.loaderYear', loaderYear.value); } catch { /* private mode */ } }
export const pinsMode = async () => {
  for (let i = 0; i < 3; i++) { try { const m = await api('/auth/mode'); setLoaderYear(m.loaderYear); return m; } catch { await new Promise((z) => setTimeout(z, 1200 * (i + 1))); } }
  return null;
};
export async function logout() { await api('/auth/logout', { method: 'POST' }); setAuth(null); }
export async function enterDeveloper(key) { setAuth(await api('/auth/developer', { body: { key } })); await loadShared(); }
export async function exitDeveloper() { setAuth(await api('/auth/developer/exit', { method: 'POST' })); await loadShared(); }
export async function setDevMode(on) { setAuth(await api('/auth/devmode', { method: 'PUT', body: { on } })); await loadConfig(); }
export const isDeveloper = computed(() => auth.role === 'developer');

/* ---------- shared (server) ---------- */
export const config = reactive({ loaded: false, signers: { ER: {}, BD: {} }, links: {}, storage: {} });
export const partners = ref([]);
// switch tab from inside a page (App watches it), and hand a done support request to the Collabs form
export const navTo = ref('');
export const collabPrefill = ref(null);
/** Market Research → Partner Database: a new partner started with the name and the contacts picked on the MR page. */
export const pardatPrefill = ref(null);
/** Links to FGL's forms/trackers, or null while this developer session is in development mode. */
export const links = computed(() => (auth.devMode ? null : config.links));

export async function loadConfig() { Object.assign(config, await api('/config'), { loaded: true }); setLoaderYear(config.loaderYear); }
export async function loadPartners(essm = false) { partners.value = await api(essm ? '/partners?essm=1' : '/partners'); } // essm: first copy links typed into ESSM
export async function loadShared() { await Promise.all([loadConfig(), loadPartners()]); }
/** Bumped whenever the session changes, so views showing shared data reload. */
export const sessionTick = ref(0);
watch(() => [auth.role, auth.devMode], () => { sessionTick.value++; });

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// MKT Request: true while the IG Feed tab (the one with a preview) is open, so the page widens only then
export const mktFeed = ref(false);

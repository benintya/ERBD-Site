<script setup>
import { ref, onMounted, computed, watch, nextTick } from 'vue';
import LoaView from './views/LoaView.vue';
import MomView from './views/MomView.vue';
import HistoryView from './views/HistoryView.vue';
import SettingsView from './views/SettingsView.vue';
import PartnersView from './views/PartnersView.vue';
import SndView from './views/SndView.vue';
import MktView from './views/MktView.vue';
import MrView from './views/MrView.vue';
import SupportView from './views/SupportView.vue';
import BcBookView from './views/BcBookView.vue';
import DraftTabs from './components/DraftTabs.vue';
import ExrepView from './views/ExrepView.vue';
import MedappView from './views/MedappView.vue';
import CollabView from './views/CollabView.vue';
import { siteLogoSrc, loginLogoFirst, loginLogoNext } from './siteLogo.js';
const loginLogo = ref(loginLogoFirst()); // before signing in: the uploaded logo (dark-mode one in dark mode), or the built-in one
import DevDock from './components/DevDock.vue';
import { occasion, placed, greeting } from './occasions/state.js';
import { greetingParts } from '@shared/occasions.js';
import { startDraftBackup } from './draftsBackup.js';
import { TERMS_VERSION, TERMS_SECTIONS, termsStatement } from '@shared/terms.js';
import { navTo , loaderYear } from './store.js';
import { conn, loads, checkConnection } from './api.js';
import { notices, loadNotices, dismissNotice, visibleNotices, flashes, dropFlash } from './notices.js';
import { TAB_LOADS } from './loadLabels.js';
import LoadingPanel from './components/LoadingPanel.vue';
const reloadPage = () => window.location.reload();
import OnlineNow from './components/OnlineNow.vue';
import { loadShared, previewOn, mktFeed, config, user, isDark, toggleTheme, auth, checkAuth, login, pinsMode, profileGate } from './store.js';
import { DEPARTMENTS, DEFAULT_FUNCTIONALS } from '@shared/logic.js';
import ProfileFields from './components/ProfileFields.vue';
import FeedbackTab from './components/FeedbackTab.vue';

const appVersion = __APP_VERSION__;

const tabs = [
  { id: 'loa', label: 'Letter of Agreement', short: 'LoA', comp: LoaView, lede: '', drafts: { key: 'loaDraft', label: 'LoA' }, nav: 'sign' },
  { id: 'mom', label: 'Minutes of Meeting', short: 'MoM', comp: MomView, lede: '', drafts: { key: 'momDraft', label: 'MoM' }, nav: 'notes' },
  { id: 'mr', label: 'Market Research', short: 'MR', comp: MrView, lede: '', nav: 'search' },
  { id: 'partners', label: 'Database', short: 'Database', comp: PartnersView, lede: '', nav: 'building' },
  { id: 'snd', label: 'SnD & Finished', short: 'SnD&FIN', comp: SndView, lede: '', nav: 'deal' },
  { id: 'bc', label: 'Infoblasting', short: 'Infoblasting', comp: BcBookView, lede: '', nav: 'broadcast' },
  { id: 'mkt', label: 'MKT Request', short: 'MKT Req', comp: MktView, lede: '', drafts: { key: 'mktDraft', label: 'request' }, tint: 'blue', nav: 'instagram' },
  { id: 'support', label: 'Product Support', short: 'Support', comp: SupportView, lede: '', tint: 'blue', nav: 'blueman' },
  { id: 'exrep', label: 'External Representation', short: 'ExRep', comp: ExrepView, lede: '', tint: 'purple', nav: 'suit' },
  { id: 'medapp', label: 'Media Appearance', short: 'MedApp', comp: MedappView, lede: '', tint: 'purple', nav: 'website' },
  { id: 'collab', label: 'Collabs', short: 'Collabs', comp: CollabView, lede: '', tint: 'purple', nav: 'circles' },
  { id: 'history', label: 'History', icon: 'history', comp: HistoryView, lede: '' },
  { id: 'settings', label: 'Settings', icon: 'settings', comp: SettingsView, lede: 'Your details and developer access.' },
];
const tab = ref(tabs.some((t) => `#${t.id}` === location.hash) ? location.hash.slice(1) : 'loa');
const go = (id) => { tab.value = id; history.replaceState(null, '', `#${id}`); };
const current = computed(() => tabs.find((t) => t.id === tab.value));
// other pages can send people to a tab (e.g. "Request IG content…" opens MKT Request)
window.addEventListener('erbd:goto', (e) => { go(e.detail); window.dispatchEvent(new Event('erbd:content-preset')); window.scrollTo({ top: 0 }); });
const offline = ref('');
const nickname = computed(() => user.value.name.trim());
const parts = computed(() => greetingParts(greeting.value || 'Welcome, {name}'));
// Special occasions colour the top bar and add their images (scattered, corners, beside the greeting, page background).
const occStyle = computed(() => occasion.value
  ? { '--occ-bar': occasion.value.colors.bar, '--occ-ink': occasion.value.colors.ink, '--occ-accent': occasion.value.colors.accent } : {});
const SCATTER = [[14, 22, -12, 26], [21, 64, 10, 20], [29, 30, -6, 24], [36, 70, 14, 18], [43, 18, 8, 22], [50, 58, -14, 20],
  [57, 26, 6, 18], [64, 66, -8, 16], [71, 20, 12, 18], [78, 60, -10, 16], [85, 28, 4, 18], [92, 62, -6, 16]]; // left %, top %, turn, size
const scatter = computed(() => { const imgs = placed('scatter'); return imgs.length ? SCATTER.map((pos, i) => ({ src: imgs[i % imgs.length], pos })) : []; });
const corners = computed(() => placed('corners'));
const beside = computed(() => placed('beside')[0] || '');
const bgStyle = computed(() => {
  const imgs = placed('background');
  if (!imgs.length) return null;
  const spots = ['8% 12%', '62% 6%', '30% 46%', '88% 38%', '14% 78%', '70% 84%', '46% 18%', '96% 92%'];
  return { backgroundImage: spots.map((_, i) => `url("${imgs[i % imgs.length]}")`).join(','),
    backgroundPosition: spots.join(','), backgroundSize: spots.map((_, i) => `${[54, 40, 64, 46, 50, 38, 44, 58][i]}px`).join(',') };
});

// First visit: ask for a nickname (shown in the greeting and recorded as PIC in History).
const draftName = ref('');
const feedbackOpen = ref(false);
function saveName() { if (draftName.value.trim()) user.value.name = draftName.value.trim(); }

// First login (and whenever it's missing): functional, LINE and WhatsApp, needed for FGL's number request.
const needsProfile = computed(() => auth.role && config.loaded && user.value.name.trim() && profileGate.missing.length && !profileGate.skipped);
watch(needsProfile, (v) => { if (v) profileGate.open = true; }, { immediate: true }); // stays open until "Save" or "Later"
const showProfile = computed(() => auth.role && config.loaded && user.value.name.trim() && profileGate.open);
const profileTried = ref(false);
function saveProfile() { profileTried.value = true; if (!profileGate.missing.length) profileGate.open = false; }
function profileLater() {
  profileGate.open = false; profileGate.skipped = true;
  try { sessionStorage.setItem('erbd.profileLater', '1'); } catch { /* private mode */ }
}

// Sign-in: first the key (or the site password and a nickname). The server checks it, and only then do the Terms &
// Conditions open, already signed with the member's nickname (the server sends it back with the key check). On a
// device that already agreed to this version, it signs straight in.
const password = ref('');
const loginName = ref(user.value.name || '');
const termsOpen = ref(false); const statementOk = ref(false);
const termsForSignIn = ref(false); // the T&C window is the step after the key
const termsNameFixed = ref(false); // the nickname came with the key, so it can't be edited here
function openTerms() { termsForSignIn.value = false; termsOpen.value = true; }
const termsKey = 'erbd.termsRead';
const termsSeenOld = (() => { try { const v = localStorage.getItem(termsKey); return !!v && v !== TERMS_VERSION; } catch { return false; } })();
const readThisVersion = ref((() => { try { return localStorage.getItem(termsKey) === TERMS_VERSION; } catch { return false; } })());
async function acceptTerms() {
  if (!statementOk.value || !loginName.value.trim()) return;
  readThisVersion.value = true; try { localStorage.setItem(termsKey, TERMS_VERSION); } catch { /* private mode */ }
  termsOpen.value = false;
  if (termsForSignIn.value) { termsForSignIn.value = false; await signIn(); }
}
function closeTerms() { termsOpen.value = false; termsForSignIn.value = false; statementOk.value = false; }
const loginErr = ref('');
const loggingIn = ref(false);
// Member keys (when a developer switched them on): each member signs in with their own key, no site password.
// Maintenance: only developers can sign in (the developer key works in the same box).
// The sign-in form waits until the server says which kind it is (password or member key), so the wrong form never
// shows. The last answer is remembered on this device; if the server can't be reached, it says so (with Try again)
// instead of guessing.
const GATE_KEY = 'erbd.gateMode';
const gateCached = (() => { try { return localStorage.getItem(GATE_KEY); } catch { return null; } })();
const keysMode = ref(gateCached === 'keys'); const maint = ref(null); const memberKey = ref('');
const gateReady = ref(gateCached === 'keys' || gateCached === 'password');
const gateFail = ref(false);
async function askGate() {
  gateFail.value = false;
  const m = await pinsMode();
  if (!m) { if (!gateReady.value) gateFail.value = true; return; }
  keysMode.value = !!m.keys; maint.value = m.maintenance || null;
  try { localStorage.setItem(GATE_KEY, m.keys ? 'keys' : 'password'); } catch { /* private mode */ }
  gateReady.value = true;
}
watch(() => auth.checked && !auth.role, (out) => { if (out) askGate(); }, { immediate: true });
async function signIn() {
  loginErr.value = ''; loggingIn.value = true;
  if (!keysMode.value && !loginName.value.trim()) { loginErr.value = 'Give your nickname to enter.'; loggingIn.value = false; return; }
  try {
    await login(keysMode.value ? memberKey.value.trim() : password.value, loginName.value.trim(), readThisVersion.value && loginName.value.trim() ? TERMS_VERSION : '');
    if (!user.value.name.trim() && loginName.value.trim()) user.value.name = loginName.value.trim();
    password.value = ''; memberKey.value = '';
  } catch (e) {
    if (e.code === 'terms') { // the key is right: now the Terms & Conditions, signed with their nickname
      if (e.info?.name) { loginName.value = e.info.name; termsNameFixed.value = true; } else termsNameFixed.value = !keysMode.value && !!loginName.value.trim();
      statementOk.value = false; termsForSignIn.value = true; termsOpen.value = true;
    } else { loginErr.value = e.message; if (e.code === 'maintenance') maint.value = { on: true, text: e.message }; }
  } finally { loggingIn.value = false; }
}
const canEnter = computed(() => !loggingIn.value && (keysMode.value ? memberKey.value.trim().length >= 8 : !!password.value && !!loginName.value.trim()));

// Loading screens: right after signing in (until the site's settings and partners arrive), and the first time each
// tab loads, saying what's being loaded. Later reloads of a tab show a small line instead of hiding the page.
const tabFirstDone = ref({});
const tabItems = (id) => loads.list.filter((it) => (TAB_LOADS[id] || []).some((re) => re.test(it.path)));
const clock = ref(Date.now()); setInterval(() => { clock.value = Date.now(); }, 200);
watch(() => tabs.map((t) => { const l = tabItems(t.id); return l.length && l.every((x) => x.done) ? t.id : ''; }).join(','), (ids) => {
  for (const id of ids.split(',')) if (id && !tabFirstDone.value[id]) tabFirstDone.value = { ...tabFirstDone.value, [id]: true };
});
// Tabs that read Google Sheets or ESSM show the loading screen the moment they open (until their first load is in),
// instead of a blank page while their request starts. If nothing starts within a moment, the tab just shows.
const INSTANT_TABS = ['mr', 'partners', 'snd', 'bc', 'support', 'exrep', 'medapp', 'collab'];
const tabOpenedAt = ref({});
watch(tab, (id) => { if (!tabOpenedAt.value[id]) tabOpenedAt.value = { ...tabOpenedAt.value, [id]: Date.now() }; }, { immediate: true });
const tabLoading = computed(() => {
  const id = tab.value; if (tabFirstDone.value[id] || !config.loaded) return false;
  const items = tabItems(id); const busy = items.filter((x) => !x.done);
  if (busy.length) return INSTANT_TABS.includes(id) || clock.value - Math.min(...busy.map((x) => x.t0)) > 250;
  return INSTANT_TABS.includes(id) && !items.length && clock.value - (tabOpenedAt.value[id] || 0) < 1200;
});
// nothing started within the moment: count the tab as loaded, so a later reload doesn't hide it again
watch(clock, () => { const id = tab.value; if (!tabFirstDone.value[id] && INSTANT_TABS.includes(id) && !tabItems(id).length && clock.value - (tabOpenedAt.value[id] || 0) >= 1200) tabFirstDone.value = { ...tabFirstDone.value, [id]: true }; });
const tabBusyLine = computed(() => {
  if (!tabFirstDone.value[tab.value]) return '';
  const b = tabItems(tab.value).filter((x) => !x.done && clock.value - x.t0 > 800); return b.length ? `Loading ${b[b.length - 1].label}` : '';
});
// notifications people posted: fetched after signing in and every 2 minutes
const shownNotices = computed(() => { void notices.dismissed; void clock.value; return visibleNotices().slice(-3); });
watch(() => auth.role && config.loaded, (on) => { if (on) loadNotices(); }, { immediate: true });
setInterval(() => { if (auth.role && config.loaded && !document.hidden) loadNotices(); }, 120000);
const signingIn = computed(() => !!auth.role && !config.loaded && !offline.value);
// The Makara page loader covers the screen while the site opens, while it checks the sign-in, and from "I agree"
// until the site is ready; under the logo it says what it's loading.
const pageLoading = computed(() => !offline.value && !gateFail.value && (!auth.checked || (!auth.role && !gateReady.value) || signingIn.value));
const pageSay = computed(() => (signingIn.value ? loads.list.slice(-3) : []));

// After pressing a form's main button, if fields are still marked missing (red), bring the first one into view.
// Works for every form that marks missing fields with the "bad" class (LoA, MoM, Partner Database, MKT, BC Book, trackers).
const shown = (el) => !!(el.offsetParent || el.getClientRects().length);
function jumpToMissing() {
  const view = document.querySelector('#app > main') || document;
  const first = [...view.querySelectorAll('.bad:not(.sbadge):not(.pr-req):not(.tr-card), [aria-invalid="true"]')].find(shown);
  if (!first) return false;
  const r = first.getBoundingClientRect(), top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hdr-h')) || 0;
  if (r.top < top + 8 || r.bottom > window.innerHeight - 8) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const f = first.matches('input, select, textarea, button') ? first : first.querySelector('input, select, textarea, button');
  f?.focus({ preventScroll: true });
  return true;
}
onMounted(() => {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('main .btn, main button');
    if (!b || b.matches('.ghost, .x, .chip-pick, .linkish, .pr-add-btn, .pr-tool, [role="tab"]') || b.closest('nav, .seg, .overlay, .dev-dock') || b.matches('[data-nojump]')) return;
    // the check may finish after a server round-trip (e.g. LoA's missing fields), so look twice
    setTimeout(() => { if (!jumpToMissing()) setTimeout(jumpToMissing, 900); }, 120);
  });
});
// Anything loading ("Loading…", "Saving…", "Sending…" on a button or a note) fills up like a tank of water with a
// percentage: an estimate that climbs toward 95% while waiting, and fills to 100% when it's done.
const LOADING = /^(loading|saving|sending|making|preparing|checking|uploading|updating|generating|reading|running|applying|booking|deleting|removing|testing|connecting|fetching|syncing|refreshing|downloading|adding|creating|publishing|copying|exporting)\b[^]*(…|\.\.\.)$/i;
onMounted(() => {
  const tick = () => {
    const now = performance.now();
    for (const el of document.querySelectorAll('#app button, #app .btn, #app .hint, #app .off, .overlay button, .overlay .hint, .ld-card')) {
      const txt = el.textContent.replace(/\s*\d{1,3}%$/, '').trim();
      const loading = LOADING.test(txt) && txt.length < 60;
      if (loading) {
        if (!el.dataset.ld) { el.dataset.ld = String(now); el.classList.add('ld', el.matches('button, .btn, .ld-card') ? 'ld-btn' : 'ld-note'); el.classList.remove('ld-done'); }
        const t = (now - Number(el.dataset.ld)) / 1000, real = el.dataset.progress; // real progress when the page knows it
        const p = real ? Math.max(5, Math.min(99, Math.round(Number(real)))) : Math.round(10 + 85 * (1 - Math.exp(-t / 2.2)));
        el.style.setProperty('--ld', `${p}%`); el.dataset.pct = `${p}%`;
      } else if (el.dataset.ld) {
        delete el.dataset.ld; el.dataset.pct = '100%'; el.style.setProperty('--ld', '100%'); el.classList.add('ld-done');
        setTimeout(() => { if (!el.dataset.ld) { el.classList.remove('ld', 'ld-btn', 'ld-note', 'ld-done'); el.style.removeProperty('--ld'); delete el.dataset.pct; } }, 650);
      }
    }
  };
  setInterval(() => { if (!document.hidden) tick(); }, 120);
});
// full tab names when they fit on one line, short ones (LoA, MoM, ExRep…) when they don't
// (labels are never cut off with "…"; tabs that don't fit scroll sideways with faded edges)
const compact = ref(false); const compactAll = ref(false); const iconsOnly = ref(false); const navEl = ref(null);
const navOver = (nav) => {
  const rows = new Set([...nav.children].map((b) => Math.round(b.getBoundingClientRect().top)));
  return nav.scrollWidth > nav.clientWidth + 1 || rows.size > 1 || nav.getBoundingClientRect().right > window.innerWidth;
};
async function fitNav() {
  const nav = navEl.value; if (!nav) return;
  nav.classList.add('measuring'); // no padding animation while measuring (it made the full names look too wide)
  compact.value = false; compactAll.value = false; iconsOnly.value = false; await nextTick();
  // too wide: short names, but Partner Database and Market Research stay whole while they fit
  if (navOver(nav)) { compact.value = true; await nextTick(); if (navOver(nav)) compactAll.value = true; } // still too wide: those two shorten too (then the tabs scroll sideways)
  await nextTick(); nav.classList.remove('measuring'); navFade();
}
const NAV_ICONS = {
  sign: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 17c1.5-2 2.5-2 3 0s1.5 2 3 0',
  notes: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  building: 'M4 21V5l8-2v18M12 7h8v14M7 9h2M7 13h2M7 17h2M15 11h2M15 15h2',
  // two hands shaking with a tick above them (SnD & Finished)
  deal: 'M9.2 5.2l2 2 3.8-4.2M2 13.5l3.5-3 3.5 1.5 2.5-1.5 3.5.5 3.5 1.5L22 13.5M5.5 10.5 2 13.5l3 3.5M18.5 11.5 22 13.5l-3 3.5M8.5 16.5l1.8 1.8M11 15.5l2.2 2.2M13.6 14.6l2.1 2.1M5 17l2.3 2.2c.6.6 1.5.6 2.1 0',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.5 6.5h.01',
  suit: 'M9 3h6l3 2 2 16H4L6 5zM9 3l3 5 3-5M12 8l-2 13M12 8l2 13M12 8v0',
  website: 'M3 5h18v14H3zM3 9h18M6 7h.01M8.5 7h.01M11 7h.01',
  circles: 'M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
  // a megaphone, tilted up like 🔊 (Infoblasting)
  broadcast: 'M3.6 11.2l2.6-.7 1.6 5.9-2.6.7a1.6 1.6 0 0 1-2-1.1l-.7-2.8a1.6 1.6 0 0 1 1.1-2zM6.2 10.5l9.4-6.3 3.4 12.6-11.2-.4zM8.4 16.5l1.6 4.2M20.2 7.2a3 3 0 0 1 .9 3.4',
};
// the AIESEC blue man, simplified to sit with the other icons (filled, not outlined)
const BLUEMAN = 'M13.6 2.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8zM12.2 7c1.5 0 2.4 1 2.6 2.4l.4 2.3 1.6 1.4c.4.4.4 1 0 1.3-.4.3-.9.2-1.2-.1l-1.6-1.4-.3 2.4 2.2 5.4c.2.6-.1 1.2-.7 1.4-.6.2-1.1-.1-1.3-.6L12 15.6l-1.8 5.7c-.2.6-.8.9-1.4.7-.6-.2-.9-.8-.7-1.4l2.1-6.6.5-3.3-1 1.6-.5 2.4c-.1.6-.6.9-1.1.8-.6-.1-.9-.6-.8-1.2l.6-2.9c.4-2.5 1.6-4.4 4.3-4.4z';
// tabs in a row, with MKT Request + Product Support and ExRep + MedApp + Collabs joined in one tinted pill each
const navItems = computed(() => {
  const out = [];
  for (const t of tabs) {
    const last = out[out.length - 1];
    if (t.tint && last?.group === t.tint) last.tabs.push(t);
    else if (t.tint) out.push({ group: t.tint, tabs: [t] });
    else out.push(t);
  }
  return out;
});
// faded edges where more tabs are hidden (scroll sideways to see them)
function navFade() {
  const nav = navEl.value; if (!nav) return;
  nav.classList.toggle('fade-l', nav.scrollLeft > 2);
  nav.classList.toggle('fade-r', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
}
// popups (support request, new opportunity, ExRep/MedApp/Collabs) darken the page below the top bar, so tabs stay usable
function trackHead() {
  const h = document.querySelector('#app > header'); if (!h || !window.ResizeObserver) return;
  new ResizeObserver(() => document.documentElement.style.setProperty('--head-h', `${Math.round(h.getBoundingClientRect().height)}px`)).observe(h);
}
onMounted(() => { trackHead(); fitNav(); window.addEventListener('resize', fitNav); document.fonts?.ready?.then(fitNav); navEl.value?.addEventListener('scroll', navFade, { passive: true }); });
watch(tab, async () => { await nextTick(); navEl.value?.querySelector('button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
watch(navTo, (t) => { if (t && tabs.some((x) => x.id === t)) { tab.value = t; window.scrollTo({ top: 0 }); } navTo.value = ''; });
// draft backups start once signed in
watch(() => auth.role, (r) => { if (r) startDraftBackup(); }, { immediate: true });
// the header's height, so page overlays (Compare with other LCs) start under it and the tabs stay usable
onMounted(() => {
  const h = document.querySelector('#app > header');
  const set = () => document.documentElement.style.setProperty('--hdr-h', `${h ? h.getBoundingClientRect().height : 0}px`);
  set(); if (h && typeof ResizeObserver !== 'undefined') new ResizeObserver(set).observe(h);
});
onMounted(async () => {
  try { await checkAuth(); if (auth.role) await loadShared(); }
  catch (e) { if (e.status !== 401) offline.value = `Can't reach the server (${e.message}). Is it running?`; } // 401: the password window shows instead
});
</script>

<template>
  <div v-if="bgStyle" class="occ-bg" aria-hidden="true"><div class="occ-bg-tile" :style="bgStyle" /></div>
  <header :class="{ occ: occasion, compact, 'compact-all': compactAll, 'icons-only': iconsOnly }" :style="occStyle" :data-occasion="occasion?.id || null">
    <div v-if="occasion" class="occ-deco" aria-hidden="true">
      <img v-for="(x, i) in scatter" :key="'s' + i" :src="x.src" alt="" class="occ-s"
        :style="{ left: x.pos[0] + '%', top: x.pos[1] + '%', width: x.pos[3] + 'px', height: x.pos[3] + 'px', transform: `translate(-50%,-50%) rotate(${x.pos[2]}deg)` }">
      <img v-if="corners[0]" :src="corners[0]" alt="" class="occ-corner left">
      <img v-if="corners[1]" :src="corners[1]" alt="" class="occ-corner right">
    </div>
    <div class="brand-col">
      <h1 class="brand"><img :src="siteLogoSrc" alt="ERBD Site" class="logo" width="44" height="44"></h1>
      <span v-if="auth.role === 'developer'" class="dev-badge" id="devBadge" title="Developer mode"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>Dev</span>
    </div>
    <nav ref="navEl">
      <template v-for="n in navItems" :key="n.id || n.group">
        <span v-if="n.group" class="nav-group" :class="`tint-${n.group}`" :data-group="n.group">
          <button v-for="t in n.tabs" :key="t.id" :class="[{ on: tab === t.id }, `tint-${t.tint}`]" :data-tab="t.id" :title="t.label" :aria-label="t.label" @click="go(t.id)">
            <span class="t-full">{{ t.label }}</span><span class="t-short">{{ t.short || t.label }}</span>
            <svg class="t-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" :fill="t.nav === 'blueman' ? 'currentColor' : 'none'" :stroke="t.nav === 'blueman' ? 'none' : 'currentColor'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="t.nav === 'blueman' ? BLUEMAN : NAV_ICONS[t.nav]" /></svg></button>
        </span>
        <button v-else :class="{ on: tab === n.id, 'nav-icon': n.icon }" :data-tab="n.id" :title="n.label" :aria-label="n.label" @click="go(n.id)">
          <svg v-if="n.icon === 'history'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <svg v-else-if="n.icon === 'settings'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          <template v-else><span class="t-full">{{ n.label }}</span><span class="t-short">{{ n.short || n.label }}</span>
            <svg v-if="n.nav" class="t-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="NAV_ICONS[n.nav]" /></svg></template></button>
      </template>
    </nav>
    <OnlineNow />
    <button class="icon-btn" :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'" :aria-label="isDark ? 'Light mode' : 'Dark mode'" @click="toggleTheme">
      {{ isDark ? '☀' : '☾' }}
    </button>
  </header>
  <!-- pop-ups at the top right, under the top bar: connection trouble, then notifications people posted -->
  <div v-if="auth.role || conn.offline" class="toasts" id="toasts" aria-live="polite">
    <div v-if="conn.offline || conn.poor" class="toast" :class="conn.offline ? 'bad' : 'warn'" id="connBanner" role="status">
      <b class="t-title"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01" /><path v-if="conn.offline" d="M3 3l18 18" /></svg>
        {{ conn.offline ? 'You’re offline' : 'Poor connection' }}</b>
      <span>{{ conn.offline ? 'Some functions won’t work until you’re back online.' : 'Some functions may not work or may be slow.' }}</span>
      <div class="t-acts"><button type="button" class="btn small" id="connRetry" :disabled="conn.checking" @click="checkConnection">{{ conn.checking ? 'Checking…' : 'Retry' }}</button>
        <button type="button" class="btn ghost small" id="connRefresh" @click="reloadPage">Refresh</button></div>
    </div>
    <div v-if="conn.broken" class="toast bad" id="brokeBanner" role="alert"><b class="t-title">Part of this page didn’t load</b><span>Please refresh the page.</span>
      <div class="t-acts"><button type="button" class="btn small" @click="reloadPage">Refresh</button></div></div>
    <template v-if="auth.role">
      <div v-for="f in flashes.list" :key="'f' + f.id" class="toast notice flash" role="status">
        <button type="button" class="t-x" aria-label="Hide" title="Hide" @click="dropFlash(f.id)">×</button>
        <b class="t-title">{{ f.title }}</b><span v-if="f.text">{{ f.text }}</span>
      </div>
      <div v-for="n in shownNotices" :key="n.id" class="toast notice" :data-id="n.id">
        <button type="button" class="t-x" aria-label="Hide this notification" title="Hide" @click="dismissNotice(n.id)">×</button>
        <span>{{ n.text }}</span><span class="t-from">From <b>{{ n.by }}</b> · until {{ new Date(n.until).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }}</span>
      </div>
    </template>
  </div>
  <div v-if="auth.role && auth.devMode" class="devbar">
    Development mode is on for your session only. FGL links are hidden, nothing is sent anywhere, and your documents are marked “dev”.
  </div>

  <main :class="{ wide: previewOn && (tab === 'loa' || tab === 'mom' || (tab === 'mkt' && mktFeed)), mid: ['support', 'exrep', 'medapp', 'collab'].includes(tab) }">
    <h2 class="welcome" id="welcome"><template v-for="(pt, i) in parts" :key="i"><b v-if="pt.name" class="w-name">{{ nickname || 'there' }}</b><template v-else>{{ pt.text }}</template></template><img v-if="beside" :src="beside" alt="" class="occ-beside" aria-hidden="true"></h2>
    <p v-if="current.lede" class="lede">{{ current.lede }}</p>
    <div v-if="offline" class="msg err">{{ offline }}</div>
    <div v-if="config.loaded && profileGate.missing.length && (tab === 'loa' || tab === 'mom')" class="msg warn profile-warn" id="profileWarn">
      <span>You can’t make documents until you fill in your {{ profileGate.missing.join(', ') }}.</span>
      <button type="button" class="btn small" @click="profileGate.open = true">Fill in now</button>
    </div>
    <div v-if="config.loaded && !config.storage.persistent" class="msg warn">
      Storage on this host is temporary: history and saved partners will be lost when the server restarts. Set DATABASE_URL to keep them.
    </div>
    <p v-if="tabBusyLine" class="tab-busy" id="tabBusy">{{ tabBusyLine }}</p>
    <LoadingPanel v-if="tabLoading" class="tab-loader" id="tabLoader" :title="`Loading ${current.label}`" :items="tabItems(tab)" />
    <template v-for="t in tabs" :key="t.id">
      <template v-if="auth.role && (config.loaded || t.id === 'settings')">
        <DraftTabs v-if="t.drafts" v-show="tab === t.id && !(tabLoading && tab === t.id)" :kind="t.id" :comp="t.comp" :storage-key="t.drafts.key" :label="t.drafts.label" :active="tab === t.id" />
        <component :is="t.comp" v-else v-show="tab === t.id && !(tabLoading && tab === t.id)" :active="tab === t.id" />
      </template>
    </template>
  </main>

  <div v-if="auth.role" class="br-stack">
    <FeedbackTab v-if="user.name.trim() && !showProfile" v-model="feedbackOpen" />
    <DevDock v-if="auth.role === 'developer'" />
  </div>

  <footer class="appfoot">ERBD Site v{{ appVersion }}<template v-if="auth.role"> · <button type="button" class="linkish" id="openFeedback" @click="feedbackOpen = true">Send feedback</button></template></footer>

  <div v-if="termsOpen" class="overlay terms-overlay" @click.self="closeTerms">
    <div class="card terms-card" id="termsDialog" role="dialog" aria-modal="true" aria-labelledby="termsTitle">
      <button type="button" class="cmp-x" aria-label="Close" title="Close" @click="closeTerms">×</button>
      <h2 id="termsTitle">Terms &amp; Conditions</h2>
      <p v-if="termsForSignIn" class="terms-hello" id="termsHello">Hi <b>{{ loginName }}</b>, {{ keysMode ? 'your key is right' : 'the password is right' }}. {{ termsSeenOld ? 'These terms changed since you last agreed: read' : 'Read' }} them and agree to enter.</p>
      <p class="hint">ERBD Site · AIESEC in UI · version {{ TERMS_VERSION }}</p>
      <div class="terms-body">
        <section v-for="([h, ps], i) in TERMS_SECTIONS" :key="h"><h3>{{ i + 1 }}. {{ h }}</h3><p v-for="(p, j) in ps" :key="j">{{ p }}</p></section>
      </div>
      <div class="terms-sign">
        <template v-if="!termsNameFixed && !user.name.trim()"><label>Your nickname</label>
          <input v-model="loginName" id="termsName" maxlength="40" placeholder="e.g. Ben"></template>
        <label class="check"><input v-model="statementOk" type="checkbox" id="termsStatement"><span>{{ termsStatement(loginName) }}</span></label>
        <div class="actions"><button type="button" class="btn" id="termsAccept" :disabled="!statementOk || !loginName.trim() || loggingIn" @click="acceptTerms">{{ termsForSignIn ? 'I agree and enter' : 'I agree' }}</button>
          <button type="button" class="btn ghost" @click="closeTerms">Close</button></div>
      </div>
    </div>
  </div>

  <!-- the Makara loading animation: opening the site, checking the sign-in, and signing in -->
  <makara-page id="pageLoader" :loading="pageLoading" :year="loaderYear" :fade="!auth.role || null" min="1100">
    <ul v-if="pageSay.length" class="mk-say"><li v-for="it in pageSay" :key="it.id" :class="{ done: it.done }">{{ it.done ? '✓ ' + it.label.charAt(0).toUpperCase() + it.label.slice(1) : `Loading ${it.label}…` }}</li></ul>
    <span v-else-if="auth.role">Signing you in…</span><span v-else>Opening ERBD Site…</span>
  </makara-page>
  <!-- the server couldn't say which sign-in it uses: say so, never guess the form -->
  <div v-if="gateFail && !offline && !auth.role" class="overlay" id="gateLoading">
    <div class="card gate-loading"><img :src="loginLogo" alt="" class="login-logo" width="72" height="72" @error="loginLogo = loginLogoNext(loginLogo)">
      <h2>ERBD Site</h2><p class="sub" id="gateFail">Can’t reach the server right now. Check your connection and try again.</p>
      <div class="actions" style="justify-content:center"><button type="button" class="btn" id="gateRetry" @click="askGate">Try again</button></div></div>
  </div>
  <div v-else-if="auth.checked && !auth.role && !offline && gateReady" class="overlay">
    <form class="card" @submit.prevent="signIn">
      <img :src="loginLogo" alt="" class="login-logo" width="72" height="72" @error="loginLogo = loginLogoNext(loginLogo)">
      <h2>ERBD Site</h2>
      <p v-if="maint" class="maint-banner" id="maintBanner">{{ maint.text }}</p>
      <p class="sub">{{ keysMode ? 'Enter your own ERBD Site key.' : 'Enter the site password shared by the ER/BD team.' }}</p>
      <template v-if="keysMode">
        <!-- a username for the password manager, so Chrome offers to save the key -->
        <input type="text" name="username" autocomplete="username" :value="user.name || 'ERBD Site'" class="sr-only" tabindex="-1" aria-hidden="true" readonly>
        <label for="loginKey">Your key</label>
        <input v-model="memberKey" type="password" name="password" autocomplete="current-password" id="loginKey" autofocus spellcheck="false" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX">
        <p class="hint">No key yet, or lost it? Ask your VP or a developer for one. Let Chrome save it so you only type it once.</p>
      </template>
      <template v-else>
        <label>Site password</label>
        <input v-model="password" type="password" autocomplete="current-password" id="sitePassword" autofocus>
        <label>Your nickname</label>
        <input v-model="loginName" id="loginName" maxlength="40" placeholder="e.g. Ben" :readonly="!!user.name.trim()" autocomplete="nickname">
      </template>
      <p v-if="maint" class="hint" id="maintDevHint">Developers can still sign in with the developer key.</p>
      <p class="hint terms-next" id="termsNext">{{ readThisVersion ? 'You agreed to the Terms & Conditions on this device.' : 'Next, you’ll read and agree to the Terms & Conditions.' }}
        <button type="button" class="terms-link" id="openTerms" @click.prevent="openTerms">Read them</button></p>
      <div v-if="loginErr" class="msg err" id="loginError">{{ loginErr }}</div>
      <div class="actions" style="margin-top:16px"><button class="btn" type="submit" :disabled="!canEnter">{{ loggingIn ? 'Checking…' : readThisVersion ? 'Enter' : 'Next' }}</button></div>
    </form>
  </div>
  <div v-else-if="showProfile" class="overlay" id="profileOverlay">
    <form class="card profile-card" @submit.prevent="saveProfile">
      <h2>A few details for FGL</h2>
      <p class="sub">FGL’s letter number request asks who is requesting. Fill these in once to make documents.</p>
      <ProfileFields :check="profileTried" />
      <div v-if="profileTried && profileGate.missing.length" class="msg err">Still needed: {{ profileGate.missing.join(', ') }}.</div>
      <div class="actions" style="margin-top:16px">
        <button class="btn" type="submit" id="saveProfile">Save</button>
        <button class="btn ghost" type="button" id="profileLater" @click="profileLater">Later</button>
      </div>
    </form>
  </div>

  <div v-else-if="auth.role && !user.name.trim()" class="overlay">
    <form class="card" @submit.prevent="saveName">
      <h2>Welcome to ERBD Site</h2>
      <p class="sub">What should we call you? Your nickname is shown as the PIC on every document you make.</p>
      <label>Nickname</label><input v-model="draftName" autofocus placeholder="e.g. Ben" id="onboardName" maxlength="40">
      <p class="hint" id="onboardNote">This is also your name in ESSM (PIC from AIESEC). It can’t be changed after this step.</p>
      <div class="actions" style="margin-top:16px"><button class="btn" type="submit" :disabled="!draftName.trim()">Continue</button></div>
    </form>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, watch } from 'vue';
import LoaView from './views/LoaView.vue';
import MomView from './views/MomView.vue';
import HistoryView from './views/HistoryView.vue';
import SettingsView from './views/SettingsView.vue';
import PartnersView from './views/PartnersView.vue';
import DevDock from './components/DevDock.vue';
import { occasion, placed, greeting } from './occasions/state.js';
import { greetingParts } from '@shared/occasions.js';
import { loadShared, previewOn, config, user, isDark, toggleTheme, auth, checkAuth, login, profileGate } from './store.js';
import ProfileFields from './components/ProfileFields.vue';
import FeedbackTab from './components/FeedbackTab.vue';

const appVersion = __APP_VERSION__;

const tabs = [
  { id: 'loa', label: 'Letter of Agreement', comp: LoaView, lede: '' },
  { id: 'mom', label: 'Minutes of Meeting', comp: MomView, lede: '' },
  { id: 'partners', label: 'Partner Database', comp: PartnersView, lede: '' },
  { id: 'history', label: 'History', comp: HistoryView, lede: '' },
  { id: 'settings', label: 'Settings', comp: SettingsView, lede: 'Your details and developer access.' },
];
const tab = ref(tabs.some((t) => `#${t.id}` === location.hash) ? location.hash.slice(1) : 'loa');
const go = (id) => { tab.value = id; history.replaceState(null, '', `#${id}`); };
const current = computed(() => tabs.find((t) => t.id === tab.value));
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

// Site password (the server checks it and keeps a session cookie; 5 wrong tries lock it for 15 minutes).
const password = ref('');
const loginErr = ref('');
const loggingIn = ref(false);
async function signIn() {
  loginErr.value = ''; loggingIn.value = true;
  try { await login(password.value); password.value = ''; }
  catch (e) { loginErr.value = e.message; }
  finally { loggingIn.value = false; }
}

onMounted(async () => {
  try { await checkAuth(); if (auth.role) await loadShared(); }
  catch (e) { offline.value = `Can't reach the server (${e.message}). Is it running?`; }
});
</script>

<template>
  <div v-if="bgStyle" class="occ-bg" aria-hidden="true"><div class="occ-bg-tile" :style="bgStyle" /></div>
  <header :class="{ occ: occasion }" :style="occStyle" :data-occasion="occasion?.id || null">
    <div v-if="occasion" class="occ-deco" aria-hidden="true">
      <img v-for="(x, i) in scatter" :key="'s' + i" :src="x.src" alt="" class="occ-s"
        :style="{ left: x.pos[0] + '%', top: x.pos[1] + '%', width: x.pos[3] + 'px', height: x.pos[3] + 'px', transform: `translate(-50%,-50%) rotate(${x.pos[2]}deg)` }">
      <img v-if="corners[0]" :src="corners[0]" alt="" class="occ-corner left">
      <img v-if="corners[1]" :src="corners[1]" alt="" class="occ-corner right">
    </div>
    <h1 class="brand"><img src="/logo.png" alt="ERBD Site" class="logo" width="44" height="44"></h1>
    <span v-if="auth.role === 'developer'" class="pill dev" id="devBadge">Developer</span>
    <nav>
      <button v-for="t in tabs" :key="t.id" :class="{ on: tab === t.id }" @click="go(t.id)">{{ t.label }}</button>
    </nav>
    <button class="icon-btn" :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'" :aria-label="isDark ? 'Light mode' : 'Dark mode'" @click="toggleTheme">
      {{ isDark ? '☀' : '☾' }}
    </button>
  </header>
  <div v-if="auth.role && auth.devMode" class="devbar">
    Development mode is on for your session only. FGL links are hidden, nothing is sent anywhere, and your documents are marked “dev”.
  </div>

  <main :class="{ wide: previewOn && (tab === 'loa' || tab === 'mom') }">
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
    <template v-for="t in tabs" :key="t.id">
      <component :is="t.comp" v-show="tab === t.id" v-if="auth.role && (config.loaded || t.id === 'settings')" :active="tab === t.id" />
    </template>
  </main>

  <div v-if="auth.role" class="br-stack">
    <FeedbackTab v-if="user.name.trim() && !showProfile" v-model="feedbackOpen" />
    <DevDock v-if="auth.role === 'developer'" />
  </div>

  <footer class="appfoot">ERBD Site v{{ appVersion }}<template v-if="auth.role"> · <button type="button" class="linkish" id="openFeedback" @click="feedbackOpen = true">Send feedback</button></template></footer>

  <div v-if="auth.checked && !auth.role && !offline" class="overlay">
    <form class="card" @submit.prevent="signIn">
      <img src="/logo.png" alt="" class="login-logo" width="72" height="72">
      <h2>ERBD Site</h2>
      <p class="sub">Enter the site password shared by the ER/BD team.</p>
      <label>Site password</label>
      <input v-model="password" type="password" autocomplete="current-password" id="sitePassword" autofocus>
      <div v-if="loginErr" class="msg err" id="loginError">{{ loginErr }}</div>
      <div class="actions" style="margin-top:16px"><button class="btn" type="submit" :disabled="!password || loggingIn">{{ loggingIn ? 'Checking…' : 'Enter' }}</button></div>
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
      <div class="actions" style="margin-top:16px"><button class="btn" type="submit" :disabled="!draftName.trim()">Continue</button></div>
    </form>
  </div>
</template>

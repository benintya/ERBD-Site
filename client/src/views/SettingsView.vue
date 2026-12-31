<script setup>
import InfoCard from '../components/InfoCard.vue';
import MomRolesEditor from '../components/MomRolesEditor.vue';
import TrackersCard from '../components/TrackersCard.vue';
import BlogPicsCard from '../components/BlogPicsCard.vue';
import { nextTick, ref, watch } from 'vue';
import { DEPARTMENTS } from '@shared/logic.js';
import PackagesEditor from '../components/PackagesEditor.vue';
import ProfileFields from '../components/ProfileFields.vue';
import { occasionsOn } from '../occasions/state.js';
import FunctionalsEditor from '../components/FunctionalsEditor.vue';
import FeedbackCard from '../components/FeedbackCard.vue';
import TemplatesCard from '../components/TemplatesCard.vue';
import EssmCard from '../components/EssmCard.vue';
import ThemeEditor from '../components/ThemeEditor.vue';
import DraftBackupsCard from '../components/DraftBackupsCard.vue';
import NoticesCard from '../components/NoticesCard.vue';
import IgSettingsCard from '../components/IgSettingsCard.vue';
import SupportTeamCard from '../components/SupportTeamCard.vue';
import TermsLogCard from '../components/TermsLogCard.vue';
import SheetSyncCard from '../components/SheetSyncCard.vue';
import MembersCard from '../components/MembersCard.vue';
import PostexpCard from '../components/PostexpCard.vue';
import HandoverCard from '../components/HandoverCard.vue';
import MktMessagesCard from '../components/MktMessagesCard.vue';
import SiteLogoCard from '../components/SiteLogoCard.vue';
import { api } from '../api.js';
import { stage as queue, unstage, isPending, diffCount, cancelTick } from '../devChanges.js';
import { user, config, themePref, auth, isDeveloper, enterDeveloper, exitDeveloper, setDevMode, logout, sessionTick } from '../store.js';

const props = defineProps({ active: Boolean });
// Developers edit shared settings in place; the edits wait in the floating panel (bottom right) until applied.
const shared = ref(null);
const appliedShared = () => JSON.parse(JSON.stringify({ signers: config.signers, links: config.links }));
const resetShared = () => { if (config.loaded) shared.value = appliedShared(); };
watch(() => [config.loaded, config.signers, config.links], resetShared, { immediate: true });
watch(cancelTick, resetShared);
watch(shared, (v) => {
  if (!v || !config.loaded) return;
  const n = diffCount(appliedShared(), v);
  if (n) queue({ key: 'config', kind: 'config', label: 'Signatories and FGL links', count: n, payload: JSON.parse(JSON.stringify(v)) });
  else unstage('config');
}, { deep: true });

/* developer access */
// after the developer key: back to the top, where the Google connection is (the developer cards load in above
// the key's card, so keep the page there while they do)
function toTop() {
  const root = document.documentElement; root.style.overflowAnchor = 'none';
  const go = () => { window.scrollTo({ top: 0, behavior: 'auto' }); document.querySelector('#syncScriptUrl')?.focus({ preventScroll: true }); };
  go(); setTimeout(go, 200); setTimeout(go, 700); setTimeout(() => { go(); root.style.overflowAnchor = ''; }, 1300);
}
const devKey = ref('');
const devErr = ref('');
const devBusy = ref(false);
async function enter() {
  devErr.value = ''; devBusy.value = true;
  try { await enterDeveloper(devKey.value); devKey.value = ''; loadAudit(); await nextTick(); toTop(); }
  catch (e) { devErr.value = e.message; }
  finally { devBusy.value = false; }
}
async function leave() {
  const { pending, totalChanges, cancelAll } = await import('../devChanges.js');
  if (pending.value.length && !confirm(`${totalChanges.value} changes aren't applied yet. Discard them and leave developer mode?`)) return;
  cancelAll(); await exitDeveloper();
}
const until = (s) => (s ? new Date(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '');

/* passwords (developers) */
const pw = ref({ visitor: '', visitor2: '', developer: '', developer2: '' });
const pwMsg = ref({ visitor: null, developer: null });
function changePassword(target) {
  const a = pw.value[target]; const b = pw.value[`${target}2`];
  if (a !== b) { pwMsg.value[target] = { ok: false, text: 'The two entries don’t match.' }; return; }
  if (a.length < 12) { pwMsg.value[target] = { ok: false, text: 'Use at least 12 characters.' }; return; }
  queue({ key: `pw:${target}`, kind: 'password', label: target === 'visitor' ? 'Change the site password' : 'Change the developer key', count: 1, payload: { target, password: a } });
  pw.value[target] = ''; pw.value[`${target}2`] = '';
  pwMsg.value[target] = { ok: true, text: target === 'visitor'
    ? 'Waiting to apply. Once applied, everyone else has to enter the new password; you stay signed in.'
    : 'Waiting to apply. Once applied, other developer sessions end.' };
}
watch(cancelTick, () => { pwMsg.value = { visitor: null, developer: null }; });

/* activity log (developers) */
const audit = ref([]);
async function loadAudit() { if (isDeveloper.value) { try { audit.value = await api('/audit?limit=100'); } catch { audit.value = []; } } }
watch(() => props.active && isDeveloper.value, (on) => on && loadAudit(), { immediate: true });
watch(sessionTick, loadAudit);
// developer settings come in tabs, so the page isn't one long scroll ("All" shows everything)
const DEV_TABS = [
  { id: 'google', label: 'Google & ESSM', icon: 'M4 6h16v12H4zM4 10h16M10 10v8' },
  { id: 'people', label: 'Members & access', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.3M18 14.8c1.8.7 3 2.4 3.5 5.2' },
  { id: 'partners', label: 'Partners & messages', icon: 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5' },
  { id: 'docs', label: 'Documents', icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
  { id: 'look', label: 'Look', icon: 'M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1.3-1.6-1.3-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01' },
  { id: 'log', label: 'Activity log', icon: 'M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4' },
  { id: 'all', label: 'All', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' }];
const devTab = ref((() => { try { const v = localStorage.getItem('erbd.devTab'); return DEV_TABS.some((t) => t.id === v) ? v : 'google'; } catch { return 'google'; } })());
function pickDevTab(id) { devTab.value = id; try { localStorage.setItem('erbd.devTab', id); } catch { /* private mode */ } }
const fmt = (s) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<template>
  <div>
    <template v-if="!isDeveloper">
    <div class="card">
        <h2>You</h2>
        <p class="sub">Your nickname is used in the greeting and recorded as PIC and editor. Saved in this browser only.</p>
        <div class="grid">
          <div><label>Nickname</label>
            <input v-if="isDeveloper" v-model="user.name" id="userName" maxlength="40">
            <template v-else><div class="readonly-field" id="userName">{{ user.name }}</div>
              <p class="hint" id="nickNote">You may change your nickname by contacting the developer.</p></template></div>
          <div><label>Full name <span class="opt">(for FGL’s number request)</span></label><input v-model="user.fullName" placeholder="Benintya Farrel Armaya"></div>
          <div><label>Appearance</label>
            <div class="seg">
              <button type="button" :class="{ on: themePref === 'system' }" @click="themePref = 'system'">System</button>
              <button type="button" :class="{ on: themePref === 'light' }" @click="themePref = 'light'">Light</button>
              <button type="button" :class="{ on: themePref === 'dark' }" @click="themePref = 'dark'">Dark</button>
            </div></div>
          <div><label>Occasion themes</label>
            <label class="switch"><input v-model="occasionsOn" type="checkbox" id="occasionSwitch"><span class="track" />
              {{ occasionsOn ? 'On: Christmas, Eid… colour the top bar' : 'Off: plain top bar' }}</label></div>
        </div>
        <h3 class="list-title" style="margin-top:20px">For FGL’s letter number request</h3>
        <p class="sub">Needed before you can make documents.</p>
        <ProfileFields :check="true" idp="set" />
        <div class="actions" style="margin-top:14px"><button class="btn ghost small" id="logout" @click="logout">Sign out of ERBD Site</button></div>
      </div>
    </template>
    <template v-if="isDeveloper && shared">
      <nav class="dev-tabs seg" id="devTabs" aria-label="Developer settings">
        <button v-for="t in DEV_TABS" :key="t.id" type="button" :class="{ on: devTab === t.id }" :data-devtab="t.id" @click="pickDevTab(t.id)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path :d="t.icon" /></svg>{{ t.label }}</button>
      </nav>
      <div v-show="devTab === 'google' || devTab === 'all'" class="dev-group" data-group="google">
      <SheetSyncCard part="setup" />
      <EssmCard :active="props.active" />
      <SheetSyncCard part="sheets" />
      <div class="card">
        <h2>FGL forms & trackers</h2>
        <p class="sub">Shown to everyone, except developers in development mode.</p>
        <div class="url-rows">
          <div class="url-row c2"><div><label>Letter Number Request form</label><input v-model="shared.links.numberForm"></div>
            <div><label>Letter Tracker</label><input v-model="shared.links.letterTracker"></div></div>
          <div class="url-row c2"><div><label>MoM QC submission form</label><input v-model="shared.links.momForm" id="momFormLink"></div>
            <div><label>MoM Tracker <span class="opt">(anyone with the link can view; the site reads each department’s tab)</span></label><input v-model="shared.links.momTracker" id="momTrackerLink"></div></div>
          <div class="url-row c1"><div><label>Sign.com documents page (LoA step 4)</label><input v-model="shared.links.signCom" id="signComLink" placeholder="https://…"></div></div>
        </div>
        <div v-if="isPending('config')" class="pending-note" id="sharedPending">Signatory and link edits are waiting in the panel at the bottom right.</div>
      </div>
      <TrackersCard />
      </div>
      <div v-show="devTab === 'people' || devTab === 'all'" class="dev-group" data-group="people">
      <MembersCard :active="props.active" />
      <TermsLogCard :active="props.active" />
      <div class="card">
        <h2>Passwords</h2>
        <p class="sub">At least 12 characters. Changing the site password signs everyone else out. Five wrong tries lock that device’s network for 15 minutes.</p>
        <div class="pw-cols">
          <div class="pw-col"><h3 class="list-title">Site password</h3>
            <label>New site password</label><input v-model="pw.visitor" type="password" autocomplete="new-password" id="newVisitorPw">
            <label>Type it again</label><input v-model="pw.visitor2" type="password" autocomplete="new-password" id="newVisitorPw2">
            <div class="actions" style="margin-top:10px"><button class="btn small" id="saveVisitorPw" :disabled="!pw.visitor" @click="changePassword('visitor')">Change site password</button>
              <button v-if="isPending('pw:visitor')" class="btn ghost small" @click="unstage('pw:visitor'); pwMsg.visitor = null">Undo</button></div>
            <div v-if="pwMsg.visitor" class="msg" :class="pwMsg.visitor.ok ? 'ok' : 'err'" id="visitorPwMsg">{{ pwMsg.visitor.text }}</div></div>
          <div class="pw-col"><h3 class="list-title">Developer key</h3>
            <label>New developer key</label><input v-model="pw.developer" type="password" autocomplete="new-password">
            <label>Type it again</label><input v-model="pw.developer2" type="password" autocomplete="new-password">
            <div class="actions" style="margin-top:10px"><button class="btn small" :disabled="!pw.developer" @click="changePassword('developer')">Change developer key</button>
              <button v-if="isPending('pw:developer')" class="btn ghost small" @click="unstage('pw:developer'); pwMsg.developer = null">Undo</button></div>
            <div v-if="pwMsg.developer" class="msg" :class="pwMsg.developer.ok ? 'ok' : 'err'">{{ pwMsg.developer.text }}</div></div>
        </div>
      </div>
      <HandoverCard :active="props.active" />
      </div>
      <div v-show="devTab === 'partners' || devTab === 'all'" class="dev-group" data-group="partners">
      <PostexpCard :active="props.active" />
      <FeedbackCard />
      <MktMessagesCard />
      <SupportTeamCard :active="props.active" />
      <IgSettingsCard :active="props.active" />
      <BlogPicsCard />
      </div>
      <div v-show="devTab === 'docs' || devTab === 'all'" class="dev-group" data-group="docs">
      <div class="card">
        <h2>LoA signatories (First Party)</h2>
        <p class="sub">Shared with everyone. Printed in the opening, the coordinator article and the signature block.</p>
        <div class="grid">
          <div><label>Head of ER: name</label><input v-model="shared.signers.ER.name"></div>
          <div><label>Head of BD: name</label><input v-model="shared.signers.BD.name"></div>
          <div><label>ER phone</label><input v-model="shared.signers.ER.phone"></div>
          <div><label>BD phone</label><input v-model="shared.signers.BD.phone"></div>
          <div><label>ER email</label><input v-model="shared.signers.ER.email"></div>
          <div><label>BD email</label><input v-model="shared.signers.BD.email"></div>
        </div>
      </div>
      <FunctionalsEditor />
      <MomRolesEditor />
      <PackagesEditor />
      <TemplatesCard />
      </div>
      <div v-show="devTab === 'look' || devTab === 'all'" class="dev-group" data-group="look">
      <ThemeEditor />
      <SiteLogoCard />
      </div>
      <div v-show="devTab === 'log' || devTab === 'all'" class="dev-group" data-group="log">
      <div class="card">
        <h2>Activity log</h2>
        <p class="sub">The last 100 changes to shared data. Names are the nicknames people entered.</p>
        <table class="list audit" v-if="audit.length" id="auditTable">
          <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
          <tbody><tr v-for="e in audit" :key="e.id">
            <td style="white-space:nowrap">{{ fmt(e.at) }}</td>
            <td>{{ e.actor }} <span v-if="e.role === 'developer'" class="pill dev">dev</span></td>
            <td>{{ e.summary || e.action }}</td>
          </tr></tbody>
        </table>
        <div v-else class="hint">Nothing yet.</div>
        <div class="hint" style="margin-top:10px">Database: {{ config.storage.kind === 'postgres' ? 'Postgres (DATABASE_URL)' : 'embedded, on this server' }}{{ config.storage.persistent ? '' : ' — temporary, set DATABASE_URL' }}</div>
      </div>
      </div>
    </template>
    <NoticesCard />
    <DraftBackupsCard :active="props.active" />
    <InfoCard />
    <div class="card" id="developerCard">
      <h2>Developer access</h2>
      <template v-if="!isDeveloper">
        <p class="sub">For the people maintaining ERBD Site. The developer key unlocks development mode, shared settings, password changes and the activity log for your session only.</p>
        <form class="grid" style="grid-template-columns: 1fr auto; align-items:end" @submit.prevent="enter">
          <div><label>Developer key</label><input v-model="devKey" type="password" autocomplete="off" id="devKey"></div>
          <button class="btn" type="submit" :disabled="!devKey || devBusy" id="devEnter" data-nojump>Enter developer mode</button>
        </form>
        <div v-if="devErr" class="msg err" id="devError">{{ devErr }}</div>
      </template>
      <template v-else>
        <p class="sub">You’re a developer in this browser until {{ until(auth.developerUntil) }} (3 hours). Other visitors are not affected by anything below.</p>
        <p class="hint">Development mode and Maintenance are in the floating panel at the bottom right.</p>
      </template>
    </div>

    <div v-if="!isDeveloper" class="hint" style="margin:0 4px 16px">Signatories, FGL links and passwords can be changed by developers only.</div>
  </div>
</template>

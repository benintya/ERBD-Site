// Draft backups: every so often the LoA, MoM and press release drafts in this browser are copied to the server
// (and from there to the "Drafts" tab of the backup spreadsheet), so a crash or a cleared browser doesn't lose them.
import { api } from './api.js';
import { user } from './store.js';

export const DRAFT_KINDS = [['loa', 'loaDraft', 'LoA'], ['mom', 'momDraft', 'MoM'], ['pr', 'prDraft', 'Press release']];
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export function deviceId() {
  let id = get('erbd.deviceId');
  if (!id) { id = Math.random().toString(36).slice(2, 12); set('erbd.deviceId', id); }
  return id;
}
export function collectDrafts() {
  const out = [];
  for (const [kind, sk] of DRAFT_KINDS) {
    let tabs; try { tabs = JSON.parse(get(`erbd.tabs.${kind}`)); } catch { tabs = null; }
    const list = tabs?.list?.length ? tabs.list : [{ id: 'main', title: '' }];
    for (const t of list) {
      const raw = get(`erbd.${t.id === 'main' ? sk : `${sk}.${t.id}`}`);
      if (raw && raw.length > 2 && raw.length < 60000) out.push({ kind, id: t.id, title: t.title || '', json: raw });
    }
  }
  return out;
}
let last = '';
async function push(beacon = false) {
  const name = user.value.name?.trim(); if (!name) return;
  const drafts = collectDrafts(); const body = JSON.stringify({ device: deviceId(), user: name, drafts });
  if (body === last) return;
  if (beacon && navigator.sendBeacon) { if (navigator.sendBeacon('/api/drafts', new Blob([body], { type: 'application/json' }))) last = body; return; }
  try { await api('/drafts', { body: JSON.parse(body) }); last = body; } catch { /* next time */ }
}
let started = false;
export function startDraftBackup() {
  if (started) return; started = true;
  setTimeout(push, 15000);
  setInterval(push, 90000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) push(true); });
}
/** Put a backed-up draft back as a new tab of its kind (the page reloads to show it). */
export function restoreDraft(d) {
  const kind = DRAFT_KINDS.find((k) => k[0] === d.kind); if (!kind) return;
  const id = Math.random().toString(36).slice(2, 9);
  let tabs; try { tabs = JSON.parse(get(`erbd.tabs.${d.kind}`)); } catch { tabs = null; }
  tabs = tabs?.list ? tabs : { list: [{ id: 'main', title: '' }], cur: 'main' };
  if (tabs.list.length >= 10) return 'full';
  set(`erbd.${kind[1]}.${id}`, d.json);
  tabs.list.push({ id, title: d.title || '' }); tabs.cur = id;
  set(`erbd.tabs.${d.kind}`, JSON.stringify(tabs));
  location.hash = d.kind === 'pr' ? 'medapp' : d.kind;
  location.reload();
  return 'ok';
}

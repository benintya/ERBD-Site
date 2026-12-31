export class ApiError extends Error {
  constructor(message, missing = [], info = {}) { super(message); this.missing = missing; this.status = info.status; this.info = info; this.code = info.code; }
}

/** Who is using this browser; sent with every request so the server can record the PIC / editor. Set by store.js. */
export const identity = { nickname: '', fullName: '' };
/** Called when the server says the session is gone (password changed, expired). Set by store.js. */
export const hooks = { onSignedOut: () => {}, onRoleChanged: () => {} };

/* Connection health: offline (the browser says so), or poor. A failed or slow request only raises a suspicion:
   the site then pings the server a couple of times, and says "Poor connection" only if those pings fail or are slow
   too (so one slow Google read doesn't cry wolf). Shown as a pop-up by App.vue; clears once pings are quick again. */
import { reactive } from 'vue';
export const conn = reactive({ offline: typeof navigator !== 'undefined' && navigator.onLine === false, poor: false, at: 0, broken: '', checking: false });
const SLOW_MS = 6000;
let slowCount = 0;
async function ping(timeout = 5000) {
  const t = performance.now(); const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), timeout);
  try { const r = await fetch('/api/health', { cache: 'no-store', signal: ctl?.signal }); return r.ok ? performance.now() - t : Infinity; } catch { return Infinity; } finally { clearTimeout(timer); }
}
/** Check the connection for real: two pings; poor only if both fail or take over 2.5 s. Returns true when it's fine. */
export async function checkConnection() {
  if (conn.checking) return !conn.poor;
  conn.checking = true;
  try {
    const a = await ping(); const b = a < 2500 ? a : await ping();
    const good = Math.min(a, b) < 2500;
    if (good) { conn.poor = false; conn.offline = false; slowCount = 0; } else { conn.poor = true; conn.at = Date.now(); }
    return good;
  } finally { conn.checking = false; }
}
function markPoor() { if (!conn.poor) checkConnection(); }
function markGood(ms) { if (ms < 2500) { slowCount = 0; if (conn.poor && Date.now() - conn.at > 8000) conn.poor = false; } }
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => { conn.offline = true; });
  window.addEventListener('online', () => { conn.offline = false; checkConnection(); });
  // while it looks poor, check every 15 s whether the server answers quickly again
  setInterval(() => { if (conn.poor || conn.offline) checkConnection(); }, 15000);
}

/* What's loading right now (GET requests), so tabs can say what they're waiting for. Finished ones stay a few
   seconds with a tick, so the list reads as progress. */
import { loadLabel } from './loadLabels.js';
export const loads = reactive({ list: [] }); let loadSeq = 0;
function trackLoad(path) {
  const it = { id: ++loadSeq, path, label: loadLabel(path), t0: Date.now(), done: false };
  loads.list.push(it); const ref = loads.list[loads.list.length - 1];
  return () => { ref.done = true; ref.t1 = Date.now(); setTimeout(() => { const i = loads.list.indexOf(ref); if (i >= 0) loads.list.splice(i, 1); }, 6000); };
}

export async function api(path, opts = {}) {
  const isGet = !opts.body && (!opts.method || opts.method === 'GET') && !/^\/(health|auth\/)/.test(path);
  const end = isGet ? trackLoad(path) : null;
  try { return await apiInner(path, opts); } finally { end?.(); }
}
async function apiInner(path, { body, method, json = true } = {}) {
  const isForm = body instanceof FormData;
  const headers = { 'X-User-Nickname': encodeURIComponent(identity.nickname), 'X-User-Fullname': encodeURIComponent(identity.fullName) };
  if (body && !isForm) headers['Content-Type'] = 'application/json';
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method: method || (body ? 'POST' : 'GET'),
      headers, credentials: 'same-origin',
      body: body && !isForm ? JSON.stringify(body) : body,
    });
  } catch (err) { markPoor(); throw new ApiError('No connection: check your internet and try again.', [], { status: 0, code: 'network' }); }
  const ms = performance.now() - t0;
  // slow answers from quick routes (not uploads or Google reads, which are slow anyway) count as a poor connection
  if (ms > SLOW_MS && !isForm && (method || 'GET') === 'GET' && !/sheet|essm|snd|speakers|postexp|tracker|leaderboard|infoblast|mr-|research|drafts/.test(path)) { if (++slowCount >= 2) markPoor(); }
  else markGood(ms);
  if (res.status === 502 || res.status === 503 || res.status === 504) markPoor();
  if (!res.ok) {
    let e = {};
    try { e = await res.json(); } catch {
      // Vercel stops a request after 30 s and answers 504 without a message: say what happened in words
      e = { error: res.status === 504 ? 'The server took too long (Google Sheets can be slow). Press refresh to try again.'
        : res.status === 502 || res.status === 503 ? 'The server is busy or restarting. Try again in a moment.' : `${res.status} ${res.statusText}`.trim() };
    }
    if (res.status === 401 && e.code === 'auth') hooks.onSignedOut();
    if (res.status === 403 && e.code === 'developer') hooks.onRoleChanged(); // developer time ran out
    throw new ApiError(e.error || 'Request failed', e.missing || [], { status: res.status, ...e });
  }
  return json ? res.json() : res;
}

/** POST and save the returned .docx using the server's filename. */
export async function download(path, body) {
  const res = await api(path, { body, json: false });
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/);
  const name = m ? decodeURIComponent(m[1]) : 'document.docx';
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

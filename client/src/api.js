export class ApiError extends Error {
  constructor(message, missing = [], info = {}) { super(message); this.missing = missing; this.status = info.status; this.info = info; this.code = info.code; }
}

/** Who is using this browser; sent with every request so the server can record the PIC / editor. Set by store.js. */
export const identity = { nickname: '', fullName: '' };
/** Called when the server says the session is gone (password changed, expired). Set by store.js. */
export const hooks = { onSignedOut: () => {}, onRoleChanged: () => {} };

/* Connection health: offline (browser says so), or poor (a request failed on the network, or our own
   requests are slow). Shown as a notice by App.vue; clears itself once requests are quick again. */
import { reactive } from 'vue';
export const conn = reactive({ offline: typeof navigator !== 'undefined' && navigator.onLine === false, poor: false, at: 0, broken: '' });
const SLOW_MS = 6000;
let slowCount = 0;
function markPoor() { conn.poor = true; conn.at = Date.now(); }
function markGood(ms) { if (ms < 2500) { slowCount = 0; if (conn.poor && Date.now() - conn.at > 8000) conn.poor = false; } }
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => { conn.offline = true; });
  window.addEventListener('online', () => { conn.offline = false; markPoor(); });
  // while it looks poor, check every 15 s whether the server answers quickly again
  setInterval(async () => {
    if (!conn.poor && !conn.offline) return;
    const t = performance.now();
    try { const r = await fetch('/api/health', { cache: 'no-store' }); if (r.ok) { conn.offline = false; const ms = performance.now() - t; if (ms < 2500) { conn.poor = false; slowCount = 0; } } } catch { /* still down */ }
  }, 15000);
}

export async function api(path, { body, method, json = true } = {}) {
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
    try { e = await res.json(); } catch { e = { error: `${res.status} ${res.statusText}` }; }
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

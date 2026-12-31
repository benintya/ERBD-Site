import { TERMS_VERSION } from '../../shared/terms.js';
// Access control for ERBD Site.
//
//   Visitor   : enters the site password (default set by the LC, changeable only by developers).
//   Developer : a visitor who also entered the developer key in Settings. Gets the development-mode
//               switch (per session), shared settings, password changes and the activity log.
//
// Passwords are stored as scrypt hashes in app_setting 'auth', never in plain text.
// Sessions are signed cookies (HMAC-SHA256), so they work across Vercel's serverless instances.
// Wrong guesses are counted in the database per IP: 5 tries, then a 15-minute lock (member keys: 3 tries).
//
// Member keys (v1.41): when a developer switches them on, each member signs in with their own key (no site password,
// no PIN). A sign-in lasts 3 months. The developer key also works on the sign-in screen (needed during maintenance).
// Maintenance: while a developer has it on, only developers can sign in or stay signed in.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import { membersState, saveMembers, findMember, findByKey, publicMember, cleanMember, memberProblems, PIN_RE, newId } from './members.js';

const scrypt = promisify(crypto.scrypt);
export const MAX_TRIES = 5;
export const KEY_TRIES = 3; // member keys: 3 wrong tries per device, then the lock
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 12;
const COOKIE = 'erbd_session';
const SESSION_DAYS = 90; // a sign-in lasts 3 months
const DEVELOPER_HOURS = 3;

// Hashes of the passwords chosen by the LC (Dec 2026). Override at first start with the
// VISITOR_PASSWORD / DEVELOPER_KEY environment variables, or change them later in Settings (developers).
const DEFAULT_VISITOR_HASH = 'scrypt$16384$BjJYLHNc2riZicNrSvetyw==$M0Q/joEmTR3E1LKnrxamHZT4csrNSF828wed+jXLvm8=';
const DEFAULT_DEVELOPER_HASH = 'scrypt$16384$lIwfEvXQTWF4F92GClsM/w==$joJI6ZfEPS8bhIRObq5ddE/iRQtaEpqLErymLbQjMLw=';

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(String(pw), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${h.toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, n, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const h = await scrypt(String(pw ?? ''), Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: 8, p: 1 });
  return crypto.timingSafeEqual(h, expected);
}

const envDevMode = process.env.DEV_MODE === undefined ? null : /^(1|true|yes|on)$/i.test(process.env.DEV_MODE);

export function createAuth(getStore) {
  let cache = null; // { auth, secret, at }
  async function state() {
    if (cache && Date.now() - cache.at < 10_000) return cache;
    const store = await getStore();
    const auth = await store.initSetting('auth', {
      visitorHash: process.env.VISITOR_PASSWORD ? await hashPassword(process.env.VISITOR_PASSWORD) : DEFAULT_VISITOR_HASH,
      developerHash: process.env.DEVELOPER_KEY ? await hashPassword(process.env.DEVELOPER_KEY) : DEFAULT_DEVELOPER_HASH,
      visitorVersion: 1, developerVersion: 1,
    });
    const secret = process.env.SESSION_SECRET || await store.initSetting('session_secret', crypto.randomBytes(32).toString('hex'));
    const members = await membersState(store);
    const maintenance = (await store.getSetting('maintenance')) || { on: false, until: '' };
    cache = { auth, secret, members, maintenance, at: Date.now() };
    return cache;
  }

  /* ----- signed cookie ----- */
  const b64 = (s) => Buffer.from(s).toString('base64url');
  const mac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
  function writeSession(req, res, payload) {
    return state().then(({ secret }) => {
      const data = b64(JSON.stringify(payload));
      const secure = req.secure ? '; Secure' : '';
      res.append('Set-Cookie', `${COOKIE}=${data}.${mac(secret, data)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`);
    });
  }
  function clearSession(req, res) { res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${req.secure ? '; Secure' : ''}`); }

  async function readSession(req) {
    const raw = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!raw) return null;
    const [data, sig] = raw.split('.');
    const { secret, auth, members, maintenance } = await state();
    const good = mac(secret, data || '');
    if (!sig || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
    let p;
    try { p = JSON.parse(Buffer.from(data, 'base64url').toString()); } catch { return null; }
    if (p.v !== auth.visitorVersion || Date.now() - p.iat > SESSION_DAYS * 86400e3) return null; // password changed or expired
    let role = 'visitor';
    if (p.r === 'developer' && p.dv === auth.developerVersion && Date.now() - p.dat < DEVELOPER_HOURS * 3600e3) role = 'developer';
    const devMode = envDevMode ?? (role === 'developer' ? p.d !== false : false);
    // personal PINs: the session belongs to an active member (a session from before PINs were on, or of a removed
    // member, or one whose PIN was reset, signs in again)
    // member keys: the session belongs to a member whose key hasn't been replaced or turned off since
    const member = p.u ? members.list.find((m) => m.id === p.u && m.status === 'active' && (p.kv ? m.keyHash && (m.keyVersion || 1) === p.kv : (m.pinVersion || 1) === (p.pv || 1))) || null : null;
    if (members.on && !member && role !== 'developer') return null;
    if (members.on && p.u && !p.kv) return null; // a PIN-era session: sign in again with your key
    if (maintenance.on && role !== 'developer') return null; // under maintenance: only developers stay in
    return { ...p, role, devMode, member };
  }
  const issue = async (req, res, extra) => {
    const { auth } = await state();
    const base = req.session && req.session.role ? { iat: req.session.iat, ...(req.session.u ? { u: req.session.u, pv: req.session.pv, kv: req.session.kv } : {}) } : { iat: Date.now() };
    await writeSession(req, res, { ...base, v: auth.visitorVersion, r: 'visitor', ...extra });
  };

  /* ----- lockout ----- */
  async function checkPassword(req, kind, given, storedHash, keyOverride, tries = MAX_TRIES) {
    const store = await getStore();
    const key = keyOverride || `${kind}:${req.ip}`;
    const st = await store.attemptState(key);
    if (st.lockedUntil) return { locked: st.lockedUntil };
    if (await verifyPassword(given, storedHash)) { if (st.failures) await store.clearFailures(key); return { ok: true }; }
    const f = await store.recordFailure(key, tries, LOCK_MINUTES);
    if (f.lockedUntil) {
      await store.audit({ name: `IP ${req.ip}`, role: 'visitor' }, `auth.${kind}_locked`, 'auth', null, `${tries} wrong ${kind === 'visitor' ? 'site passwords' : kind === 'pin' ? `PINs for ${keyOverride}` : kind === 'key' ? 'member keys' : 'developer keys'}; locked ${LOCK_MINUTES} min`);
      return { locked: f.lockedUntil };
    }
    return { triesLeft: tries - f.failures };
  }
  /** Member keys: find whose key it is; a wrong one counts against this device (3 tries). */
  async function checkKey(req, given, list) {
    const store = await getStore(); const k = `key:${req.ip}`;
    const st = await store.attemptState(k);
    if (st.lockedUntil) return { locked: st.lockedUntil };
    const m = findByKey(list, given);
    if (m) { if (st.failures) await store.clearFailures(k); return { member: m }; }
    return { ...(await checkPassword(req, 'key', '', 'none', k, KEY_TRIES)), wrongKey: true };
  }
  const maintReply = (res, mt) => res.status(503).json({ code: 'maintenance', until: mt.until || '', error: maintText(mt) });
  function lockedReply(res, until) {
    const mins = Math.max(1, Math.ceil((new Date(until) - Date.now()) / 60000));
    return res.status(429).json({ error: `Too many wrong tries. Try again in ${mins} minute${mins > 1 ? 's' : ''}.`, code: 'locked', lockedUntil: until });
  }
  const maintText = (mt) => `Sorry! For your better experience, ERBD Site is under maintenance${mt.until ? ` until ${fmtUntil(mt.until)}` : ''}.`;
  const fmtUntil = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? String(iso) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'; };
  const wrongReply = (res, left, what) => res.status(401).json({
    error: `Wrong ${what}. ${left} ${left === 1 ? 'try' : 'tries'} left before a ${LOCK_MINUTES}-minute lock.`, code: 'wrong', triesLeft: left,
  });

  /* ----- middleware ----- */
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const session = wrap(async (req, res, next) => { req.session = await readSession(req); next(); });
  const requireVisitor = (req, res, next) => (req.session ? next() : res.status(401).json({ error: 'Please sign in.', code: 'auth' }));
  const requireDeveloper = (req, res, next) => {
    if (!req.session) return res.status(401).json({ error: 'Please enter the site password.', code: 'auth' });
    if (req.session.role !== 'developer') return res.status(403).json({ error: 'Only developers can do this. Enter the developer key in Settings.', code: 'developer' });
    next();
  };
  /** Who is acting: the nickname sent by the browser, plus the session role. */
  const actor = async (req) => {
    const m = req.session?.member; // with personal PINs, the signed-in member (not what the browser says)
    const nick = m ? m.nickname : decodeURIComponent(String(req.get('X-User-Nickname') || '')).trim().slice(0, 40);
    const full = m ? m.fullName : decodeURIComponent(String(req.get('X-User-Fullname') || '')).trim();
    const store = await getStore();
    return { id: await store.touchUser(nick, full), name: nick || 'Unknown', role: req.session?.role || 'visitor' };
  };

  /* ----- routes ----- */
  const r = express.Router();
  const me = (s) => ({ role: s.role, devMode: s.devMode, devModeLocked: envDevMode !== null,
    developerUntil: s.role === 'developer' ? new Date(s.dat + DEVELOPER_HOURS * 3600e3).toISOString() : null, member: publicMember(s.member), contacts: canSeeContacts({ session: s }) });

  const mask = (e) => String(e || '').replace(/^(.{2}).*(@.*)$/, '$1…$2');
  async function logTerms(name, req) {
    const st = await getStore();
    const log = (await st.getSetting('termsLog')) || [];
    log.unshift({ name, at: new Date().toISOString(), version: TERMS_VERSION, agent: String(req.headers['user-agent'] || '').replace(/^Mozilla\/5\.0 /, '').slice(0, 90) });
    await st.setSetting('termsLog', log.slice(0, 1000), { id: null, name });
  }
  async function touchMember(id) {
    const store = await getStore(); const st = await membersState(store);
    const m = st.list.find((x) => x.id === id); if (!m) return;
    m.lastSignIn = new Date().toISOString(); await saveMembers(store, st, { id: null, name: m.nickname }); cache = null;
  }
  r.get('/mode', wrap(async (req, res) => {
    const { members, maintenance: mt } = await state();
    const loaderYear = (await (await getStore()).getSetting('loaderYear')) || '2026';
    res.json({ keys: members.on, pins: false, loaderYear, maintenance: mt.on ? { on: true, until: mt.until || '', text: maintText(mt) } : null });
  }));

  r.get('/me', (req, res) => (req.session ? res.json(me(req.session)) : res.status(401).json({ error: 'Not signed in', code: 'auth' })));

  r.post('/login', wrap(async (req, res) => {
    const { auth, members, maintenance: mt } = await state();
    const given = String(req.body?.key ?? req.body?.password ?? '');
    const noTerms = () => res.status(400).json({ error: 'Agree to the Terms & Conditions to sign in.', code: 'terms' });
    // the developer key works on the sign-in screen too (also during maintenance)
    if (given && await verifyPassword(given, auth.developerHash)) {
      if (req.body?.terms !== TERMS_VERSION) return noTerms();
      const st = await getStore(); const name = String(req.body?.name || '').trim().slice(0, 40) || 'Developer';
      await logTerms(name, req); req.session = null;
      const dat = Date.now();
      await writeSession(req, res, { iat: dat, v: auth.visitorVersion, r: 'developer', dv: auth.developerVersion, dat, d: true });
      await st.audit({ name, role: 'developer' }, 'auth.developer_enter', 'auth', null, 'Signed in with the developer key');
      return res.json(me({ role: 'developer', devMode: envDevMode ?? true, dat, member: null }));
    }
    let member = null;
    if (members.on) { // member keys
      const c = await checkKey(req, given, members.list);
      if (c.locked) return lockedReply(res, c.locked);
      if (!c.member) return wrongReply(res, c.triesLeft, 'key');
      member = c.member;
      if (mt.on) return maintReply(res, mt);
    } else { // site password + nickname
      const c = await checkPassword(req, 'visitor', given, auth.visitorHash);
      if (c.locked) return lockedReply(res, c.locked);
      if (!c.ok) return wrongReply(res, c.triesLeft, 'password');
      if (mt.on) return maintReply(res, mt);
      if (!String(req.body?.name || '').trim()) return res.status(400).json({ error: 'Agree to the Terms & Conditions (with your nickname) to sign in.', code: 'terms' });
    }
    // right key, terms not agreed yet: say whose key it is, so the Terms & Conditions open signed with their nickname
    if (req.body?.terms !== TERMS_VERSION) return res.status(400).json({ error: 'Agree to the Terms & Conditions to sign in.', code: 'terms', name: member ? member.nickname : undefined });
    const name = member ? member.nickname : String(req.body?.name || '').trim().slice(0, 40);
    if (member) await touchMember(member.id);
    await logTerms(name, req);
    req.session = null;
    await issue(req, res, member ? { u: member.id, kv: member.keyVersion || 1 } : {});
    res.json({ role: 'visitor', devMode: envDevMode ?? false, devModeLocked: envDevMode !== null, member: publicMember(member), contacts: member?.access !== 'other' });
  }));

  // personal PINs: someone on the list sets their PIN, or someone not on it registers (a developer approves them)
  // members don't register themselves any more (v1.41): a developer adds them and makes their key
  r.post('/register', (req, res) => res.status(410).json({ error: 'Ask your VP or a developer for your key.' }));

  r.post('/logout', (req, res) => { clearSession(req, res); res.json({ ok: true }); });

  r.post('/developer', requireVisitor, wrap(async (req, res) => {
    const { auth } = await state();
    const c = await checkPassword(req, 'developer', req.body?.key, auth.developerHash);
    if (c.locked) return lockedReply(res, c.locked);
    if (!c.ok) return wrongReply(res, c.triesLeft, 'developer key');
    const dat = Date.now();
    await issue(req, res, { r: 'developer', dv: auth.developerVersion, dat, d: true });
    const a = await actor(req);
    await (await getStore()).audit({ ...a, role: 'developer' }, 'auth.developer_enter', 'auth', null, 'Entered developer mode');
    res.json(me({ role: 'developer', devMode: envDevMode ?? true, dat }));
  }));

  r.post('/developer/exit', requireVisitor, wrap(async (req, res) => {
    await issue(req, res, {});
    res.json(me({ role: 'visitor', devMode: envDevMode ?? false }));
  }));

  r.put('/devmode', requireDeveloper, wrap(async (req, res) => {
    const s = req.session;
    await issue(req, res, { r: 'developer', dv: s.dv, dat: s.dat, d: !!req.body?.on });
    res.json(me({ ...s, devMode: envDevMode ?? !!req.body?.on }));
  }));

  r.put('/password', requireDeveloper, wrap(async (req, res) => {
    const target = req.body?.target === 'developer' ? 'developer' : 'visitor';
    const pw = String(req.body?.password || '');
    if (pw.length < MIN_PASSWORD) return res.status(400).json({ error: `Use at least ${MIN_PASSWORD} characters.` });
    if (/^\s|\s$/.test(pw)) return res.status(400).json({ error: 'The password can’t start or end with a space.' });
    const store = await getStore();
    const { auth } = await state();
    const other = target === 'visitor' ? auth.developerHash : auth.visitorHash;
    if (await verifyPassword(pw, other)) return res.status(400).json({ error: 'The site password and the developer key must be different.' });
    const next = { ...auth };
    if (target === 'visitor') { next.visitorHash = await hashPassword(pw); next.visitorVersion = auth.visitorVersion + 1; }
    else { next.developerHash = await hashPassword(pw); next.developerVersion = auth.developerVersion + 1; }
    const a = await actor(req);
    await store.setSetting('auth', next, a);
    cache = null;
    await store.audit(a, `auth.${target}_password_change`, 'auth', null,
      target === 'visitor' ? 'Changed the site password (everyone else must sign in again)' : 'Changed the developer key (other developer sessions ended)');
    // Keep the developer who made the change signed in.
    const s = req.session;
    req.session = { iat: Date.now() };
    await writeSession(req, res, { iat: Date.now(), v: next.visitorVersion, r: 'developer', dv: next.developerVersion, dat: s.dat, d: s.d !== false, ...(s.u ? { u: s.u, pv: s.pv, kv: s.kv } : {}) });
    res.json({ ok: true });
  }));

  /** Call after the member list changes (so sessions and sign-in see it at once). */
  const invalidate = () => { cache = null; };
  const api = { session, requireVisitor, requireDeveloper, actor, invalidate, router: r, onRegistered: null };
  return api;
}

// Contact details: everyone except members whose key is "Non-ERBD member" (developers always see them)
export function canSeeContacts(req) { return !!req.session && (req.session.role === 'developer' || req.session.member?.access !== 'other'); }

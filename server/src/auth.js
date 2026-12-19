// Access control for ERBD Site.
//
//   Visitor   : enters the site password (default set by the LC, changeable only by developers).
//   Developer : a visitor who also entered the developer key in Settings. Gets the development-mode
//               switch (per session), shared settings, password changes and the activity log.
//
// Passwords are stored as scrypt hashes in app_setting 'auth', never in plain text.
// Sessions are signed cookies (HMAC-SHA256), so they work across Vercel's serverless instances.
// Wrong guesses are counted in the database per IP: 5 tries, then a 15-minute lock.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';

const scrypt = promisify(crypto.scrypt);
export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 12;
const COOKIE = 'erbd_session';
const SESSION_DAYS = 30;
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
    cache = { auth, secret, at: Date.now() };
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
    const { secret, auth } = await state();
    const good = mac(secret, data || '');
    if (!sig || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
    let p;
    try { p = JSON.parse(Buffer.from(data, 'base64url').toString()); } catch { return null; }
    if (p.v !== auth.visitorVersion || Date.now() - p.iat > SESSION_DAYS * 86400e3) return null; // password changed or expired
    let role = 'visitor';
    if (p.r === 'developer' && p.dv === auth.developerVersion && Date.now() - p.dat < DEVELOPER_HOURS * 3600e3) role = 'developer';
    const devMode = envDevMode ?? (role === 'developer' ? p.d !== false : false);
    return { ...p, role, devMode };
  }
  const issue = async (req, res, extra) => {
    const { auth } = await state();
    const base = req.session && req.session.role ? { iat: req.session.iat } : { iat: Date.now() };
    await writeSession(req, res, { ...base, v: auth.visitorVersion, r: 'visitor', ...extra });
  };

  /* ----- lockout ----- */
  async function checkPassword(req, kind, given, storedHash) {
    const store = await getStore();
    const key = `${kind}:${req.ip}`;
    const st = await store.attemptState(key);
    if (st.lockedUntil) return { locked: st.lockedUntil };
    if (await verifyPassword(given, storedHash)) { if (st.failures) await store.clearFailures(key); return { ok: true }; }
    const f = await store.recordFailure(key, MAX_TRIES, LOCK_MINUTES);
    if (f.lockedUntil) {
      await store.audit({ name: `IP ${req.ip}`, role: 'visitor' }, `auth.${kind}_locked`, 'auth', null, `${MAX_TRIES} wrong ${kind === 'visitor' ? 'site passwords' : 'developer keys'}; locked ${LOCK_MINUTES} min`);
      return { locked: f.lockedUntil };
    }
    return { triesLeft: MAX_TRIES - f.failures };
  }
  function lockedReply(res, until) {
    const mins = Math.max(1, Math.ceil((new Date(until) - Date.now()) / 60000));
    return res.status(429).json({ error: `Too many wrong tries. Try again in ${mins} minute${mins > 1 ? 's' : ''}.`, code: 'locked', lockedUntil: until });
  }
  const wrongReply = (res, left, what) => res.status(401).json({
    error: `Wrong ${what}. ${left} ${left === 1 ? 'try' : 'tries'} left before a ${LOCK_MINUTES}-minute lock.`, code: 'wrong', triesLeft: left,
  });

  /* ----- middleware ----- */
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const session = wrap(async (req, res, next) => { req.session = await readSession(req); next(); });
  const requireVisitor = (req, res, next) => (req.session ? next() : res.status(401).json({ error: 'Please enter the site password.', code: 'auth' }));
  const requireDeveloper = (req, res, next) => {
    if (!req.session) return res.status(401).json({ error: 'Please enter the site password.', code: 'auth' });
    if (req.session.role !== 'developer') return res.status(403).json({ error: 'Only developers can do this. Enter the developer key in Settings.', code: 'developer' });
    next();
  };
  /** Who is acting: the nickname sent by the browser, plus the session role. */
  const actor = async (req) => {
    const nick = decodeURIComponent(String(req.get('X-User-Nickname') || '')).trim().slice(0, 40);
    const full = decodeURIComponent(String(req.get('X-User-Fullname') || '')).trim();
    const store = await getStore();
    return { id: await store.touchUser(nick, full), name: nick || 'Unknown', role: req.session?.role || 'visitor' };
  };

  /* ----- routes ----- */
  const r = express.Router();
  const me = (s) => ({ role: s.role, devMode: s.devMode, devModeLocked: envDevMode !== null,
    developerUntil: s.role === 'developer' ? new Date(s.dat + DEVELOPER_HOURS * 3600e3).toISOString() : null });

  r.get('/me', (req, res) => (req.session ? res.json(me(req.session)) : res.status(401).json({ error: 'Not signed in', code: 'auth' })));

  r.post('/login', wrap(async (req, res) => {
    const { auth } = await state();
    const c = await checkPassword(req, 'visitor', req.body?.password, auth.visitorHash);
    if (c.locked) return lockedReply(res, c.locked);
    if (!c.ok) return wrongReply(res, c.triesLeft, 'password');
    req.session = null;
    await issue(req, res, {});
    res.json({ role: 'visitor', devMode: envDevMode ?? false, devModeLocked: envDevMode !== null });
  }));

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
    await writeSession(req, res, { iat: Date.now(), v: next.visitorVersion, r: 'developer', dv: next.developerVersion, dat: s.dat, d: s.d !== false });
    res.json({ ok: true });
  }));

  return { session, requireVisitor, requireDeveloper, actor, router: r };
}

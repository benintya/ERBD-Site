import express from 'express';
import { readFileSync } from 'node:fs';
import multer from 'multer';
import { imageSize } from 'image-size';
import { openStore } from './storage/index.js';
import { stripNul } from './storage/db.js';
import { createAuth } from './auth.js';
import { cleanPartner, partnerFromLoaForm, LOGO_VARIANTS, checkPeriod } from '../../shared/partners.js';
import { DEFAULT_PACKAGES, cleanPackages } from '../../shared/packages.js';
import { fetchImage } from './logoFetch.js';
import { DEFAULT_THEME, cleanTheme, usedAssets } from '../../shared/occasions.js';
import { DEFAULT_FUNCTIONALS, cleanFunctionals } from '../../shared/logic.js';
import { getSync, getStatus, cleanSync, syncNow, scheduleSync, scriptSource, sendFeedbackMail } from './sheetSync.js';
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { render, insertPhotos, toBuffer, TEMPLATE_DIR } from './generate.js';
import path from 'node:path';
import {
  loaData, momData, missingLoa, missingMom, normalizeLoa, NUMBER_RE, safeFilename, checkLoaPairs,
} from '../../shared/logic.js';

export const app = express();
// Vercel and most hosts sit behind one proxy that sets X-Forwarded-For. Trusting exactly one hop makes req.ip the
// address that proxy saw (the per-IP lockout depends on it) and lets cookies be marked Secure. TRUST_PROXY overrides.
const tp = process.env.TRUST_PROXY;
app.set('trust proxy', tp === undefined ? 1 : /^\d+$/.test(tp) ? Number(tp) : tp);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 6 } });
app.use(express.json({ limit: '1mb' }));
// Postgres can't store the NUL character in text or JSON; pasted text sometimes carries one.
app.use((req, res, next) => { if (req.body && typeof req.body === 'object') req.body = stripNul(req.body); next(); });

let storePromise;
const store = () => (storePromise ||= openStore().catch((e) => { storePromise = null; throw e; }));
const auth = createAuth(store);

class BadRequest extends Error {
  constructor(message, extra = {}) { super(message); this.status = 400; this.extra = extra; }
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- development mode ----------
   Per developer session (Settings → Developer access). Visitors always use the live site.
   While a developer's session is in development mode, FGL form/tracker links are hidden for them,
   their documents are marked "dev" (hidden from visitors' History) and LoAs don't update the partner database.
   DEV_MODE=true|false in the environment forces it for everyone. */
export const isDevMode = (req) => !!req.session?.devMode;
// Any future integration (auto-submitting the number request or MoM QC form, reading the
// Letter Tracker...) must check `integrationsEnabled(req)` first.
export const integrationsEnabled = (req) => !isDevMode(req);

function sendDocx(res, buffer, filename) {
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Content-Disposition': `attachment; filename="document.docx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Access-Control-Expose-Headers': 'Content-Disposition, X-Document-Id',
  });
  res.send(buffer);
}

async function saveAndSend(req, res, buffer, doc) {
  const a = await auth.actor(req);
  const saved = await (await store()).addDocument({ ...doc, pic: a.name, dev: isDevMode(req) }, buffer, a);
  res.set('X-Document-Id', saved.id);
  sendDocx(res, buffer, doc.filename);
}

/* ---------- public ---------- */
let version = 'dev';
try { version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version; } catch {}
app.get('/api/health', (req, res) => res.json({ ok: true, version }));

app.use('/api', auth.session);
app.use('/api/auth', auth.router);
app.use('/api', auth.requireVisitor); // everything below needs the site password

// After any change to partners (or an LoA, which can add one), back the database up to the Google Sheet.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || !/^\/(partners|loa)(\/|$)/.test(req.path)) return next();
  const send = res.send.bind(res); let done = false;
  res.send = (body) => {
    if (!done && res.statusCode < 400) { done = true; waitUntil(store().then(scheduleSync).catch((e) => console.error('[sheet sync]', e))); }
    return send(body);
  };
  next();
});

/* ---------- config ---------- */
async function publicConfig(req) {
  const s = await store();
  const { signers, links } = await s.getConfig();
  return { signers, links, packages: await getPackages(), wall: await getWall(), theme: await getTheme(), functionals: await getFunctionals(), devMode: isDevMode(req), role: req.session.role, storage: { kind: s.kind, persistent: s.persistent } };
}
/* ER / BD packages (developers edit them in Settings) and the partner logo wall heading */
async function getPackages() { return (await (await store()).getSetting('packages')) || DEFAULT_PACKAGES; }
const DEFAULT_WALL = { year: new Date().getFullYear() + 1, title: 'Our {year} Partners' };
async function getWall() { return { ...DEFAULT_WALL, ...((await (await store()).getSetting('wall')) || {}) }; }
app.put('/api/packages', auth.requireDeveloper, wrap(async (req, res) => {
  if (req.body?.reset) {
    await (await store()).setSetting('packages', DEFAULT_PACKAGES, await auth.actor(req));
  } else {
    const { packages, error } = cleanPackages(req.body?.packages);
    if (error) throw new BadRequest(error);
    await (await store()).setSetting('packages', packages, await auth.actor(req));
  }
  await (await store()).audit(await auth.actor(req), 'settings.packages', 'setting', 'packages', req.body?.reset ? 'Reset the package templates' : 'Edited the package templates');
  res.json(await getPackages());
}));
app.put('/api/wall', auth.requireDeveloper, wrap(async (req, res) => {
  const year = Number(req.body?.year);
  if (!(Number.isInteger(year) && year >= 2000 && year <= 2100)) throw new BadRequest('The year must be like 2027.');
  const title = String(req.body?.title || '').trim().slice(0, 80) || DEFAULT_WALL.title;
  await (await store()).setSetting('wall', { year, title }, await auth.actor(req));
  await (await store()).audit(await auth.actor(req), 'settings.wall', 'setting', 'wall', `Logo wall: ${title.replace('{year}', year)}`);
  res.json(await getWall());
}));

/* The functionals people pick from (developers edit the list) */
async function getFunctionals() { return (await (await store()).getSetting('functionals')) || DEFAULT_FUNCTIONALS; }
app.put('/api/functionals', auth.requireDeveloper, wrap(async (req, res) => {
  const { functionals, error } = cleanFunctionals(req.body?.functionals);
  if (error) throw new BadRequest(error);
  await (await store()).setSetting('functionals', functionals, await auth.actor(req));
  await (await store()).audit(await auth.actor(req), 'settings.functionals', 'setting', 'functionals', 'Edited the functional list');
  res.json(functionals);
}));

/* Welcome greetings and special occasions (developers edit them in Settings) */
async function getTheme() { return (await (await store()).getSetting('theme')) || DEFAULT_THEME; }
app.put('/api/theme', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  const { theme, error } = req.body?.reset ? { theme: DEFAULT_THEME } : cleanTheme(req.body?.theme);
  if (error) throw new BadRequest(error);
  for (const ref of usedAssets(theme)) if (!(await s.getAsset(ref))) throw new BadRequest('An occasion image is missing. Upload it again.');
  await s.setSetting('theme', theme, await auth.actor(req));
  await s.deleteAssetsExcept('occ-', usedAssets(theme)); // images no occasion uses any more
  await s.audit(await auth.actor(req), 'settings.theme', 'setting', 'theme', req.body?.reset ? 'Reset greetings and occasions' : 'Edited greetings and occasions');
  res.json(await getTheme());
}));
/* Occasion images uploaded by developers */
const ASSET_NAME = /^occ-[a-z0-9-]{4,40}$/;
const ASSET_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
app.get('/api/assets/:name', wrap(async (req, res) => {
  if (!ASSET_NAME.test(req.params.name)) return res.status(404).end();
  const a = await (await store()).getAsset(req.params.name);
  if (!a) return res.status(404).json({ error: 'No image' });
  res.set({ 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.send(a.bytes);
}));
app.put('/api/assets/:name', auth.requireDeveloper, (req, res, next) => logoUpload.single('file')(req, res, next), wrap(async (req, res) => {
  if (!ASSET_NAME.test(req.params.name)) throw new BadRequest('Bad image name');
  if (!req.file) throw new BadRequest('Attach the image.');
  let dim;
  try { dim = imageSize(req.file.buffer); } catch { throw new BadRequest('That file isn’t a readable image.'); }
  const mime = ASSET_TYPES[dim.type];
  if (!mime) throw new BadRequest('Use a PNG, JPG, WebP or GIF image.');
  await (await store()).setAsset(req.params.name, { mime, bytes: req.file.buffer }, await auth.actor(req));
  res.json({ ok: true, ref: `asset:${req.params.name}` });
}));

/* Google Sheet backup of the Partner Database (developers set it up; every partner change syncs it) */
const syncView = async (s) => { const c = await getSync(s); return { scriptUrl: c.scriptUrl, sheetUrl: c.sheetUrl, status: await getStatus(s), script: scriptSource(c.secret) }; };
app.get('/api/sheet-sync', auth.requireDeveloper, wrap(async (req, res) => res.json(await syncView(await store()))));
app.put('/api/sheet-sync', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  const v = cleanSync(req.body);
  if (v.error) throw new BadRequest(v.error);
  await s.setSetting('sheetSync', { ...(await getSync(s)), ...v }, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.sheet', 'setting', 'sheetSync', v.scriptUrl ? 'Set up the Google Sheet backup' : 'Turned off the Google Sheet backup');
  if (v.scriptUrl) await syncNow(s);
  res.json(await syncView(s));
}));
app.post('/api/sheet-sync/run', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if (!(await getSync(s)).scriptUrl) throw new BadRequest('Set up the Google Sheet backup first.');
  await syncNow(s);
  res.json(await syncView(s));
}));

/* Feedback: anyone signed in sends it; it's kept here and emailed to the developers */
const DEFAULT_FEEDBACK_EMAILS = ['benintyaa@gmail.com'];
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
async function getFeedbackEmails() { return (await (await store()).getSetting('feedbackEmails')) || DEFAULT_FEEDBACK_EMAILS; }
app.post('/api/feedback', wrap(async (req, res) => {
  const s = await store();
  const text = String(req.body?.text || '').replace(/\u0000/g, '').trim().slice(0, 3000);
  if (!text) throw new BadRequest('Type your feedback first.');
  const name = String(req.body?.name || '').trim().slice(0, 60) || 'someone';
  const functional = String(req.body?.functional || '').trim().slice(0, 60);
  const ipHash = crypto.createHash('sha256').update(`fb:${req.ip}`).digest('hex').slice(0, 24);
  if (await s.recentFeedbackCount(ipHash) >= 5) return res.status(429).json({ error: 'That’s a lot of feedback in one hour. Try again a bit later.' });
  const id = await s.addFeedback({ text, name, functional, ipHash });
  const mail = { to: await getFeedbackEmails(), subject: 'New ERBD Site feedback!',
    body: `New ERBD Site feedback!\nBy ${name}${functional ? ` (${functional})` : ''}.\n\nFeedback: ${text}` };
  waitUntil(sendFeedbackMail(s, mail).then((st) => s.setFeedbackStatus(id, st)).catch((e) => console.error('[feedback]', e)));
  res.json({ ok: true });
}));
app.get('/api/feedback', auth.requireDeveloper, wrap(async (req, res) => {
  res.json({ emails: await getFeedbackEmails(), items: await (await store()).listFeedback() });
}));
app.put('/api/feedback-emails', auth.requireDeveloper, wrap(async (req, res) => {
  const list = [...new Set((Array.isArray(req.body?.emails) ? req.body.emails : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if (!list.length) throw new BadRequest('Keep at least one email.');
  const badOne = list.find((x) => !EMAIL_RE.test(x));
  if (badOne) throw new BadRequest(`“${badOne}” isn’t an email address.`);
  await (await store()).setSetting('feedbackEmails', list, await auth.actor(req));
  await (await store()).audit(await auth.actor(req), 'settings.feedback', 'setting', 'feedbackEmails', 'Changed who gets feedback emails');
  res.json(list);
}));

app.get('/api/config', wrap(async (req, res) => res.json(await publicConfig(req))));
app.put('/api/config', auth.requireDeveloper, wrap(async (req, res) => {
  await (await store()).setConfig(req.body || {}, await auth.actor(req));
  res.json(await publicConfig(req));
}));
app.get('/api/audit', auth.requireDeveloper, wrap(async (req, res) => res.json(await (await store()).listAudit(Number(req.query.limit) || 100))));

/* ---------- partners (shared database) ---------- */
app.get('/api/partners', wrap(async (req, res) => {
  const includeDeleted = req.query.deleted === '1' && req.session.role === 'developer';
  res.json(await (await store()).listPartners({ q: String(req.query.q || ''), includeDeleted }));
}));
app.get('/api/partners/:id', wrap(async (req, res) => {
  const p = await (await store()).getPartner(req.params.id);
  if (!p || (p.deletedAt && req.session.role !== 'developer')) return res.status(404).json({ error: 'Partner not found' });
  res.json(p);
}));
// The partnership year is set by developers; partners added by visitors get the logo wall's current year.
/** Required when a partner is added or edited by hand (partners created from an LoA fill them in later). */
function requireProfile(p) {
  if (!p.stakeholderGroup) throw new BadRequest('Choose the stakeholder group.');
  if (!p.marketResearchDate) throw new BadRequest('Give the date of the market research.');
}
app.post('/api/partners', wrap(async (req, res) => {
  const { partner, error } = cleanPartner(req.body?.partner);
  if (error) throw new BadRequest(error);
  requireProfile(partner);
  if (req.session.role !== 'developer' || partner.year === null) partner.year = (await getWall()).year;
  res.status(201).json(await (await store()).createPartner(partner, await auth.actor(req)));
}));
app.put('/api/partners/:id', wrap(async (req, res) => {
  const { partner, error } = cleanPartner(req.body?.partner);
  if (error) throw new BadRequest(error);
  requireProfile(partner);
  const version = req.body?.version;
  if (version == null) throw new BadRequest('Missing version: reload the partner and try again.');
  if (req.session.role !== 'developer') partner.year = undefined; // keep the stored year
  const p = await (await store()).updatePartner(req.params.id, partner, version, await auth.actor(req));
  if (!p) return res.status(404).json({ error: 'This partner was removed. Reload the list.' });
  res.json(p);
}));
// Re-raise: a new contract period for a partner whose contract ended. Anyone signed in can do it.
app.post('/api/partners/:id/reraise', wrap(async (req, res) => {
  const start = String(req.body?.start || ''), end = String(req.body?.end || '');
  const { error } = checkPeriod(start, end);
  if (error) throw new BadRequest(error);
  const p = await (await store()).reraisePartner(req.params.id, start, end, await auth.actor(req));
  if (!p) return res.status(404).json({ error: 'Partner not found' });
  res.json(p);
}));
app.delete('/api/partners/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  const done = req.query.permanent === '1' ? await s.purgePartner(req.params.id, await auth.actor(req)) : await s.deletePartner(req.params.id, await auth.actor(req));
  if (!done) return res.status(404).json({ error: 'Partner not found' });
  res.json({ ok: true });
}));
app.post('/api/partners/:id/restore', auth.requireDeveloper, wrap(async (req, res) => {
  const p = await (await store()).restorePartner(req.params.id, await auth.actor(req));
  if (!p) return res.status(404).json({ error: 'Nothing to restore' });
  res.json(p);
}));

/* ---------- partner logos: anyone signed in can add or replace one; only developers remove ---------- */
const VARIANTS = new Set(LOGO_VARIANTS.map((v) => v.id));
const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
app.get('/api/partners/:id/logo/:variant', wrap(async (req, res) => {
  if (!VARIANTS.has(req.params.variant)) return res.status(404).end();
  const logo = await (await store()).getLogo(req.params.id, req.params.variant);
  if (!logo) return res.status(404).json({ error: 'No logo' });
  res.set({ 'Content-Type': logo.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(logo.bytes);
}));
app.put('/api/partners/:id/logo/:variant', logoUpload.single('file'), wrap(async (req, res) => {
  if (!VARIANTS.has(req.params.variant)) throw new BadRequest('Unknown logo version');
  if (!req.file) throw new BadRequest('Attach the logo image.');
  let dim;
  try { dim = imageSize(req.file.buffer); } catch { throw new BadRequest('That file isn’t a readable image.'); }
  const mime = LOGO_TYPES[dim.type];
  if (!mime) throw new BadRequest('Use a PNG, JPG or WebP image.');
  const ok = await (await store()).setLogo(req.params.id, req.params.variant,
    { mime, bytes: req.file.buffer, width: dim.width, height: dim.height, sourceUrl: String(req.body?.sourceUrl || '').slice(0, 500) || null }, await auth.actor(req));
  if (!ok) return res.status(404).json({ error: 'Partner not found' });
  res.json(await (await store()).getPartner(req.params.id));
}));
app.delete('/api/partners/:id/logo/:variant', auth.requireDeveloper, wrap(async (req, res) => {
  const done = await (await store()).deleteLogo(req.params.id, req.params.variant, await auth.actor(req));
  if (!done) return res.status(404).json({ error: 'No logo' });
  res.json(await (await store()).getPartner(req.params.id));
}));
/* ---------- AIESEC stamp (PNG): everyone signed in downloads it; only developers replace it ---------- */
const DEFAULT_STAMP = path.resolve(TEMPLATE_DIR, '../assets/stamp.png');
app.get('/api/stamp', wrap(async (req, res) => {
  const a = await (await store()).getAsset('stamp');
  const bytes = a?.bytes || readFileSync(DEFAULT_STAMP);
  res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
  if (req.query.download) res.attachment('AIESEC in UI stamp.png');
  res.send(bytes);
}));
app.put('/api/stamp', auth.requireDeveloper, logoUpload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw new BadRequest('Attach the stamp image.');
  let dim;
  try { dim = imageSize(req.file.buffer); } catch { throw new BadRequest('That file isn’t a readable image.'); }
  if (dim.type !== 'png') throw new BadRequest('The stamp has to be a PNG.');
  await (await store()).setAsset('stamp', { mime: 'image/png', bytes: req.file.buffer }, await auth.actor(req));
  res.json({ ok: true });
}));

/** Fetch an image from a pasted link and hand it to the browser, which turns it into a PNG and uploads it. */
app.post('/api/logo-fetch', wrap(async (req, res) => {
  let img;
  try { img = await fetchImage(req.body?.url); } catch (e) { throw new BadRequest(e.message); }
  res.set({ 'Content-Type': img.type, 'X-Source-Url': img.url, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(img.bytes);
}));

/* ---------- templates (for the live preview in the browser) ---------- */
const TEMPLATES = new Set(['loa_monetary', 'loa_nonmonetary', 'mom']);
app.get('/api/templates/:name', (req, res) => {
  if (!TEMPLATES.has(req.params.name)) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(path.join(TEMPLATE_DIR, `${req.params.name}.docx`));
});

/* ---------- history ---------- */
app.get('/api/documents', wrap(async (req, res) => res.json(await (await store()).listDocuments({
  q: String(req.query.q || '').trim(), includeDev: req.session.role === 'developer',
}))));
app.delete('/api/documents/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const done = await (await store()).deleteDocument(req.params.id, await auth.actor(req));
  if (!done) return res.status(404).json({ error: 'Document not found' });
  res.json({ ok: true });
}));
app.get('/api/documents/:id/file', wrap(async (req, res) => {
  const doc = await (await store()).getDocument(req.params.id);
  if (!doc || (doc.meta.dev && req.session.role !== 'developer')) return res.status(404).json({ error: 'Document not found' });
  if (!doc.buffer) return res.status(410).json({ error: 'The file for this entry is no longer stored' });
  sendDocx(res, doc.buffer, doc.meta.filename || 'document.docx');
}));

/* ---------- LoA ---------- */
app.post('/api/loa', wrap(async (req, res) => {
  const { form = {}, final = false, user = {} } = req.body || {};
  const missing = missingLoa(form);
  if (missing.length) throw new BadRequest(`Please fill in ${missing.length} required field(s).`, { missing });
  if (final && !NUMBER_RE.test(String(form.number || '').trim())) {
    throw new BadRequest('Paste the number FGL assigned in the Letter Tracker, e.g. 041/UI/ER/LOA/XII/2026.', { missing: ['number'] });
  }
  const pairMsg = checkLoaPairs(form);
  if (pairMsg) throw new BadRequest(pairMsg);
  const s = await store();
  let data;
  try { data = loaData({ ...form, number: final ? form.number : '' }, (await s.getConfig()).signers); }
  catch (e) { throw new BadRequest(e.message); }

  const monetary = form.kind === 'mon';
  const buffer = toBuffer(render(monetary ? 'loa_monetary' : 'loa_nonmonetary', data));
  const f = normalizeLoa(form);
  // Test runs in development mode don't touch the shared partner database.
  const fromLoa = partnerFromLoaForm(f);
  const purpose = String(form.loaPurpose || '').toLowerCase();
  fromLoa.category = /media/.test(purpose) ? 'media' : /sponsor/.test(purpose) ? 'sponsor' : undefined; // only fills an empty category
  const partnerId = isDevMode(req) ? null : await s.savePartnerFromLoa(fromLoa, await auth.actor(req), (await getWall()).year);
  const filename = `${final ? '' : 'DRAFT - '}${monetary ? 'Monetary' : 'Non-Monetary'} LoA AIESEC in UI x ${safeFilename(f.partnerName)}.docx`;
  await saveAndSend(req, res, buffer, {
    kind: monetary ? 'loa_monetary' : 'loa_non_monetary', status: final ? 'final' : 'draft',
    title: f.partnerName.trim(), number: final ? form.number.trim() : '', purpose: form.loaPurpose, signer: form.signerDept,
    partnerId, dept: user.dept || '', filename, form,
  });
}));

/* ---------- MoM ---------- */
const EXT = { 'image/jpeg': 'jpeg', 'image/png': 'png' };
app.post('/api/mom', upload.array('photos', 6), wrap(async (req, res) => {
  let form, user;
  try { ({ form, user = {} } = stripNul(JSON.parse(req.body.payload || '{}'))); } catch { throw new BadRequest('Invalid payload'); }
  if (!form) throw new BadRequest('Missing form');
  const missing = missingMom(form);
  if (missing.length) throw new BadRequest('Please fill in the fields marked in red.', { missing });
  if (!req.files?.length) throw new BadRequest('Attach at least one proof-of-meeting photo or screenshot.');

  const photos = req.files.map((file) => {
    const ext = EXT[file.mimetype];
    if (!ext) throw new BadRequest(`Unsupported image type: ${file.mimetype}. Use JPG or PNG.`);
    const { width, height } = imageSize(file.buffer);
    return { bytes: file.buffer, ext, w: width, h: height };
  });
  let data;
  try { data = momData(form); } catch (e) { throw new BadRequest(e.message); }
  const buffer = toBuffer(insertPhotos(render('mom', data), photos));
  await saveAndSend(req, res, buffer, {
    kind: 'mom', status: 'final', title: data.meetingName, dept: user.dept || '',
    filename: `MoM ${safeFilename(data.meetingName)} ${form.date}.docx`, form,
    meeting: {
      name: data.meetingName, date: form.date,
      attendees: (form.attendees || []).filter((a) => String(a.name || '').trim())
        .map((a) => ({ name: a.name.trim(), role: a.role, external: a.external, chair: a.chair, noteTaker: a.noteTaker, rep: a.rep })),
    },
  });
}));

/* ---------- errors ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err.properties?.errors) {
    return res.status(500).json({ error: err.properties.errors.map((x) => x.properties.explanation).join('\n') });
  }
  if (![400, 409].includes(err.status)) console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error', ...(err.extra || {}) });
});

export default app;

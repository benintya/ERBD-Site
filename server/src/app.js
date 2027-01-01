import { randomUUID } from 'node:crypto';
import express from 'express';
import { readFileSync } from 'node:fs';
import multer from 'multer';
import { imageSize } from 'image-size';
import { openStore } from './storage/index.js';
import { stripNul } from './storage/db.js';
import { createAuth, canSeeContacts } from './auth.js';
import { registerMr } from './mr.js';
import { bestMatch, normalizeName } from '../../shared/match.js';
import { getPostexp, cleanPostexp, quarterOf, newsletterQuarter, listSpeakers, addSpeaker, updateSpeaker, cleanSpeaker, surveyScores, sndMonth, saveSnd, finishXp, dropCache as dropPostexpCache, SND_TYPES } from './postexp.js';
import { findMember, newKey, keyHash, membersState, saveMembers, publicMember, cleanMember, memberProblems, parseMemberLines, newId, membersWithFunc, EMAIL_RE as MEMBER_EMAIL_RE } from './members.js';
import { cleanPartner, partnerFromLoaForm, LOGO_VARIANTS, checkPeriod, todayJakarta } from '../../shared/partners.js';
import { DEFAULT_PACKAGES, cleanPackages, withDefaultMirrors } from '../../shared/packages.js';
import { fetchImage } from './logoFetch.js';
import { securityHeaders } from './securityHeaders.js';
import { PM_KINDS, PM_SEGMENTS, PM_PROJECTS, oppMissing, bookingMissing, bookingMessage, slotsLeft, activeBookings } from '../../shared/physmar.js';
import { SUPPORT_TYPES, AUDIENCES, ASSIGNEES, STATUSES, FIELD_KINDS, DEFAULT_SUPPORT_MAIL, DEFAULT_CANCEL_MAIL, torFiles as torFilesOf, supportBrief, supportMissing, supportLines, typeLabel, normStatus, fillMail, isUrl } from '../../shared/support.js';
import { DEFAULT_THEME, cleanTheme, usedAssets } from '../../shared/occasions.js';
import { DEFAULT_FUNCTIONALS, cleanFunctionals } from '../../shared/logic.js';
import { cleanSection, sectionError, sectionMissing, sectionNotes, sectionHtml, SECTION_AREAS } from '../../shared/sections.js';
import { DEFAULT_BLOG_PICS, DEFAULT_BLOG_MESSAGE, cleanPic, onDuty, blogHtml, checkBlog } from '../../shared/blog.js';
import { getSync, getStatus, cleanSync, syncNow, scheduleSync, scriptSource, manifestSource, sendFeedbackMail, mailResetAt, mailIsOn, callScript, GOOGLE_DEFAULTS, folderIdOf } from './sheetSync.js';
import { SCRIPT_VERSION } from './appsScript.js';
import { numberRequestLink, recentLetters, latestLetters, LETTER_SHEETS, recentMoms, MOM_TABS } from './fgl.js';
const LETTER_TRACKER_URL = 'https://docs.google.com/spreadsheets/d/1chTe8RoCWAJIXOsP1BfkOXFRX-ejQbJnI_OvTB2uCEE/edit?usp=sharing';
import { addSynergyRequests, addDesignRequest } from './synergy.js';
import { runEssm, confirmEssm, forgetEssm, relinkEssm, syncEssmLinks } from './essm.js';
import { previewImport, freshPreview, runImport } from './essmImport.js';
import { saveLoaToDrive } from './driveSave.js';
import { KINDS as TRACKERS, getMonth as trackerMonth, submit as trackerSubmit, leaderboard, prRequests, addPrRequest, compareLcs, compareTabs, compareTab } from './trackers.js';
import { buildRelease, checkRelease } from './pressRelease.js';
import { getMonth as infoblastMonth, book as infoblastBook, DEPT_COLORS } from './infoblast.js';
import { checkContentRequest, igList, briefData, designRow, DEFAULT_MKT_MESSAGES, DEFAULT_MKT_KEY, cleanMktMessages, fillMessage, synergyRows, storyPosts, storyWhen } from '../../shared/content.js';
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { insertPhotos, toBuffer, TEMPLATE_DIR } from './generate.js';
import { renderDocx } from '../../shared/docx.js';
import { TEMPLATE_INFO, templateBytes, templateState, checkTemplate, docOf } from './templates.js';
import { cleanCustomForm, emptyCustomForm, customData, missingCustom } from '../../shared/custom.js';
import path from 'node:path';
import {
  loaData, momData, missingLoa, missingMom, MOM_MISSING_TEXT, DEFAULT_MOM_ROLES, normalizeLoa, NUMBER_RE, safeFilename, checkLoaPairs, isSpeaker, isPaid, loaTemplate, loaFilename,
} from '../../shared/logic.js';

export const app = express();
// Vercel and most hosts sit behind one proxy that sets X-Forwarded-For. Trusting exactly one hop makes req.ip the
// address that proxy saw (the per-IP lockout depends on it) and lets cookies be marked Secure. TRUST_PROXY overrides.
const tp = process.env.TRUST_PROXY;
app.set('trust proxy', tp === undefined ? 1 : /^\d+$/.test(tp) ? Number(tp) : tp);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 6 } });
app.use(securityHeaders);
app.use(express.json({ limit: '1mb' }));
// Postgres can't store the NUL character in text or JSON; pasted text sometimes carries one.
app.use((req, res, next) => { if (req.body && typeof req.body === 'object') req.body = stripNul(req.body); next(); });

let storePromise;
const store = () => (storePromise ||= openStore().catch((e) => { storePromise = null; throw e; }));
const auth = createAuth(store);
// With personal PINs on, the signed-in member is who's acting: a name typed in the browser doesn't count.
const meName = (req, typed) => req.session?.member?.nickname || String(typed ?? '').trim();
const meDept = (req, typed) => req.session?.member?.dept || String(typed ?? '').trim();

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
// Daily job (Vercel Cron, 08:00 WIB): back up partners and, in automatic mode, fill ESSM. Needs CRON_SECRET.
app.get('/api/cron/daily', wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('Authorization') !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
  const s = await store();
  const backup = await syncNow(s);
  try { await pushDraftsToSheet(s); } catch { /* next run */ }
  try { await pushRatingsToSheet(s); } catch { /* next run */ }
  const mode = (await essmSettings(s)).mode;
  const essm = mode === 'auto' ? await runEssm(s, { write: true }) : null;
  if (!essm) { try { await syncEssmLinks(s, { push: mode !== 'off' }); } catch { /* tomorrow */ } } // links stay the same on both sides even when ESSM isn't filled automatically
  try { await finishXp(s); } catch { /* tomorrow */ } // SnD: partners past their end month → Finish
  let reminders = null; try { reminders = await runReminders(s, { site: siteOf(req) }); } catch { /* tomorrow */ }
  let post = null; try { post = await runPostReminders(s, { site: siteOf(req) }); } catch { /* tomorrow */ }
  res.json({ ok: true, reminders, post, backup: backup?.ok ?? null, essm: essm ? { ok: essm.ok, locked: !!essm.locked, written: essm.written?.length || 0 } : 'off' });
}));

// the site's logo (top bar, sign-in page): public, so the sign-in page shows it too. 204 = use the built-in one.
app.get('/api/site-logo', wrap(async (req, res) => {
  const a = await (await store()).getAsset(req.query.dark === '1' ? 'siteLogoDark' : 'siteLogo'); // ?dark=1: the dark-mode logo
  if (!a) return res.status(204).end();
  res.set({ 'Content-Type': a.mime, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  res.send(a.bytes);
}));
app.use('/api', auth.requireVisitor); // everything below needs the site password

// After any change to partners (or an LoA, which can add one), back the database up to the Google Sheet.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || !/^\/(partners|loa)(\/|$)/.test(req.path) || req.path === '/partners/essm-sync') return next();
  const send = res.send.bind(res); let done = false;
  res.send = (body) => {
    if (!done && res.statusCode < 400) {
      done = true;
      waitUntil(store().then(scheduleSync).catch((e) => console.error('[sheet sync]', e)));
      waitUntil(store().then(autoEssm).catch((e) => console.error('[essm]', e)));
    }
    return send(body);
  };
  next();
});

/* ---------- config ---------- */
export async function getLoaderYear() { return (await (await store()).getSetting('loaderYear')) || '2026'; }
async function publicConfig(req) {
  const s = await store();
  const { signers, links } = await s.getConfig();
  return { signers, links, packages: await getPackages(), wall: await getWall(), theme: await getTheme(), functionals: await getFunctionals(), momRoles: await getMomRoles(), customForm: await getCustomForm(), templates: await templateVersions(), mktMessages: await getMktMessages(), siteLogo: (await s.getSetting('siteLogoV')) || 0, siteLogoDark: (await s.getSetting('siteLogoDarkV')) || 0, loaderYear: await getLoaderYear(), leaderboardView: (await s.getSetting('leaderboardView')) === 'national' ? 'national' : 'lc', igMentionsShow: !!(await s.getSetting('igMentionsShow')), themesOff: !!(await s.getSetting('themesOff')), devMode: isDevMode(req), role: req.session.role, storage: { kind: s.kind, persistent: s.persistent } };
}
/* ER / BD packages (developers edit them in Settings) and the partner logo wall heading */
async function getPackages() { return withDefaultMirrors((await (await store()).getSetting('packages')) || DEFAULT_PACKAGES); }
const DEFAULT_WALL = { year: new Date().getFullYear() + 1, title: 'Our {year} Partners' };
async function getWall() { return { ...DEFAULT_WALL, ...((await (await store()).getSetting('wall')) || {}) }; }
// Draft backups (LoA, MoM, press release drafts from each browser), mirrored to the backup spreadsheet's Drafts tab
app.post('/api/drafts', express.json({ limit: '1mb', type: () => true }), wrap(async (req, res) => {
  const b = req.body || {};
  const device = String(b.device || '').replace(/[^a-z0-9]/gi, '').slice(0, 16);
  const who = meName(req, b.user).slice(0, 40);
  if (!device || !who) throw new BadRequest('No device or name.');
  const drafts = (Array.isArray(b.drafts) ? b.drafts : []).slice(0, 30)
    .filter((d) => ['loa', 'mom', 'pr'].includes(d?.kind) && typeof d.json === 'string' && d.json.length < 60000)
    .map((d) => ({ kind: d.kind, id: String(d.id || '').slice(0, 12), title: String(d.title || '').slice(0, 120), json: d.json }));
  const s = await store(), at = new Date().toISOString();
  await s.setSetting(`drafts:${device}`, { user: who, at, drafts }, null);
  const index = ((await s.getSetting('draftDevices')) || []).filter((x) => x.device !== device);
  index.unshift({ device, user: who, at, n: drafts.length });
  for (const old of index.slice(150)) await s.setSetting(`drafts:${old.device}`, null, null);
  await s.setSetting('draftDevices', index.slice(0, 150), null);
  // copy to the sheet at most every 10 minutes
  const last = await s.getSetting('draftsSheetAt');
  if (!last || Date.now() - Date.parse(last) > 10 * 60e3) {
    await s.setSetting('draftsSheetAt', at, null);
    try { await pushDraftsToSheet(s); } catch { /* the daily backup tries again */ }
  }
  res.json({ ok: true, at });
}));
async function allDrafts(s) {
  const index = (await s.getSetting('draftDevices')) || [], out = [];
  for (const x of index) { const v = await s.getSetting(`drafts:${x.device}`); for (const d of v?.drafts || []) out.push({ ...d, user: v.user, device: x.device, at: v.at }); }
  return out;
}
async function pushDraftsToSheet(s) {
  const cfg = await getSync(s); if (!cfg?.scriptUrl) return;
  const rows = (await allDrafts(s)).map((d) => [d.user, d.device, { loa: 'LoA', mom: 'MoM', pr: 'Press release' }[d.kind], d.title, d.at, d.json.slice(0, 49000)]);
  await callScript(s, 'drafts', { sheetUrl: cfg.sheetUrl, header: ['User', 'Device', 'Kind', 'Title', 'Saved', 'Draft (JSON)'], rows }, 30000);
}
// satisfaction ratings → the backup spreadsheet's Ratings tab (nickname, full name, department, rating, reason)
async function pushRatingsToSheet(s) {
  const cfg = await getSync(s); if (!cfg?.scriptUrl) return;
  const rows = Object.values((await s.getSetting('ratings')) || {}).sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map((r) => [r.nickname, r.fullName, r.dept, r.func, r.rating, r.reason, r.at]);
  await callScript(s, 'table', { sheetUrl: cfg.sheetUrl, tab: 'Ratings', header: ['Nickname', 'Full name', 'Department', 'Functional', 'Rating (1–10)', 'Reason', 'Rated'], rows }, 30000);
}
// a member's backed-up drafts (from any of their browsers), to restore one
app.get('/api/drafts', wrap(async (req, res) => {
  const who = meName(req, req.query.user).toLowerCase();
  const all = await allDrafts(await store());
  res.json(all.filter((d) => req.session?.role === 'developer' ? (!who || d.user.toLowerCase() === who) : d.user.toLowerCase() === who)
    .map((d) => ({ kind: d.kind, title: d.title, user: d.user, device: d.device, at: d.at, json: d.json })));
}));

/* ---------- Support requests: functionals/OCs ask ER's teams (NM, PR, Outreach) and BD's SBG for help ---------- */
const TEAM_KEYS = ASSIGNEES.map((a) => a[0]);
async function supportTeam(s) {
  const t = (await s.getSetting('supportTeam')) || {};
  const out = Object.fromEntries(TEAM_KEYS.map((k) => [k, t[k] || []]));
  if ((t.ER || []).length && !['NM', 'PR', 'OR'].some((k) => (t[k] || []).length)) for (const k of ['NM', 'PR', 'OR']) out[k] = t.ER; // before the ER teams were split
  // plus everyone on the member list whose functional is that team (Network Maintenance, Public Relations, Outreach, SBG)
  const { list } = await membersState(s);
  for (const [k, , func] of ASSIGNEES) {
    const seen = new Set(out[k].map((x) => x.email));
    for (const m of membersWithFunc(list, [func])) if (!seen.has(m.email)) { out[k] = [...out[k], { name: m.nickname, email: m.email, fromList: true }]; seen.add(m.email); }
  }
  return out;
}
const supportMail = async (s) => ({ ...DEFAULT_SUPPORT_MAIL, ...((await s.getSetting('supportMail')) || {}) });
const normReq = (r) => ({ ...r, status: normStatus(r.status), fields: r.fields || [], log: r.log || [] });
app.get('/api/support', wrap(async (req, res) => {
  const s = await store(), team = await supportTeam(s), tpl = (await s.getSetting('supportTemplate')) || null;
  res.json({ requests: ((await s.getSetting('supportRequests')) || []).map(normReq), team: Object.fromEntries(TEAM_KEYS.map((k) => [k, team[k].map((x) => x.name)])),
    template: tpl ? { name: tpl.name, link: tpl.link || '', drive: tpl.drive || '', file: !!tpl.file, mime: tpl.mime || '' } : null,
    ...(req.session?.role === 'developer' ? { teamFull: team, mail: await supportMail(s), mailDefault: DEFAULT_SUPPORT_MAIL } : {}) });
}));
app.put('/api/support/team', auth.requireDeveloper, wrap(async (req, res) => {
  const clean = (list) => (Array.isArray(list) ? list : []).slice(0, 40).map((x) => ({ name: String(x?.name || '').trim().slice(0, 40), email: String(x?.email || '').trim().toLowerCase().slice(0, 120) }))
    .filter((x) => x.name && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.email));
  const team = Object.fromEntries(TEAM_KEYS.map((k) => [k, clean((req.body?.[k] || []).filter((x) => !x?.fromList))]));
  const s = await store();
  await s.setSetting('supportTeam', team, await auth.actor(req));
  res.json(await supportTeam(s));
}));
app.put('/api/support/mail', auth.requireDeveloper, wrap(async (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 200), body = String(req.body?.body || '').replace(/\r/g, '').slice(0, 4000);
  const v = req.body?.reset ? null : { subject: subject || DEFAULT_SUPPORT_MAIL.subject, body: body.trim() ? body : DEFAULT_SUPPORT_MAIL.body };
  const s = await store(); await s.setSetting('supportMail', v, await auth.actor(req));
  res.json(await supportMail(s));
}));
// the ToR template developers upload (a file, a link, or both)
app.post('/api/support/template', auth.requireDeveloper, upload.single('file'), wrap(async (req, res) => {
  const s = await store(), old = (await s.getSetting('supportTemplate')) || {};
  const link = String(req.body?.link ?? old.link ?? '').trim();
  if (link && !isUrl(link)) throw new BadRequest('That template link isn’t a web address.');
  const next = { ...old, link };
  if (req.body?.removeFile) { next.file = false; next.drive = ''; next.name = ''; }
  if (req.file) {
    if (!/\.(pdf|docx?|pptx?)$/i.test(req.file.originalname)) throw new BadRequest('Upload the template as a PDF or Word file.');
    await s.setAsset('support-tor-template', { mime: req.file.mimetype || 'application/octet-stream', bytes: req.file.buffer }, await auth.actor(req));
    Object.assign(next, { file: true, name: req.file.originalname.slice(0, 120), mime: req.file.mimetype || '', drive: '' });
    const cfg = await getSync(s), fid = folderIdOf(cfg?.supportFolder);
    if (cfg?.scriptUrl && fid) {
      const saved = await callScript(s, 'saveFile', { name: `ToR template - ${req.file.originalname}`.slice(0, 150), mimeType: req.file.mimetype || 'application/octet-stream', base64: req.file.buffer.toString('base64'), share: 'view', folderId: fid, folder: ['Templates'] }, 60000).catch(() => null);
      if (saved?.ok) next.drive = saved.url;
    }
  }
  if (!next.file && !next.link) { await s.setSetting('supportTemplate', null, await auth.actor(req)); return res.json({ template: null }); }
  await s.setSetting('supportTemplate', next, await auth.actor(req));
  res.json({ template: { name: next.name || '', link: next.link, drive: next.drive || '', file: !!next.file, mime: next.mime || '' } });
}));
app.get('/api/support/template/file', wrap(async (req, res) => {
  const s = await store(), t = await s.getSetting('supportTemplate'), a = t?.file && await s.getAsset('support-tor-template');
  if (!a) return res.status(404).json({ error: 'No template yet' });
  const name = (t.name || 'ToR template').replace(/[^\w .()-]/g, '_');
  res.set('Content-Type', a.mime).set('Content-Disposition', `${req.query.dl ? 'attachment' : 'inline'}; filename="${name}"`).send(a.bytes);
}));
async function keepFile(s, cfg, file, id, key, sub) { // a request's file → Drive (if set up) or the site
  const fid = folderIdOf(cfg?.supportFolder);
  if (cfg?.scriptUrl && fid) {
    const saved = await callScript(s, 'saveFile', { name: `${sub} - ${file.originalname}`.slice(0, 150), mimeType: file.mimetype || 'application/octet-stream', base64: file.buffer.toString('base64'), share: 'view', folderId: fid, folder: [sub] }, 60000).catch((e) => ({ ok: false, error: e.message }));
    if (saved?.ok) return { name: file.originalname, url: saved.url, mime: file.mimetype || '' };
  }
  await s.setAsset(`support-${id}-${key}`, { mime: file.mimetype || 'application/octet-stream', bytes: file.buffer }, 'site');
  return { name: file.originalname, url: `/api/support/${id}/file/${key}`, mime: file.mimetype || '' };
}
const multiUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 12 } });
const supportUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 13 } });
app.post('/api/support', supportUpload.any(), wrap(async (req, res) => {
  let b; try { b = JSON.parse(req.body?.payload || '{}'); } catch { throw new BadRequest('Bad request.'); }
  const t = (v, k = 200) => String(v ?? '').replace(/[\u0000-\u0008]+/g, '').trim().slice(0, k);
  const type = SUPPORT_TYPES.some((x) => x[0] === b.type) ? b.type : '';
  const d = b.details || {};
  const details = { people: d.people, from: t(d.from, 120), to: t(d.to, 120), count: d.count, when: t(d.when, 120), area: t(d.area, 120), who: t(d.who, 160),
    topic: t(d.topic, 200), purpose: t(d.purpose, 300), text: t(d.text, 1000), audience: d.audience, persona: (Array.isArray(d.persona) ? d.persona : []).filter((x) => AUDIENCES.includes(x)) };
  const files = Object.fromEntries((req.files || []).map((f) => [f.fieldname, f]));
  const fields = (Array.isArray(b.fields) ? b.fields : []).slice(0, 12).map((f, i) => ({ kind: FIELD_KINDS.some((k) => k[0] === f?.kind) ? f.kind : 'text', label: t(f?.label, 80), value: t(f?.value, f?.kind === 'long' ? 2000 : 400), i }))
    .filter((f) => f.kind === 'file' ? files[`field${f.i}`] : f.value || f.label);
  const torUp = (req.files || []).filter((f) => f.fieldname === 'tor').slice(0, 6);
  const links = [...(Array.isArray(b.torLinks) ? b.torLinks : []), b.torLink].map((x) => t(x, 500)).filter(Boolean).slice(0, 8);
  const r = { type, details, byDept: t(b.byDept, 80), contact: t(b.contact, 120), partner: t(b.partner, 120), neededBy: t(b.neededBy, 10), assign: [...new Set((b.assign || []).filter((x) => TEAM_KEYS.includes(x)))],
    notes: t(b.notes, 2000), torLinks: links, fields, hasTor: !!(torUp.length || links.some(isUrl)) };
  const miss = supportMissing(r);
  if (fields.some((f) => f.kind === 'link' && f.value && !isUrl(f.value))) miss.push('working links in the added fields');
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  const by = t(meName(req, b.user?.name), 40) || 'Someone';
  const s = await store(), cfg = await getSync(s);
  const id = Math.random().toString(36).slice(2, 9);
  const tors = [];
  for (const [i, f] of torUp.entries()) tors.push(await keepFile(s, cfg, f, id, `tor${i}`, `Terms of reference ${r.byDept} ${todayJakarta()}`));
  for (const f of fields) if (f.kind === 'file') f.file = await keepFile(s, cfg, files[`field${f.i}`], id, `field${f.i}`, `Support ${r.byDept} ${todayJakarta()}`);
  const brief = supportBrief(type, details, r.partner);
  const { hasTor, ...rest } = r;
  const now = new Date().toISOString();
  const reqRec = { id, at: now, by, ...rest, fields: fields.map(({ i, ...f }) => f), brief, tors, status: 'sent', log: [{ status: 'sent', by, at: now }] };
  const list = (await s.getSetting('supportRequests')) || [];
  await s.setSetting('supportRequests', [reqRec, ...list].slice(0, 300), await auth.actor(req));
  // e-mail everyone on the assigned team(s), once each
  const team = await supportTeam(s), seen = new Set();
  const people = r.assign.flatMap((a) => team[a]).filter((p) => !seen.has(p.email) && seen.add(p.email));
  let mailed = 0, mailError = '';
  const needed = new Date(`${r.neededBy}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const site = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  const abs = (u) => (u?.startsWith('/') ? site + u : u || '');
  const torText = [...tors.map((x) => abs(x.url)), ...links].join('\n');
  const mail = await supportMail(s);
  if (!isDevMode(req)) for (const who of people) {
    const v = { to: who.name, from: by, contact: r.contact, dept: r.byDept, brief, type: typeLabel(type).toLowerCase(), neededBy: needed, partner: r.partner, notes: r.notes, tor: torText, link: site,
      details: supportLines(reqRec).map(([l, x]) => `${l}: ${x}`).join('\n') + (reqRec.fields.some((f) => f.file) ? `\n${reqRec.fields.filter((f) => f.file).map((f) => `${f.label}: ${abs(f.file.url)}`).join('\n')}` : '') };
    const st = await sendFeedbackMail(s, { to: [who.email], subject: fillMail(mail.subject, v).replace(/\n/g, ' '), body: fillMail(mail.body, v) }).catch((e) => `not sent: ${e.message}`);
    if (st === 'sent') mailed++; else mailError = String(st).replace(/^not sent: /, '');
  }
  res.json({ request: reqRec, mailed, mailError, team: people.length });
}));
// who asked can edit their request (attached files stay unless replaced)
app.put('/api/support/:id', supportUpload.any(), wrap(async (req, res) => {
  let b; try { b = JSON.parse(req.body?.payload || '{}'); } catch { throw new BadRequest('Bad request.'); }
  const s = await store(), list = (await s.getSetting('supportRequests')) || [];
  const old = list.find((x) => x.id === req.params.id); if (!old) return res.status(404).json({ error: 'Not found' });
  const by = meName(req, b.user?.name);
  if (by.toLowerCase() !== old.by.toLowerCase()) throw new BadRequest('Only who asked for it can edit a request.');
  const t = (v, k = 200) => String(v ?? '').replace(/[\u0000-\u0008]+/g, '').trim().slice(0, k);
  const type = SUPPORT_TYPES.some((x) => x[0] === b.type) ? b.type : '';
  const d = b.details || {};
  const details = { people: d.people, from: t(d.from, 120), to: t(d.to, 120), count: d.count, when: t(d.when, 120), area: t(d.area, 120), who: t(d.who, 160),
    topic: t(d.topic, 200), purpose: t(d.purpose, 300), text: t(d.text, 1000), audience: d.audience, persona: (Array.isArray(d.persona) ? d.persona : []).filter((x) => AUDIENCES.includes(x)) };
  const files = Object.fromEntries((req.files || []).map((f) => [f.fieldname, f]));
  const oldFiles = (old.fields || []).filter((f) => f.file).map((f) => f.file);
  const fields = (Array.isArray(b.fields) ? b.fields : []).slice(0, 12).map((f, i) => ({ kind: FIELD_KINDS.some((k) => k[0] === f?.kind) ? f.kind : 'text', label: t(f?.label, 80), value: t(f?.value, f?.kind === 'long' ? 2000 : 400), i,
    keep: oldFiles.find((x) => x.url === f?.keepFile?.url) || null }))
    .filter((f) => (f.kind === 'file' ? files[`field${f.i}`] || f.keep : f.value || f.label));
  const torUp = (req.files || []).filter((f) => f.fieldname === 'tor').slice(0, 6);
  const keepUrls = new Set(Array.isArray(b.keepTors) ? b.keepTors : []);
  const kept = torFilesOf(old).filter((x) => keepUrls.has(x.url));
  const links = (Array.isArray(b.torLinks) ? b.torLinks : []).map((x) => t(x, 500)).filter(Boolean).slice(0, 8);
  const r = { type, details, byDept: t(b.byDept, 80), contact: t(b.contact, 120) || old.contact || '', partner: t(b.partner, 120), neededBy: t(b.neededBy, 10), assign: [...new Set((b.assign || []).filter((x) => TEAM_KEYS.includes(x)))],
    notes: t(b.notes, 2000), torLinks: links, fields, hasTor: !!(torUp.length || kept.length || links.some(isUrl)) };
  const miss = supportMissing(r);
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  const cfg = await getSync(s), stamp = Date.now().toString(36);
  const tors = [...kept];
  for (const [i, f] of torUp.entries()) tors.push(await keepFile(s, cfg, f, old.id, `tor${i}${stamp}`, `Terms of reference ${r.byDept} ${todayJakarta()}`));
  for (const f of fields) if (f.kind === 'file') f.file = files[`field${f.i}`] ? await keepFile(s, cfg, files[`field${f.i}`], old.id, `field${f.i}${stamp}`, `Support ${r.byDept} ${todayJakarta()}`) : f.keep;
  const { hasTor, ...rest } = r;
  const now = new Date().toISOString();
  const next = list.map((x) => (x.id === old.id ? { ...x, ...rest, fields: fields.map(({ i, keep, ...f }) => f), tors, tor: undefined, torLink: undefined, brief: supportBrief(type, details, r.partner),
    log: [...(x.log || []), { status: normStatus(x.status), by: old.by, at: now, edited: true }].slice(-40) } : x));
  await s.setSetting('supportRequests', next, await auth.actor(req));
  res.json({ ok: true });
}));
const serveReqFile = (key) => wrap(async (req, res) => {
  const a = await (await store()).getAsset(`support-${req.params.id}-${key(req)}`) || (key(req) === 'tor' && await (await store()).getAsset(`support-${req.params.id}`));
  if (!a) return res.status(404).json({ error: 'Not found' });
  res.set('Content-Type', a.mime).set('Content-Disposition', /^image\/|pdf/.test(a.mime) && !req.query.dl ? 'inline' : 'attachment').send(a.bytes);
});
app.get('/api/support/:id/tor', serveReqFile(() => 'tor'));
app.get('/api/support/:id/file/:key', serveReqFile((req) => String(req.params.key).replace(/[^\w]/g, '')));
// anyone can move a request along; secured ones can be logged in Collabs
app.post('/api/support/:id/status', wrap(async (req, res) => {
  const s = await store(), list = (await s.getSetting('supportRequests')) || [];
  const r = list.find((x) => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  const status = String(req.body?.status || '');
  if (!STATUSES.some((x) => x[0] === status)) throw new BadRequest('Unknown status.');
  const by = meName(req, req.body?.user?.name).slice(0, 40) || 'Someone', at = new Date().toISOString();
  const note = String(req.body?.note || '').trim().slice(0, 300);
  const next = list.map((x) => (x.id === r.id ? { ...x, status, log: [...(x.log || []), { status, by, at, ...(note ? { note } : {}) }].slice(-40),
    doneBy: status === 'secured' ? by : '', doneAt: status === 'secured' ? at : '' } : x));
  await s.setSetting('supportRequests', next, await auth.actor(req));
  res.json({ ok: true });
}));
// only who asked can remove a request
app.delete('/api/support/:id', wrap(async (req, res) => {
  const s = await store(), list = (await s.getSetting('supportRequests')) || [];
  const r = list.find((x) => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (meName(req, req.query.by).toLowerCase() !== r.by.toLowerCase()) throw new BadRequest('Only who asked for it can remove a request.');
  await s.setSetting('supportRequests', list.filter((x) => x.id !== r.id), await auth.actor(req));
  // tell the teams it was cancelled (a secured request needs no notice)
  let mailed = 0;
  if (!isDevMode(req) && normStatus(r.status) !== 'secured') {
    const team = await supportTeam(s), seen = new Set();
    const people = (r.assign || []).flatMap((a) => team[a] || []).filter((p) => !seen.has(p.email) && seen.add(p.email));
    const needed = /^\d{4}-\d{2}-\d{2}$/.test(r.neededBy || '') ? new Date(`${r.neededBy}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : r.neededBy;
    const site = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
    for (const who of people) {
      const v = { to: who.name, from: r.by, dept: r.byDept, brief: r.brief, type: typeLabel(r.type).toLowerCase(), neededBy: needed, link: site };
      const st = await sendFeedbackMail(s, { to: [who.email], subject: fillMail(DEFAULT_CANCEL_MAIL.subject, v).replace(/\n/g, ' '), body: fillMail(DEFAULT_CANCEL_MAIL.body, v) }).catch(() => '');
      if (st === 'sent') mailed++;
    }
  }
  res.json({ ok: true, mailed });
}));

/* ---------- Physical marketing opportunities: ER adds info session / booth chances, anyone books a date ---------- */
const pmClean = (v, k = 200) => String(v ?? '').replace(/[\u0000-\u0008]+/g, '').trim().slice(0, k);
const pmList = async (s) => (await s.getSetting('physmarOpps')) || [];
const pmKinds = async (s) => (await s.getSetting('physmarKinds')) || [];
app.get('/api/physmar', wrap(async (req, res) => {
  const s = await store();
  // no cron set up? the first visit of the day sends the 3-day reminders (in the background)
  if ((await s.getSetting('remindersDay')) !== todayJakarta() && (await getSync(s)).scriptUrl && !isDevMode(req)) {
    const job = runReminders(s, { site: siteOf(req) }).catch(() => {});
    try { waitUntil(job); } catch { /* not on Vercel */ }
  }
  res.json({ opps: await pmList(s), kinds: await pmKinds(s), me: req.session?.member ? { name: req.session.member.nickname, email: req.session.member.email } : null });
}));
// a new kind of opportunity (anyone can add one; it's offered to everyone after)
app.post('/api/physmar/kinds', wrap(async (req, res) => {
  const name = pmClean(req.body?.name, 40);
  if (!name) throw new BadRequest('Name the new kind.');
  const s = await store(), kinds = await pmKinds(s);
  if ([...PM_KINDS.map((k) => k[1]), ...kinds].some((k) => k.toLowerCase() === name.toLowerCase())) throw new BadRequest('That kind is already there.');
  const next = [...kinds, name].slice(0, 30);
  await s.setSetting('physmarKinds', next, await auth.actor(req));
  res.json({ kinds: next });
}));
app.post('/api/physmar', supportUpload.single('tor'), wrap(async (req, res) => {
  let b; try { b = JSON.parse(req.body?.payload || '{}'); } catch { throw new BadRequest('Bad request.'); }
  const dept = pmClean(meDept(req, b.user?.dept), 20);
  if (dept !== 'ER' && req.session?.role !== 'developer') throw new BadRequest('Only ER adds physical marketing opportunities.');
  const f = b.facilities || {};
  const s0 = await store(), customKinds = await pmKinds(s0);
  const o = {
    kind: PM_KINDS.some((k) => k[0] === b.kind) || customKinds.includes(b.kind) ? b.kind : '', pic: pmClean(b.pic, 60), picEmail: pmClean(b.picEmail, 120).toLowerCase(), dept: dept || 'ER',
    eventName: pmClean(b.eventName, 160), organizer: pmClean(b.organizer, 160),
    locPlace: pmClean(b.locPlace, 120), locBuilding: pmClean(b.locBuilding, 80), locFloor: pmClean(b.locFloor, 40), locCity: pmClean(b.locCity, 80),
    dates: (Array.isArray(b.dates) ? b.dates : []).slice(0, 20).map((d) => ({ from: pmClean(d?.from, 10), to: pmClean(d?.to, 10), time: pmClean(d?.time, 60) })).filter((d) => d.from || d.to),
    slots: Math.min(99, Math.max(0, Math.round(Number(b.slots) || 0))), torLink: pmClean(b.torLink, 500),
    audienceMin: pmClean(b.audienceMin, 7), audienceMax: pmClean(b.audienceMax, 7), segments: (b.segments || []).filter((x) => PM_SEGMENTS.includes(x)),
    faculty: pmClean(b.faculty, 120), ageMin: pmClean(b.ageMin, 3), ageMax: pmClean(b.ageMax, 3), audienceNote: pmClean(b.audienceNote, 1000),
    facilities: { items: (Array.isArray(f.items) ? f.items : []).slice(0, 20).map((x) => ({ name: pmClean(x?.name, 60), qty: Math.max(0, Math.min(999, Math.round(Number(x?.qty) || 0))) })).filter((x) => x.name), other: pmClean(f.other, 300) },
  };
  o.location = [o.locPlace, o.locBuilding, o.locFloor, o.locCity].filter(Boolean).join(', ');
  const miss = oppMissing(o);
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  const s = await store(), id = `pm${Math.random().toString(36).slice(2, 8)}`;
  const tor = req.file ? await keepFile(s, await getSync(s), req.file, id, 'tor', `Physmar ToR ${o.eventName.slice(0, 60)}`) : null;
  const rec = { id, at: new Date().toISOString(), by: pmClean(meName(req, b.user?.name), 40) || o.pic, ...o, tor, bookings: [] };
  await s.setSetting('physmarOpps', [rec, ...(await pmList(s))].slice(0, 200), await auth.actor(req));
  res.json({ opp: rec });
}));
app.get('/api/physmar/:id/file/:key', wrap(async (req, res) => {
  const a = await (await store()).getAsset(`support-${req.params.id}-${String(req.params.key).replace(/[^\w]/g, '')}`);
  if (!a) return res.status(404).json({ error: 'Not found' });
  res.set('Content-Type', a.mime).set('Content-Disposition', /pdf|^image\//.test(a.mime) ? 'inline' : 'attachment').send(a.bytes);
}));
app.post('/api/physmar/:id/book', wrap(async (req, res) => {
  const s = await store(), list = await pmList(s);
  const opp = list.find((x) => x.id === req.params.id); if (!opp) return res.status(404).json({ error: 'Not found' });
  const b = req.body || {};
  const mem = req.session?.member;
  const bk = { id: Math.random().toString(36).slice(2, 8), at: new Date().toISOString(), name: pmClean(mem ? mem.nickname : b.name, 60), dept: pmClean(b.dept, 60), email: pmClean(b.email || mem?.email, 120).toLowerCase(),
    projects: [...new Set((b.projects || []).filter((p) => PM_PROJECTS.some((x) => x[0] === p)))], date: pmClean(b.date, 10),
    manpower: pmClean(b.manpower, 600), materials: pmClean(b.materials, 600), notes: pmClean(b.notes, 1200) };
  const miss = bookingMissing(bk, opp);
  if (bk.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(bk.email)) miss.push('a working e-mail');
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  if (!slotsLeft(opp)) throw new BadRequest('No slots left for this opportunity.');
  if (opp.kind === 'event' && activeBookings(opp).some((x) => x.date === bk.date && x.projects.some((p) => bk.projects.includes(p)))) throw new BadRequest('That project already has this date.');
  const next = list.map((x) => (x.id === opp.id ? { ...x, bookings: [...(x.bookings || []), bk] } : x));
  await s.setSetting('physmarOpps', next, await auth.actor(req));
  // tell the opportunity's PIC (and the booker, if they gave an e-mail)
  const message = bookingMessage(opp, bk);
  const to = [...new Set([opp.picEmail, bk.email].filter(Boolean))];
  let mailed = 0, mailError = '';
  if (!isDevMode(req) && to.length) {
    const site = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
    const st = await sendFeedbackMail(s, { to, subject: `[ERBD Site] ${bk.dept} booked ${opp.eventName} on ${bk.date} (${bk.projects.join(', ')})`,
      body: `${message}\n\nSlots left: ${slotsLeft({ ...opp, bookings: [...(opp.bookings || []), bk] })} of ${opp.slots}.\nERBD Site → Product Support: ${site}` }).catch((e) => `not sent: ${e.message}`);
    if (st === 'sent') mailed = to.length; else mailError = String(st).replace(/^not sent: /, '');
  }
  res.json({ booking: bk, message, mailed, mailError });
}));
app.post('/api/physmar/:id/book/:bid/cancel', wrap(async (req, res) => {
  const s = await store(), list = await pmList(s);
  const opp = list.find((x) => x.id === req.params.id); const bk = opp?.bookings?.find((x) => x.id === req.params.bid);
  if (!bk) return res.status(404).json({ error: 'Not found' });
  const who = pmClean(meName(req, req.body?.user?.name), 40).toLowerCase();
  if (req.session?.role !== 'developer' && who !== bk.name.toLowerCase() && who !== opp.pic.toLowerCase()) throw new BadRequest('Only who booked it, or the PIC, can cancel a booking.');
  const next = list.map((x) => (x.id === opp.id ? { ...x, bookings: x.bookings.map((y) => (y.id === bk.id ? { ...y, cancelled: true } : y)) } : x));
  await s.setSetting('physmarOpps', next, await auth.actor(req));
  res.json({ ok: true });
}));
app.delete('/api/physmar/:id', wrap(async (req, res) => {
  const s = await store(), list = await pmList(s);
  const opp = list.find((x) => x.id === req.params.id); if (!opp) return res.status(404).json({ error: 'Not found' });
  const who = String(req.query.by || '').trim().toLowerCase();
  if (req.session?.role !== 'developer' && who !== opp.by.toLowerCase() && who !== opp.pic.toLowerCase()) throw new BadRequest('Only who added it can remove an opportunity.');
  await s.setSetting('physmarOpps', list.filter((x) => x.id !== opp.id), await auth.actor(req));
  res.json({ ok: true });
}));

/* ---------- Instagram: posts that tag our account (potential media appearances), via the official Graph API ---------- */
// Needs an Instagram Business/Creator account linked to a Facebook Page, its IG user ID and a long-lived access token.
const IG_BASE = () => process.env.IG_GRAPH_BASE || 'https://graph.facebook.com/v21.0';
let igCache = { at: 0, key: '', data: null };
async function igSettings(s) { return { handle: 'besignificant.ui', userId: '', token: '', ...((await s.getSetting('instagram')) || {}) }; }
app.get('/api/instagram/tags', wrap(async (req, res) => {
  const s = await store(), ig = await igSettings(s);
  if (!ig.userId || !ig.token) return res.json({ handle: ig.handle, setup: true, posts: [] });
  const key = `${ig.userId}:${ig.token.slice(-6)}`;
  if (igCache.key === key && Date.now() - igCache.at < 15 * 60e3 && !req.query.fresh) return res.json(igCache.data);
  const url = `${IG_BASE()}/${encodeURIComponent(ig.userId)}/tags?fields=id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,username&limit=12&access_token=${encodeURIComponent(ig.token)}`;
  let data;
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(tm));
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error?.message || `Instagram answered HTTP ${r.status}`);
    data = { handle: ig.handle, posts: (j.data || []).map((m) => ({ id: m.id, link: m.permalink, image: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url,
      caption: String(m.caption || '').slice(0, 300), by: m.username || '', at: m.timestamp })) };
  } catch (e) { return res.json({ handle: ig.handle, error: String(e.message || e).slice(0, 200), posts: [] }); }
  igCache = { at: Date.now(), key, data };
  res.json(data);
}));
// occasion themes off for everyone (people who turned them on for themselves keep them)
app.put('/api/themes-off', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const off = !!req.body?.off;
  await s.setSetting('themesOff', off, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.theme', 'setting', 'themesOff', off ? 'Turned occasion themes off for everyone' : 'Turned occasion themes back on for everyone');
  res.json({ off });
}));
// MedApp's "Potential media appearances" card: hidden unless a developer shows it
app.put('/api/instagram/show', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const on = !!req.body?.show;
  await s.setSetting('igMentionsShow', on, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.instagram', 'setting', 'igMentionsShow', on ? 'Showed potential media appearances in MedApp' : 'Hid potential media appearances in MedApp');
  res.json({ show: on });
}));
app.get('/api/instagram/settings', auth.requireDeveloper, wrap(async (req, res) => { const ig = await igSettings(await store()); res.json({ handle: ig.handle, userId: ig.userId, hasToken: !!ig.token }); }));
app.put('/api/instagram/settings', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(), ig = await igSettings(s), b = req.body || {};
  const next = { handle: String(b.handle ?? ig.handle).replace(/^@/, '').trim().slice(0, 60) || 'besignificant.ui', userId: String(b.userId ?? ig.userId).replace(/\D/g, '').slice(0, 30),
    token: b.token === undefined || b.token === '' ? ig.token : String(b.token).trim().slice(0, 600) };
  if (b.clearToken) next.token = '';
  await s.setSetting('instagram', next, await auth.actor(req)); igCache = { at: 0, key: '', data: null };
  res.json({ handle: next.handle, userId: next.userId, hasToken: !!next.token });
}));

// who agreed to the Terms & Conditions (developers)
app.get('/api/terms-log', auth.requireDeveloper, wrap(async (req, res) => res.json((await (await store()).getSetting('termsLog')) || [])));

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

/* The AIESEC in UI roles offered in the MoM's attendance list (developers edit them) */
async function getMomRoles() { return (await (await store()).getSetting('momRoles')) || DEFAULT_MOM_ROLES; }
app.put('/api/mom-roles', auth.requireDeveloper, wrap(async (req, res) => {
  const roles = [...new Set((Array.isArray(req.body?.roles) ? req.body.roles : []).map((x) => String(x).replace(/[\u0000-\u001f]/g, '').slice(0, 120)).filter((x) => x.trim()))].slice(0, 80);
  if (!roles.length) throw new BadRequest('Keep at least one role.');
  await (await store()).setSetting('momRoles', roles, await auth.actor(req));
  await (await store()).audit(await auth.actor(req), 'settings.momRoles', 'setting', 'momRoles', 'Edited the MoM roles');
  res.json(roles);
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
const syncView = async (s) => { const c = await getSync(s); return { scriptUrl: c.scriptUrl, sheetUrl: c.sheetUrl, ...Object.fromEntries(Object.keys(GOOGLE_DEFAULTS).map((k) => [k, c[k]])), status: await getStatus(s), script: scriptSource(c.secret), manifest: manifestSource(), scriptVersion: SCRIPT_VERSION }; };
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
app.post('/api/sheet-sync/ping', auth.requireDeveloper, wrap(async (req, res) => {
  const out = await callScript(await store(), 'ping', {}, 15000);
  res.json({ ...out, expected: SCRIPT_VERSION });
}));
app.post('/api/sheet-sync/run', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if (!(await getSync(s)).scriptUrl) throw new BadRequest('Set up the Google Sheet backup first.');
  await syncNow(s);
  try { await pushDraftsToSheet(s); } catch { /* the partners backup still counts */ }
  res.json(await syncView(s));
}));

/* ---------- Market Research ---------- */
// the current term (Settings → Handover checklist); Market Research files contributors under it. Defaults to this year.
async function termYear() { const y = Number(await (await store()).getSetting('termYear')); return y >= 2000 && y < 2200 ? y : Number(todayJakarta().slice(0, 4)); }
app.get('/api/term', wrap(async (req, res) => res.json({ year: await termYear(), set: !!(await (await store()).getSetting('termYear')) })));
app.put('/api/term', auth.requireDeveloper, wrap(async (req, res) => {
  const y = Number(req.body?.year); if (!(y >= 2000 && y < 2200)) throw new BadRequest('Type a year, e.g. 2027.');
  const s = await store(); await s.setSetting('termYear', y, await auth.actor(req));
  await s.audit(await auth.actor(req), 'term.set', 'setting', 'termYear', `Current term: ${y}`);
  res.json({ year: y, set: true });
}));
registerMr(app, { store, auth, wrap, BadRequest, upload, callScript, isDevMode, meName, meDept, termYear });

// who's online: every open page says hello about every 45 seconds; anyone who did in the last 2 minutes counts.
// One small setting holds it (nickname, department, functional, when), so it costs little and doesn't slow pages down.
const ONLINE_MS = 2 * 60 * 1000;
app.post('/api/presence', wrap(async (req, res) => {
  const b = req.body || {}; const name = String(meName(req, b.user?.name) || '').trim().slice(0, 40);
  const s = await store(); const nowMs = Date.now();
  let map = (await s.getSetting('presence')) || {};
  map = Object.fromEntries(Object.entries(map).filter(([, v]) => nowMs - (v.at || 0) < ONLINE_MS));
  if (name) {
    const key = name.toLowerCase(); const prev = map[key];
    const entry = { name, dept: String(meDept(req, b.user?.dept) || '').slice(0, 20), func: String(req.session?.member?.func || b.user?.func || '').slice(0, 60), at: nowMs };
    // write at most every 30 seconds per person (fewer writes, fewer clashes)
    if (!prev || nowMs - prev.at > 30000 || prev.func !== entry.func) { map[key] = entry; await s.setSetting('presence', map); }
  }
  const list = Object.values(map).sort((a, c) => a.name.localeCompare(c.name)).map(({ name: n, dept, func }) => ({ name: n, dept, func }));
  res.json({ count: list.length, list });
}));

/* ---------- Members and their keys (developers) ---------- */
const memberView = async (s) => { const st = await membersState(s); return { on: st.on, list: st.list.map(publicMember) }; };
const memberEdit = async (req, fn) => {
  const s = await store(), st = await membersState(s);
  const out = await fn(st, s);
  await saveMembers(s, st, await auth.actor(req)); auth.invalidate();
  return { ...(await memberView(s)), ...(out || {}) };
};
app.get('/api/members', auth.requireDeveloper, wrap(async (req, res) => res.json(await memberView(await store()))));
// the term's list in one go: "nickname, full name, email, department, functional" per line (or pasted from a sheet)
app.post('/api/members/import', auth.requireDeveloper, wrap(async (req, res) => {
  const rows = parseMemberLines(req.body?.text);
  if (!rows.length) throw new BadRequest('Paste one member per line: nickname, full name, e-mail, department, functional.');
  res.json(await memberEdit(req, (st) => {
    let added = 0, updated = 0; const skipped = [];
    for (const x of rows.slice(0, 400)) {
      const miss = memberProblems(x);
      if (miss.length) { skipped.push(`${x.nickname || x.email || '(blank)'}: needs ${miss.join(', ')}`); continue; }
      const old = st.list.find((m) => m.nickname.toLowerCase() === x.nickname.toLowerCase() || m.email === x.email);
      if (old) { Object.assign(old, x); if (old.status === 'pending') old.status = old.keyHash ? 'active' : 'listed'; updated++; }
      else { st.list.push({ id: newId(), ...x, status: 'listed', source: 'list', createdAt: new Date().toISOString() }); added++; }
    }
    return { added, updated, skipped };
  }));
}));
app.post('/api/members', auth.requireDeveloper, wrap(async (req, res) => {
  const x = cleanMember(req.body); const miss = memberProblems(x);
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  res.json(await memberEdit(req, (st) => {
    if (st.list.some((m) => m.nickname.toLowerCase() === x.nickname.toLowerCase())) throw new BadRequest('That nickname is already on the list.');
    st.list.push({ id: newId(), ...x, status: 'listed', source: 'list', createdAt: new Date().toISOString() });
  }));
}));
// switch member keys on/off. On: the site password stops working and everyone signs in with their own key (developers
// too, or with the developer key), so make your own key first.
app.put('/api/members/switch', auth.requireDeveloper, wrap(async (req, res) => {
  const on = !!req.body?.on;
  const out = await memberEdit(req, (st) => {
    if (on) {
      const me = String(req.body?.me || '').trim().toLowerCase();
      if (!st.list.some((m) => m.status !== 'pending')) throw new BadRequest('Add the member list first.');
      if (!st.list.some((m) => m.nickname.toLowerCase() === me && m.keyHash)) throw new BadRequest('Make your own key first (find yourself on the list, with the nickname you use here), or you can’t sign back in.');
    }
    st.on = on;
  });
  await (await store()).audit(await auth.actor(req), 'auth.keys', 'setting', 'members', on ? 'Turned member keys on (the site password stops working)' : 'Turned member keys off (site password + nickname)');
  res.json(out);
}));
app.put('/api/members/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const x = cleanMember(req.body); const miss = memberProblems(x);
  if (miss.length) throw new BadRequest(`Still needed: ${miss.join(', ')}.`);
  res.json(await memberEdit(req, (st) => {
    const m = st.list.find((y) => y.id === req.params.id); if (!m) throw new BadRequest('Not on the list any more.');
    if (st.list.some((y) => y !== m && y.nickname.toLowerCase() === x.nickname.toLowerCase())) throw new BadRequest('Someone else has that nickname.');
    Object.assign(m, x);
  }));
}));
const siteOf = (req) => `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
app.post('/api/members/:id/approve', auth.requireDeveloper, wrap(async (req, res) => {
  let who = null;
  const out = await memberEdit(req, async (st) => {
    const m = st.list.find((y) => y.id === req.params.id); if (!m) throw new BadRequest('Not on the list any more.');
    m.status = m.keyHash ? 'active' : 'listed'; m.approvedBy = (await auth.actor(req)).name; who = m;
  });
  let mailed = false;
  if (who && !isDevMode(req)) mailed = (await sendFeedbackMail(await store(), { to: [who.email], subject: '[ERBD Site] You’re approved',
    body: `Hi ${who.nickname}!\n\nYou can now sign in to ERBD Site with your nickname (${who.nickname}) and the PIN you chose.\n\n${siteOf(req)}` }).catch(() => '')) === 'sent';
  res.json({ ...out, mailed });
}));
// make (or replace) a member's key: shown once here, only its hash is kept; their other sign-ins end
app.post('/api/members/:id/key', auth.requireDeveloper, wrap(async (req, res) => {
  let key = '', who = '';
  const out = await memberEdit(req, (st) => {
    const m = st.list.find((y) => y.id === req.params.id); if (!m) throw new BadRequest('Not on the list any more.');
    key = newKey(); who = m.nickname;
    if (req.body?.access) m.access = req.body.access === 'other' ? 'other' : 'erbd'; // ERBD member or Non-ERBD member (no contact details)
    m.keyHash = keyHash(key); m.keyVersion = (m.keyVersion || 0) + 1; m.keyAt = new Date().toISOString(); m.status = 'active';
    delete m.pinHash;
  });
  await (await store()).audit(await auth.actor(req), 'auth.key_made', 'member', req.params.id, `Made a new key for ${who} (${req.body?.access === 'other' ? 'Non-ERBD member' : 'ERBD member'})`);
  res.json({ ...out, key, nickname: who });
}));
// ERBD member (sees contact details) or Non-ERBD member (never sees them, except in Market Research)
app.put('/api/members/:id/access', auth.requireDeveloper, wrap(async (req, res) => {
  const access = req.body?.access === 'other' ? 'other' : 'erbd'; let who = '';
  const out = await memberEdit(req, (st) => { const m = st.list.find((y) => y.id === req.params.id); if (!m) throw new BadRequest('Not on the list any more.'); m.access = access; who = m.nickname; });
  await (await store()).audit(await auth.actor(req), 'member.access', 'member', req.params.id, `${who}: ${access === 'other' ? 'Non-ERBD member (no contact details)' : 'ERBD member'}`);
  res.json(out);
}));
// turn a member's key off (they can't sign in until a developer makes a new one)
app.post('/api/members/:id/reset', auth.requireDeveloper, wrap(async (req, res) => {
  let who = '';
  const out = await memberEdit(req, (st) => {
    const m = st.list.find((y) => y.id === req.params.id); if (!m) throw new BadRequest('Not on the list any more.');
    who = m.nickname; delete m.pinHash; delete m.keyHash; m.status = 'listed';
    m.keyVersion = (m.keyVersion || 1) + 1; m.pinVersion = (m.pinVersion || 1) + 1; // their sign-ins end
  });
  await (await store()).audit(await auth.actor(req), 'auth.key_off', 'member', req.params.id, `Turned ${who}’s key off`);
  res.json(out);
}));
// maintenance: only developers can sign in (or stay signed in) until it's switched off
app.put('/api/maintenance', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const on = !!req.body?.on;
  const until = String(req.body?.until || '').slice(0, 40);
  await s.setSetting('maintenance', { on, until }, await auth.actor(req)); auth.invalidate();
  await s.audit(await auth.actor(req), 'settings.maintenance', 'setting', 'maintenance', on ? `Put the site under maintenance${until ? ` until ${until}` : ''}` : 'Ended maintenance');
  res.json({ on, until });
}));
app.get('/api/maintenance', auth.requireDeveloper, wrap(async (req, res) => res.json((await (await store()).getSetting('maintenance')) || { on: false, until: '' })));
app.delete('/api/members/:id', auth.requireDeveloper, wrap(async (req, res) => {
  res.json(await memberEdit(req, (st) => { st.list = st.list.filter((y) => y.id !== req.params.id); }));
}));
// tell the developers someone not on the list asked to join
auth.onRegistered = async (x, req) => {
  if (isDevMode(req)) return;
  const s = await store();
  await sendFeedbackMail(s, { to: await getFeedbackEmails(), subject: `[ERBD Site] ${x.nickname} (${x.dept}) asked to join`,
    body: `${x.fullName} (${x.nickname}, ${x.email}, ${x.dept}${x.func ? ` / ${x.func}` : ''}) isn't on the member list and registered.\n\nApprove or reject them in Settings → Members:\n${siteOf(req)}` });
};

/* ---------- E-mail allowance (Apps Script's MailApp daily quota) ---------- */
const MAIL_RESERVE = 20; // keep this many e-mails for bookings, support requests and feedback before sending reminders
async function mailAllowance(s) {
  try {
    const out = await callScript(s, 'quota', {}, 15000);
    if (!out?.ok || typeof out.remaining !== 'number') return null;
    await s.setSetting('mailQuota', { remaining: out.remaining, at: new Date().toISOString(), account: out.account || '' }, null);
    return out.remaining;
  } catch { return null; }
}
app.get('/api/google/quota', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if (!(await getSync(s)).scriptUrl) return res.json({ remaining: null, reason: 'Connect Google first.' });
  const remaining = await mailAllowance(s);
  res.json(remaining === null ? { remaining: null, reason: 'Update the Apps Script to version 11 (copy it again and deploy a new version).' }
    : { remaining, reserve: MAIL_RESERVE, max: remaining > 100 ? 1500 : 100, resetAt: await mailResetAt(s), account: ((await s.getSetting('mailQuota')) || {}).account || '', mailOn: await mailIsOn(s), postMail: (await s.getSetting('postMailOn')) !== false });
}));
// developers: the site's e-mails on/off (on by default), and the post-partnership due e-mails on/off
app.get('/api/mail-settings', auth.requireDeveloper, wrap(async (req, res) => { const s = await store(); res.json({ mailOn: await mailIsOn(s), postMail: (await s.getSetting('postMailOn')) !== false }); }));
app.put('/api/mail-settings', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const b = req.body || {};
  if (typeof b.mailOn === 'boolean') await s.setSetting('mailOn', b.mailOn, null);
  if (typeof b.postMail === 'boolean') await s.setSetting('postMailOn', b.postMail, null);
  await s.audit(await auth.actor(req), 'mail.settings', 'setting', 'mailOn', `E-mails ${await mailIsOn(s) ? 'on' : 'off'}; post-partnership e-mails ${(await s.getSetting('postMailOn')) !== false ? 'on' : 'off'}`);
  res.json({ mailOn: await mailIsOn(s), postMail: (await s.getSetting('postMailOn')) !== false });
}));

/* ---------- Post-partnership e-mails: on the day it's time to send the survey and newsletter, tell the PIC ---------- */
// due = the contract ends today (Database), or, with only ESSM's end month, the first run of that month. One e-mail per partner per month.
export async function runPostReminders(s, { site = '', send = true, force = false } = {}) {
  const today = todayJakarta(); const ym = today.slice(0, 7);
  if (!force && (await s.getSetting('postRemindersDay')) === today) return { skipped: 'already ran today' };
  await s.setSetting('postRemindersDay', today, null);
  if ((await s.getSetting('postMailOn')) === false) return { skipped: 'post-partnership e-mails are off' };
  const sentLog = (await s.getSetting('postRemindersSent')) || {};
  const partners = await s.listPartners({});
  const snd = await sndMonth(s, ym).catch(() => ({ items: [] }));
  const due = new Map();
  for (const p of partners) if (p.contractEnd === today) due.set(normalizeName(p.name), { name: p.name, p, pic: '', why: 'the contract ends today' });
  for (const it of snd.items || []) {
    const m = bestMatch(it.name, partners); const p = m.verdict === 'same' ? m.item : null;
    const k = normalizeName(it.name);
    if (it.checks?.pps && it.checks?.newsletter) { due.delete(k); continue; }
    if (due.has(k)) { due.get(k).pic = it.pic || ''; due.get(k).need = it; continue; }
    if (!p?.contractEnd && it.endMonth === ym) due.set(k, { name: it.name, p, pic: it.pic || '', why: 'the contract ends this month', need: it });
  }
  const todo = [...due.entries()].filter(([k]) => !sentLog[`${ym}:${k}`]);
  if (!todo.length) return { due: 0, mailed: 0 };
  const px = await getPostexp(s); const q = newsletterQuarter(px); const nl = (px.newsletters || {})[q.key]?.url || '';
  const { list: members } = await membersState(s);
  const fallback = await getFeedbackEmails();
  let left = send ? await mailAllowance(s) : null; let mailed = 0, siteOnly = 0;
  for (const [k, d] of todo) {
    const m = d.pic ? findMember(members, d.pic) : null;
    const to = m?.email ? [m.email] : fallback;
    const tab = d.need?.tab || (String(d.p?.stakeholderGroup || '').startsWith('bd') ? 'bd' : 'er');
    const link = tab === 'bd' ? px.links?.bd : px.links?.er;
    const needs = [!d.need?.checks?.pps && 'the post-partnership survey', !d.need?.checks?.newsletter && 'this quarter’s newsletter'].filter(Boolean);
    let how = 'site';
    if (send && to.length && (left === null || left - to.length >= MAIL_RESERVE)) {
      const st = await sendFeedbackMail(s, { to, subject: `[ERBD Site] Time to send ${d.name} the post-partnership survey`,
        body: `Hi ${m?.nickname || d.pic || 'team'}!\n\n${d.name}: ${d.why}, so it's time to send ${needs.join(' and ') || 'the post-partnership survey and the newsletter'}.\n\n`
          + `Post-partnership survey: ${link || '(set it in Settings → After the partnership)'}\nNewsletter ${q.label}: ${nl || '(not uploaded yet)'}\n\n`
          + `Send them from ERBD Site → SnD & Finished (the ready message opens WhatsApp), attach the proof and press ↑ to send the line to ESSM.\n${site}` });
      if (st === 'sent') { how = 'mail'; mailed++; if (left !== null) left -= to.length; }
    }
    if (how === 'site') siteOnly++;
    sentLog[`${ym}:${k}`] = { how, at: new Date().toISOString(), to: how === 'mail' ? to.length : 0 };
  }
  const keep = Object.fromEntries(Object.entries(sentLog).filter(([key]) => key >= `${ym.slice(0, 4) - 1}`));
  await s.setSetting('postRemindersSent', keep, null);
  await s.audit({ id: null, name: 'ERBD Site', role: 'system' }, 'postexp.reminders', 'setting', 'postRemindersSent', `Post-partnership reminders: ${mailed} e-mailed, ${siteOnly} on the site only`).catch(() => {});
  return { due: todo.length, mailed, siteOnly, left };
}
app.post('/api/postexp/reminders', auth.requireDeveloper, wrap(async (req, res) => {
  res.json(await runPostReminders(await store(), { site: siteOf(req), send: !isDevMode(req), force: true }));
}));

/* ---------- Physmar reminders: 3 days before a booking, one e-mail to the booker + the PIC, and always on the site ---------- */
const addDays = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export async function runReminders(s, { site = '', send = true, force = false } = {}) {
  const today = todayJakarta();
  if (!force && (await s.getSetting('remindersDay')) === today) return { skipped: 'already ran today' };
  await s.setSetting('remindersDay', today, null);
  const target = addDays(today, 3);
  const list = await pmList(s);
  const due = [];
  for (const o of list) for (const b of activeBookings(o)) if (b.date === target && !b.reminded) due.push({ o, b, to: [...new Set([o.picEmail, b.email].filter(Boolean))] });
  if (!due.length) return { due: 0, mailed: 0, siteOnly: 0 };
  let left = send ? await mailAllowance(s) : null;
  const marks = {}; let mailed = 0, siteOnly = 0;
  for (const { o, b, to } of due) {
    let how = 'site';
    if (send && to.length && left !== null && left - to.length >= MAIL_RESERVE) {
      const st = await sendFeedbackMail(s, { to, subject: `[ERBD Site] Reminder: ${o.eventName} in 3 days (${b.date})`,
        body: `Hi ${b.name}!\n\nA reminder that ${b.dept} is booked for ${o.eventName}${o.location ? ` at ${o.location}` : ''} on ${b.date}${(o.dates || []).find((d) => d.time)?.time ? `, ${(o.dates || []).find((d) => d.time).time}` : ''}.\nProjects: ${b.projects.join(', ')}\n${b.manpower ? `Manpower: ${b.manpower}\n` : ''}${b.materials ? `Materials: ${b.materials}\n` : ''}PIC: ${o.pic}${o.picEmail ? ` (${o.picEmail})` : ''}\n\nERBD Site → Product Support: ${site}` }).catch(() => '');
      if (st === 'sent') { how = 'mail'; mailed++; left -= to.length; }
    }
    if (how === 'site') siteOnly++;
    marks[`${o.id}/${b.id}`] = { reminded: how, remindedAt: new Date().toISOString() };
  }
  const fresh = await pmList(s);
  await s.setSetting('physmarOpps', fresh.map((o) => ({ ...o, bookings: (o.bookings || []).map((b) => (marks[`${o.id}/${b.id}`] ? { ...b, ...marks[`${o.id}/${b.id}`] } : b)) })), null);
  await s.audit({ id: null, name: 'ERBD Site', role: 'system' }, 'physmar.reminders', 'setting', 'physmarOpps', `3-day reminders: ${mailed} e-mailed, ${siteOnly} on the site only${left !== null ? ` (${left} e-mails left today)` : ''}`);
  return { due: due.length, mailed, siteOnly, left };
}
app.post('/api/physmar/reminders', auth.requireDeveloper, wrap(async (req, res) => {
  res.json(await runReminders(await store(), { site: siteOf(req), send: !isDevMode(req), force: true }));
}));

/* ---------- Handover checklist: can the Google account open every sheet and folder the site uses? ---------- */
const idOfUrl = (u) => (String(u || '').match(/\/(?:d|folders)\/([\w-]{10,})/) || String(u || '').match(/[?&]id=([\w-]{10,})/) || [])[1] || '';
const HANDOVER_LABELS = { essmUrl: 'ESSM', synergyUrl: 'Marketing synergy sheet', infoblastUrl: 'Infoblasting Tracker (BC Book)', exrepUrl: 'ExRep tracker (national)',
  medappUrl: 'MedApp tracker (national)', briefFolder: 'Brief folder', proofFolder: 'Proof photos folder', supportFolder: 'ToR folder (support requests)', mrFolder: 'Market Research folder',
  loaFolder: 'LoA folder: ER and others', bdFolder: 'LoA folder: BD (SBG)', icxFolder: 'LoA folder: Partnership iCX', ewaFolder: 'LoA folder: Partnership EwA',
  prFolder: 'PR folder', nmFolder: 'NM folder', orFolder: 'OR folder', jaFolder: 'Join AIESEC folder', lsFolder: 'LS folder', gvsFolder: 'GV summer folder', gvwFolder: 'GV winter folder' };
async function handoverItems(s) {
  const sync = await getSync(s), items = [];
  const add = (key, label, url, kind) => { const id = kind === 'folder' ? (folderIdOf ? folderIdOf(url) : idOfUrl(url)) || idOfUrl(url) : idOfUrl(url); if (url) items.push({ key, label, url, kind, id }); };
  add('backup', 'Backup spreadsheet', sync.sheetUrl, 'sheet');
  for (const [k, v] of Object.entries(sync)) {
    if (k === 'sheetUrl' || typeof v !== 'string' || !/^https:\/\/(docs|drive)\.google\.com\//.test(v)) continue;
    add(k, HANDOVER_LABELS[k] || k, v, /\/folders\//.test(v) || /folder/i.test(k) ? 'folder' : 'sheet');
  }
  return items;
}
app.get('/api/handover', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  res.json({ items: await handoverItems(s), last: (await s.getSetting('handoverCheck')) || null });
}));
app.post('/api/handover/check', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if (!(await getSync(s)).scriptUrl) throw new BadRequest('Connect Google first.');
  const items = await handoverItems(s);
  const want = req.body?.key ? items.filter((x) => x.key === req.body.key) : items;
  const out = await callScript(s, 'access', { items: want.filter((x) => x.id).map(({ key, kind, id }) => ({ key, kind, id })) }, 60000);
  if (!out?.ok) throw new BadRequest(/Unknown action/.test(out?.error || '') ? 'Update the Apps Script to version 11 first (copy it again, deploy a new version).' : (out?.error || 'The Apps Script didn’t answer.'));
  const prev = (await s.getSetting('handoverCheck')) || { results: {} };
  const results = { ...(req.body?.key ? prev.results : {}) };
  for (const x of want) results[x.key] = x.id ? (out.items || []).find((y) => y.key === x.key) || { ok: false, error: 'No answer' } : { ok: false, error: 'This link has no file or folder ID.' };
  const v = { at: new Date().toISOString(), account: out.account || '', results };
  await s.setSetting('handoverCheck', v, await auth.actor(req));
  res.json({ items, last: v });
}));

/* Feedback: anyone signed in sends it; it's kept here and emailed to the developers */
const DEFAULT_FEEDBACK_EMAILS = ['benintyaa@gmail.com'];
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
async function getFeedbackEmails() { return (await (await store()).getSetting('feedbackEmails')) || DEFAULT_FEEDBACK_EMAILS; }
app.post('/api/feedback', wrap(async (req, res) => {
  const s = await store();
  const text = String(req.body?.text || '').replace(/\u0000/g, '').trim().slice(0, 3000);
  const r = Number(req.body?.rating);
  const rating = Number.isInteger(r) && r >= 1 && r <= 10 ? r : null;
  if (!text && !rating) throw new BadRequest('Give a rating or type your feedback first.');
  const name = String(req.body?.name || '').trim().slice(0, 60) || 'someone';
  const functional = String(req.body?.functional || '').trim().slice(0, 60);
  const ipHash = crypto.createHash('sha256').update(`fb:${req.ip}`).digest('hex').slice(0, 24);
  if (await s.recentFeedbackCount(ipHash) >= 5) return res.status(429).json({ error: 'That’s a lot of feedback in one hour. Try again a bit later.' });
  const id = await s.addFeedback({ text, rating, name, functional, ipHash });
  // the satisfaction rating: one per person (asked once), kept with their full name and department for the backup spreadsheet
  if (rating) {
    const m = findMember((await membersState(s)).list || [], name);
    const all = (await s.getSetting('ratings')) || {};
    all[name.toLowerCase()] = { nickname: name, fullName: m?.fullName || '', dept: m?.dept || '', func: functional || m?.func || '', rating, reason: text, at: new Date().toISOString() };
    await s.setSetting('ratings', all, null);
    waitUntil(pushRatingsToSheet(s).catch((e) => console.error('[ratings]', e.message)));
  }
  const mail = { to: await getFeedbackEmails(), subject: `New ERBD Site feedback!${rating ? ` (${rating}/10)` : ''}`,
    body: `New ERBD Site feedback!\nBy ${name}${functional ? ` (${functional})` : ''}.\n${rating ? `\nSatisfaction: ${rating}/10\n` : ''}\nFeedback: ${text || '(no words, just the rating)'}` };
  waitUntil(sendFeedbackMail(s, mail).then((st) => s.setFeedbackStatus(id, st)).catch((e) => console.error('[feedback]', e)));
  res.json({ ok: true });
}));
// has this person already rated the site? (then it never asks them again, on any device)
app.get('/api/feedback/rated', wrap(async (req, res) => {
  const name = String(req.query.name || '').trim().toLowerCase().slice(0, 60);
  res.json({ rated: !!(name && ((await (await store()).getSetting('ratings')) || {})[name]) });
}));
app.get('/api/feedback', auth.requireDeveloper, wrap(async (req, res) => {
  res.json({ emails: await getFeedbackEmails(), items: await (await store()).listFeedback() });
}));
// a feedback whose e-mail didn't go out (e.g. sent before the Apps Script was set up): send it again, or remove it
app.post('/api/feedback/:id/resend', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const f = await s.getFeedback(req.params.id);
  if (!f) return res.status(404).json({ error: 'That feedback is gone.' });
  const st = await sendFeedbackMail(s, { to: await getFeedbackEmails(), subject: `ERBD Site feedback${f.rating ? ` (${f.rating}/10)` : ''} (sent again)`,
    body: `ERBD Site feedback (sent again)\nBy ${f.name}${f.functional ? ` (${f.functional})` : ''} on ${f.createdAt}.\n${f.rating ? `\nSatisfaction: ${f.rating}/10\n` : ''}\nFeedback: ${f.text || '(no words, just the rating)'}` });
  await s.setFeedbackStatus(f.id, st);
  res.json({ ok: st === 'sent', status: st });
}));
app.delete('/api/feedback/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if (!(await s.deleteFeedback(req.params.id))) return res.status(404).json({ error: 'That feedback is gone.' });
  await s.audit(await auth.actor(req), 'feedback.delete', 'feedback', String(req.params.id), 'Removed a feedback');
  res.json({ ok: true });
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
app.get('/api/partners/:id/history', wrap(async (req, res) => res.json(forViewer(req, await (await store()).partnerHistory(req.params.id)))));
app.get('/api/audit', auth.requireDeveloper, wrap(async (req, res) => res.json(await (await store()).listAudit(Number(req.query.limit) || 100))));

/* ---------- contact details for Non-ERBD members ----------
   Members whose key is "Non-ERBD member" never receive contact details (partner contacts, speakers' WhatsApp and
   e-mail, phone/e-mail fields in saved documents). Market Research keeps its own (hidden-until-Show) contacts. */
const CONTACT_KEY = /^(phone|email|whatsapp|officeaddress|coordphone|coordemail|coordaddress|line|lineid|wa|telp|telepon|hp|nohp)$|phone|e-?mail|whatsapp/i;
function noContacts(x, depth = 0) {
  if (depth > 8 || x == null) return x;
  if (Array.isArray(x)) return x.map((v) => noContacts(v, depth + 1));
  if (typeof x !== 'object') return x;
  const out = {};
  for (const [k, v] of Object.entries(x)) {
    if (k === 'contacts' && Array.isArray(v)) { out.contacts = []; out.contactsHidden = v.length > 0; continue; }
    if (CONTACT_KEY.test(k) && (typeof v === 'string' || typeof v === 'number')) { if (v) out[k] = ''; continue; }
    out[k] = noContacts(v, depth + 1);
  }
  return out;
}
const forViewer = (req, data) => (canSeeContacts(req) ? data : noContacts(data));

/* ---------- partners (shared database) ---------- */
app.get('/api/partners', wrap(async (req, res) => {
  const includeDeleted = req.query.deleted === '1' && req.session.role === 'developer';
  const s = await store();
  // Refresh in the Partner Database: first copy links someone typed into ESSM (pitch deck, MoM, LoA) to the site
  const counts = (await s.getSetting('essmReraise')) || {};
  const list = await s.listPartners({ q: String(req.query.q || ''), includeDeleted });
  // times re-raised: ESSM's rows for the partner, or the site's own re-raises, whichever says more
  res.json(forViewer(req, list.map((p) => ({ ...p, reraiseCount: Math.max(counts[p.id] || 0, (p.essm?.reraised || []).length) }))));
}));
app.get('/api/partners/:id', wrap(async (req, res) => {
  const p = await (await store()).getPartner(req.params.id);
  if (!p || (p.deletedAt && req.session.role !== 'developer')) return res.status(404).json({ error: 'Partner not found' });
  res.json(forViewer(req, p));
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
  const who = await auth.actor(req);
  // PIC from AIESEC is whoever added the partner (their nickname); only developers can set it to someone else
  if (req.session.role !== 'developer' || !partner.picAiesec) partner.picAiesec = who.name === 'Unknown' ? partner.picAiesec : who.name;
  res.status(201).json(forViewer(req, await (await store()).createPartner(partner, who)));
}));
// Partner Database's Refresh: links the same on the site and in ESSM (both ways), and SnD partners past their end month
// set to Finish. { updated: [{ id, name, said }], finished }. Stops waiting after 20 s (the list loads anyway).
app.post('/api/partners/essm-sync', wrap(async (req, res) => {
  const s = await store(); const mode = (await essmSettings(s)).mode;
  const work = (async () => {
    const links = await syncEssmLinks(s, { push: mode !== 'off' }).catch(() => ({ updated: [] }));
    const finished = await finishXp(s).catch(() => []);
    return { updated: links.updated || [], finished: finished.length };
  })();
  const out = await Promise.race([work, new Promise((z) => setTimeout(() => z({ updated: [], finished: 0, slow: true }), 20000))]);
  res.json(out);
}));
app.put('/api/partners/:id', wrap(async (req, res) => {
  const { partner, error } = cleanPartner(req.body?.partner);
  if (error) throw new BadRequest(error);
  requireProfile(partner);
  const version = req.body?.version;
  if (version == null) throw new BadRequest('Missing version: reload the partner and try again.');
  if (req.session.role !== 'developer') partner.year = undefined; // keep the stored year
  const s = await store();
  if (req.session.role !== 'developer') { // the PIC stays the creator's nickname
    const cur = await s.getPartner(req.params.id);
    if (cur?.picAiesec) partner.picAiesec = cur.picAiesec;
    if (!canSeeContacts(req) && cur) partner.contacts = cur.contacts; // they never saw the contacts, so they can't change them
  }
  const p = await s.updatePartner(req.params.id, partner, version, await auth.actor(req));
  if (!p) return res.status(404).json({ error: 'This partner was removed. Reload the list.' });
  res.json(forViewer(req, p));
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

// Notifications anyone signed in can post (Settings → Notifications): a message, who sent it, and a deadline after
// which it disappears by itself. Developers can remove one early.
async function activeNotices(s) {
  const now = Date.now();
  return ((await s.getSetting('notices')) || []).filter((n) => Date.parse(n.until) > now);
}
app.get('/api/notices', wrap(async (req, res) => res.json({ ok: true, notices: await activeNotices(await store()) })));
app.post('/api/notices', wrap(async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 280);
  const until = Date.parse(req.body?.until || '');
  if (!text) throw new BadRequest('Write the notification.');
  if (!until || until <= Date.now()) throw new BadRequest('Give a deadline in the future: the notification disappears after it.');
  if (until > Date.now() + 60 * 86400e3) throw new BadRequest('Keep the deadline within 60 days.');
  const s = await store(); const by = await auth.actor(req);
  const n = { id: randomUUID(), text, by: by.name, at: new Date().toISOString(), until: new Date(until).toISOString() };
  await s.setSetting('notices', [...(await activeNotices(s)), n], by);
  await s.audit(by, 'notice', 'notice', n.id, `Notification until ${n.until.slice(0, 16)}: ${text.slice(0, 80)}`);
  res.json({ ok: true, notice: n });
}));
app.delete('/api/notices/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const list = await activeNotices(s); const n = list.find((x) => x.id === req.params.id);
  await s.setSetting('notices', list.filter((x) => x.id !== req.params.id), await auth.actor(req));
  if (n) await s.audit(await auth.actor(req), 'notice-remove', 'notice', n.id, `Removed ${n.by}'s notification: ${n.text.slice(0, 80)}`);
  res.json({ ok: true });
}));
// Which leaderboard view opens first on ExRep and MedApp: 'lc' (default) or 'national'. Developers set it.
app.put('/api/leaderboard-view', auth.requireDeveloper, wrap(async (req, res) => {
  const view = req.body?.view === 'national' ? 'national' : 'lc';
  const s = await store(); await s.setSetting('leaderboardView', view, await auth.actor(req));
  await s.audit(await auth.actor(req), 'leaderboard-view', 'setting', 'leaderboardView', `Leaderboards open on ${view === 'national' ? 'National' : 'LC'}`);
  res.json({ ok: true, view });
}));
// The year on the Makara loading animation (developers set it under Site logo). Public: the sign-in screen shows it.
app.put('/api/loader-year', auth.requireDeveloper, wrap(async (req, res) => {
  const year = String(req.body?.year ?? '').trim();
  if (!/^\d{4}$/.test(year)) return res.status(400).json({ error: 'Give a 4-digit year, e.g. 2027.' });
  const s = await store(); await s.setSetting('loaderYear', year, await auth.actor(req));
  await s.audit(await auth.actor(req), 'loader-year', 'setting', 'loaderYear', `Loading animation year set to ${year}`);
  res.json({ ok: true, year });
}));
app.put('/api/site-logo', auth.requireDeveloper, logoUpload.single('file'), wrap(async (req, res) => {
  const s = await store();
  const dark = req.body?.variant === 'dark'; // the logo for dark mode (falls back to the normal one)
  const key = dark ? 'siteLogoDark' : 'siteLogo'; const vKey = dark ? 'siteLogoDarkV' : 'siteLogoV';
  if (req.body?.reset === '1') { await s.deleteAsset(key); await s.setSetting(vKey, dark ? 0 : Date.now(), await auth.actor(req)); return res.json({ ok: true }); }
  if (!req.file) throw new BadRequest('Attach the logo image.');
  let dim;
  try { dim = imageSize(req.file.buffer); } catch { throw new BadRequest('That file isn’t a readable image.'); }
  const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[dim.type];
  if (!mime) throw new BadRequest('The logo has to be a PNG, JPG or WebP.');
  await s.setAsset(key, { mime, bytes: req.file.buffer }, await auth.actor(req));
  await s.setSetting(vKey, Date.now(), await auth.actor(req));
  res.json({ ok: true });
}));

/** Fetch an image from a pasted link and hand it to the browser, which turns it into a PNG and uploads it. */
app.post('/api/logo-fetch', wrap(async (req, res) => {
  let img;
  try { img = await fetchImage(req.body?.url); } catch (e) { throw new BadRequest(e.message); }
  res.set({ 'Content-Type': img.type, 'X-Source-Url': img.url, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(img.bytes);
}));

/* ---------- templates: built-in or uploaded by developers (versions kept for rollback) ---------- */
const isTemplate = (n) => Object.hasOwn(TEMPLATE_INFO, n);
async function templateVersions() {
  const st = await templateState(await store());
  return Object.fromEntries(Object.keys(TEMPLATE_INFO).map((n) => [n, st[n]?.active || 'builtin']));
}
app.get('/api/templates/:name', wrap(async (req, res) => { // the live preview loads the template in use
  if (!isTemplate(req.params.name)) return res.status(404).json({ error: 'Not found' });
  const s = await store();
  const want = String(req.query.version || '');
  let bytes;
  if (want && want !== 'builtin' && req.session.role === 'developer') bytes = (await s.getAsset(want))?.bytes; // a developer looking at an older version
  if (!bytes) bytes = (await templateBytes(s, req.params.name)).bytes;
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Cache-Control': 'private, max-age=3600' });
  if (req.query.download) res.attachment(`${TEMPLATE_INFO[req.params.name]} template.docx`);
  res.send(bytes);
}));
app.get('/api/template-admin', auth.requireDeveloper, wrap(async (req, res) => {
  const st = await templateState(await store());
  res.json(Object.entries(TEMPLATE_INFO).map(([name, label]) => ({ name, label, active: st[name]?.active || 'builtin', versions: st[name]?.versions || [] })));
}));
const customTagsFor = async (name) => (await getCustomForm()).fields.filter((f) => f.doc === docOf(name)).map((f) => f.tag);
app.post('/api/templates/:name/check', auth.requireDeveloper, (req, res, next) => logoUpload.single('file')(req, res, next), wrap(async (req, res) => {
  if (!isTemplate(req.params.name) || !req.file) throw new BadRequest('Attach a .docx file.');
  res.json(checkTemplate(req.params.name, req.file.buffer, await customTagsFor(req.params.name)));
}));
app.put('/api/templates/:name', auth.requireDeveloper, (req, res, next) => logoUpload.single('file')(req, res, next), wrap(async (req, res) => {
  const name = req.params.name;
  if (!isTemplate(name) || !req.file) throw new BadRequest('Attach a .docx file.');
  const check = checkTemplate(name, req.file.buffer, await customTagsFor(name));
  if (!check.ok) throw new BadRequest(check.error, check);
  const s = await store(); const actor = await auth.actor(req);
  const asset = `tpl-${name.replace(/_/g, '-')}-${Date.now().toString(36)}`;
  await s.setAsset(asset, { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes: req.file.buffer }, actor);
  const st = await templateState(s);
  const cur = st[name] || { active: null, versions: [] };
  const filename = String(req.body?.filename || req.file.originalname || 'template.docx').slice(0, 120);
  st[name] = { active: asset, versions: [{ asset, at: new Date().toISOString(), by: actor?.name || '', filename, size: req.file.size }, ...cur.versions].slice(0, 15) };
  await s.setSetting('templates', st, actor);
  await s.audit(actor, 'template.upload', 'setting', name, `Uploaded a new ${TEMPLATE_INFO[name]} template (${filename})`);
  res.json({ ok: true, active: asset, unknown: check.unknown });
}));
app.post('/api/templates/:name/activate', auth.requireDeveloper, wrap(async (req, res) => {
  const name = req.params.name; const version = String(req.body?.version || '');
  if (!isTemplate(name)) throw new BadRequest('Unknown template');
  const s = await store(); const st = await templateState(s);
  const cur = st[name] || { active: null, versions: [] };
  if (version !== 'builtin' && !cur.versions.some((v) => v.asset === version)) throw new BadRequest('That version doesn’t exist.');
  st[name] = { ...cur, active: version === 'builtin' ? null : version };
  await s.setSetting('templates', st, await auth.actor(req));
  await s.audit(await auth.actor(req), 'template.activate', 'setting', name, `Switched the ${TEMPLATE_INFO[name]} template to ${version === 'builtin' ? 'the built-in one' : 'an earlier version'}`);
  res.json({ ok: true });
}));

/* ---------- fields and sections developers add to the forms ---------- */
async function getCustomForm() { return (await (await store()).getSetting('customForm')) || emptyCustomForm(); }
app.put('/api/custom-form', auth.requireDeveloper, wrap(async (req, res) => {
  const { form, error } = cleanCustomForm(req.body?.form);
  if (error) throw new BadRequest(error);
  await (await store()).setSetting('customForm', form, await auth.actor(req));
  await (await store()).audit(await auth.actor(req), 'settings.customForm', 'setting', 'customForm', 'Edited the added form fields');
  res.json(form);
}));

/* ---------- history ---------- */
app.get('/api/documents', wrap(async (req, res) => res.json(forViewer(req, await (await store()).listDocuments({
  q: String(req.query.q || '').trim(), includeDev: req.session.role === 'developer',
})))));
app.delete('/api/documents/:id', auth.requireDeveloper, wrap(async (req, res) => {
  const done = await (await store()).deleteDocument(req.params.id, await auth.actor(req));
  if (!done) return res.status(404).json({ error: 'Document not found' });
  res.json({ ok: true });
}));
app.get('/api/documents/:id/file', wrap(async (req, res) => {
  const doc = await (await store()).getDocument(req.params.id);
  if (!doc || (doc.meta.dev && req.session.role !== 'developer')) return res.status(404).json({ error: 'Document not found' });
  if (!doc.buffer) return res.status(410).json({ error: 'The file for this entry is no longer stored' });
  // letters and minutes carry the partner's contact details: Non-ERBD members can only download the ones they made
  if (!canSeeContacts(req) && (doc.meta.pic || '').toLowerCase() !== String((await auth.actor(req)).name || '').toLowerCase())
    return res.status(403).json({ error: 'You don’t have access to contact details, so you can only download the documents you made.', code: 'contacts' });
  sendDocx(res, doc.buffer, doc.meta.filename || 'document.docx');
}));

/* ---------- Settings → Information: entries developers add ---------- */
app.get('/api/info', wrap(async (req, res) => { res.json({ items: (await (await store()).getSetting('infoItems')) || [] }); }));
app.put('/api/info', auth.requireDeveloper, wrap(async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 60).map((x) => ({
    q: String(x?.q || '').trim().slice(0, 160),
    a: (Array.isArray(x?.a) ? x.a : String(x?.a || '').split(/\n+/)).map((l) => String(l).trim().slice(0, 1200)).filter(Boolean).slice(0, 20),
  })).filter((x) => x.q && x.a.length);
  const s = await store(); await s.setSetting('infoItems', items, await auth.actor(req));
  res.json({ items });
}));

/* ---------- Examples members add to the LoA obligation lists (shared) ---------- */
const EXAMPLE_KEYS = ['loa-first', 'loa-second', 'speaker-first', 'speaker-second'];
app.get('/api/examples', wrap(async (req, res) => { res.json({ examples: (await (await store()).getSetting('userExamples')) || {} }); }));
app.post('/api/examples', wrap(async (req, res) => {
  const key = String(req.body?.key || ''); if (!EXAMPLE_KEYS.includes(key)) throw new BadRequest('Unknown example list.');
  const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const id = t(req.body?.id), en = t(req.body?.en);
  if (!id || !en) throw new BadRequest('Write the example in both languages.');
  const s = await store(), all = (await s.getSetting('userExamples')) || {};
  if ((all[key] || []).some((x) => x.id.toLowerCase() === id.toLowerCase())) throw new BadRequest('That example is already there.');
  all[key] = [{ id, en, by: t(req.body?.by).slice(0, 40) || 'someone', at: new Date().toISOString() }, ...(all[key] || [])].slice(0, 60);
  await s.setSetting('userExamples', all, await auth.actor(req));
  res.json({ examples: all });
}));
app.delete('/api/examples/:key/:i', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(), all = (await s.getSetting('userExamples')) || {};
  (all[req.params.key] || []).splice(Number(req.params.i), 1);
  await s.setSetting('userExamples', all, await auth.actor(req));
  res.json({ examples: all });
}));

/* ---------- LoA ---------- */
/** Check an LoA form and fill its template: { buffer, filename, f, monetary } (throws BadRequest). */
async function buildLoa(form, final) {
  const missing = missingLoa(form);
  if (missing.length) throw new BadRequest(`Please fill in ${missing.length} required field(s).`, { missing });
  if (final && !NUMBER_RE.test(String(form.number || '').trim())) {
    throw new BadRequest('Paste the number FGL assigned in the Letter Tracker, e.g. 041/UI/ER/LOA/XII/2026.', { missing: ['number'] });
  }
  const pairMsg = checkLoaPairs(form);
  if (pairMsg) throw new BadRequest(pairMsg);
  const cform = await getCustomForm();
  const monetary = isPaid(form);
  const cMissing = missingCustom(cform, 'loa', form.custom, monetary ? [] : ['money']);
  if (cMissing.length) throw new BadRequest(`Please fill in ${cMissing.length} required field(s).`, { missing: cMissing.map((t) => `custom.${t}`) });
  const s = await store();
  let data;
  try { data = { ...loaData({ ...form, number: final ? form.number : '' }, (await s.getConfig()).signers), ...customData(cform, 'loa', form.custom) }; }
  catch (e) { throw new BadRequest(e.message); }
  const buffer = toBuffer(renderDocx((await templateBytes(s, loaTemplate(form))).bytes, data));
  const f = normalizeLoa(form);
  const filename = loaFilename(f);
  return { buffer, filename, f, monetary };
}
app.post('/api/loa', wrap(async (req, res) => {
  const { form = {}, final = false, user = {} } = req.body || {};
  const { buffer, filename, f, monetary } = await buildLoa(form, final);
  const s = await store();
  // Test runs in development mode don't touch the shared partner database.
  const fromLoa = partnerFromLoaForm(f);
  const purpose = String(form.loaPurpose || '').toLowerCase();
  fromLoa.category = /media/.test(purpose) ? 'media' : /sponsor/.test(purpose) ? 'sponsor' : undefined; // only fills an empty category
  const partnerId = isDevMode(req) || isSpeaker(form) ? null : await s.savePartnerFromLoa(fromLoa, await auth.actor(req), (await getWall()).year);
  await saveAndSend(req, res, buffer, {
    kind: monetary ? 'loa_monetary' : 'loa_non_monetary', status: final ? 'final' : 'draft',
    title: f.partnerName.trim(), number: final ? form.number.trim() : '', purpose: isSpeaker(form) ? `Speaker (${form.speakerPay === 'paid' ? 'Paid' : 'Voluntary'})` : form.loaPurpose, signer: form.signerDept,
    partnerId, dept: user.dept || '', filename, form,
  });
  // every downloaded LoA also goes into the ER Drive folder: the draft as Word, the numbered one as PDF
  if (!isDevMode(req) && (await getSync(s)).scriptUrl) waitUntil(saveLoaToDrive(s, loaDriveOpts({ buffer, filename, form, user, final })).catch(() => {}));
}));
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// LoA drafts become Google Docs in the functional's TEMPLATE folder; numbered LoAs PDFs in the partner's folder
const loaDriveOpts = ({ buffer, filename, form, user, final }) => ({ buffer, filename, form, user, partner: String(form.partnerName || '').trim(),
  stage: final ? 'final' : 'draft', as: final ? 'pdf' : 'gdoc', fallbackAs: final ? 'pdf' : 'docx' });
/** Save the draft in the ER account's Drive and share it by link (for FGL's number request). */
app.post('/api/loa/drive', wrap(async (req, res) => {
  const { form = {}, final = false, user = {} } = req.body || {};
  const { buffer, filename } = await buildLoa(form, !!final);
  const out = await saveLoaToDrive(await store(), loaDriveOpts({ buffer, filename, form, user, final: !!final }));
  if (!out.ok) throw new BadRequest(out.notSetUp ? out.error : `Couldn’t save to Drive: ${out.error}`);
  res.json({ url: out.url, folder: out.folder, where: out.where || '' });
}));
/** A pre-filled link to FGL's Letter Number Request form. */
app.post('/api/loa/number-link', wrap(async (req, res) => {
  const { answers = {}, docLink = '' } = req.body || {};
  const formUrl = (await (await store()).getConfig()).links.numberForm;
  try { res.json(await numberRequestLink(formUrl, { ...answers, __docLink: docLink })); }
  catch (e) { res.json({ url: formUrl, filled: [], skipped: [], error: `Couldn’t read the form (${e.message}). It opens empty.` }); }
}));
/** The latest requests in FGL's Letter Tracker (a public page). */
app.get('/api/letter-tracker/recent', wrap(async (req, res) => {
  let url = (await (await store()).getConfig()).links.letterTracker;
  if (/1z3Rp6a7A3LLA4hSn4nCuxgP383ZbSg_9mOWCOZHm96c|1NcA0dc5kMdxCte47WzwwydDcC-v87P9iLD97b1RP6WI/.test(url || '')) url = LETTER_TRACKER_URL; // older tracker links → the 26.27 spreadsheet anyone can read
  const dept = String(req.query.dept || '').slice(0, 20), tab = LETTER_SHEETS.includes(req.query.tab) ? req.query.tab : 'LoA';
  let direct = '';
  try { return res.json({ items: await recentLetters(url, dept, tab) }); } catch (e) { direct = e.message; }
  // not shared with "anyone with the link": read it through the Google web app (it runs as the ERBD account)
  const s = await store(), cfg = await getSync(s);
  if (cfg?.scriptUrl && /\/spreadsheets\//.test(url || '')) {
    const r = await callScript(s, 'readTab', { sheetUrl: url, tab, maxCols: 12 }, 30000).catch((e) => ({ ok: false, error: e.message }));
    if (r?.ok) return res.json({ items: latestLetters(r.values || [], 5, dept), via: 'script' });
    return res.json({ items: [], error: `the sheet isn’t open to “anyone with the link” (${direct}), and the Google web app couldn’t open it either: ${r?.error || 'no answer'}. Share the tracker with the ERBD Google account, or as “anyone with the link can view”` });
  }
  res.json({ items: [], error: /401|403/.test(direct) ? `${direct}: the sheet isn’t shared as “anyone with the link can view”. Share it that way, or connect the Google web app in Settings so the site reads it with your account` : direct });
}));

/* ---------- ESSM (developers): mode, what a run would do, run now, "same partner?" answers ---------- */
const ESSM_MODES = ['off', 'prepare', 'auto'];
async function essmSettings(s) { return { mode: 'prepare', ...((await s.getSetting('essm')) || {}) }; }
let essmRunning = null;
let essmAgain = false;
async function autoEssm(s) { // after partner changes, in automatic mode (one run at a time; a change during a run runs once more)
  const mode = (await essmSettings(s)).mode;
  if (mode === 'prepare') { try { await syncEssmLinks(s, { push: true }); } catch { /* next change or Refresh */ } return; } // new rows wait for a developer; link changes go right away
  if (mode !== 'auto') return;
  if (essmRunning) { essmAgain = true; return essmRunning; }
  essmRunning = (async () => {
    do { essmAgain = false; await runEssm(s, { write: true }); } while (essmAgain);
  })().finally(() => { essmRunning = null; });
  await essmRunning;
}
app.get('/api/essm', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  res.json({ ...(await essmSettings(s)), status: await s.getSetting('essmStatus'), ...(await runEssm(s, { write: false })) });
}));
app.put('/api/essm/mode', auth.requireDeveloper, wrap(async (req, res) => {
  const mode = String(req.body?.mode || '');
  if (!ESSM_MODES.includes(mode)) throw new BadRequest('Unknown mode');
  const s = await store();
  await s.setSetting('essm', { ...(await essmSettings(s)), mode }, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.essm', 'setting', 'essm', `ESSM filling set to ${mode}`);
  res.json({ mode });
}));
app.post('/api/essm/run', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store();
  if ((await essmSettings(s)).mode === 'off') throw new BadRequest('ESSM filling is off.');
  const only = Array.isArray(req.body?.only) ? req.body.only.map(String) : null;
  const out = await runEssm(s, { write: true, only });
  if (out.written?.length) await s.audit(await auth.actor(req), 'essm.write', 'setting', 'essm', `Filled ${out.written.length} ESSM row(s)`);
  res.json({ ...out, status: await s.getSetting('essmStatus') });
}));
app.post('/api/essm/confirm', auth.requireDeveloper, wrap(async (req, res) => {
  const { partnerId, start, same, as } = req.body || {};
  const out = await confirmEssm(await store(), String(partnerId), String(start), !!same, String(as || ''));
  if (!out) return res.status(404).json({ error: 'Partner not found' });
  res.json({ ok: true });
}));
app.post('/api/essm/relink', auth.requireDeveloper, wrap(async (req, res) => {
  const { partnerId, start, row } = req.body || {};
  const out = await relinkEssm(await store(), String(partnerId), String(start), Number(row));
  if (out.error) throw new BadRequest(out.error);
  res.json(out);
}));
app.get('/api/essm/import', auth.requireDeveloper, wrap(async (req, res) => {
  res.json(await freshPreview(await store()));
}));
app.post('/api/essm/import', auth.requireDeveloper, wrap(async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) throw new BadRequest('Pick the rows to bring in.');
  const s = await store();
  const out = await runImport(s, rows, await auth.actor(req), { year: (await getWall()).year, budgetMs: Number(process.env.IMPORT_BUDGET_MS) || 18000 });
  if (!out.ok) throw new BadRequest(out.error);
  const n = out.added.filter((a) => a.id).length;
  if (n) await s.audit(await auth.actor(req), 'essm.import', 'setting', 'essm', `Brought ${n} partner(s) in from ESSM`);
  waitUntil(scheduleSync(s).catch(() => {}));
  res.json(out);
}));
app.post('/api/essm/forget', auth.requireDeveloper, wrap(async (req, res) => {
  const { partnerId, start } = req.body || {};
  const s = await store();
  if (!(await forgetEssm(s, String(partnerId), String(start)))) return res.status(404).json({ error: 'Partner not found' });
  res.json({ ok: true });
}));

/* ---------- IG content request to MKT (Content Brief + marketing synergy row) ---------- */
// MKT's permission key for urgent IG Feed (under 7 days). Never sent to visitors.
const getMktKey = async (s) => String((await s.getSetting('mktKey')) || DEFAULT_MKT_KEY);
app.get('/api/mkt-key', auth.requireDeveloper, wrap(async (req, res) => res.json({ key: await getMktKey(await store()) })));
app.put('/api/mkt-key', auth.requireDeveloper, wrap(async (req, res) => {
  const key = String(req.body?.key || '').trim();
  if (key.length < 4 || key.length > 40) throw new BadRequest('The permission key must be 4–40 characters.');
  const s = await store();
  await s.setSetting('mktKey', key, await auth.actor(req));
  await s.audit(await auth.actor(req), 'mkt.key', 'setting', 'mktKey', 'Changed MKT’s permission key');
  res.json({ key });
}));
async function getMktMessages() { return { ...DEFAULT_MKT_MESSAGES, ...((await (await store()).getSetting('mktMessages')) || {}) }; }
app.put('/api/mkt-messages', auth.requireDeveloper, wrap(async (req, res) => {
  const { messages, error } = cleanMktMessages(req.body || {});
  if (error) throw new BadRequest(error);
  const s = await store();
  await s.setSetting('mktMessages', messages, await auth.actor(req));
  await s.audit(await auth.actor(req), 'mkt.messages', 'setting', 'mktMessages', 'Changed the MKT message templates');
  res.json(messages);
}));

// IG Story: a posting request in tab 7. IG Feed: the Content Brief (a Google Doc in the brief folder) → tab 6, and its posting request → tab 7.
app.post('/api/content-request', wrap(async (req, res) => {
  const { request: q = {}, user = {}, mode = 'submit' } = req.body || {};
  const today = todayJakarta();
  const { errors, feedNeedsKey } = checkContentRequest(q, today);
  if (errors.length) throw new BadRequest(errors[0], { errors });
  const s = await store();
  if (feedNeedsKey && String(q.mktKey || '').trim() !== await getMktKey(s)) throw new BadRequest('That permission key isn’t right. Ask MKT for this month’s key.');
  const name = String(user.name || '').trim() || 'someone';
  const dept = String(user.dept || 'ER').trim();
  const feed = q.kind === 'feed';
  let brief = null, filename = '';
  if (feed) {
    brief = toBuffer(renderDocx((await templateBytes(s, 'content_brief')).bytes, briefData(q, { pic: name, dept })));
    filename = `[Content Brief] AIESEC in UI x ${safeFilename(String(q.partner || '').trim())}.docx`;
  }
  if (mode === 'download') {
    if (!brief) throw new BadRequest('IG Stories don’t need a Content Brief.');
    res.set({ 'Content-Type': DOCX, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}` });
    return res.send(brief);
  }
  const cfg = await getSync(s);
  let briefUrl = '', design = null;
  if (feed) {
    const folderId = folderIdOf(cfg.briefFolder);
    const saved = await callScript(s, 'saveFile', { name: filename, mimeType: DOCX, base64: brief.toString('base64'), as: 'gdoc', share: 'comment',
      ...(folderId ? { folderId, folder: [] } : { folder: [cfg.driveFolder, 'Content Briefs'] }) }, 60000);
    if (!saved.ok) throw new BadRequest(saved.notSetUp ? saved.error : `Couldn’t save the Content Brief to Drive: ${saved.error}`);
    briefUrl = saved.url;
    design = await addDesignRequest(s, { ...designRow(q, { name, dept, briefUrl }) }, today);
    if (!design.ok) throw new BadRequest(design.error, { briefUrl });
  }
  const out = await addSynergyRequests(s, synergyRows(q, { name, dept, contentUrl: briefUrl }), today);
  if (!out.ok) throw new BadRequest(out.error, { briefUrl });
  const igs = igList(q);
  if (q.partnerId && igs.length) { // remember the partner's Instagram accounts for next time
    const p = await s.getPartner(q.partnerId);
    const had = p?.igAccounts?.length ? p.igAccounts : (p?.igAccount ? [p.igAccount] : []);
    if (p && igs.some((x) => !had.includes(x))) await s.updatePartner(p.id, { ...p, igAccounts: [...new Set([...had, ...igs])] }, null, await auth.actor(req)).catch(() => {});
  }
  const row = synergyRows(q, { name, dept })[0];
  const qty = feed ? row.qty : `${storyPosts(q.story).length}x`;
  const vars = { name, dept, partner: String(q.partner).trim(), qty: `${qty} ${feed ? 'IG Feed' : 'IG Story'}`, when: feed ? row.proposed : storyWhen(q.story),
    section: out.section, rows: out.rows.join(' & '), designRow: design?.row || '', briefUrl, sheetUrl: out.sheetUrl };
  const msgs = await getMktMessages();
  await s.audit(await auth.actor(req), 'content.request', 'partner', q.partnerId || null,
    `Requested ${feed ? 'an IG Feed' : 'an IG Story'} for ${q.partner} (${out.section}, row ${out.rows.join(', ')}${design ? `; brief in row ${design.row}` : ''})`);
  res.json({ ok: true, kind: feed ? 'feed' : 'story', briefUrl, rows: out.rows, section: out.section, sheetUrl: out.sheetUrl, designRow: design?.row || null,
    line: fillMessage(feed ? msgs.feed : msgs.story, { ...vars, tl: msgs.tl }), tl: msgs.tl, tlLine: msgs.tlLine, tlWa: msgs.tlWa || '' });
}));

/* ---------- BC Book: the Infoblasting Tracker ---------- */
app.get('/api/infoblast', wrap(async (req, res) => {
  const ym = /^\d{4}-\d{2}$/.test(String(req.query.month)) ? String(req.query.month) : todayJakarta().slice(0, 7);
  res.json({ ...(await infoblastMonth(await store(), ym)), month: ym, colors: DEPT_COLORS });
}));
app.post('/api/infoblast', wrap(async (req, res) => {
  const { date, time, event, user = {} } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{2}:\d{2}$/.test(String(time))) throw new BadRequest('Pick a slot.');
  const ev = String(event || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!ev) throw new BadRequest('What’s the broadcast about?');
  const dept = String(user.dept || '').trim();
  if (!dept) throw new BadRequest('Set your department in Settings first.');
  // no booking in the past (Jakarta time)
  const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  if (`${date} ${time}` < now) throw new BadRequest('That time has already passed.');
  const s = await store();
  const out = await infoblastBook(s, { date, time, event: ev, name: String(user.name || '').trim().slice(0, 40), dept });
  if (!out.ok) return res.status(out.taken ? 409 : 400).json({ error: out.error });
  await s.audit(await auth.actor(req), 'infoblast.book', 'setting', 'infoblast', `Booked ${date} ${time}: ${out.text}`);
  res.json(out);
}));

/* ---------- Trackers: ExRep, MedApp, Collabs (and press release requests) ---------- */
const DEFAULT_TARGETS = { exrep: { default: 8 }, medapp: { default: 10 }, collab: { default: 5 } };
const getTargets = async (s) => ({ ...DEFAULT_TARGETS, ...((await s.getSetting('trackerTargets')) || {}) });
const targetFor = (t, kind, ym) => Number(t[kind]?.[ym] ?? t[kind]?.default ?? 0);
const thisYm = () => todayJakarta().slice(0, 7);
const ymOf = (iso) => (/^\d{4}-\d{2}/.test(String(iso)) ? String(iso).slice(0, 7) : thisYm());
const mdy = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return y ? `${m}/${d}/${y}` : ''; };
const dmy2 = (iso) => { const [y, m, d] = String(iso).split('-'); return y ? `${d}/${m}/${y.slice(2)}` : ''; };
const LINK_RE = /^https?:\/\/\S+$/;
app.get('/api/trackers/:kind', wrap(async (req, res) => {
  const kind = req.params.kind;
  if (!TRACKERS[kind]) throw new BadRequest('Unknown tracker');
  const ym = /^\d{4}-\d{2}$/.test(String(req.query.month)) ? String(req.query.month) : thisYm();
  const s = await store();
  const out = await trackerMonth(s, kind, ym, ((await s.getSetting('trackerBy')) || {})[kind] || {});
  const t = await getTargets(s);
  res.json({ ...out, ym, target: targetFor(t, kind, ym), board: out.ok ? leaderboard(kind, out.entries) : null });
}));
app.get('/api/trackers/:kind/compare/tabs', wrap(async (req, res) => {
  if (!TRACKERS[req.params.kind]) return res.status(404).json({ error: 'Unknown tracker' });
  res.json(await compareTabs(await store(), req.params.kind));
}));
app.get('/api/trackers/:kind/compare/lc', wrap(async (req, res) => {
  if (!TRACKERS[req.params.kind]) return res.status(404).json({ error: 'Unknown tracker' });
  const ym = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : todayJakarta().slice(0, 7);
  res.json(await compareTab(await store(), req.params.kind, String(req.query.tab || ''), ym, { fresh: req.query.fresh === '1' }));
}));
app.get('/api/trackers/:kind/compare', wrap(async (req, res) => {
  const kind = req.params.kind;
  if (!['exrep', 'medapp'].includes(kind)) throw new BadRequest('Only ExRep and MedApp have other LCs.');
  const ym = /^\d{4}-\d{2}$/.test(String(req.query.month)) ? String(req.query.month) : thisYm();
  res.json(await compareLcs(await store(), kind, ym));
}));
const EXREP_REP = ['Speaking Engagement', 'Non Speaking Engagement'];
const EXREP_ADV = ['Exchange Advocacy', 'Non Exchange Advocacy'];
app.post('/api/trackers/:kind', wrap(async (req, res) => {
  const kind = req.params.kind, f = req.body?.entry || {}, user = req.body?.user || {};
  if (!TRACKERS[kind]) throw new BadRequest('Unknown tracker');
  const t = (k, n = 500) => String(f[k] ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
  const need = (k, label) => { if (!t(k)) throw new BadRequest(`Fill in the ${label}.`); };
  const link = t('link', 800);
  if (!LINK_RE.test(link)) throw new BadRequest('The link must start with https://');
  let values, ym;
  if (kind === 'exrep') {
    need('event', 'event name'); need('date', 'event date'); need('partner', 'partner / organizer'); need('attendees', 'attendees'); need('summary', 'summary');
    if (!EXREP_REP.includes(t('rep'))) throw new BadRequest('Pick the type of representation.');
    if (!EXREP_ADV.includes(t('adv'))) throw new BadRequest('Pick the type of advocacy.');
    ym = ymOf(t('date'));
    values = { event: t('event'), date: mdy(t('date')), partner: t('partner'), attendees: t('attendees'), rep: t('rep'), adv: t('adv'), summary: t('summary', 2000) };
  } else if (kind === 'medapp') {
    need('pic', 'PIC'); need('focus', 'topic focus'); need('detail', 'topic detail'); need('type', 'type of appearance'); need('platform', 'platform'); need('partner', 'partner name'); need('published', 'date published');
    ym = ymOf(t('published'));
    values = { filled: mdy(todayJakarta()), pic: t('pic'), focus: t('focus'), detail: t('detail'), type: t('type'), platform: t('platform'), partner: t('partner'), published: mdy(t('published')) };
  } else {
    need('partner', 'partner'); need('focus', 'support focus'); need('category', 'initiative category'); need('explanation', 'initiative explanation'); need('date', 'execution date');
    ym = ymOf(t('date'));
    values = { partner: t('partner'), group: t('group'), focus: t('focus'), support: t('support'), category: t('category'), explanation: t('explanation', 2000), date: dmy2(t('date')) };
  }
  const s = await store();
  if (isDevMode(req)) return res.json({ ok: true, dev: true, ym });
  const out = await trackerSubmit(s, kind, ym, values, link);
  if (!out.ok) return res.status(out.taken || out.locked ? 409 : 400).json({ error: out.error });
  const by = (await s.getSetting('trackerBy')) || {};
  by[kind] = { ...(by[kind] || {}), [`${ym}:${out.row}`]: String(user.name || '').trim().slice(0, 40) };
  await s.setSetting('trackerBy', by);
  await s.audit(await auth.actor(req), `tracker.${kind}`, 'setting', kind, `${TRACKERS[kind].label}: ${values.event || values.partner} (${user.name || 'someone'})`);
  res.json({ ok: true, ym, row: out.row });
}));
app.put('/api/tracker-targets', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(), cur = await getTargets(s), body = req.body || {};
  for (const kind of ['exrep', 'medapp', 'collab']) for (const [k, v] of Object.entries(body[kind] || {})) {
    if (k !== 'default' && !/^\d{4}-\d{2}$/.test(k)) continue;
    const n = Math.round(Number(v));
    if (v === null || v === '' ) delete cur[kind]?.[k];
    else if (n >= 0 && n <= 999) cur[kind] = { ...cur[kind], [k]: n };
  }
  await s.setSetting('trackerTargets', cur, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.targets', 'setting', 'trackerTargets', 'Changed tracker targets');
  res.json(cur);
}));
app.get('/api/tracker-targets', wrap(async (req, res) => res.json(await getTargets(await store()))));

/* press release requests: media slots (national's or someone's), the release itself, national's tab */
const DEFAULT_PR_CONTACT = { name: 'Kikur', line: 'rizkykurniawansaputra.', message: 'Hi Kak {name}! 👋 It’s {me} from AIESEC in UI ({dept}). I’d like to request a {type} slot on {media}, needed by {deadline}. The draft is here: {link} (editor access is on). Could you please check it? Thank you so much, Kak! 🙏' };
const DEFAULT_SLOTS = [{ id: 'gnfi', media: 'GNFI', type: 'Press Release', national: true, note: 'National media partner (AIDN)', picName: '', picLine: '', createdBy: 'national' }];
const getSlots = async (s) => (await s.getSetting('prSlots')) || DEFAULT_SLOTS;
// how often a slot can be used: unlimited, N a month, or N in total
const cleanQuota = (q = {}) => { const kind = ['unlimited', 'month', 'total'].includes(q.kind) ? q.kind : 'unlimited'; const n = Math.max(1, Math.min(99, Math.round(Number(q.n) || 1))); return kind === 'unlimited' ? { kind } : { kind, n }; };
const slotUse = (used, slot, ym) => (used || []).filter((u) => u.slotId === slot.id && (slot.quota?.kind !== 'month' || u.ym === ym)).length;
const slotsWithUse = async (s) => { const used = (await s.getSetting('prUsed')) || []; const ym = todayJakarta().slice(0, 7);
  return (await getSlots(s)).map((x) => ({ ...x, quota: x.quota || { kind: 'unlimited' }, used: slotUse(used, x, ym), full: x.quota && x.quota.kind !== 'unlimited' && slotUse(used, x, ym) >= x.quota.n })); };
const getPrContact = async (s) => ({ ...DEFAULT_PR_CONTACT, ...((await s.getSetting('prContact')) || {}) });
// who changed the media slots, newest first (shown under the slots, like a partner's changes)
async function logSlot(s, req, by, text) {
  const log = (await s.getSetting('prSlotLog')) || [];
  log.unshift({ at: new Date().toISOString(), by: String(by || '').trim().slice(0, 40) || 'someone', dev: req.session?.role === 'developer', text: String(text).slice(0, 200) });
  await s.setSetting('prSlotLog', log.slice(0, 50), await auth.actor(req));
}
app.get('/api/press-release/slots', wrap(async (req, res) => { const s = await store(); res.json({ slots: await slotsWithUse(s), contact: await getPrContact(s), log: (await s.getSetting('prSlotLog')) || [] }); }));
// a slot's logo: anyone can set or change it
app.put('/api/press-release/slots/:id/logo', upload.single('file'), wrap(async (req, res) => {
  const s = await store(), slots = await getSlots(s), slot = slots.find((x) => x.id === req.params.id);
  if (!slot) return res.status(404).json({ error: 'Not found' });
  const f = req.file;
  if (!f || !/^image\/(png|jpeg|webp)$/.test(f.mimetype) || f.size > 1.5e6) throw new BadRequest("Use a PNG, JPG or WebP under 1.5 MB.");
  await s.setAsset(`prslot-${slot.id}`, { mime: f.mimetype, bytes: f.buffer }, await auth.actor(req));
  await s.setSetting('prSlots', slots.map((x) => (x.id === slot.id ? { ...x, logoV: (x.logoV || 0) + 1 } : x)), await auth.actor(req));
  await logSlot(s, req, req.query.by, `${slot.logoV ? 'Changed' : 'Added'} the logo of ${slot.media}`);
  res.json({ ok: true });
}));
app.get('/api/press-release/slots/:id/logo', wrap(async (req, res) => {
  const a = await (await store()).getAsset(`prslot-${req.params.id}`);
  if (!a) return res.status(404).end();
  res.setHeader('Content-Type', a.mime || 'image/png'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.send(a.bytes);
}));
app.post('/api/press-release/slots', wrap(async (req, res) => {
  const b = req.body || {}, u = b.user || {};
  const t = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
  const national = !!b.national && req.session?.role === 'developer';
  if (!t(b.media)) throw new BadRequest('Name the media.');
  if (!national && (!t(u.name) || !t(b.picLine))) throw new BadRequest('Your name and LINE ID are needed: requesters contact you.');
  const s = await store(), slots = await getSlots(s);
  if (slots.length >= 60) throw new BadRequest('That’s a lot of slots. Remove old ones first.');
  const slot = { id: Math.random().toString(36).slice(2, 9), media: t(b.media), type: ['Press Release', 'Article'].includes(b.type) ? b.type : 'Press Release',
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(b.deadline)) ? b.deadline : '', note: t(b.note, 300), national, quota: cleanQuota(b.quota),
    picName: national ? '' : t(u.name, 40), picLine: national ? '' : t(b.picLine, 40), picWa: national ? '' : t(b.picWa, 20).replace(/[^\d+]/g, ''), createdBy: t(u.name, 40) || 'developer', at: new Date().toISOString() };
  await s.setSetting('prSlots', [...slots, slot], await auth.actor(req));
  await logSlot(s, req, u.name, `Added the ${slot.media} slot${national ? ' (national)' : ''}`);
  res.json(slot);
}));
// anyone can edit a slot's details (only developers can make or unmake a national slot)
app.put('/api/press-release/slots/:id', wrap(async (req, res) => {
  const b = req.body || {}, u = b.user || {};
  const t = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
  const s = await store(), slots = await getSlots(s), slot = slots.find((x) => x.id === req.params.id);
  if (!slot) return res.status(404).json({ error: 'Not found' });
  if (!t(b.media)) throw new BadRequest('Name the media.');
  const national = req.session?.role === 'developer' ? !!b.national : !!slot.national;
  const next = { ...slot, media: t(b.media), type: ['Press Release', 'Article'].includes(b.type) ? b.type : slot.type,
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(b.deadline)) ? b.deadline : '', note: t(b.note, 300), national, quota: cleanQuota(b.quota),
    picName: national ? '' : (t(b.picName, 40) || slot.picName), picLine: national ? '' : (t(b.picLine, 40) || slot.picLine), picWa: national ? '' : t(b.picWa ?? slot.picWa, 20).replace(/[^\d+]/g, '') };
  if (!national && !next.picLine) throw new BadRequest('The PIC’s LINE ID is needed: requesters contact them.');
  const changed = ['media', 'type', 'deadline', 'note', 'national', 'picName', 'picLine'].filter((k) => String(next[k] ?? '') !== String(slot[k] ?? ''))
    .concat(JSON.stringify(next.quota) !== JSON.stringify(slot.quota) ? ['quota'] : []);
  await s.setSetting('prSlots', slots.map((x) => (x.id === slot.id ? next : x)), await auth.actor(req));
  if (changed.length) await logSlot(s, req, u.name, `Edited ${next.media} (${changed.map((k) => ({ media: 'name', deadline: 'until', picName: 'PIC', picLine: 'LINE', quota: 'how often' }[k] || k)).join(', ')})`);
  res.json(next);
}));
app.delete('/api/press-release/slots/:id', wrap(async (req, res) => {
  const s = await store(), slots = await getSlots(s), slot = slots.find((x) => x.id === req.params.id);
  if (!slot) return res.status(404).json({ error: 'Not found' });
  const me = String(req.query.by || '').trim().toLowerCase();
  if (req.session?.role !== 'developer' && (slot.national || slot.createdBy.toLowerCase() !== me)) throw new BadRequest('Only the slot’s PIC or a developer can remove it.');
  await s.setSetting('prSlots', slots.filter((x) => x.id !== slot.id), await auth.actor(req));
  await logSlot(s, req, req.query.by, `Removed the ${slot.media} slot`);
  res.json({ ok: true });
}));
app.put('/api/press-release/contact', auth.requireDeveloper, wrap(async (req, res) => {
  const b = req.body || {}, t = (v, n) => String(v ?? '').replace(/[\u0000-\u0008]+/g, '').trim().slice(0, n);
  const c = { name: t(b.name, 40) || DEFAULT_PR_CONTACT.name, line: t(b.line, 40), wa: t(b.wa, 20).replace(/[^\d+]/g, ''), message: t(b.message, 1500) || DEFAULT_PR_CONTACT.message };
  await (await store()).setSetting('prContact', c, await auth.actor(req));
  res.json(c);
}));
// ExRep / MedApp proof photo → the proof folder in Drive (by month), viewable by anyone with the link
const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
app.post('/api/proof', upload.single('file'), wrap(async (req, res) => {
  const f = req.file; if (!f) throw new BadRequest('Drop a photo.');
  if (!IMG_TYPES[f.mimetype]) throw new BadRequest('Use a JPG, PNG or WebP photo.');
  const s = await store(), cfg = await getSync(s);
  if (!cfg?.scriptUrl) throw new BadRequest('Google isn’t connected yet (Settings → Google connection). Paste a link instead.');
  const folderId = folderIdOf(cfg.proofFolder || GOOGLE_DEFAULTS.proofFolder);
  const kind = req.body?.kind === 'medapp' ? 'MedApp' : req.body?.kind === 'collab' ? 'Collabs' : 'ExRep';
  const who = String(req.body?.by || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 30) || 'member';
  const title = String(req.body?.title || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60);
  const day = todayJakarta();
  const name = `${kind} ${day} ${title || 'proof'} (${who}).${IMG_TYPES[f.mimetype]}`;
  const saved = await callScript(s, 'saveFile', { name, mimeType: f.mimetype, base64: f.buffer.toString('base64'), share: 'view', folderId, folder: [`${kind} ${day.slice(0, 7)}`] }, 60000);
  if (!saved?.ok) throw new BadRequest(saved?.error || 'Couldn’t save the photo in Drive.');
  res.json({ url: saved.url, id: saved.id });
}));

/* ---------- after a partnership (v1.42): speakers, survey scores, SnD & finished partners ---------- */
const PDF_TYPES = { 'application/pdf': 'pdf' };
const fileIdOf = (url) => (String(url || '').match(/\/(?:file|document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{20,})/) || String(url || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || [])[1] || '';
const safeName = (v, n = 60) => String(v || '').replace(/[^\p{L}\p{N} .&()_-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// what everyone needs: survey links, message templates, this quarter's newsletter
app.get('/api/postexp/config', wrap(async (req, res) => {
  const px = await getPostexp(await store()); const q = newsletterQuarter(px);
  res.json({ links: px.links, templates: px.templates, quarter: q, newsletter: px.newsletters[q.key] || null, sndTypes: SND_TYPES });
}));
app.get('/api/postexp/settings', auth.requireDeveloper, wrap(async (req, res) => { const px = await getPostexp(await store()); res.json({ ...px, quarter: newsletterQuarter(px), calendarQuarter: quarterOf() }); }));
app.put('/api/postexp/settings', auth.requireDeveloper, wrap(async (req, res) => {
  const s = await store(); const old = (await s.getSetting('postexp')) || {};
  const out = cleanPostexp(req.body || {}, old); if (out.error) throw new BadRequest(out.error);
  await s.setSetting('postexp', out, await auth.actor(req)); dropPostexpCache();
  await s.audit(await auth.actor(req), 'settings.postexp', 'setting', 'postexp', 'Changed the post-experience settings (survey links, tabs, folders or messages)');
  res.json(await getPostexp(s));
}));
// a quarter's newsletter (Feb–Apr, May–Jul, Aug–Oct, Nov–Jan): a PDF saved in Drive, or a link
app.post('/api/postexp/newsletter', auth.requireDeveloper, upload.single('file'), wrap(async (req, res) => {
  const s = await store(); const px = await getPostexp(s); const cfg = await getSync(s);
  const key = /^\d{4}-Q[1-4]$/.test(String(req.body?.quarter || '')) ? req.body.quarter : quarterOf().key;
  let url = String(req.body?.url || '').trim(), name = '';
  if (req.file) {
    if (!PDF_TYPES[req.file.mimetype]) throw new BadRequest('The newsletter must be a PDF.');
    name = `Newsletter ${key}.pdf`;
    const saved = await callScript(s, 'saveFile', { name, mimeType: 'application/pdf', base64: req.file.buffer.toString('base64'), share: 'view',
      ...(folderIdOf(px.sndFolder) ? { folderId: folderIdOf(px.sndFolder), folder: ['Newsletters'] } : { folder: [cfg.driveFolder || 'ERBD Site', 'Newsletters'] }) }, 60000);
    if (!saved?.ok) throw new BadRequest(saved?.error || 'Couldn’t save the newsletter in Drive.');
    url = saved.url;
  } else if (!/^https:\/\/\S+$/.test(url)) throw new BadRequest('Drop the newsletter PDF or paste its link.');
  const old = (await s.getSetting('postexp')) || {};
  await s.setSetting('postexp', { ...old, newsletters: { ...(old.newsletters || {}), [key]: { url, name, at: new Date().toISOString(), by: (await auth.actor(req)).name } } }, await auth.actor(req));
  await s.audit(await auth.actor(req), 'settings.newsletter', 'setting', key, `Uploaded the ${key} newsletter`);
  res.json({ ok: true, key, url });
}));
// speakers: ESSM's Speakers Database joined with the ones added here
app.get('/api/speakers', wrap(async (req, res) => res.json(forViewer(req, await listSpeakers(await store(), req.query.refresh === '1')))));
app.post('/api/speakers', wrap(async (req, res) => {
  const { f, error } = cleanSpeaker(req.body || {}); if (error) throw new BadRequest(error);
  const s = await store(); const who = (await auth.actor(req)).name || String(req.body?.by || '').slice(0, 40);
  const out = await addSpeaker(s, f, who);
  if (!out.ok) return res.status(400).json(out);
  await s.audit(await auth.actor(req), 'speaker.add', 'speaker', out.speaker.id, `Added speaker ${f.name} (${f.event}) to ESSM’s Speakers Database, row ${out.row}`);
  res.json(forViewer(req, out));
}));
app.put('/api/speakers/:id', wrap(async (req, res) => {
  const { f, error } = cleanSpeaker(req.body || {}); if (error) throw new BadRequest(error);
  const s = await store(); const who = (await auth.actor(req)).name;
  if (!canSeeContacts(req)) { f.whatsapp = ''; f.email = ''; } // empty = keep what's there
  const out = await updateSpeaker(s, String(req.params.id).slice(0, 60), f, String(req.body?.oldName || '').slice(0, 200), who);
  if (!out.ok) return res.status(400).json(out);
  await s.audit(await auth.actor(req), 'speaker.edit', 'speaker', out.speaker.id, `Edited speaker ${f.name}${out.row ? ` (ESSM row ${out.row})` : ''}`);
  res.json(forViewer(req, out));
}));
// a speaker's MoM briefing or speaker LoA: PDF only, in the speaker files folder (Drive only, ESSM doesn't ask for it)
app.post('/api/postexp/pdf', upload.single('file'), wrap(async (req, res) => {
  const f = req.file; if (!f) throw new BadRequest('Drop a PDF.');
  if (!PDF_TYPES[f.mimetype]) throw new BadRequest('Only PDF files.');
  const s = await store(); const px = await getPostexp(s); const cfg = await getSync(s);
  if (!cfg.scriptUrl) throw new BadRequest('Google isn’t connected yet. Paste a link instead.');
  const who = safeName(req.body?.name) || 'Speaker'; const what = req.body?.which === 'loa' ? 'LoA Speaker' : 'MoM Speaker Briefing';
  const id = folderIdOf(px.speakerFolder);
  const saved = await callScript(s, 'saveFile', { name: `[${what}] ${who}.pdf`, mimeType: 'application/pdf', base64: f.buffer.toString('base64'), share: 'view',
    ...(id ? { folderId: id, folder: [who] } : { folder: [cfg.driveFolder || 'ERBD Site', 'Speakers', who] }) }, 60000);
  if (!saved?.ok) throw new BadRequest(saved?.error || 'Couldn’t save the PDF in Drive.');
  res.json({ url: saved.url });
}));
// survey scores for partners and speakers, and the answers to check
app.get('/api/postexp/scores', wrap(async (req, res) => {
  const s = await store(); const fresh = req.query.refresh === '1';
  const partnersList = await s.listPartners({ q: '' });
  const sp = await listSpeakers(s, fresh);
  res.json(await surveyScores(s, partnersList, sp.speakers, fresh));
}));
// "is this survey answer from X?": anyone answers once; a developer can change it
app.post('/api/postexp/link', wrap(async (req, res) => {
  const s = await store(); const key = String(req.body?.key || '').slice(0, 200);
  if (!/^(partner|speaker):/.test(key)) throw new BadRequest('Unknown answer.');
  const to = String(req.body?.to || '').slice(0, 80);
  const links = (await s.getSetting('npsLinks')) || {};
  const dev = (await auth.actor(req)).role === 'developer';
  if (links[key] && !dev) return res.status(409).json({ error: `${links[key].by || 'Someone'} already answered this. A developer can change it.` });
  const by = (await auth.actor(req)).name || 'someone';
  await s.setSetting('npsLinks', { ...links, [key]: { to, by, at: new Date().toISOString() } }, null);
  await s.audit(await auth.actor(req), 'nps.link', 'survey', key, to ? `Said the survey answer “${key.split(':').slice(1).join(':')}” is from ${String(req.body?.toName || to).slice(0, 80)}` : `Said the survey answer “${key.split(':').slice(1).join(':')}” isn’t that ${key.startsWith('speaker') ? 'speaker' : 'partner'}`);
  res.json({ ok: true });
}));
app.get('/api/postexp/links', auth.requireDeveloper, wrap(async (req, res) => res.json((await (await store()).getSetting('npsLinks')) || {})));
// SnD & finished partners: the month's rows in ESSM's ER / BD 1.2 tabs
app.get('/api/snd', wrap(async (req, res) => {
  const ym = /^\d{4}-\d{2}$/.test(String(req.query.month)) ? String(req.query.month) : todayJakarta().slice(0, 7);
  const s = await store(); const out = await sndMonth(s, ym, req.query.refresh === '1');
  // newsletter / survey proofs live on the site (ESSM has no column for them)
  const proofs = (await s.getSetting('postProofs')) || {};
  for (const it of out.items || []) { const p = proofs[postKey(it)]; if (p) { it.newsletterProof = p.newsletter || ''; it.ppsProof = p.pps || ''; } }
  res.json(out);
}));
const postKey = (it) => `${it.tab === 'bd' ? 'bd' : 'er'}:${String(it.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
const proofUrl = (v) => { const u = String(v || '').trim().slice(0, 500); return /^https?:\/\/\S+$/.test(u) ? u : ''; };
app.post('/api/snd', wrap(async (req, res) => {
  const s = await store(); const out = await saveSnd(s, req.body || {});
  if (!out.ok) return res.status(400).json(out);
  if ('newsletterProof' in (req.body || {}) || 'ppsProof' in (req.body || {})) {
    const proofs = (await s.getSetting('postProofs')) || {}; const k = postKey(req.body);
    const next = { newsletter: proofUrl(req.body.newsletterProof), pps: proofUrl(req.body.ppsProof), at: new Date().toISOString() };
    if (next.newsletter || next.pps) proofs[k] = next; else delete proofs[k];
    await s.setSetting('postProofs', proofs, null);
  }
  await s.audit(await auth.actor(req), 'snd.send', 'partner', String(req.body?.name || '').slice(0, 80), `Sent ${String(req.body?.name || '').slice(0, 80)}’s SnD / post-experience to ESSM (${req.body?.tab === 'bd' ? 'BD' : 'ER'} 1.2, row ${Number(req.body?.row)})`);
  // newsletter + survey done → a Market Research partner still on "Drafting contract" becomes "Partnered" (in case nobody updated it)
  out.partnered = req.body?.checks?.newsletter && req.body?.checks?.pps ? await autoPartnered(s, req.body).catch(() => []) : [];
  res.json(out);
}));
const SYSTEM_ACTOR = { id: null, name: 'SnD & Finished', role: 'system' };
async function autoPartnered(s, b) {
  const list = (await s.getSetting('mrIndex')) || [];
  let pid = String(b.partnerId || '');
  if (!pid) { const m = bestMatch(String(b.name || ''), await s.listPartners({})); if (m.verdict === 'same') pid = m.item.id; }
  const hits = list.filter((e) => e.status === 'securing' && !e.archived && ((pid && e.pardatId === pid) || bestMatch(String(b.name || ''), [e]).verdict === 'same'));
  if (!hits.length) return [];
  const at = new Date().toISOString();
  for (const e of hits) {
    e.status = 'partnered'; e.statusAt = at; e.statusBy = 'SnD & Finished'; e.updatedAt = at;
    const pg = await s.getSetting(`mr:${e.id}`);
    if (pg) { (pg.statusLog ||= []).unshift({ kind: 'status', status: 'partnered', by: 'SnD & Finished', dept: '', at, note: 'Newsletter and post-partnership survey done, so marked Partnered' }); await s.setSetting(`mr:${e.id}`, pg, null); }
  }
  await s.setSetting('mrIndex', list, null);
  await s.audit(SYSTEM_ACTOR, 'mr.status', 'mr', hits.map((e) => e.id).join(','), `Marked ${hits.map((e) => e.name).join(', ')} Partnered (newsletter and survey done)`).catch(() => {});
  return hits.map((e) => e.name);
}
// SnD proof: in the partner's own folder (next to their contract), else the SnD folder; photo or PDF
app.post('/api/snd/proof', upload.single('file'), wrap(async (req, res) => {
  const f = req.file; if (!f) throw new BadRequest('Drop a photo or PDF.');
  const ext = IMG_TYPES[f.mimetype] || PDF_TYPES[f.mimetype]; if (!ext) throw new BadRequest('Use a photo (JPG, PNG, WebP) or a PDF.');
  const s = await store(); const px = await getPostexp(s); const cfg = await getSync(s);
  if (!cfg.scriptUrl) throw new BadRequest('Google isn’t connected yet. Paste a link instead.');
  const partner = safeName(req.body?.partner) || 'Partner'; const label = safeName(req.body?.label, 40) || 'SnD';
  // SnD proofs go in "SnD"; the newsletter and survey screenshots in "Post-partnership", both in the partner's folder
  const sub = req.body?.kind === 'post' ? 'Post-partnership' : 'SnD';
  const p = req.body?.partnerId ? await s.getPartner(String(req.body.partnerId)).catch(() => null) : null;
  const near = fileIdOf(p?.contractLink);
  const id = folderIdOf(px.sndFolder);
  const name = `[${label}] ${partner} ${todayJakarta()}.${ext}`;
  const saved = await callScript(s, 'saveFile', { name, mimeType: f.mimetype, base64: f.buffer.toString('base64'), share: 'view', folder: [sub],
    ...(near ? { nextTo: near } : {}), ...(id ? { folderId: id, fallbackFolder: [`AIESEC in UI x ${partner}`, sub] } : { fallbackFolder: [cfg.driveFolder || 'ERBD Site', 'SnD', partner, ...(sub === 'SnD' ? [] : [sub])] }) }, 60000);
  if (!saved?.ok) throw new BadRequest(saved?.error || 'Couldn’t save the proof in Drive.');
  res.json({ url: saved.url, folder: saved.folder || '' });
}));

app.get('/api/press-release/requests', wrap(async (req, res) => res.json(await prRequests(await store()))));
app.post('/api/press-release', upload.array('images', 4), wrap(async (req, res) => {
  let body;
  try { body = req.is('multipart/form-data') ? JSON.parse(req.body.payload || '{}') : req.body || {}; } catch { throw new BadRequest('Invalid payload'); }
  const { release: f = {}, slotId, deadline = '', email = '', user = {}, mode = 'send', captions = [] } = body;
  const images = (req.files || []).map((file, i) => {
    const ext = EXT[file.mimetype];
    if (!ext) throw new BadRequest('Photos must be JPG or PNG.');
    const { width, height } = imageSize(file.buffer);
    return { bytes: file.buffer, ext, w: width, h: height, caption: String(captions[i] || '').slice(0, 200) };
  });
  const s = await store();
  const slot = (await slotsWithUse(s)).find((x) => x.id === slotId);
  f.national = slot ? !!slot.national : true; // national's format (Deskripsi Singkat, Tentang Kami …) only for national slots
  const { errors, warnings } = checkRelease(f);
  if (errors.length && mode !== 'preview') throw new BadRequest(errors[0], { errors });
  const buffer = buildRelease((await templateBytes(s, 'kopsurat')).bytes, f, images);
  if (mode === 'preview') { res.setHeader('Content-Type', DOCX); return res.send(buffer); }
  const filename = `[${f.type === 'Article' ? 'Article' : 'Press Release'}] ${safeFilename(String(f.title).trim()).slice(0, 120)}.docx`;
  if (mode === 'download') { res.setHeader('Content-Type', DOCX); res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`); return res.send(buffer); }
  if (!slot) throw new BadRequest('Pick a media slot.');
  if (slot.full) throw new BadRequest(`The ${slot.media} slot is used up${slot.quota.kind === 'month' ? ' this month' : ''}. Pick another one.`);
  if (!/^\S+@\S+\.\S+$/.test(String(email))) throw new BadRequest('Give your email (national shares the doc with it).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(deadline))) throw new BadRequest('Give the request deadline.');
  if (isDevMode(req)) return res.json({ ok: true, dev: true, warnings });
  const cfg = await getSync(s);
  const saved = await callScript(s, 'saveFile', { name: filename, mimeType: DOCX, base64: buffer.toString('base64'), as: 'gdoc', share: 'edit', folder: [cfg.driveFolder, 'Press Releases'] }, 60000);
  if (!saved.ok) throw new BadRequest(saved.notSetUp ? saved.error : `Couldn’t save to Drive: ${saved.error}`);
  const longDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  let tracker = null;
  if (slot.national) {
    tracker = await addPrRequest(s, { date: longDate(todayJakarta()), deadline: longDate(deadline), type: slot.type, platform: slot.media, email, lc: 'AIESEC in UI', docUrl: saved.url });
  }
  const contact = await getPrContact(s);
  const to = slot.national ? { name: contact.name, line: contact.line, wa: contact.wa || '' } : { name: slot.picName, line: slot.picLine, wa: slot.picWa || '' };
  const message = contact.message.replace(/\{(\w+)\}/g, (m, k) => ({ name: to.name, me: user.name || '', dept: user.dept || 'ER', type: slot.type, media: slot.media,
    deadline: longDate(deadline), link: saved.url, title: f.title }[k] ?? m));
  await s.setSetting('prUsed', [...((await s.getSetting('prUsed')) || []).slice(-500), { slotId: slot.id, ym: todayJakarta().slice(0, 7), by: user.name || '', at: new Date().toISOString() }]);
  await s.audit(await auth.actor(req), 'pr.request', 'setting', 'pr', `${slot.type} on ${slot.media}: ${f.title} (${user.name || 'someone'})`);
  res.json({ ok: true, docUrl: saved.url, warnings, to, message, tracker });
}));

/* ---------- blog article requests (AIESEC blog): a Google Doc in the SEO guideline's shape, and a message to the day's PIC ---------- */
const getBlogCfg = async (s) => { const c = (await s.getSetting('blogPics')) || {}; return { pics: Array.isArray(c.pics) && c.pics.length ? c.pics : DEFAULT_BLOG_PICS, message: c.message || DEFAULT_BLOG_MESSAGE }; };
app.get('/api/blog/config', wrap(async (req, res) => { const c = await getBlogCfg(await store()); res.json({ ...c, onDuty: onDuty(c.pics, todayJakarta()), today: todayJakarta() }); }));
app.put('/api/blog/config', auth.requireDeveloper, wrap(async (req, res) => {
  const pics = (Array.isArray(req.body?.pics) ? req.body.pics : []).slice(0, 10).map(cleanPic).filter((p) => p.name);
  if (!pics.length) throw new BadRequest('Add at least one blog PIC.');
  const message = String(req.body?.message || '').trim().slice(0, 1500) || DEFAULT_BLOG_MESSAGE;
  await (await store()).setSetting('blogPics', { pics, message }, await auth.actor(req));
  res.json({ pics, message });
}));
app.get('/api/blog/requests', wrap(async (req, res) => res.json({ items: ((await (await store()).getSetting('blogRequests')) || []).slice().reverse().slice(0, 50) })));
app.post('/api/blog', multiUpload.array('images', 9), wrap(async (req, res) => {
  let body;
  try { body = JSON.parse(req.body.payload || '{}'); } catch { throw new BadRequest('Invalid payload'); }
  const { article: a = {}, user = {} } = body;
  for (const f of req.files || []) if (!EXT[f.mimetype]) throw new BadRequest('Photos must be JPG or PNG.');
  const { errors, warnings } = checkBlog(a, (req.files || []).length);
  if (errors.length) throw new BadRequest(errors[0], { errors });
  if (isDevMode(req)) return res.json({ ok: true, dev: true, warnings });
  const s = await store(); const cfg = await getSync(s);
  if (!cfg?.scriptUrl) throw new BadRequest('Google isn’t connected yet (Settings → Google connection).');
  const title = safeFilename(String(a.title).trim()).slice(0, 100);
  const folder = [cfg.driveFolder, 'Blog Articles', title];
  // the photos go to Drive first (viewable by link), so the doc can show them and the PIC can download them
  const urls = [];
  const names = [a.cover ? 'cover' : null, ...(a.blocks || []).filter((b) => b.t === 'img').map((_, i) => `photo ${i + 1}`)].filter(Boolean);
  for (const [i, f] of (req.files || []).entries()) {
    const up = await callScript(s, 'saveFile', { name: `${title} - ${names[i] || `photo ${i}`}.${EXT[f.mimetype] === 'jpeg' ? 'jpg' : 'png'}`, mimeType: f.mimetype, base64: f.buffer.toString('base64'), share: 'view', folder }, 60000);
    if (!up.ok) throw new BadRequest(up.notSetUp ? up.error : `Couldn’t save a photo to Drive: ${up.error}`);
    urls.push(`https://drive.google.com/thumbnail?id=${up.id}&sz=w1600`);
  }
  const at = (i) => urls[a.cover ? i : i - 1] || '';
  const html = blogHtml(a, at);
  const saved = await callScript(s, 'saveFile', { name: `[Blog] ${title}`, mimeType: 'text/html', base64: Buffer.from(html).toString('base64'), as: 'gdoc', share: 'edit', folder }, 60000);
  if (!saved.ok) throw new BadRequest(saved.notSetUp ? saved.error : `Couldn’t save to Drive: ${saved.error}`);
  const c = await getBlogCfg(s); const pic = onDuty(c.pics, todayJakarta()) || {};
  const message = c.message.replace(/\{(\w+)\}/g, (m, k) => ({ name: (pic.name || '').split(' ')[0], me: user.name || '', dept: user.dept || 'ER', title: a.title, link: saved.url }[k] ?? m));
  await s.setSetting('blogRequests', [...((await s.getSetting('blogRequests')) || []).slice(-300), { title: a.title, by: user.name || '', dept: user.dept || '', pic: pic.name || '', docUrl: saved.url, at: new Date().toISOString() }]);
  await s.audit(await auth.actor(req), 'blog.request', 'setting', 'blog', `${a.title} (${user.name || 'someone'})`);
  res.json({ ok: true, docUrl: saved.url, warnings, to: { name: pic.name || '', line: pic.line || '', wa: pic.wa || '', day: pic.day, later: !!pic.later, hours: pic.from ? `${pic.from}–${pic.to}` : '' }, message });
}));

/* ---------- custom request sections (MKT Request, MedApp): anyone adds a kind of request with their own fields ---------- */
const getSections = async (s) => (await s.getSetting('customSections')) || [];
app.get('/api/sections', wrap(async (req, res) => {
  const s = await store(); const area = String(req.query.area || '');
  const reqs = ((await s.getSetting('sectionRequests')) || []).filter((r) => !area || r.area === area).slice(-60).reverse();
  res.json({ items: (await getSections(s)).filter((x) => !area || x.area === area), requests: reqs });
}));
app.post('/api/sections', wrap(async (req, res) => {
  const s = await store(); const x = cleanSection({ ...req.body?.section, id: '' }); const err = sectionError(x); if (err) throw new BadRequest(err);
  const list = await getSections(s);
  if (list.some((y) => y.area === x.area && y.name.toLowerCase() === x.name.toLowerCase())) throw new BadRequest(`There’s already a “${x.name}” section.`);
  const u = req.body?.user || {}; const item = { ...x, createdBy: String(u.name || '').slice(0, 40), at: new Date().toISOString() };
  await s.setSetting('customSections', [...list, item].slice(-60), await auth.actor(req));
  res.json({ item, items: [...list, item].filter((y) => y.area === x.area) });
}));
app.put('/api/sections/:id', wrap(async (req, res) => {
  const s = await store(); const list = await getSections(s); const i = list.findIndex((y) => y.id === req.params.id);
  if (i < 0) throw new BadRequest('That section is gone.');
  const x = cleanSection({ ...req.body?.section, id: list[i].id, area: list[i].area }); const err = sectionError(x); if (err) throw new BadRequest(err);
  list[i] = { ...list[i], ...x, editedBy: String(req.body?.user?.name || '').slice(0, 40) };
  await s.setSetting('customSections', list, await auth.actor(req));
  res.json({ item: list[i], items: list.filter((y) => y.area === x.area) });
}));
app.delete('/api/sections/:id', wrap(async (req, res) => {
  const s = await store(); const list = await getSections(s); const x = list.find((y) => y.id === req.params.id);
  if (!x) return res.json({ ok: true });
  const me = String(req.query.by || '').trim().toLowerCase();
  if (req.session?.role !== 'developer' && x.createdBy.toLowerCase() !== me) throw new BadRequest('Only whoever made this section or a developer can remove it.');
  await s.setSetting('customSections', list.filter((y) => y.id !== x.id), await auth.actor(req));
  res.json({ ok: true, items: list.filter((y) => y.id !== x.id && y.area === x.area) });
}));
app.post('/api/sections/:id/submit', multiUpload.any(), wrap(async (req, res) => {
  let body;
  try { body = JSON.parse(req.body.payload || '{}'); } catch { throw new BadRequest('Invalid payload'); }
  const s = await store(); const sec = (await getSections(s)).find((y) => y.id === req.params.id);
  if (!sec) throw new BadRequest('That section is gone.');
  const values = body.values || {}; const user = body.user || {};
  const byField = {};
  for (const f of req.files || []) { const fid = String(f.fieldname).replace(/^f_/, ''); (byField[fid] ||= []).push(f); }
  for (const f of sec.fields) if (f.type === 'image' && (byField[f.id] || []).some((x) => !/^image\//.test(x.mimetype))) throw new BadRequest(`“${f.label}” takes pictures only.`);
  const miss = sectionMissing(sec, values, Object.fromEntries(Object.entries(byField).map(([k, v]) => [k, v.map((x) => x.originalname)])));
  if (miss.length) throw new BadRequest(`Fill in ${miss.join(', ')}.`, { missing: miss });
  if (isDevMode(req)) return res.json({ ok: true, dev: true });
  const cfg = await getSync(s);
  if (!cfg?.scriptUrl) throw new BadRequest('Google isn’t connected yet (Settings → Google connection).');
  const day = todayJakarta();
  const title = safeFilename(String(values[sec.fields.find((f) => f.type === 'text')?.id] || '').trim()).slice(0, 60);
  const docName = `[${sec.name}] ${title || user.name || 'Request'} ${day}`;
  const folder = [cfg.driveFolder, 'Requests', `${SECTION_AREAS[sec.area]} - ${safeFilename(sec.name)}`, safeFilename(docName)];
  const links = {};
  for (const f of sec.fields) for (const file of byField[f.id] || []) { // uploads go to Drive (viewable by link) and are linked in the doc and notes
    const up = await callScript(s, 'saveFile', { name: safeFilename(file.originalname).slice(0, 120) || 'file', mimeType: file.mimetype || 'application/octet-stream', base64: file.buffer.toString('base64'), share: 'view', folder }, 60000);
    if (!up.ok) throw new BadRequest(up.notSetUp ? up.error : `Couldn’t save ${file.originalname} to Drive: ${up.error}`);
    (links[f.id] ||= []).push({ name: file.originalname, url: up.url, thumb: /^image\//.test(file.mimetype) ? `https://drive.google.com/thumbnail?id=${up.id}&sz=w1200` : '' });
  }
  const html = sectionHtml(sec, values, links, { title: title || sec.name, by: user.name, dept: user.dept, date: day });
  const saved = await callScript(s, 'saveFile', { name: docName, mimeType: 'text/html', base64: Buffer.from(html).toString('base64'), as: 'gdoc', share: 'edit', folder }, 60000);
  if (!saved.ok) throw new BadRequest(saved.notSetUp ? saved.error : `Couldn’t save to Drive: ${saved.error}`);
  const notes = sectionNotes(sec, values, links);
  let to = sec.to?.name || sec.to?.line ? sec.to : null;
  if (!to && sec.area === 'mkt') { const m = await getMktMessages(); to = { name: m.tl, line: m.tlLine, wa: m.tlWa || '' }; }
  if (!to && sec.area === 'medapp') { const c = await getPrContact(s); to = { name: c.name, line: c.line, wa: c.wa || '' }; }
  const message = `Hi Kak ${to?.name || ''}! 👋 It’s ${user.name || ''} from AIESEC in UI (${user.dept || 'ER'}). I’ve just made a “${sec.name}” request${title ? ` (${title})` : ''}. The details are here: ${saved.url}\n\n${notes}\n\nCould you please take a look? Thank you so much, Kak! 🙏`;
  const entry = { id: Math.random().toString(36).slice(2, 10), area: sec.area, section: sec.id, sectionName: sec.name, title: title || sec.name, by: user.name || '', dept: user.dept || '', docUrl: saved.url, notes, at: new Date().toISOString(), status: 'Requested' };
  await s.setSetting('sectionRequests', [...((await s.getSetting('sectionRequests')) || []).slice(-400), entry]);
  await s.audit(await auth.actor(req), 'section.request', 'setting', sec.id, `${sec.name}: ${entry.title} (${user.name || 'someone'})`);
  res.json({ ok: true, docUrl: saved.url, notes, to: to || { name: '', line: '', wa: '' }, message, entry });
}));

/* ---------- MoM ---------- */
const EXT = { 'image/jpeg': 'jpeg', 'image/png': 'png' };
// "[MoM] AIESEC in UI x Partner": the meeting name, with "AIESEC in UI x" in front unless it already says AIESEC
const momFilename = (name) => { const n = safeFilename(String(name || '').trim()) || 'Meeting'; return `[MoM] ${/aiesec/i.test(n) ? n : `AIESEC in UI x ${n}`}.docx`; };
async function buildMom(req) {
  let form, user;
  try { ({ form, user = {} } = stripNul(JSON.parse(req.body.payload || '{}'))); } catch { throw new BadRequest('Invalid payload'); }
  if (!form) throw new BadRequest('Missing form');
  const missing = missingMom(form);
  if (missing.length) throw new BadRequest(missing.map((k) => MOM_MISSING_TEXT[k]).find(Boolean) || 'Please fill in the fields marked in red.', { missing });
  if (!req.files?.length) throw new BadRequest('Attach at least one proof-of-meeting photo or screenshot.');
  const photos = req.files.map((file) => {
    const ext = EXT[file.mimetype];
    if (!ext) throw new BadRequest(`Unsupported image type: ${file.mimetype}. Use JPG or PNG.`);
    const { width, height } = imageSize(file.buffer);
    return { bytes: file.buffer, ext, w: width, h: height };
  });
  const cform = await getCustomForm();
  const cMissing = missingCustom(cform, 'mom', form.custom);
  if (cMissing.length) throw new BadRequest('Please fill in the fields marked in red.', { missing: cMissing.map((t) => `custom.${t}`) });
  let data;
  try { data = { ...momData(form), ...customData(cform, 'mom', form.custom) }; } catch (e) { throw new BadRequest(e.message); }
  const buffer = toBuffer(insertPhotos(renderDocx((await templateBytes(await store(), 'mom')).bytes, data), photos));
  return { form, user, data, buffer, filename: momFilename(data.meetingName) };
}
app.post('/api/mom', upload.array('photos', 6), wrap(async (req, res) => {
  const { form, user, data, buffer, filename } = await buildMom(req);
  await saveAndSend(req, res, buffer, {
    kind: 'mom', status: 'final', title: data.meetingName, dept: user.dept || '',
    filename, form,
    meeting: {
      name: data.meetingName, date: form.date,
      attendees: (form.attendees || []).filter((a) => String(a.name || '').trim())
        .map((a) => ({ name: a.name.trim(), role: a.role, external: a.external, chair: a.chair, noteTaker: a.noteTaker, rep: a.rep })),
    },
  });
}));
/** The MoM in Drive: a Google Doc in the functional's TEMPLATE folder (FGL can comment, for QC) and a PDF in the partner's
 *  folder. The page calls this right after the download. */
app.post('/api/mom/drive', upload.array('photos', 6), wrap(async (req, res) => {
  const { form, user, buffer, filename } = await buildMom(req);
  if (isDevMode(req)) return res.json({ off: true });
  const s = await store();
  const partner = String(form.partner || '').trim();
  const doc = await saveLoaToDrive(s, { buffer, filename, form, user, as: 'gdoc', stage: 'draft', partner, share: 'comment' });
  if (!doc.ok) throw new BadRequest(doc.notSetUp ? doc.error : `Couldn’t save to Drive: ${doc.error}`);
  const pdf = partner ? await saveLoaToDrive(s, { buffer, filename, form, user, as: 'pdf', stage: 'final', partner }).catch((e) => ({ ok: false, error: e.message })) : null;
  res.json({ docUrl: doc.url, folder: doc.folder, pdfUrl: pdf?.ok ? pdf.url : '', pdfFolder: pdf?.ok ? pdf.folder : '', pdfError: pdf && !pdf.ok ? pdf.error : '' });
}));
/** A pre-filled link to FGL's MoM QC submission form. */
app.post('/api/mom/qc-link', wrap(async (req, res) => {
  const { answers = {}, docLink = '' } = req.body || {};
  const formUrl = (await (await store()).getConfig()).links.momForm;
  try { res.json(await numberRequestLink(formUrl, { ...answers, __docLink: docLink })); }
  catch (e) { res.json({ url: formUrl, filled: [], skipped: [], error: `Couldn’t read the form (${e.message}). It opens empty.` }); }
}));
/** The latest MoMs of a department in FGL's MoM Tracker, with their status. */
app.get('/api/mom-tracker/recent', wrap(async (req, res) => {
  const url = (await (await store()).getConfig()).links.momTracker;
  const dept = MOM_TABS.includes(String(req.query.dept)) ? String(req.query.dept) : 'ER';
  try { res.json({ dept, tabs: MOM_TABS, items: await recentMoms(url, dept) }); } catch (e) { res.json({ dept, tabs: MOM_TABS, items: [], error: e.message }); }
}));

/* ---------- errors ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err.properties?.errors) {
    return res.status(500).json({ error: err.properties.errors.map((x) => x.properties.explanation).join('\n') });
  }
  if (![400, 404, 409, 423].includes(err.status)) console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error', ...(err.extra || {}) });
});

export default app;

// Market Research (MR): one page per partner — board, contacts, PIC, status — for everyone signed in.
// Storage (app settings): 'mrIndex' (the list), `mr:<id>` (board, contacts, logs), `mrLock:<id>`, `mrVer:<id>` (snapshots).
import crypto from 'node:crypto';
import { bestMatch } from '../../shared/match.js';
import { DEFAULT_PRODUCTS, cleanProduct, MR_STATUSES, REJECT_REASONS, LOCK_IDLE_MS, SNAPSHOT_EVERY_MS, MAX_VERSIONS, cleanBoard, boardText, templateBoard, cleanContact, maskContact, PRIVATE_FIELDS, reasonLabel, statusOf, cleanProject, brandProducts } from '../../shared/mr.js';
import { todayJakarta } from '../../shared/partners.js';
import { checkHost } from './logoFetch.js';
import { getSync, folderIdOf } from './sheetSync.js';

const t = (v, k = 120) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, k);
const now = () => new Date().toISOString();

export function registerMr(app, { store, auth, wrap, BadRequest, upload, callScript, isDevMode, meName, meDept, termYear }) {
  const S = async () => store();
  const index = async (s) => (await s.getSetting('mrIndex')) || [];
  const saveIndex = (s, list) => s.setSetting('mrIndex', list, null);
  const page = async (s, id) => (await s.getSetting(`mr:${id}`)) || null;
  const savePage = (s, id, p) => s.setSetting(`mr:${id}`, p, null);
  const who = async (req, b) => ({ name: (meName(req, b?.user?.name) || (await auth.actor(req)).name || 'Someone').slice(0, 40), dept: t(meDept(req, b?.user?.dept), 20), year: await termYear() });
  // contributors per term year: someone who worked on it in 2026 stays under 2026; a change in 2027 adds them under 2027
  const touch = (entry, w) => {
    entry.updatedAt = now(); entry.updatedBy = w.name;
    const c = entry.contributors || (entry.contributors = []);
    const yearOf = (x) => x.year || Number(String(x.at || '').slice(0, 4)) || w.year;
    const old = c.find((x) => x.name.toLowerCase() === w.name.toLowerCase() && yearOf(x) === w.year);
    if (old) { old.at = entry.updatedAt; old.year = w.year; if (w.dept) old.dept = w.dept; } else c.push({ name: w.name, dept: w.dept, at: entry.updatedAt, year: w.year });
  };
  async function find(s, id) {
    const list = await index(s); const entry = list.find((x) => x.id === id);
    if (!entry) throw Object.assign(new BadRequest('That partner isn’t in Market Research any more.'), { status: 404 });
    return { list, entry };
  }
  // partners from the Partner Database, by id (for the contract end and the link)
  async function pardatMap(s) { const m = new Map(); for (const p of await s.listPartners({})) m.set(p.id, p); return m; }
  // "Contract ended" fills in by itself when the linked partner's contract has ended
  function autoEnded(entry, pd) {
    const p = entry.pardatId && pd.get(entry.pardatId);
    if (!p || !p.contractEnd || p.contractEnd.slice(0, 7) >= todayJakarta().slice(0, 7) || !['partnered', 'securing'].includes(entry.status)) return null;
    return { kind: 'status', status: 'ended', by: 'Partner Database', dept: '', at: now(), note: `Contract ended ${p.contractEnd}` };
  }
  const view = (e, pd) => {
    const p = e.pardatId && pd.get(e.pardatId);
    return { ...e, pardat: p ? { id: p.id, name: p.name, contractStart: p.contractStart || '', contractEnd: p.contractEnd || '', category: p.category || '' } : null };
  };
  async function lockOf(s, id) {
    const l = await s.getSetting(`mrLock:${id}`);
    return l && Date.now() - Date.parse(l.at) < LOCK_IDLE_MS ? l : null;
  }
  const publicLock = (l) => (l ? { by: l.by, dept: l.dept, at: l.at, since: l.since } : null);

  /* ---------- AIESEC products & initiatives (anyone adds them and changes their colours; developers remove them) ---------- */
  // LeadSeries is #e64e40 (v1.39); a saved list still on the old default follows
  const products = async (s) => brandProducts(await s.getSetting('mrProducts'));
  app.get('/api/mr-products', wrap(async (req, res) => res.json({ items: await products(await S()) })));
  app.post('/api/mr-products', wrap(async (req, res) => {
    const s = await S(); const list = [...await products(s)]; const x = cleanProduct(req.body);
    if (!x.name) throw new BadRequest('Give the product or initiative a name.');
    if (list.some((p) => p.name.toLowerCase() === x.name.toLowerCase())) throw new BadRequest('That one is already in the list.');
    const item = { id: crypto.randomBytes(4).toString('hex'), ...x, short: x.short || x.name };
    list.push(item); await s.setSetting('mrProducts', list.slice(0, 80), null);
    res.json({ items: list, item });
  }));
  app.put('/api/mr-products/:id', wrap(async (req, res) => {
    const s = await S(); const list = [...await products(s)]; const i = list.findIndex((p) => p.id === req.params.id);
    if (i < 0) throw new BadRequest('That product isn’t in the list any more.');
    const x = cleanProduct({ ...list[i], ...req.body });
    if (!x.name) throw new BadRequest('Give it a name.');
    list[i] = { ...list[i], ...x, short: x.short || x.name }; await s.setSetting('mrProducts', list, null);
    res.json({ items: list });
  }));
  app.delete('/api/mr-products/:id', auth.requireDeveloper, wrap(async (req, res) => {
    const s = await S(); const list = (await products(s)).filter((p) => p.id !== req.params.id);
    await s.setSetting('mrProducts', list, null); res.json({ items: list });
  }));

  /* ---------- the list ---------- */
  app.get('/api/mr', wrap(async (req, res) => {
    const s = await S(); const list = await index(s); const pd = await pardatMap(s);
    let changed = false;
    for (const e of list) {
      const auto = autoEnded(e, pd);
      if (auto) { e.status = 'ended'; e.statusAt = auto.at; e.statusBy = auto.by; changed = true;
        const p = await page(s, e.id); if (p) { (p.statusLog ||= []).unshift(auto); await savePage(s, e.id, p); } }
    }
    if (changed) await saveIndex(s, list);
    const q = String(req.query.q || '').trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const shown = list.filter((e) => (req.query.archived === '1' ? e.archived : !e.archived))
      .filter((e) => words.every((w) => `${e.name} ${(e.aliases || []).join(' ')} ${e.pic} ${e.warning || ""} ${statusOf(e.status).label} ${reasonLabel(e.reason)} ${e.reasonNote || ''} ${(e.contributors || []).map((c) => `${c.name} ${c.dept}`).join(' ')} ${e.searchText || ''}`.toLowerCase().includes(w)));
    res.json({ items: shown.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).map((e) => view(e, pd)),
      archivedCount: list.filter((e) => e.archived).length, statuses: MR_STATUSES, reasons: REJECT_REASONS });
  }));

  // a new partner (a name is enough: "I'm approaching them"); similar names are flagged first
  app.post('/api/mr', wrap(async (req, res) => {
    const b = req.body || {}; const s = await S(); const list = await index(s);
    const name = t(b.name, 120);
    if (name.length < 2) throw new BadRequest('Type the partner’s name.');
    const m = bestMatch(name, list);
    if (m.verdict !== 'new' && !b.force) return res.status(409).json({ code: 'similar', error: `Looks like ${m.item.name}, already in Market Research.`, match: { id: m.item.id, name: m.item.name, pic: m.item.pic, status: m.item.status, archived: !!m.item.archived } });
    const w = await who(req, b);
    const status = MR_STATUSES.some((x) => x.id === b.status) ? b.status : 'researching';
    const pdm = bestMatch(name, await s.listPartners({}));
    const entry = { id: crypto.randomBytes(5).toString('hex'), name, aliases: [], status, statusAt: now(), statusBy: w.name, reason: '', reasonNote: '',
      pic: t(b.pic, 40) || w.name, pardatId: '', archived: false, createdAt: now(), createdBy: w.name, contributors: [], searchText: '' };
    touch(entry, w);
    const board = b.blank ? { v: 1, elements: [] } : templateBoard(name);
    list.push({ ...entry, searchText: boardText(board).slice(0, 4000) });
    await saveIndex(s, list);
    await savePage(s, entry.id, { board, rev: 1, contacts: [], statusLog: [{ kind: 'status', status, by: w.name, dept: w.dept, at: entry.statusAt, note: 'Added to Market Research' }], revealLog: [] });
    res.json({ item: entry, pardatSuggestion: pdm.verdict !== 'new' ? { id: pdm.item.id, name: pdm.item.name } : null });
  }));

  /* ---------- one partner ---------- */
  app.get('/api/mr/:id', wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id); const p = await page(s, entry.id); const pd = await pardatMap(s);
    const since = Number(req.query.rev || 0);
    const lock = await lockOf(s, entry.id);
    const base = { item: view(entry, pd), rev: p.rev, lock: publicLock(lock) };
    if (since && since === p.rev) return res.json({ ...base, same: true });
    // previous partnerships: documents made for this partner here, and the Partner Database's contract
    const names = [entry.name, ...(entry.aliases || [])].map((n) => n.toLowerCase());
    const docs = (await s.listDocuments({ q: '' })).filter((d) => (entry.pardatId && d.partnerId === entry.pardatId) || names.some((n) => String(d.title || '').toLowerCase().includes(n)))
      .slice(0, 20).map((d) => ({ id: d.id, kind: d.kind, title: d.title, number: d.number || d.letterNumber || '', at: d.createdAt, by: d.pic || d.picNickname || '' }));
    res.json({ ...base, board: p.board, contacts: (p.contacts || []).map(maskContact), statusLog: (p.statusLog || []).slice(0, 100),
      revealLog: (p.revealLog || []).slice(0, 100), documents: docs });
  }));

  app.put('/api/mr/:id/meta', wrap(async (req, res) => {
    const b = req.body || {}; const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, b);
    const p = await page(s, entry.id);
    if (b.name !== undefined) {
      const name = t(b.name, 120); if (name.length < 2) throw new BadRequest('Type the partner’s name.');
      if (name !== entry.name) { entry.aliases = [...new Set([...(entry.aliases || []), entry.name])].slice(-10); entry.name = name; }
    }
    if (b.pic !== undefined && t(b.pic, 40) !== entry.pic) {
      (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: `PIC: ${entry.pic || '—'} → ${t(b.pic, 40) || '—'}` });
      entry.pic = t(b.pic, 40);
    }
    // partnered: how the experience was (+ / −) and a note
    if (b.exp !== undefined) entry.exp = ['+', '-'].includes(b.exp) ? b.exp : '';
    if (b.expNote !== undefined && t(b.expNote, 500) !== (entry.expNote || '')) { entry.expNote = t(b.expNote, 500); (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: `Experience: ${entry.expNote || '—'}` }); }
    // heads-up: problems we had with this partner before, shown to everyone
    if (b.warning !== undefined && t(b.warning, 1000) !== (entry.warning || '')) { entry.warning = t(b.warning, 1000); (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: entry.warning ? `Heads-up: ${entry.warning}` : 'Heads-up removed' }); }
    if (b.pardatId !== undefined) {
      if (b.pardatId && !(await s.getPartner(b.pardatId))) throw new BadRequest('That partner isn’t in the Partner Database.');
      entry.pardatId = b.pardatId ? String(b.pardatId) : '';
      (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: entry.pardatId ? 'Linked to the Partner Database' : 'Unlinked from the Partner Database' });
    }
    touch(entry, w); await saveIndex(s, list); await savePage(s, entry.id, p);
    res.json({ item: view(entry, await pardatMap(s)), statusLog: p.statusLog.slice(0, 100) });
  }));

  // anyone changes the status; a rejection needs a reason (and a note, if they have one)
  app.post('/api/mr/:id/status', wrap(async (req, res) => {
    const b = req.body || {}; const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, b);
    if (!MR_STATUSES.some((x) => x.id === b.status)) throw new BadRequest('Choose a status.');
    // rejected / do not approach: a note saying why is required (v1.40.4; no more reason list)
    const needs = MR_STATUSES.find((x) => x.id === b.status)?.note; const noteTxt = t(b.note, 500); const reason = '';
    if (needs && noteTxt.length < 3) throw new BadRequest(b.status === 'dna' ? 'Write why we shouldn’t approach them.' : 'Write why they rejected (e.g. timeline clash, no budget).');
    Object.assign(entry, { status: b.status, statusAt: now(), statusBy: w.name, reason, reasonNote: needs ? noteTxt : '' });
    const p = await page(s, entry.id);
    (p.statusLog ||= []).unshift({ kind: 'status', status: b.status, by: w.name, dept: w.dept, at: entry.statusAt, reason, note: t(b.note, 500) });
    touch(entry, w); await saveIndex(s, list); await savePage(s, entry.id, p);
    res.json({ item: view(entry, await pardatMap(s)), statusLog: p.statusLog.slice(0, 100) });
  }));

  // "also known as": anyone adds a name (Enter); only developers remove one
  app.post('/api/mr/:id/alias', wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, req.body);
    const alias = t(req.body?.alias, 120); if (alias.length < 2) throw new BadRequest('Type the other name.');
    const have = [entry.name, ...(entry.aliases || [])].map((n) => n.toLowerCase());
    if (!have.includes(alias.toLowerCase())) {
      if ((entry.aliases || []).length >= 30) throw new BadRequest('That’s already 30 other names.');
      entry.aliases = [...(entry.aliases || []), alias];
      const p = await page(s, entry.id); (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: `Also known as: ${alias}` });
      touch(entry, w); await saveIndex(s, list); await savePage(s, entry.id, p);
    }
    res.json({ item: view(entry, await pardatMap(s)) });
  }));
  app.delete('/api/mr/:id/alias', auth.requireDeveloper, wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id);
    const alias = String(req.body?.alias || '').toLowerCase();
    entry.aliases = (entry.aliases || []).filter((n) => n.toLowerCase() !== alias);
    await saveIndex(s, list);
    res.json({ item: view(entry, await pardatMap(s)) });
  }));

  // archive (anyone, can be brought back) / delete for good (developers)
  app.post('/api/mr/:id/archive', wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, req.body);
    entry.archived = !!req.body?.archived;
    const p = await page(s, entry.id);
    (p.statusLog ||= []).unshift({ status: entry.status, by: w.name, dept: w.dept, at: now(), note: entry.archived ? 'Archived' : 'Brought back from the archive' });
    touch(entry, w); await saveIndex(s, list); await savePage(s, entry.id, p);
    res.json({ item: entry });
  }));
  app.delete('/api/mr/:id', auth.requireDeveloper, wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id);
    await saveIndex(s, list.filter((x) => x !== entry));
    for (const k of [`mr:${entry.id}`, `mrLock:${entry.id}`, `mrVer:${entry.id}`]) await s.setSetting(k, null, null);
    await s.audit(await auth.actor(req), 'mr.delete', 'setting', 'mrIndex', `Deleted ${entry.name} from Market Research`);
    res.json({ ok: true });
  }));

  /* ---------- editing: one person at a time ---------- */
  app.post('/api/mr/:id/lock', wrap(async (req, res) => {
    const b = req.body || {}; const s = await S(); const { entry } = await find(s, req.params.id); const w = await who(req, b);
    const token = t(b.token, 40);
    if (!token) throw new BadRequest('Missing editing session.');
    const cur = await lockOf(s, entry.id);
    if (cur && cur.token !== token) return res.status(423).json({ code: 'locked', error: `${cur.by} is editing.`, lock: publicLock(cur) });
    const l = { by: w.name, dept: w.dept, token, at: now(), since: cur?.since || now() };
    await s.setSetting(`mrLock:${entry.id}`, l, null);
    const p = await page(s, entry.id);
    res.json({ lock: publicLock(l), rev: p.rev, board: cur ? undefined : p.board });
  }));
  app.delete('/api/mr/:id/lock', wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id);
    const cur = await s.getSetting(`mrLock:${entry.id}`);
    if (cur && cur.token === String(req.query.token || '')) {
      await s.setSetting(`mrLock:${entry.id}`, null, null);
      await snapshot(s, entry.id, cur.by, true);
    }
    res.json({ ok: true });
  }));
  async function snapshot(s, id, by, final) {
    const p = await page(s, id); const vers = (await s.getSetting(`mrVer:${id}`)) || [];
    const last = vers[0];
    if (last && last.rev === p.rev) return;
    if (!final && last && Date.now() - Date.parse(last.at) < SNAPSHOT_EVERY_MS) return;
    vers.unshift({ id: crypto.randomBytes(4).toString('hex'), at: now(), by, rev: p.rev, count: p.board.elements.length, board: p.board });
    await s.setSetting(`mrVer:${id}`, vers.slice(0, MAX_VERSIONS), null);
  }
  // autosave: only the person holding the lock
  app.put('/api/mr/:id/board', wrap(async (req, res) => {
    const b = req.body || {}; const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, b);
    const cur = await lockOf(s, entry.id);
    if (!cur || cur.token !== b.token) return res.status(423).json({ code: 'lost', error: cur ? `${cur.by} is editing now.` : 'Your editing session ended. Press Edit again.', lock: publicLock(cur) });
    const board = cleanBoard(b.board);
    if (JSON.stringify(board).length > 3_000_000) throw new BadRequest('This board is too big to save. Split it or remove some items.');
    const p = await page(s, entry.id);
    p.board = board; p.rev = (p.rev || 1) + 1;
    await savePage(s, entry.id, p);
    await s.setSetting(`mrLock:${entry.id}`, { ...cur, at: now() }, null);
    entry.searchText = boardText(board).slice(0, 4000);
    touch(entry, w); await saveIndex(s, list);
    await snapshot(s, entry.id, w.name, false);
    res.json({ rev: p.rev, savedAt: entry.updatedAt });
  }));
  app.get('/api/mr/:id/versions', wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id);
    res.json({ versions: ((await s.getSetting(`mrVer:${entry.id}`)) || []).map(({ board, ...v }) => v) });
  }));
  app.get('/api/mr/:id/versions/:vid', wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id);
    const v = ((await s.getSetting(`mrVer:${entry.id}`)) || []).find((x) => x.id === req.params.vid);
    if (!v) throw new BadRequest('That version is gone.');
    res.json(v);
  }));

  /* ---------- AIESEC projects for project cards (shared by every board) ---------- */
  app.get('/api/mr-projects', wrap(async (req, res) => { res.json({ items: (await (await S()).getSetting('mrProjects')) || [] }); }));
  app.put('/api/mr-projects/:pid', wrap(async (req, res) => {
    const s = await S(); const w = await who(req, req.body);
    const x = cleanProject({ ...req.body?.project, id: req.params.pid });
    if (!x.name) throw new BadRequest('Give the project a name.');
    if (!x.product) throw new BadRequest('Pick the AIESEC product or initiative.');
    const list = ((await s.getSetting('mrProjects')) || []).filter((p) => p.id !== x.id);
    list.push({ ...x, by: w.name, at: new Date().toISOString() });
    await s.setSetting('mrProjects', list.slice(-500), w.name);
    res.json({ items: list, item: x });
  }));

  /* ---------- contacts: private fields stay hidden until someone presses Show (logged) ---------- */
  const keepHidden = (nu, old) => { for (const k of PRIVATE_FIELDS) if (String(nu[k] || '').includes('•')) nu[k] = old?.[k] || ''; return nu; };
  app.post('/api/mr/:id/contacts', wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, req.body); const p = await page(s, entry.id);
    const c = cleanContact({ ...req.body?.contact, id: '' });
    if (!c.name) throw new BadRequest('Give the contact a name.');
    if (c.head && !(p.contacts || []).some((x) => x.id === c.head)) c.head = '';
    (p.contacts ||= []).push(c);
    // "+ Add their head": the new contact becomes the head of someone already listed
    const staff = req.body?.headOf && p.contacts.find((x) => x.id === String(req.body.headOf));
    if (staff && staff.id !== c.id) staff.head = c.id;
    touch(entry, w);
    await savePage(s, entry.id, p); await saveIndex(s, list);
    res.json({ contacts: p.contacts.map(maskContact), id: c.id });
  }));
  app.put('/api/mr/:id/contacts/:cid', wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, req.body); const p = await page(s, entry.id);
    const i = (p.contacts || []).findIndex((x) => x.id === req.params.cid);
    if (i < 0) throw new BadRequest('That contact is gone.');
    const c = keepHidden(cleanContact({ ...req.body?.contact, id: req.params.cid }), p.contacts[i]);
    if (!c.name) throw new BadRequest('Give the contact a name.');
    if (c.head === c.id || (c.head && !p.contacts.some((x) => x.id === c.head))) c.head = '';
    p.contacts[i] = c; touch(entry, w);
    await savePage(s, entry.id, p); await saveIndex(s, list);
    res.json({ contacts: p.contacts.map(maskContact) });
  }));
  app.delete('/api/mr/:id/contacts/:cid', wrap(async (req, res) => {
    const s = await S(); const { list, entry } = await find(s, req.params.id); const w = await who(req, { user: { name: req.query.user } }); const p = await page(s, entry.id);
    const gone = (p.contacts || []).find((x) => x.id === req.params.cid); // their staff move up to the removed head's head
    p.contacts = (p.contacts || []).filter((x) => x.id !== req.params.cid).map((x) => (x.head === req.params.cid ? { ...x, head: gone?.head || '' } : x)); touch(entry, w);
    await savePage(s, entry.id, p); await saveIndex(s, list);
    res.json({ contacts: p.contacts.map(maskContact) });
  }));
  // Show: the full phone / e-mail / LINE, and a line in the log with who and when
  app.post('/api/mr/:id/contacts/reveal', wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id); const w = await who(req, req.body); const p = await page(s, entry.id);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const shown = (p.contacts || []).filter((c) => ids.includes(c.id));
    if (!shown.length) throw new BadRequest('No such contact.');
    (p.revealLog ||= []).unshift(...shown.map((c) => ({ by: w.name, dept: w.dept, at: now(), contact: c.name, why: t(req.body?.why, 40) })));
    p.revealLog = p.revealLog.slice(0, 500);
    await savePage(s, entry.id, p);
    res.json({ contacts: shown, revealLog: p.revealLog.slice(0, 100) });
  }));

  /* ---------- pictures: to the Market Research Drive folder (or the site, when Google isn't connected) ---------- */
  app.post('/api/mr/:id/image', upload.single('file'), wrap(async (req, res) => {
    const s = await S(); const { entry } = await find(s, req.params.id);
    const f = req.file;
    if (!f || !/^image\/(png|jpe?g|webp|gif)$/.test(f.mimetype)) throw new BadRequest('Paste or drop a PNG, JPG, WebP or GIF picture.');
    if (f.size > 4 * 1024 * 1024) throw new BadRequest('That picture is larger than 4 MB.');
    const cfg = await getSync(s); const fid = folderIdOf(cfg?.mrFolder);
    if (cfg?.scriptUrl && fid && !isDevMode(req)) {
      const ext = f.mimetype.split('/')[1].replace('jpeg', 'jpg');
      const out = await callScript(s, 'saveFile', { base64: f.buffer.toString('base64'), mimeType: f.mimetype, name: `${entry.name} ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`,
        folderId: fid, folder: [entry.name.replace(/[\\/]/g, '-')], share: 'view' }, 60000).catch((e) => ({ ok: false, error: e.message }));
      if (out?.ok && out.id) return res.json({ src: `https://drive.google.com/thumbnail?id=${out.id}&sz=w2000`, drive: out.url });
    }
    const key = `mrimg-${crypto.randomBytes(8).toString('hex')}`;
    await s.setAsset(key, { mime: f.mimetype, bytes: f.buffer }, null);
    res.json({ src: `/api/mr/img/${key}` });
  }));
  // a project's logo (anyone can change it; kept on the site so every board shows it)
  app.post('/api/mr-projects/logo', upload.single('file'), wrap(async (req, res) => {
    const f = req.file;
    if (!f || !/^image\/(png|jpe?g|webp)$/.test(f.mimetype)) throw new BadRequest('Choose a PNG (or JPG / WebP) logo.');
    if (f.size > 2 * 1024 * 1024) throw new BadRequest('That logo is larger than 2 MB.');
    const key = `mrimg-${crypto.randomBytes(8).toString('hex')}`;
    await (await S()).setAsset(key, { mime: f.mimetype, bytes: f.buffer }, null);
    res.json({ src: `/api/mr/img/${key}` });
  }));
  app.get('/api/mr/img/:key', wrap(async (req, res) => {
    const a = /^mrimg-[a-f0-9]{16}$/.test(req.params.key) && await (await S()).getAsset(req.params.key);
    if (!a) return res.status(404).end();
    res.set('Content-Type', /^image\/(png|jpeg|webp|gif)$/.test(a.mime) ? a.mime : 'application/octet-stream');
    res.set('Cache-Control', 'private, max-age=31536000, immutable'); res.set('X-Content-Type-Options', 'nosniff');
    res.send(a.bytes);
  }));

  /* ---------- link cards: the page's title, description and preview picture ---------- */
  app.post('/api/mr/preview', wrap(async (req, res) => {
    let url;
    try { url = new URL(String(req.body?.url || '').trim()); } catch { throw new BadRequest('That doesn’t look like a link.'); }
    const out = { url: url.href, title: '', desc: '', img: '', site: url.hostname.replace(/^www\./, ''), slide: '' };
    const ig = /(^|\.)instagram\.com$/.test(url.hostname);
    if (ig) { out.site = 'Instagram'; out.slide = url.searchParams.get('img_index') || ''; out.title = /\/reel\//.test(url.pathname) ? 'Instagram reel' : 'Instagram post'; }
    try {
      let u = url;
      for (let hop = 0; hop < 4; hop++) {
        await checkHost(u);
        const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; ERBD-Site link preview)' } });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
        if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) break;
        let html = ''; for await (const c of r.body) { html += Buffer.from(c).toString('utf8'); if (html.length > 600_000) break; }
        const meta = (k) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, 'i')); return m ? m[1] : ''; };
        const dec = (x) => x.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
        out.title = dec(meta('og:title') || (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || out.title).slice(0, 300);
        out.desc = dec(meta('og:description') || meta('description')).slice(0, 600);
        const img = dec(meta('og:image') || meta('twitter:image'));
        if (img) { try { const iu = new URL(img, u); if (iu.protocol === 'https:') out.img = iu.href; } catch { /* no picture */ } }
        out.site = dec(meta('og:site_name')) || out.site;
        break;
      }
    } catch { /* keep the bare link card */ }
    if (!out.title) out.title = out.url;
    res.json(out);
  }));
}

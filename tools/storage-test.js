// Database tests on an in-memory Postgres (PGlite): schema, partners, conflicts, documents, audit, lockout, legacy import.
// Run: node tools/storage-test.js
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createStore } from '../server/src/storage/db.js';
import { pgliteAdapter } from '../server/src/storage/index.js';
import { importLegacy } from '../server/src/storage/legacy.js';
import { partnerFromLoaForm, loaFieldsFromPartner, cleanPartner } from '../shared/partners.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${extra}`}`); if (!cond) fails++; };
const fresh = async () => { const s = createStore(pgliteAdapter(new PGlite('memory://')), { kind: 'embedded' }); await s.init(); return s; };

const s = await fresh();
const ben = { id: await s.touchUser('Ben', 'Benintya Farrel Armaya'), name: 'Ben', role: 'visitor' };
const cici = { id: await s.touchUser('cici'), name: 'cici', role: 'visitor' };
ok('touchUser is case-insensitive', (await s.touchUser('BEN')) === ben.id);

const loaForm = {
  partnerName: 'PT Contoh Sejahtera', partnerAddress: 'Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan 12190',
  partnerSectorId: 'bidang teknologi', partnerSectorEn: 'technology', partnerRep: 'Rina Pratiwi', partnerRepGender: 'f',
  partnerRepTitleId: 'Manajer', partnerRepTitleEn: 'Manager', coordSame: false, coordName: 'Dimas', coordTitleId: 'Staf',
  coordTitleEn: 'Officer', coordPhone: '+62 812 0000 0000', coordEmail: 'dimas@contoh.co.id', coordAddress: '',
};
const pid = await s.savePartnerFromLoa(partnerFromLoaForm(loaForm), ben);
let p = await s.getPartner(pid);
ok('partner created from LoA, postal code split', p.postalCode === '12190' && p.address.endsWith('Jakarta Selatan') && p.contacts.length === 2, JSON.stringify(p));
ok('created/updated by nickname', p.createdBy === 'Ben' && p.updatedBy === 'Ben');
const back = loaFieldsFromPartner(p);
ok('partner fills LoA back (address + coordinator)', back.partnerAddress === loaForm.partnerAddress && back.coordName === 'Dimas' && back.coordSame === false);

// Another visitor edits; a stale editor gets a conflict.
const v1 = p.version;
const edited = cleanPartner({ ...p, notes: 'Met at career fair', contacts: [...p.contacts, { role: 'other', name: 'Sari', email: 'sari@contoh.co.id' }] }).partner;
p = await s.updatePartner(pid, edited, v1, cici);
ok('update bumps version, records editor', p.version === v1 + 1 && p.updatedBy === 'cici' && p.contacts.length === 3);
let conflict = null;
try { await s.updatePartner(pid, { ...edited, notes: 'stale' }, v1, ben); } catch (e) { conflict = e; }
ok('stale edit is rejected with 409', conflict?.status === 409 && /cici changed/.test(conflict.message), conflict?.message);

let dup = null;
try { await s.createPartner({ name: 'pt contoh sejahtera', contacts: [] }, ben); } catch (e) { dup = e; }
ok('duplicate name (any case) rejected', dup?.status === 409);

// LoA again: rep/coord replaced, "other" contact kept.
await s.savePartnerFromLoa(partnerFromLoaForm({ ...loaForm, coordSame: true, partnerRep: 'Budi' }), ben);
p = await s.getPartner(pid);
ok('LoA update keeps other contacts, replaces rep, drops coordinator', p.contacts.map((c) => `${c.role}:${c.name}`).join() === 'representative:Budi,other:Sari', p.contacts.map((c) => c.name).join());

ok('search by contact name', (await s.listPartners({ q: 'sari' })).length === 1 && (await s.listPartners({ q: 'nobody' })).length === 0);
await s.deletePartner(pid, ben);
ok('soft delete hides partner but keeps it', (await s.listPartners()).length === 0 && (await s.listPartners({ includeDeleted: true })).length === 1);
await s.restorePartner(pid, ben);
ok('restore brings it back', (await s.listPartners()).length === 1);

// Documents
const buf = Buffer.from('fake docx bytes');
const d1 = await s.addDocument({ kind: 'loa_non_monetary', status: 'draft', title: 'PT Contoh Sejahtera', partnerId: pid, pic: 'Ben', dept: 'ER', filename: 'a.docx', form: loaForm }, buf, ben);
await s.addDocument({ kind: 'mom', status: 'final', title: 'Partnership Meeting', pic: 'cici', filename: 'm.docx', dev: true,
  meeting: { name: 'Partnership Meeting', date: '2026-12-01', attendees: [{ name: 'Rina', role: 'CEO', external: true, rep: true }, { name: 'Ben', role: 'LCVP ER', chair: true, noteTaker: true }] } }, buf, cici);
ok('visitors do not see dev documents', (await s.listDocuments()).length === 1 + 0 && (await s.listDocuments({ includeDev: true })).length === 2);
ok('history search (kind words, PIC)', (await s.listDocuments({ q: 'non-monetary ben' })).length === 1 && (await s.listDocuments({ q: 'minutes', includeDev: true })).length === 1);
const nul = await s.addDocument({ kind: 'loa_non_monetary', status: 'draft', title: 'NUL test', pic: 'Ben', filename: 'n.docx',
  form: { pkgSnap: 'a\u0000b', obl1Id: 'x\u0000' } }, buf, ben).catch((e) => e);
ok('form text with a NUL character is saved (Postgres JSONB)', !(nul instanceof Error), nul?.message);
const got = await s.getDocument(d1.id);
ok('re-download returns identical bytes', got.buffer.equals(buf) && got.meta.filename === 'a.docx');
ok('bad id is null, not an error', (await s.getDocument('nope')) === null);

// Audit + settings
await s.setConfig({ signers: { ER: { phone: '0812' } } }, { ...ben, role: 'developer' });
ok('config saved, dept fixed', (await s.getConfig()).signers.ER.phone === '0812' && (await s.getConfig()).signers.ER.dept === 'External Relations');
const log = await s.listAudit();
ok('audit log records who did what', log.some((e) => e.action === 'partner.update' && e.actor === 'cici') && log.some((e) => e.action === 'settings.update' && e.role === 'developer'), log.map((e) => e.action).join());

// Lockout
let st;
for (let i = 0; i < 5; i++) st = await s.recordFailure('visitor:1.2.3.4', 5, 15);
ok('5th wrong try locks the key', st.failures === 5 && !!st.lockedUntil && !!(await s.attemptState('visitor:1.2.3.4')).lockedUntil);
await s.clearFailures('visitor:1.2.3.4');
ok('success clears the count', (await s.attemptState('visitor:1.2.3.4')).failures === 0);

// Legacy import from the v1.4 file storage
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'erbd-legacy-'));
await fs.mkdir(path.join(dir, 'files'));
await fs.writeFile(path.join(dir, 'files', 'old-1.docx'), buf);
await fs.writeFile(path.join(dir, 'db.json'), JSON.stringify({
  config: { devMode: false, signers: { ER: { name: 'Old ER' } }, links: {} },
  partners: { 'Old Partner': { partnerAddress: 'Jl. Lama 1, Depok 16424', partnerRep: 'Pak Lama', coordSame: true } },
  documents: [{ id: 'old-1', createdAt: '2026-11-20T03:00:00.000Z', type: 'LoA (Non-Monetary)', stage: 'draft', title: 'Old Partner', pic: 'Ben', filename: 'old.docx', size: buf.length }],
}));
const s2 = await fresh();
const res = await importLegacy(s2, { dataDir: dir, db: { query: async () => ({ rows: [{ t: null }] }) } });
const docs2 = await s2.listDocuments();
ok('legacy import: partners, documents, config', res?.partners === 1 && docs2.length === 1 && docs2[0].createdAt === '2026-11-20T03:00:00.000Z'
  && (await s2.getConfig()).signers.ER.name === 'Old ER', JSON.stringify(res));
ok('legacy import runs once', (await importLegacy(s2, { dataDir: dir, db: {} })) === null);

console.log(fails ? `\n${fails} FAILED` : '\nAll storage tests passed');
process.exit(fails ? 1 : 0);

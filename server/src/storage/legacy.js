// One-time import of data saved by ERBD Site v1.4 and earlier, so nothing is lost on upgrade:
//   - server/data/db.json + server/data/files/*.docx (the old file storage), or
//   - the old erbd_kv / erbd_partners / erbd_documents tables (the old Postgres storage).
// Runs only while the new tables are empty, and records that it ran.
import fs from 'node:fs/promises';
import path from 'node:path';
import { partnerFromLoaForm } from '../../../shared/partners.js';

const KIND = { 'LoA (Monetary)': 'loa_monetary', 'LoA (Non-Monetary)': 'loa_non_monetary', MoM: 'mom' };
const SYSTEM = { id: null, name: 'Import from v1.4', role: 'developer' };

async function fromFiles(dataDir) {
  let state;
  try { state = JSON.parse(await fs.readFile(path.join(dataDir, 'db.json'), 'utf8')); } catch { return null; }
  const docs = [];
  for (const meta of state.documents || []) {
    let buffer = null;
    try { buffer = await fs.readFile(path.join(dataDir, 'files', `${meta.id}.docx`)); } catch { /* file gone */ }
    docs.push({ meta, buffer });
  }
  return { config: state.config, partners: state.partners || {}, docs };
}

async function fromOldTables(db) {
  const exists = (await db.query("SELECT to_regclass('erbd_documents') AS t")).rows[0]?.t;
  if (!exists) return null;
  const cfg = (await db.query("SELECT value FROM erbd_kv WHERE key = 'config'")).rows[0]?.value;
  const partners = Object.fromEntries((await db.query('SELECT name, data FROM erbd_partners')).rows.map((r) => [r.name, r.data]));
  const docs = (await db.query('SELECT id, created_at, meta, file FROM erbd_documents ORDER BY created_at')).rows
    .map((r) => ({ meta: { ...r.meta, createdAt: r.created_at }, buffer: r.file ? Buffer.from(r.file) : null }));
  return { config: cfg, partners, docs };
}

export async function importLegacy(store, { dataDir, db }) {
  if (await store.getSetting('legacy_import')) return null;
  if (!(await store.isEmpty())) { await store.setSetting('legacy_import', { at: new Date().toISOString(), skipped: 'not empty' }); return null; }
  const old = (await fromOldTables(db)) || (await fromFiles(dataDir));
  if (!old) { await store.setSetting('legacy_import', { at: new Date().toISOString(), found: false }); return null; }

  if (old.config && !(await store.getSetting('config'))) {
    await store.setSetting('config', { signers: old.config.signers, links: old.config.links }, SYSTEM);
  }
  const ids = {};
  for (const [name, data] of Object.entries(old.partners)) {
    try { ids[name.toLowerCase()] = (await store.createPartner(partnerFromLoaForm({ ...data, partnerName: name }), SYSTEM)).id; }
    catch (e) { console.warn(`Skipped old partner "${name}": ${e.message}`); }
  }
  let n = 0;
  for (const { meta, buffer } of old.docs) {
    const kind = KIND[meta.type];
    if (!kind) continue;
    await store.addDocument({
      kind, status: meta.stage === 'final' ? 'final' : 'draft', title: meta.title || meta.filename || 'Untitled', number: meta.number,
      signer: meta.signer, partnerId: kind === 'mom' ? null : ids[String(meta.title || '').toLowerCase()],
      pic: meta.pic || 'Unknown', dept: meta.dept, filename: meta.filename || 'document.docx', dev: !!meta.dev,
      createdAt: meta.createdAt, imported: true,
    }, buffer, SYSTEM);
    n++;
  }
  const summary = `Imported ${Object.keys(ids).length} partner(s) and ${n} document(s) from v1.4`;
  await store.audit(SYSTEM, 'import.legacy', 'system', null, summary);
  await store.setSetting('legacy_import', { at: new Date().toISOString(), partners: Object.keys(ids).length, documents: n });
  console.log(summary);
  return { partners: Object.keys(ids).length, documents: n };
}

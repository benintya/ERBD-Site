// The ERBD Site database. One driver for everything: Postgres in production (DATABASE_URL),
// the same SQL on an embedded Postgres (PGlite) for local use and tests.
//
// `db` must provide:
//   query(sql, params) -> Promise<{ rows, rowCount }>
//   tx(fn)             -> runs fn(q) in a transaction, where q(sql, params) -> rows
import { withDefaults, applyPatch } from './defaults.js';
import { emptyProfile } from '../../../shared/partners.js';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS app_user (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname     TEXT NOT NULL,
  full_name    TEXT,
  email        TEXT UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS app_user_nickname_uq ON app_user (lower(nickname));

CREATE TABLE IF NOT EXISTS partner (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,
  address      TEXT NOT NULL DEFAULT '',
  postal_code  TEXT NOT NULL DEFAULT '',
  sector_id    TEXT NOT NULL DEFAULT '',
  sector_en    TEXT NOT NULL DEFAULT '',
  bank_name    TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_holder  TEXT NOT NULL DEFAULT '',
  notes        TEXT NOT NULL DEFAULT '',
  version      INTEGER NOT NULL DEFAULT 1,
  created_by   UUID REFERENCES app_user(id),
  updated_by   UUID REFERENCES app_user(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS partner_name_uq ON partner (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS partner_contact (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id     UUID NOT NULL REFERENCES partner(id) ON DELETE CASCADE,
  role           TEXT NOT NULL CHECK (role IN ('representative','coordinator','other')),
  name           TEXT NOT NULL,
  gender         TEXT NOT NULL DEFAULT 'x' CHECK (gender IN ('f','m','x')),
  title_id       TEXT NOT NULL DEFAULT '',
  title_en       TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL DEFAULT '',
  email          TEXT NOT NULL DEFAULT '',
  office_address TEXT NOT NULL DEFAULT '',
  sort           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS partner_contact_partner_idx ON partner_contact (partner_id);

CREATE TABLE IF NOT EXISTS document (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          TEXT NOT NULL CHECK (kind IN ('loa_monetary','loa_non_monetary','mom')),
  status        TEXT NOT NULL CHECK (status IN ('draft','final')),
  title         TEXT NOT NULL,
  letter_number TEXT,
  purpose       TEXT,
  signer_dept   TEXT,
  partner_id    UUID REFERENCES partner(id) ON DELETE SET NULL,
  pic_id        UUID REFERENCES app_user(id),
  pic_nickname  TEXT NOT NULL,
  dept          TEXT,
  filename      TEXT NOT NULL,
  size          INTEGER NOT NULL DEFAULT 0,
  form_snapshot JSONB NOT NULL DEFAULT '{}',
  docx          BYTEA,
  is_dev        BOOLEAN NOT NULL DEFAULT false,
  created_by    UUID REFERENCES app_user(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS document_created_idx ON document (created_at DESC);
CREATE INDEX IF NOT EXISTS document_partner_idx ON document (partner_id);

CREATE TABLE IF NOT EXISTS mom_meeting (
  document_id  UUID PRIMARY KEY REFERENCES document(id) ON DELETE CASCADE,
  meeting_name TEXT NOT NULL,
  meeting_date DATE NOT NULL
);
CREATE TABLE IF NOT EXISTS mom_attendee (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id   UUID NOT NULL REFERENCES mom_meeting(document_id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT '',
  is_external   BOOLEAN NOT NULL DEFAULT false,
  is_chair      BOOLEAN NOT NULL DEFAULT false,
  is_note_taker BOOLEAN NOT NULL DEFAULT false,
  is_rep        BOOLEAN NOT NULL DEFAULT false,
  sort          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS mom_attendee_doc_idx ON mom_attendee (document_id);

CREATE TABLE IF NOT EXISTS app_setting (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by UUID REFERENCES app_user(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGSERIAL PRIMARY KEY,
  actor_id   UUID REFERENCES app_user(id),
  actor_name TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'visitor',
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  summary    TEXT NOT NULL DEFAULT '',
  diff       JSONB,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC);
CREATE INDEX IF NOT EXISTS audit_log_entity_idx ON audit_log (entity, entity_id);

-- v1.7.1: partner categories and logos
ALTER TABLE partner ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS exclusive_type TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS no_logo_obligation BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE partner ADD COLUMN IF NOT EXISTS year INTEGER;
-- v1.8.2: stakeholder group, market research, contract period, outreach (active = we reached them, passive = they reached us)
ALTER TABLE partner ADD COLUMN IF NOT EXISTS stakeholder_group TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS market_research_date TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS contract_start TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS contract_end TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS outreach TEXT NOT NULL DEFAULT '';
ALTER TABLE partner ADD COLUMN IF NOT EXISTS profile JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE partner ADD COLUMN IF NOT EXISTS essm JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS feedback (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  text        TEXT NOT NULL,
  by_name     TEXT NOT NULL DEFAULT '',
  functional  TEXT NOT NULL DEFAULT '',
  ip_hash     TEXT NOT NULL DEFAULT '',
  email_status TEXT NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS rating INT;
CREATE TABLE IF NOT EXISTS app_asset (
  name       TEXT PRIMARY KEY,
  mime       TEXT NOT NULL,
  data       BYTEA NOT NULL,
  updated_by UUID REFERENCES app_user(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS partner_logo (
  partner_id UUID NOT NULL REFERENCES partner(id) ON DELETE CASCADE,
  variant    TEXT NOT NULL CHECK (variant IN ('color','dark','mono')),
  mime       TEXT NOT NULL,
  data       BYTEA NOT NULL,
  width      INTEGER NOT NULL DEFAULT 0,
  height     INTEGER NOT NULL DEFAULT 0,
  source_url TEXT,
  updated_by UUID REFERENCES app_user(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, variant)
);

CREATE TABLE IF NOT EXISTS login_attempt (
  key          TEXT PRIMARY KEY,
  failures     INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
)`;

export class Conflict extends Error {
  constructor(message, extra = {}) { super(message); this.status = 409; this.extra = extra; }
}

/** JSON that Postgres JSONB accepts: it rejects the NUL character (\\u0000), which pasted text can contain. */
export const stripNul = (v) => (typeof v === 'string' ? v.replace(/\u0000/g, '')
  : Array.isArray(v) ? v.map(stripNul)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [stripNul(k), stripNul(x)])) : v);
const jsonForDb = (v) => JSON.stringify(stripNul(v));
const iso = (d) => (d ? new Date(d).toISOString() : null);
const isUuid = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
const KIND_LABEL = { loa_monetary: 'LoA (Monetary)', loa_non_monetary: 'LoA (Non-Monetary)', mom: 'MoM' };
const PARTNER_COLS = { name: 'name', address: 'address', postalCode: 'postal_code', sectorId: 'sector_id', sectorEn: 'sector_en',
  bankName: 'bank_name', bankAccount: 'bank_account', bankHolder: 'bank_holder', notes: 'notes' };
// v1.8.2 text columns (dates as YYYY-MM-DD)
const EXTRA_COLS = { stakeholderGroup: 'stakeholder_group', marketResearchDate: 'market_research_date', contractStart: 'contract_start',
  contractEnd: 'contract_end', outreach: 'outreach' };
const CONTACT_COLS = { role: 'role', name: 'name', gender: 'gender', titleId: 'title_id', titleEn: 'title_en', phone: 'phone',
  email: 'email', officeAddress: 'office_address' };

const PROFILE_KEYS = Object.keys(emptyProfile());
const pickProfile = (o) => Object.fromEntries(PROFILE_KEYS.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
function rowToPartner(r, contacts = [], logos = []) {
  const p = { id: r.id };
  for (const [k, col] of Object.entries(PARTNER_COLS)) p[k] = r[col];
  return {
    ...p, version: r.version,
    ...Object.fromEntries(Object.entries(EXTRA_COLS).map(([k, col]) => [k, r[col] || ''])),
    category: r.category || '', exclusiveType: r.exclusive_type || '', noLogoObligation: !!r.no_logo_obligation, year: r.year ?? null,
    ...emptyProfile(), ...pickProfile(r.profile), essm: r.essm || {},
    logos: Object.fromEntries(logos.map((l) => [l.variant, { v: new Date(l.updated_at).getTime(), w: l.width, h: l.height }])), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), deletedAt: iso(r.deleted_at),
    createdBy: r.created_by_name || null, updatedBy: r.updated_by_name || null,
    contacts: contacts.map((c) => { const o = { id: c.id }; for (const [k, col] of Object.entries(CONTACT_COLS)) o[k] = c[col]; return o; }),
  };
}
function rowToDocument(r) {
  return {
    id: r.id, kind: r.kind, type: /^Speaker \((Paid|Voluntary)\)$/.test(r.purpose || '') ? `Speaker LoA (${r.purpose.slice(9, -1)})` : KIND_LABEL[r.kind], stage: r.status, title: r.title, number: r.letter_number || '',
    purpose: r.purpose || '', signer: r.signer_dept || '', partnerId: r.partner_id, pic: r.pic_nickname, dept: r.dept || '',
    filename: r.filename, size: r.size, dev: r.is_dev, createdAt: iso(r.created_at),
  };
}
/** Fields that differ between two partners (contacts compared as a whole). */
function partnerDiff(a, b) {
  const d = {};
  for (const k of [...Object.keys(PARTNER_COLS), ...Object.keys(EXTRA_COLS), 'category', 'exclusiveType', 'noLogoObligation', 'year', ...PROFILE_KEYS]) {
    if (JSON.stringify(a?.[k] ?? '') !== JSON.stringify(b?.[k] ?? '')) d[k] = [a?.[k] ?? '', b?.[k] ?? ''];
  }
  const sig = (p) => JSON.stringify((p?.contacts || []).map((c) => Object.keys(CONTACT_COLS).map((k) => c[k] || '')));
  if (sig(a) !== sig(b)) d.contacts = [(a?.contacts || []).map((c) => c.name), (b?.contacts || []).map((c) => c.name)];
  return d;
}

export function createStore(db, { kind = 'postgres', persistent = true } = {}) {
  let ready;
  const init = () => (ready ||= (async () => {
    for (const stmt of SCHEMA.split(';').map((x) => x.trim()).filter(Boolean)) await db.query(stmt);
  })());
  const q = async (sql, params) => { await init(); return (await db.query(sql, params)).rows; };
  const tx = async (fn) => { await init(); return db.tx(fn); };

  async function logosFor(rq, ids) {
    if (!ids.length) return {};
    const rows = await rq('SELECT partner_id, variant, width, height, updated_at FROM partner_logo WHERE partner_id = ANY($1::uuid[])', [ids]);
    const by = {};
    for (const l of rows) (by[l.partner_id] ||= []).push(l);
    return by;
  }
  async function contactsFor(rq, ids) {
    if (!ids.length) return {};
    const rows = await rq('SELECT * FROM partner_contact WHERE partner_id = ANY($1::uuid[]) ORDER BY sort, name', [ids]);
    const by = {};
    for (const c of rows) (by[c.partner_id] ||= []).push(c);
    return by;
  }
  const PARTNER_SELECT = `SELECT p.*, cu.nickname AS created_by_name, uu.nickname AS updated_by_name FROM partner p
    LEFT JOIN app_user cu ON cu.id = p.created_by LEFT JOIN app_user uu ON uu.id = p.updated_by`;

  async function writeContacts(rq, partnerId, contacts) {
    await rq('DELETE FROM partner_contact WHERE partner_id = $1', [partnerId]);
    let i = 0;
    for (const c of contacts) {
      await rq(`INSERT INTO partner_contact (partner_id, role, name, gender, title_id, title_en, phone, email, office_address, sort)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [partnerId, c.role, c.name, c.gender || 'x', c.titleId || '', c.titleEn || '', c.phone || '', c.email || '', c.officeAddress || '', i++]);
    }
  }
  async function getPartnerWith(rq, id) {
    if (!isUuid(id)) return null;
    const rows = await rq(`${PARTNER_SELECT} WHERE p.id = $1`, [id]);
    if (!rows[0]) return null;
    return rowToPartner(rows[0], (await contactsFor(rq, [id]))[id] || [], (await logosFor(rq, [id]))[id] || []);
  }
  async function auditWith(rq, actor, action, entity, entityId, summary = '', diff = null) {
    await rq(`INSERT INTO audit_log (actor_id, actor_name, role, action, entity, entity_id, summary, diff)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [actor?.id || null, actor?.name || 'Unknown', actor?.role || 'visitor', action, entity, entityId ? String(entityId) : null,
      summary, diff ? jsonForDb(diff) : null]);
  }

  const store = {
    kind, persistent, init,

    /* ----- settings ----- */
    async getSetting(key) { return (await q('SELECT value FROM app_setting WHERE key = $1', [key]))[0]?.value ?? null; },
    async setSetting(key, value, actor) {
      await q(`INSERT INTO app_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
               ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [key, jsonForDb(value), actor?.id || null]);
    },
    /** Insert only if missing; returns the stored value (safe when several instances start at once). */
    async initSetting(key, value) {
      await q('INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, JSON.stringify(value)]);
      return store.getSetting(key);
    },
    async getConfig() { return withDefaults(await store.getSetting('config') || {}); },
    async setConfig(patch, actor) {
      const before = await store.getConfig();
      const next = applyPatch(before, patch);
      await store.setSetting('config', next, actor);
      await store.audit(actor, 'settings.update', 'setting', 'config', 'Changed signatories or links');
      return next;
    },

    /* ----- people ----- */
    /** Find or create the user row for a nickname; returns its id (or null without a nickname). */
    async touchUser(nickname, fullName) {
      const n = String(nickname || '').trim().slice(0, 40);
      if (!n) return null;
      const rows = await q(`INSERT INTO app_user (nickname, full_name) VALUES ($1, NULLIF($2, ''))
        ON CONFLICT ((lower(nickname))) DO UPDATE SET last_seen_at = now(),
          full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), app_user.full_name)
        RETURNING id`, [n, String(fullName || '').trim().slice(0, 120)]);
      return rows[0].id;
    },

    /* ----- partners ----- */
    async listPartners({ q: search = '', includeDeleted = false } = {}) {
      const words = String(search).toLowerCase().split(/\s+/).filter(Boolean);
      const params = []; const where = [];
      if (!includeDeleted) where.push('p.deleted_at IS NULL');
      for (const w of words) {
        params.push(`%${w}%`);
        where.push(`(lower(p.name || ' ' || p.address || ' ' || p.sector_en || ' ' || p.sector_id) LIKE $${params.length}
          OR EXISTS (SELECT 1 FROM partner_contact c WHERE c.partner_id = p.id AND lower(c.name || ' ' || c.email) LIKE $${params.length}))`);
      }
      const rows = await q(`${PARTNER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY lower(p.name) LIMIT 1000`, params);
      const ids = rows.map((r) => r.id);
      const by = await contactsFor(q, ids); const lg = await logosFor(q, ids);
      return rows.map((r) => rowToPartner(r, by[r.id] || [], lg[r.id] || []));
    },
    getPartner: (id) => getPartnerWith(q, id),

    async createPartner(p, actor) {
      return tx(async (t) => {
        const dup = await t('SELECT id FROM partner WHERE lower(name) = lower($1) AND deleted_at IS NULL', [p.name]);
        if (dup[0]) throw new Conflict(`"${p.name}" is already in the partner database.`, { existingId: dup[0].id });
        const rows = await t(`INSERT INTO partner (name, address, postal_code, sector_id, sector_en, bank_name, bank_account, bank_holder, notes, created_by, updated_by,
            category, exclusive_type, no_logo_obligation, year, stakeholder_group, market_research_date, contract_start, contract_end, outreach, profile)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
        [p.name, p.address || '', p.postalCode || '', p.sectorId || '', p.sectorEn || '', p.bankName || '', p.bankAccount || '', p.bankHolder || '', p.notes || '', actor?.id || null,
          p.category || '', p.exclusiveType || '', !!p.noLogoObligation, p.year ?? null,
          ...Object.keys(EXTRA_COLS).map((k) => p[k] || ''), jsonForDb({ ...emptyProfile(), ...pickProfile(p) })]);
        const id = rows[0].id;
        await writeContacts(t, id, p.contacts || []);
        await auditWith(t, actor, 'partner.create', 'partner', id, `Added ${p.name}`);
        return getPartnerWith(t, id);
      });
    },

    /** Update a partner. `version` must match the one the editor loaded, or a Conflict is thrown. */
    async updatePartner(id, p, version, actor) {
      return tx(async (t) => {
        const before = await getPartnerWith(t, id);
        if (!before || before.deletedAt) return null;
        if (version != null && Number(version) !== before.version) {
          throw new Conflict(`${before.updatedBy || 'Someone'} changed ${before.name} after you opened it. Reload to see their changes, then edit again.`,
            { current: before });
        }
        if (p.name.toLowerCase() !== before.name.toLowerCase()) {
          const dup = await t('SELECT id FROM partner WHERE lower(name) = lower($1) AND deleted_at IS NULL AND id <> $2', [p.name, id]);
          if (dup[0]) throw new Conflict(`"${p.name}" is already in the partner database.`, { existingId: dup[0].id });
        }
        await t(`UPDATE partner SET name=$2, address=$3, postal_code=$4, sector_id=$5, sector_en=$6, bank_name=$7, bank_account=$8,
          bank_holder=$9, notes=$10, updated_by=$11, updated_at=now(), version = version + 1,
          category=$12, exclusive_type=$13, no_logo_obligation=$14, year=$15,
          stakeholder_group=$16, market_research_date=$17, contract_start=$18, contract_end=$19, outreach=$20, profile=$21 WHERE id = $1`,
        [id, p.name, p.address || '', p.postalCode || '', p.sectorId || '', p.sectorEn || '', p.bankName || '', p.bankAccount || '', p.bankHolder || '', p.notes || '', actor?.id || null,
          p.category ?? before.category, p.exclusiveType ?? before.exclusiveType, p.noLogoObligation ?? before.noLogoObligation,
          p.year === undefined ? before.year : p.year,
          ...Object.keys(EXTRA_COLS).map((k) => (p[k] === undefined ? before[k] : p[k]) || ''),
          jsonForDb({ ...pickProfile(before), ...pickProfile(p) })]);
        await writeContacts(t, id, p.contacts || []);
        const after = await getPartnerWith(t, id);
        const diff = partnerDiff(before, after);
        if (Object.keys(diff).length) await auditWith(t, actor, 'partner.update', 'partner', id, `Edited ${after.name}: ${Object.keys(diff).join(', ')}`, diff);
        return after;
      });
    },

    async deletePartner(id, actor) {
      return tx(async (t) => {
        const rows = await t('UPDATE partner SET deleted_at = now(), updated_by = $2, version = version + 1 WHERE id = $1 AND deleted_at IS NULL RETURNING name', [id, actor?.id || null]);
        if (!rows[0]) return false;
        await auditWith(t, actor, 'partner.delete', 'partner', id, `Removed ${rows[0].name}`);
        return true;
      });
    },
    async restorePartner(id, actor) {
      return tx(async (t) => {
        const p = await getPartnerWith(t, id);
        if (!p?.deletedAt) return null;
        const dup = await t('SELECT id FROM partner WHERE lower(name) = lower($1) AND deleted_at IS NULL', [p.name]);
        if (dup[0]) throw new Conflict(`Another partner named "${p.name}" exists now. Rename or remove it first.`);
        await t('UPDATE partner SET deleted_at = NULL, updated_by = $2, updated_at = now(), version = version + 1 WHERE id = $1', [id, actor?.id || null]);
        await auditWith(t, actor, 'partner.restore', 'partner', id, `Restored ${p.name}`);
        return getPartnerWith(t, id);
      });
    },

    /** Start a new contract period for a partner whose contract ended ("re-raise"). */
    async reraisePartner(id, start, end, actor) {
      return tx(async (t) => {
        const before = await getPartnerWith(t, id);
        if (!before || before.deletedAt) return null;
        // ESSM: the new period is a "Re-raise" sale, written in the month it starts
        const essm = { ...(before.essm || {}), reraised: [...new Set([...(before.essm?.reraised || []), start])] };
        await t(`UPDATE partner SET contract_start = $2, contract_end = $3, updated_by = $4, updated_at = now(), version = version + 1, essm = $5 WHERE id = $1`,
          [id, start, end, actor?.id || null, jsonForDb(essm)]);
        await auditWith(t, actor, 'partner.reraise', 'partner', id,
          `Re-raised ${before.name}: ${start} to ${end}${before.contractEnd ? ` (previous contract ended ${before.contractEnd})` : ''}`,
          { contractStart: [before.contractStart, start], contractEnd: [before.contractEnd, end] });
        return getPartnerWith(t, id);
      });
    },

    /** ESSM bookkeeping (server-managed): rows written per contract period, re-raises, and name confirmations. */
    async setEssm(id, essm) {
      await q('UPDATE partner SET essm = $2 WHERE id = $1', [id, jsonForDb(essm)]);
    },

    /** Permanently delete a partner (developers). Its documents stay in History, unlinked. */
    async purgePartner(id, actor) {
      return tx(async (t) => {
        const rows = await t('DELETE FROM partner WHERE id = $1 RETURNING name', [id]);
        if (!rows[0]) return false;
        await auditWith(t, actor, 'partner.purge', 'partner', id, `Deleted ${rows[0].name} permanently`);
        return true;
      });
    },

    /* ----- shared files (the AIESEC stamp) ----- */
    async getAsset(name) {
      const r = (await q('SELECT mime, data, updated_at FROM app_asset WHERE name = $1', [name]))[0];
      return r ? { mime: r.mime, bytes: Buffer.from(r.data), updatedAt: iso(r.updated_at) } : null;
    },
    async deleteAsset(name) { await q('DELETE FROM app_asset WHERE name = $1', [name]); },
    async deleteAssetsExcept(prefix, keep) {
      const rows = await q('SELECT name FROM app_asset WHERE name LIKE $1', [`${prefix}%`]);
      for (const r of rows) if (!keep.has(r.name)) await q('DELETE FROM app_asset WHERE name = $1', [r.name]);
    },
    async setAsset(name, asset, actor) {
      await q(`INSERT INTO app_asset (name, mime, data, updated_by, updated_at) VALUES ($1,$2,$3,$4, now())
               ON CONFLICT (name) DO UPDATE SET mime=EXCLUDED.mime, data=EXCLUDED.data, updated_by=EXCLUDED.updated_by, updated_at=now()`,
      [name, asset.mime, asset.bytes, actor?.id || null]);
      await store.audit(actor, 'asset.update', 'setting', name, `Replaced the ${name}`);
    },

    /* ----- logos ----- */
    async setLogo(partnerId, variant, logo, actor) {
      return tx(async (t) => {
        const p = (await t('SELECT name FROM partner WHERE id = $1 AND deleted_at IS NULL', [partnerId]))[0];
        if (!p) return null;
        await t(`INSERT INTO partner_logo (partner_id, variant, mime, data, width, height, source_url, updated_by, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
                 ON CONFLICT (partner_id, variant) DO UPDATE SET mime=EXCLUDED.mime, data=EXCLUDED.data, width=EXCLUDED.width, height=EXCLUDED.height,
                   source_url=EXCLUDED.source_url, updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [partnerId, variant, logo.mime, logo.bytes, logo.width || 0, logo.height || 0, logo.sourceUrl || null, actor?.id || null]);
        await t('UPDATE partner SET updated_at = now(), updated_by = $2 WHERE id = $1', [partnerId, actor?.id || null]);
        const label = { color: 'logo', dark: 'dark-mode logo', mono: 'black & white logo' }[variant];
        await auditWith(t, actor, 'partner.logo', 'partner', partnerId, `Updated the ${label} of ${p.name}`);
        return true;
      });
    },
    async getLogo(partnerId, variant) {
      if (!isUuid(partnerId)) return null;
      const r = (await q('SELECT mime, data, updated_at FROM partner_logo WHERE partner_id = $1 AND variant = $2', [partnerId, variant]))[0];
      return r ? { mime: r.mime, bytes: Buffer.from(r.data), updatedAt: iso(r.updated_at) } : null;
    },
    async deleteLogo(partnerId, variant, actor) {
      return tx(async (t) => {
        const rows = await t('DELETE FROM partner_logo WHERE partner_id = $1 AND variant = $2 RETURNING partner_id', [partnerId, variant]);
        if (!rows[0]) return false;
        const p = (await t('SELECT name FROM partner WHERE id = $1', [partnerId]))[0];
        await auditWith(t, actor, 'partner.logo_delete', 'partner', partnerId, `Removed the ${variant} logo of ${p?.name || 'a partner'}`);
        return true;
      });
    },

    /** After an LoA: create the partner, or fill in what the LoA says about an existing one. Returns the partner id. */
    async savePartnerFromLoa(p, actor, year = null) {
      const existing = (await q('SELECT id FROM partner WHERE lower(name) = lower($1) AND deleted_at IS NULL', [p.name]))[0];
      if (!existing) return (await store.createPartner({ ...p, category: p.category || '', year, picAiesec: p.picAiesec || (actor?.name && actor.name !== 'Unknown' ? actor.name : '') }, actor)).id;
      const cur = await store.getPartner(existing.id);
      const merged = { ...cur };
      for (const k of [...Object.keys(PARTNER_COLS), 'contractStart', 'contractEnd']) if (p[k]) merged[k] = p[k];
      if (!cur.category && p.category) merged.category = p.category;
      if (p.noLogoObligation) merged.noLogoObligation = true;
      // The LoA is the latest word on who represents and coordinates; other contacts are kept.
      const roles = new Set(p.contacts.map((c) => c.role));
      merged.contacts = [...p.contacts, ...cur.contacts.filter((c) => !roles.has(c.role))];
      if (roles.has('representative') && !roles.has('coordinator')) {
        merged.contacts = merged.contacts.filter((c) => c.role !== 'coordinator'); // LoA says the rep coordinates
      }
      await store.updatePartner(cur.id, merged, null, actor);
      return cur.id;
    },

    /* ----- documents ----- */
    async listDocuments({ q: search = '', includeDev = false } = {}) {
      const words = String(search).toLowerCase().split(/\s+/).filter(Boolean);
      const params = []; const where = ['d.deleted_at IS NULL'];
      if (!includeDev) where.push('NOT d.is_dev');
      const KIND_WORDS = `CASE d.kind WHEN 'mom' THEN 'mom minutes of meeting' WHEN 'loa_monetary' THEN 'loa monetary' ELSE 'loa non-monetary' END`;
      for (const w of words) {
        params.push(`%${w}%`);
        where.push(`lower(concat_ws(' ', ${KIND_WORDS}, d.status, d.title, d.letter_number, d.purpose, d.pic_nickname, d.dept, d.filename)) LIKE $${params.length}`);
      }
      const rows = await q(`SELECT d.id, d.kind, d.status, d.title, d.letter_number, d.purpose, d.signer_dept, d.partner_id, d.pic_nickname,
        d.dept, d.filename, d.size, d.is_dev, d.created_at FROM document d WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC LIMIT 500`, params);
      return rows.map(rowToDocument);
    },

    async addDocument(doc, buffer, actor) {
      return tx(async (t) => {
        const rows = await t(`INSERT INTO document (kind, status, title, letter_number, purpose, signer_dept, partner_id, pic_id, pic_nickname,
            dept, filename, size, form_snapshot, docx, is_dev, created_by${doc.createdAt ? ', created_at' : ''})
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$8${doc.createdAt ? ', $16' : ''}) RETURNING *`,
        [doc.kind, doc.status, doc.title, doc.number || null, doc.purpose || null, doc.signer || null, doc.partnerId || null,
          actor?.id || null, doc.pic || actor?.name || 'Unknown', doc.dept || null, doc.filename, buffer ? buffer.length : 0,
          jsonForDb(doc.form || {}), buffer, !!doc.dev, ...(doc.createdAt ? [doc.createdAt] : [])]);
        const d = rows[0];
        if (doc.kind === 'mom' && doc.meeting) {
          await t('INSERT INTO mom_meeting (document_id, meeting_name, meeting_date) VALUES ($1,$2,$3)', [d.id, doc.meeting.name, doc.meeting.date]);
          let i = 0;
          for (const a of doc.meeting.attendees || []) {
            await t(`INSERT INTO mom_attendee (document_id, name, role, is_external, is_chair, is_note_taker, is_rep, sort)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [d.id, a.name, a.role || '', !!a.external, !!a.chair, !!a.noteTaker, !!a.rep, i++]);
          }
        }
        if (!doc.imported) {
          await auditWith(t, actor, 'document.create', 'document', d.id,
            `${KIND_LABEL[doc.kind]} ${doc.status}${doc.dev ? ' (dev)' : ''}: ${doc.title}`);
        }
        return rowToDocument(d);
      });
    },
    /** Permanently delete a document from History (developers), file included. */
    async deleteDocument(id, actor) {
      if (!isUuid(id)) return false;
      return tx(async (t) => {
        const rows = await t('DELETE FROM document WHERE id = $1 RETURNING title, kind, status', [id]);
        if (!rows[0]) return false;
        await auditWith(t, actor, 'document.delete', 'document', id, `Deleted ${KIND_LABEL[rows[0].kind]} ${rows[0].status}: ${rows[0].title}`);
        return true;
      });
    },
    async getDocument(id) {
      if (!isUuid(id)) return null;
      const r = (await q('SELECT * FROM document WHERE id = $1 AND deleted_at IS NULL', [id]))[0];
      if (!r) return null;
      return { meta: rowToDocument(r), buffer: r.docx ? Buffer.from(r.docx) : null };
    },

    /* ----- audit ----- */
    audit: (actor, action, entity, entityId, summary, diff) => auditWith(q, actor, action, entity, entityId, summary, diff),
    /* ----- feedback ----- */
    async addFeedback(f) {
      return (await q('INSERT INTO feedback (text, rating, by_name, functional, ip_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id', [f.text, f.rating ?? null, f.name, f.functional, f.ipHash]))[0].id;
    },
    async recentFeedbackCount(ipHash) {
      return Number((await q("SELECT count(*)::int AS n FROM feedback WHERE ip_hash = $1 AND created_at > now() - interval '1 hour'", [ipHash]))[0].n);
    },
    async setFeedbackStatus(id, status) { await q('UPDATE feedback SET email_status = $2 WHERE id = $1', [id, String(status).slice(0, 300)]); },
    async getFeedback(id) {
      const r = (await q('SELECT id, text, rating, by_name, functional, email_status, created_at FROM feedback WHERE id = $1', [id]))[0];
      return r ? { id: r.id, text: r.text, rating: r.rating ?? null, name: r.by_name, functional: r.functional, emailStatus: r.email_status, createdAt: iso(r.created_at) } : null;
    },
    async deleteFeedback(id) { return (await q('DELETE FROM feedback WHERE id = $1 RETURNING id', [id])).length > 0; },
    async listFeedback(limit = 200) {
      const rows = await q('SELECT id, text, rating, by_name, functional, email_status, created_at FROM feedback ORDER BY created_at DESC LIMIT $1', [limit]);
      return rows.map((r) => ({ id: r.id, text: r.text, rating: r.rating ?? null, name: r.by_name, functional: r.functional, emailStatus: r.email_status, createdAt: iso(r.created_at) }));
    },

    /** One partner's changes, newest first: who, when, what (field names; values stay out). */
    async partnerHistory(id, limit = 50) {
      const rows = await q(`SELECT id, actor_name, role, action, summary, diff, at FROM audit_log
        WHERE entity = 'partner' AND entity_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, [String(id), Math.min(200, limit)]);
      return rows.map((r) => ({ id: Number(r.id), actor: r.actor_name, dev: r.role === 'developer', action: r.action,
        fields: r.diff && typeof r.diff === 'object' ? Object.keys(typeof r.diff === 'string' ? JSON.parse(r.diff) : r.diff) : [], summary: r.summary, at: iso(r.at) }));
    },
    async listAudit(limit = 100) {
      const rows = await q('SELECT id, actor_name, role, action, entity, entity_id, summary, at FROM audit_log ORDER BY at DESC, id DESC LIMIT $1', [Math.min(500, limit)]);
      return rows.map((r) => ({ id: Number(r.id), actor: r.actor_name, role: r.role, action: r.action, entity: r.entity, entityId: r.entity_id, summary: r.summary, at: iso(r.at) }));
    },

    /* ----- login attempts (shared across serverless instances) ----- */
    async attemptState(key) {
      const r = (await q('SELECT failures, locked_until FROM login_attempt WHERE key = $1', [key]))[0];
      return { failures: r?.failures || 0, lockedUntil: r?.locked_until && new Date(r.locked_until) > new Date() ? iso(r.locked_until) : null };
    },
    /** Count a wrong password. After `max` failures the key is locked for `lockMinutes`, then the count starts again. */
    async recordFailure(key, max, lockMinutes) {
      const r = (await q(`INSERT INTO login_attempt (key, failures, updated_at) VALUES ($1, 1, now())
        ON CONFLICT (key) DO UPDATE SET
          failures = CASE WHEN login_attempt.locked_until IS NOT NULL AND login_attempt.locked_until <= now() THEN 1 ELSE login_attempt.failures + 1 END,
          locked_until = CASE WHEN login_attempt.locked_until IS NOT NULL AND login_attempt.locked_until <= now() THEN NULL ELSE login_attempt.locked_until END,
          updated_at = now()
        RETURNING failures`, [key]))[0];
      if (r.failures >= max) {
        const l = (await q(`UPDATE login_attempt SET locked_until = now() + make_interval(mins => $2) WHERE key = $1 RETURNING locked_until`, [key, lockMinutes]))[0];
        return { failures: r.failures, lockedUntil: iso(l.locked_until) };
      }
      return { failures: r.failures, lockedUntil: null };
    },
    async clearFailures(key) { await q('DELETE FROM login_attempt WHERE key = $1', [key]); },

    async isEmpty() {
      const r = (await q('SELECT (SELECT count(*) FROM partner) + (SELECT count(*) FROM document) AS n'))[0];
      return Number(r.n) === 0;
    },
  };
  return store;
}

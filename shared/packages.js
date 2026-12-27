// Partnership packages (ER and BD). The defaults are below; developers can edit them in Settings
// (stored in app_setting 'packages'). Used by the LoA form, the live preview and the server.
//
// A set:   { id, label, dept: 'ER'|'BD', monetary, tiers: [{ id, label, metal, fee }], points: [...] }
// A point: { key, label, type: 'count'|'check'|'size', id, en, mirrorId?, mirrorEn?, values: { [tierId]: value } }
//   id / en are the Indonesian / English point with placeholders:
//     {n}     the count, written "2 (dua)" / "2 (two)"     (type 'count'; 0 or empty leaves the point out)
//     {size}  L / M / S, written "besar" / "large" etc.    (type 'size'; empty leaves the point out)
//     {month} the agreement's start month, or "[bulan tahun]" / "[month year]" until it is set
//   type 'check' points are in the package when their value is true.
//   mirrorId / mirrorEn: the same benefit given back by the partner ("Same as package"), same placeholders.
import { terbilang, words } from './logic.js';

export const METALS = ['bronze', 'silver', 'gold', 'platinum'];
export const SIZES = { L: { id: 'besar', en: 'large' }, M: { id: 'sedang', en: 'medium' }, S: { id: 'kecil', en: 'small' } };

const t3 = (ids, b, s, g) => ({ [ids[0]]: b, [ids[1]]: s, [ids[2]]: g });
const ER_TIERS = ['bronze', 'silver', 'gold'];
const BD_ANNUAL = ['bronze', 'gold', 'platinum'];
const BD_MEDIA = ['bronze', 'silver', 'gold'];

export const DEFAULT_PACKAGES = {
  sets: [
    {
      id: 'er-media', label: 'ER · Media partner', dept: 'ER', monetary: false,
      tiers: [{ id: 'bronze', label: 'Bronze', metal: 'bronze', fee: null }, { id: 'silver', label: 'Silver', metal: 'silver', fee: null }, { id: 'gold', label: 'Gold', metal: 'gold', fee: null }],
      points: [
        { key: 'story', label: 'Story', type: 'count', values: t3(ER_TIERS, 1, 1, 2),
          id: 'Mengunggah Instagram Story yang mempromosikan acara PIHAK KEDUA sebanyak maksimal {n} kali per bulan, dimulai dari {month} sampai akhir masa kerja sama.',
          en: "Post Instagram Stories promoting the SECOND PARTY's events at most {n} times per month, starting from {month} until the end of the cooperation period.",
          mirrorId: 'PIHAK KEDUA mengunggah Instagram Story yang mempromosikan acara PIHAK PERTAMA sebanyak maksimal {n} kali per bulan, dimulai dari {month} sampai akhir masa kerja sama.',
          mirrorEn: "The SECOND PARTY posts Instagram Stories promoting the FIRST PARTY's events at most {n} times per month, starting from {month} until the end of the cooperation period." },
        { key: 'broadcast', label: 'Broadcast', type: 'count', values: t3(ER_TIERS, 1, 2, 3),
          id: 'Membagikan informasi acara PIHAK KEDUA melalui grup LINE internal PIHAK PERTAMA sebanyak maksimal {n} kali per bulan, dimulai dari {month} sampai akhir masa kerja sama.',
          en: "Share information about the SECOND PARTY's events through the FIRST PARTY's internal LINE groups at most {n} times per month, starting from {month} until the end of the cooperation period.",
          mirrorId: 'PIHAK KEDUA membagikan informasi acara PIHAK PERTAMA melalui kanal komunikasi internal PIHAK KEDUA (grup/broadcast) sebanyak maksimal {n} kali per bulan, dimulai dari {month} sampai akhir masa kerja sama.',
          mirrorEn: "The SECOND PARTY shares information about the FIRST PARTY's events through the SECOND PARTY's internal communication channels (groups/broadcasts) at most {n} times per month, starting from {month} until the end of the cooperation period." },
        { key: 'logo', label: 'Logo', type: 'check', values: t3(ER_TIERS, true, true, true),
          id: 'Mencantumkan logo PIHAK KEDUA pada daftar media partner dalam publikasi acara PIHAK PERTAMA.',
          en: "Place the SECOND PARTY's logo on the media partner list in the FIRST PARTY's event publications.",
          mirrorId: 'PIHAK KEDUA mencantumkan logo PIHAK PERTAMA pada daftar media partner dalam publikasi acara PIHAK KEDUA.',
          mirrorEn: "The SECOND PARTY places the FIRST PARTY's logo on the media partner list in the SECOND PARTY's event publications." },
      ],
    },
    {
      id: 'bd-annual', label: 'BD · Annual partnership', dept: 'BD', monetary: true,
      tiers: [{ id: 'bronze', label: 'Bronze', metal: 'bronze', fee: 27500000 }, { id: 'gold', label: 'Gold', metal: 'gold', fee: 35500000 }, { id: 'platinum', label: 'Platinum', metal: 'platinum', fee: 42500000 }],
      points: [
        { key: 'logoBooklet', label: 'Booklet/banner logo', type: 'size', values: t3(BD_ANNUAL, 'M', 'M', 'L'),
          id: 'Mencantumkan logo PIHAK KEDUA berukuran {size} pada booklet dan banner acara PIHAK PERTAMA.',
          en: "Display the SECOND PARTY's logo in {size} size on the FIRST PARTY's event booklet and banner." },
        { key: 'logoLiveReport', label: 'Live report logo', type: 'size', values: t3(BD_ANNUAL, 'M', 'M', 'L'),
          id: 'Mencantumkan logo PIHAK KEDUA berukuran {size} pada templat Instagram Story live report PIHAK PERTAMA.',
          en: "Display the SECOND PARTY's logo in {size} size on the FIRST PARTY's Instagram Story live report template." },
        { key: 'logoAnnouncement', label: 'Announcement logo', type: 'size', values: t3(BD_ANNUAL, 'M', 'M', 'L'),
          id: 'Mencantumkan logo PIHAK KEDUA berukuran {size} pada pengumuman acara PIHAK PERTAMA.',
          en: "Display the SECOND PARTY's logo in {size} size on the FIRST PARTY's event announcements." },
        { key: 'logoSurvey', label: 'Survey logo', type: 'size', values: t3(BD_ANNUAL, 'M', 'M', 'L'),
          id: 'Mencantumkan logo PIHAK KEDUA berukuran {size} pada survei acara PIHAK PERTAMA.',
          en: "Display the SECOND PARTY's logo in {size} size on the FIRST PARTY's event survey." },
        { key: 'logoFeeds', label: 'Feeds logo', type: 'size', values: t3(BD_ANNUAL, 'M', 'M', 'L'),
          id: 'Mencantumkan logo PIHAK KEDUA berukuran {size} pada unggahan Instagram feeds AIESEC in UI (poster pembukaan pendaftaran).',
          en: "Display the SECOND PARTY's logo in {size} size on AIESEC in UI's Instagram feed posts (open registration poster)." },
        { key: 'adlibs', label: 'Ad libs', type: 'check', values: t3(BD_ANNUAL, true, true, true),
          id: 'Memberikan kesempatan ad libs dan product placement kepada PIHAK KEDUA sebanyak 1 (satu) kali.',
          en: 'Give the SECOND PARTY ad libs and product placement 1 (one) time.' },
        { key: 'speaking', label: 'Speaking session', type: 'check', values: t3(BD_ANNUAL, false, false, true),
          id: 'Memberikan sesi berbicara (speaking session) kepada PIHAK KEDUA pada Local Conference PIHAK PERTAMA.',
          en: "Give the SECOND PARTY a speaking session at the FIRST PARTY's Local Conference." },
        { key: 'companyVisit', label: 'Mini company visit', type: 'check', values: t3(BD_ANNUAL, false, false, true),
          id: 'Memberikan kesempatan mini company visit kepada PIHAK KEDUA pada Local Conference PIHAK PERTAMA.',
          en: "Give the SECOND PARTY a mini company visit at the FIRST PARTY's Local Conference." },
        { key: 'storyAnnouncement', label: 'Story announcement', type: 'count', values: t3(BD_ANNUAL, 1, 1, 2),
          id: 'Mencantumkan logo PIHAK KEDUA pada pengumuman Instagram Story AIESEC in UI sebanyak {n} kali.',
          en: "Display the SECOND PARTY's logo on AIESEC in UI's Instagram Story announcements {n} times." },
      ],
    },
    {
      id: 'bd-media', label: 'BD · Media partnership', dept: 'BD', monetary: true,
      tiers: [{ id: 'bronze', label: 'Bronze', metal: 'bronze', fee: 2000000 }, { id: 'silver', label: 'Silver', metal: 'silver', fee: 4000000 }, { id: 'gold', label: 'Gold', metal: 'gold', fee: 7000000 }],
      points: [
        { key: 'feeds', label: 'Feeds', type: 'count', values: t3(BD_MEDIA, 0, 1, 1),
          id: 'Mengunggah konten Instagram feeds tentang PIHAK KEDUA melalui akun @besignificant.ui sebanyak {n} kali.',
          en: 'Publish Instagram feed content about the SECOND PARTY on the @besignificant.ui account {n} times.' },
        { key: 'story', label: 'Story', type: 'count', values: t3(BD_MEDIA, 1, 1, 2),
          id: 'Mengunggah Instagram Story tentang PIHAK KEDUA melalui akun @besignificant.ui sebanyak {n} kali.',
          en: 'Post Instagram Stories about the SECOND PARTY on the @besignificant.ui account {n} times.' },
        { key: 'reels', label: 'Reels', type: 'count', values: t3(BD_MEDIA, 0, 0, 1),
          id: 'Mengunggah Instagram Reels tentang PIHAK KEDUA melalui akun @besignificant.ui sebanyak {n} kali.',
          en: 'Publish Instagram Reels about the SECOND PARTY on the @besignificant.ui account {n} times.' },
        { key: 'network', label: 'Student network', type: 'check', values: t3(BD_MEDIA, true, true, true),
          id: 'Memberikan akses jaringan mahasiswa (student network access) PIHAK PERTAMA kepada PIHAK KEDUA.',
          en: "Give the SECOND PARTY access to the FIRST PARTY's student network." },
      ],
    },
  ],
};

/* ---------------- values ---------------- */
export const countText = (n, lang) => `${n} (${lang === 'id' ? terbilang(n) : words(n)})`;
export function valueText(point, v, lang) {
  if (point.type === 'count') return Number(v) > 0 ? countText(Number(v), lang) : null;
  if (point.type === 'size') return SIZES[v]?.[lang] || null;
  return v ? '' : null; // check
}
const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthText(startDate, lang) {
  if (!startDate) return lang === 'id' ? '[bulan tahun]' : '[month year]';
  const d = new Date(`${startDate}T00:00:00`);
  return `${(lang === 'id' ? MONTHS_ID : MONTHS_EN)[d.getMonth()]} ${d.getFullYear()}`;
}
const fill = (tpl, v, month) => tpl.replace('{n}', v ?? '').replace('{size}', v ?? '').replace('{month}', month);

/** The points of one tier (left out: counts of 0, unticked checks, empty sizes). */
export function tierPoints(set, tierId, startDate) {
  const out = [];
  for (const p of set.points) {
    const v = p.values?.[tierId];
    const vid = valueText(p, v, 'id'); const ven = valueText(p, v, 'en');
    if (vid === null) continue;
    out.push({ id: fill(p.id, vid, monthText(startDate, 'id')), en: fill(p.en, ven, monthText(startDate, 'en')) });
  }
  return out;
}

/* ---------------- recognising package points in a list ---------------- */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const VALUE_RE = { count: '\\d+ \\([^)]*\\)', size: 'besar|sedang|kecil|large|medium|small' };
const cache = new Map();
/** A regex for a point template: the value is group "v", the month group "m". */
export function templateRe(tpl, type) {
  const k = `${type}|${tpl}`;
  if (!cache.has(k)) {
    let src = esc(String(tpl).trim());
    src = src.replace(esc('{n}'), `(?<v>${VALUE_RE.count})`).replace(esc('{size}'), `(?<v>${VALUE_RE.size})`).replace(esc('{month}'), '(?<m>.+?)');
    cache.set(k, new RegExp(`^${src}$`, 'd'));
  }
  return cache.get(k);
}
const templates = (sets, mirror) => sets.flatMap((s) => s.points.flatMap((p) => {
  const id = mirror ? p.mirrorId : p.id; const en = mirror ? p.mirrorEn : p.en;
  return id && en ? [{ set: s, point: p, id, en }] : [];
}));
const matchAny = (line, sets, mirror) => templates(sets, mirror).find((x) => templateRe(x.id, x.point.type).test(String(line).trim()));

const rowsOf = (idText, enText) => {
  const a = String(idText || '').split('\n'), b = String(enText || '').split('\n');
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ id: a[i] || '', en: b[i] || '' }));
};
const join = (rows) => ({ id: rows.map((r) => r.id).join('\n'), en: rows.map((r) => r.en).join('\n') });
const keep = (r) => r.id.trim() || r.en.trim();

/* ---------------- proker partners: no logo placement anywhere ---------------- */
export const LOGO_RE = /\blogo/i;
/** A package point about placing the partner's logo (sized logo points, or any point that says "logo"). */
export const isLogoPoint = (p) => p.type === 'size' || LOGO_RE.test(`${p.label} ${p.id} ${p.en}`);
/** The same set without its logo points (what a proker partner can get). */
export const withoutLogo = (set) => set && { ...set, points: set.points.filter((p) => !isLogoPoint(p)) };
/** Split obligation rows into those without and with a logo mention. */
export function splitLogo(idText, enText) {
  const rows = rowsOf(idText, enText).filter(keep);
  const isLogo = (r) => LOGO_RE.test(`${r.id} ${r.en}`);
  return { kept: join(rows.filter((r) => !isLogo(r))), removed: rows.filter(isLogo) };
}
/** Append rows (e.g. logo points brought back when "Proker" is unticked) that aren't package points. */
export function appendRows(idText, enText, rows, sets) {
  const extra = rows.filter((r) => !matchAny(r.id, sets, false));
  return join([...rowsOf(idText, enText).filter(keep), ...extra]);
}

/** Put a tier's points at the top of the First Party list, replacing any earlier package points (of any set). */
export function applyPackage(idText, enText, set, tierId, startDate, sets) {
  const rest = rowsOf(idText, enText).filter((r) => keep(r) && !matchAny(r.id, sets, false));
  return join([...tierPoints(set, tierId, startDate), ...rest]);
}

/** Second Party points mirroring the First Party's package points that have a mirror text (values and month as written there). */
export function mirrorPoints(obl1Id, obl1En, set) {
  const rows = rowsOf(obl1Id, obl1En);
  const out = [];
  for (const p of set.points) {
    if (!p.mirrorId || !p.mirrorEn) continue;
    const reId = templateRe(p.id, p.type), reEn = templateRe(p.en, p.type);
    const r = rows.find((x) => reId.test(x.id.trim()));
    if (!r) continue;
    const mi = r.id.trim().match(reId).groups || {};
    const me = r.en.trim().match(reEn)?.groups || {};
    out.push({ id: fill(p.mirrorId, mi.v, mi.m || monthText('', 'id')), en: fill(p.mirrorEn, me.v ?? mi.v, me.m || monthText('', 'en')) });
  }
  return out;
}
export function applyMirror(obl2Id, obl2En, points, sets) {
  const rest = rowsOf(obl2Id, obl2En).filter((r) => keep(r) && !matchAny(r.id, sets, true));
  return join([...points, ...rest]);
}
export const currentMirror = (obl2Id, obl2En, sets) => rowsOf(obl2Id, obl2En).filter((r) => matchAny(r.id, sets, true));
export const hasMirror = (set) => !!set?.points.some((p) => p.mirrorId && p.mirrorEn);

/** Fill "[bulan tahun]" / "[month year]" in package and mirror points once the start date is known. */
export function fillMonth(idText, enText, startDate, sets) {
  const mId = monthText(startDate, 'id'), mEn = monthText(startDate, 'en');
  return join(rowsOf(idText, enText).map((r) => (matchAny(r.id, sets, false) || matchAny(r.id, sets, true)
    ? { id: r.id.replace('[bulan tahun]', mId), en: r.en.replace('[month year]', mEn) } : r)));
}

/** Where to colour a package value in one line: [{ start, end, cls }], only while it still matches the tier. */
export function packageMarks(line, lang, set, tierId) {
  const tier = set?.tiers.find((x) => x.id === tierId);
  if (!tier) return [];
  const text = String(line);
  const lead = text.length - text.trimStart().length;
  for (const p of set.points) {
    if (p.type === 'check') continue;
    const want = valueText(p, p.values?.[tierId], lang);
    for (const tpl of [lang === 'id' ? p.id : p.en, lang === 'id' ? p.mirrorId : p.mirrorEn]) {
      if (!tpl) continue;
      const m = text.trim().match(templateRe(tpl, p.type));
      if (m?.groups?.v && m.groups.v === want) {
        const [s, e] = m.indices.groups.v;
        return [{ start: s + lead, end: e + lead, cls: `tier-${tier.metal}` }];
      }
    }
  }
  return [];
}

/** What a tier includes, one line per point: "2× Story", "Booklet & banner logo · L", "Logo". Fee first for paid sets. */
export function tierLines(set, tierId) {
  const tier = set.tiers.find((x) => x.id === tierId);
  const lines = tier?.fee ? [`Rp${Number(tier.fee).toLocaleString('id-ID')}`] : [];
  for (const p of set.points) {
    const v = p.values?.[tierId];
    if (p.type === 'count' && Number(v) > 0) lines.push(`${v}× ${p.label}`);
    else if (p.type === 'size' && SIZES[v]) lines.push(`${p.label} (${v})`);
    else if (p.type === 'check' && v) lines.push(p.label);
  }
  return lines;
}

/** Short summary for a tier card, e.g. "2× Story · 3× Broadcast" or the fee. */
export function tierSummary(set, tierId) {
  const tier = set.tiers.find((x) => x.id === tierId);
  if (tier?.fee) return `Rp${Number(tier.fee).toLocaleString('id-ID')}`;
  return set.points.filter((p) => p.type === 'count' && Number(p.values?.[tierId]) > 0)
    .map((p) => `${p.values[tierId]}× ${p.label}`).join(' · ');
}

/* ---------------- validation (server) ---------------- */
/** Packages saved before a built-in point got its "Same as package" text: add it (only where the point text is unchanged). */
export function withDefaultMirrors(pk) {
  if (!pk?.sets) return pk;
  return { ...pk, sets: pk.sets.map((set) => {
    const def = DEFAULT_PACKAGES.sets.find((d) => d.id === set.id);
    if (!def) return set;
    return { ...set, points: set.points.map((p) => {
      const d = def.points.find((x) => x.key === p.key);
      return !p.mirrorId && d?.mirrorId && d.id === p.id && d.en === p.en ? { ...p, mirrorId: d.mirrorId, mirrorEn: d.mirrorEn } : p;
    }) };
  }) };
}
export function cleanPackages(input) {
  const s = (v, max = 600) => String(v ?? '').trim().slice(0, max);
  const sets = Array.isArray(input?.sets) ? input.sets.slice(0, 12) : null;
  if (!sets?.length) return { error: 'There must be at least one package set.' };
  const out = [];
  const ids = new Set();
  for (const set of sets) {
    const id = s(set.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, '-') || `set-${out.length + 1}`;
    if (ids.has(id)) return { error: `Two package sets share the id "${id}".` };
    ids.add(id);
    const tiers = (Array.isArray(set.tiers) ? set.tiers : []).slice(0, 6).map((tr, i) => ({
      id: s(tr.id, 30).toLowerCase().replace(/[^a-z0-9-]/g, '-') || `tier-${i + 1}`,
      label: s(tr.label, 30) || `Tier ${i + 1}`,
      metal: METALS.includes(tr.metal) ? tr.metal : 'silver',
      fee: Number(String(tr.fee ?? '').replace(/\D/g, '')) || null,
    }));
    if (!tiers.length) return { error: `"${s(set.label)}" needs at least one tier.` };
    if (new Set(tiers.map((x) => x.id)).size !== tiers.length) return { error: `Tier ids in "${s(set.label)}" must be different.` };
    const points = [];
    for (const [i, p] of (Array.isArray(set.points) ? set.points : []).slice(0, 30).entries()) {
      const type = ['count', 'check', 'size'].includes(p.type) ? p.type : 'check';
      const pt = { key: s(p.key, 40) || `p${i + 1}`, label: s(p.label, 40) || `Point ${i + 1}`, type, id: s(p.id), en: s(p.en),
        mirrorId: s(p.mirrorId), mirrorEn: s(p.mirrorEn), values: {} };
      if (!pt.id || !pt.en) return { error: `"${s(set.label)}", point ${i + 1}: write it in both languages.` };
      const ph = type === 'count' ? '{n}' : type === 'size' ? '{size}' : null;
      for (const [lang, txt] of [['Indonesian', pt.id], ['English', pt.en], ...(pt.mirrorId ? [['Indonesian mirror', pt.mirrorId], ['English mirror', pt.mirrorEn]] : [])]) {
        if (ph && !txt.includes(ph)) return { error: `"${s(set.label)}", point ${i + 1}: the ${lang} text needs ${ph}.` };
      }
      if (!!pt.mirrorId !== !!pt.mirrorEn) return { error: `"${s(set.label)}", point ${i + 1}: write the mirror text in both languages or neither.` };
      if (!pt.mirrorId) { delete pt.mirrorId; delete pt.mirrorEn; }
      for (const tr of tiers) {
        const v = p.values?.[tr.id];
        pt.values[tr.id] = type === 'count' ? Math.max(0, Math.min(99, Number(v) || 0)) : type === 'size' ? (SIZES[v] ? v : '') : !!v;
      }
      points.push(pt);
    }
    if (!points.length) return { error: `"${s(set.label)}" needs at least one point.` };
    out.push({ id, label: s(set.label, 40) || id, dept: set.dept === 'BD' ? 'BD' : 'ER', monetary: !!set.monetary, tiers, points });
  }
  return { packages: { sets: out } };
}

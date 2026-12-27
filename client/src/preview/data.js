// Builds the template data for the live preview from a form that may still be half-filled.
// Empty fields become grey placeholders, the section being edited is highlighted, and
// package numbers / blanks are coloured. The download itself never uses this (the server
// validates and builds the real document).
import { loaData, momData, normalizeLoa, isSpeaker } from '@shared/logic.js';
import { customData } from '@shared/custom.js';
import { config } from '../store.js';
/** Added fields: their value, or a grey placeholder with the field's name. */
function customPreview(doc, values = {}) {
  const form = config.customForm || { fields: [] };
  const d = customData(form, doc, values);
  for (const f of form.fields) if (f.doc === doc && !String(values?.[f.tag] ?? '').trim()) { d[f.tag] = ph(f.label); if (f.type === 'date') d[`${f.tag}_en`] = ph(f.label); }
  return d;
}
import { ph, wrapDeep, wrapRanges } from './marks.js';
import { packageMarks } from '@shared/packages.js';
import { blankMarks } from '../components/listUtils.js';

const t = (v) => String(v ?? '').trim();
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/* ---------------- LoA ---------------- */
export const LOA_SECTIONS = {
  type: ['signDateId', 'signDateEn', 'aiesecRep', 'aiesecDept', 'aiesecPhone', 'aiesecEmail'],
  partner: ['partnerName', 'partnerNameUpper', 'partnerAddress', 'partnerSectorId', 'partnerSectorEn', 'partnerRep', 'partnerRepTitleId', 'partnerRepTitleEn', 'partnerRepPoss', 'partnerOrg'],
  event: ['eventName', 'eventDateId', 'eventDateEn', 'eventTime', 'eventPlace', 'surveyId', 'surveyEn'],
  coord: ['coordName', 'coordTitleId', 'coordTitleEn', 'coordPhone', 'coordEmail', 'coordAddress'],
  obl: ['obl1', 'obl2'], obl1: ['obl1'], obl2: ['obl2'],
  plans: ['plans'],
  money: ['amount', 'amountWordsId', 'amountWordsEn', 'bankDetailsId', 'bankDetailsEn', 'itemId', 'itemEn', 'itemQty', 'itemValue', 'handoverPlace', 'recvId', 'recvEn', 'deliverId', 'deliverEn'],
  period: ['startId', 'endId', 'startEn', 'endEn', 'durationId', 'durationEn'],
  number: ['number'],
};
const LOA_PH = {
  partnerName: 'Nama Mitra / Partner Name', partnerAddress: 'alamat / address', partnerSectorId: 'bidang usaha',
  partnerSectorEn: 'business sector', partnerRep: 'Nama Perwakilan / Representative', partnerRepTitleId: 'jabatan',
  partnerRepTitleEn: 'title', coordName: 'Nama Koordinator / Coordinator', coordTitleId: 'jabatan', coordTitleEn: 'title',
  coordPhone: 'telepon / phone', coordEmail: 'email', bankName: 'bank', bankAccount: 'nomor rekening / account number',
  bankHolder: 'atas nama / account holder', itemId: 'barang', itemEn: 'item', itemQty: 'jumlah / qty', handoverPlace: 'tempat / place',
};
const SPEAKER_PH = { partnerName: 'Nama Narasumber / Speaker Name', eventName: 'Nama Acara / Event Name', eventTime: 'waktu / time', eventPlace: 'tempat / place' };

/** Pair two multi-line strings without throwing; empty halves become placeholders. */
function lenientLines(ids, ens, emptyId, emptyEn) {
  const a = String(ids || '').split('\n'), b = String(ens || '').split('\n');
  const rows = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const id = t(a[i]), en = t(b[i]);
    if (!id && !en) continue;
    rows.push({ id: id || ph('teks Indonesia'), en: en || ph('English text') });
  }
  if (!rows.length) rows.push({ id: ph(emptyId), en: ph(emptyEn) });
  return { id: rows.map((r) => r.id).join('\n'), en: rows.map((r) => r.en).join('\n') };
}
// Marker kinds are 'gold' | 'silver' | 'bronze' | 'blank' (the form uses CSS classes 'tier-gold' etc.).
const kindOf = (cls) => String(cls).replace(/^tier-/, '');
const marksFor = (text, lang, pkg) => [...(pkg?.set && pkg.tier ? packageMarks(text, lang, pkg.set, pkg.tier) : []), ...blankMarks(text)].map((m) => ({ ...m, cls: kindOf(m.cls) }));
/** Index of a form row among the non-empty rows (what the document shows), or -1. */
function shownIndex(ids, ens, row) {
  const a = String(ids || '').split('\n'), b = String(ens || '').split('\n');
  if (row == null || (!t(a[row]) && !t(b[row]))) return -1;
  let n = 0;
  for (let i = 0; i < row; i++) if (t(a[i]) || t(b[i])) n++;
  return n;
}
/** Outline the section being edited; the field being typed in gets its own colour instead. */
function highlight(d, sectionKeys, activeKeys, rowHit) {
  for (const k of new Set([...sectionKeys, ...activeKeys])) {
    if (!(k in d)) continue;
    if (rowHit && rowHit.key === k && Array.isArray(d[k])) {
      d[k] = d[k].map((x, i) => wrapDeep(x, i === rowHit.index ? 'active' : 'focus'));
    } else d[k] = wrapDeep(d[k], activeKeys.includes(k) ? 'active' : 'focus');
  }
}

const colour = (points, pkg) => points.map((p) => ({ id: wrapRanges(p.id, marksFor(p.id, 'id', pkg)), en: wrapRanges(p.en, marksFor(p.en, 'en', pkg)) }));

// Form field → template data keys it shows up in (default: the same name).
const LOA_FIELD_KEYS = {
  partnerName: ['partnerName', 'partnerNameUpper'], partnerRepGender: ['partnerRepPoss'],
  coordSame: ['coordName', 'coordTitleId', 'coordTitleEn'],
  signDate: ['signDateId', 'signDateEn'], eventDate: ['eventDateId', 'eventDateEn'], surveyDays: ['surveyId', 'surveyEn'], signerDept: ['aiesecRep', 'aiesecDept', 'aiesecPhone', 'aiesecEmail'],
  startDate: ['startId', 'startEn', 'durationId', 'durationEn'], endDate: ['endId', 'endEn', 'durationId', 'durationEn'],
  bankName: ['bankDetailsId', 'bankDetailsEn'], bankAccount: ['bankDetailsId', 'bankDetailsEn'], bankHolder: ['bankDetailsId', 'bankDetailsEn'],
  receiver: ['recvId', 'recvEn'], deliverer: ['deliverId', 'deliverEn'],
};
const LIST_FIELDS = { obl1: ['obl1Id', 'obl1En'], obl2: ['obl2Id', 'obl2En'], plans: ['plansId', 'plansEn'] };

export function loaPreviewData(form, signers, focus, pkg, active) {
  const speaker = isSpeaker(form);
  const f = normalizeLoa({ ...form });
  for (const [k, label] of Object.entries(speaker ? { ...LOA_PH, ...SPEAKER_PH } : LOA_PH)) if (!t(f[k])) f[k] = ph(label);
  if (speaker) { f.partnerRep = f.partnerName; if (!t(f.surveyDays)) f.surveyDays = '3'; }
  if (form.coordSame) { f.coordName = f.partnerRep; f.coordTitleId = f.partnerRepTitleId; f.coordTitleEn = f.partnerRepTitleEn; }
  if (!t(f.coordAddress)) f.coordAddress = f.partnerAddress;
  const noStart = !f.startDate, noEnd = !f.endDate;
  f.signDate ||= todayIso();
  f.startDate ||= todayIso();
  if (!f.endDate || f.endDate < f.startDate) f.endDate = f.startDate;
  Object.assign(f, {
    ...(() => { const x = lenientLines(f.obl1Id, f.obl1En, 'kewajiban PIHAK PERTAMA', "FIRST PARTY's obligations"); return { obl1Id: x.id, obl1En: x.en }; })(),
    ...(speaker && !t(f.obl2Id) && !t(f.obl2En) ? {} : (() => { const x = lenientLines(f.obl2Id, f.obl2En, 'kewajiban PIHAK KEDUA', "SECOND PARTY's obligations"); return { obl2Id: x.id, obl2En: x.en }; })()),
    ...(f.planFixed ? (() => { const x = lenientLines(f.plansId, f.plansEn, 'rencana kerja sama', 'cooperation plan'); return { plansId: x.id, plansEn: x.en }; })() : {}),
  });
  const s = { ...signers };
  if (!t(s[f.signerDept]?.name)) s[f.signerDept] = { ...s[f.signerDept], name: ph('Penandatangan / Signatory'), dept: s[f.signerDept]?.dept || f.signerDept };

  const d = loaData(f, s);
  Object.assign(d, customPreview('loa', form.custom));
  if (noStart) { d.startId = ph('tanggal mulai'); d.startEn = ph('start date'); }
  if (noEnd) { d.endId = ph('tanggal selesai'); d.endEn = ph('end date'); }
  if (noStart || noEnd) { d.durationId = ph('durasi'); d.durationEn = ph('duration'); }
  if (!t(form.amount)) { d.amount = ph('jumlah / amount'); d.amountWordsId = ph('terbilang'); d.amountWordsEn = ph('in words'); }
  if (speaker && !t(form.eventDate)) { d.eventDateId = ph('tanggal acara'); d.eventDateEn = ph('event date'); }
  if (speaker && !t(form.partnerOrg)) d.partnerOrg = '';
  if (!t(form.itemValue)) d.itemValue = ph('nilai / value');
  if (d.isCash) {
    d.bankDetailsId = `Nama Bank\t: ${f.bankName}\nNomor Rekening\t: ${f.bankAccount}\nAtas Nama\t: ${f.bankHolder}`;
    d.bankDetailsEn = `Bank Name\t: ${f.bankName}\nAccount Number\t: ${f.bankAccount}\nAccount Holder\t: ${f.bankHolder}`;
  }
  d.obl1 = colour(d.obl1, pkg);
  d.obl2 = colour(d.obl2, pkg); // "Same as package" numbers share the tier colour
  d.plans = colour(d.plans, null);
  let activeKeys = []; let rowHit = null;
  if (active?.k && LIST_FIELDS[active.k]) {
    const [a, b] = LIST_FIELDS[active.k];
    const index = shownIndex(form[a], form[b], active.row);
    if (index >= 0) rowHit = { key: active.k, index };
  } else if (active?.k) activeKeys = LOA_FIELD_KEYS[active.k] || [active.k];
  highlight(d, LOA_SECTIONS[focus] || [], activeKeys, rowHit);
  return d;
}

/* ---------------- MoM ---------------- */
export const MOM_SECTIONS = {
  meeting: ['meetingName', 'dateEn', 'dayDateEn', 'building', 'room', 'platform', 'link', 'place', 'start', 'end'],
  attendance: ['attendees', 'noteTakerName', 'sigHighestName', 'sigHighestRole', 'sigRepName', 'sigRepRole'],
  agenda: ['agenda'],
  results: ['results', 'proofMarker'],
};

const MOM_FIELD_KEYS = {
  date: ['dateEn', 'dayDateEn'], building: ['building', 'place'], room: ['room'], platform: ['platform', 'place'],
  link: ['link'], mode: ['building', 'room', 'platform', 'link', 'place'], photos: ['proofMarker'], results: ['results'],
};

export function momPreviewData(form, focus, hasPhotos, active) {
  const f = { ...form };
  let people = (f.attendees || []).map((a) => ({ ...a, name: t(a.name), role: t(a.role) }));
  const named = people.filter((a) => a.name);
  if (!named.length) people = [{ name: ph('Nama / Name'), role: ph('Jabatan lengkap / Full role'), noteTaker: true, rep: true }];
  else people = named.map((a) => ({ ...a, role: a.role || ph('full role') }));
  const fakeNote = !people.some((a) => a.noteTaker); if (fakeNote) people[0] = { ...people[0], noteTaker: true };
  const fakeRep = !people.some((a) => a.rep); if (fakeRep) people[0] = { ...people[0], rep: true };
  const agenda = (f.agenda || []).filter((a) => t(a.topic));
  f.agenda = agenda.length ? agenda : [{ topic: ph('Agenda'), details: '' }];
  const noName = !t(f.meetingName);
  if (noName) f.meetingName = 'Meeting';
  const noDate = !f.date; f.date ||= todayIso();
  f.start = t(f.start) || ph('00.00'); f.end = t(f.end) || ph('00.00');
  f.attendees = people;

  const d = momData(f);
  Object.assign(d, customPreview('mom', form.custom));
  if (noName) d.meetingName = ph('Meeting Name');
  if (noDate) { d.dateEn = ph('Date'); d.dayDateEn = ph('Day, date'); }
  if (fakeNote) {
    d.noteTakerName = ph('note taker');
    d.attendees = d.attendees.map((a) => ({ ...a, title: a.title.replace(' / General Note taker', '') }));
  }
  if (fakeRep) d.sigRepName = ph('Member Representative');
  if (!d.results.length) d.results = [ph('Meeting result')];
  if (!hasPhotos) d.proofMarker = ph('Proof of meeting (photo / screenshot)');
  let activeKeys = []; let rowHit = null;
  if (active?.k === 'attendee') {
    const name = t(form.attendees?.[active.row]?.name);
    const index = name ? d.attendees.findIndex((a) => a.name === name) : -1;
    if (index >= 0) rowHit = { key: 'attendees', index };
  } else if (active?.k === 'agenda') {
    const list = form.agenda || [];
    const row = active.row;
    if (row != null && t(list[row]?.topic)) rowHit = { key: 'agenda', index: list.slice(0, row).filter((a) => t(a.topic)).length };
  } else if (active?.k) activeKeys = MOM_FIELD_KEYS[active.k] || [active.k];
  const section = (MOM_SECTIONS[focus] || []).filter((k) => !(k === 'proofMarker' && hasPhotos));
  highlight(d, section, activeKeys.filter((k) => !(k === 'proofMarker' && hasPhotos)), rowHit);
  return d;
}


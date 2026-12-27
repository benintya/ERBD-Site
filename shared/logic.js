// Shared by client (live hints, validation) and server (document data).
// Pure functions only: no DOM, no Node APIs.

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const NUMBER_RE = /^\d{3}\/UI\/[A-Za-z]+\/[A-Za-z]+\/[IVX]+\/\d{4}$/;
export const DEPARTMENTS = ['LCP', 'FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'OC/CC'];

const parse = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) throw new Error(`Invalid date: ${s}`);
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const ord = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
export const dateId = (s) => { const d = parse(s); return `${d.getDate()} ${MON_ID[d.getMonth()]} ${d.getFullYear()}`; };
export const dateEn = (s) => { const d = parse(s); return `${ord(d.getDate())} ${MON_EN[d.getMonth()]} ${d.getFullYear()}`; };
export const dayDateId = (s) => `${DAYS_ID[parse(s).getDay()]}, ${dateId(s)}`;
export const dayDateEn = (s) => `${DAYS_EN[parse(s).getDay()]}, ${dateEn(s)}`;

export function terbilang(n) {
  const w = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  if (n < 12) return w[n];
  if (n < 20) return terbilang(n - 10) + ' belas';
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' puluh' + (n % 10 ? ' ' + terbilang(n % 10) : '');
  if (n < 200) return 'seratus' + (n % 100 ? ' ' + terbilang(n % 100) : '');
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' ratus' + (n % 100 ? ' ' + terbilang(n % 100) : '');
  return String(n);
}
export function words(n) {
  const a = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const t = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  if (n < 20) return a[n];
  if (n < 100) return t[Math.floor(n / 10)] + (n % 10 ? '-' + a[n % 10] : '');
  if (n < 1000) return a[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
  return String(n);
}

/** Whole numbers in words, for amounts: 2500000 → "dua juta lima ratus ribu" / "two million five hundred thousand". */
export function bigTerbilang(n) {
  n = Math.floor(Number(n) || 0);
  if (n === 0) return 'nol';
  const out = [];
  for (const [v, w] of [[1e12, 'triliun'], [1e9, 'miliar'], [1e6, 'juta']]) {
    if (n >= v) { out.push(`${bigTerbilang(Math.floor(n / v))} ${w}`); n %= v; }
  }
  if (n >= 1000) { const k = Math.floor(n / 1000); out.push(k === 1 ? 'seribu' : `${terbilang(k)} ribu`); n %= 1000; }
  if (n) out.push(terbilang(n));
  return out.join(' ');
}
export function bigWords(n) {
  n = Math.floor(Number(n) || 0);
  if (n === 0) return 'zero';
  const out = [];
  for (const [v, w] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    if (n >= v) { out.push(`${bigWords(Math.floor(n / v))} ${w}`); n %= v; }
  }
  if (n) out.push(words(n));
  return out.join(' ');
}
const cap1 = (x) => x.charAt(0).toUpperCase() + x.slice(1);
export const rupiahWordsId = (v) => `${cap1(bigTerbilang(Number(String(v ?? '').replace(/\D/g, '')) || 0))} rupiah`;
export const rupiahWordsEn = (v) => `${cap1(bigWords(Number(String(v ?? '').replace(/\D/g, '')) || 0))} rupiah`;

/** Inclusive duration written the LoA way, e.g.
 *  1 Sep–31 Oct           → "2 (dua) bulan" / "2 (two) months"
 *  1 Jan–5 Feb            → "1 (satu) bulan 6 (enam) hari" / "1 (one) month and 6 (six) days"
 *  25 Nov 2026–25 Nov 2027 → "1 (satu) tahun 1 (satu) hari" / "1 (one) year and 1 (one) day"
 *  Zero parts are left out. */
export function durationParts(startS, endS) {
  const s = parse(startS), e = parse(endS);
  if (e < s) throw new Error('End date is before start date');
  const endEx = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1); // inclusive end
  const addMonths = (m) => {
    const y = s.getFullYear() + Math.floor((s.getMonth() + m) / 12), mo = (s.getMonth() + m) % 12;
    const last = new Date(y, mo + 1, 0).getDate();
    return new Date(y, mo, Math.min(s.getDate(), last));
  };
  let months = 0;
  while (addMonths(months + 1) <= endEx) months++;
  const days = Math.round((endEx - addMonths(months)) / 86400000);
  return { years: Math.floor(months / 12), months: months % 12, days };
}
export function duration(startS, endS) {
  const { years, months, days } = durationParts(startS, endS);
  const parts = [[years, 'tahun', 'year'], [months, 'bulan', 'month'], [days, 'hari', 'day']].filter(([n]) => n > 0);
  const id = parts.map(([n, w]) => `${n} (${terbilang(n)}) ${w}`).join(' ');
  const enParts = parts.map(([n, , w]) => `${n} (${words(n)}) ${w}${n > 1 ? 's' : ''}`);
  const en = enParts.length > 1 ? `${enParts.slice(0, -1).join(', ')} and ${enParts[enParts.length - 1]}` : enParts[0];
  return { id, en };
}

/** Rough line count for the MoM cover title (Lato 26pt, ~36 characters per line). */
export function titleLines(text, perLine = 36) {
  let lines = 1, cur = 0;
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const add = cur ? w.length + 1 : w.length;
    if (cur && cur + add > perLine) { lines++; cur = w.length; } else cur += add;
  }
  return lines;
}

export const rupiah = (v) => String(v ?? '').replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const t = (v) => String(v ?? '').trim();

/* ---------------- LoA ---------------- */

/** Speaker LoAs (voluntary or paid) vs partnership LoAs (monetary or non-monetary). */
export const isSpeaker = (f) => f?.category === 'speaker';
export const isPaid = (f) => (isSpeaker(f) ? f.speakerPay === 'paid' : f?.kind === 'mon');
export const loaTemplate = (f) => (isSpeaker(f) ? (f.speakerPay === 'paid' ? 'loa_speaker_paid' : 'loa_speaker_vol') : f?.kind === 'mon' ? 'loa_monetary' : 'loa_nonmonetary');
export const loaFilename = (f) => `${isSpeaker(f) ? '[Speaker LoA]' : '[LoA]'} AIESEC in UI x ${String(f?.partnerName ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.docx`;

/** Applies "coordinator = representative" and address defaults. */
export function normalizeLoa(f) {
  const v = { ...f };
  if (isSpeaker(v)) v.partnerRep = v.partnerName; // the speaker signs for themself
  if (v.coordSame) { v.coordName = v.partnerRep; v.coordTitleId = v.partnerRepTitleId; v.coordTitleEn = v.partnerRepTitleEn; }
  if (!t(v.coordAddress)) v.coordAddress = v.partnerAddress;
  return v;
}

/** Names of required fields that are empty. */
export function missingLoa(f) {
  const v = normalizeLoa(f);
  if (isSpeaker(v)) {
    const need = ['signDate', 'partnerName', 'partnerAddress', 'partnerRepTitleId', 'partnerRepTitleEn', 'coordName', 'coordTitleId', 'coordTitleEn',
      'coordPhone', 'coordEmail', 'eventName', 'eventDate', 'eventTime', 'eventPlace', 'surveyDays', 'obl1Id', 'obl1En', 'startDate', 'endDate'];
    if (v.speakerPay === 'paid') need.push('amount', 'bankName', 'bankAccount', 'bankHolder');
    return need.filter((k) => !t(v[k]));
  }
  const need = ['signDate', 'partnerName', 'partnerAddress', 'partnerSectorId', 'partnerSectorEn', 'partnerRep', 'partnerRepTitleId',
    'partnerRepTitleEn', 'coordName', 'coordTitleId', 'coordTitleEn', 'coordPhone', 'coordEmail', 'obl1Id', 'obl1En', 'obl2Id', 'obl2En',
    'startDate', 'endDate'];
  if (v.planFixed) need.push('plansId', 'plansEn');
  if (v.kind === 'mon') {
    need.push(...(v.monetaryKind === 'inkind'
      ? ['itemId', 'itemEn', 'itemQty', 'itemValue', 'handoverPlace'] : ['amount', 'bankName', 'bankAccount', 'bankHolder']));
  }
  return need.filter((k) => !t(v[k]));
}

export function loaData(form, signers) {
  const f = normalizeLoa(form);
  const signer = signers[f.signerDept];
  if (!signer || !t(signer.name)) throw new Error(`No ${f.signerDept} signatory is set in Settings`);
  const dur = duration(f.startDate, f.endDate);
  const pair = pairPoints;
  const party = { PERTAMA: 'FIRST', KEDUA: 'SECOND' };
  return {
    number: t(f.number) || '[NUMBER BY FGL]',
    partnerName: t(f.partnerName),
    partnerNameUpper: t(f.partnerName).toUpperCase(),
    partnerAddress: t(f.partnerAddress),
    partnerSectorId: t(f.partnerSectorId),
    partnerSectorEn: t(f.partnerSectorEn),
    partnerRep: t(f.partnerRep),
    partnerRepTitleId: t(f.partnerRepTitleId),
    partnerRepTitleEn: t(f.partnerRepTitleEn),
    partnerRepPoss: { f: 'her', m: 'his' }[f.partnerRepGender] || 'their',
    signDateId: dayDateId(f.signDate),
    signDateEn: dayDateEn(f.signDate),
    aiesecRep: t(signer.name),
    aiesecDept: signer.dept,
    aiesecPhone: t(signer.phone),
    aiesecEmail: t(signer.email),
    obl1: pair(f.obl1Id, f.obl1En, 'First Party obligations'),
    obl2: pair(f.obl2Id, f.obl2En, isSpeaker(f) ? 'Speaker’s extra obligations' : 'Second Party obligations'),
    plans: f.planFixed ? pair(f.plansId, f.plansEn, 'Cooperation plans') : [],
    startId: dateId(f.startDate), endId: dateId(f.endDate),
    startEn: dateEn(f.startDate), endEn: dateEn(f.endDate),
    durationId: dur.id, durationEn: dur.en,
    coordName: t(f.coordName), coordTitleId: t(f.coordTitleId), coordTitleEn: t(f.coordTitleEn),
    coordPhone: t(f.coordPhone), coordEmail: t(f.coordEmail), coordAddress: t(f.coordAddress),
    isCash: f.kind === 'mon' && f.monetaryKind !== 'inkind',
    isInKind: f.kind === 'mon' && f.monetaryKind === 'inkind',
    recvId: f.receiver || 'PERTAMA', recvEn: party[f.receiver || 'PERTAMA'],
    amount: rupiah(f.amount),
    bankDetailsId: `Nama Bank\t: ${t(f.bankName)}\nNomor Rekening\t: ${t(f.bankAccount)}\nAtas Nama\t: ${t(f.bankHolder)}`,
    bankDetailsEn: `Bank Name\t: ${t(f.bankName)}\nAccount Number\t: ${t(f.bankAccount)}\nAccount Holder\t: ${t(f.bankHolder)}`,
    itemId: t(f.itemId), itemEn: t(f.itemEn), itemQty: t(f.itemQty), itemValue: rupiah(f.itemValue),
    handoverPlace: t(f.handoverPlace),
    deliverId: f.deliverer || 'KEDUA', deliverEn: party[f.deliverer || 'KEDUA'],
    // speaker LoAs
    partnerOrg: t(f.partnerOrg),
    eventName: t(f.eventName),
    eventDateId: /^\d{4}-\d{2}-\d{2}$/.test(f.eventDate || '') ? dateId(f.eventDate) : t(f.eventDate),
    eventDateEn: /^\d{4}-\d{2}-\d{2}$/.test(f.eventDate || '') ? dateEn(f.eventDate) : t(f.eventDate),
    eventTime: t(f.eventTime), eventPlace: t(f.eventPlace),
    surveyId: `${Number(f.surveyDays) || 0} (${terbilang(Number(f.surveyDays) || 0) || 'nol'})`,
    surveyEn: `${Number(f.surveyDays) || 0} (${words(Number(f.surveyDays) || 0)})`,
    amountWordsId: rupiahWordsId(f.amount), amountWordsEn: rupiahWordsEn(f.amount),
  };
}

/** Line N of the Indonesian text pairs with line N of the English text; a point missing one side throws. */
export function pairPoints(ids, ens, label) {
  const a = String(ids || '').split('\n').map((x) => x.trim()), b = String(ens || '').split('\n').map((x) => x.trim());
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const id = a[i] || '', en = b[i] || '';
    if (!id && !en) continue;
    if (!id || !en) throw new Error(`${label}, point ${out.length + 1}: the ${id ? 'English' : 'Bahasa Indonesia'} text is empty.`);
    out.push({ id, en });
  }
  return out;
}
/** Client-side check before generating: returns an error message or ''. */
/** Blanks left in example points for the user to fill in: "# (angka)", "# (number)", "[bulan tahun]", "[date]"… */
export const BLANK_RE = /#\s*\((?:angka|number)\)|\[(?:bulan|month|tanggal|date)[^\]]*\]/gi;
export const hasBlank = (s) => new RegExp(BLANK_RE.source, 'i').test(String(s || ''));

export function checkLoaPairs(f) {
  try {
    const lists = [[f.obl1Id, f.obl1En, 'First Party obligations'], [f.obl2Id, f.obl2En, 'Second Party obligations']];
    if (f.planFixed) lists.push([f.plansId, f.plansEn, 'Cooperation plans']);
    for (const [a, b, label] of lists) {
      pairPoints(a, b, label).forEach((p, i) => {
        const m = (p.id + ' ' + p.en).match(new RegExp(BLANK_RE.source, 'i'));
        if (m) throw new Error(`${label}, point ${i + 1}: replace the blank “${m[0]}” with the real number or date.`);
      });
    }
    if (f.proker) {
      pairPoints(f.obl1Id, f.obl1En, 'First Party obligations').forEach((p, i) => {
        if (/\blogo/i.test(`${p.id} ${p.en}`)) throw new Error(`First Party obligations, point ${i + 1}: this is a proker partner, so their logo can’t be placed on our materials. Remove the logo point.`);
      });
    }
    return '';
  } catch (e) { return e.message; }
}

/* ---------------- the person making documents (needed for FGL's number request) ---------------- */
export const DEFAULT_FUNCTIONALS = ['EB', 'Join AIESEC', 'Global Village', 'LeadSeries', 'Youth Today', 'Accounting', 'Quality & Governance',
  'Project Controller', 'Legal & Risk', 'Talent Acquisition & Branding', 'Talent Consultant', 'Talent Development', 'Public Relations',
  'Outreach', 'Network Maintenance', 'Stakeholder Manager', 'Project Development', 'Strategic Business Growth', 'Product Marketing',
  'Brand Marketing', 'Marketing Analytics', 'Quality & Finance', 'Partnership', 'External Relations & Marketing'];
/** What's still missing before this person can make documents: functional, LINE, WhatsApp. */
export function profileMissing(u = {}) {
  const out = [];
  if (!t(u.func)) out.push('functional');
  if (!t(u.line)) out.push('LINE ID');
  if (!t(u.whatsapp)) out.push('WhatsApp number');
  return out;
}
export const contactText = (u = {}) => [t(u.line) && `LINE: ${t(u.line)}`, t(u.whatsapp) && `WA: ${t(u.whatsapp)}`].filter(Boolean).join(' / ');
/** Clean a developer's functional list. */
export function cleanFunctionals(list) {
  const out = [...new Set((Array.isArray(list) ? list : []).map((x) => String(x ?? '').trim().slice(0, 60)).filter(Boolean))].slice(0, 80);
  return out.length ? { functionals: out } : { error: 'Keep at least one functional.' };
}

/** Answers for FGL's Letter Number Request form (all of its pages: the pre-filled link fills every page, the
 *  requester still presses Next and Submit). */
/** Rupiah amounts written in the obligations (e.g. "senilai Rp1.500.000"), added up. */
export function amountInPoints(...texts) {
  let sum = 0;
  for (const m of texts.join('\n').matchAll(/(?:Rp|IDR)\s?([\d.]+)(?:,\d{2})?/gi)) sum += Number(m[1].replace(/\./g, '')) || 0;
  return sum;
}
/** The amount FGL's form asks about: Pasal 5 (monetary / paid speaker), else what Pasal 2 and 3 mention, else 0. */
export function loaAmount(f) {
  const v = f || {};
  if (isSpeaker(v)) return v.speakerPay === 'paid' ? Number(String(v.amount || '').replace(/\D/g, '')) || 0 : amountInPoints(v.obl1Id, v.obl1En, v.obl2Id, v.obl2En);
  if (v.kind === 'mon') return Number(String((v.monetaryKind === 'inkind' ? v.itemValue : v.amount) || '').replace(/\D/g, '')) || 0;
  return amountInPoints(v.obl1Id, v.obl1En, v.obl2Id, v.obl2En);
}
export const rupiahText = (n) => `Rp${rupiah(String(Math.max(0, Math.round(Number(n) || 0))))},00`;

/** Answers for FGL's Letter Number Request form (all of its pages: the pre-filled link fills every page, the
 *  requester still presses Next and Submit). */
export function numberRequest(f, user) {
  const v = normalizeLoa(f);
  const lines = (a) => String(a || '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim()).filter(Boolean).join('; ');
  const speaker = isSpeaker(v);
  const purpose = speaker ? `LoA - Speaker (${v.speakerPay === 'paid' ? 'Monetary' : 'Non-Monetary'})` : `LoA - ${t(f.loaPurpose) || 'Partnership'} (${f.kind === 'mon' ? 'Monetary' : 'Non-Monetary'})`;
  const gained = speaker ? [`Speaking session at ${t(v.eventName) || 'the event'}${t(v.eventPlace) ? ` (${t(v.eventPlace)})` : ''}`, lines(v.obl2En || v.obl2Id)].filter(Boolean).join('; ') : lines(v.obl2En || v.obl2Id);
  const given = speaker ? [lines(v.obl1En || v.obl1Id), v.speakerPay === 'paid' && t(v.amount) ? `Speaker fee of ${rupiahText(loaAmount(v))}` : ''].filter(Boolean).join('; ') : lines(v.obl1En || v.obl1Id);
  const when = speaker && /^\d{4}-\d{2}-\d{2}$/.test(v.eventDate || '') ? v.eventDate : t(v.startDate);
  return {
    'Full Name': user.name || '', 'Contact (Line/Whatsapp)': user.contact || contactText(user), Department: user.dept || '',
    Functional: user.func || '', 'Type of Letters': 'LoA/Agreement',
    'Second Party/Recipient': t(f.partnerName) || '…', // the partner's legal name, or the speaker
    'Purpose/Type of Letter': purpose,
    // the form's next page
    'Benefits gained for AIESEC in UI': gained || '…', // what the partner gives us
    'When will AIESEC in UI receive the benefit?': when,
    'Benefits for the Second Party': given || '…', // what we give the partner
    'When will AIESEC in UI give the benefit?': when,
    'Amount of money involved (if any)': rupiahText(loaAmount(v)),
    'Do you need consultation for the contents of this documents?': 'No',
  };
}

/* ---------------- MoM ---------------- */

export function rank(role) {
  const r = String(role || '').toLowerCase();
  if (/local committee president|^president/.test(r)) return 1;
  if (/vice president|lcvp|ocvp/.test(r)) return 2;
  if (/manager|organizing committee president|\bocp\b/.test(r)) return 3;
  if (/team leader|\btl\b/.test(r)) return 4;
  if (/team member|\btm\b|member/.test(r)) return 5;
  return 6;
}

export function missingMom(f) {
  const need = ['meetingName', 'date', 'start', 'end', 'results', ...(f.mode === 'virtual' ? ['platform', 'link'] : ['building'])];
  const out = need.filter((k) => !t(f[k]));
  if (/\[Partner\]/i.test(t(f.results)) && !out.includes('results')) out.push('results'); // an example still waiting for the partner's name
  const people = (f.attendees || []).map((a, i) => ({ ...a, chair: a.chair || i === f.chairIdx, noteTaker: a.noteTaker || i === f.noteIdx })).filter((a) => t(a.name));
  if (people.some((a) => !t(a.role))) out.push('attendeeRoles');
  if (people.length && !people.some((a) => a.chair && !a.external)) out.push('presenter');
  if (people.length && !people.some((a) => a.noteTaker)) out.push('noteTaker');
  if (people.some((a) => a.chair && a.noteTaker)) out.push('presenterNote');
  return out;
}
/** What each missing MoM key means, for messages. */
export const MOM_MISSING_TEXT = {
  attendeeRoles: 'Every attendee needs a full role.', presenter: 'Mark who the presenter is.', noteTaker: 'Mark who the note taker is.',
  presenterNote: 'The presenter may not have the same role of a note taker.', results: 'Fill in the conclusions (replace any “[Partner]”).',
};
export const DEFAULT_MOM_ROLES = ['Local Committee President',
  ...['External Relations', 'Business Development', 'Finance, Governance, and Legality', 'Talent Management', 'Marketing', 'Engagement with AIESEC',
    'Incoming Global Exchange', 'Outgoing Global Talent', 'Outgoing Global Volunteer'].map((d) => `Local Committee Vice President of ${d}`),
  'Legal and Risk Manager', 'Team Leader of ', 'Team Member of '];

export function momData(f) {
  // FGL: the meeting name goes WITHOUT "Minutes of Meeting" (the cover already says it).
  let name = t(f.meetingName).replace(/\s*[-–|:]?\s*(minutes of meeting|mom)\s*$/i, '').trim();
  if (!/\b(meeting|briefing|session|call|visit|gathering|interview)\b/i.test(name)) name += ' Meeting';
  const extra = titleLines(name) - 1; // each extra title line replaces one 26pt blank line on the cover
  const people = (f.attendees || []).filter((a) => t(a.name));
  if (!people.length) throw new Error('Add at least one attendee');
  if (people.some((a) => !t(a.role))) throw new Error('Every attendee needs a full role');
  const noteTaker = people.find((a) => a.noteTaker);
  if (!noteTaker) throw new Error('Mark who the note taker is in the attendance list');
  const rep = people.find((a) => a.rep);
  if (!rep) throw new Error('Mark who the Member Representative is in the attendance list');
  const agenda = (f.agenda || []).filter((a) => t(a.topic));
  if (!agenda.length) throw new Error('Add at least one agenda item');

  // FGL rule: external party on top for external meetings, otherwise the chair; then by role level.
  const isExternal = f.isExternal ?? people.some((a) => a.external);
  const top = (a) => (isExternal ? (a.external ? 0 : 1) : (a.chair ? 0 : 1));
  const sorted = people.map((a, i) => ({ a, i }))
    .sort((x, y) => top(x.a) - top(y.a) || rank(x.a.role) - rank(y.a.role) || x.i - y.i).map((x) => x.a);
  const internal = people.filter((a) => !a.external);
  const highest = internal.slice().sort((x, y) => rank(x.role) - rank(y.role))[0] || people[0];
  const virtual = f.mode === 'virtual';
  return {
    meetingName: name,
    gap1: extra < 3, gap2: extra < 2, gap3: extra < 1,
    noteTakerName: t(noteTaker.name),
    dateEn: dateEn(f.date),
    dayDateEn: dayDateEn(f.date),
    building: virtual ? '-' : t(f.building) || '-',
    room: virtual ? '-' : t(f.room) || '-',
    platform: virtual ? t(f.platform) || '-' : '-',
    link: virtual ? t(f.link) || '-' : '-',
    place: virtual ? t(f.platform) : t(f.building),
    start: t(f.start).replace(':', '.'), end: t(f.end).replace(':', '.'),
    attendees: sorted.map((a) => ({
      name: t(a.name), title: a.noteTaker ? `${t(a.role)} / General Note taker` : t(a.role), mark: 'V',
    })),
    agenda: agenda.map((a, i) => ({ no: String(i + 1), topic: t(a.topic), lines: lines(a.details) })),
    results: lines(f.results),
    proofMarker: '%%PROOF%%',
    sigHighestName: t(highest.name), sigHighestRole: t(highest.role),
    sigNoteTakerRole: 'General Note Taker',
    sigRepName: t(rep.name), sigRepRole: rep.external ? t(rep.role) : 'Member Representative',
  };
}

export const safeFilename = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

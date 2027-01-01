// Conversions between the shared partner database and the LoA form.
// A partner: { id, name, address, postalCode, sectorId, sectorEn, bankName, bankAccount, bankHolder, notes,
//              contacts: [{ role: 'representative'|'coordinator'|'other', name, gender, titleId, titleEn, phone, email, officeAddress }] }

export const CONTACT_ROLES = [
  { id: 'representative', label: 'Representative (signs the LoA)' },
  { id: 'coordinator', label: 'Coordinator (Pasal Koordinator)' },
  { id: 'other', label: 'Other contact' },
];

const s = (v) => String(v ?? '').trim();

/** Split a trailing 5-digit Indonesian postal code off an address. */
export function splitPostal(address) {
  const a = s(address);
  const m = a.match(/^(.*?)[,\s]*\b(\d{5})$/);
  return m ? { address: m[1].trim(), postalCode: m[2] } : { address: a, postalCode: '' };
}
export function joinPostal(address, postalCode) {
  const a = s(address); const p = s(postalCode);
  return p && !a.endsWith(p) ? `${a}${a ? ' ' : ''}${p}` : a;
}

export const emptyContact = (role = 'other') => ({ role, name: '', gender: 'x', titleId: '', titleEn: '', phone: '', email: '', officeAddress: '' });
export const CATEGORIES = [
  { id: 'media', label: 'Media partner' },
  { id: 'sponsor', label: 'Sponsor' },
  { id: 'exclusive', label: 'Exclusive partner' },
];
export const STAKEHOLDER_GROUPS = [ // tab: which ESSM tab the partner goes in; essm: ESSM's own dropdown word (default: the label)
  { id: 'ngo', label: 'NGO / Communities', tab: 'er', essm: 'NGO/Community/Student Organization' },
  { id: 'bemUi', label: 'BEM/HIMA inside UI', tab: 'er', essm: 'NGO/Community/Student Organization' },
  { id: 'bemOther', label: 'BEM/HIMA outside UI', tab: 'er', essm: 'NGO/Community/Student Organization' },
  { id: 'media', label: 'Media', tab: 'er' },
  { id: 'government', label: 'Government', tab: 'er' },
  { id: 'university', label: 'University', tab: 'er' },
  { id: 'school', label: 'School', tab: 'er' },
  { id: 'other', label: '[ER] Other', tab: 'er', essm: 'Other' },
  // BD's tab writes some groups with invisible joiners (U+2060) and a trailing space: copied exactly so its dropdown accepts them
  { id: 'energy', label: 'Energy, Materials & Industrials', tab: 'bd' },
  { id: 'health', label: 'Health Care', tab: 'bd', essm: '\u2060Health Care' },
  { id: 'financial', label: 'Financial (Bank & Insurance)', tab: 'bd', essm: '\u2060Financial (Bank & Insurance)' },
  { id: 'tech', label: 'Tech Company', tab: 'bd', essm: '\u2060Tech Company' },
  { id: 'fmcg', label: 'FMCG & FnB', tab: 'bd', essm: '\u2060\u2060FMCG & FnB' },
  { id: 'comms', label: 'Communication Services', tab: 'bd' },
  { id: 'ecommerce', label: 'E-Commerce and Retail', tab: 'bd', essm: 'E-Commerce and Retail ' },
  { id: 'education', label: 'Education', tab: 'bd' },
  { id: 'consulting', label: 'Consulting', tab: 'bd' },
  { id: 'othersBd', label: '[BD] Others', tab: 'bd', essm: 'Others' },
];
export const groupTab = (id) => STAKEHOLDER_GROUPS.find((g) => g.id === id)?.tab || 'er';
export const essmGroupLabel = (id) => { const g = STAKEHOLDER_GROUPS.find((x) => x.id === id); return g ? g.essm || g.label : ''; };
const plain = (t) => String(t || '').replace(/[\u2060\u200b\u00a0]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
/** ESSM's stakeholder text → group id, for the tab it was read from (the student-organization group comes back as NGO / Communities). */
export function groupFromEssm(text, tab = 'er') {
  const t = plain(text);
  if (!t) return '';
  const g = STAKEHOLDER_GROUPS.filter((x) => x.tab === tab).find((x) => plain(x.essm || x.label) === t || plain(x.label) === t);
  if (!g) return '';
  return g.essm === 'NGO/Community/Student Organization' ? 'ngo' : g.id;
}
export const OUTREACH = [
  { id: 'active', label: 'Active', note: 'we reached the partner' },
  { id: 'passive', label: 'Passive', note: 'the partner reached us' },
];
/* v1.10: ESSM details (kept in the partner's `profile`) */
export const PROJECT_SUPPORT = ['oGV', 'oGTa', 'oGTe', 'iGV - OP Taker', 'iGV - Non OP Taker', 'Membership', 'AFL', 'LV',
  'Brand Activation', 'LC Initiatives', 'BD Project'];
// BD's tab has its own list (the same words as its dropdown), for "prospected" and "final" project support
export const PROJECT_SUPPORT_BD = ['oGX', 'IGV', 'Membership', 'LV', 'AFL', 'Brand Activation (IC/YT/Global Village)', 'BD Project', 'LC Initiatives', 'Others'];
// Colours from the ESSM sheets (ER's "Summary Quarter" and BD's dropdown), so the buttons match what people know
export const SUPPORT_COLORS = {
  er: { oGV: '#e6654b', oGTa: '#408c9e', oGTe: '#e58e3f', 'iGV - OP Taker': '#d96b54', 'iGV - Non OP Taker': '#bc604e', Membership: '#b99cd0',
    AFL: '#f6ca5e', LV: '#cf8939', 'Brand Activation': '#31596a', 'LC Initiatives': '#ba7d41', 'BD Project': '#c5e0f4' },
  bd: { oGX: '#d85140', IGV: '#58a65c', Membership: '#ed762f', LV: '#f1bf42', AFL: '#69bbc4', 'Brand Activation (IC/YT/Global Village)': '#d7375c',
    'BD Project': '#cf8939', 'LC Initiatives': '#b99cd0', Others: '#9e9e9e' },
};
/** { '--c': colour, '--ci': text colour on it } for a project support button. */
export function supportStyle(label, tab = 'er') {
  const c = SUPPORT_COLORS[tab]?.[label] || SUPPORT_COLORS.er[label] || SUPPORT_COLORS.bd[label];
  if (!c) return {};
  const n = parseInt(c.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return { '--c': c, '--ci': lum > 0.68 ? '#1d2430' : '#ffffff' };
}
export const supportOptions = (group) => (groupTab(group) === 'bd' ? PROJECT_SUPPORT_BD : PROJECT_SUPPORT);
// BD's sales checklist (ER's is worked out from the links)
export const BD_STEPS = [
  { id: 'bdOutreach', label: 'Outreaching' }, { id: 'bdReply', label: 'Reply' },
  { id: 'bdProposal', label: 'Proposal created & sent' }, { id: 'bdMeeting', label: 'Sales meeting' },
  { id: 'bdFollowUp', label: 'Follow-up' },
];
export const MR_SCORES = [
  { id: 'mrValues', label: 'Values' }, { id: 'mrVision', label: 'Vision' },
  { id: 'mrFocus', label: 'Current Focus' }, { id: 'mrProgram', label: 'Program' },
];
export const PROFILE_LINKS = [
  { id: 'proposalLink', label: 'Proposal link' }, { id: 'momLink', label: 'MoM link' }, { id: 'contractLink', label: 'Contract link' },
  { id: 'invoiceLink', label: 'Invoice link', bd: true },
];
export const emptyProfile = () => ({ picAiesec: '', projectSupport: [], mrValues: null, mrVision: null, mrFocus: null, mrProgram: null,
  proposalLink: '', momLink: '', contractLink: '', invoiceLink: '', igAccount: '', igAccounts: [], aliases: [],
  bdOutreach: false, bdReply: false, bdProposal: false, bdMeeting: false, bdFollowUp: false, finalSupport: [],
  fromEssm: false, essmInactive: false, // imported from ESSM (dates unknown); ESSM said Inactive
  contractSigned: false }); // the LoA is signed (ESSM's “Contract signed” tick)
export const mrTotal = (p) => MR_SCORES.reduce((a, m) => a + (Number(p?.[m.id]) || 0), 0);
const URL_RE = /^https?:\/\/\S+$/i;
/** Clean the ESSM details: { profile } or { error }. */
/** '@x', 'x', 'instagram.com/x' → '@x'; '' for empty; null if it can't be a handle. */
export function cleanIg(raw) {
  const ig = s(raw).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@+/, '');
  if (!ig) return '';
  return /^[A-Za-z0-9._]{1,30}$/.test(ig) ? `@${ig}` : null;
}
export function cleanProfile(input = {}) {
  const p = emptyProfile();
  p.picAiesec = s(input.picAiesec).slice(0, 80);
  const allSupport = [...PROJECT_SUPPORT, ...PROJECT_SUPPORT_BD];
  p.projectSupport = [...new Set((Array.isArray(input.projectSupport) ? input.projectSupport : []).filter((x) => allSupport.includes(x)))];
  p.finalSupport = [...new Set((Array.isArray(input.finalSupport) ? input.finalSupport : []).filter((x) => PROJECT_SUPPORT_BD.includes(x)))];
  for (const st of BD_STEPS) p[st.id] = !!input[st.id];
  for (const m of MR_SCORES) {
    const v = input[m.id];
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (!(Number.isInteger(n) && n >= 1 && n <= 5)) return { error: `${m.label} score must be 1 to 5.` };
    p[m.id] = n;
  }
  for (const l of PROFILE_LINKS) {
    p[l.id] = s(input[l.id]).slice(0, 500);
    if (p[l.id] && !URL_RE.test(p[l.id])) return { error: `${l.label} must be a link starting with https://` };
  }
  const igs = [];
  for (const raw of [...(Array.isArray(input.igAccounts) ? input.igAccounts : []), input.igAccount]) {
    const ig = cleanIg(raw);
    if (ig === null) return { error: `The Instagram account “${s(raw)}” looks wrong. Write it like @partner.id` };
    if (ig && !igs.includes(ig)) igs.push(ig);
  }
  p.igAccounts = igs.slice(0, 10); p.igAccount = igs[0] || '';
  p.aliases = [...new Set((Array.isArray(input.aliases) ? input.aliases : String(input.aliases || '').split(','))
    .map((x) => s(x).slice(0, 120)).filter(Boolean))].slice(0, 10);
  p.fromEssm = !!input.fromEssm; p.essmInactive = !!input.essmInactive; p.contractSigned = !!input.contractSigned;
  return { profile: p };
}
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Today in Jakarta, as YYYY-MM-DD. */
export const todayJakarta = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
/** 'active' | 'upcoming' | 'ended' | 'unsigned' | 'none' (no contract dates). A contract counts through its end date.
 *  'unsigned': no LoA link and “LoA signed” isn't ticked, so the partner is Inactive until one of them is there
 *  (then Active again, until the partnership ends). */
// By month (v1.55.0): a contract is on for the whole of its start month through the whole of its end month, so it ends
// once the current month is past the end month, and starts on the 1st of its start month.
export function contractStatus(p, today = todayJakarta()) {
  const now = String(today).slice(0, 7);
  if (p?.contractEnd && p.contractEnd.slice(0, 7) < now) return 'ended';
  if (!loaSigned(p)) return 'unsigned';
  if (!p?.contractStart && !p?.contractEnd) return p?.essmInactive ? 'ended' : 'none'; // dates unknown: ESSM's Active/Inactive
  if (p.contractStart && p.contractStart.slice(0, 7) > now) return 'upcoming';
  return 'active';
}
export const loaSigned = (p) => !!(p?.contractLink || p?.contractSigned);
/** Inactive on the site and in ESSM: the partnership ended, or there's no signed LoA. */
export const isInactive = (p, today) => ['ended', 'unsigned'].includes(contractStatus(p, today));
/** Check a contract period: { error } or {}. */
export function checkPeriod(start, end) {
  if (!ISO.test(start || '') || !ISO.test(end || '')) return { error: 'Give the contract start and end dates.' };
  if (end < start) return { error: 'The contract end must be on or after its start.' };
  return {};
}

export const EXCLUSIVE_SUGGESTIONS = ['Exclusive Booth Partner', 'Exclusive Venue Partner', 'Exclusive Merchandise Partner', 'Exclusive Food & Beverage Partner', 'Exclusive Transportation Partner'];
export const LOGO_VARIANTS = [
  { id: 'color', label: 'Main logo' },
  { id: 'dark', label: 'All white version' },
];

export const emptyPartner = () => ({
  stakeholderGroup: '', marketResearchDate: '', contractStart: '', contractEnd: '', outreach: '',
  category: '', exclusiveType: '', noLogoObligation: false, year: null, ...emptyProfile(),
  name: '', address: '', postalCode: '', sectorId: '', sectorEn: '', bankName: '', bankAccount: '', bankHolder: '', notes: '',
  contacts: [emptyContact('representative')],
});

/** What an LoA form tells us about the partner (used when an LoA is generated). */
export function partnerFromLoaForm(f) {
  const { address, postalCode } = splitPostal(f.partnerAddress);
  const contacts = [{
    ...emptyContact('representative'), name: s(f.partnerRep), gender: f.partnerRepGender || 'x',
    titleId: s(f.partnerRepTitleId), titleEn: s(f.partnerRepTitleEn),
    ...(f.coordSame ? { phone: s(f.coordPhone), email: s(f.coordEmail), officeAddress: s(f.coordAddress) } : {}),
  }];
  if (!f.coordSame && s(f.coordName)) {
    contacts.push({
      ...emptyContact('coordinator'), name: s(f.coordName), titleId: s(f.coordTitleId), titleEn: s(f.coordTitleEn),
      phone: s(f.coordPhone), email: s(f.coordEmail), officeAddress: s(f.coordAddress),
    });
  }
  return {
    contractStart: s(f.startDate), contractEnd: s(f.endDate), // the LoA's agreement period is the partner's contract
    name: s(f.partnerName), address, postalCode, sectorId: s(f.partnerSectorId), sectorEn: s(f.partnerSectorEn),
    bankName: s(f.bankName), bankAccount: s(f.bankAccount), bankHolder: s(f.bankHolder), contacts,
    ...(f.proker ? { noLogoObligation: true } : {}), // proker partners never get their logo placed
  };
}

/** LoA form fields filled from a saved partner. Empty values are left out so they don't wipe what the user typed. */
export function loaFieldsFromPartner(p) {
  const rep = p.contacts?.find((c) => c.role === 'representative') || {};
  const coord = p.contacts?.find((c) => c.role === 'coordinator');
  const out = {
    partnerAddress: joinPostal(p.address, p.postalCode), partnerSectorId: p.sectorId, partnerSectorEn: p.sectorEn,
    partnerRep: rep.name, partnerRepGender: rep.gender && rep.gender !== '' ? rep.gender : undefined,
    partnerRepTitleId: rep.titleId, partnerRepTitleEn: rep.titleEn,
    bankName: p.bankName, bankAccount: p.bankAccount, bankHolder: p.bankHolder,
  };
  if (coord) {
    Object.assign(out, { coordSame: false, coordName: coord.name, coordTitleId: coord.titleId, coordTitleEn: coord.titleEn,
      coordPhone: coord.phone, coordEmail: coord.email, coordAddress: coord.officeAddress });
  } else if (rep.name) {
    Object.assign(out, { coordSame: true, coordPhone: rep.phone, coordEmail: rep.email, coordAddress: rep.officeAddress });
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ''));
}

/** Validate and clean a partner sent by the client. Returns { partner } or { error }. */
export function cleanPartner(input = {}) {
  const p = { ...emptyPartner(), contacts: [] };
  for (const k of ['name', 'address', 'postalCode', 'sectorId', 'sectorEn', 'bankName', 'bankAccount', 'bankHolder', 'notes']) {
    p[k] = s(input[k]).slice(0, k === 'notes' ? 2000 : 300);
  }
  if (!p.name) return { error: 'The partner needs a name.' };
  p.category = CATEGORIES.some((c) => c.id === input.category) ? input.category : '';
  p.exclusiveType = p.category === 'exclusive' ? s(input.exclusiveType).slice(0, 80) : '';
  if (p.category === 'exclusive' && !p.exclusiveType) return { error: 'Say what kind of exclusive partner it is, e.g. Exclusive Booth Partner.' };
  p.noLogoObligation = !!input.noLogoObligation;
  p.stakeholderGroup = STAKEHOLDER_GROUPS.some((g) => g.id === input.stakeholderGroup) ? input.stakeholderGroup : '';
  p.outreach = OUTREACH.some((o) => o.id === input.outreach) ? input.outreach : '';
  for (const k of ['marketResearchDate', 'contractStart', 'contractEnd']) {
    p[k] = s(input[k]);
    if (p[k] && !ISO.test(p[k])) return { error: 'Dates must be real dates.' };
  }
  if (p.contractStart && p.contractEnd && p.contractEnd < p.contractStart) return { error: 'The contract end must be on or after its start.' };
  const y = input.year === null || input.year === '' || input.year === undefined ? null : Number(input.year);
  if (y !== null && !(Number.isInteger(y) && y >= 2000 && y <= 2100)) return { error: 'The year must be like 2027.' };
  p.year = y;
  if (p.postalCode && !/^\d{5}$/.test(p.postalCode)) return { error: 'Postal codes in Indonesia have 5 digits.' };
  const roles = new Set(CONTACT_ROLES.map((r) => r.id));
  for (const c of Array.isArray(input.contacts) ? input.contacts.slice(0, 30) : []) {
    const x = { ...emptyContact(), id: c.id };
    for (const k of ['name', 'titleId', 'titleEn', 'phone', 'email', 'officeAddress']) x[k] = s(c[k]).slice(0, 300);
    x.role = roles.has(c.role) ? c.role : 'other';
    x.gender = ['f', 'm', 'x'].includes(c.gender) ? c.gender : 'x';
    if (!x.name && !x.phone && !x.email) continue; // empty row
    if (!x.name) return { error: 'Every contact needs a name.' };
    if (x.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) return { error: `"${x.email}" doesn't look like an email address.` };
    p.contacts.push(x);
  }
  if (p.contacts.filter((c) => c.role === 'representative').length > 1) return { error: 'A partner can have only one representative.' };
  if (p.contacts.filter((c) => c.role === 'coordinator').length > 1) return { error: 'A partner can have only one coordinator.' };
  const pr = cleanProfile(input);
  if (pr.error) return { error: pr.error };
  Object.assign(p, pr.profile);
  return { partner: p };
}

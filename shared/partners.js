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
export const STAKEHOLDER_GROUPS = [
  { id: 'media', label: 'Media' },
  { id: 'ngo', label: 'NGO / Community / Student Organization' },
  { id: 'government', label: 'Government' },
  { id: 'university', label: 'University' },
  { id: 'school', label: 'School' },
  { id: 'other', label: 'Other' },
];
export const OUTREACH = [
  { id: 'active', label: 'Active', note: 'we reached the partner' },
  { id: 'passive', label: 'Passive', note: 'the partner reached us' },
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Today in Jakarta, as YYYY-MM-DD. */
export const todayJakarta = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
/** 'active' | 'upcoming' | 'ended' | 'none' (no contract dates). A contract counts through its end date. */
export function contractStatus(p, today = todayJakarta()) {
  if (!p?.contractStart && !p?.contractEnd) return 'none';
  if (p.contractEnd && p.contractEnd < today) return 'ended';
  if (p.contractStart && p.contractStart > today) return 'upcoming';
  return 'active';
}
/** Check a contract period: { error } or {}. */
export function checkPeriod(start, end) {
  if (!ISO.test(start || '') || !ISO.test(end || '')) return { error: 'Give the contract start and end dates.' };
  if (end < start) return { error: 'The contract end must be on or after its start.' };
  return {};
}

export const EXCLUSIVE_SUGGESTIONS = ['Exclusive Booth Partner', 'Exclusive Venue Partner', 'Exclusive Merchandise Partner', 'Exclusive Food & Beverage Partner', 'Exclusive Transportation Partner'];
export const LOGO_VARIANTS = [
  { id: 'color', label: 'Main logo' },
  { id: 'dark', label: 'Dark-mode version' },
  { id: 'mono', label: 'Black & white version' },
];

export const emptyPartner = () => ({
  stakeholderGroup: '', marketResearchDate: '', contractStart: '', contractEnd: '', outreach: '',
  category: '', exclusiveType: '', noLogoObligation: false, year: null,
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
  return { partner: p };
}

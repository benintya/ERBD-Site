// Support requests: functionals and OCs ask ER's teams (NM, PR, Outreach) and/or BD's SBG for operational support.
export const DEPT_COLORS = { EB: '#37474f', FGL: '#e53935', TM: '#64b5f6', ER: '#43a047', BD: '#8e24aa', MKT: '#1a3a8f', EwA: '#fbc02d', iCX: '#1e88e5', oGTa: '#00acc1', oGV: '#fb8c00', OC: '#6d4c41' };
export const FOR_DEPTS = ['EB', 'FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV'];
export const OC_PROJECTS = [
  'Incoming Global Volunteer (Summer)', 'AIESEC Future Leaders (Summer)', 'LeadSeries', 'Join AIESEC', 'Global Village Summer',
  'Incoming Global Volunteer (Winter)', 'AIESEC Future Leaders (Winter)', 'Global Village Winter',
];
export const SUPPORT_TYPES = [
  ['company', 'Company visit'], ['agenda', 'Agenda'], ['transport', 'Transportation'], ['financial', 'Financial partner'],
  ['venue', 'Venue'], ['speaker', 'Speaking session'], ['other', 'Something else'],
];
/** Types that need terms of reference (an upload, a link, or both). */
export const TOR_REQUIRED = ['company', 'agenda', 'transport', 'speaker', 'venue'];
export const AUDIENCES = ['EP', 'LV', 'Youth', 'LC members'];
/** Who can be asked: [key, department, team]. */
export const ASSIGNEES = [['NM', 'ER', 'Network Maintenance'], ['PR', 'ER', 'Public Relations'], ['OR', 'ER', 'Outreach'], ['SBG', 'BD', 'Strategic Business Growth']];
export const STAKEHOLDERS = {
  NM: ['Universities', 'Government', 'BoA', 'Alumni'],
  PR: ['Media'],
  OR: ['NGOs', 'Communities', 'BEM/HIMA inside UI', 'BEM/HIMA outside UI'],
  SBG: ['Companies', 'Sponsors', 'Financial partners'],
};
export const assigneeLabel = (k) => { const a = ASSIGNEES.find((x) => x[0] === k); return a ? `(${a[1]}) ${a[2]}` : k === 'ER' ? 'ER' : k; };
export const assigneeShort = (k) => ({ NM: 'ER · NM', PR: 'ER · PR', OR: 'ER · Outreach', SBG: 'BD · SBG' }[k] || k);
/** Who a request asks, grouped by department: ['ER: NM, PR', 'BD: SBG']. */
export function assignGroups(assign = []) {
  const short = { NM: 'NM', PR: 'PR', OR: 'Outreach', SBG: 'SBG' };
  const out = [];
  for (const dept of ['ER', 'BD']) {
    const teams = assign.filter((k) => ASSIGNEES.find((a) => a[0] === k)?.[1] === dept).map((k) => short[k]);
    if (teams.length) out.push(`${dept}: ${teams.join(', ')}`);
    else if (dept === 'ER' && assign.includes('ER')) out.push('ER'); // before the ER teams were split
  }
  return out;
}
export const STATUSES = [['sent', 'Sent'], ['progress', 'In progress'], ['discussion', 'In discussion'], ['rejected', 'Rejected, finding another'], ['secured', 'Secured']];
export const statusLabel = (k) => STATUSES.find((x) => x[0] === k)?.[1] || 'Sent';
/** Older requests used open/done. */
export const normStatus = (s) => (s === 'done' ? 'secured' : STATUSES.some((x) => x[0] === s) ? s : 'sent');
export const typeLabel = (t) => SUPPORT_TYPES.find((x) => x[0] === t)?.[1] || 'Support';
export const FIELD_KINDS = [['text', 'Short answer'], ['long', 'Paragraph'], ['link', 'Link'], ['file', 'Photo or file']];

const n = (v) => Math.max(0, Math.round(Number(v) || 0));
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const people = (k) => plural(k, 'person').replace(/persons$/, 'people');
export const isUrl = (v) => /^https?:\/\/\S+\.\S+/i.test(String(v || '').trim());
/** One line describing what is needed, e.g. "transportation for 12 people from Depok to Bogor". */
export function supportBrief(type, d = {}, partner = '') {
  const t = (v) => String(v || '').trim();
  switch (type) {
    case 'company': return `a company visit${t(partner) ? ` to ${t(partner)}` : ''}${t(d.purpose) ? ` (${t(d.purpose)})` : ''}`;
    case 'agenda': return `an agenda${t(partner) ? ` with ${t(partner)}` : ''}${t(d.purpose) ? ` (${t(d.purpose)})` : ''}`;
    case 'transport': return `transportation for ${people(n(d.people))}${t(d.from) ? ` from ${t(d.from)}` : ''}${t(d.to) ? ` to ${t(d.to)}` : ''}`;
    case 'financial': return `${plural(n(d.count) || 1, 'financial partner')}${t(d.purpose) ? ` (${t(d.purpose)})` : ''}`;
    case 'venue': return `a venue for ${people(n(d.people))}${t(d.when) ? ` on ${t(d.when)}` : ''}${t(d.area) ? ` around ${t(d.area)}` : ''}`;
    case 'speaker': return `a speaker${t(d.who) ? ` (${t(d.who)})` : ''}${t(d.topic) ? ` on ${t(d.topic)}` : ''}${n(d.audience) ? ` for ${n(d.audience)}` : ''}${(d.persona || []).length ? ` ${n(d.audience) ? '' : 'for '}${d.persona.join('/')}` : ''}${n(d.audience) && !(d.persona || []).length ? ' people' : ''}`;
    default: return t(d.text) || 'some support';
  }
}
/** The request's details as [label, value] lines (for the detail view and the e-mail). */
export function supportLines(r) {
  const d = r.details || {}, out = [];
  const add = (l, v) => { if (String(v ?? '').trim() && v !== 0) out.push([l, String(v).trim()]); };
  switch (r.type) {
    case 'company': case 'agenda': add('What for', d.purpose); break;
    case 'transport': add('People', n(d.people) || ''); add('From', d.from); add('To', d.to); break;
    case 'financial': add('How many', n(d.count) || ''); add('For', d.purpose); break;
    case 'venue': add('People', n(d.people) || ''); add('When', d.when); add('Preferred area', d.area); break;
    case 'speaker': add('With whom', d.who); add('About', d.topic); add('Audience', (d.persona || []).join(', ')); add('Audience size', n(d.audience) || ''); break;
    case 'other': add('What', d.text); break;
    default:
  }
  for (const f of r.fields || []) add(f.label || 'Field', f.kind === 'file' ? (f.file?.name || '') : f.value);
  return out;
}
/** A request's ToR files and links (older requests had one of each). */
export const torFiles = (r) => r?.tors || (r?.tor ? [r.tor] : []);
export const torLinks = (r) => (r?.torLinks || (r?.torLink ? [r.torLink] : [])).filter((x) => String(x || '').trim());
/** What is still missing in a request (labels), before sending. `r.hasTor`: a ToR file or link is there. */
export function supportMissing(r) {
  const d = r.details || {}, miss = [];
  if (!String(r.byDept || '').trim()) miss.push('your department');
  if (!String(r.contact || '').trim()) miss.push('your LINE or WhatsApp');
  if (!r.type) miss.push('what you need');
  if (r.type === 'transport') { if (!n(d.people)) miss.push('how many people'); if (!String(d.from || '').trim()) miss.push('from where'); if (!String(d.to || '').trim()) miss.push('to where'); }
  if (r.type === 'financial' && !n(d.count)) miss.push('how many financial partners');
  if (r.type === 'venue') { if (!n(d.people)) miss.push('how many people'); if (!String(d.when || '').trim()) miss.push('when'); if (!String(d.area || '').trim()) miss.push('preferred area'); }
  if (r.type === 'speaker') { if (!String(d.topic || '').trim()) miss.push('the topic'); if (!(d.persona || []).length) miss.push('the audience'); if (!n(d.audience)) miss.push('how many in the audience'); }
  if (r.type === 'other' && !String(d.text || '').trim()) miss.push('what you need');
  if (torLinks(r).some((l) => !isUrl(l))) miss.push('working links to the terms of reference');
  else if (TOR_REQUIRED.includes(r.type) && !r.hasTor) miss.push('the terms of reference (upload or link)');
  for (const f of r.fields || []) if (!String(f.label || '').trim()) { miss.push('a name for each added field'); break; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.neededBy || ''))) miss.push('needed by');
  if (!(r.assign || []).length) miss.push('who to ask');
  return miss;
}

export const DEFAULT_SUPPORT_MAIL = {
  subject: '[ERBD Site] {dept} needs {type} by {neededBy}',
  body: 'Hi {to}!\n\nIt’s {from} ({contact}). {dept} is in need of {brief}, needed by {neededBy}.\nTarget partner: {partner}\n\n{details}\nNotes: {notes}\nTerms of reference: {tor}\n\nLet me know if you can help with this!\n\nSee the whole request and update its status on ERBD Site → Support: {link}',
};
export const DEFAULT_CANCEL_MAIL = {
  subject: '[ERBD Site] Cancelled: {dept} no longer needs {type}',
  body: 'Hi {to}!\n\nIt’s {from}. {dept}’s request for {brief} (needed by {neededBy}) has been cancelled, so there’s no need to work on it anymore.\n\nThank you for your help!\n\nERBD Site → Support: {link}',
};
export const MAIL_KEYS = ['to', 'from', 'contact', 'dept', 'brief', 'type', 'neededBy', 'partner', 'details', 'notes', 'tor', 'link'];
/** Fills {key}s; a line whose only placeholders are empty is dropped (so "Target partner: {partner}" disappears without one). */
export function fillMail(tpl, v) {
  const lines = String(tpl || '').split('\n').filter((line) => {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => MAIL_KEYS.includes(k));
    return !keys.length || keys.some((k) => String(v[k] ?? '').trim());
  });
  return lines.join('\n').replace(/\{(\w+)\}/g, (m, k) => (MAIL_KEYS.includes(k) ? String(v[k] ?? '') : m)).replace(/ \(\)/g, '').replace(/\n{3,}/g, '\n\n');
}

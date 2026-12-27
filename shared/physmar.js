// Physical marketing opportunities ("physmar"): ER adds info session / info booth opportunities (an event, or a
// general one open over a contract period); functionals and OCs book a date for their projects.
export const PM_KINDS = [['event', 'Event-based'], ['general', 'General opportunity']];
export const PM_SEGMENTS = ['Youth', 'Adults', 'School students', 'Faculty / major students', 'UI students', 'Jabodetabek students',
  'Indonesian citizens', 'International citizens', 'International youth'];
/** Projects a slot can be booked for, with their colour (a CSS colour or gradient). */
export const PM_PROJECTS = [
  ['iGV', '#1a237e'], ['LV', '#1a237e'], ['Host Family', '#1a237e'],
  ['oGV', '#f57c00'],
  ['oGTa', '#00acc1'],
  ['AFL Delegate', '#f9a825'], ['AFL Coaches', '#f9a825'],
  ['Join AIESEC', 'linear-gradient(90deg, #1a73e8, #8e24aa)'],
  ['LeadVisit', '#ff7043'], ['LeadCompetition', '#ff7043'], ['LeadConnect', '#ff7043'], ['LeadSummit', '#ff7043'],
  ['Global Village', '#7b1fa2'],
];
export const projectColor = (p) => PM_PROJECTS.find((x) => x[0] === p)?.[1] || '#5f6368';
/** A booker's department colour (FO: its functional's; OC: the OC colour). */
const DEPT_TINT = { EB: '#37474f', FGL: '#e53935', TM: '#64b5f6', ER: '#43a047', BD: '#8e24aa', MKT: '#1a3a8f', EwA: '#fbc02d', iCX: '#1e88e5', oGTa: '#00acc1', oGV: '#fb8c00', OC: '#6d4c41' };
export const deptColor = (d) => DEPT_TINT[String(d || '').trim().split(/\s+/)[0]] || DEPT_TINT[String(d || '').trim()] || (/^oc\b/i.test(String(d || '').trim()) ? DEPT_TINT.OC : '#6d4c41');
/** "Universitas Bakrie, Gedung A, Lt. 4, Jakarta Pusat" from its parts (older opportunities have only `location`). */
export const locationText = (o) => [o.locPlace, o.locBuilding, o.locFloor, o.locCity].map(t).filter(Boolean).join(', ') || t(o.location);
export const kindLabel = (k) => PM_KINDS.find((x) => x[0] === k)?.[1] || t(k);
export const PM_FACILITY_IDEAS = ['Table', 'Chair', 'Power outlet', 'Booth', 'Screen / projector', 'Sound system', 'Wi-Fi'];
export const PM_DEPTS = ['EB', 'FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'OC'];

const t = (v) => String(v ?? '').trim();
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(t(v));
const n = (v) => (t(v) === '' ? NaN : Number(v));
export const isUrl = (v) => /^https?:\/\/\S+\.\S+/i.test(t(v));

/** What's still missing in a new opportunity. */
export function oppMissing(o) {
  const m = [];
  if (!t(o.kind)) m.push('the kind of opportunity');
  if (!t(o.pic)) m.push('the PIC');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t(o.picEmail))) m.push('the PIC’s e-mail');
  if (!t(o.locPlace)) m.push('the place (campus, building or venue)');
  if (!t(o.locCity)) m.push('the city');
  if (!t(o.eventName)) m.push('the event name');
  if (!t(o.organizer)) m.push('the partner / organizer');
  const dates = (o.dates || []).filter((d) => isDay(d.from));
  if (!dates.length) m.push('at least one date');
  if ((o.dates || []).some((d) => (t(d.from) && !isDay(d.from)) || (t(d.to) && (!isDay(d.to) || d.to < d.from)))) m.push('dates that make sense (the end after the start)');
  if (!(n(o.slots) >= 1)) m.push('how many slots');
  if (!(n(o.audienceMin) >= 1)) m.push('the estimated audience');
  if (t(o.audienceMax) && !(n(o.audienceMax) >= n(o.audienceMin))) m.push('an audience range that makes sense');
  if (!(o.segments || []).length) m.push('the audience segment');
  if ((o.segments || []).includes('Faculty / major students') && !t(o.faculty)) m.push('which faculty or major');
  if (t(o.ageMin) && t(o.ageMax) && n(o.ageMax) < n(o.ageMin)) m.push('an age range that makes sense');
  if (!t(o.audienceNote)) m.push('a note on the audience');
  if (t(o.torLink) && !isUrl(o.torLink)) m.push('a working link to the ToR');
  return m;
}
/** What's still missing in a booking (the opportunity tells which dates are allowed). */
export function bookingMissing(b, opp) {
  const m = [];
  if (!t(b.name)) m.push('your name');
  if (!t(b.dept)) m.push('your department');
  if (!(b.projects || []).length) m.push('which project(s)');
  if (!isDay(b.date)) m.push('the date');
  else if (opp && !dateAllowed(opp, b.date)) m.push('a date the opportunity offers');
  if (!t(b.manpower)) m.push('manpower needed');
  if (!t(b.materials)) m.push('materials needed');
  if (!t(b.notes)) m.push('evaluation / notes');
  return m;
}
/** A date entry is one day ({from}) or a period ({from, to}); a booking picks one day. */
export const dateAllowed = (opp, day) => (opp.dates || []).some((d) => (t(d.to) ? day >= d.from && day <= d.to : day === d.from));
export const timeOn = (opp, day) => (opp.dates || []).find((d) => (t(d.to) ? day >= d.from && day <= d.to : day === d.from))?.time || '';
export const activeBookings = (opp) => (opp.bookings || []).filter((b) => !b.cancelled);
export const slotsLeft = (opp) => Math.max(0, (Number(opp.slots) || 0) - activeBookings(opp).length);
/** The last day it's open (past opportunities move away). */
export const lastDay = (opp) => (opp.dates || []).reduce((a, d) => [a, t(d.to) || d.from].sort().pop(), '');
export const firstDay = (opp) => (opp.dates || []).map((d) => d.from).sort()[0] || '';

const fmt = (d) => (isDay(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d);
export const dateText = (d) => (t(d.to) ? `${fmt(d.from)} – ${fmt(d.to)}` : fmt(d.from)) + (t(d.time) ? `, ${t(d.time)}` : '');
export const audienceText = (o) => `${t(o.audienceMin)}${t(o.audienceMax) && t(o.audienceMax) !== t(o.audienceMin) ? `–${t(o.audienceMax)}` : ''} people`;
export const segmentText = (o) => (o.segments || []).map((s) => (s === 'Faculty / major students' ? `${t(o.faculty) || 'faculty'} students` : s)).join(', ')
  + (t(o.ageMin) || t(o.ageMax) ? `, aged ${t(o.ageMin) || '?'}–${t(o.ageMax) || '?'}` : '');
export function facilitiesText(f = {}) {
  const out = [];
  for (const x of f.items || []) if (t(x.name)) out.push(Number(x.qty) ? `${x.qty} × ${t(x.name)}` : t(x.name));
  if (!f.items) { // older opportunities
    if (Number(f.tables)) out.push(`${f.tables} table${Number(f.tables) === 1 ? '' : 's'}`);
    if (Number(f.chairs)) out.push(`${f.chairs} chair${Number(f.chairs) === 1 ? '' : 's'}`);
    if (f.outlet) out.push('power outlet');
    if (f.booth) out.push('a proper booth');
  }
  if (t(f.other)) out.push(t(f.other));
  return out.join(', ');
}
/** The message a booker sends the opportunity's PIC (LINE / WhatsApp), and the e-mail body. */
export function bookingMessage(opp, b) {
  return [
    `Hi ${t(opp.pic)}! It’s ${t(b.name)} from ${t(b.dept)}.`,
    `I’ve booked ${t(opp.eventName)} (${t(opp.organizer)}) at ${locationText(opp)} on ${fmt(b.date)}${timeOn(opp, b.date) ? `, ${timeOn(opp, b.date)}` : ''} for ${(b.projects || []).join(', ')}.`,
    '',
    `Manpower: ${t(b.manpower)}`,
    `Materials: ${t(b.materials)}`,
    `Notes: ${t(b.notes)}`,
    '',
    'Thank you!',
  ].join('\n');
}

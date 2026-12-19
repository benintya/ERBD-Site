// Welcome greetings and special occasions (Christmas, Eid, Halloween…): the greeting under the top bar,
// and for an occasion the top bar's colours and decorations. Developers edit all of it in Settings.
// Greeting texts use {name} where the nickname goes (shown in bold).
// Image references: "icon:<name>" for a built-in icon, "asset:<name>" for an image a developer uploaded.

export const SLOTS = [
  { id: 'any', label: 'Any time' },
  { id: 'morning', label: 'Morning (04–11)' },
  { id: 'day', label: 'Daytime (11–17)' },
  { id: 'evening', label: 'Evening (17–22)' },
  { id: 'late', label: 'Late night (22–04)' },
];
export const PLACEMENTS = [
  { id: 'scatter', label: 'Scattered across the top bar', max: 12 },
  { id: 'corners', label: 'Corners of the top bar (left, right)', max: 2 },
  { id: 'beside', label: 'Beside the welcome text', max: 1 },
  { id: 'background', label: 'Faint page background', max: 8 },
];
export const ICONS = ['pumpkin', 'bat', 'grave', 'ghost', 'snowflake', 'tree', 'gift', 'star', 'firework', 'confetti', 'crescent', 'lantern', 'ketupat', 'flag', 'heart'];

const occ = (id, name, greeting, start, end, yearly, colors, imgs) => ({
  id, name, greeting, start, end, yearly, enabled: true, colors,
  placements: Object.fromEntries(PLACEMENTS.map((p) => [p.id, { on: true, images: imgs[p.id].map((x) => `icon:${x}`) }])),
});

export const DEFAULT_THEME = {
  greetings: [
    { text: 'What’s up, {name}?', slot: 'any' },
    { text: 'Welcome back, {name}!', slot: 'any' },
    { text: 'Productive morning, {name}?', slot: 'morning' },
    { text: 'Rise and shine, {name}!', slot: 'morning' },
    { text: 'Had breakfast, {name}?', slot: 'morning' },
    { text: 'Lunch break yet, {name}?', slot: 'day' },
    { text: 'Keep it going, {name}!', slot: 'day' },
    { text: 'Good evening, {name}!', slot: 'evening' },
    { text: 'Late night jam session, {name}?', slot: 'late' },
    { text: 'Still grinding, {name}?', slot: 'late' },
    { text: 'Up late, {name}?', slot: 'late' },
  ],
  occasions: [
    occ('christmas', 'Christmas', 'Merry Christmas, {name}!', '2026-12-18', '2026-12-26', true,
      { bar: '#1f5136', ink: '#fff6e8', accent: '#e0453f' },
      { scatter: ['snowflake', 'star', 'gift', 'snowflake', 'star', 'snowflake'], corners: ['tree', 'gift'], beside: ['tree'], background: ['snowflake', 'star'] }),
    occ('new-year', 'New Year', 'Happy New Year, {name}!', '2026-12-30', '2027-01-02', true,
      { bar: '#121a33', ink: '#ffffff', accent: '#f2c14e' },
      { scatter: ['firework', 'star', 'confetti', 'firework', 'star'], corners: ['firework', 'firework'], beside: ['firework'], background: ['star', 'confetti'] }),
    occ('eid-al-fitr', 'Eid al-Fitr', 'Happy Eid Mubarak, {name}!', '2027-03-08', '2027-03-14', false,
      { bar: '#0f5a45', ink: '#fdf6e3', accent: '#e2b84a' },
      { scatter: ['star', 'lantern', 'star', 'ketupat', 'star'], corners: ['crescent', 'lantern'], beside: ['ketupat'], background: ['crescent', 'star'] }),
    occ('independence', 'Indonesian Independence Day', 'Dirgahayu Indonesia, {name}!', '2026-08-14', '2026-08-18', true,
      { bar: '#c8102e', ink: '#ffffff', accent: '#ffffff' },
      { scatter: ['flag', 'star', 'confetti', 'flag', 'star'], corners: ['flag', 'flag'], beside: ['flag'], background: ['star', 'flag'] }),
    occ('halloween', 'Halloween', 'Happy Halloween, {name}!', '2026-10-25', '2026-10-31', true,
      { bar: '#17131c', ink: '#ffe9d2', accent: '#f07a1a' },
      { scatter: ['bat', 'pumpkin', 'bat', 'ghost', 'bat', 'pumpkin'], corners: ['grave', 'pumpkin'], beside: ['pumpkin'], background: ['bat', 'pumpkin', 'grave'] }),
  ],
};

/* ---------------- picking ---------------- */
/** Jakarta date (YYYY-MM-DD) and hour for a moment. */
export function jakartaNow(now = new Date()) {
  const j = new Date(now.getTime() + 7 * 3600 * 1000);
  return { date: j.toISOString().slice(0, 10), hour: j.getUTCHours() };
}
export function slotOf(hour) {
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'day';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late';
}
/** Is a date inside an occasion? Yearly occasions ignore the year (and may wrap over New Year). */
export function occasionOn(o, date) {
  if (!o?.enabled || !o.start || !o.end) return false;
  if (!o.yearly) return date >= o.start && date <= o.end;
  const md = date.slice(5), a = o.start.slice(5), b = o.end.slice(5);
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}
/** The occasion running on that date (the first in the list wins). */
export const activeOccasion = (theme, date) => (theme?.occasions || []).find((o) => occasionOn(o, date)) || null;

/** A greeting for this visit: the occasion's (only if this person hasn't had it yet: seenOccasion), else a random one
 *  for the time of day (not the same as last time). */
export function pickGreeting(theme, now = new Date(), last = '', rnd = Math.random, { occasionsOn = true, seen = () => false } = {}) {
  const { date, hour } = jakartaNow(now);
  const o = occasionsOn ? activeOccasion(theme, date) : null;
  if (o?.greeting && !seen(o)) return { text: o.greeting, occasion: o.id };
  const slot = slotOf(hour);
  let pool = (theme?.greetings || []).filter((g) => g.text && (g.slot === slot || g.slot === 'any'));
  if (!pool.length) pool = [{ text: 'Welcome, {name}' }];
  const fresh = pool.length > 1 ? pool.filter((g) => g.text !== last) : pool;
  return { text: fresh[Math.floor(rnd() * fresh.length)].text, occasion: '' };
}
/** Split a greeting into parts around {name}: [{ text }, { name: true }, { text }]. */
export function greetingParts(text) {
  const t = String(text || 'Welcome, {name}');
  const parts = t.split('{name}');
  const out = [];
  parts.forEach((p, i) => { if (p) out.push({ text: p }); if (i < parts.length - 1) out.push({ name: true }); });
  if (!t.includes('{name}')) out.push({ text: ' ' }, { name: true });
  return out;
}

/* ---------------- validation (server) ---------------- */
const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s/-]{3,40}\)|[a-z]{3,20})$/i;
export const cleanColor = (v, fallback) => (COLOR_RE.test(String(v || '').trim()) ? String(v).trim() : fallback);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const IMAGE_REF_RE = /^(icon:[a-z-]{2,20}|asset:occ-[a-z0-9-]{4,40})$/;

export function cleanTheme(input) {
  const s = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const greetings = (Array.isArray(input?.greetings) ? input.greetings : []).slice(0, 40)
    .map((g) => ({ text: s(g.text, 80), slot: SLOTS.some((x) => x.id === g.slot) ? g.slot : 'any' })).filter((g) => g.text);
  if (!greetings.length) return { error: 'Keep at least one greeting.' };
  const ids = new Set();
  const occasions = [];
  for (const o of (Array.isArray(input?.occasions) ? input.occasions : []).slice(0, 24)) {
    const name = s(o.name, 40);
    if (!name) return { error: 'Every occasion needs a name.' };
    let id = s(o.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, '-') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    while (ids.has(id)) id += '-2';
    ids.add(id);
    if (!DATE_RE.test(o.start || '') || !DATE_RE.test(o.end || '')) return { error: `${name}: give a start and an end date.` };
    if (!o.yearly && o.end < o.start) return { error: `${name}: the end date is before the start date.` };
    const placements = {};
    for (const p of PLACEMENTS) {
      const v = o.placements?.[p.id] || {};
      placements[p.id] = { on: !!v.on, images: (Array.isArray(v.images) ? v.images : []).filter((x) => IMAGE_REF_RE.test(x)).slice(0, p.max) };
    }
    occasions.push({
      id, name, greeting: s(o.greeting, 80), start: o.start, end: o.end, yearly: !!o.yearly, enabled: o.enabled !== false,
      colors: { bar: cleanColor(o.colors?.bar, '#222222'), ink: cleanColor(o.colors?.ink, '#ffffff'), accent: cleanColor(o.colors?.accent, '#ffcc00') },
      placements,
    });
  }
  return { theme: { greetings, occasions } };
}
/** Uploaded images an occasion list uses (to keep them; others can be cleaned up). */
export const usedAssets = (theme) => new Set((theme?.occasions || []).flatMap((o) => Object.values(o.placements || {}).flatMap((p) => p.images || []))
  .filter((x) => x.startsWith('asset:')).map((x) => x.slice(6)));

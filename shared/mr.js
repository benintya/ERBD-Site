// Market Research (MR): one page per partner, with a board people arrange freely, contacts, a PIC and a status.
// Partners here don't have to be in the Partner Database (many are researched or approached but never secured).

export const MR_STATUSES = [
  { id: 'researching', label: 'Never been approached', color: '#7e57c2' },
  { id: 'approached', label: 'Approaching', color: '#1e88e5' },
  { id: 'noresponse', label: 'No response', color: '#90a4ae' },
  { id: 'rejected', label: 'Rejected', color: '#e53935', note: true },
  { id: 'securing', label: 'Drafting contract', color: '#fb8c00' },
  { id: 'partnered', label: 'Partnered', color: '#43a047' },
  { id: 'dna', label: 'Do not approach', color: '#17181c', note: true },
  // no longer offered, still shown on partners that have them
  { id: 'intro', label: 'Intro meeting done', color: '#00897b', hidden: true },
  { id: 'ended', label: 'Contract ended', color: '#6d4c41', hidden: true },
];
export const statusOf = (id) => MR_STATUSES.find((s) => s.id === id) || MR_STATUSES[0];
export const REJECT_REASONS = [
  { id: 'budget', label: 'No budget' },
  { id: 'timing', label: 'Bad timing' },
  { id: 'aligned', label: 'Not aligned' },
  { id: 'csr', label: 'No CSR program' },
  { id: 'silent', label: 'No response after the intro' },
  { id: 'other', label: 'Other' },
];
export const reasonLabel = (id) => (REJECT_REASONS.find((r) => r.id === id) || {}).label || '';
export const STALE_DAYS = 60;
export const LOCK_IDLE_MS = 2 * 60 * 1000; // an editor quiet this long loses the lock
export const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
export const MAX_VERSIONS = 50;

/** A status that hasn't moved in 60 days (and isn't settled) is stale: ask the PIC before approaching. */
export function isStale(p, now = Date.now()) {
  if (['partnered', 'ended', 'rejected'].includes(p.status)) return false;
  const at = Date.parse(p.updatedAt || p.statusAt || p.createdAt || 0);
  return !!at && now - at > STALE_DAYS * 86400e3;
}

/* ---------- the board ---------- */
export const EL_TYPES = ['sticky', 'text', 'shape', 'frame', 'image', 'link', 'program', 'arrow', 'table', 'project'];
export const ARROW_HEADS = ['end', 'both', 'none'];
/** Connection dots on every item: the middle of each side and the corners. */
export const ANCHORS = ['t', 'r', 'b', 'l', 'tl', 'tr', 'bl', 'br'];
export const PROGRAM_FIELDS = [['desc', 'Description'], ['date', 'Date'], ['agenda', 'Agenda'], ['align', 'Possible alignment']];
// the ones the card shows and edits (v1.40.4: agenda and possible alignment are no longer asked; what was written is kept)
export const PROGRAM_SHOWN = [['desc', 'Description'], ['date', 'Date']];
export const STICKY_COLORS = ['#fff59d', '#ffcc80', '#f8bbd0', '#c5e1a5', '#b3e5fc', '#d1c4e9', '#eeeeee'];
export const SHAPE_COLORS = ['#ffffff', '#e3f2fd', '#e8f5e9', '#fff3e0', '#fce4ec', '#ede7f6', '#263238'];
export const FONTS = [
  { id: 'site', label: 'Site font', css: 'var(--font-head)' },
  { id: 'inter', label: 'Inter', css: "'Inter', system-ui, sans-serif" },
  { id: 'lora', label: 'Lora (serif)', css: "'Lora', Georgia, serif" },
  { id: 'playfair', label: 'Playfair Display', css: "'Playfair Display', Georgia, serif" },
  { id: 'caveat', label: 'Caveat (handwriting)', css: "'Caveat', cursive" },
  { id: 'mono', label: 'JetBrains Mono', css: "'JetBrains Mono', ui-monospace, monospace" },
];
export const fontCss = (id) => (FONTS.find((f) => f.id === id) || FONTS[0]).css;
export const DEFAULT_STYLE = { font: 'site', size: 16, bold: false, italic: false, underline: false, align: 'left', line: 1.4, letter: 0, list: 'none', color: '#1d1f24' };
const uid = () => Math.random().toString(36).slice(2, 10);
export const newId = uid;

/** A fresh board, Canva style: a title, then clean cards for background, programs (program cards) and alignment. */
export function templateBoard(name = '') {
  const card = (x, y, w, h, title) => ({ id: uid(), type: 'frame', x, y, w, h, z: 0, color: '#ffffff', text: title, style: { ...DEFAULT_STYLE, size: 22, bold: true } });
  const body = (x, y, w, h, text) => ({ id: uid(), type: 'text', x, y, w, h, z: 2, color: '#ffffff', text, style: { ...DEFAULT_STYLE, size: 15, line: 1.6, list: 'bullet', color: '#5f6368' } });
  return { v: 1, elements: [
    { id: uid(), type: 'text', x: 0, y: -110, w: 900, h: 70, z: 2, color: '#ffffff', text: name || 'Partner name', style: { ...DEFAULT_STYLE, size: 44, bold: true } },
    card(0, 0, 640, 460, 'Organisation background & values'),
    body(28, 70, 584, 360, 'What they do, and for whom\nMission, vision and values\nSize, founded, where they are\nRecent news or campaigns\nWhat they have invested in other organisations'),
    card(680, 0, 900, 460, 'Programs / products'),
    newProgram(708, 64),
  ] };
}
/** AIESEC products and initiatives a partner's program can be connected to (anyone adds more and changes their colours). */
export const DEFAULT_PRODUCTS = [
  { id: 'igv', name: 'Incoming Global Volunteer', short: 'iGV', color: '#1a237e', kind: 'product', portfolio: true },
  { id: 'ogv', name: 'Outgoing Global Volunteer', short: 'oGV', color: '#f85a40', kind: 'product' },
  { id: 'ogta', name: 'Outgoing Global Talent', short: 'oGTa', color: '#0db9c1', kind: 'product' },
  { id: 'afl', name: 'AIESEC Future Leaders', short: 'AFL', color: '#ffc705', kind: 'product' },
  { id: 'ls', name: 'LeadSeries', short: 'LS', color: '#e64e40', kind: 'initiative' },
  { id: 'ja', name: 'Join AIESEC', short: 'JA', color: '#0283ff', kind: 'initiative' },
  { id: 'gvil', name: 'Global Village', short: 'GV', color: '#aa1e80', kind: 'initiative' },
];
// the brand colours (v1.39.2): a saved list still on an older default follows; Host Family is gone
const OLD_DEFAULTS = { ogv: ['#f57c00'], ogta: ['#00acc1'], afl: ['#f9a825'], ls: ['#ff7043'], ja: ['#e91e63'], gvil: ['#7b1fa2'] };
export const brandProducts = (list) => (list || DEFAULT_PRODUCTS).filter((p) => p.id !== 'hf')
  .map((p) => (OLD_DEFAULTS[p.id]?.includes(String(p.color).toLowerCase()) ? { ...p, color: DEFAULT_PRODUCTS.find((d) => d.id === p.id).color } : p));
/** A product chip's background: AIESEC Member (Join AIESEC) in its own colour is a blue gradient. */
export const productBg = (p) => (p?.id === 'ja' && String(p.color).toLowerCase() === '#0283ff' ? 'linear-gradient(90deg, #0283ff, #4548db)' : p?.color);
export function cleanProduct(x = {}) {
  return { name: String(x.name ?? '').trim().slice(0, 80), short: String(x.short ?? '').trim().slice(0, 20), color: /^#[0-9a-f]{6}$/i.test(String(x.color || '')) ? x.color : '#607d8b',
    kind: x.kind === 'initiative' ? 'initiative' : 'product' };
}
/** A program card: a picture on top, the program's name, then description, date, agenda and possible alignment. */
export const PROGRAM_COLOR = '#e7e9ed';
export const newProgram = (x, y) => ({ id: uid(), type: 'program', x, y, w: 300, h: 330, z: 3, color: PROGRAM_COLOR, text: '', style: { ...DEFAULT_STYLE },
  img: '', name: '', p: { desc: '', date: '', agenda: '', align: '' } });

const num = (v, d, lo = -1e6, hi = 1e6) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const str = (v, k) => String(v ?? '').slice(0, k);
const color = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? v : d);
const safeUrl = (v) => (/^https?:\/\/\S+$/i.test(String(v || '').trim()) ? String(v).trim().slice(0, 2000) : '');
const safeLogo = (v) => { const t = String(v || '').trim(); return /^\/(gv|products|sdg)\/[\w.-]+$/.test(t) || /^\/api\/[\w/-]+$/.test(t) || /^https:\/\/\S+$/.test(t) ? t.slice(0, 2000) : ''; };
const safeSrc = (v) => { const s = String(v || '').trim(); return /^\/api\/mr\/img\/[\w-]+$/.test(s) || /^https:\/\/\S+$/.test(s) ? s.slice(0, 2000) : ''; };

/** Keep only what the board needs, within sensible limits (the server and the browser both run this). */
export function cleanBoard(b, inner = false) {
  const els = (Array.isArray(b?.elements) ? b.elements : []).slice(0, 1500).filter((e) => EL_TYPES.includes(e?.type));
  const seen = new Set();
  return { v: 1, elements: els.map((e) => {
    let id = str(e.id, 20).replace(/[^\w-]/g, '') || uid(); if (seen.has(id)) id = uid(); seen.add(id);
    const st = e.style || {};
    const out = { id, type: e.type, x: num(e.x, 0), y: num(e.y, 0), w: num(e.w, 200, 20, 6000), h: num(e.h, 120, 20, 6000), z: num(e.z, 1, -1000, 100000),
      // program cards: the old default grey becomes the lighter default (v1.40.5)
      color: e.type === 'program' && String(e.color).toLowerCase() === '#d9d9d9' ? PROGRAM_COLOR : color(e.color, e.type === 'sticky' ? STICKY_COLORS[0] : '#ffffff'), text: str(e.text, 20000),
      style: { font: FONTS.some((f) => f.id === st.font) ? st.font : 'site', size: num(st.size, 16, 6, 200), bold: !!st.bold, italic: !!st.italic, underline: !!st.underline,
        align: ['left', 'center', 'right'].includes(st.align) ? st.align : 'left', line: num(st.line, 1.4, 0.8, 3), letter: num(st.letter, 0, -3, 20),
        list: ['none', 'bullet', 'number'].includes(st.list) ? st.list : 'none', color: color(st.color, DEFAULT_STYLE.color) } };
    if (e.type === 'shape') out.shape = ['rect', 'round', 'ellipse'].includes(e.shape) ? e.shape : 'round';
    if (e.type === 'image') { out.src = safeSrc(e.src); out.alt = str(e.alt, 200); out.link = safeUrl(e.link); }
    if (e.type === 'arrow') {
      out.from = str(e.from, 20).replace(/[^\w-]/g, ''); out.to = str(e.to, 20).replace(/[^\w-]/g, '');
      out.fromA = ANCHORS.includes(e.fromA) ? e.fromA : ''; out.toA = ANCHORS.includes(e.toA) ? e.toA : '';
      for (const k of ['x1', 'y1', 'x2', 'y2']) out[k] = num(e[k], 0);
      out.head = ARROW_HEADS.includes(e.head) ? e.head : 'end'; out.dashed = !!e.dashed; out.curve = !!e.curve; out.elbow = !e.curve && !!e.elbow; out.front = !!e.front; // brought forward: drawn above the cards
      out.width = num(e.width, 2, 1, 10);
      // a right-angle line's middle segment, moved by hand (v1.40.1): where it sits between the two ends (0 = start, 1 = end)
      if (e.mid !== undefined && e.mid !== null && e.mid !== '' && Number.isFinite(Number(e.mid))) out.mid = num(e.mid, 0, -5000, 5000);
      // bends moved by hand (v1.40.3): the points between the two ends
      if (Array.isArray(e.pts) && e.pts.length) out.pts = e.pts.slice(0, 24).map((p) => ({ x: num(p?.x, 0, -1e6, 1e6), y: num(p?.y, 0, -1e6, 1e6) }));
      out.color = color(e.color, '#5f6368');
    }
    if (e.type === 'table') out.rows = (Array.isArray(e.rows) ? e.rows : [['', ''], ['', '']]).slice(0, 40).map((r) => (Array.isArray(r) ? r : []).slice(0, 12).map((c) => str(c, 500)));
    if (e.type === 'program') {
      out.img = safeSrc(e.img); out.name = str(e.name, 200);
      if (e.imgH) out.imgH = num(e.imgH, 140, 60, 500); // the picture's height (set by dragging its bottom edge)
      out.imgZoom = num(e.imgZoom, 1, 1, 4); out.imgX = num(e.imgX, 50, 0, 100); out.imgY = num(e.imgY, 50, 0, 100); // the picture's zoom and where it's centred
      out.p = Object.fromEntries(PROGRAM_FIELDS.map(([k]) => [k, str(e.p?.[k], 2000)]));
      // connections to AIESEC products / initiatives (for iGV: a portfolio project, its plan, a week and an activity)
      out.links = (Array.isArray(e.links) ? e.links : []).slice(0, 12).map((l) => ({ id: str(l?.id, 20).replace(/[^\w-]/g, '') || uid(), product: str(l?.product, 40).replace(/[^\w-]/g, ''),
        project: str(l?.project, 60), projectName: str(l?.projectName, 80), sdg: str(l?.sdg, 12), plan: str(l?.plan, 40), week: str(l?.week, 200), activity: str(l?.activity, 600), note: str(l?.note, 1000) })).filter((l) => l.product);
    }
    if (e.type === 'project') { // an AIESEC project card: which product and project, which plan (6 or 8 weeks), why it fits
      out.product = str(e.product, 40).replace(/[^\w-]/g, ''); out.projectId = str(e.projectId, 60).replace(/[^\w-]/g, ''); out.name = str(e.name, 120);
      out.weeks = Number.isInteger(Number(e.weeks)) && Number(e.weeks) >= 1 && Number(e.weeks) <= 16 ? Number(e.weeks) : 6; out.note = str(e.note, 1000);
      // one activity of a week (v1.39): which week and activity, with their words kept in case the project changes later
      if (Number.isInteger(Number(e.act)) && Number(e.act) >= 0 && e.act !== '' && e.act !== null) {
        out.week = Math.max(0, Math.min(11, Math.round(Number(e.week) || 0))); out.act = Math.max(0, Math.min(14, Math.round(Number(e.act))));
        out.weekTitle = str(e.weekTitle, 200); out.actText = str(e.actText, 600);
        // a copy of what the card showed (v1.40.2), so it stays as it was if the project or product changes or is removed
        out.prodShort = str(e.prodShort, 30); out.logo = safeLogo(e.logo); out.sdg = str(e.sdg, 12); out.single = !!e.single;
        out.aim = str(e.aim, 600); out.objectives = str(e.objectives, 2000); out.link = safeUrl(e.link);
      }
    }
    // a program or activity card made taller by hand keeps that height (it still grows to fit what's written)
    if (['program', 'project'].includes(e.type) && Number(e.fixH) > 0) out.fixH = num(e.fixH, 0, 20, 6000);
    if (e.type === 'link') { out.url = safeUrl(e.url); out.title = str(e.title, 300); out.desc = str(e.desc, 600); out.img = safeSrc(e.img); out.site = str(e.site, 120); out.slide = str(e.slide, 10); }
    return out;
  }), ...(b?.addAt && Number.isFinite(Number(b.addAt.x)) ? { addAt: { x: num(b.addAt.x, 0), y: num(b.addAt.y, 0) } } : {}),
  // tabs (v1.40): the first tab is this board; more tabs are boards of their own, editable by anyone like the first
  ...(inner ? {} : { mainName: str(b?.mainName, 40).trim(),
    pages: (Array.isArray(b?.pages) ? b.pages : []).slice(0, 12).map((pg) => ({ id: str(pg?.id, 20).replace(/[^\w-]/g, '') || uid(), name: str(pg?.name, 40).trim() || 'Tab', ...cleanBoard(pg, true) })) }) };
}
/** All the words on a board, for the dashboard's search. */
export const boardText = (b) => [...(b?.elements || []), ...(b?.pages || []).flatMap((pg) => pg.elements || [])].map((e) => [e.text, e.title, e.desc, e.url, e.alt, e.name, ...Object.values(e.p || {}), ...(e.rows || []).flat(), ...(e.links || []).flatMap((l) => [l.projectName, l.week, l.activity, l.note]), e.note].filter(Boolean).join(' ')).join(' ').replace(/\s+/g, ' ').slice(0, 20000);

/* ---------- contacts: phone and e-mail stay hidden until someone presses Show (logged) ---------- */
export const CONTACT_FIELDS = ['name', 'role', 'phone', 'email', 'line', 'instagram', 'note'];
export const PRIVATE_FIELDS = ['phone', 'email', 'line', 'instagram'];
export function cleanContact(c = {}) {
  return { id: str(c.id, 20).replace(/[^\w-]/g, '') || uid(), name: str(c.name, 80).trim(), role: str(c.role, 80).trim(), phone: str(c.phone, 40).trim(),
    email: str(c.email, 120).trim(), line: str(c.line, 60).trim(), instagram: str(c.instagram, 60).trim().replace(/^@/, ''), note: str(c.note, 300).trim(),
    head: str(c.head, 20).replace(/[^\w-]/g, '') }; // head: the contact they report to (shown above them)
}
export const maskValue = (v) => (!v ? '' : v.includes('@') ? v.replace(/^(.).*(@.).*$/, '$1•••$2•••') : `${'•'.repeat(Math.max(3, v.length - 3))}${v.slice(-3)}`);
export const maskContact = (c) => ({ ...c, ...Object.fromEntries(PRIVATE_FIELDS.map((k) => [k, maskValue(c[k])])), masked: true });

/* ---------- AIESEC projects (shown as project cards on boards); iGV starts from the GV portfolio, anyone can add or edit ---------- */
export const PLAN_WEEKS = [4, 6, 8];
const cleanActivity = (a) => ({ text: str(a?.text, 1000).trim(), aim: str(a?.aim, 600).trim(), objectives: str(a?.objectives, 1200).trim(), link: safeUrl(a?.link) });
export function cleanProject(x) {
  // the 4-, 6- and 8-week plans, plus any other length someone made ("Others", 1–16 weeks) that has weeks in it
  const given = Array.isArray(x?.plans) ? x.plans : [];
  const extra = [...new Set(given.map((p) => Number(p?.weeks)).filter((w) => Number.isInteger(w) && w >= 1 && w <= 16 && !PLAN_WEEKS.includes(w)
    && given.some((p) => Number(p?.weeks) === w && Array.isArray(p.plan) && p.plan.length)))].sort((a, b) => a - b);
  const plans = [...PLAN_WEEKS, ...extra].map((w) => {
    const src = given.find((p) => Number(p?.weeks) === w);
    return { weeks: w, plan: (Array.isArray(src?.plan) ? src.plan : []).slice(0, 12).map((wk, i) => ({ title: str(wk?.title, 200).trim() || `Week ${i + 1}`,
      activities: (Array.isArray(wk?.activities) ? wk.activities : []).slice(0, 15).map(cleanActivity).filter((a) => a.text) })) };
  });
  return { id: str(x?.id, 60).replace(/[^\w-]/g, '') || uid(), product: str(x?.product, 40).replace(/[^\w-]/g, ''), name: str(x?.name, 120).trim(),
    desc: str(x?.desc, 2000).trim(), sdg: str(x?.sdg, 12),
    short: str(x?.short, 300).trim(), // one sentence; **words** are shown bold
    logo: /^\/(gv|products)\/[\w-]+\.png$/.test(x?.logo || '') || /^\/api\/mr\/img\/mrimg-[a-f0-9]{16}$/.test(x?.logo || '') ? x.logo : safeUrl(x?.logo),
    single: !!x?.single, facts: str(x?.facts, 200).trim(), theme: str(x?.theme, 200).trim(), // an event (one plan of sections, not weeks)
    color: /^#[0-9a-f]{6}$/i.test(x?.color || '') ? x.color.toLowerCase() : '', plans };
}
// the 17 Sustainable Development Goals: their colours and short names (for project cards' SDG badge)
export const SDG_GOALS = [null,
  ['#e5243b', 'No poverty'], ['#dda63a', 'Zero hunger'], ['#4c9f38', 'Good health and well-being'], ['#c5192d', 'Quality education'],
  ['#ff3a21', 'Gender equality'], ['#26bde2', 'Clean water and sanitation'], ['#fcc30b', 'Affordable and clean energy'], ['#a21942', 'Decent work and economic growth'],
  ['#fd6925', 'Industry, innovation and infrastructure'], ['#dd1367', 'Reduced inequalities'], ['#fd9d24', 'Sustainable cities and communities'], ['#bf8b2e', 'Responsible consumption and production'],
  ['#3f7e44', 'Climate action'], ['#0a97d9', 'Life below water'], ['#56c02b', 'Life on land'], ['#00689d', 'Peace, justice and strong institutions'], ['#19486a', 'Partnerships for the goals']];
/** "8.9" → 8 (the goal of an SDG target), or 0 */
export const sdgGoal = (t) => { const n = parseInt(String(t || ''), 10); return n >= 1 && n <= 17 ? n : 0; };
/** A project's colour: its own, else its SDG's (iGV portfolio), else its product's. */
export const projectColor = (p, productColor) => p?.color || (sdgGoal(p?.sdg) ? SDG_GOALS[sdgGoal(p.sdg)][0] : '') || productColor || '#607d8b';
/** The project list: the GV portfolio (as iGV), with anyone's edits and new projects on top. */
// one sentence per GV project, for its card (the key words bold)
export const GV_SHORT = {
  heartbeat: 'Community outreach to **raise awareness about preventing non-communicable diseases**, healthy habits and mental health.',
  fingerprint: 'Workshops that **build cognitive and transferable skills** for people of all ages.',
  'global-classroom': 'Opening **spaces for quality education** for people of all ages, from literacy to numeracy.',
  discover: 'A holistic programme building youth’s **critical thinking, emotional intelligence and sustainable habits**.',
  'happy-bus': '**Inclusive, quality education for children** in disadvantaged villages.',
  'youth-4-impact': 'Raising **awareness of the SDGs and global citizenship**, and getting young people involved.',
  'raise-your-voice': 'Educational spaces on **gender issues**, and local initiatives to work on solutions.',
  'skill-up': '**Soft and hard skills training** and career guidance to help young people into decent jobs.',
  'on-the-map': 'Helping local communities **build sustainable tourism** that brings income and jobs.',
  equify: 'Teaching the basics of inequality and **backing local initiatives against discrimination**.',
  'eco-city': 'Raising awareness of **sustainable communities and lifestyles** through volunteers’ experiences.',
  eat4change: 'Showing high school students **the environmental impact of their diets**, and encouraging plant-based choices.',
  'green-leaders': '**Climate change education** and community action plans to reduce harm to the environment.',
  aquatica: 'Concrete activities with coastal communities to **reduce marine pollution**.',
  explorer: 'Teaching communities about **local ecosystems and biodiversity**, and sustainable practices.',
  rooted: 'Building communities’ capacity to **protect natural habitats and biodiversity**.',
  'my-self-my-world': '**Strengthening partnerships** that bring the SDGs into local communities.',
  'scale-up': 'Building the capacity of **local NGOs and foundations** to create social impact.',
};
// LeadSeries 2026 agendas (from its deck): each is an event, so one plan of sections instead of weeks
const act = (text, aim = '', objectives = '') => ({ text, aim, objectives, link: '' });
const event = (id, name, logo, short, facts, theme, sections) => ({ id, product: 'ls', name, logo, short, facts, theme, single: true,
  plans: [{ weeks: 6, plan: sections.map(([title, acts]) => ({ title, activities: acts })) }, { weeks: 8, plan: [] }] });
export const LS_PROJECTS = [
  event('ls-competition', 'LeadCompetition', '/products/ls-competition.png', 'An **international case competition** with leading consulting firms as case collaborators.',
    'Main event | 15 May – 11 Aug 2026 | place TBA | 350+ participants, 132 teams', 'Into the Unknown: Forging a Path for an Uncertain Tomorrow', [
      ['How partners join', [act('Case collaborator', 'give participants a real-world business case to solve', 'Sharpen participants’ analytical and problem-solving skills'), act('Mentor on Mentoring Day', 'guide the teams before the pitching rounds')]],
      ['Timeline', [act('Early bird registration · 15–20 May 2026'), act('Normal registration · 21 May – 4 Jun 2026'), act('Case distribution · 12 Jun 2026'), act('Preliminary round · 13 Jun – 2 Jul 2026'),
        act('Semi-final round · 7–22 Jul 2026'), act('Mentoring Day · 30 Jul 2026'), act('Pitching Day · 7 Aug 2026'), act('Grand Final and Awarding Night · 8 Aug 2026')]]]),
  event('ls-connect', 'LeadConnect', '/products/ls-connect.png', 'A **networking session** where students meet professionals from many industries in a relaxed setting.',
    'Pre-event | 27 Jun 2026 | place TBA | 80+ participants', 'The Pathfinder’s Compass: Building Networks to Navigate the Unknown', [
      ['How partners join', [act('Mentor at the networking session', 'share career paths and experiences with participants', 'Help participants discover the path they want to create\nGrow their professional network')]]]),
  event('ls-visit', 'LeadVisit', '/products/ls-visit.png', '**Company visits** that show students real workplaces in FMCG, consulting, tech, start-ups, creative and finance.',
    'Pre-event | Jul – Aug 2026 | 195+ participants', 'The Industrial Revolution: Where Systems Come to Life', [
      ['How partners join', [act('Host a company visit', 'give participants firsthand exposure to your workplace', 'Show workplace dynamics\nIntroduce career opportunities\nShare insights into your industry')]]]),
  event('ls-talk', 'LeadSummit / LeadTalk', '/products/ls-talk.png', 'The main stage: **inspiring sessions with passionate, knowledgeable speakers**.',
    'Main event | 6 Aug 2026 | Balai Purnomo | 500+ participants', 'Outrun or Outlast: Thriving in the Age of Relentless Motion', [
      ['How partners join', [act('Speaker', 'empower participants to chase their dreams and broaden their knowledge')]]]),
  event('ls-expo', 'LeadExpo', '/products/ls-expo.png', 'A **job fair and bazaar** connecting participants with leading companies.',
    'Main event | 6 Aug 2026 | Balai Purnomo | 600+ participants', 'Outrun or Outlast: Thriving in the Age of Relentless Motion', [
      ['How partners join', [act('Job fair booth', 'meet participants for career exploration and direct engagement'), act('Bazaar booth')]]]),
];
/** "a **b** c" → [{ t: 'a ' }, { t: 'b', b: true }, { t: ' c' }] */
export const boldParts = (t) => String(t || '').split('**').map((x, i) => ({ t: x, b: i % 2 === 1 })).filter((x) => x.t);
export function mergeProjects(gv, saved) {
  const out = new Map([...(gv || []).map((p) => [p.id, cleanProject({ ...p, product: 'igv', logo: `/gv/${p.id}.png`, short: GV_SHORT[p.id] || '' })]),
    ...LS_PROJECTS.map((p) => [p.id, cleanProject(p)])]);
  for (const p of saved || []) if (p?.id) { const base = out.get(p.id); out.set(p.id, base ? { ...p, logo: p.logo || base.logo, short: p.short || base.short, single: p.single || base.single, facts: p.facts || base.facts, theme: p.theme || base.theme,
      // a plan the edited copy never had (e.g. the 4-week plans added from the new portfolio) comes from the portfolio
      plans: [...new Set([...base.plans, ...(p.plans || [])].map((x) => Number(x.weeks)))].sort((a, b) => a - b).map((w) => { const pl = (p.plans || []).find((x) => Number(x.weeks) === w); return pl?.plan?.length ? pl : base.plans.find((x) => x.weeks === w) || pl || { weeks: w, plan: [] }; }) } : p); }
  return [...out.values()].filter((p) => !p.gone);
}

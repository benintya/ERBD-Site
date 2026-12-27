// IG content requests to MKT (marketing synergy tracker) + the Content Brief. Shared by the form and the server.
// IG Story: a posting request in "7 | medpar igs & feeds req" (no brief), at least D-3.
// IG Feed: a design request with a Content Brief in "6 | content request" (D-7), plus its posting request in tab 7;
//          under 2 weeks away needs MKT's OK first.
export const STORY_LEAD = 3;  // MKT: posting requests at least D-3
export const BRIEF_LEAD = 7;  // MKT: content briefs at least D-7
export const FEED_LEAD = 14;  // ER: a feed post needs 2 weeks, or MKT's OK
const s = (v) => String(v ?? '').trim();
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const LINK = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const day = (d) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;

/** Typing a time: digits only, "1930" → "19:30" (the ":" comes by itself after two digits; four digits at most). */
export function maskTime(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d.length === 2 && /:$/.test(String(raw)) ? `${d}:` : d;
}
export const goodTime = (t) => !s(t) || /^([01]\d|2[0-3]):[0-5]\d$/.test(s(t));

/** "23, 25 & 27 Dec, 19:00" */
export function datesText(dates, time = '') {
  const ds = [...new Set(dates.filter((d) => ISO.test(d)))].sort();
  if (!ds.length) return '';
  const byMonth = [];
  for (const d of ds) {
    const m = `${MON[Number(d.slice(5, 7)) - 1]}${d.slice(0, 4) !== ds[0].slice(0, 4) ? ` ${d.slice(0, 4)}` : ''}`;
    const last = byMonth.at(-1);
    if (last?.m === m) last.days.push(Number(d.slice(8))); else byMonth.push({ m, days: [Number(d.slice(8))] });
  }
  const join = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} & ${a.at(-1)}` : String(a[0]));
  return byMonth.map((x) => `${join(x.days)} ${x.m}`).join(', ') + (s(time) ? `, ${s(time)}` : '');
}

// each story has its own files, link sticker and details
export const emptyPost = () => ({ date: '', time: '', contentLink: '', sticker: '', details: '' });
export const emptyPage = (n) => ({ page: String(n), copy: '', visual: '', notes: '' });
export const emptyContentRequest = () => ({
  kind: 'story', partner: '', partnerId: null, igs: [''], sticker: '', details: '', contentLink: '',
  story: { count: 1, posts: [emptyPost()], sameDay: false, sameTime: false },
  feed: { count: 1, date: '', time: '' },
  brief: { product: '', title: '', contentType: '', pillar: '', pages: [emptyPage(1)], caption: '', info: '' },
  mktOk: false, urgent: false, mktKey: '',
});

/** Story posts as they'll be posted: "same day" / "same time" copy the first post's date / time to the rest. */
export function storyPosts(st) {
  const n = Math.max(1, Math.min(10, Number(st?.count) || 1));
  const raw = Array.from({ length: n }, (_, i) => st?.posts?.[i] || emptyPost());
  return raw.map((p, i) => ({ date: st?.sameDay ? s(raw[0].date) : s(p.date), time: st?.sameTime ? s(raw[0].time) : s(p.time),
    contentLink: s(p.contentLink), sticker: s(p.sticker), details: s(p.details), i }));
}
/** "26 Dec 19:00, 27 Dec 13:00" / "26 Dec (3x), 19:00" */
export function storyWhen(st) {
  const posts = storyPosts(st).filter((p) => ISO.test(p.date));
  if (!posts.length) return '';
  const times = [...new Set(posts.map((p) => p.time).filter(Boolean))];
  if (st.sameDay) return `${day(posts[0].date)}${posts.length > 1 ? ` (${posts.length}x)` : ''}${times.length ? `, ${times.join(', ')}` : ''}`;
  if (times.length <= 1 && posts.every((p) => p.time === posts[0].time)) return datesText(posts.map((p) => p.date), posts[0].time);
  return posts.map((p) => `${day(p.date)}${p.time ? ` ${p.time}` : ''}`).join(', ');
}

/** The partner's Instagram accounts, each starting with "@" (one field from older drafts, or the list). */
export function igList(q) {
  const raw = [...(Array.isArray(q?.igs) ? q.igs : []), q?.ig];
  return [...new Set(raw.map((x) => s(x).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@+/, '')).filter(Boolean).map((x) => `@${x}`))];
}
// an IG Feed goes up on one date (older drafts had a list)
export const feedDate = (q) => [q.feed?.date, ...(q.feed?.dates || [])].map(s).find((d) => ISO.test(d)) || '';
const feedDates = (q) => (feedDate(q) ? [feedDate(q)] : []);

/** Problems with a request (today = Jakarta date). { errors, feedNeedsOk (under 14 days: tick), feedNeedsKey (under 7: MKT's permission key) } */
export function checkContentRequest(q, today) {
  const errors = [];
  const kind = q.kind === 'feed' ? 'feed' : 'story';
  if (!s(q.partner)) errors.push('Which partner is this for?');
  let feedNeedsOk = false, feedNeedsKey = false;
  if (kind === 'story') {
    const posts = storyPosts(q.story);
    if (posts.some((p) => !ISO.test(p.date))) errors.push(posts.length > 1 && !q.story.sameDay ? 'IG Story: give a date for every story.' : 'IG Story: give the proposed date.');
    if (posts.some((p) => !p.contentLink)) errors.push(posts.length > 1 ? 'IG Story: give the link to the content for every story (make sure MKT can open it).' : 'IG Story: give the link to the content (make sure MKT can open it).');
    if (posts.some((p) => !goodTime(p.time))) errors.push('IG Story: times look like 19:30.');
    const first = posts.map((p) => p.date).filter((d) => ISO.test(d)).sort()[0];
    if (first && daysBetween(today, first) < STORY_LEAD) errors.push(`IG Story: requests must be in at least ${STORY_LEAD} days before posting (D-${STORY_LEAD}). The earliest date you can ask for is ${addDays(today, STORY_LEAD)}.`);
    const nm = (p) => (posts.length > 1 ? `Story ${p.i + 1}: ` : '');
    for (const p of posts) {
      if (p.sticker && !LINK.test(p.sticker)) errors.push(`${nm(p)}the link sticker must be a link.`);
      if (p.contentLink && !/^https?:\/\/\S+$/.test(p.contentLink)) errors.push(`${nm(p)}the link to the content must start with https://`);
    }
  } else {
    const n = Number(q.feed?.count);
    if (!(Number.isInteger(n) && n >= 1 && n <= 10)) errors.push('IG Feed: how many posts (1–10)?');
    const date = feedDate(q);
    if (!date) errors.push('IG Feed: give the posting date.');
    if (!goodTime(q.feed?.time)) errors.push('IG Feed: the time looks like 19:30.');
    if (date) {
      const lead = daysBetween(today, date);
      if (lead < 0) errors.push('IG Feed: that date has already passed.');
      else if (lead < BRIEF_LEAD) {
        feedNeedsKey = true;
        if (!q.urgent) errors.push(`IG Feed: MKT needs the brief at least ${BRIEF_LEAD} days before (D-${BRIEF_LEAD}, so ${addDays(today, BRIEF_LEAD)} or later). For an urgent one, contact MKT first and enter their permission key.`);
        else if (!s(q.mktKey)) errors.push('IG Feed: enter the permission key from MKT.');
      } else if (lead < FEED_LEAD) feedNeedsOk = true;
    }
    const b = q.brief || {};
    for (const [k, label] of [['title', 'content title'], ['product', 'product'], ['contentType', 'content type'], ['pillar', 'content pillar']]) if (!s(b[k])) errors.push(`Content Brief: fill in the ${label}.`);
    const pages = b.pages || [];
    if (!pages.length) errors.push('Content Brief: add at least one page.');
    pages.forEach((p, i) => {
      const miss = [!s(p.copy) && 'copywriting', !s(p.visual) && 'visual guide'].filter(Boolean);
      if (miss.length) errors.push(`Content Brief, page ${s(p.page) || i + 1}: fill in the ${miss.join(' and ')}.`);
    });
  }
  for (const ig of igList(q)) if (!/^@[A-Za-z0-9._]{1,30}$/.test(ig)) errors.push(`The Instagram account “${ig}” looks wrong. Write it like @partner.id`);
  if (feedNeedsOk && !q.mktOk) errors.push(`IG Feed: less than ${FEED_LEAD} days away. Coordinate with MKT first, then tick that you did.`);
  return { errors, feedNeedsOk, feedNeedsKey };
}

// Examples shown in grey in the brief's boxes (from ER × The Jakarta Post)
export const BRIEF_EXAMPLES = {
  title: 'AIESEC in UI x The Jakarta Post', product: 'ER', contentType: 'IG Feed Post, GForm Header, PPT…', pillar: 'Educate, Culture, Promotion',
  page: '1', copy: 'The Power of Small Acts\nGlimmers of hope from a turbulent 2025',
  visual: 'illustration: https://drive.google.com/…\nlike the lifeatmakara tab style', notes: 'Abstract design for the title, 1–2 elements',
  caption: 'The Power of Small Acts\n2025 was not an easy year. … Secure your copy via bit.ly/weekenderpsr',
  info: 'This content mainly promotes subscriptions to The Jakarta Post. The landing page is bit.ly/weekenderpsr',
};

// …and one per page, so page 2, 3, 4… each show a different, fitting example (opening → story → call to action → closing)
export const PAGE_EXAMPLES = [
  { copy: 'The Power of Small Acts\nGlimmers of hope from a turbulent 2025', visual: 'illustration: https://drive.google.com/…\nlike the lifeatmakara tab style', notes: 'Abstract design for the title, 1–2 elements' },
  { copy: '2025 was loud with suffering.\nWar, disaster, injustice played on repeat.\nBeneath the noise, something quieter grew.', visual: 'like the lifeatmakara tab style\nhttps://www.instagram.com/p/…', notes: 'Abstract for the text, 1–2 elements, don’t crowd it' },
  { copy: 'Yet hope did not disappear.\nIt moved quietly, from one person to another.\nShowing up. Staying kind. Choosing to care.', visual: 'same style as page 2', notes: 'Keep the text big and easy to read' },
  { copy: 'Not heroic sacrifices. Just everyday choices.\nA ride home when things felt unsafe.\nA bowl of seblak shared after a long day.', visual: 'same style; a small icon for each example', notes: 'One element per line at most' },
  { copy: 'The Weekender: The Power of Small Acts\nSecure your copy today\nbit.ly/weekenderpsr', visual: 'photo of the magazine + the link, big', notes: 'Call to action: make the link stand out' },
  { copy: 'Read more stories from The Weekender.\nweekender.thejakartapost.com', visual: 'use the partner’s assets: https://drive.google.com/…', notes: 'Closing page: partner logo + AIESEC in UI logo' },
  { copy: 'Thank you, The Jakarta Post!\nFollow @thejakartapost for more', visual: 'logo lockup: partner × AIESEC in UI on a plain background', notes: 'Simple, mostly empty space' },
  { copy: 'Swipe back to the start ↺\nShare this with a friend who needs it', visual: 'same cover visual as page 1, smaller', notes: 'Optional extra page for engagement' },
];
export const pageExample = (i) => PAGE_EXAMPLES[i < PAGE_EXAMPLES.length ? i : 1 + ((i - 1) % (PAGE_EXAMPLES.length - 1))];

/** Template data for the Content Brief (IG Feed). */
export function briefData(q, { pic, dept }) {
  const first = feedDates(q)[0] || '';
  const b = q.brief || {};
  const pages = b.pages?.length ? b.pages : [emptyPage(1)];
  const rows = pages.map((p, i) => ({ page: s(p.page) || String(i + 1), copy: s(p.copy), visual: s(p.visual), notes: s(p.notes) }));
  if (s(b.caption)) rows.push({ page: 'Caption', copy: s(b.caption), visual: '-', notes: '-' });
  return {
    pic: s(pic), product: s(b.product) || s(dept) || 'ER',
    deadline: first ? `${Number(first.slice(8))} ${MON[Number(first.slice(5, 7)) - 1].toUpperCase()} ${first.slice(0, 4)}` : '',
    title: s(b.title),
    contentType: s(b.contentType),
    pillar: s(b.pillar),
    pages: rows,
    info: s(b.info),
  };
}

/** Rows for "7 | medpar igs & feeds req". IG Story: one row per story (stories that are the same in every way share a row,
 *  "2x"); IG Feed: one row. */
export function synergyRows(q, { name, dept, contentUrl }) {
  const story = q.kind !== 'feed';
  if (story) {
    const rows = [];
    for (const p of storyPosts(q.story)) {
      const r = { dept, name, partner: s(q.partner), ig: igList(q).join(', '), n: 1,
        contentUrl: p.contentLink || s(q.contentLink), sticker: p.sticker || s(q.sticker),
        proposed: ISO.test(p.date) ? `${day(p.date)}${p.time ? `, ${p.time}` : ''}` : '', details: p.details || s(q.details) };
      const last = rows.at(-1);
      if (last && ['contentUrl', 'sticker', 'proposed', 'details'].every((k) => last[k] === r[k])) last.n++; else rows.push(r);
    }
    return rows.map(({ n, ...r }) => ({ ...r, qty: `${n}x` }));
  }
  return [{
    dept, name, partner: s(q.partner), ig: igList(q).join(', '),
    qty: `${story ? storyPosts(q.story).length : Number(q.feed.count) || 1}x`,
    contentUrl: contentUrl || (story ? s(q.contentLink) : ''), sticker: story ? s(q.sticker) : '',
    proposed: story ? storyWhen(q.story) : datesText(feedDates(q), q.feed.time), details: story ? s(q.details) : s(q.brief?.title),
  }];
}

/** Row for "6 | content request" (the design request with the brief). */
export function designRow(q, { name, dept, briefUrl }) {
  const first = feedDates(q)[0];
  return { dept, name, task: `Instagram Feed Post${Number(q.feed.count) > 1 ? ` (${q.feed.count} posts)` : ''}`,
    details: [s(q.brief?.title) || `AIESEC in UI x ${s(q.partner)}`, s(q.brief?.info)].filter(Boolean).join(' — ').slice(0, 300),
    requestTo: 'BM', deadline: first, briefUrl };
}

/* ---- the ready-to-send LINE messages (developers can edit the templates; people can edit the result) ---- */
export const DEFAULT_MKT_MESSAGES = {
  tl: 'Nunu', tlLine: 'gammaaql', tlWa: '',
  story: 'Hi Kak {tl}! 👋 It’s {name} from {dept}. I’ve just added an IG Story request for {partner} ({qty}) in the marketing synergy tracker, {section} row {rows}, proposed for {when}. Whenever you have a moment, could you please take a look and confirm? Thank you so much, Kak! 🙏',
  feed: 'Hi Kak {tl}! 👋 It’s {name} from {dept}. I’ve just submitted an IG Feed request for {partner} ({qty}), proposed for {when}. The content brief is in the content request tab ({section}, row {designRow}) and the post is in the medpar IGS & feeds tab (row {rows}). Brief: {briefUrl}. Whenever you have a moment, could you please check it and confirm? Thank you so much, Kak! 🙏',
};
export const MESSAGE_VARS = ['tl', 'name', 'dept', 'partner', 'qty', 'when', 'section', 'rows', 'designRow', 'briefUrl', 'sheetUrl'];
export function cleanMktMessages(input = {}) {
  const out = {};
  for (const k of ['tl', 'tlLine']) out[k] = s(input[k] ?? DEFAULT_MKT_MESSAGES[k]).slice(0, 40);
  out.tlWa = s(input.tlWa ?? '').replace(/[^\d+]/g, '').slice(0, 20);
  for (const k of ['story', 'feed']) out[k] = (s(input[k]) || DEFAULT_MKT_MESSAGES[k]).slice(0, 1500);
  if (!out.tl) return { error: 'Write the MKT team leader’s name.' };
  return { messages: out };
}
export const fillMessage = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));

/* ---- MKT's permission key for urgent IG Feed (under 7 days). MKT changes it monthly; developers set it. ---- */
export const DEFAULT_MKT_KEY = 'nunuasik';

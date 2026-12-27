// Blog article requests (AIESEC blog, admin.aiesec.or.id → News): the article in the SEO guideline's shape, the checks
// from that guideline, and who checks it on which day. Shared by the server (Google Doc) and the browser (preview).

// the blog's News categories (pick 1 or 2); anyone can type another
export const BLOG_CATEGORIES = ['AIESEC Journey', 'AIESEC Learning', 'AIESEC Future Leaders', 'Youth', 'Career Tips', 'Exchange Stories',
  'Global Volunteer', 'Global Talent', 'Global Teacher', 'Global Village', 'Press Release', 'Uncategorized'];
export const BLOG_CHAPTER = 'AIESEC in Universitas Indonesia';
export const BLOCK_KINDS = [['p', 'Paragraph'], ['h2', 'Subheading (H2)'], ['h3', 'Smaller heading (H3)'], ['ul', 'Bullet points'], ['ol', 'Numbering'], ['quote', 'Blockquote'], ['img', 'Photo']];

// the national marketing team's blog PICs (developers change them in Settings); days: 0 = Sunday … 6 = Saturday
export const DEFAULT_BLOG_PICS = [
  { name: 'Marcellino Lung', line: 'marcellino.lung', wa: '081273726551', days: [1, 3, 5], from: '10:00', to: '17:00' },
  { name: 'Raisha Aulia Ghaisani', line: 'raishaulia_', wa: '088269314219', days: [2, 4, 6], from: '10:00', to: '17:00' },
];
export const DEFAULT_BLOG_MESSAGE = 'Hi Kak {name}! 👋 It’s {me} from AIESEC in UI ({dept}). I’d like to request an article on the AIESEC blog: “{title}”. The draft is here: {link} (editor access is on). Could you please check it for SEO? Thank you so much, Kak! 🙏';
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, '').slice(0, n);
export function cleanPic(p) {
  const time = (t, d) => (/^\d{1,2}[:.]\d{2}$/.test(String(t || '').trim()) ? String(t).trim().replace('.', ':').padStart(5, '0') : d);
  return { name: str(p?.name, 60).trim(), line: str(p?.line, 40).trim().replace(/^@/, ''), wa: str(p?.wa, 20).replace(/[^\d+]/g, ''),
    days: [...new Set((Array.isArray(p?.days) ? p.days : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort(), from: time(p?.from, '10:00'), to: time(p?.to, '17:00') };
}
/** Who checks a request made on this day (Jakarta): that day's PIC, or the next day that has one (e.g. Sunday → Monday). */
export function onDuty(pics, iso) {
  const list = (pics || []).filter((p) => p.name && p.days?.length);
  if (!list.length) return null;
  const d0 = new Date(`${iso}T00:00:00Z`).getUTCDay();
  for (let i = 0; i < 7; i++) { const d = (d0 + i) % 7; const p = list.find((x) => x.days.includes(d)); if (p) return { ...p, day: d, later: i > 0 }; }
  return list[0];
}
export const scheduleText = (p) => `${p.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ')} ${p.from}–${p.to}`;
/** wa.me wants the number with the country code and no plus: 0812… → 62812… */
export const waNumber = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.startsWith('0') ? `62${d.slice(1)}` : d; };
export const waUrl = (n, text = '') => `https://wa.me/${waNumber(n)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const lineUrl = (id) => `https://line.me/R/ti/p/~${encodeURIComponent(String(id || '').replace(/^@/, ''))}`;

export const slugify = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
const idDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
export const keywordList = (a) => String(a?.keywords || '').split(/[,\n]/).map((k) => k.trim()).filter(Boolean);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// [words](https://…) becomes a link; **bold** stays bold
const inline = (t) => esc(t).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const items = (t) => String(t || '').split('\n').map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);

/** The opening line's date part: "Depok, 25 Desember 2026 - " (the guideline's format). */
export const dateline = (a) => (a.city && a.day ? `${a.city.trim()}, ${idDate(a.day)} - ` : '');
/** The article as HTML. photo(i) gives the picture's address (i = 0 for the cover, then the photos in order). */
export function blogHtml(a, photo = () => '') {
  const kw = keywordList(a); let n = 0;
  const fig = (src, cap, source, alt) => (src ? `<p style="text-align:center"><img src="${esc(src)}" alt="${esc(alt || cap || '')}" style="max-width:100%"></p>` : '')
    + (cap || source ? `<p style="text-align:center"><i>${inline(cap || '')}${cap && source ? ' ' : ''}${source ? `(Source: ${inline(source)})` : ''}</i></p>` : '');
  const body = (a.blocks || []).map((b) => {
    if (b.t === 'h2') return b.v?.trim() ? `<h2>${inline(b.v.trim())}</h2>` : '';
    if (b.t === 'h3') return b.v?.trim() ? `<h3>${inline(b.v.trim())}</h3>` : '';
    if (b.t === 'ul' || b.t === 'ol') { const li = items(b.v); return li.length ? `<${b.t}>${li.map((x) => `<li>${inline(x)}</li>`).join('')}</${b.t}>` : ''; }
    if (b.t === 'quote') return b.v?.trim() ? `<blockquote><p>“${inline(b.v.trim().replace(/^[“"]|[”"]$/g, ''))}”</p>${b.who ? `<p>— ${inline(b.who)}</p>` : ''}</blockquote>` : '';
    if (b.t === 'img') { n++; return fig(photo(n), b.caption, b.source, b.alt); }
    return String(b.v || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${inline(p)}</p>`).join('');
  }).join('\n');
  const meta = [
    ['Status', 'Draft'], ['Local chapter (University ID)', a.chapter || BLOG_CHAPTER], ['Categories', (a.categories || []).join(', ')],
    ['Slug (URL)', a.slug || slugify(kw[0] || a.title)], ['Meta description', a.meta], ['Keywords', kw.join(', ')], ['Author', a.author],
  ];
  return `<html><head><meta charset="utf-8"><title>${esc(a.title)}</title>
<style>body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.5;color:#222} h1{font-size:22pt} h2{font-size:16pt;margin-top:18pt} h3{font-size:13pt}
blockquote{border-left:4px solid #037ef3;margin:12pt 0;padding:4pt 12pt;color:#444;font-style:italic} table.meta td{padding:3pt 8pt;border:1px solid #ccc;vertical-align:top;font-size:10pt} table.meta td:first-child{font-weight:bold;background:#f2f6fb;white-space:nowrap}</style></head><body>
<p style="color:#037ef3;font-weight:bold">AIESEC blog article · for the SEO check</p>
<table class="meta">${meta.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v || '—')}</td></tr>`).join('')}</table>
${fig(photo(0), a.coverCaption ? `Cover: ${a.coverCaption}` : photo(0) ? 'Cover photo' : '', a.coverSource)}
<h1>${inline(a.title || 'Title')}</h1>
<p><b>${esc(dateline(a))}</b>${inline(a.opening || '')}</p>
${body}
</body></html>`;
}

/** The SEO guideline's checks: errors stop the request, warnings are tips. */
export function checkBlog(a, photos = 0) {
  const errors = [], warnings = [];
  const kw = keywordList(a); const k0 = (kw[0] || '').toLowerCase();
  const has = (t) => !!k0 && String(t || '').toLowerCase().includes(k0);
  if (!String(a.title || '').trim()) errors.push('Give the article a title.');
  if (!String(a.meta || '').trim()) errors.push('Write the meta description (1–2 sentences).');
  if (!kw.length) errors.push('Give at least one keyword.');
  if (!a.city || !a.day) errors.push('Give the city and date for the opening paragraph.');
  if (!String(a.opening || '').trim()) errors.push('Write the opening paragraph (why this article matters).');
  if (!(a.categories || []).length) errors.push('Pick a category.');
  if ((a.categories || []).length > 2) errors.push('Pick 1 or 2 categories, not more.');
  if (!a.cover && !photos) errors.push('Add a cover photo.');
  const subs = (a.blocks || []).filter((b) => (b.t === 'h2' || b.t === 'h3') && b.v?.trim());
  const sentences = String(a.meta || '').split(/[.!?]+(\s|$)/).filter((x) => x.trim()).length;
  if (a.meta && (sentences > 2 || a.meta.length > 170)) warnings.push(`Keep the meta description to 1–2 sentences (about 160 characters; it’s ${a.meta.length}).`);
  if (k0) {
    if (!has(a.title)) warnings.push(`Put the keyword “${kw[0]}” in the title.`);
    if (!has(a.opening)) warnings.push(`Use “${kw[0]}” in the opening paragraph.`);
    if (!has(a.meta)) warnings.push(`Use “${kw[0]}” in the meta description.`);
    if (subs.length && !subs.some((b) => has(b.v))) warnings.push(`Use “${kw[0]}” in at least one subheading.`);
    if (!slugify(a.slug || k0).includes(slugify(k0))) warnings.push(`Put “${kw[0]}” in the URL (slug).`);
  }
  if (!subs.some((b) => b.t === 'h2')) warnings.push('Divide the article with subheadings (H2).');
  if ((a.blocks || []).some((b) => b.t === 'img' && !(b.caption && b.source))) warnings.push('Give every photo a caption and its source.');
  if (a.cover && !(a.coverCaption && a.coverSource)) warnings.push('Give the cover photo a caption and its source.');
  return { errors, warnings };
}

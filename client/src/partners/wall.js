// The partner logo wall: which partners are on it, and drawing it as a PNG for posters.
import { logoUrl } from './logo.js';

/** Sections in order: Media Partners, Sponsors, then one per exclusive type. Only partners of the wall's year,
 *  with a category, and without "No logo placement obligation". */
export function wallSections(partners, year) {
  const on = partners.filter((p) => !p.deletedAt && p.category && !p.noLogoObligation && Number(p.year) === Number(year));
  const sections = [
    { key: 'media', kind: 'media', title: 'Media Partners', items: on.filter((p) => p.category === 'media') },
    { key: 'sponsor', kind: 'sponsor', title: 'Sponsors', items: on.filter((p) => p.category === 'sponsor') },
  ];
  const types = [...new Set(on.filter((p) => p.category === 'exclusive').map((p) => p.exclusiveType.trim()))].sort();
  for (const tp of types) {
    const items = on.filter((p) => p.category === 'exclusive' && p.exclusiveType.trim() === tp);
    sections.push({ key: `ex-${tp}`, kind: 'exclusive', title: items.length > 1 ? `${tp}s` : tp, items });
  }
  return sections.filter((s) => s.items.length);
}
/** Panel titles get smaller as the board fills with logos (never below 60%). */
export const titleScale = (count) => Math.max(0.6, Math.min(1, 1 - (count - 8) * 0.025));
export const wallTitle = (wall) => String(wall?.title || 'Our {year} Partners').replace('{year}', wall?.year ?? '');

/** The image to use for a partner in a given style; falls back to the main logo. */
export function wallLogo(p, style) {
  if (style === 'dark' && p.logos?.dark) return { url: logoUrl(p, 'dark'), gray: false };
  if (style === 'mono' && p.logos?.mono) return { url: logoUrl(p, 'mono'), gray: false };
  return p.logos?.color ? { url: logoUrl(p, 'color'), gray: style === 'mono' } : null;
}

const load = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });

/* ---------------- board layout (shared by the page and the PNG) ----------------
   Media Partners: a wide panel of many small logos. Sponsors: a panel of bigger logos.
   Each exclusive type: its own small panel, stacked in the right-hand column. */
const LOGO_H = { media: 64, sponsor: 104, exclusive: 128 };   // logo height in the PNG (px)
const WEIGHT = { media: 2.1, sponsor: 1.35, exclusive: 1 };    // column widths

/** Pack logos into centred rows inside a panel of inner width `w`. */
function pack(imgs, w, h, gap) {
  const rows = []; let row = []; let rw = 0;
  for (const it of imgs) {
    let ih = h, iw = (it.img.naturalWidth / it.img.naturalHeight) * ih;
    const maxW = h * 2.8; if (iw > maxW) { iw = maxW; ih = (it.img.naturalHeight / it.img.naturalWidth) * iw; }
    if (iw > w) { iw = w; ih = (it.img.naturalHeight / it.img.naturalWidth) * iw; }
    const item = { ...it, w: iw, h: ih };
    if (row.length && rw + gap + iw > w) { rows.push({ items: row, width: rw }); row = []; rw = 0; }
    rw += (row.length ? gap : 0) + iw; row.push(item);
  }
  if (row.length) rows.push({ items: row, width: rw });
  return rows;
}

/**
 * Draw the wall as a PNG. sections: from wallSections (all, or just one for "… only").
 * style: 'color' | 'dark' | 'mono'; background: 'white' | 'dark' | 'transparent'.
 */
export const POSTER_CM = 42; // spacing in cm is measured on an A3 landscape poster (42 cm wide) of the whole wall
export async function renderWall({ sections, title, style, background, headings, gapX = null, gapY = null }) {
  const single = sections.length === 1;
  const W = single ? 1600 : 2400, PAD = 80, GAP = 36, PANEL_PAD = 44, TITLE_H = headings ? 86 : 0;
  const darkBg = background === 'dark' || (background === 'transparent' && style === 'dark');
  const ink = darkBg ? '#ffffff' : '#111827';
  const panelFill = background === 'dark' ? '#161b22' : background === 'transparent' ? (style === 'dark' ? 'rgba(20,24,32,0.72)' : 'rgba(255,255,255,0.78)') : '#f4f6f9';
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-head').trim() || 'Montserrat, sans-serif';
  await document.fonts?.ready;

  // load logos
  const panels = [];
  for (const sec of sections) {
    const imgs = [];
    for (const p of sec.items) {
      const src = wallLogo(p, style); if (!src) continue;
      const img = await load(src.url); if (img) imgs.push({ img, gray: src.gray });
    }
    if (imgs.length) panels.push({ ...sec, imgs });
  }
  if (!panels.length) throw new Error('No logos to draw yet.');

  // columns: media | sponsors | exclusives (stacked)
  const cols = [];
  const media = panels.find((x) => x.kind === 'media'); if (media) cols.push({ kind: 'media', panels: [media] });
  const spons = panels.find((x) => x.kind === 'sponsor'); if (spons) cols.push({ kind: 'sponsor', panels: [spons] });
  const excl = panels.filter((x) => x.kind === 'exclusive'); if (excl.length) cols.push({ kind: 'exclusive', panels: excl });
  const compact = excl.length > 2; // several exclusive types: small panels, so Media and Sponsors stay the big ones
  const WEIGHTS = { ...WEIGHT, ...(compact ? { media: 2.4, sponsor: 1.6 } : {}) };
  const inner = W - PAD * 2 - GAP * (cols.length - 1);
  const totalW = cols.reduce((a, c) => a + WEIGHTS[c.kind], 0);
  for (const c of cols) {
    c.w = single ? inner : (inner * WEIGHTS[c.kind]) / totalW;
    for (const p of c.panels) {
      const small = compact && p.kind === 'exclusive';
      p.small = small;
      const h = single ? LOGO_H[p.kind] * 1.25 : small ? Math.max(48, Math.round(LOGO_H.exclusive * 2 / excl.length)) : LOGO_H[p.kind];
      // spacing in px of the whole wall (2400 px wide); a single panel uses the same px
      p.logoGap = gapX == null ? Math.round(h * 0.38) : Math.round(gapX);
      p.rowGap = gapY == null ? Math.round(h * 0.38) : Math.round(gapY);
      p.rows = pack(p.imgs, c.w - (small ? 48 : PANEL_PAD * 2), h, p.logoGap);
      p.contentH = p.rows.reduce((a, r) => a + Math.max(...r.items.map((i) => i.h)), 0) + p.rowGap * (p.rows.length - 1);
      p.pad = small ? 24 : PANEL_PAD; p.titleH = headings ? (small ? 52 : TITLE_H) : 0;
      p.natural = p.pad * 2 + p.titleH + p.contentH;
    }
    c.natural = c.panels.reduce((a, p) => a + p.natural, 0) + GAP * (c.panels.length - 1);
  }
  // the board is as tall as Media / Sponsors need; compact exclusive panels fit beside them
  const mainCols = cols.filter((c) => c.kind !== 'exclusive');
  const boardH = Math.max(...(mainCols.length && compact ? [...mainCols.map((c) => c.natural), ...cols.filter((c) => c.kind === 'exclusive').map((c) => c.natural)] : cols.map((c) => c.natural)));
  for (const c of cols) { // stretch panels so every column ends at the same line
    const extra = (boardH - c.natural) / c.panels.length;
    for (const p of c.panels) p.h = p.natural + extra;
  }
  const mainTitle = headings && title ? 150 : 0;
  const H = PAD + mainTitle + boardH + PAD;

  const cv = Object.assign(document.createElement('canvas'), { width: W, height: Math.round(H) });
  const ctx = cv.getContext('2d');
  if (background !== 'transparent') { ctx.fillStyle = background === 'dark' ? '#0d1117' : '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.textAlign = 'center';
  if (mainTitle) { ctx.fillStyle = ink; ctx.font = `800 92px ${font}`; ctx.fillText(title, W / 2, PAD + 92); }
  let x = PAD;
  for (const c of cols) {
    let y = PAD + mainTitle;
    for (const p of c.panels) {
      ctx.fillStyle = panelFill;
      ctx.beginPath(); ctx.roundRect(x, y, c.w, p.h, p.small ? 22 : 30); ctx.fill();
      let cy = y + p.pad;
      if (headings) {
        ctx.fillStyle = ink; ctx.globalAlpha = 0.9;
        const minSize = p.small ? 20 : 28; // the smallest a panel title gets
        let size = Math.max(minSize, Math.round((p.small ? 30 : single ? 56 : 46) * titleScale(panels.reduce((a, q) => a + q.imgs.length, 0))));
        ctx.font = `700 ${size}px ${font}`;
        while (size > minSize && ctx.measureText(p.title).width > c.w - p.pad * 2) { size -= 2; ctx.font = `700 ${size}px ${font}`; } // fit long titles
        ctx.fillText(p.title, x + c.w / 2, cy + (p.small ? 32 : 50)); ctx.globalAlpha = 1; cy += p.titleH;
      }
      cy += (p.h - p.pad * 2 - p.titleH - p.contentH) / 2; // centre the logos vertically
      for (const r of p.rows) {
        const rh = Math.max(...r.items.map((i) => i.h));
        let lx = x + (c.w - r.width) / 2;
        for (const it of r.items) {
          ctx.filter = it.gray ? 'grayscale(1) contrast(1.15)' : 'none';
          ctx.drawImage(it.img, lx, cy + (rh - it.h) / 2, it.w, it.h);
          ctx.filter = 'none';
          lx += it.w + p.logoGap;
        }
        cy += rh + p.rowGap;
      }
      y += p.h + GAP;
    }
    x += c.w + GAP;
  }
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

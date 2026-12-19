// Logo images: turn whatever a visitor gives (file, dropped image, pasted link) into a clean PNG.
import { api } from '../api.js';

const MAX_SIDE = 1200;

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file isn’t an image the browser can read. Use PNG, JPG, WebP or SVG.')); };
    img.src = url;
  });
}

/** Any image (PNG/JPG/WebP/SVG…) → PNG blob, at most 1200 px, transparent margins trimmed. */
export async function toLogoPng(blob) {
  if (blob.size > 8 * 1024 * 1024) throw new Error('That image is larger than 8 MB.');
  const { img, url } = await loadImage(blob);
  try {
    let w = img.naturalWidth || 800, h = img.naturalHeight || 400; // SVGs without a size
    const s = Math.min(1, MAX_SIDE / Math.max(w, h));
    w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const out = trim(c);
    return await new Promise((res) => out.toBlob(res, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

/** Crop fully transparent borders, so every logo lines up the same on the wall. */
function trim(c) {
  const ctx = c.getContext('2d');
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === width - 1 && y1 === height - 1)) return c;
  const out = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Ask the server to fetch an image link (it keeps a copy), then clean it up like an upload. */
export async function logoFromLink(link) {
  const res = await api('/logo-fetch', { body: { url: link }, json: false });
  return { blob: await toLogoPng(await res.blob()), sourceUrl: res.headers.get('X-Source-Url') || link };
}

export const logoUrl = (p, variant) => (p?.id && p.logos?.[variant] ? `/api/partners/${p.id}/logo/${variant}?v=${p.logos[variant].v}` : '');

export async function uploadLogo(partnerId, variant, blob, sourceUrl) {
  const fd = new FormData();
  fd.append('file', blob, `${variant}.png`);
  if (sourceUrl) fd.append('sourceUrl', sourceUrl);
  return api(`/partners/${partnerId}/logo/${variant}`, { method: 'PUT', body: fd });
}

// The board's fonts, bundled with the site (the security rules only allow the site's own fonts). Loaded when MR opens.
import f0 from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import f1 from '@fontsource/inter/files/inter-latin-400-italic.woff2?url';
import f2 from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import f3 from '@fontsource/inter/files/inter-latin-700-italic.woff2?url';
import f4 from '@fontsource/lora/files/lora-latin-400-normal.woff2?url';
import f5 from '@fontsource/lora/files/lora-latin-400-italic.woff2?url';
import f6 from '@fontsource/lora/files/lora-latin-700-normal.woff2?url';
import f7 from '@fontsource/lora/files/lora-latin-700-italic.woff2?url';
import f8 from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url';
import f9 from '@fontsource/playfair-display/files/playfair-display-latin-400-italic.woff2?url';
import f10 from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import f11 from '@fontsource/playfair-display/files/playfair-display-latin-700-italic.woff2?url';
import f12 from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import f13 from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';
import f14 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url';
import f15 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-italic.woff2?url';
import f16 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import f17 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-italic.woff2?url';
const FACES = [
  ['Inter', f0, '400', 'normal'],
  ['Inter', f1, '400', 'italic'],
  ['Inter', f2, '700', 'normal'],
  ['Inter', f3, '700', 'italic'],
  ['Lora', f4, '400', 'normal'],
  ['Lora', f5, '400', 'italic'],
  ['Lora', f6, '700', 'normal'],
  ['Lora', f7, '700', 'italic'],
  ['Playfair Display', f8, '400', 'normal'],
  ['Playfair Display', f9, '400', 'italic'],
  ['Playfair Display', f10, '700', 'normal'],
  ['Playfair Display', f11, '700', 'italic'],
  ['Caveat', f12, '400', 'normal'],
  ['Caveat', f13, '700', 'normal'],
  ['JetBrains Mono', f14, '400', 'normal'],
  ['JetBrains Mono', f15, '400', 'italic'],
  ['JetBrains Mono', f16, '700', 'normal'],
  ['JetBrains Mono', f17, '700', 'italic'],
];
let loaded = false;
export function loadMrFonts() {
  if (loaded || typeof FontFace === 'undefined') return; loaded = true;
  for (const [family, url, weight, style] of FACES) {
    const f = new FontFace(family, `url(${url}) format('woff2')`, { weight, style, display: 'swap' });
    document.fonts.add(f); f.load().catch(() => {});
  }
}

/** The @font-face rules (fonts inlined) for the families a board uses: a downloaded picture of the board needs them inside it. */
const cache = new Map();
async function dataUrl(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.blob()).then((b) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); })));
  return cache.get(url);
}
export async function mrFontCss(families) {
  const want = FACES.filter(([f]) => families.has(f));
  const rules = await Promise.all(want.map(async ([family, url, weight, style]) => `@font-face{font-family:'${family}';src:url(${await dataUrl(url)}) format('woff2');font-weight:${weight};font-style:${style};}`));
  return rules.join('\n');
}

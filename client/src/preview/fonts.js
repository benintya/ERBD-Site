// Word fonts for the preview. The templates use Calibri (MoM default text) and Times New Roman (LoA).
// Many computers and phones don't have them, and the browser would silently fall back to another font,
// so we register metric-compatible open fonts under the same names: the system font is used when it
// exists (local()), otherwise Carlito (= Calibri) or Tinos (= Times New Roman), which keep the line breaks.
import carlito400 from '@fontsource/carlito/files/carlito-latin-400-normal.woff2?url';
import carlito400i from '@fontsource/carlito/files/carlito-latin-400-italic.woff2?url';
import carlito700 from '@fontsource/carlito/files/carlito-latin-700-normal.woff2?url';
import carlito700i from '@fontsource/carlito/files/carlito-latin-700-italic.woff2?url';
import tinos400 from '@fontsource/tinos/files/tinos-latin-400-normal.woff2?url';
import tinos400i from '@fontsource/tinos/files/tinos-latin-400-italic.woff2?url';
import tinos700 from '@fontsource/tinos/files/tinos-latin-700-normal.woff2?url';
import tinos700i from '@fontsource/tinos/files/tinos-latin-700-italic.woff2?url';

const FACES = [
  ['Calibri', ['Calibri'], [[carlito400, '400', 'normal'], [carlito400i, '400', 'italic'], [carlito700, '700', 'normal'], [carlito700i, '700', 'italic']]],
  ['Times New Roman', ['Times New Roman', 'TimesNewRomanPSMT'], [[tinos400, '400', 'normal'], [tinos400i, '400', 'italic'], [tinos700, '700', 'normal'], [tinos700i, '700', 'italic']]],
];
let done = false;
export function registerWordFonts() {
  if (done || typeof FontFace === 'undefined') return;
  done = true;
  for (const [family, locals, files] of FACES) {
    for (const [url, weight, style] of files) {
      const src = [...locals.map((l) => `local("${l}${weight === '700' ? ' Bold' : ''}${style === 'italic' ? ' Italic' : ''}")`), `url(${url}) format("woff2")`].join(', ');
      const face = new FontFace(family, src, { weight, style });
      document.fonts.add(face);
      face.load().catch(() => {});
    }
  }
}

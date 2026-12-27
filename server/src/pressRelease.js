// A press release (or article) on the letterhead (kopsurat): the letterhead is a template developers can replace
// (Settings → Document templates); the body is written here, in AIESEC in Indonesia's press release structure.
import PizZip from 'pizzip';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
const run = (text, { b = false, i = false } = {}) => `<w:r><w:rPr>${FONT}${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}<w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (runs, { align = 'both', after = 160, indent = false } = {}) =>
  `<w:p><w:pPr><w:spacing w:after="${after}" w:line="276" w:lineRule="auto"/><w:jc w:val="${align}"/>${indent ? '<w:ind w:firstLine="567"/>' : ''}</w:pPr>${[].concat(runs).join('')}</w:p>`;
const blank = () => para(run(''), { after: 0 });
// paragraphs: blank lines or line breaks; a leading tab (first-line indent) is kept
const lines = (t) => String(t || '').split(/\r?\n[ \t]*\r?\n|\r?\n/).map((x) => x.replace(/\s+$/, '').replace(/^ +/, '')).filter((x) => x.trim());
const textPara = (p, after) => (p.startsWith('\t') ? para(run(p.replace(/^\t+/, '')), { indent: true, after }) : para(run(p), { after }));
/** “Quote,” ujar Name, Role. */
export const quoteLine = (q) => `“${q.text.replace(/[.,!?…]+$/, '')}${/[!?]$/.test(q.text) ? q.text.slice(-1) : ','}” ujar ${[q.who, q.role].filter(Boolean).join(', ') || '…'}.`;

export const ABOUT_AIESEC = 'adalah organisasi kepemudaan internasional yang bersifat independen, non-politik, dan non-profit, yang dikelola sepenuhnya oleh anak muda. Didirikan pada tahun 1948, AIESEC kini hadir di lebih dari 100 negara dan wilayah, dengan fokus utama pada pengembangan kepemimpinan pemuda melalui pengalaman lintas budaya, proyek sosial, dan program pengembangan diri. AIESEC berlandaskan pada nilai-nilai kepemimpinan, keberagaman, integritas, dan keberlanjutan, serta berkontribusi terhadap pencapaian Tujuan Pembangunan Berkelanjutan (SDGs).';

/** The body paragraphs (WordprocessingML) for a release. f: { type, title, city, releaseDate, dateline, lead, body, photoLink,
 *  summary, contactName, contactRole, contactPhone, contactEmail, lcName } */
export const IMAGE_TOKEN = /^\[\[image (\d+)\]\]$/i;
// an inline picture, up to 15 x 10 cm, centred, with its caption under it
function picture(img, n) {
  const scale = Math.min(5400000 / img.w, 3600000 / img.h);
  const cx = Math.round(img.w * scale), cy = Math.round(img.h * scale), rid = `rIdPr${n}`;
  const draw = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9100 + n}" name="Photo ${n}"/>`
    + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${9100 + n}" name="photo${n}.${img.ext}"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  return para(draw, { align: 'center', after: 60 }) + (img.caption ? para(run(img.caption, { i: true }), { align: 'center' }) : '');
}
// dateline + opening paragraph, then the text with its photos where they were placed
function pushText(out, f, images) {
  const [first, ...rest] = lines(f.body);
  const after = f.spaceAfter === false ? 0 : 160;
  const lead = String(f.lead || (first && !IMAGE_TOKEN.test(first) ? first : '')).replace(/^\t+/, '');
  out.push(para([run(f.dateline ? `${f.dateline} - ` : '', { b: true }), run(lead)], { after }));
  for (const p of (f.lead || !lead ? lines(f.body) : rest)) {
    const m = p.trim().match(IMAGE_TOKEN);
    if (m) { const img = images[Number(m[1]) - 1]; if (img) out.push(picture(img, Number(m[1]))); continue; }
    out.push(textPara(p, after));
  }
  for (const q of (Array.isArray(f.quotes) ? f.quotes : []).filter((x) => String(x?.text || '').trim())) out.push(para(run(quoteLine({ text: String(q.text).trim(), who: String(q.who || '').trim(), role: String(q.role || '').trim() })), { after }));
}
export function releaseBody(f, images = []) {
  const lc = f.lcName || 'AIESEC in Universitas Indonesia';
  const out = [];
  if (f.national === false) { // someone's own slot: just the release on the letterhead
    out.push(para(run(`${f.city || 'Depok'}, ${f.releaseDate}`), { align: 'right' }));
    out.push(para(run(f.title, { b: true }), { align: 'center', after: 240 }));
    pushText(out, f, images);
    out.push(blank());
    return out.join('');
  }
  out.push(para(run(f.type === 'Article' ? 'Artikel: Untuk Segera Dimuat' : 'Siaran Pers: Untuk Segera Dimuat', { b: true }), { align: 'left' }));
  out.push(para(run(`${f.city || 'Depok'}, ${f.releaseDate}`), { align: 'right' }));
  out.push(para(run(f.title, { b: true }), { align: 'center', after: 240 }));
  pushText(out, f, images);
  if (f.photoLink) out.push(para([run('[Additional] Photo access: ', { b: true }), run(f.photoLink)], { align: 'center' }));
  out.push(para(run('END.', { b: true }), { align: 'left', after: 360 }));
  out.push(para(run('Deskripsi Singkat', { b: true }), { align: 'left', after: 80 }));
  out.push(para(run(f.summary)));
  out.push(para(run('Tentang Kami', { b: true }), { align: 'left', after: 80 }));
  out.push(para([run('AIESEC ', { b: true }), run(ABOUT_AIESEC)], { indent: true }));
  out.push(para(run('Informasi Kontak', { b: true }), { align: 'left', after: 80 }));
  out.push(para([run(`Untuk informasi maupun kerjasama lebih lanjut mengenai AIESEC in ${lc.replace(/^AIESEC in /, '')} silahkan hubungi bagian `), run(f.contactDept || 'Public Relations', { i: true }), run(' AIESEC in Universitas Indonesia, melalui kontak berikut ini:')], { indent: true }));
  out.push(para(run(f.contactName, { b: true }), { align: 'left', after: 0 }));
  out.push(para(run(`Jabatan\t: ${f.contactRole}`), { align: 'left', after: 0 }));
  out.push(para(run(`Telepon\t: ${f.contactPhone}`), { align: 'left', after: 0 }));
  out.push(para(run(`Email\t: ${f.contactEmail}`), { align: 'left', after: 0 }));
  out.push(blank());
  return out.join('');
}

/** The letterhead with the release written into its body. */
export function buildRelease(kopsuratBytes, f, images = []) {
  const zip = new PizZip(kopsuratBytes);
  if (images.length) {
    let rels = zip.file('word/_rels/document.xml.rels').asText(), types = zip.file('[Content_Types].xml').asText();
    images.forEach((img, i) => {
      const n = i + 1, file = `prphoto${n}.${img.ext}`;
      zip.file(`word/media/${file}`, img.bytes);
      rels = rels.replace('</Relationships>', `<Relationship Id="rIdPr${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${file}"/></Relationships>`);
      if (!new RegExp(`Extension="${img.ext}"`, 'i').test(types)) types = types.replace('</Types>', `<Default Extension="${img.ext}" ContentType="image/${img.ext}"/></Types>`);
    });
    zip.file('word/_rels/document.xml.rels', rels); zip.file('[Content_Types].xml', types);
  }
  const xml = zip.file('word/document.xml').asText();
  const start = xml.indexOf('<w:body>') + '<w:body>'.length;
  const sect = xml.lastIndexOf('<w:sectPr');
  if (start < 8 || sect < 0) throw new Error('The letterhead template has no page settings. Upload it again from Word.');
  // keep the letterhead's own header/footer and page settings; replace whatever was in its body
  zip.file('word/document.xml', xml.slice(0, start) + releaseBody(f, images) + xml.slice(sect));
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/** Problems with a release (AIESEC in Indonesia's guidelines). */
export function checkRelease(f) {
  const errors = [], warnings = [];
  const t = String(f.title || '').trim();
  if (!t) errors.push('Give the title.');
  else if (f.national !== false) {
    if (t.length > 75) errors.push(`The title is ${t.length} characters; keep it to 75.`);
    if (!/^AIESEC in (UI|Universitas Indonesia)\b/i.test(t)) errors.push('The title must start with your LC’s name (“AIESEC in UI …”).');
  }
  const need = [['dateline', 'place and date of the event (dateline)'], ['body', 'release text']];
  if (f.national !== false) need.push(['summary', 'short description'], ['photoLink', 'photo link'], ['contactName', 'contact person'], ['contactPhone', 'contact phone'], ['contactEmail', 'contact email']);
  for (const [k, label] of need) if (!String(f[k] || '').trim()) errors.push(`Fill in the ${label}.`);
  if (String(f.summary || '').length > 120) errors.push('Keep the short description to 120 characters.');
  if (f.photoLink && !/^https?:\/\//.test(f.photoLink)) errors.push('The photo link must start with https://');
  const words = `${f.lead || ''} ${String(f.body || '').replace(/\[\[image \d+\]\]/gi, '')}`.trim().split(/\s+/).filter(Boolean).length;
  if (f.national === false) return { errors, warnings, words };
  if (words && (words < 550 || words > 1000)) warnings.push(`It’s ${words} words; national asks for 550–1,000.`);
  const quotes = (String(f.body || '').match(/[“"][^”"]{8,}[”"]/g) || []).length + (Array.isArray(f.quotes) ? f.quotes.filter((q) => String(q?.text || '').trim()).length : 0);
  if (String(f.body || '').trim() && (quotes < 1 || quotes > 2)) warnings.push(`It has ${quotes} quote${quotes === 1 ? '' : 's'}; national asks for 1–2.`);
  return { errors, warnings, words };
}

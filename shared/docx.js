// docx rendering shared by the server (downloads) and the browser (live preview), so both give the same document.
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

/** Fill template bytes (ArrayBuffer/Uint8Array/Buffer); returns a PizZip instance. */
export function renderDocx(templateBytes, data) {
  const zip = new PizZip(templateBytes);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  doc.render(data);
  return doc.getZip();
}

/** Replace the %%PROOF%% run with inline pictures. photos: [{bytes, ext, w, h}], max sizes in EMU. */
export function insertPhotos(zip, photos) {
  // One photo: up to 12 x 9 cm. Several: up to 7.5 x 6 cm each, side by side (wrapping to the next line).
  const [maxW, maxH] = photos.length === 1 ? [4320000, 3240000] : [2700000, 2160000];
  let xml = zip.file('word/document.xml').asText();
  const at = xml.indexOf('%%PROOF%%');
  if (at < 0) throw new Error('Proof photo placeholder not found in MoM template');
  const s = Math.max(xml.lastIndexOf('<w:r>', at), xml.lastIndexOf('<w:r ', at));
  const e = xml.indexOf('</w:r>', at) + 6;

  let rels = zip.file('word/_rels/document.xml.rels').asText();
  let types = zip.file('[Content_Types].xml').asText();
  let drawings = '';
  photos.forEach((ph, i) => {
    const n = i + 1, rid = `rIdProof${n}`, file = `proof${n}.${ph.ext}`;
    zip.file(`word/media/${file}`, ph.bytes);
    rels = rels.replace('</Relationships>',
      `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${file}"/></Relationships>`);
    if (!new RegExp(`Extension="${ph.ext}"`, 'i').test(types)) {
      types = types.replace('</Types>', `<Default Extension="${ph.ext}" ContentType="image/${ph.ext}"/></Types>`);
    }
    const scale = Math.min(maxW / ph.w, maxH / ph.h);
    const cx = Math.round(ph.w * scale), cy = Math.round(ph.h * scale);
    drawings += (i ? '<w:r><w:t xml:space="preserve">   </w:t></w:r>' : '') +
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
      `<wp:docPr id="${9000 + n}" name="Proof ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
      `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:nvPicPr><pic:cNvPr id="${9000 + n}" name="${file}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
      `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  });
  xml = xml.slice(0, s) + drawings + xml.slice(e);
  zip.file('word/document.xml', xml);
  zip.file('word/_rels/document.xml.rels', rels);
  zip.file('[Content_Types].xml', types);
  return zip;
}


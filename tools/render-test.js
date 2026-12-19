// node tools/render-test.js <outdir> : renders sample LoA + MoM variants straight from the server modules
import fs from 'node:fs';
import { render, insertPhotos, toBuffer } from '../server/src/generate.js';
import { loaData, momData } from '../shared/logic.js';
const OUT = process.argv[2] || '/tmp/rt'; fs.mkdirSync(OUT, { recursive: true });
const png = fs.readFileSync(new URL('./proof.png', import.meta.url));
const photo = { bytes: png, ext: 'png', w: 800, h: 600 };
const signers = { ER: { name: 'Benintya Farrel Armaya', dept: 'External Relations', phone: '+62 812 0000 0000', email: 'er@example.com' } };
const loa = { kind: 'non', signerDept: 'ER', signDate: '2026-11-25', partnerName: 'PT Enjoyberibadah', partnerAddress: 'Jl. Cepmek No. 1',
  partnerSectorId: 'bidang teknologi', partnerSectorEn: 'technology', partnerRep: 'Gibran Pratama', partnerRepGender: 'm',
  partnerRepTitleId: 'Ketua Bidang External Relations', partnerRepTitleEn: 'Vice President of External Relations', coordSame: true,
  coordPhone: '099090909', coordEmail: 'gibron@gmail.com', coordAddress: 'Jl. Cepmek', obl1Id: 'A', obl1En: 'A', obl2Id: 'B', obl2En: 'B',
  startDate: '2026-11-25', endDate: '2027-11-25' };
fs.writeFileSync(`${OUT}/loa.docx`, toBuffer(render('loa_nonmonetary', loaData(loa, signers))));
const base = { date: '2026-11-25', start: '19:00', end: '20:00', mode: 'virtual', platform: 'Zoom Meeting', link: 'https://zoom.us/j/1', results: 'bhap\nbhap',
  attendees: [{ name: 'cepmek', role: 'Local Committee President', chair: true, rep: true }, { name: 'mpruy geming', role: 'Team Member of PR', noteTaker: true }],
  agenda: [{ topic: 'Opening', details: 'cepmek: hi' }] };
const titles = { t1: 'ER Weekly', t2: 'AIESEC in UI x PT Enjoyberibadah Introduction Meeting Minutes of Meeting',
  t3: 'AIESEC in UI x PT Contoh Sejahtera Abadi Makmur Indonesia Sponsorship Follow Up Meeting',
  t4: 'AIESEC in UI x PT Contoh Sejahtera Abadi Makmur Indonesia Raya Nusantara Sponsorship Partnership Follow Up Evaluation Meeting' };
for (const [k, name] of Object.entries(titles)) {
  const d = momData({ ...base, meetingName: name });
  fs.writeFileSync(`${OUT}/mom_${k}.docx`, toBuffer(insertPhotos(render('mom', d), k === 't3' ? [photo, photo, photo] : [photo])));
}
console.log('rendered to', OUT);

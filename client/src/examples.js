// Example content shown as swipeable cards. ID text comes from real ER LoAs / MoMs; EN is a matching translation.

// Numbers and dates are left as blanks ("# (angka)" / "# (number)", "[bulan tahun]" / "[month year]") so each LoA
// gets its own figures. Downloading is blocked until every blank is replaced.
export const OBLIGATIONS_FIRST = [
  { id: 'Memberikan akun Instagram @jakpostimages dan @jpweekender masing-masing minimal # (angka) pengikut.',
    en: 'Provide the Instagram accounts @jakpostimages and @jpweekender with at least # (number) followers each.' },
  { id: 'Mengunggah Instagram Story yang mempromosikan acara PIHAK KEDUA sebanyak maksimal # (angka) kali per bulan, dimulai dari [bulan tahun] sampai akhir masa kerja sama.',
    en: "Post Instagram Stories promoting the SECOND PARTY's events at most # (number) times per month, starting from [month year] until the end of the cooperation period." },
  { id: 'Membagikan informasi acara PIHAK KEDUA melalui grup LINE internal PIHAK PERTAMA sebanyak maksimal # (angka) kali per bulan, dimulai dari [bulan tahun] sampai akhir masa kerja sama.',
    en: "Share information about the SECOND PARTY's events through the FIRST PARTY's internal LINE groups at most # (number) times per month, starting from [month year] until the end of the cooperation period." },
  { id: 'PIHAK PERTAMA melakukan publikasi promosi dengan PIHAK KEDUA (tanpa tag kolaborasi) melalui Instagram sebanyak # (angka) kali pada akun @besignificant.ui.',
    en: 'The FIRST PARTY publishes promotional posts with the SECOND PARTY (without a collaboration tag) on Instagram # (number) times on the @besignificant.ui account.' },
  { id: 'Menyertakan logo PIHAK KEDUA di baris pertama pada seluruh publikasi eksternal kegiatan PIHAK PERTAMA sebagai community partner.',
    en: "Include the SECOND PARTY's logo in the first row of all external publications of the FIRST PARTY's activities as a community partner." },
  { id: 'Menyebutkan PIHAK KEDUA sebagai media partner dalam Instagram Story PIHAK PERTAMA.',
    en: "Mention the SECOND PARTY as a media partner in the FIRST PARTY's Instagram Stories." },
];

export const OBLIGATIONS_SECOND = [
  { id: 'PIHAK KEDUA menerbitkan # (angka) artikel Quick Dispatch berdasarkan siaran pers yang diberikan oleh PIHAK PERTAMA.',
    en: 'The SECOND PARTY publishes # (number) Quick Dispatch article(s) based on a press release provided by the FIRST PARTY.' },
  { id: 'PIHAK KEDUA mengunggah postingan Instagram Story yang mempromosikan acara PIHAK PERTAMA sebanyak # (angka) kali.',
    en: "The SECOND PARTY posts Instagram Stories promoting the FIRST PARTY's event # (number) times." },
  { id: 'PIHAK KEDUA mengunggah # (angka) Facebook Story untuk PIHAK PERTAMA melalui laman resmi PIHAK KEDUA (tidak diperkenankan menyertakan logo eksternal).',
    en: "The SECOND PARTY posts # (number) Facebook Stories for the FIRST PARTY through the SECOND PARTY's official page (external logos are not permitted)." },
  { id: 'PIHAK KEDUA menyediakan # (angka) slot Billboard Banner untuk PIHAK PERTAMA selama # (angka) hari pada laman Culture situs resmi The Jakarta Post.',
    en: "The SECOND PARTY provides # (number) Billboard Banner slot(s) for the FIRST PARTY for # (number) day(s) on the Culture page of The Jakarta Post's official website." },
  { id: 'Menyediakan pembicara untuk maksimal # (angka) acara PIHAK PERTAMA bergantung pada ketersediaan dan kesesuaian topik dengan bidang keahlian pembicara dari PIHAK KEDUA.',
    en: "Provide speakers for at most # (number) of the FIRST PARTY's events, depending on availability and on how well the topic fits the expertise of the SECOND PARTY's speakers." },
  { id: 'Menyediakan # (angka) kursi per acara untuk PIHAK PERTAMA yang diselenggarakan oleh PIHAK KEDUA dan memiliki relevansi dengan tema kepemudaan, kepemimpinan, atau karier.',
    en: 'Provide # (number) seats per event for the FIRST PARTY at events held by the SECOND PARTY that are relevant to youth, leadership or career themes.' },
  { id: 'PIHAK KEDUA berkewajiban untuk menyediakan akses artikel PIHAK KEDUA kepada PIHAK PERTAMA sebagai bahan bacaan atau studi kasus delegasi Incoming Global Volunteer (IGV).',
    en: "The SECOND PARTY is obligated to provide the FIRST PARTY with access to the SECOND PARTY's articles as reading material or case studies for Incoming Global Volunteer (IGV) delegates." },
  { id: 'Memberikan slot bagi PIHAK PERTAMA untuk membuka booth pada acara puncak yang diselenggarakan pada tanggal [tanggal bulan tahun].',
    en: 'Provide a slot for the FIRST PARTY to open a booth at the main event held on [date month year].' },
];

// Speaker LoAs: what AIESEC provides (Pasal 3) and extra things the speaker agrees to (Pasal 4).
export const SPEAKER_FIRST = [
  { id: 'Menyediakan Terms of Reference (ToR) acara selambat-lambatnya # (angka) hari sebelum Acara.',
    en: 'Provide the Terms of Reference (ToR) of the event no later than # (number) days before the Event.' },
  { id: 'Menyediakan tautan Zoom Meeting dan dukungan teknis selama Acara berlangsung.',
    en: 'Provide the Zoom Meeting link and technical support during the Event.' },
  { id: 'Menyediakan tempat, perlengkapan presentasi, dan konsumsi bagi PIHAK KEDUA selama Acara.',
    en: 'Provide the venue, presentation equipment, and refreshments for THE SECOND PARTY during the Event.' },
  { id: 'Memberikan sertifikat sebagai Narasumber kepada PIHAK KEDUA setelah Acara selesai.',
    en: 'Give THE SECOND PARTY a certificate as a Speaker after the Event.' },
  { id: 'Memberikan cendera mata kepada PIHAK KEDUA sebagai bentuk apresiasi.',
    en: 'Give THE SECOND PARTY a token of appreciation.' },
  { id: 'Mempublikasikan profil PIHAK KEDUA sebagai Narasumber melalui akun Instagram @besignificant.ui.',
    en: "Publish THE SECOND PARTY's profile as a Speaker on the @besignificant.ui Instagram account." },
];
export const SPEAKER_SECOND = [
  { id: 'PIHAK KEDUA mengirimkan materi presentasi kepada PIHAK PERTAMA selambat-lambatnya # (angka) hari sebelum Acara.',
    en: 'THE SECOND PARTY sends the presentation material to THE FIRST PARTY no later than # (number) days before the Event.' },
  { id: 'PIHAK KEDUA mengizinkan PIHAK PERTAMA untuk mendokumentasikan dan mempublikasikan sesi PIHAK KEDUA.',
    en: "THE SECOND PARTY allows THE FIRST PARTY to document and publish THE SECOND PARTY's session." },
  { id: 'PIHAK KEDUA membagikan publikasi Acara melalui akun media sosial PIHAK KEDUA.',
    en: "THE SECOND PARTY shares the Event's publication on THE SECOND PARTY's social media accounts." },
];

export const MOM_RESULTS = [
  { text: '{Partner} will discuss more about the short term partnership with AIESEC in UI.' },
  { text: 'AIESEC in UI and {Partner} agreed to discuss further and to sign an LoA through the WhatsApp synergy group once the deal is settled.' },
];

export const LOA_PURPOSES = ['Partnership', 'Media Partner', 'Community Partner', 'Speaker', 'Judge', 'Membership Partner', 'Sponsorship'];

// FGL's letter-purpose acronyms (Letter Number Request form, field D)
export const LETTER_TYPES = [
  ['LoA', 'Letter of Agreement'], ['IL', 'Invitation Letter'], ['PL', 'Permission Letter'], ['INV', 'Invoice'],
  ['GL', 'Government Letter: any letter to the government (Surat Audiensi, Surat Undangan, etc.)'],
  ['ROP', 'Receipt of Payment'], ['SL', 'Statement Letter'], ['…', 'Other letters: use that letter’s own acronym'],
];

// ERBD Visit: the helper texts taken out of the LoA and MoM forms in v1.7, kept here for the
// visitor education cycle (design to come). Nothing in the app shows them yet.
// Organised by page → section (the same ids as the form cards' data-sec) → texts.
import { LETTER_TYPES } from './examples.js';

export const ERBD_VISIT = {
  loa: {
    intro: [
      'Fill in the partner details. The rest of the agreement is already in FGL’s template.',
    ],
    type: [
      'Uses FGL’s official templates. The fixed clauses (Pasal 1, confidentiality, data protection, force majeure, closing…) are already in them.',
      'Signed by: the Head of ER or BD set in Settings, printed as “Ketua / Local Head of External Relations (or Business Development)”.',
      'LoA purpose is used for FGL’s Letter Number Request.',
      {
        title: 'How FGL names a letter’s purpose',
        items: LETTER_TYPES.map(([ac, desc]) => `${ac}: ${desc}`),
        note: 'For an LoA, say what it’s for (e.g. Speaker or Partnership). “(Monetary)” / “(Non-Monetary)” is added for you, e.g. LoA - Speaker (Non-Monetary).',
      },
    ],
    partner: [
      'Start typing a partner from the Partners database to fill in their details. New partners are added to it when you download the LoA.',
      'Business sector (ID) completes “…yang bergerak dalam ___.”',
      'Business sector (EN) completes “…engaged in ___.”',
    ],
    coord: [
      'Coordinator address: leave it blank to use the partner’s registered address.',
    ],
    obl: [
      'One point per row, in Bahasa Indonesia with its English translation next to it. Press Enter for the next point.',
      'The standard points (“comply with Pasal 4”, “Partnership Survey”) are added automatically.',
      'Packages come in sets: ER · Media partner (Bronze / Silver / Gold: Instagram Story and LINE broadcast per month, logo on the media partner list), BD · Annual partnership (Bronze / Gold / Platinum: logo sizes, ad libs, speaking session, mini company visit, Story announcements) and BD · Media partnership (Bronze / Silver / Gold: Feeds, Story, Reels, student network access). The set matching the signer opens first, but any signer can use any set.',
      'BD packages are paid: picking a tier switches the LoA to Monetary and fills the investment fee (e.g. Rp35.500.000 for Annual Gold). The fee can still be changed for a negotiated deal.',
      'Package texts and numbers are kept by developers in Settings → Package templates.',
      'Each package tile lists what it includes, one item per line (e.g. 2× Story, 3× Broadcast, Logo), with the fee first for paid BD packages.',
      'Adding or changing a point after picking a package switches to Personalized; the package points stay.',
      '“Same as package” gives the Second Party the same Instagram Story and broadcast numbers as the First Party (mutually equal benefit), without the logo point. It follows the First Party’s numbers until one of those points is edited by hand.',
      'Blanks such as “# (angka)” or “[bulan tahun]” in the examples must be replaced with the real number or date before downloading.',
    ],
    plans: [
      'If “The schedule / activities are already agreed” is unticked, Pasal 4 says the plans will be agreed later during the agreement period.',
    ],
    period: [
      'The duration is written for you in both languages, e.g. “11 (sebelas) bulan 29 (dua puluh sembilan) hari” / “11 (eleven) months and 29 (twenty-nine) days”. Zero parts are left out.',
    ],
    preview: [
      'The preview shows the document as it will look in Word. The section you’re working on is outlined, and the field you’re typing in has its own colour.',
    ],
  },
  partners: {
    intro: [
      'The Partner Database is shared: every partner and logo you add is visible to everyone signed in.',
      'Partner type: Media partner, Sponsor, or Exclusive partner. For an exclusive partner, write what kind, e.g. “Exclusive Booth Partner”; each kind gets its own section on the logo wall.',
    ],
    profile: [
      'Stakeholder group (required): Media; NGO / Community / Student Organization; Government; University; School; or Other. Pick from the list.',
      'Date of market research (required): the day the partner was researched before reaching out.',
      'Outreach: Active means we reached the partner; Passive means the partner reached us.',
    ],
    contracts: [
      'Contract start and end: filled in automatically from the agreement period of the partner’s LoA when it is downloaded, and editable by hand.',
      'Active / Inactive: a partner is active until the day after its contract end date. Inactive partners are greyed out and their logo leaves the logo wall automatically.',
      'Re-raise: when a partnership starts again, open Re-raise (next to New partner) or the Re-raise button on the partner’s card, set the new start and end dates and confirm. The partner becomes active and returns to the wall.',
    ],
    noObligation: [
      'No logo placement obligation: tick it when the LoA with this partner doesn’t promise to show their logo (for example a speaker-only or venue-only agreement). The partner stays in the database and can still fill LoAs, but their logo is left off the “Our 20XX Partners” wall and its PNG.',
      'If you’re not sure, check the First Party obligations of their LoA: if no point mentions their logo, tick “No logo placement obligation”. Proker partners get it automatically.',
    ],
    logos: [
      'Add a logo by dropping an image, clicking to choose a file, or pasting an image link (the site keeps its own copy). PNG with a transparent background works best.',
      'Each partner can have three versions: the main logo, a dark-mode version (light logo for dark backgrounds) and a black & white version. The wall uses the main logo when a version is missing.',
      'Anyone can add or replace a logo. Removing a logo or a partner is for developers only.',
    ],
    wall: [
      'The logo wall shows the partners of the year in its heading (developers set the heading and the year; new partners get that year automatically).',
      'Download PNG: choose the logo style (colour, dark-mode, black & white) and the background (white, dark, transparent) to match the poster, and whether to include the titles.',
    ],
  },
  mom: {
    intro: [
      'Formatted to FGL’s MoM rules automatically.',
    ],
    meeting: [
      'Dates, the day name, “WIB”, the attendance order and the signature roles are formatted according to FGL’s template notes.',
      'Meeting name: “Meeting” is added if missing. Used on the cover, abstract and header.',
      'Adding someone under External party marks this as an external meeting.',
    ],
    attendance: [
      'Only people who appear in the meeting proof. Write the full role, e.g. “Local Committee Vice President of External Relations”. For external people, write their position, e.g. “CEO of E+E”.',
      'External party = people not from AIESEC in UI.',
      'Signatures: the highest AIESEC role, then the note taker, then the member representative (for an external person, their position is printed).',
    ],
    agenda: [
      'One agenda item per row. In Details, write one point per line (Enter for the next point), e.g. “Budi: explained the benefit packages”.',
    ],
    results: [
      'Conclusions: press Enter for the next one.',
      'Proof of meeting: add up to 6 photos or screenshots (pick them or drop them in). Remove one with its × button.',
    ],
  },
};

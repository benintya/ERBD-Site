// Terms & Conditions every visitor agrees to before signing in. Bump TERMS_VERSION when the text changes:
// everyone is asked again at their next sign-in, and the acceptance log records which version they agreed to.
export const TERMS_VERSION = '2026-12-31.1';

// Commitments only: each line is something the member promises to do or not do.
export const TERMS_SECTIONS = [
  ['Access', [
    'I will use ERBD Site only while I am a member of AIESEC in Universitas Indonesia (“AIESEC in UI”), and only with the key (or site password) the ER/BD team gave me.',
    'I will keep my key, the site password and the developer key to myself. I will not post them in group chats, documents or screenshots, and I will not let anyone outside AIESEC in UI use the site through my device.',
    'I will sign in only with my own key and save it only in a browser on my own device. I take responsibility for everything done with it, and if I think someone else knows it, I will ask a developer for a new one.',
  ]],
  ['Confidential information', [
    'I will treat everything I see or download here as confidential unless it is already public: partner and contact details, bank details, agreements and their terms, meeting notes, tracker data (including other LCs’ data shown in comparisons), internal documents and settings.',
    'I will use it only for AIESEC in UI’s work and only as much as my task needs. I will not copy, export, screenshot, forward or publish it outside that work, and I will not use it for personal, commercial or other organisations’ purposes.',
    'I will share documents only with the people the process requires (for example the partner of that agreement, FGL, or AIESEC in Indonesia for national processes).',
  ]],
  ['Personal data', [
    'I will handle the personal data here (names, phone numbers, e-mails, LINE IDs, bank accounts) in line with Indonesia’s Personal Data Protection Law (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi): only for the purpose it was given for, kept accurate, and not disclosed without a proper reason.',
    'I will not enter personal data my task does not need, or other people’s data I was not allowed to share.',
    'I will press Show on a Market Research contact only when my task needs that contact.',
    'When I write notes on a partner, I will write facts about the organisation and what happened, not remarks about people.',
  ]],
  ['Blacklisted partners', [
    'I will not take screenshots or recordings of, or show anyone outside AIESEC, the blacklisted (“Do not approach”) partners in the Partner Database and Market Research, the reasons given for them, or who wrote those reasons.',
    'If I fail to comply with these rules, I will accept any consequence decided by the Executive Board of AIESEC in UI.',
  ]],
  ['Files I upload', [
    'I will not upload anything that should not be seen by anyone who has its link (for example ID cards, bank statements or private conversations).',
    'I will only upload pictures and documents I may use: my own, AIESEC’s, a partner’s with their permission, or ones whose licence allows it.',
  ]],
  ['My entries', [
    'I will make sure the documents, requests and tracker entries I submit are accurate and approved where approval is needed.',
  ]],
  ['When my term ends', [
    'I will stop using the site when I am no longer a member of AIESEC in UI or no longer need it for my role, and I will delete any copies of confidential information I kept on my own devices or accounts.',
  ]],
  ['If something goes wrong', [
    'If I share something by mistake, lose a device with downloaded files, or suspect someone outside AIESEC in UI has access, I will tell the VP of External Relations or the LCP straight away.',
    'I accept that breaking these terms can lead to losing access to the site and to AIESEC in UI’s internal follow-up.',
    'When these terms change, I will read and agree to them again before I continue using the site.',
  ]],
];

export const termsStatement = (name) => `I, ${String(name || '').trim() || '…'}, hereby agree to keep confidential all information I access through ERBD Site, to use it only for AIESEC in UI’s work, and to follow these Terms & Conditions.`;

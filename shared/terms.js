// Terms & Conditions every visitor agrees to before signing in. Bump TERMS_VERSION when the text changes:
// everyone is asked again at their next sign-in, and the acceptance log records which version they agreed to.
export const TERMS_VERSION = '2026-12-30.1';

// Written in the first person: each line is something the member understands or agrees to.
export const TERMS_SECTIONS = [
  ['What this site is', [
    'I understand that ERBD Site is an internal tool of AIESEC in Universitas Indonesia (“AIESEC in UI”) for External Relations, Business Development and the members they work with: letters of agreement, minutes of meeting, the partner database, trackers, requests and related documents.',
  ]],
  ['Who may use it', [
    'I understand that only current members of AIESEC in UI who were given their own key (or the site password) by the ER/BD team may use this site.',
    'I will keep my key, the site password and the developer key to myself. I will not post them in group chats, documents or screenshots, and I will not let anyone outside AIESEC in UI use the site through my device.',
  ]],
  ['Confidential information', [
    'I understand that everything I see or download here is confidential unless it is already public: partner and contact details, bank details, agreements and their terms, meeting notes, tracker data (including other LCs’ data shown in comparisons), internal documents and settings.',
    'I will use it only for AIESEC in UI’s work and only as much as my task needs. I will not copy, export, screenshot, forward or publish it outside that work, and I will not use it for personal, commercial or other organisations’ purposes.',
    'I will share documents only with the people the process requires (for example the partner of that agreement, FGL, or AIESEC in Indonesia for national processes).',
  ]],
  ['Personal data', [
    'I understand that some information here is personal data (names, phone numbers, e-mails, LINE IDs, bank accounts), and I will handle it in line with Indonesia’s Personal Data Protection Law (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi): only for the purpose it was given for, kept accurate, and not disclosed without a proper reason.',
    'I will not enter personal data my task does not need, or other people’s data I was not allowed to share.',
    'I understand that contact details in Market Research stay hidden until I press Show, and that every Show is recorded with my name and the time. I will press it only when my task needs that contact.',
    'I understand that while the site is open, my nickname and functional show in the “online” list at the top, which everyone signed in can see, and that I drop off it about two minutes after I close the site.',
    'When I write notes on a partner (why they rejected, why not to approach them, how a partnership went, heads-ups), I will write facts about the organisation and what happened, not remarks about people.',
  ]],
  ['Blacklisted partners', [
    'I agree not to take screenshots or recordings of, or show anyone outside AIESEC, the blacklisted (“Do not approach”) partners in the Partner Database and Market Research, the reasons given for them, or who wrote those reasons.',
    'I understand that the blacklist exists to protect AIESEC in UI from organisations that have harmed us, our members or our brand, or that conflict with our values. Keeping it confidential protects the brand I work for, the members who wrote the reasons, and our relationships with the organisations listed.',
    'I understand that failing to comply with these rules may lead to sanctions, and I agree to accept any consequence decided by the Executive Board of AIESEC in UI.',
  ]],
  ['Files I upload', [
    'I understand that photos and files I add to requests, blog articles, press releases, tracker entries and research boards are saved in AIESEC in UI’s Google Drive and can be opened by anyone who has their link, so I will not upload anything that should not be seen that way (for example ID cards, bank statements or private conversations).',
    'I will only upload pictures and documents I may use: my own, AIESEC’s, a partner’s with their permission, or ones whose licence allows it.',
  ]],
  ['Signing in and my key', [
    'When member keys are on, I will sign in only with my own key and will not share it. I understand that everything done with it is recorded under my name and that I am responsible for it. If I think someone else knows it, I will ask a developer for a new one.',
    'I will save my key only in a browser on my own device.',
  ]],
  ['My entries', [
    'I understand that the documents, requests and tracker entries I make are recorded with my nickname and the time. I will make sure what I submit is accurate and approved where approval is needed.',
  ]],
  ['When my term ends', [
    'I will stop using the site when I am no longer a member of AIESEC in UI or no longer need it for my role, and I will delete any copies of confidential information I kept on my own devices or accounts.',
  ]],
  ['If something goes wrong', [
    'If I share something by mistake, lose a device with downloaded files, or suspect someone outside AIESEC in UI has access, I will tell the VP of External Relations or the LCP straight away.',
    'I understand that breaking these terms can lead to losing access to the site and to AIESEC in UI’s internal follow-up.',
  ]],
  ['Changes and records', [
    'I understand that these terms can change, and that when they do I will be asked to agree again at my next sign-in.',
    'I understand that when I agree, the site records my nickname, the date and time, and the version of these terms.',
  ]],
];

export const termsStatement = (name) => `I, ${String(name || '').trim() || '…'}, hereby agree to keep confidential all information I access through ERBD Site, to use it only for AIESEC in UI’s work, and to follow these Terms & Conditions.`;

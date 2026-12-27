// Terms & Conditions every visitor agrees to before signing in. Bump TERMS_VERSION when the text changes:
// everyone is asked again at their next sign-in, and the acceptance log records which version they agreed to.
export const TERMS_VERSION = '2026-12-27.1';

export const TERMS_SECTIONS = [
  ['What this site is', [
    'ERBD Site is an internal tool of AIESEC in Universitas Indonesia (“AIESEC in UI”) for External Relations, Business Development and the members they work with: letters of agreement, minutes of meeting, the partner database, trackers, requests and related documents.',
  ]],
  ['Who may use it', [
    'Only current members of AIESEC in UI who were given their own key (or the site password) by the ER/BD team.',
    'Keep your key, the site password and the developer key to yourself. Do not post them in group chats, documents or screenshots, and do not let anyone outside AIESEC in UI use the site through your device.',
  ]],
  ['Confidential information', [
    'Everything you see or download here is confidential unless it is already public: partner and contact details, bank details, agreements and their terms, meeting notes, tracker data (including other LCs’ data shown in comparisons), internal documents and these settings.',
    'Use it only for AIESEC in UI’s work and only as much as your task needs. Do not copy, export, screenshot, forward or publish it outside that work, and do not use it for personal, commercial or other organisations’ purposes.',
    'Share documents only with the people the process requires (for example the partner of that agreement, FGL, or AIESEC in Indonesia for national processes).',
  ]],
  ['Personal data', [
    'Some information here is personal data (names, phone numbers, e-mails, LINE IDs, bank accounts). Handle it in line with Indonesia’s Personal Data Protection Law (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi): only for the purpose it was given for, kept accurate, and not disclosed without a proper reason.',
    'Do not enter personal data the task does not need, and do not enter other people’s data you were not allowed to share.',
    'Contact details in Market Research stay hidden until you press Show, and every Show is recorded with your name and the time. Press it only when your task needs that contact.',
    'While the site is open, your nickname and functional show in the “online” list at the top, which everyone signed in can see. You drop off it about two minutes after you close the site.',
    'Notes on a partner (why they rejected, why not to approach them, how a partnership went, heads-ups) are for the team’s work. Write facts about the organisation and what happened, not remarks about people.',
  ]],
  ['Blacklisted partners', [
    'I agree not to take screenshots or recordings of, or show anyone outside AIESEC, the blacklisted (“Do not approach”) partners in the Partner Database and Market Research, the reasons given for them, or who wrote those reasons.',
    'I understand that the blacklist exists to protect AIESEC in UI from organisations that have harmed us, our members or our brand, or that conflict with our values. Keeping it confidential protects the brand I work for, the members who wrote the reasons, and our relationships with the organisations listed.',
    'I understand that failing to comply with these rules may lead to sanctions, and I agree to accept any consequence decided by the Executive Board of AIESEC in UI.',
  ]],
  ['Files you upload', [
    'Photos and files you add to requests, blog articles, press releases, tracker entries and research boards are saved in AIESEC in UI’s Google Drive and can be opened by anyone who has their link. Do not upload anything that should not be seen that way (for example ID cards, bank statements or private conversations).',
    'Only upload pictures and documents you may use: your own, AIESEC’s, a partner’s with their permission, or ones whose licence allows it.',
  ]],
  ['Sign-in and your key', [
    'When member keys are on, sign in only with your own key and do not share it. Everything done with it is recorded under your name, and you are responsible for it. If you think someone else knows it, ask a developer for a new one.',
    'Save your key only in a browser on your own device.',
  ]],
  ['Your entries', [
    'Documents, requests and tracker entries you make are recorded with your nickname and the time. Make sure what you submit is accurate and approved where approval is needed.',
  ]],
  ['When your term ends', [
    'Stop using the site when you are no longer a member of AIESEC in UI or no longer need it for your role, and delete any copies of confidential information you kept on your own devices or accounts.',
  ]],
  ['If something goes wrong', [
    'If you shared something by mistake, lost a device with downloaded files, or suspect someone outside AIESEC in UI has access, tell the VP of External Relations or the LCP straight away.',
    'Breaking these terms can lead to losing access to the site and to AIESEC in UI’s internal follow-up.',
  ]],
  ['Changes and records', [
    'These terms can change. When they do, you will be asked to agree again at your next sign-in.',
    'When you agree, the site records your nickname, the date and time, and the version of these terms.',
  ]],
];

export const termsStatement = (name) => `I, ${String(name || '').trim() || '…'}, hereby agree to keep confidential all information I access through ERBD Site, to use it only for AIESEC in UI’s work, and to follow these Terms & Conditions.`;

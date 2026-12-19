export const DEFAULT_CONFIG = {
  devMode: true,
  signers: {
    ER: { name: 'Benintya Farrel Armaya', dept: 'External Relations', phone: '', email: '' },
    BD: { name: 'Bintang Arieta Ramadhia', dept: 'Business Development', phone: '', email: '' },
  },
  links: {
    numberForm: 'https://docs.google.com/forms/d/e/1FAIpQLSfOiOVAf2g3fSCEwiq0LNWPnviDnIh3pNFvEG5PHaASOyATDA/viewform',
    letterTracker: 'https://docs.google.com/spreadsheets/u/0/d/1z3Rp6a7A3LLA4hSn4nCuxgP383ZbSg_9mOWCOZHm96c/htmlembed?gid=2076130937',
    momForm: 'https://docs.google.com/forms/d/e/1FAIpQLSdsjGMIZrWwygDeY261MKzQ_o0RdQGINFKt_PshcB2XM8F94A/viewform',
    momTracker: 'https://docs.google.com/spreadsheets/d/1MwDQ6pEfUgYi1xlTCvA6gzgtFH9J1MJMJz-gWadtya0/edit?gid=1573471881#gid=1573471881',
  },
};

/** Deep-ish merge of stored config over defaults (new default keys appear automatically). */
export function withDefaults(c = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...c,
    signers: {
      ER: { ...DEFAULT_CONFIG.signers.ER, ...c.signers?.ER },
      BD: { ...DEFAULT_CONFIG.signers.BD, ...c.signers?.BD },
    },
    links: { ...DEFAULT_CONFIG.links, ...c.links },
  };
}

/** Applies an update from the Settings page; departments are fixed. */
export function applyPatch(c, patch = {}) {
  const next = withDefaults(c);
  if (typeof patch.devMode === 'boolean') next.devMode = patch.devMode;
  for (const k of ['ER', 'BD']) {
    if (patch.signers?.[k]) {
      const { name, phone, email } = patch.signers[k];
      next.signers[k] = { ...next.signers[k], ...(name !== undefined && { name }), ...(phone !== undefined && { phone }), ...(email !== undefined && { email }) };
    }
  }
  if (patch.links) for (const k of Object.keys(DEFAULT_CONFIG.links)) if (typeof patch.links[k] === 'string') next.links[k] = patch.links[k];
  return next;
}

/** Simple case-insensitive search across the visible document fields. */
export function matches(doc, q) {
  if (!q) return true;
  const hay = [doc.title, doc.number, doc.type, doc.stage, doc.createdBy, doc.dept, doc.signer].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

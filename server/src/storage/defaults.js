export const DEFAULT_CONFIG = {
  signers: {
    ER: { name: 'Benintya Farrel Armaya', dept: 'External Relations', phone: '', email: '' },
    BD: { name: 'Bintang Arieta Ramadhia', dept: 'Business Development', phone: '', email: '' },
  },
  links: {
    numberForm: 'https://docs.google.com/forms/d/e/1FAIpQLSfOiOVAf2g3fSCEwiq0LNWPnviDnIh3pNFvEG5PHaASOyATDA/viewform',
    letterTracker: 'https://docs.google.com/spreadsheets/u/0/d/1z3Rp6a7A3LLA4hSn4nCuxgP383ZbSg_9mOWCOZHm96c/htmlembed?gid=2076130937',
    momForm: 'https://docs.google.com/forms/d/e/1FAIpQLSdsjGMIZrWwygDeY261MKzQ_o0RdQGINFKt_PshcB2XM8F94A/viewform',
    momTracker: 'https://docs.google.com/spreadsheets/d/1MwDQ6pEfUgYi1xlTCvA6gzgtFH9J1MJMJz-gWadtya0/edit?gid=1573471881#gid=1573471881',
    signCom: 'https://sign.com/', // developers set the exact Sign.com documents page in Settings
  },
};

/** Merge a stored config over the defaults (new default keys appear automatically). */
export function withDefaults(stored = {}) {
  const d = structuredClone(DEFAULT_CONFIG);
  const { devMode, ...rest } = stored; // devMode used to be a shared setting; it is per developer session now
  return {
    ...d, ...rest,
    signers: { ER: { ...d.signers.ER, ...stored.signers?.ER }, BD: { ...d.signers.BD, ...stored.signers?.BD } },
    links: { ...d.links, ...stored.links },
  };
}

/** Apply a client patch to a config (only known fields; dept names are fixed). */
export function applyPatch(cfg, patch = {}) {
  const c = structuredClone(cfg);
  for (const k of ['ER', 'BD']) {
    const p = patch.signers?.[k];
    if (p) for (const f of ['name', 'phone', 'email']) if (typeof p[f] === 'string') c.signers[k][f] = p[f];
  }
  if (patch.links) for (const k of Object.keys(c.links)) if (typeof patch.links[k] === 'string') c.links[k] = patch.links[k];
  return c;
}

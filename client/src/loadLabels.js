// Plain-language names for what the site is loading, shown while a tab or the site itself loads
// ("Loading ExRep sheet: AIESEC in UGM, December 2026…").
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (ym) => { const m = /^(\d{4})-(\d{2})$/.exec(ym || ''); return m ? `${MONTHS[+m[2] - 1]} ${m[1]}` : ''; };
const TRACKER = { exrep: 'ExRep', medapp: 'Media Appearance', collab: 'Collabs' };

export function loadLabel(path) {
  const [p, qs = ''] = String(path).split('?'); const q = new URLSearchParams(qs);
  const mon = monthName(q.get('month')); const at = (s) => (mon ? `${s}, ${mon}` : s);
  let m;
  if ((m = /^\/trackers\/(\w+)\/compare\/lc$/.exec(p))) return at(`${TRACKER[m[1]] || m[1]} sheet: ${q.get('tab') || 'another LC'}`);
  if ((m = /^\/trackers\/(\w+)\/compare\/tabs$/.exec(p))) return `the list of LCs in national’s ${TRACKER[m[1]] || m[1]} sheet`;
  if ((m = /^\/trackers\/(\w+)\/compare$/.exec(p))) return at(`other LCs’ ${TRACKER[m[1]] || m[1]} numbers`);
  if ((m = /^\/trackers\/(\w+)$/.exec(p))) return at(`AIESEC in UI’s ${TRACKER[m[1]] || m[1]} tracker`);
  const fixed = [
    [/^\/config$/, 'site settings'], [/^\/partners$/, 'the partner database'], [/^\/partners\/\w+\/history$/, 'the partner’s history'],
    [/^\/infoblast$/, at('the Infoblasting tracker')], [/^\/snd$/, at('SnD & Finished from ESSM')], [/^\/snd\/proof/, 'proof folders'],
    [/^\/mr$/, 'the Market Research board'], [/^\/support/, 'Product Support requests'], [/^\/content-request/, 'MKT requests'],
    [/^\/documents/, 'document history'], [/^\/audit/, 'the activity log'], [/^\/loa\//, 'the LoA folders'], [/^\/mom\//, 'the MoM folders'],
    [/^\/speakers/, 'the Speaker Database'], [/^\/essm/, 'ESSM'], [/^\/postexp/, 'post-experience'], [/^\/nps/, 'NPS scores'],
    [/^\/tracker-targets/, 'tracker targets'], [/^\/press-release/, 'press release slots'], [/^\/feedback/, 'feedback'],
    [/^\/sheet-sync/, 'the Google Sheet backup'], [/^\/members/, 'member keys'], [/^\/drafts/, 'saved drafts'], [/^\/occasions/, 'special occasions'],
    [/^\/info$/, 'the Information card'], [/^\/blog/, 'blog articles'], [/^\/custom-form/, 'custom forms'], [/^\/examples/, 'examples'],
    [/^\/functionals/, 'the functionals list'], [/^\/handover/, 'handover notes'], [/^\/mail-settings/, 'e-mail settings'],
    [/^\/maintenance/, 'maintenance status'], [/^\/mkt-/, 'MKT settings'], [/^\/mom-roles/, 'MoM roles'], [/^\/mr-products/, 'MR products'],
    [/^\/mr-projects/, 'MR projects'], [/^\/packages/, 'partnership packages'], [/^\/physmar/, 'Physical Marketing'], [/^\/proof/, 'proofs'],
    [/^\/sections/, 'document sections'], [/^\/site-logo/, 'the site logo'], [/^\/stamp/, 'the stamp'], [/^\/template-admin/, 'templates'],
    [/^\/term/, 'the current term'], [/^\/terms-log/, 'the Terms & Conditions log'], [/^\/theme/, 'the theme'], [/^\/wall/, 'the wall calendar'],
  ];
  for (const [re, l] of fixed) if (re.test(p)) return l;
  return p.replace(/^\//, '').replace(/[/-]/g, ' ');
}

// which requests belong to which tab (for the tab's loading screen)
export const TAB_LOADS = {
  loa: [/^\/loa\//], mom: [/^\/mom\//], mr: [/^\/mr\b/], partners: [/^\/partners$/, /^\/speakers/, /^\/nps/],
  snd: [/^\/snd/], bc: [/^\/infoblast/], mkt: [/^\/content-request/], support: [/^\/support/],
  exrep: [/^\/trackers\/exrep/], medapp: [/^\/trackers\/medapp/], collab: [/^\/trackers\/collab/],
  history: [/^\/documents/], settings: [/^\/audit/],
};

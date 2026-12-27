// Runs the generated Apps Script in Node against a pretend Google (sheets as arrays), to catch mistakes in it.
// Used by tools/google-test.js and as the "Google" behind the e2e tests (node tools/gas-mock.js <port>).
import vm from 'node:vm';
import http from 'node:http';
import { scriptSource } from '../server/src/appsScript.js';

export function makeGoogle() {
  const books = {}; // url → { tabs: { name: { cells: Map 'r,c' → {v, link}, locks: [{sheet|range, canEdit}] } } }
  const drive = [];
  const google_comments = [];
  const me = { getEmail: () => 'makaraertis@gmail.com' };
  const folder = (path) => ({ getName: () => path[path.length - 1] || 'My Drive', getId: () => path.join('/'), getOwner: () => me, getEditors: () => [],
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }), createFolder: (n) => folder([...path, n]),
    createFile: (blob) => { const id = `file${drive.length + 1}`; const file = { id, path, ...blob, sharing: null }; drive.push(file);
      return { getId: () => id, getUrl: () => `https://drive.google.com/file/d/${id}/view`, setSharing: (a, p) => { file.sharing = [a, p]; } }; } });
  const mails = [];
  const quota = { left: 96 }; // tests lower it to check the reminder guard
  const book = (url) => (books[url] ||= { tabs: {} });
  const tab = (url, name) => (book(url).tabs[name] ||= { cells: new Map(), locks: [] });
  const sheetApi = (t, name) => {
    const lastRow = () => Math.max(0, ...[...t.cells.keys()].map((k) => +k.split(',')[0]));
    const lastCol = () => Math.max(0, ...[...t.cells.keys()].map((k) => +k.split(',')[1]));
    const range = (r, c, nr = 1, nc = 1) => ({
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
      getDisplayValue: () => { const x = t.cells.get(`${r},${c}`); return x ? String(x.v) : ''; },
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const x = t.cells.get(`${r + i},${c + j}`); return x ? (typeof x.v === 'boolean' ? (x.v ? 'TRUE' : 'FALSE') : String(x.v)) : ''; })),
      getNotes: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (t.cells.get(`${r + i},${c + j}`) || {}).note || '')),
      getRichTextValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const x = t.cells.get(`${r + i},${c + j}`); return { getLinkUrl: () => (x && x.link) || null }; })),
      setValue: (v) => { t.cells.set(`${r},${c}`, { v }); },
      setValues: (vals) => vals.forEach((row, i) => row.forEach((v, j) => t.cells.set(`${r + i},${c + j}`, { v }))),
      setRichTextValue: (rt) => { t.cells.set(`${r},${c}`, { v: rt.text, link: rt.link }); },
      setNumberFormat: () => range(r, c, nr, nc), setFontWeight: () => range(r, c, nr, nc), setBackground: (bg) => { const x = t.cells.get(`${r},${c}`) || { v: '' }; x.bg = bg; t.cells.set(`${r},${c}`, x); return range(r, c, nr, nc); },
    });
    return {
      getParent: () => ({ getSpreadsheetLocale: () => 'en_US', getId: () => 'book' }),
      getLastRow: lastRow, getLastColumn: lastCol, getRange: range, clear: () => t.cells.clear(), setFrozenRows: () => {},
      getProtections: (type) => t.locks.filter((l) => l.type === type).map((l) => ({ canEdit: () => l.canEdit, isWarningOnly: () => !!l.warning, getDescription: () => l.name || '', getUnprotectedRanges: () => (l.open || []).map((o) => range(o.row, o.col, o.rows, o.cols)), getRange: () => range(l.row || 1, l.col || 1, l.rows || 1, l.cols || 1) })),
    };
  };
  const ctx = {
    SpreadsheetApp: {
      ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
      openByUrl: (url) => ({
        getSheetByName: (n) => (book(url).tabs[n] ? { ...sheetApi(book(url).tabs[n], n), getName: () => n } : null),
        insertSheet: (n) => sheetApi(tab(url, n), n), getSpreadsheetTimeZone: () => 'Asia/Jakarta',
        getSheets: () => Object.keys(book(url).tabs).map((n) => ({ ...sheetApi(book(url).tabs[n], n), getName: () => n })),
      }),
      newRichTextValue: () => { const o = { text: '', link: '' }; const b = { setText: (x) => { o.text = x; return b; }, setLinkUrl: (u) => { o.link = u; return b; }, build: () => o }; return b; },
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'link' }, Permission: { VIEW: 'view', COMMENT: 'comment', EDIT: 'edit' },
      getRootFolder: () => folder([]),
      getFolderById: (id) => { if (String(id).startsWith('gone')) throw new Error('No item with the given ID could be found, or you do not have permission to access it.'); return folder([`#${id}`]); },
      getFileById: (id) => ({ getName: () => drive.find((x) => x.id === id)?.name || `Sheet ${id}`, getOwner: () => (String(id).startsWith('noedit') ? { getEmail: () => 'someone@else.com' } : me), getEditors: () => [],
        getAs: (mime) => { const src = drive.find((x) => x.id === id); return { bytes: src.bytes, mimeType: mime, name: src.name, setName(n) { this.name = n; return this; } }; },
        setTrashed: () => { const src = drive.find((x) => x.id === id); src.trashed = true; },
        getId: () => id, getUrl: () => `https://docs.google.com/document/d/${id}/edit`,
        setSharing: (a, p) => { drive.find((x) => x.id === id).sharing = [a, p]; } }),
    },
    Drive: { Comments: { list: () => ({ comments: google_comments }) }, Files: { create: (meta, blob) => { const id = `gdoc${drive.length + 1}`; drive.push({ id, path: ['(gdoc)', ...(meta.parents || [])], parents: meta.parents, ...blob, name: meta.name, mimeType: meta.mimeType }); return { id }; } } },
    MimeType: { GOOGLE_DOCS: 'application/vnd.google-apps.document', PDF: 'application/pdf' },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
    ScriptApp: { getOAuthToken: () => 'token' },
    // the .xlsx export: only what cellComments reads (workbook, rels, comments of tabs that have cell comments)
    UrlFetchApp: { fetch: () => {
      const tabs = [...new Set(google_comments.filter((c) => c.tab).map((c) => c.tab))];
      const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      const files = { 'xl/workbook.xml': `<workbook><sheets>${['Other', ...tabs].map((t, i) => `<sheet name="${esc(t)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<Relationships>${['Other', ...tabs].map((t, i) => `<Relationship Id="rId${i + 1}" Type="x/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>` };
      tabs.forEach((t, i) => {
        files[`xl/worksheets/_rels/sheet${i + 2}.xml.rels`] = `<Relationships><Relationship Id="c1" Type="http://x/relationships/comments" Target="../comments${i + 2}.xml"/></Relationships>`;
        const col = (n) => { let s = ''; while (n) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
        files[`xl/comments${i + 2}.xml`] = `<comments><commentList>${google_comments.filter((c) => c.tab === t).map((c) => `<comment ref="${col(c.col)}${c.row}" authorId="0"><text><r><t xml:space="preserve">${esc(c.content)}&#10;	-${esc(c.author?.displayName || 'NST')}</t></r></text></comment>`).join('')}</commentList></comments>`;
      });
      return { getResponseCode: () => 200, getBlob: () => ({ setContentType() {}, files }) };
    } },
    Utilities: { unzip: (b) => Object.entries(b.files).map(([n, x]) => ({ getName: () => n, getDataAsString: () => x })), base64Decode: (b) => Buffer.from(b, 'base64'), newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name }), formatDate: () => '21 Dec 2026 12:00' },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) },
    MailApp: { sendEmail: (m) => mails.push(m), getRemainingDailyQuota: () => quota.left },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'makaraertis@gmail.com' }) },
  };
  return { ctx, books, drive, mails, quota, comments: google_comments, tab, cellsOf: (url, name) => tab(url, name).cells };
}

/** Load the script for `secret` into a pretend Google; returns { post(body) → object, google }. */
export function loadScript(secret, google = makeGoogle()) {
  const context = vm.createContext({ ...google.ctx, JSON, String, Math, Number, Array, Error, Object });
  vm.runInContext(scriptSource(secret), context);
  return { post: (body) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } })), google };
}

/** Fill a tab from rows of values (row 1 = first array). */
export function fillTab(google, url, name, rows) {
  const t = google.tab(url, name);
  rows.forEach((row, i) => row.forEach((v, j) => { if (v !== '' && v !== undefined) t.cells.set(`${i + 1},${j + 1}`, { v }); }));
  return t;
}

// As a server: node tools/gas-mock.js <port> <secret>  (the e2e tests point the site at it)
if (process.argv[1]?.endsWith('gas-mock.js') && process.argv[2]) {
  const { post, google } = loadScript(process.argv[3]);
  globalThis.__google = google;
  http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c));
    req.on('end', () => { let out; try { out = post(JSON.parse(b || '{}')); } catch (e) { out = { ok: false, error: e.message }; } res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out)); });
  }).listen(Number(process.argv[2]));
}

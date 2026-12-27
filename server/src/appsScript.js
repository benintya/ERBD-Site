// The Apps Script developers paste into Google (Extensions → Apps Script), with this site's secret.
// It runs as the Google account that deploys it (e.g. the ER account) and does the Google work for ERBD Site:
//   backup    rewrite the "Partners" and "Contacts" tabs of the backup sheet
//   feedback  email site feedback to the developers
//   saveFile  save a file (LoA draft, Content Brief) in the account's Drive and share it by link
//   readTab   read a tab of a sheet (ESSM, marketing synergy), as shown on screen
//   writeRows write cells into a sheet (only cells the site asks for, only where the checked cell is still empty)
// The site decides which rows; this script only reads and writes. Keep it in sync with ERBD Site when told to.
export const SCRIPT_VERSION = 13;

export function scriptSource(secret) {
  return `// ERBD Site: Google connection (version ${SCRIPT_VERSION}).
// 1. Paste this into a Google Apps Script project owned by the ER account (script.google.com → New project, or
//    Extensions → Apps Script in the backup spreadsheet).
// 2. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL into
//    ERBD Site → Settings → Google connection.
// 3. Project Settings (gear) → tick "Show appsscript.json manifest file in editor", open appsscript.json and replace it
//    with the manifest from ERBD Site (it lists the exact permissions: Sheets, Drive, sending email).
// 4. Pick "authorize" in the function menu at the top and press Run. On Google's screen tick Select all → Continue
//    (Advanced → Go to … (unsafe) if it warns). The log must end with "Sheets, Drive and email all OK".
// After changing this code: Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy (the URL stays the same).
// The account must be able to edit every sheet it writes to (backup, ESSM, marketing synergy).
const SECRET = '${secret}';
const VERSION = ${SCRIPT_VERSION};

function doPost(e) {
  var data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  if (data.secret !== SECRET) return out({ ok: false, error: 'Wrong secret: copy the script from ERBD Site again.' });
  try {
    switch (data.action || 'backup') {
      case 'backup': return out(backup(data));
      case 'feedback':
        MailApp.sendEmail({ to: data.to.join(','), subject: data.subject, body: data.body, name: 'ERBD Site' });
        return out({ ok: true });
      case 'saveFile': return out(saveFile(data));
      case 'drafts': return out(saveDrafts(data));
      case 'table': return out(saveTable(data));
      case 'readTab': return out(readTab(data));
      case 'readTabs': return out(readTabs(data));
      case 'writeRows': return out(writeRows(data));
      case 'ping': return out({ ok: true, version: VERSION, account: whoAmI() });
      case 'quota': return out({ ok: true, remaining: MailApp.getRemainingDailyQuota(), account: whoAmI() });
      case 'access': return out(access(data));
      default: return out({ ok: false, error: 'Unknown action: update the Apps Script to the latest version.' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---- backup of the Partner Database ---- */
function backup(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = data.sheetUrl ? SpreadsheetApp.openByUrl(data.sheetUrl) : SpreadsheetApp.getActiveSpreadsheet();
    writeTable(ss, 'Partners', data.partners.header, data.partners.rows);
    writeTable(ss, 'Contacts', data.contacts.header, data.contacts.rows);
    var tz = ss.getSpreadsheetTimeZone();
    ss.getSheetByName('Partners').getRange(1, data.partners.header.length + 2)
      .setValue('Last synced from ERBD Site: ' + Utilities.formatDate(new Date(), tz, 'd MMM yyyy HH:mm'));
  } finally { lock.releaseLock(); }
  return { ok: true, partners: data.partners.rows.length };
}
function saveDrafts(data) { // the site's draft backups, one row per draft
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { writeTable(data.sheetUrl ? SpreadsheetApp.openByUrl(data.sheetUrl) : SpreadsheetApp.getActiveSpreadsheet(), 'Drafts', data.header, data.rows.length ? data.rows : [data.header.map(function () { return ''; })]); }
  finally { lock.releaseLock(); }
  return { ok: true, drafts: data.rows.length };
}
function saveTable(data) { // a whole tab the site keeps (Ratings)
  if (['Ratings'].indexOf(data.tab) < 0) return { ok: false, error: 'Unknown tab' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { writeTable(data.sheetUrl ? SpreadsheetApp.openByUrl(data.sheetUrl) : SpreadsheetApp.getActiveSpreadsheet(), data.tab, data.header, data.rows.length ? data.rows : [data.header.map(function () { return ''; })]); }
  finally { lock.releaseLock(); }
  return { ok: true, rows: data.rows.length };
}
function writeTable(ss, name, header, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var all = [header].concat(rows);
  var range = sh.getRange(1, 1, all.length, header.length);
  range.setNumberFormat('@'); // keep phone numbers and account numbers as text
  range.setValues(all);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#f1f3f4');
  sh.setFrozenRows(1);
}

/* ---- files in Drive ---- */
function folderAt(path) { return subFolder(DriveApp.getRootFolder(), path); }
function saveFile(data) {
  var bytes = Utilities.base64Decode(data.base64);
  var blob = Utilities.newBlob(bytes, data.mimeType, data.name);
  var folder = null;
  if (data.nextTo) { // next to a file we know (e.g. the partner's signed LoA): its folder, then data.folder inside it
    try { var parents = DriveApp.getFileById(data.nextTo).getParents(); if (parents.hasNext()) folder = subFolder(parents.next(), data.folder || []); } catch (err) { folder = null; }
  }
  if (!folder) folder = data.folderId ? subFolder(DriveApp.getFolderById(data.folderId), data.fallbackFolder || data.folder || []) : folderAt(data.fallbackFolder || data.folder || ['ERBD Site']);
  var access = data.share === 'edit' ? DriveApp.Permission.EDIT : data.share === 'comment' ? DriveApp.Permission.COMMENT : DriveApp.Permission.VIEW;
  var file;
  if (data.as === 'gdoc') { // Word file → Google Doc, kept as a Doc
    if (typeof Drive === 'undefined') return { ok: false, error: 'Making Google Docs needs the Drive service: paste the manifest from ERBD Site again, run authorize and deploy a new version.' };
    var made = Drive.Files.create({ name: data.name.replace(/\.docx$/i, ''), mimeType: MimeType.GOOGLE_DOCS, parents: [folder.getId()] }, blob);
    file = DriveApp.getFileById(made.id);
  } else if (data.as === 'pdf') { // Word file → Google Doc → PDF (needs the Drive service from the manifest)
    if (typeof Drive === 'undefined') return { ok: false, error: 'Making PDFs needs the Drive service: paste the manifest from ERBD Site again, run authorize and deploy a new version.' };
    var gdoc = Drive.Files.create({ name: data.name.replace(/\.docx$/i, ''), mimeType: MimeType.GOOGLE_DOCS, parents: [folder.getId()] }, blob);
    var tmp = DriveApp.getFileById(gdoc.id);
    var pdf = tmp.getAs(MimeType.PDF).setName(data.name.replace(/\.docx$/i, '') + '.pdf');
    tmp.setTrashed(true);
    file = folder.createFile(pdf);
  } else file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, access);
  return { ok: true, id: file.getId(), url: file.getUrl(), folder: folder.getName() };
}
function subFolder(f, path) {
  for (var i = 0; i < path.length; i++) {
    var it = f.getFoldersByName(path[i]);
    f = it.hasNext() ? it.next() : f.createFolder(path[i]);
  }
  return f;
}

/* ---- sheets ---- */
function tabOf(data) {
  var ss = SpreadsheetApp.openByUrl(data.sheetUrl);
  var sh = ss.getSheetByName(data.tab);
  if (!sh) throw new Error('No tab named "' + data.tab + '" in that spreadsheet.');
  return sh;
}
// every tab whose name starts with data.prefix (e.g. "AIESEC in "): { name: values }
function readTabs(data) {
  var ss = SpreadsheetApp.openByUrl(data.sheetUrl), tabs = {};
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (data.prefix && n.indexOf(data.prefix) !== 0) return;
    var last = sh.getLastRow(), cols = Math.min(sh.getLastColumn(), data.maxCols || 20);
    tabs[n] = last && cols ? sh.getRange(1, 1, last, cols).getDisplayValues() : [];
  });
  return { ok: true, tabs: tabs };
}
function readTab(data) {
  var sh = tabOf(data);
  var last = sh.getLastRow(), cols = Math.min(sh.getLastColumn(), data.maxCols || 60);
  if (!last) return { ok: true, values: [] };
  var res = { ok: true, values: sh.getRange(1, 1, last, cols).getDisplayValues() };
  try { res.locale = sh.getParent().getSpreadsheetLocale(); } catch (err) { res.locale = ''; } // en_US shows dates as month/day
  if (data.linkCols) { // links behind "Here" cells: { 'row,col': url }
    res.links = {};
    data.linkCols.forEach(function (c) {
      if (c > sh.getLastColumn()) return;
      var rt = sh.getRange(1, c, last, 1).getRichTextValues();
      for (var i = 0; i < rt.length; i++) { var u = rt[i][0] && rt[i][0].getLinkUrl(); if (u) res.links[(i + 1) + ',' + c] = u; }
    });
  }
  if (data.noteCols) { // notes on cells (e.g. national's feedback on "Valid"): { 'row,col': text }
    res.notes = {};
    data.noteCols.forEach(function (c) {
      if (c > sh.getLastColumn()) return;
      var n = sh.getRange(1, c, last, 1).getNotes();
      for (var i = 0; i < n.length; i++) if (n[i][0]) res.notes[(i + 1) + ',' + c] = n[i][0];
    });
  }
  if (data.comments) { // comments on the file (Drive): best effort, Google doesn't always say which cell
    try {
      var list = Drive.Comments.list(sh.getParent().getId(), { pageSize: 100, includeDeleted: false,
        fields: 'comments(content,anchor,resolved,createdTime,author(displayName),quotedFileContent(value),replies(content,author(displayName)))' });
      res.comments = (list.comments || []).map(function (c) { return { content: c.content, anchor: c.anchor || '', resolved: !!c.resolved, at: c.createdTime,
        author: c.author && c.author.displayName, quoted: c.quotedFileContent && c.quotedFileContent.value,
        replies: (c.replies || []).map(function (r) { return { content: r.content, author: r.author && r.author.displayName }; }) }; });
    } catch (err) { res.comments = []; res.commentsError = String(err.message || err); }
  }
  if (data.cellComments) { // which cell each comment is on: only the Excel copy of the file says so
    try { res.cellComments = cellComments(sh); } catch (err) { res.cellComments = []; res.cellCommentsError = String(err.message || err); }
  }
  return res;
}
// Comments (and notes) of one tab with their cells, read from the spreadsheet exported as .xlsx: [{ row, col, text }]
function cellComments(sh) {
  var ss = sh.getParent(), cache = CacheService.getScriptCache(), key = 'cc:' + ss.getId() + ':' + sh.getName();
  var hit = cache.get(key); if (hit) return JSON.parse(hit);
  var resp = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) throw new Error('Export failed (' + resp.getResponseCode() + ')');
  var blob = resp.getBlob(); blob.setContentType('application/zip');
  var files = {}; Utilities.unzip(blob).forEach(function (b) { files[b.getName()] = b; });
  var text = function (n) { return files[n] ? files[n].getDataAsString('UTF-8') : ''; };
  var unxml = function (t) { return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, '\\n').replace(/&amp;/g, '&'); };
  var m = (text('xl/workbook.xml').match(/<sheet [^>]*>/g) || []).filter(function (x) { var n = x.match(/name="([^"]*)"/); return n && unxml(n[1]) === sh.getName(); })[0];
  if (!m) return [];
  var rid = (m.match(/r:id="([^"]+)"/) || [])[1];
  var rel = (text('xl/_rels/workbook.xml.rels').match(/<Relationship [^>]*>/g) || []).filter(function (x) { return x.indexOf('Id="' + rid + '"') >= 0; })[0];
  if (!rel) return [];
  var sheetFile = rel.match(/Target="([^"]+)"/)[1].split('/').pop();
  var rels = text('xl/worksheets/_rels/' + sheetFile + '.rels'), out = [];
  var cm = (rels.match(/<Relationship [^>]*>/g) || []).filter(function (x) { return /Type="[^"]*\\/comments"/.test(x); })[0];
  if (cm) {
    var cf = 'xl/' + cm.match(/Target="([^"]+)"/)[1].replace(/^(\\.\\.\\/)+/, '').replace(/^\\/?xl\\//, '');
    var re = /<comment [^>]*ref="([A-Z]+)(\\d+)"[^>]*>([\\s\\S]*?)<\\/comment>/g, c;
    var xml = text(cf);
    while ((c = re.exec(xml))) {
      var t = unxml((c[3].match(/<t[^>]*>[\\s\\S]*?<\\/t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join(''));
      var col = 0; for (var i = 0; i < c[1].length; i++) col = col * 26 + (c[1].charCodeAt(i) - 64);
      if (t.trim()) out.push({ row: +c[2], col: col, text: t.trim() });
    }
  }
  try { cache.put(key, JSON.stringify(out), 120); } catch (err) {}
  return out;
}
// writes: [{ row, col, values: [...], links: { colOffset: url }, mustBeEmptyCol }]
function writeRows(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var done = [], skipped = [];
  try {
    var sh = tabOf(data);
    var by = lockedBy(sh, data.writes);
    if (by) return { ok: false, locked: true, done: [], lockedBy: by, account: whoAmI(), error: 'Protected (' + by + ') and ' + (whoAmI() || 'the script account') + ' isn’t one of its editors.' };
    for (var i = 0; i < data.writes.length; i++) {
      var w = data.writes[i];
      if (w.mustBeEmptyCol && String(sh.getRange(w.row, w.mustBeEmptyCol).getDisplayValue()).trim()) { skipped.push({ row: w.row, why: 'taken' }); continue; }
      try {
        for (var c = 0; c < w.values.length; c++) {
          var v = w.values[c];
          if (v === null || v === undefined) continue; // leave this cell as it is (formulas, red columns…)
          var cell = sh.getRange(w.row, w.col + c);
          var url = w.links && w.links[c];
          if (url) cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(String(v)).setLinkUrl(url).build());
          else cell.setValue(v);
          if (w.backgrounds && w.backgrounds[c]) cell.setBackground(w.backgrounds[c]);
        }
        done.push(w.row);
      } catch (err) {
        if (/protect/i.test(String(err && err.message))) return { ok: false, locked: true, done: done, account: whoAmI(), error: 'Protected cells: ' + (whoAmI() || 'the script account') + ' isn’t one of their editors.' };
        throw err;
      }
    }
  } finally { lock.releaseLock(); }
  return { ok: true, done: done, skipped: skipped };
}

// Locked = a cell we'd write is covered by a protection this account can't edit. Warning-only protections don't count,
// and neither do cells a sheet protection leaves open ("Except certain cells"). Returns the protection's name, or ''.
function lockedBy(sh, writes) {
  var inRange = function (r, row, col) {
    return row >= r.getRow() && row < r.getRow() + r.getNumRows() && col >= r.getColumn() && col < r.getColumn() + r.getNumColumns();
  };
  var blocking = function (p) { return !p.canEdit() && !(p.isWarningOnly && p.isWarningOnly()); };
  var name = function (p) { return (p.getDescription && p.getDescription()) || 'a protected range'; };
  var sheetLocks = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).filter(blocking);
  var rangeLocks = sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).filter(blocking);
  for (var k = 0; k < writes.length; k++) {
    var w = writes[k];
    for (var c = 0; c < w.values.length; c++) {
      if (w.values[c] === null || w.values[c] === undefined) continue;
      var row = w.row, col = w.col + c;
      for (var i = 0; i < sheetLocks.length; i++) {
        var open = (sheetLocks[i].getUnprotectedRanges ? sheetLocks[i].getUnprotectedRanges() : []).some(function (r) { return inRange(r, row, col); });
        if (!open) return name(sheetLocks[i]) === 'a protected range' ? 'the whole tab' : name(sheetLocks[i]);
      }
      for (var j = 0; j < rangeLocks.length; j++) if (inRange(rangeLocks[j].getRange(), row, col)) return name(rangeLocks[j]);
    }
  }
  return '';
}

// Run this once from the editor (function menu → authorize → Run) so Google asks for every permission the site needs.
function authorize() {
  SpreadsheetApp.getActiveSpreadsheet();
  DriveApp.getRootFolder().createFolder('ERBD Site permission check').setTrashed(true); // needs full Drive access
  MailApp.getRemainingDailyQuota();
  if (typeof Drive === 'undefined') throw new Error('The Drive service is missing: replace appsscript.json with the manifest from ERBD Site, save, and run authorize again.');
  Logger.log('Authorized as ' + whoAmI() + ': Sheets, Drive and email all OK.');
}
// Handover checklist: can this account open each sheet / folder, and edit it?
function access(data) {
  var me = whoAmI(), items = [];
  (data.items || []).forEach(function (it) {
    try {
      var f = it.kind === 'folder' ? DriveApp.getFolderById(it.id) : DriveApp.getFileById(it.id);
      var edit = false;
      try {
        var owner = f.getOwner();
        edit = (owner && owner.getEmail() === me) || f.getEditors().some(function (e) { return e.getEmail() === me; });
      } catch (e2) { edit = false; }
      items.push({ key: it.key, ok: true, name: f.getName(), edit: edit });
    } catch (e) { items.push({ key: it.key, ok: false, error: String(e && e.message || e) }); }
  });
  return { ok: true, items: items, account: me };
}
function whoAmI() { try { return Session.getEffectiveUser().getEmail(); } catch (err) { return ''; } }
function doGet() { return out({ ok: true, service: 'ERBD Site Google connection', version: VERSION }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
}

/** appsscript.json for the script project: the exact permissions it needs. */
export function manifestSource() {
  return JSON.stringify({
    timeZone: 'Asia/Jakarta',
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
    dependencies: { enabledAdvancedServices: [{ userSymbol: 'Drive', serviceId: 'drive', version: 'v3' }] },
    oauthScopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/script.send_mail',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/script.external_request',
    ],
  }, null, 2) + '\n';
}

// ERBD Site → Google Sheet backup of the Partner Database.
// Paste this into Extensions → Apps Script of the spreadsheet, then Deploy → New deployment → Web app,
// Execute as: Me, Who has access: Anyone. Copy the web app URL into ERBD Site → Settings → Google Sheet backup.
// The site rewrites the "Partners" and "Contacts" tabs after every change. Edits typed into those tabs get overwritten.
// It also emails site feedback to the developers (Google asks once to allow "send email as you").
// After changing this code: Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy (the URL stays the same).
const SECRET = 'PASTE-THE-SECRET-FROM-ERBD-SITE-SETTINGS';

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  if (data.secret !== SECRET) return out({ ok: false, error: 'Wrong secret: copy the script from ERBD Site again.' });
  if (data.action === 'feedback') { // feedback from the site, emailed to the developers
    MailApp.sendEmail({ to: data.to.join(','), subject: data.subject, body: data.body, name: 'ERBD Site' });
    return out({ ok: true });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    write(ss, 'Partners', data.partners.header, data.partners.rows);
    write(ss, 'Contacts', data.contacts.header, data.contacts.rows);
    const tz = ss.getSpreadsheetTimeZone();
    ss.getSheetByName('Partners').getRange(1, data.partners.header.length + 2)
      .setValue('Last synced from ERBD Site: ' + Utilities.formatDate(new Date(), tz, 'd MMM yyyy HH:mm'));
  } finally {
    lock.releaseLock();
  }
  return out({ ok: true, partners: data.partners.rows.length });
}

function write(ss, name, header, rows) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  const all = [header].concat(rows);
  const range = sh.getRange(1, 1, all.length, header.length);
  range.setNumberFormat('@'); // keep phone numbers and account numbers as text
  range.setValues(all);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#f1f3f4');
  sh.setFrozenRows(1);
}

function doGet() { return out({ ok: true, service: 'ERBD Site partner backup' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

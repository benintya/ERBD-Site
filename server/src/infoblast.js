// BC Book: the Infoblasting Tracker (internal group broadcasts). One tab per month ("DECEMBER 26"): a header row of
// day names, then for each week a row of day numbers followed by one row per hour (08:00 … 20:00) in column B, with
// the days in columns C–I. The site only fills EMPTY slots ("Dept - Event (Name)") and colours them by department;
// what others wrote is never changed.
import { callScript, getSync } from './sheetSync.js';
import { MONTHS } from './essm.js';

export const DEPT_COLORS = { FGL: '#e53935', TM: '#64b5f6', ER: '#43a047', BD: '#8e24aa', MKT: '#1a3a8f', EwA: '#fbc02d', iCX: '#1e88e5', oGTa: '#00acc1', oGV: '#fb8c00' };
// what people write at the start of a slot → department (iGV/iGTa are iCX's products, oGT is oGTa)
const ALIASES = { fgl: 'FGL', tm: 'TM', er: 'ER', bd: 'BD', mkt: 'MKT', ewa: 'EwA', icx: 'iCX', igv: 'iCX', igta: 'iCX', igte: 'iCX', ogta: 'oGTa', ogt: 'oGTa', ogv: 'oGV' };
export function deptOf(text) {
  const m = String(text || '').trim().match(/^([A-Za-z]{2,4})\b/);
  return m ? ALIASES[m[1].toLowerCase()] || '' : '';
}
export const tabFor = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1].toUpperCase()} ${ym.slice(2, 4)}`;

/** Slots of a month tab: [{ date, time, row, col, text }] (rows/cols 1-based). */
export function parseInfoblast(values, ym) {
  const slots = [];
  let days = null; // column index → day number, for the current week
  values.forEach((r, i) => {
    const b = String(r[1] || '').trim();
    const dayCells = r.slice(2, 9).map((x) => String(x || '').trim());
    if (!b && dayCells.some((x) => /^\d{1,2}$/.test(x))) { days = dayCells.map((x) => (/^\d{1,2}$/.test(x) ? Number(x) : null)); return; }
    if (days && /^\d{1,2}[:.]\d{2}$/.test(b)) {
      const time = b.replace('.', ':').padStart(5, '0');
      days.forEach((d, j) => {
        if (!d) return;
        slots.push({ date: `${ym}-${String(d).padStart(2, '0')}`, time, row: i + 1, col: 3 + j, text: dayCells[j] });
      });
    }
  });
  return slots;
}

async function readMonth(s, ym) {
  const cfg = await getSync(s);
  if (!cfg.infoblastUrl) return { ok: false, notSetUp: true, error: 'The Infoblasting Tracker isn’t connected yet. A developer adds its link in Settings → Google connection.' };
  const tab = tabFor(ym);
  const read = await callScript(s, 'readTab', { sheetUrl: cfg.infoblastUrl, tab, maxCols: 10 });
  if (!read.ok) return { ok: false, error: /No tab named/.test(read.error || '') ? `The tracker has no “${tab}” tab yet.` : read.error, notSetUp: read.notSetUp, missingTab: /No tab named/.test(read.error || '') };
  return { ok: true, tab, cfg, slots: parseInfoblast(read.values, ym) };
}

export async function getMonth(s, ym) {
  const m = await readMonth(s, ym);
  if (!m.ok) return m;
  return { ok: true, tab: m.tab, sheetUrl: m.cfg.infoblastUrl, slots: m.slots.map(({ date, time, text }) => ({ date, time, text, dept: deptOf(text) })) };
}

/** Book one empty slot. { date: 'YYYY-MM-DD', time: 'HH:MM', event, name, dept } */
export async function book(s, { date, time, event, name, dept }) {
  const m = await readMonth(s, date.slice(0, 7));
  if (!m.ok) return m;
  const slot = m.slots.find((x) => x.date === date && x.time === time);
  if (!slot) return { ok: false, error: `There’s no ${time} slot on ${date} in the tracker.` };
  if (slot.text) return { ok: false, taken: true, error: `That slot was just taken: “${slot.text}”.` };
  const text = `${dept} - ${event}${name ? ` (${name})` : ''}`;
  const out = await callScript(s, 'writeRows', { sheetUrl: m.cfg.infoblastUrl, tab: m.tab,
    writes: [{ row: slot.row, col: slot.col, values: [text], mustBeEmptyCol: slot.col, backgrounds: [DEPT_COLORS[dept] || null] }] }, 30000);
  if (!out.ok) return { ok: false, error: out.locked ? `Can’t write to the tracker: ${out.error}` : out.error };
  if (out.skipped?.length) return { ok: false, taken: true, error: 'Someone booked that slot at the same moment. Pick another one.' };
  return { ok: true, text, tab: m.tab };
}

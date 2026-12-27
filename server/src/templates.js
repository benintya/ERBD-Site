// Document templates: the built-in .docx files, or a version a developer uploaded (kept with its history, so it can be rolled back).
// Setting "templates": { [name]: { active: assetName | null, versions: [{ asset, at, by, filename, size }] } }
import fs from 'node:fs';
import path from 'node:path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { TEMPLATE_DIR } from './generate.js';
import { templateTags } from '../../shared/custom.js';

export const TEMPLATE_INFO = {
  loa_monetary: 'LoA (Monetary)', loa_nonmonetary: 'LoA (Non-Monetary)', loa_speaker_vol: 'Speaker LoA (Voluntary)', loa_speaker_paid: 'Speaker LoA (Paid)', mom: 'Minutes of Meeting', content_brief: 'Content Brief', kopsurat: 'Letterhead (kopsurat): press releases',
};
export const docOf = (name) => (name === 'mom' ? 'mom' : name.startsWith('loa') ? 'loa' : 'brief');
const builtinCache = new Map();
const assetCache = new Map(); // asset name → bytes (versions never change once saved)
export const builtin = (name) => {
  if (!builtinCache.has(name)) builtinCache.set(name, fs.readFileSync(path.join(TEMPLATE_DIR, `${name}.docx`)));
  return builtinCache.get(name);
};
export const templateState = async (s) => (await s.getSetting('templates')) || {};

/** The bytes in use for a template, and which version ("builtin" or the asset name). */
export async function templateBytes(s, name) {
  const st = (await templateState(s))[name];
  if (st?.active) {
    if (!assetCache.has(st.active)) {
      const a = await s.getAsset(st.active);
      if (a) assetCache.set(st.active, a.bytes);
    }
    if (assetCache.has(st.active)) return { bytes: assetCache.get(st.active), version: st.active };
  }
  return { bytes: builtin(name), version: 'builtin' };
}

/** Check an uploaded template: it must open, compile, and keep every blank the built-in one has.
 *  Returns { ok, missing: [...], unknown: [...], error } (unknown = blanks the site doesn't fill: they'd stay empty). */
export function checkTemplate(name, bytes, customTags = []) {
  let zip;
  try { zip = new PizZip(bytes); } catch { return { ok: false, error: 'That file isn’t a Word document (.docx).' }; }
  if (!zip.file('word/document.xml')) return { ok: false, error: 'That file isn’t a Word document (.docx).' };
  try { new Docxtemplater(new PizZip(bytes), { paragraphLoop: true, linebreaks: true }); } catch (e) {
    const why = e.properties?.errors?.map((x) => x.properties.explanation).join('; ') || e.message;
    return { ok: false, error: `The template has a broken blank: ${why}` };
  }
  const want = templateTags(new PizZip(builtin(name)));
  const have = templateTags(zip);
  const missing = [...want].filter((t) => !have.has(t));
  const known = new Set([...want, ...customTags, ...customTags.map((t) => `${t}_en`)]);
  const unknown = [...have].filter((t) => !known.has(t));
  return { ok: !missing.length, missing, unknown, error: missing.length ? `The new template is missing ${missing.length} blank(s) the site fills: ${missing.map((t) => `{${t}}`).join(', ')}` : '' };
}

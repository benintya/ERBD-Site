import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDocx, insertPhotos } from '../../shared/docx.js';

export const TEMPLATE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../templates');
const cache = new Map();

function template(name) {
  if (!cache.has(name)) cache.set(name, fs.readFileSync(path.join(TEMPLATE_DIR, `${name}.docx`)));
  return cache.get(name);
}

/** Fill a template; returns a PizZip instance. */
export const render = (name, data) => renderDocx(template(name), data);
export { insertPhotos };

export const toBuffer = (zip) => zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });

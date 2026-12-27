// Fetch an image from a link a visitor pasted, so the site can keep its own copy of a partner logo.
// Guards: http(s) only, no private/loopback/link-local addresses (also after redirects), 8 s timeout,
// 5 MB limit, and the response must be an image.
import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 5 * 1024 * 1024;

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('ff');
}

export async function checkHost(url) {
  if (!/^https?:$/.test(url.protocol)) throw new Error('Use an http or https link.');
  if (process.env.LOGO_FETCH_ALLOW_PRIVATE === '1') return; // tests only
  const addrs = net.isIP(url.hostname) ? [{ address: url.hostname }] : await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error('That link’s website could not be found.');
  if (addrs.some((a) => privateIp(a.address))) throw new Error('That link points to a private address.');
}

export async function fetchImage(link) {
  let url;
  try { url = new URL(String(link || '').trim()); } catch { throw new Error('That doesn’t look like a link.'); }
  for (let hop = 0; hop < 4; hop++) {
    await checkHost(url);
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'image/*' } })
      .catch((e) => { throw new Error(e.name === 'TimeoutError' ? 'The link took too long to answer.' : 'Couldn’t reach that link.'); });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), url); continue; }
    if (!res.ok) throw new Error(`The link answered ${res.status}.`);
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new Error('That link isn’t an image. Open the image itself and copy its address.');
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('That image is larger than 5 MB.');
    const chunks = []; let size = 0;
    for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) throw new Error('That image is larger than 5 MB.'); chunks.push(c); }
    return { type, bytes: Buffer.concat(chunks), url: url.href };
  }
  throw new Error('Too many redirects.');
}

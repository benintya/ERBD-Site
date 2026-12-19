export class ApiError extends Error {
  constructor(message, missing = [], info = {}) { super(message); this.missing = missing; this.status = info.status; this.info = info; }
}

/** Who is using this browser; sent with every request so the server can record the PIC / editor. Set by store.js. */
export const identity = { nickname: '', fullName: '' };
/** Called when the server says the session is gone (password changed, expired). Set by store.js. */
export const hooks = { onSignedOut: () => {}, onRoleChanged: () => {} };

export async function api(path, { body, method, json = true } = {}) {
  const isForm = body instanceof FormData;
  const headers = { 'X-User-Nickname': encodeURIComponent(identity.nickname), 'X-User-Fullname': encodeURIComponent(identity.fullName) };
  if (body && !isForm) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers, credentials: 'same-origin',
    body: body && !isForm ? JSON.stringify(body) : body,
  });
  if (!res.ok) {
    let e = {};
    try { e = await res.json(); } catch { e = { error: `${res.status} ${res.statusText}` }; }
    if (res.status === 401 && e.code === 'auth') hooks.onSignedOut();
    if (res.status === 403 && e.code === 'developer') hooks.onRoleChanged(); // developer time ran out
    throw new ApiError(e.error || 'Request failed', e.missing || [], { status: res.status, ...e });
  }
  return json ? res.json() : res;
}

/** POST and save the returned .docx using the server's filename. */
export async function download(path, body) {
  const res = await api(path, { body, json: false });
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/);
  const name = m ? decodeURIComponent(m[1]) : 'document.docx';
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

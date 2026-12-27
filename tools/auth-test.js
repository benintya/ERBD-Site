import { TERMS_VERSION } from '../shared/terms.js';
// HTTP tests for the password gate, developer key, per-session dev mode and permissions.
// Run: node tools/auth-test.js   (uses a throwaway embedded database)
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'erbd-auth-'));
delete process.env.DATABASE_URL; delete process.env.DEV_MODE;
const { app } = await import('../server/src/app.js');
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api`;

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${extra}`}`); if (!cond) fails++; };

/** A tiny browser: keeps its cookie, sends the nickname header and a fake client IP. */
function client(ip, nickname = 'Ben') {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(BASE + url, {
      method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-User-Nickname': nickname, ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.getSetCookie?.() || [];
    for (const c of set) { const v = c.split(';')[0]; cookie = v.endsWith('=') ? '' : v; }
    let json = null; try { json = await res.json(); } catch { /* binary */ }
    return { status: res.status, json, cookieHeader: set.join('\n') };
  };
}

const anon = client('10.0.0.1');
ok('health is public', (await anon('GET', '/health')).status === 200);
ok('config needs the password', (await anon('GET', '/config')).json?.code === 'auth');
ok('partners need the password', (await anon('GET', '/partners')).status === 401);

// 5 tries then lock
const guesser = client('10.0.0.2');
let r;
for (let i = 1; i <= 4; i++) r = await guesser('POST', '/auth/login', { password: 'wrong-password' });
ok('wrong password says how many tries are left', r.status === 401 && r.json.triesLeft === 1, JSON.stringify(r.json));
r = await guesser('POST', '/auth/login', { password: 'wrong-password' });
ok('5th wrong try locks for 15 minutes', r.status === 429 && /15 minutes/.test(r.json.error), JSON.stringify(r.json));
r = await guesser('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION });
ok('even the right password is refused while locked', r.status === 429);
ok('signing in without agreeing to the terms is refused', (await client('10.0.0.21')('POST', '/auth/login', { password: 'makaraerbd26' })).status === 400);
ok('another IP is not affected', (await client('10.0.0.3')('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION })).status === 200);

// visitor
const ben = client('10.0.0.4', 'Ben');
r = await ben('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION });
ok('right password signs in as visitor, live mode', r.status === 200 && r.json.role === 'visitor' && r.json.devMode === false);
ok('cookie is HttpOnly + SameSite', /HttpOnly/.test(r.cookieHeader) && /SameSite=Lax/.test(r.cookieHeader));
r = await ben('GET', '/config');
ok('visitor gets config with links (live)', r.status === 200 && r.json.devMode === false && !!r.json.links.momForm);
ok('visitor cannot change shared settings', (await ben('PUT', '/config', { signers: { ER: { phone: '1' } } })).status === 403);
ok('visitor cannot change the password', (await ben('PUT', '/auth/password', { target: 'visitor', password: 'anotherpass123' })).status === 403);
ok('visitor cannot read the activity log', (await ben('GET', '/audit')).status === 403);

// shared partner database between two visitors
const cici = client('10.0.0.5', 'Cici');
await cici('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION });
const PROFILE = { stakeholderGroup: 'media', marketResearchDate: '2026-11-30' };
ok('stakeholder group is required', /stakeholder group/.test((await ben('POST', '/partners', { partner: { name: 'No Group', marketResearchDate: '2026-11-30' } })).json.error));
ok('market research date is required', /market research/.test((await ben('POST', '/partners', { partner: { name: 'No Date', stakeholderGroup: 'school' } })).json.error));
ok('stakeholder group must be one of the options', /stakeholder group/.test((await ben('POST', '/partners', { partner: { name: 'Typed Group', stakeholderGroup: 'my own words', marketResearchDate: '2026-11-30' } })).json.error));
r = await ben('POST', '/partners', { partner: { ...PROFILE, outreach: 'passive', contractStart: '2026-01-01', contractEnd: '2026-06-30', name: 'PT Maju Bersama', address: 'Jl. Margonda Raya 100, Depok', postalCode: '16424',
  contacts: [{ role: 'representative', name: 'Rina', email: 'rina@maju.co.id' }] } });
ok('visitor adds a partner', r.status === 201 && r.json.createdBy === 'Ben', JSON.stringify(r.json));
const pid = r.json.id; const v1 = r.json.version;
r = await cici('GET', '/partners');
ok('another visitor sees it', r.json.length === 1 && r.json[0].name === 'PT Maju Bersama');
r = await cici('PUT', `/partners/${pid}`, { version: v1, partner: { ...r.json[0], notes: 'Follow up in January' } });
ok('another visitor edits it', r.status === 200 && r.json.updatedBy === 'Cici');
r = await ben('PUT', `/partners/${pid}`, { version: v1, partner: { ...PROFILE, name: 'PT Maju Bersama', notes: 'stale' } });
ok('stale edit gets 409 naming who changed it', r.status === 409 && /Cici/.test(r.json.error), JSON.stringify(r.json));
ok('bad postal code rejected', (await ben('POST', '/partners', { partner: { ...PROFILE, name: 'X', postalCode: '123' } })).status === 400);
ok('contract end before start rejected', (await ben('POST', '/partners', { partner: { ...PROFILE, name: 'Y', contractStart: '2027-02-01', contractEnd: '2027-01-01' } })).status === 400);
r = await ben('GET', `/partners/${pid}`);
ok('partner keeps outreach and contract period', r.json.outreach === 'passive' && r.json.contractEnd === '2026-06-30' && r.json.stakeholderGroup === 'media');
ok('re-raise needs a valid period', (await ben('POST', `/partners/${pid}/reraise`, { start: '2027-03-01', end: '2027-01-01' })).status === 400);
r = await cici('POST', `/partners/${pid}/reraise`, { start: '2027-01-01', end: '2027-12-31' });
ok('any visitor can re-raise an ended partner', r.status === 200 && r.json.contractStart === '2027-01-01' && r.json.contractEnd === '2027-12-31' && r.json.updatedBy === 'Cici');
ok('visitor cannot delete partners', (await ben('DELETE', `/partners/${pid}`)).status === 403);

// developer key
const dev = client('10.0.0.6', 'Ben');
await dev('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION });
ok('developer key needs the site password first', (await client('10.0.0.7')('POST', '/auth/developer', { key: 'makaradevelop' })).status === 401);
r = await dev('POST', '/auth/developer', { key: 'nope' });
ok('wrong developer key counts tries', r.status === 401 && r.json.triesLeft === 4);
r = await dev('POST', '/auth/developer', { key: 'makaradevelop' });
ok('developer key enters developer mode with dev mode on', r.status === 200 && r.json.role === 'developer' && r.json.devMode === true);
r = await dev('GET', '/config');
ok('developer config shows dev mode', r.json.role === 'developer' && r.json.devMode === true);
ok('visitors stay in live mode meanwhile', (await ben('GET', '/config')).json.devMode === false);
r = await dev('PUT', '/auth/devmode', { on: false });
ok('developer can switch their dev mode off', r.json.devMode === false && (await dev('GET', '/config')).json.devMode === false);
await dev('PUT', '/auth/devmode', { on: true });
ok('developer can change shared settings', (await dev('PUT', '/config', { signers: { ER: { phone: '0812' } } })).json.signers.ER.phone === '0812');
r = await dev('GET', '/audit');
ok('activity log lists actions', r.status === 200 && r.json.some((e) => e.action === 'partner.update' && e.actor === 'Cici') && r.json.some((e) => e.action === 'partner.reraise' && /Re-raised PT Maju Bersama/.test(e.summary)));
ok('developer can delete (soft) and restore', (await dev('DELETE', `/partners/${pid}`)).status === 200
  && (await dev('POST', `/partners/${pid}/restore`)).status === 200);

// password change logs everyone else out
ok('short password rejected', (await dev('PUT', '/auth/password', { target: 'visitor', password: 'short' })).status === 400);
ok('site password must differ from developer key', (await dev('PUT', '/auth/password', { target: 'visitor', password: 'makaradevelop' })).status === 400);
r = await dev('PUT', '/auth/password', { target: 'visitor', password: 'newsitepass26' });
ok('developer changes the site password', r.status === 200);
ok('other visitors are signed out', (await ben('GET', '/config')).status === 401);
ok('the developer who changed it stays in', (await dev('GET', '/config')).json?.role === 'developer');
ok('old password no longer works', (await client('10.0.0.8')('POST', '/auth/login', { password: 'makaraerbd26', name: 'Tester', terms: TERMS_VERSION })).status === 401);
ok('new password works', (await client('10.0.0.9')('POST', '/auth/login', { password: 'newsitepass26', name: 'Tester', terms: TERMS_VERSION })).status === 200);
r = await dev('POST', '/auth/developer/exit');
ok('leaving developer mode returns to visitor', r.json.role === 'visitor' && (await dev('GET', '/audit')).status === 403);
ok('logout clears the session', (await dev('POST', '/auth/logout')).status === 200 && (await dev('GET', '/config')).status === 401);

// tampered cookie
const forged = await fetch(`${BASE}/config`, { headers: { Cookie: `erbd_session=${Buffer.from(JSON.stringify({ r: 'developer', v: 2, iat: Date.now() })).toString('base64url')}.fake` } });
ok('forged cookie is rejected', forged.status === 401);

server.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll auth tests passed');
process.exit(fails ? 1 : 0);

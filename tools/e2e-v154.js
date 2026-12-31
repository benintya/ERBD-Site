// v1.54: LC | National leaderboards (developer default), Makara refresh everywhere, instant tab loaders, dark-mode
// logo, pop-up notices (connection only when it's really poor; notifications with a deadline), phone layout.
// node tools/e2e-v154.js http://localhost:3201 /tmp/e2e
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const BASE = process.argv[2]; const OUT = process.argv[3] || '/tmp/e2e';
let fails = 0; const ok = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`); if (!c) fails++; };
const wait = (ms) => new Promise((z) => setTimeout(z, ms));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); localStorage.setItem('erbd.devTab', 'google'); } catch {} });
const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const signIn = async (pg, name = 'Ben') => {
  await pg.goto(BASE + '/'); await pg.waitForSelector('#sitePassword', { state: 'visible' });
  await pg.fill('#sitePassword', 'makaraerbd26'); if (await pg.locator('#loginName:not([readonly])').count()) await pg.fill('#loginName', name); await pg.click('.overlay button[type=submit]');
  if (await pg.waitForSelector('#termsDialog', { timeout: 6000 }).catch(() => null)) { await pg.check('#termsStatement'); await pg.click('#termsAccept'); }
  if (await pg.waitForSelector('#profileOverlay', { timeout: 15000 }).catch(() => null)) { await pg.selectOption('#pfFunc', 'Partnership'); await pg.fill('#pfLine', 'benfarrel'); await pg.fill('#pfWa', '081234567890'); await pg.click('#saveProfile'); }
  await pg.waitForSelector('nav');
};
await signIn(page);
ok('opening loader is medium-sized', await page.evaluate(() => getComputedStyle(document.querySelector('#pageLoader')).getPropertyValue('--size').includes('290px')));

/* national leaderboard (mocked national tracker: 26 LCs) */
const LCS = Array.from({ length: 26 }, (_, i) => ({ lc: i === 4 ? 'AIESEC in UI' : `AIESEC in LC${i + 1}`, short: i === 4 ? 'UI' : `LC${i + 1}`, valid: 26 - i, total: 30 - i, us: i === 4, split: {} }));
await page.route(/\/api\/trackers\/(exrep|medapp)\/compare\/tabs/, (r) => json(r, { ok: true, cached: false, names: LCS.map((x) => x.lc) }));
let firstLc = true;
await page.route(/\/api\/trackers\/(exrep|medapp)\/compare\/lc/, async (r) => {
  if (firstLc) { firstLc = false; return r.fulfill({ status: 504, body: '' }); } // one LC times out once: tried again
  const tab = new URL(r.request().url()).searchParams.get('tab'); await wait(30); json(r, { ok: true, lc: LCS.find((x) => x.lc === tab) }); });
let allAtOnce = 0; await page.route(/\/api\/trackers\/(exrep|medapp)\/compare\?/, (r) => { allAtOnce++; json(r, { ok: true, lcs: LCS }); });
await page.click('nav button[data-tab="exrep"]'); await page.waitForSelector('#lbView_exrep');
ok('leaderboard: an LC | National switch, LC by default', (await page.textContent('#lbView_exrep')).replace(/\s+/g, '') === 'LCNational' && await page.locator('#lbView_exrep [data-v="lc"].on').count() === 1);
await page.click('#lbView_exrep [data-v="national"]'); await page.waitForSelector('#nat_exrep .nat-col');
const nat = await page.evaluate(() => ({ cols: document.querySelectorAll('#nat_exrep .nat-col').length, us: document.querySelector('#nat_exrep .nat-col.us')?.dataset.lc, pod: [...document.querySelectorAll('#lb_exrep .pod-name')].map((x) => x.textContent.trim()), rank: document.querySelector('#nat_exrep .nat-rank')?.textContent }));
ok('National: one column per LC (26), AIESEC in UI highlighted', nat.cols === 26 && nat.us === 'UI', JSON.stringify(nat));
ok('National: the podium is the top 3 LCs, and our rank is said', nat.pod.join('|') === 'LC2|LC1|LC3' && /#5 of 26/.test(nat.rank || ''), JSON.stringify(nat.pod));
ok('National: no “Compare with other LCs” button (the chart is the comparison)', !(await page.$('#compare_exrep')));
ok('National is built from one short request per LC (never the all-at-once read that hit 504), and a timed-out LC is tried again', allAtOnce === 0 && !firstLc && !(await page.$('#nat_exrep .msg.err')));
await page.locator('#lb_exrep').screenshot({ path: `${OUT}/v154_national.png` });
/* refresh buttons: all Makara */
const plain = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^(Refresh|⟳)$/.test(b.textContent.trim()) && !b.closest('.toast')).length + document.querySelectorAll('button.tr-refresh, button.sp-refresh, button#mrRefresh').length);
ok('no old-style refresh buttons on the page', plain === 0, String(plain));
/* instant tab loader (MR) */
await page.route(/\/api\/mr(\?|$)/, async (r) => { if (r.request().method() !== 'GET') return r.continue(); await wait(1500); r.continue().catch(() => {}); });
await page.click('nav button[title="Market Research"]'); await wait(120);
ok('a tab that reads data shows its loading screen at once (no blank moment)', !!(await page.$('#tabLoader')));
ok('…with one animation only: the Makara logo, already drawn (no spinner per line)', !!(await page.$('#tabLoader makara-page[instant]')) && !(await page.$('#tabLoader .ldp-spin')));
await page.unroute(/\/api\/mr(\?|$)/); await page.waitForSelector('#tabLoader', { state: 'detached', timeout: 10000 }).catch(() => {});
/* Infoblasting refresh: round icon, at the right end of its row */
await page.click('nav button[data-tab="bc"]'); await page.waitForSelector('#bcRefresh');
const bcr = await page.evaluate(() => { const r = document.querySelector('#bcRefresh').getBoundingClientRect(), row = document.querySelector('.bc-month').getBoundingClientRect(); return [document.querySelector('#bcRefresh').hasAttribute('icon'), Math.round(row.right - r.right)]; });
ok('Infoblasting refresh: icon only, at the right end', bcr[0] && bcr[1] <= 2, JSON.stringify(bcr));
/* poor connection: a slow request alone doesn't raise it; real trouble does, with Retry and Refresh, top right under the bar */
await page.route(/\/api\/partners$/, async (r) => { await wait(6500); r.continue().catch(() => {}); });
await page.click('nav button[data-tab="partners"]'); await page.evaluate(() => fetch('/api/health')); await wait(800);
await page.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(1500);
ok('the server answers quickly: no “Poor connection” pop-up', !(await page.$('#connBanner')));
await page.unroute(/\/api\/partners$/);
await page.route('**/api/health', (r) => r.abort('internetdisconnected'));
await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForSelector('#connBanner', { timeout: 15000 }).catch(() => {});
const toast = await page.evaluate(() => { const t = document.querySelector('#connBanner'); if (!t) return null; const r = t.getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect(); return { below: r.top >= h.bottom, right: innerWidth - r.right <= 24, txt: t.textContent, retry: !!t.querySelector('#connRetry'), refresh: !!t.querySelector('#connRefresh') }; });
ok('the server really doesn’t answer: a “Poor connection” pop-up at the top right, under the bar, with Retry and Refresh', toast && toast.below && toast.right && /Poor connection/.test(toast.txt) && toast.retry && toast.refresh, JSON.stringify(toast));
await page.screenshot({ path: `${OUT}/v154_poor.png` });
await page.unroute('**/api/health'); await page.click('#connRetry'); await wait(1500);
ok('Retry when the connection is back: the pop-up goes', !(await page.$('#connBanner')));
/* notifications */
await page.click('nav button[title="Settings"]'); await page.waitForSelector('#noticesCard');
await page.fill('#noticeText', 'ER meeting moved to Thursday 19:00.');
ok('a notification needs a deadline', await page.locator('#noticePost').isDisabled());
const soon = await page.evaluate(() => { const d = new Date(Date.now() + 3 * 86400e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
await page.fill('#noticeUntil', soon); await page.click('#noticePost'); await page.waitForSelector('#noticeList li');
ok('posted: listed with the sender', /From Ben/.test(await page.textContent('#noticeList')));
const past = await page.evaluate(() => fetch('/api/notices', { method: 'POST', headers: { 'content-type': 'application/json', 'X-User-Nickname': 'Ben' }, body: JSON.stringify({ text: 'x', until: '2020-01-01T00:00:00Z' }) }).then((r) => r.status));
ok('the server refuses a deadline in the past', past === 400);
const p2 = await (await browser.newContext({ viewport: { width: 1290, height: 860 } })).newPage(); await p2.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
await signIn(p2, 'Tata'); await p2.waitForSelector('#toasts .toast.notice', { timeout: 10000 }).catch(() => {});
ok('everyone sees it as a pop-up, with who sent it', /ER meeting moved/.test(await p2.textContent('#toasts').catch(() => '')) && /From Ben/.test(await p2.textContent('#toasts').catch(() => '')));
await p2.screenshot({ path: `${OUT}/v154_notice.png` });
await p2.click('#toasts .toast.notice .t-x'); ok('…and can hide it for themselves', !(await p2.$('#toasts .toast.notice')));
ok('only developers see Remove', !(await page.$('#noticeList .notice-rm')));
await page.fill('#devKey', 'makaradevelop'); await page.click('#devEnter'); await page.waitForSelector('#devTabs');
await page.waitForSelector('#noticeList .notice-rm'); await page.click('#noticeList .notice-rm'); await wait(600);
ok('a developer removes it', !(await page.$('#noticeList li')));
/* developer settings: leaderboard default and the dark-mode logo */
ok('Trackers card: “Leaderboard view” LC / National', await page.locator('#lbDefault [data-v="lc"].on').count() === 1);
await page.click('#devTabs [data-devtab="look"]');
ok('Site logo: an upload for dark mode', !!(await page.$('#replaceSiteLogoDark')) && !!(await page.$('#siteLogoDarkPreview')));
await page.setInputFiles('#siteLogoDarkFile', 'client/public/logo.png'); await page.click('#devTabs [data-devtab="google"]');
await page.click('#lbDefault [data-v="national"]'); await page.click('#devApply'); await page.waitForSelector('#devApply', { state: 'detached', timeout: 15000 }); await wait(500);
const cfg = await page.evaluate(() => fetch('/api/config', { headers: { 'X-User-Nickname': 'Ben' } }).then((r) => r.json()));
ok('after Apply: leaderboards open on National, and a dark-mode logo is set', cfg.leaderboardView === 'national' && cfg.siteLogoDark > 0, JSON.stringify({ v: cfg.leaderboardView, d: cfg.siteLogoDark }));
const darkStatus = await page.evaluate(() => fetch('/api/site-logo?dark=1').then((r) => r.status));
ok('the dark-mode logo is served', darkStatus === 200);
await page.click('[title="Switch to dark mode"]').catch(() => {}); await wait(300);
ok('in dark mode the top bar shows the dark-mode logo', /dark=1/.test(await page.getAttribute('header .brand img', 'src')));
/* phone: nothing wider than the screen */
const ph = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await ph.addInitScript(() => { try { sessionStorage.setItem('erbd.feedbackShown', '1'); } catch {} });
await signIn(ph, 'Ben'); const wide = [];
for (const t of ['loa', 'mom', 'mr', 'partners', 'snd', 'bc', 'mkt', 'support', 'exrep', 'medapp', 'collab', 'history', 'settings']) {
  await ph.evaluate((t) => document.querySelector(`nav button[data-tab="${t}"]`).click(), t); await wait(1200);
  const w = await ph.evaluate(() => document.documentElement.scrollWidth); if (w > 391) wide.push(`${t}:${w}`);
}
ok('phone (390px): no tab is wider than the screen', !wide.length, wide.join(' '));
await ph.evaluate(() => document.querySelector('nav button[data-tab="partners"]').click()); await wait(1200); await ph.screenshot({ path: `${OUT}/v154_phone_database.png`, fullPage: true });
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close(); console.log(`== e2e-v154: ${fails ? 'some fail' : 'all pass'}`); process.exit(fails ? 1 : 0);

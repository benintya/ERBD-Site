// Notifications anyone can post (with a deadline), shown as pop-ups at the top right. Dismissing one hides it on this
// device only; developers can remove one for everyone.
import { reactive } from 'vue';
import { api } from './api.js';
export const notices = reactive({ list: [], dismissed: (() => { try { return JSON.parse(localStorage.getItem('erbd.noticesHidden') || '[]'); } catch { return []; } })() });
export async function loadNotices() { try { notices.list = (await api('/notices')).notices || []; } catch { /* try again later */ } }
export function dismissNotice(id) { notices.dismissed = [...notices.dismissed, id].slice(-200); try { localStorage.setItem('erbd.noticesHidden', JSON.stringify(notices.dismissed)); } catch { /* private mode */ } }
export const visibleNotices = () => notices.list.filter((n) => !notices.dismissed.includes(n.id) && Date.parse(n.until) > Date.now());
// The site's own short pop-ups (e.g. "The Jakarta Post is updated"), on this device; each goes away after a while.
export const flashes = reactive({ list: [] });
let flashId = 0;
export function flash(title, text = '', ms = 9000) {
  const id = ++flashId; flashes.list = [...flashes.list, { id, title, text }].slice(-4);
  setTimeout(() => dropFlash(id), ms);
}
export function dropFlash(id) { flashes.list = flashes.list.filter((f) => f.id !== id); }

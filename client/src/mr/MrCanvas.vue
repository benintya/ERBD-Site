<script setup>
// The Market Research board: sticky notes, text, shapes, frames, pictures and link cards on an endless canvas.
// Drag to move, a corner handle to resize, drag empty space to select several things (viewers: to pan),
// scroll, Space + drag or the middle mouse button to pan, Ctrl/⌘ + scroll or pinch to zoom.
// Every change can be undone (bottom right). Paste or drop pictures, links and text straight onto it.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { api } from '../api.js';
import { toPng } from 'html-to-image';
import { mrFontCss } from './fonts.js';
import { productById, loadProducts, linkLabel, projectById, loadProjects } from './products.js';
import { projectColor, sdgGoal, SDG_GOALS } from '@shared/mr.js';
import ConnectDialog from './ConnectDialog.vue';
import ProjectEditor from './ProjectEditor.vue';
import { STICKY_COLORS, SHAPE_COLORS, FONTS, fontCss, DEFAULT_STYLE, cleanBoard, newId, newProgram, PROGRAM_SHOWN, ANCHORS } from '@shared/mr.js';

const props = defineProps({ board: Object, editable: Boolean, partnerId: String, status: String, name: String, user: Object });
const emit = defineEmits(['change']);
const els = computed(() => props.board.elements);
const vp = ref(null);
const view = reactive({ x: 40, y: 40, k: 0.6 });
const tool = ref('select');
const sel = ref(new Set());
const editingId = ref('');
const msg = ref('');
const linkBox = ref(null); // { url, slide, busy }
const fileIn = ref(null);

/* ---------- undo / redo ---------- */
const undoStack = ref([]); const redoStack = ref([]);
let last = JSON.stringify(props.board.elements);
function commit() {
  const now = JSON.stringify(els.value);
  if (now === last) return;
  undoStack.value.push(last); if (undoStack.value.length > 200) undoStack.value.shift();
  redoStack.value = []; last = now; emit('change');
}
function apply(json) { props.board.elements.splice(0, props.board.elements.length, ...JSON.parse(json)); last = json; sel.value = new Set([...sel.value].filter((id) => els.value.some((e) => e.id === id))); emit('change'); }
function undo() { if (!undoStack.value.length || !props.editable) return; redoStack.value.push(last); apply(undoStack.value.pop()); }
function redo() { if (!redoStack.value.length || !props.editable) return; undoStack.value.push(last); apply(redoStack.value.pop()); }
/** The board was replaced from outside (someone else saved, a version was restored): start the history again. */
function reset(fit = false) { last = JSON.stringify(els.value); undoStack.value = []; redoStack.value = []; sel.value = new Set(); editingId.value = ''; if (fit) nextTick(fitAll); }
defineExpose({ reset, fitAll });

/* ---------- view ---------- */
const toWorld = (cx, cy) => { const r = vp.value.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; };
// the middle of the view, nudged down-right past anything already placed there (so pasted things don't stack)
const centre = () => {
  const r = vp.value.getBoundingClientRect(); const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
  for (let i = 0; i < 12 && els.value.some((e) => e.type !== 'frame' && Math.abs(e.x + e.w / 2 - c.x) < 24 && Math.abs(e.y + e.h / 2 - c.y) < 24); i++) { c.x += 40; c.y += 40; }
  return c;
};
function zoomAt(f, cx, cy) {
  const r = vp.value.getBoundingClientRect(); const px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top;
  const k = Math.min(4, Math.max(0.1, view.k * f));
  view.x = px - (px - view.x) * (k / view.k); view.y = py - (py - view.y) * (k / view.k); view.k = k;
}
function fitAll() {
  if (!vp.value) return;
  const r = vp.value.getBoundingClientRect();
  if (!els.value.length) { view.k = 1; view.x = r.width / 2 - 200; view.y = r.height / 2 - 150; return; }
  const x0 = Math.min(...els.value.map((e) => e.x)), y0 = Math.min(...els.value.map((e) => e.y));
  const x1 = Math.max(...els.value.map((e) => e.x + e.w)), y1 = Math.max(...els.value.map((e) => e.y + e.h));
  const k = Math.min(1.5, Math.max(0.1, Math.min((r.width - 80) / (x1 - x0 || 1), (r.height - 120) / (y1 - y0 || 1))));
  view.k = k; view.x = (r.width - (x1 - x0) * k) / 2 - x0 * k; view.y = (r.height - (y1 - y0) * k) / 2 - y0 * k + 20;
}
const gridStyle = computed(() => ({ backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }));
function onWheel(e) {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0042), e.clientX, e.clientY);
  else { view.x -= e.deltaX; view.y -= e.deltaY; }
}

/* ---------- adding things ---------- */
const topZ = () => Math.max(0, ...els.value.map((e) => e.z)) + 1;
const lowZ = () => Math.min(0, ...els.value.map((e) => e.z)) - 1;
function add(type, at, extra = {}) {
  if (type === 'mind') { // a mind map starts with its main idea; "Add idea" (or Tab) branches out from the selected one
    return add('shape', at, { shape: 'round', color: '#ede7ff', w: 220, h: 90, text: 'Main idea', style: { ...DEFAULT_STYLE, size: 20, bold: true, align: 'center' } });
  }
  if (type === 'table') {
    const t = { id: newId(), type: 'table', x: Math.round(at.x - 210), y: Math.round(at.y - 60), w: 420, h: 120, z: topZ(), color: '#ffffff', text: '', style: { ...DEFAULT_STYLE, size: 14 }, rows: [['', '', ''], ['', '', ''], ['', '', '']], ...extra };
    props.board.elements.push(t); const live = props.board.elements[props.board.elements.length - 1]; sel.value = new Set([t.id]); commit(); startEdit(live); return live;
  }
  if (type === 'program') { const pr = { ...newProgram(Math.round(at.x - 150), Math.round(at.y - 165)), z: topZ(), ...extra }; props.board.elements.push(pr); const live = props.board.elements[props.board.elements.length - 1]; sel.value = new Set([pr.id]); commit(); startEdit(live); return live; }
  const sizes = { sticky: [220, 160], text: [260, 60], shape: [200, 120], frame: [620, 440], image: [360, 260], link: [320, 250] };
  const [w, h] = sizes[type];
  const e = { id: newId(), type, x: Math.round(at.x - (extra.w || w) / 2), y: Math.round(at.y - (extra.h || h) / 2), w, h, z: type === 'frame' ? lowZ() : topZ(),
    color: type === 'sticky' ? STICKY_COLORS[0] : type === 'frame' ? '#ede7f6' : '#ffffff', text: '', style: { ...DEFAULT_STYLE, ...(type === 'frame' ? { size: 20, bold: true } : {}), ...(type === 'text' ? { size: 20 } : {}) },
    ...(type === 'shape' ? { shape: 'round' } : {}), ...extra };
  props.board.elements.push(e); const live = props.board.elements[props.board.elements.length - 1]; sel.value = new Set([e.id]); commit();
  if (['sticky', 'text', 'shape', 'frame'].includes(type)) startEdit(live);
  return live;
}
function pickTool(t) { tool.value = tool.value === t ? 'select' : t; linkBox.value = null; }
// pictures: made smaller in the browser (longest side 1600 px) before they're uploaded
async function shrink(file) {
  if (file.type === 'image/gif' && file.size < 3e6) return file;
  const bmp = await createImageBitmap(file).catch(() => null); if (!bmp) return file;
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.85)) || await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return { blob, w: c.width, h: c.height };
}
async function addImageFile(file, at) {
  if (!props.editable) return;
  msg.value = 'Uploading picture…';
  try {
    const s = await shrink(file);
    const blob = s.blob || s; const fd = new FormData();
    fd.append('file', blob, (file.name || 'picture').replace(/\.\w+$/, '') + (blob.type === 'image/webp' ? '.webp' : blob.type === 'image/gif' ? '.gif' : '.jpg'));
    const out = await api(`/mr/${props.partnerId}/image`, { body: fd });
    const w = s.w || 360, h = s.h || 260, k = Math.min(1, 420 / Math.max(w, h));
    add('image', at, { src: out.src, w: Math.round(w * k), h: Math.round(h * k) });
    msg.value = '';
  } catch (e) { msg.value = e.message; }
}
async function addLink(url, at, slide = '') {
  if (!props.editable) return;
  const e = add('link', at, { url, title: url, site: '', desc: '', img: '', slide });
  try {
    const p = await api('/mr/preview', { body: { url } });
    Object.assign(e, { title: p.title, desc: p.desc, img: p.img, site: p.site, slide: slide || p.slide || '' });
    if (!p.img) e.h = p.desc ? 150 : 110; // no picture: a shorter card
    commit();
  } catch { /* keep the bare link */ }
}
async function submitLink() {
  const url = (linkBox.value?.url || '').trim();
  if (!/^https?:\/\//i.test(url)) { msg.value = 'Paste a link that starts with http:// or https://'; return; }
  const slide = linkBox.value.slide; linkBox.value = null; tool.value = 'select';
  await addLink(url, centre(), slide);
}
function onFile(ev) { for (const f of ev.target.files) addImageFile(f, centre()); ev.target.value = ''; }

/* ---------- selecting, moving, resizing, panning ---------- */
const pointers = new Map(); let drag = null;
function onDown(ev, el, handle) {
  hoverId.value = ''; preview.value = null; endMenu.value = null;
  if (follow) { ev.preventDefault(); if (ev.button === 0) finishFollow(ev); else cancelFollow(); return; }
  if (ev.button > 1) return;
  vp.value.focus({ preventScroll: true });
  if (ev.button === 1 || (spaceHeld.value && !handle)) { // the middle button, or Space + drag: pan from anywhere
    ev.preventDefault(); drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, x: view.x, y: view.y }; ev.currentTarget.setPointerCapture?.(ev.pointerId); return;
  }
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; drag = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; return; }
  if (editingId.value && (!el || el.id !== editingId.value)) stopEdit();
  if (props.editable && tool.value === 'arrow') { // drag from a thing (or anywhere) to another
    ev.preventDefault();
    const w = toWorld(ev.clientX, ev.clientY);
    const a = { id: newId(), type: 'arrow', x: 0, y: 0, w: 20, h: 20, z: topZ(), color: '#5f6368', text: '', style: { ...DEFAULT_STYLE },
      from: el && el.type !== 'arrow' ? el.id : '', to: '', fromA: '', toA: '', x1: w.x, y1: w.y, x2: w.x, y2: w.y, head: 'end', dashed: false, curve: false, width: 2 };
    if (a.from) { const k = nearestAnchor(el, w); if (k.d < 22 / view.k) a.fromA = k.key; }
    props.board.elements.push(a); sel.value = new Set([a.id]);
    drag = { kind: 'arrowEnd', a: props.board.elements[props.board.elements.length - 1], end: 'to', fresh: true, sx: ev.clientX, sy: ev.clientY }; // the live (watched) copy
    tool.value = 'select'; ev.currentTarget.setPointerCapture?.(ev.pointerId); return;
  }
  if (props.editable && ['sticky', 'text', 'shape', 'frame', 'program', 'table', 'mind'].includes(tool.value)) { // place it where you click (on a frame too)
    ev.preventDefault(); add(tool.value, toWorld(ev.clientX, ev.clientY)); tool.value = 'select'; return;
  }
  if (el && props.editable && tool.value === 'select') {
    if (el.id === editingId.value) return;
    if (ev.shiftKey) { const s = new Set(sel.value); s.has(el.id) ? s.delete(el.id) : s.add(el.id); sel.value = s; }
    else if (!sel.value.has(el.id)) sel.value = new Set([el.id]);
    const moving = els.value.filter((e) => sel.value.has(e.id));
    // a frame carries what sits inside it
    for (const f of moving.filter((e) => e.type === 'frame')) for (const e of els.value) if (e !== f && !moving.includes(e) && e.x >= f.x && e.y >= f.y && e.x + e.w <= f.x + f.w && e.y + e.h <= f.y + f.h) moving.push(e);
    drag = handle ? { kind: 'resize', el, corner: typeof handle === 'string' ? handle : 'br', sx: ev.clientX, sy: ev.clientY, x: el.x, y: el.y, w: el.w, h: el.h, ratio: el.type === 'image' ? el.h / el.w : 0 }
      : { kind: 'move', sx: ev.clientX, sy: ev.clientY, start: moving.map((e) => [e, e.x, e.y, e.x1, e.y1, e.x2, e.y2]), bends: bendsMoving(moving) };
  } else if (props.editable && tool.value === 'select' && ev.pointerType !== 'touch') { // drag on empty space: a box that selects what it touches
    const w = toWorld(ev.clientX, ev.clientY);
    drag = { kind: 'box', sx: ev.clientX, sy: ev.clientY, x0: w.x, y0: w.y, base: ev.shiftKey ? new Set(sel.value) : new Set() };
    if (!ev.shiftKey) sel.value = new Set();
    marquee.value = { x: w.x, y: w.y, w: 0, h: 0 };
  } else {
    if (!ev.shiftKey) sel.value = new Set();
    drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, x: view.x, y: view.y };
  }
  ev.currentTarget.setPointerCapture?.(ev.pointerId);
}
function onMove(ev) {
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (!drag && follow) { snapEnd(follow, toWorld(ev.clientX, ev.clientY)); return; }
  if (!drag) { // with the arrow tool, hovering an item shows its connection dots
    if (tool.value === 'arrow') { const w = toWorld(ev.clientX, ev.clientY); const el = elementAt(w.x, w.y); snap.value = el ? { el, key: nearestAnchor(el, w).d < 22 / view.k ? nearestAnchor(el, w).key : '' } : null; }
    else if (snap.value) snap.value = null;
    return;
  }
  if (drag.kind === 'pinch' && pointers.size === 2) { const [a, b] = [...pointers.values()]; zoomAt((drag.k * Math.hypot(a.x - b.x, a.y - b.y) / drag.d) / view.k, drag.cx, drag.cy); return; }
  const dx = (ev.clientX - drag.sx), dy = (ev.clientY - drag.sy);
  if (drag.kind === 'pan') { view.x = drag.x + dx; view.y = drag.y + dy; }
  // a line with hand-made bends moves its bends too when both its ends move
  if (drag.kind === 'move') for (const [a, pts] of drag.bends || []) a.pts = pts.map((q) => ({ x: Math.round(q.x + dx / view.k), y: Math.round(q.y + dy / view.k) }));
  if (drag.kind === 'move') for (const [e, x, y, x1, y1, x2, y2] of drag.start) {
    e.x = Math.round(x + dx / view.k); e.y = Math.round(y + dy / view.k);
    if (e.type === 'arrow') { if (!e.from) { e.x1 = Math.round(x1 + dx / view.k); e.y1 = Math.round(y1 + dy / view.k); } if (!e.to) { e.x2 = Math.round(x2 + dx / view.k); e.y2 = Math.round(y2 + dy / view.k); } }
  }
  if (drag.kind === 'arrowEnd') snapEnd(drag, toWorld(ev.clientX, ev.clientY));
  if (drag.kind === 'ghost') { if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; props.board.addAt = { x: Math.round(drag.x + dx / view.k), y: Math.round(drag.y + dy / view.k) }; }
  if (drag.kind === 'resize') { // any corner; the opposite corner stays put
    const c = drag.corner, el = drag.el;
    const minW = el.type === 'program' ? 200 : el.type === 'project' ? 220 : 40;
    const w = Math.max(minW, drag.w + (c.includes('r') ? dx : -dx) / view.k);
    const h = drag.ratio ? w * drag.ratio : Math.max(30, drag.h + (c.includes('b') ? dy : -dy) / view.k);
    el.w = Math.round(w); el.h = Math.round(h);
    el.x = c.includes('l') ? Math.round(drag.x + drag.w - w) : drag.x; el.y = c.includes('t') ? Math.round(drag.y + drag.h - h) : drag.y;
  }
  if (drag.kind === 'box') {
    const w = toWorld(ev.clientX, ev.clientY);
    const r = { x: Math.min(drag.x0, w.x), y: Math.min(drag.y0, w.y), w: Math.abs(w.x - drag.x0), h: Math.abs(w.y - drag.y0) };
    marquee.value = r; sel.value = new Set([...drag.base, ...boxHits(r)]);
  }
  if (drag.kind === 'seg') { const d = (drag.vertical ? dx : dy) / view.k; drag.a.pts = drag.base.map((q, j) => (drag.idx.includes(j) ? (drag.vertical ? { x: Math.round(q.x + d), y: q.y } : { x: q.x, y: Math.round(q.y + d) }) : q)); delete drag.a.mid; }
}
function onUp(ev) {
  pointers.delete(ev.pointerId);
  if (drag?.kind === 'arrowEnd' && drag.offer) {
    const a = drag.a;
    if (!drag.moved) { follow = { a, end: 'to', side: drag.side, el: drag.el, sx: drag.sx, sy: drag.sy }; following.value = true; } // a click: the line follows the pointer until the next click
    else { if (!a.to) endMenu.value = { id: a.id, side: drag.side, clicked: false }; snap.value = null; commit(); }
  } else if (drag?.kind === 'arrowEnd') {
    const a = drag.a;
    if (drag.fresh && !drag.moved) { // a click: a short arrow out of the right side (or to the right)
      const f = a.from && byId.value.get(a.from);
      if (f) { if (!a.fromA) a.fromA = 'r'; const p = anchorPt(f, a.fromA); const n = NORM[a.fromA]; a.x2 = Math.round(p.x + n[0] * 160); a.y2 = Math.round(p.y + n[1] * 160); }
      else { a.x2 = a.x1 + 180; a.y2 = a.y1; }
      a.to = ''; a.toA = '';
    }
    snap.value = null; commit();
  } else if (drag?.kind === 'ghost') { if (!drag.moved) addProgramNext(); else emit('change'); }
  else if (drag?.kind === 'box') marquee.value = null;
  else if (drag?.kind === 'seg') { tidyRoute(drag.a); commit(); }
  else if (drag?.kind === 'resize' && ['program', 'project'].includes(drag.el.type)) { // remember the height chosen; it still grows to fit the words
    const e = drag.el; e.fixH = e.h; nextTick(() => { fitHeight(e); if (isAct(e)) restackActs(); commit(); });
  } else if (drag && drag.kind !== 'pan' && drag.kind !== 'pinch') commit();
  if (!pointers.size) drag = null;
}
// the top-most thing (not an arrow, not a card behind it) under a point
function elementAt(x, y, except) {
  return [...els.value].filter((e) => e !== except && e.type !== 'arrow' && x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h).sort((a, b) => (a.type === 'frame') - (b.type === 'frame') || b.z - a.z)[0] || null;
}
function onArrowEnd(ev, a, end) { if (!props.editable) return; ev.preventDefault(); drag = { kind: 'arrowEnd', a, end, sx: ev.clientX, sy: ev.clientY }; pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); vp.value.setPointerCapture?.(ev.pointerId); }
// what a selection box touches: anything it overlaps (a big card only when it's wholly inside), and lines with both ends inside
function bendsMoving(moving) {
  const ids = new Set(moving.map((e) => e.id));
  return els.value.filter((a) => a.type === 'arrow' && a.pts?.length && (a.from ? ids.has(a.from) : ids.has(a.id)) && (a.to ? ids.has(a.to) : ids.has(a.id))).map((a) => [a, a.pts.map((q) => ({ ...q }))]);
}
function boxHits(r) {
  if (r.w < 3 && r.h < 3) return [];
  const inside = (p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const out = els.value.filter((e) => e.type !== 'arrow' && (e.type === 'frame'
    ? e.x >= r.x && e.y >= r.y && e.x + e.w <= r.x + r.w && e.y + e.h <= r.y + r.h
    : e.x < r.x + r.w && e.x + e.w > r.x && e.y < r.y + r.h && e.y + e.h > r.y)).map((e) => e.id);
  for (const { a, g } of arrows.value) if (inside(g.A) && inside(g.B)) out.push(a.id);
  return out;
}
const marquee = ref(null);
const spaceHeld = ref(false);
// a right-angle line's middle segment can be dragged sideways (double-click puts it back)
function onSeg(ev, a, sg) {
  if (!props.editable) return; ev.preventDefault();
  const full = (arrowGeo(a).route || []).map((q) => ({ x: q.x, y: q.y })); if (full.length < 2) return;
  let i = sg.i;
  const stub = (P, Q) => { const L = Math.hypot(Q.x - P.x, Q.y - P.y) || 1; const st = Math.min(22, L / 3); return { x: P.x + (Q.x - P.x) / L * st, y: P.y + (Q.y - P.y) / L * st }; };
  if (i === 0) { const S = stub(full[0], full[1]); full.splice(1, 0, S, { ...S }); i = 2; } // a part touching a card: a short stub stays on the card, the rest moves
  if (i === full.length - 2) { const n = full.length - 1; const S = stub(full[n], full[n - 1]); full.splice(n, 0, { ...S }, S); }
  drag = { kind: 'seg', a, base: full.slice(1, -1), idx: [i - 1, i], vertical: sg.dir === 'v', sx: ev.clientX, sy: ev.clientY };
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); vp.value.setPointerCapture?.(ev.pointerId);
}
// after moving a part: drop bends that no longer bend
function tidyRoute(a) {
  const full = arrowGeo(a).route; if (!full) return;
  const keep = [full[0]];
  for (let i = 1; i < full.length - 1; i++) { const p = keep[keep.length - 1], q = full[i], r = full[i + 1]; if ((Math.abs(p.x - q.x) < 0.5 && Math.abs(q.x - r.x) < 0.5) || (Math.abs(p.y - q.y) < 0.5 && Math.abs(q.y - r.y) < 0.5)) continue; keep.push(q); }
  const pts = keep.slice(1).map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
  if (pts.length) a.pts = pts; else delete a.pts;
}
function resetSeg(a) { if (!props.editable) return; delete a.mid; delete a.pts; commit(); }
// "+" on a side of a hovered thing: a click draws a short line out of that side and offers, at its end, a new idea or
// Connect to AIESEC program (or nothing: it stays a line); dragging it draws the line onto anything
const endMenu = ref(null); // { id: the line, side }
const connectLine = ref(null); // the line Connect to AIESEC program was asked from: the cards go at its end
function clickEnd(el, side) { // a short line straight out of that side
  const c = centreOf(el); const d = side === 'r' || side === 'l' ? 70 : 56;
  return { r: { x: el.x + el.w + d, y: c.y }, l: { x: el.x - d, y: c.y }, b: { x: c.x, y: el.y + el.h + d }, t: { x: c.x, y: el.y - d } }[side];
}
// after clicking a "+", the line's end follows the pointer; the next click joins it to what's under the pointer, or
// (on empty board) leaves it there with the + New idea / Connect to AIESEC program choices. Escape takes the line away.
let follow = null; const following = ref(false);
function finishFollow(ev) {
  const f = follow; follow = null; following.value = false; if (!f) return;
  const w = toWorld(ev.clientX, ev.clientY); snapEnd(f, w);
  const a = f.a; const near = Math.hypot(ev.clientX - f.sx, ev.clientY - f.sy) < 12;
  if (near || a.to === f.el.id) { const e = clickEnd(f.el, f.side); a.x2 = Math.round(e.x); a.y2 = Math.round(e.y); a.to = ''; a.toA = ''; endMenu.value = { id: a.id, side: f.side, clicked: true }; }
  else if (!a.to) endMenu.value = { id: a.id, side: f.side, clicked: false };
  snap.value = null; commit();
}
function cancelFollow() { if (!follow) return; const i = props.board.elements.indexOf(follow.a); if (i >= 0) props.board.elements.splice(i, 1); follow = null; following.value = false; snap.value = null; }
function offerDown(ev, el, side) {
  if (!props.editable || ev.button > 0) return; ev.preventDefault(); hoverId.value = ''; previewSide.value = ''; endMenu.value = null; vp.value.focus({ preventScroll: true });
  const p = anchorPt(el, side);
  const a = { id: newId(), type: 'arrow', x: 0, y: 0, w: 20, h: 20, z: topZ(), color: '#5f6368', text: '', style: { ...DEFAULT_STYLE },
    from: el.id, to: '', fromA: side, toA: '', x1: p.x, y1: p.y, x2: p.x, y2: p.y, head: 'end', dashed: false, curve: false, elbow: true, width: 2 };
  props.board.elements.push(a); sel.value = new Set();
  drag = { kind: 'arrowEnd', a: props.board.elements[props.board.elements.length - 1], end: 'to', offer: true, side, el, sx: ev.clientX, sy: ev.clientY };
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); vp.value.setPointerCapture?.(ev.pointerId);
}
const endLine = computed(() => (endMenu.value ? arrows.value.find(({ a }) => a.id === endMenu.value.id) || null : null));
const endSource = computed(() => (endLine.value ? byId.value.get(endLine.value.a.from) : null));
function endIdea() {
  const { a, g } = endLine.value || {}; if (!a) return; const side = endMenu.value.side; endMenu.value = null;
  const src = byId.value.get(a.from); const { w, h } = IDEA; const B = g.B;
  let x = side === 'r' ? B.x : side === 'l' ? B.x - w : B.x - w / 2, y = side === 'b' ? B.y : side === 't' ? B.y - h : B.y - h / 2;
  // nearest free spot: alternately one step further and one step back along the side (so ideas don't pile up)
  const busy = () => els.value.some((o) => o.type !== 'arrow' && o.type !== 'frame' && o.id !== src?.id && o.x < x + w + 10 && o.x + o.w + 10 > x && o.y < y + h + 10 && o.y + o.h + 10 > y);
  const x0 = x, y0 = y; for (let i = 1; i < 40 && busy(); i++) { const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1); if (side === 'r' || side === 'l') y = y0 + k * (h + 18); else x = x0 + k * (w + 18); }
  const base = src?.type === 'shape' ? src.color : '#ede7ff';
  const c = { id: newId(), type: 'shape', shape: 'round', x: Math.round(x), y: Math.round(y), w, h, z: topZ(), color: base === '#ede7ff' ? '#f5f2ff' : base, text: '', style: { ...DEFAULT_STYLE, size: 16, align: 'center' } };
  props.board.elements.push(c);
  Object.assign(a, { to: c.id, toA: { r: 'l', l: 'r', t: 'b', b: 't' }[side], color: '#9e8fd6', head: 'none' });
  sel.value = new Set([c.id]); commit(); startEdit(props.board.elements[props.board.elements.length - 1]);
}
function endConnect() {
  const { a, g } = endLine.value || {}; if (!a) return; const src = byId.value.get(a.from); if (!src) return;
  connectSide.value = endMenu.value.side; // after a click, the cards go beyond the card it sits on, as before; after dragging the line somewhere, at its end
  connectLine.value = { id: a.id, end: endMenu.value.clicked ? null : { x: g.B.x, y: g.B.y } }; endMenu.value = null; connectFor.value = src;
}
function closeConnect() { connectFor.value = null; connectLine.value = null; connectSide.value = ''; }
function onGhost(ev) { if (!props.editable) return; ev.preventDefault(); const g = ghost.value; drag = { kind: 'ghost', sx: ev.clientX, sy: ev.clientY, x: g.x, y: g.y }; pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); vp.value.setPointerCapture?.(ev.pointerId); }

/* ---------- arrows: drawn between things (they follow when the things move) or free ---------- */
const byId = computed(() => new Map(els.value.map((e) => [e.id, e])));
const centreOf = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });
// connection dots, like Lucidchart: the middle of each side and the four corners; a line leaves straight out of its side
const NORM = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0], tl: [-0.7071, -0.7071], tr: [0.7071, -0.7071], bl: [-0.7071, 0.7071], br: [0.7071, 0.7071] };
function anchorPt(e, k) {
  const { x, y, w, h } = e;
  return { t: { x: x + w / 2, y }, r: { x: x + w, y: y + h / 2 }, b: { x: x + w / 2, y: y + h }, l: { x, y: y + h / 2 },
    tl: { x, y }, tr: { x: x + w, y }, bl: { x, y: y + h }, br: { x: x + w, y: y + h } }[k];
}
function nearestAnchor(e, p) { let best = { key: 'r', d: Infinity }; for (const key of ANCHORS) { const q = anchorPt(e, key); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < best.d) best = { key, d }; } return best; }
const sideToward = (e, p) => { const c = centreOf(e); const dx = p.x - c.x, dy = p.y - c.y; return Math.abs(dx) / e.w >= Math.abs(dy) / e.h ? (dx >= 0 ? 'r' : 'l') : (dy >= 0 ? 'b' : 't'); };
function autoPair(f, t) { // facing sides: left/right when they sit side by side, top/bottom when stacked
  const hgap = Math.max(t.x - (f.x + f.w), f.x - (t.x + t.w)), vgap = Math.max(t.y - (f.y + f.h), f.y - (t.y + t.h));
  const c1 = centreOf(f), c2 = centreOf(t);
  return hgap >= vgap ? (c2.x >= c1.x ? ['r', 'l'] : ['l', 'r']) : (c2.y >= c1.y ? ['b', 't'] : ['t', 'b']);
}
// while an arrow end is dragged: snap to the nearest dot of the item under it, or to the item itself (auto side), or stay free
const snap = ref(null);
function snapEnd(d, w) {
  const a = d.a, n = d.end === 'to' ? 2 : 1, keyA = d.end === 'to' ? 'toA' : 'fromA';
  const other = d.end === 'to' ? a.from : a.to;
  const hit = elementAt(w.x, w.y, a);
  d.moved = d.moved || Math.hypot(w.x - a[`x${n}`], w.y - a[`y${n}`]) > 3;
  a[`x${n}`] = Math.round(w.x); a[`y${n}`] = Math.round(w.y);
  if (hit && hit.id !== other) {
    const k = nearestAnchor(hit, w);
    a[d.end] = hit.id; a[keyA] = k.d < 22 / view.k ? k.key : '';
    snap.value = { el: hit, key: a[keyA] };
  } else { a[d.end] = ''; a[keyA] = ''; snap.value = null; }
}
// right-angle lines (like a flowchart): out of each side, across, and in; corners rounded
const horiz = (n) => Math.abs(n.x) >= Math.abs(n.y);
function elbowPts(A, B, nA, nB, off = 0) {
  const g = 22; const hA = horiz(nA), hB = horiz(nB);
  if (hA && hB) {
    const fwd = nA.x * (B.x - A.x) > 2 * g && nB.x * (A.x - B.x) > 0;
    if (fwd || Math.sign(nA.x) !== Math.sign(nB.x)) { const mx = off + (fwd ? (A.x + B.x) / 2 : (nA.x > 0 ? Math.max(A.x, B.x) + g : Math.min(A.x, B.x) - g)); return Math.abs(A.y - B.y) < 1 && !off ? [A, B] : [A, { x: mx, y: A.y }, { x: mx, y: B.y }, B]; }
    const mx = off + (nA.x > 0 ? Math.max(A.x, B.x) + g : Math.min(A.x, B.x) - g); return [A, { x: mx, y: A.y }, { x: mx, y: B.y }, B];
  }
  if (!hA && !hB) {
    const fwd = nA.y * (B.y - A.y) > 2 * g && nB.y * (A.y - B.y) > 0;
    const my = off + (fwd ? (A.y + B.y) / 2 : (nA.y > 0 ? Math.max(A.y, B.y) + g : Math.min(A.y, B.y) - g));
    return Math.abs(A.x - B.x) < 1 && !off ? [A, B] : [A, { x: A.x, y: my }, { x: B.x, y: my }, B];
  }
  return hA ? [A, { x: B.x, y: A.y }, B] : [A, { x: A.x, y: B.y }, B];
}
// a line whose bends were moved by hand keeps them (a.pts); its ends still leave and enter their cards straight
function manualRoute(A, B, nA, nB, pts) {
  const p = pts.map((q) => ({ x: q.x, y: q.y }));
  if (horiz(nA)) p[0].y = A.y; else p[0].x = A.x;
  const L = p[p.length - 1]; if (horiz(nB)) L.y = B.y; else L.x = B.x;
  const out = [A];
  for (const q of [...p, B]) { const prev = out[out.length - 1]; if (Math.abs(prev.x - q.x) < 0.5 && Math.abs(prev.y - q.y) < 0.5) continue; if (Math.abs(prev.x - q.x) > 0.5 && Math.abs(prev.y - q.y) > 0.5) out.push({ x: q.x, y: prev.y }); out.push(q); }
  if (out[out.length - 1] !== B) out.push(B);
  return out;
}
function roundedPath(pts, r) {
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1], c = pts[i], n = pts[i + 1];
    const l1 = Math.hypot(c.x - p.x, c.y - p.y), l2 = Math.hypot(n.x - c.x, n.y - c.y); const k = Math.min(r, l1 / 2, l2 / 2);
    if (k < 0.5) { d += ` L${c.x},${c.y}`; continue; }
    const a = { x: c.x - ((c.x - p.x) / l1) * k, y: c.y - ((c.y - p.y) / l1) * k }, b = { x: c.x + ((n.x - c.x) / l2) * k, y: c.y + ((n.y - c.y) / l2) * k };
    d += ` L${a.x},${a.y} Q${c.x},${c.y} ${b.x},${b.y}`;
  }
  const z = pts[pts.length - 1]; return `${d} L${z.x},${z.y}`;
}
function arrowGeo(a) {
  const f = a.from && byId.value.get(a.from), t = a.to && byId.value.get(a.to);
  const pair = f && t ? autoPair(f, t) : null;
  const ka = f ? (a.fromA || (pair ? pair[0] : sideToward(f, t ? centreOf(t) : { x: a.x2, y: a.y2 }))) : '';
  const kb = t ? (a.toA || (pair ? pair[1] : sideToward(t, f ? centreOf(f) : { x: a.x1, y: a.y1 }))) : '';
  const A = f ? anchorPt(f, ka) : { x: a.x1, y: a.y1 }, B = t ? anchorPt(t, kb) : { x: a.x2, y: a.y2 };
  const dist = Math.hypot(B.x - A.x, B.y - A.y) || 1;
  const u = { x: (B.x - A.x) / dist, y: (B.y - A.y) / dist };
  const nA = f ? { x: NORM[ka][0], y: NORM[ka][1] } : u, nB = t ? { x: NORM[kb][0], y: NORM[kb][1] } : { x: -u.x, y: -u.y };
  const k = Math.max(24, Math.min(180, dist * 0.45));
  const c1 = a.curve ? { x: A.x + nA.x * k, y: A.y + nA.y * k } : A, c2 = a.curve ? { x: B.x + nB.x * k, y: B.y + nB.y * k } : B;
  let d = a.curve ? `M${A.x},${A.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${B.x},${B.y}` : `M${A.x},${A.y} L${B.x},${B.y}`;
  let elbowIn = null; let seg = null; let segs = []; let route = null;
  if (a.elbow && !a.curve && dist >= 4) {
    const pts = a.pts?.length ? manualRoute(A, B, nA, nB, a.pts) : elbowPts(A, B, nA, nB, a.mid || 0); d = roundedPath(pts, 12); const p = pts[pts.length - 2]; const L = Math.hypot(B.x - p.x, B.y - p.y) || 1; elbowIn = { x: (B.x - p.x) / L, y: (B.y - p.y) / L };
    // a handle on every part of the line long enough to grab (v = runs up and down, moves sideways)
    segs = pts.slice(0, -1).map((q, i) => ({ i, x: (q.x + pts[i + 1].x) / 2, y: (q.y + pts[i + 1].y) / 2, dir: Math.abs(q.x - pts[i + 1].x) < 0.5 ? 'v' : 'h', len: Math.hypot(pts[i + 1].x - q.x, pts[i + 1].y - q.y) })).filter((g2) => g2.len >= 36 / Math.max(view.k, 0.5));
    route = pts; seg = segs[0] || null;
  }
  const head = (P, from) => { // a triangle at P, pointing in the direction it arrives from
    const ang = Math.atan2(from.y, from.x), s = 7 + a.width * 2.5;
    const p1 = { x: P.x - s * Math.cos(ang - 0.45), y: P.y - s * Math.sin(ang - 0.45) }, p2 = { x: P.x - s * Math.cos(ang + 0.45), y: P.y - s * Math.sin(ang + 0.45) };
    return `M${P.x},${P.y} L${p1.x},${p1.y} L${p2.x},${p2.y} Z`;
  };
  const inB = elbowIn || (a.curve ? { x: -nB.x, y: -nB.y } : u), inA = a.elbow ? { x: -nA.x, y: -nA.y } : a.curve ? { x: -nA.x, y: -nA.y } : { x: -u.x, y: -u.y };
  return { A, B, d, seg, segs, route, heads: dist < 4 ? [] : [a.head !== 'none' ? head(B, inB) : '', a.head === 'both' ? head(A, inA) : ''].filter(Boolean) };
}
const arrows = computed(() => els.value.filter((e) => e.type === 'arrow').map((a) => ({ a, g: arrowGeo(a) })));

/* ---------- writing ---------- */
const editBox = ref(null);
function startEdit(e) { if (!props.editable || !['sticky', 'text', 'shape', 'frame', 'program', 'table'].includes(e.type)) return; editingId.value = e.id; sel.value = new Set([e.id]); nextTick(() => setTimeout(() => { const t = e.type === 'program' ? vp.value?.querySelector(`[data-id="${e.id}"] .prog-name`) : e.type === 'table' ? vp.value?.querySelector(`[data-id="${e.id}"] td input`) : editBox.value?.[0]; if (t) { t.focus(); if (e.text === 'Main idea') t.select(); else if (t.setSelectionRange) t.setSelectionRange(t.value.length, t.value.length); } }, 0)); }
function stopEdit() {
  const e = els.value.find((x) => x.id === editingId.value);
  editingId.value = '';
  if (e && e.type === 'text' && !e.text.trim()) { props.board.elements.splice(props.board.elements.indexOf(e), 1); }
  if (e && ['program', 'table'].includes(e.type)) { nextTick(() => { fitHeight(e); commit(); }); return; }
  commit();
}
// a program card (or table) grows taller to show everything written in it
function fitHeight(e) {
  const box = vp.value?.querySelector(`[data-id="${e.id}"]`); const inner = box?.firstElementChild; if (!inner) return;
  const was = inner.style.height; inner.style.height = 'auto';
  const need = Math.ceil(inner.scrollHeight) + (e.type === 'table' ? 2 : 4); inner.style.height = was;
  const min = e.fixH || (e.type === 'program' ? 330 : 40);
  e.h = Math.max(min, need);
  // the card it sits on grows too
  const f = els.value.filter((x) => x.type === 'frame' && e.x >= x.x && e.y >= x.y && e.x < x.x + x.w && e.y < x.y + x.h).sort((a, b) => b.z - a.z)[0];
  if (f && e.y + e.h + 28 > f.y + f.h) f.h = e.y + e.h + 28 - f.y;
}

/* ---------- the style bar ---------- */
const chosen = computed(() => els.value.filter((e) => sel.value.has(e.id)));
const one = computed(() => (chosen.value.length === 1 ? chosen.value[0] : null));
const hasText = computed(() => chosen.value.some((e) => ['sticky', 'text', 'shape', 'frame', 'table'].includes(e.type)));
const st = computed(() => chosen.value[0]?.style || DEFAULT_STYLE);
function setStyle(k, v) { for (const e of chosen.value) e.style[k] = v; commit(); }
function setSize(v) { const n = Math.round(Number(v)); if (!Number.isFinite(n)) return; for (const e of chosen.value) e.style.size = Math.min(200, Math.max(6, n)); commit(); }
const pop = ref(''); // which little menu of the editing bar is open: color | fill | list | spacing
const togglePop = (k) => { pop.value = pop.value === k ? '' : k; };
const ALIGNS = ['left', 'center', 'right'];
const ALIGN_ICON = { left: 'M4 6h16M4 10h10M4 14h16M4 18h10', center: 'M4 6h16M7 10h10M4 14h16M7 18h10', right: 'M4 6h16M10 10h10M4 14h16M10 18h10' };
const nextAlign = () => setStyle('align', ALIGNS[(ALIGNS.indexOf(st.value.align) + 1) % 3]);
const LIST_ICON = { bullet: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', number: 'M10 6h10M10 12h10M10 18h10M4 4.5h1.2V8M3.6 8h2.4M3.6 14.2c.3-.8 2.4-.9 2.4.3 0 1-2.4 1.6-2.4 2.5H6' };
const toggleList = () => setStyle('list', st.value.list === 'bullet' ? 'none' : 'bullet');
// a picture for a program card: paste, drop or pick one
async function uploadTo(e, file) {
  msg.value = 'Uploading picture…';
  try { const sh = await shrink(file); const blob = sh.blob || sh; const fd = new FormData(); fd.append('file', blob, 'program.webp');
    e.img = (await api(`/mr/${props.partnerId}/image`, { body: fd })).src; commit(); msg.value = ''; } catch (er) { msg.value = er.message; }
}
const progFile = ref(null); let progTarget = null;
// connections from a program card to AIESEC products / initiatives
const connectFor = ref(null); const connectSide = ref('');
function addLink2(l) { // one card per chosen activity, stacked beside the program (or idea), each joined to it by an arrow
  const e = connectFor.value; if (!e) return; connectFor.value = null;
  const side = connectSide.value || 'r'; connectSide.value = ''; const opp = { r: 'l', l: 'r', t: 'b', b: 't' }[side];
  const w = 300, h = 210, gap = 24, col = projColorOf(l);
  // on the side it was asked from, beyond the card it sits on (e.g. Programs), so the activity cards don't cover the other programs
  const host = els.value.filter((f) => f.type === 'frame' && e.x >= f.x && e.y >= f.y && e.x < f.x + f.w && e.y < f.y + f.h).sort((a, b) => b.z - a.z)[0];
  const across = side === 't' || side === 'b'; const row = l.picks.length * w + (l.picks.length - 1) * gap;
  let x = side === 'r' ? (host ? host.x + host.w : e.x + e.w) + 140 : side === 'l' ? (host ? host.x : e.x) - 140 - w : e.x + e.w / 2 - row / 2;
  let y = side === 'b' ? (host ? host.y + host.h : e.y + e.h) + 140 : side === 't' ? (host ? host.y : e.y) - 140 - h : e.y;
  const line = connectLine.value; connectLine.value = null;
  if (line) { // asked from a line: the cards get their own lines instead; a line dragged somewhere puts them at its end
    const B = line.end;
    if (B) { x = side === 'r' ? B.x : side === 'l' ? B.x - w : B.x - row / 2; y = side === 'b' ? B.y : side === 't' ? B.y - h : B.y - h / 2; }
    const i = props.board.elements.findIndex((o) => o.id === line.id); if (i >= 0) props.board.elements.splice(i, 1);
  }
  const bottom = y + h; // cards above keep their bottom edge here as they grow
  const free = (xx, yy) => !els.value.some((o) => o.type !== 'arrow' && o.type !== 'frame' && o.x < xx + w && o.x + o.w > xx && o.y < yy + h && o.y + o.h > yy);
  const made = [];
  for (const pk of l.picks) {
    let n = 0; while (!free(x, y) && n++ < 60) { if (across) x += 40; else y += 40; }
    const c = { id: newId(), type: 'project', x: Math.round(x), y: Math.round(y), w, h, z: topZ(), color: col, text: '', style: { ...DEFAULT_STYLE, size: 14 },
      product: l.product, projectId: l.projectId, name: l.name, weeks: l.weeks, note: '', week: pk.week, act: pk.act, weekTitle: pk.weekTitle, actText: pk.actText,
      ...snapOf(l.product, l.projectId, l.weeks, pk.week, pk.act) };
    const a = { id: newId(), type: 'arrow', x: 0, y: 0, w: 20, h: 20, z: topZ() + 1, color: col, text: '', style: { ...DEFAULT_STYLE }, from: e.id, to: c.id, fromA: side, toA: opp, x1: 0, y1: 0, x2: 0, y2: 0, head: 'end', dashed: false, curve: false, elbow: true, width: 2 };
    props.board.elements.push(c, a); made.push(c.id); if (across) x += w + gap; else y += h + gap;
  }
  sel.value = new Set(made); commit();
  nextTick(() => { for (const id of made) { const c = props.board.elements.find((x) => x.id === id); if (c) { fitHeight(c); if (side === 't') c.y = Math.round(bottom - c.h); } } if (side !== 't') restackActs(); commit(); });
}
// activity cards that grew push the ones under them down, so none overlap
function restackActs() {
  const list = props.board.elements.filter(isAct).sort((a, b) => a.y - b.y);
  for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
    const a = list[j], b = list[i];
    if (a.x < b.x + b.w && a.x + a.w > b.x && b.y < a.y + a.h + 24 && b.y >= a.y) b.y = Math.round(a.y + a.h + 24);
  }
}
// arrows run above the big background cards (frames) but behind ideas, programs and everything else, so text stays readable
const arrowZ = computed(() => 2000 + Math.max(0, ...els.value.filter((x) => x.type === 'frame').map((x) => x.z || 0))); // cards draw at z + 2000
// arrows brought Forward draw above every card; Backward puts them back behind ideas and programs
const arrowLayers = computed(() => [{ key: 'back', z: arrowZ.value, list: arrows.value.filter(({ a }) => !a.front) }, { key: 'front', z: 149990, list: arrows.value.filter(({ a }) => a.front) }]);
const editConn = ref(null);
function saveConn() { const e = props.board.elements.find((x) => x.id === editConn.value.id); if (e) { e.note = editConn.value.note.trim().slice(0, 1000); nextTick(() => { fitHeight(e); restackActs(); commit(); }); } editConn.value = null; }
function removeConn() { sel.value = new Set([editConn.value.id]); editConn.value = null; remove(); }
// an AIESEC card keeps a copy of what it showed (product, project, logo, SDG, the activity's words): if the project or product is
// later changed or removed, the card stays as it was instead of breaking
function snapOf(product, projectId, weeks, week, act) {
  const pj = projectById.value.get(projectId); const pr = productById.value.get(product);
  const a = pj?.plans.find((p) => p.weeks === weeks)?.plan[week]?.activities[act];
  return { prodShort: pr?.short || '', logo: pj?.logo || '', sdg: pj?.sdg || '', single: !!pj?.single, aim: a?.aim || '', objectives: a?.objectives || '', link: a?.link || '' };
}
const projColorOf = (e) => (projectById.value.get(e.projectId) && productById.value.get(e.product) ? projectColor(projectById.value.get(e.projectId), prodColor(e.product)) : (e.color && e.color !== '#ffffff' ? e.color : projectColor(projectById.value.get(e.projectId) || { sdg: e.sdg || '' }, prodColor(e.product))));
// an activity card: that week's activity as the project has it now, if it's still the same activity; otherwise as it was when connected
const liveAct = (e) => { const a = weeksOf(e)[e.week]?.activities[e.act]; return a && (!e.actText || a.text === e.actText) ? a : null; };
const actOf = (e) => liveAct(e) || (e.actText ? { text: e.actText, aim: e.aim || '', objectives: e.objectives || '', link: e.link || '' } : null);
const weekTitleOf = (e) => (liveAct(e) ? weeksOf(e)[e.week]?.title : '') || e.weekTitle;
const logoOf = (e) => ({ logo: projOf(e)?.logo || e.logo || '', sdg: projOf(e)?.sdg || e.sdg || '', single: projOf(e) ? !!projOf(e).single : !!e.single });
// keep the copies up to date while the project is there (after editing project details, and when a board is opened for editing)
function refreshSnaps() { let n = 0; for (const c of props.board.elements.filter(isAct)) { if (!projOf(c) || !liveAct(c)) continue; const s2 = snapOf(c.product, c.projectId, c.weeks, c.week, c.act); for (const k of Object.keys(s2)) if (s2[k] && c[k] !== s2[k]) { c[k] = s2[k]; n++; } } return n; }
const isAct = (e) => e.type === 'project' && Number.isInteger(e.act);
// project cards: the project as everyone has it (live), with this card's choice of plan
const projOf = (e) => projectById.value.get(e.projectId);
const weekOpts = (e) => [...new Set([4, 6, 8, e.weeks, ...(projOf(e)?.plans || []).filter((p) => p.plan.length).map((p) => p.weeks)])].filter(Boolean).sort((a, b) => a - b);
const weeksOf = (e) => projOf(e)?.plans.find((p) => p.weeks === e.weeks)?.plan || [];
const prodLabel = (e) => `${productById.value.get(e.product)?.short || e.prodShort || '?'}: ${projOf(e)?.name || e.name || 'Project'}`;
const editProject = ref(null);
function onProjectSaved() { editProject.value = null; nextTick(() => { refreshSnaps(); for (const c of props.board.elements.filter(isAct)) fitHeight(c); restackActs(); commit(); }); }
function setWeeks(e, w) { e.weeks = Number(w); commit(); }
// hover offers (like Lucidchart): "+" on each side of an idea or program adds a joined idea there; programs also offer a project
const hoverId = ref(''); let hoverT = 0, switchT = 0; const preview = ref(null); const previewSide = ref('');
const OFFER_TYPES = ['shape', 'sticky', 'program', 'project', 'text'];
const CONNECT_TYPES = ['program', 'shape', 'sticky'];
// moving from one card toward its buttons often crosses the card next to it: wait a moment before switching to that one
function hoverIn(e) {
  if (!props.editable || drag || follow || editingId.value || tool.value !== 'select' || !OFFER_TYPES.includes(e.type)) return;
  clearTimeout(hoverT); clearTimeout(switchT);
  if (hoverId.value && hoverId.value !== e.id) { switchT = setTimeout(() => { hoverId.value = e.id; preview.value = null; previewSide.value = ''; }, 450); return; }
  hoverId.value = e.id;
}
function hoverOut() { clearTimeout(hoverT); clearTimeout(switchT); hoverT = setTimeout(() => { hoverId.value = ''; preview.value = null; previewSide.value = ''; }, 260); }
function hoverKeep() { clearTimeout(hoverT); clearTimeout(switchT); }
const edgePt = (p, side) => anchorPt(p, side);
const hovered = computed(() => (hoverId.value && !editingId.value ? byId.value.get(hoverId.value) : null));
const IDEA = { w: 190, h: 64 };
function ideaSpot(p, side) {
  const gap = side === 'r' || side === 'l' ? 64 : 50; const { w, h } = IDEA;
  let x = side === 'r' ? p.x + p.w + gap : side === 'l' ? p.x - gap - w : p.x + p.w / 2 - w / 2;
  let y = side === 'b' ? p.y + p.h + gap : side === 't' ? p.y - gap - h : p.y + p.h / 2 - h / 2;
  const busy = () => els.value.some((o) => o.type !== 'arrow' && o.type !== 'frame' && o.id !== p.id && o.x < x + w + 10 && o.x + o.w + 10 > x && o.y < y + h + 10 && o.y + o.h + 10 > y);
  const y0 = y, x0 = x; // nearest free spot: alternately one step further and one step back along the side
  for (let i = 1; i < 40 && busy(); i++) { const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1); if (side === 'r' || side === 'l') y = y0 + k * (h + 18); else x = x0 + k * (w + 18); }
  return { x: Math.round(x), y: Math.round(y), ...IDEA };
}
function offerDot(p, side) { const c = { r: [p.x + p.w + 22, p.y + p.h / 2], l: [p.x - 22, p.y + p.h / 2], b: [p.x + p.w / 2, p.y + p.h + 22], t: [p.x + p.w / 2, p.y - 22] }[side]; return { x: c[0], y: c[1] }; }
function addIdeaAt(p, side) {
  const at = ideaSpot(p, side); const opp = { r: 'l', l: 'r', t: 'b', b: 't' }[side];
  const base = p.type === 'shape' ? p.color : '#ede7ff';
  const c = { id: newId(), type: 'shape', shape: 'round', ...at, z: topZ(), color: base === '#ede7ff' ? '#f5f2ff' : base, text: '', style: { ...DEFAULT_STYLE, size: 16, align: 'center' } };
  const a = { id: newId(), type: 'arrow', x: 0, y: 0, w: 20, h: 20, z: topZ() + 1, color: '#9e8fd6', text: '', style: { ...DEFAULT_STYLE }, from: p.id, to: c.id, fromA: side, toA: opp, x1: 0, y1: 0, x2: 0, y2: 0, head: 'none', dashed: false, curve: false, elbow: true, width: 2 };
  props.board.elements.push(c, a); hoverId.value = ''; preview.value = null; previewSide.value = ''; sel.value = new Set([c.id]); commit();
  startEdit(props.board.elements[props.board.elements.length - 2]);
}
function dropLink(e, id) { e.links = (e.links || []).filter((l) => l.id !== id); commit(); }
const prodColor = (id) => productById.value.get(id)?.color || '#607d8b';
function pickProgImage(e) { progTarget = e; progFile.value.click(); }
// double-click: on a program's picture, zoom/move it (or add one); on a link while viewing, open it; otherwise write in it
function onElDbl(ev, e) {
  const under = document.elementFromPoint(ev.clientX, ev.clientY);
  if (props.editable && e.type === 'program' && under?.closest('.prog-img') && !under.closest('.prog-adjust')) { if (e.img) adjustId.value = e.id; else pickProgImage(e); return; }
  if (e.type === 'link' && !props.editable) open(e.url); else startEdit(e);
}
// a program's picture: double-click it to zoom in and drag it into place (or choose another)
const adjustId = ref('');
const imgStyle = (e) => { const x = e.imgX ?? 50, y = e.imgY ?? 50; return { objectPosition: `${x}% ${y}%`, transform: `scale(${e.imgZoom || 1})`, transformOrigin: `${x}% ${y}%` }; };
function panStart(ev, e) {
  ev.stopPropagation(); ev.preventDefault(); const box = ev.currentTarget.getBoundingClientRect(); const x0 = e.imgX ?? 50, y0 = e.imgY ?? 50, sx = ev.clientX, sy = ev.clientY;
  const move = (m) => { const z = e.imgZoom || 1; e.imgX = Math.max(0, Math.min(100, Math.round(x0 - (m.clientX - sx) / box.width * 100 * 1.6 / z))); e.imgY = Math.max(0, Math.min(100, Math.round(y0 - (m.clientY - sy) / box.height * 100 * 1.6 / z))); };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); commit(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}
// the picture's height: drag the handle at its bottom edge; the card grows or shrinks with it
function sizeStart(ev, e) {
  const box = ev.currentTarget.parentElement.getBoundingClientRect();
  const h0 = e.imgH || 140; const scale = box.height / h0; const sy = ev.clientY; const card0 = e.h;
  const move = (m) => {
    const h = Math.max(60, Math.min(500, Math.round(h0 + (m.clientY - sy) / scale)));
    e.imgH = h; e.h = Math.max(120, Math.round(card0 + (h - h0)));
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); commit(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}
function onProgFile(ev) { const f = ev.target.files[0]; if (f && progTarget) uploadTo(progTarget, f); ev.target.value = ''; }
// mind map: a new idea branching from the selected one, joined by a curved line
function addIdea() {
  const p = one.value; if (!p || p.type === 'arrow') return;
  const kids = els.value.filter((a) => a.type === 'arrow' && a.from === p.id && (a.curve || a.elbow)).map((a) => byId.value.get(a.to)).filter(Boolean);
  const h = 64, gap = 22;
  const y = kids.length ? Math.max(...kids.map((k) => k.y + k.h)) + gap : p.y + p.h / 2 - h / 2;
  const x = kids.length ? kids[0].x : p.x + p.w + 110;
  const c = { id: newId(), type: 'shape', shape: 'round', x: Math.round(x), y: Math.round(y), w: 190, h, z: topZ(), color: p.color === '#ede7ff' ? '#f5f2ff' : p.color, text: '',
    style: { ...DEFAULT_STYLE, size: 16, align: 'center' } };
  const a = { id: newId(), type: 'arrow', x: 0, y: 0, w: 20, h: 20, z: topZ() + 1, color: '#9e8fd6', text: '', style: { ...DEFAULT_STYLE }, from: p.id, to: c.id, x1: 0, y1: 0, x2: 0, y2: 0, head: 'none', dashed: false, curve: false, elbow: true, width: 2 };
  props.board.elements.push(c, a); sel.value = new Set([c.id]); commit(); startEdit(c);
}
// tables: rows and columns
function tableRow(d) { const t = one.value; if (t?.type !== 'table') return; const cols = t.rows[0]?.length || 1; if (d > 0) t.rows.push(Array(cols).fill('')); else if (t.rows.length > 1) t.rows.pop(); t.h = Math.max(40, t.h + d * 34); commit(); }
function tableCol(d) { const t = one.value; if (t?.type !== 'table') return; if (d > 0) t.rows.forEach((r) => r.push('')); else if ((t.rows[0]?.length || 0) > 1) t.rows.forEach((r) => r.pop()); t.w = Math.max(80, t.w + d * 120); commit(); }
function tableFromHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'); const tb = doc.querySelector('table'); if (!tb) return null;
  const rows = [...tb.rows].slice(0, 40).map((r) => [...r.cells].slice(0, 12).map((c) => c.textContent.replace(/\s+/g, ' ').trim()));
  const cols = Math.max(...rows.map((r) => r.length)); if (!rows.length || !cols) return null;
  return rows.map((r) => [...r, ...Array(cols - r.length).fill('')]);
}

/* ---------- picture of the whole board (PNG) ---------- */
const exporting = ref(false);
async function exportPng() {
  if (!els.value.length) return;
  exporting.value = true; msg.value = 'Making the picture…';
  const keep = sel.value; sel.value = new Set(); stopEdit(); await nextTick(); // no selection outlines in the picture
  try {
    const fams = new Set(els.value.map((e) => FONTS.find((f) => f.id === e.style?.font)?.css.match(/'([^']+)'/)?.[1]).filter(Boolean));
    const fontEmbedCSS = fams.size ? await mrFontCss(fams) : '';
    const pts = els.value.filter((e) => e.type !== 'arrow');
    for (const { g } of arrows.value) pts.push({ x: Math.min(g.A.x, g.B.x), y: Math.min(g.A.y, g.B.y), w: Math.abs(g.A.x - g.B.x), h: Math.abs(g.A.y - g.B.y) });
    const x0 = Math.min(...pts.map((e) => e.x)) - 40, y0 = Math.min(...pts.map((e) => e.y)) - 40;
    const x1 = Math.max(...pts.map((e) => e.x + e.w)) + 40, y1 = Math.max(...pts.map((e) => e.y + e.h)) + 40;
    const w = Math.round(x1 - x0), h = Math.round(y1 - y0); const ratio = Math.min(2, 8000 / Math.max(w, h));
    const node = vp.value.querySelector('.mrc-world');
    const url = await toPng(node, { width: w, height: h, pixelRatio: ratio, backgroundColor: '#ffffff', cacheBust: false, ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
      imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
      style: { transform: `translate(${-x0}px, ${-y0}px)`, left: '0', top: '0' },
      filter: (n) => !(n.classList && (n.classList.contains('prog-add') || n.classList.contains('mrc-handle') || n.classList.contains('arrow-end'))) });
    const a = Object.assign(document.createElement('a'), { href: url, download: `${(props.name || 'Market Research').replace(/[^\w .-]+/g, '')} board.png` });
    document.body.appendChild(a); a.click(); a.remove(); msg.value = '';
  } catch (e) { msg.value = `Couldn’t make the picture: ${e.message || e}`; } finally { exporting.value = false; sel.value = keep; }
}

// "+ Add new program": next to the right-most program card; its frame grows to fit
const lastProgram = computed(() => [...els.value].reverse().find((e) => e.type === 'program') || null); // the newest program card
// where "+ Add new program" sits: next to the newest program, or where someone dragged it
const ghost = computed(() => { const l = lastProgram.value; if (!l) return null; const at = props.board.addAt; return { x: at ? at.x : l.x + l.w + 24, y: at ? at.y : l.y, w: l.w, h: 330 }; });
function addProgramNext() {
  const g = ghost.value; if (!g) return;
  const frame = els.value.filter((f) => f.type === 'frame' && g.x + 10 >= f.x && g.y + 10 >= f.y && g.x <= f.x + f.w && g.y <= f.y + f.h).sort((p, q) => q.z - p.z)[0];
  const pr = { ...newProgram(Math.round(g.x), Math.round(g.y)), z: topZ() };
  props.board.elements.push(pr); delete props.board.addAt;
  if (frame) { // the card it sits on grows to hold it
    if (pr.x + pr.w + 28 > frame.x + frame.w) frame.w = pr.x + pr.w + 28 - frame.x;
    if (pr.y + pr.h + 28 > frame.y + frame.h) frame.h = pr.y + pr.h + 28 - frame.y;
  }
  sel.value = new Set([pr.id]); commit(); startEdit(pr);
}
function setColor(c) { for (const e of chosen.value) e.color = c; commit(); }
function bump(d) { for (const e of chosen.value) e.style.size = Math.min(120, Math.max(8, e.style.size + d)); commit(); }
const palette = computed(() => (chosen.value.every((e) => e.type === 'arrow') ? ['#5f6368', '#1d1f24', '#2f6fe4', '#43a047', '#e53935', '#fb8c00', '#8e24aa', '#9e8fd6']
  : chosen.value.every((e) => e.type === 'sticky') ? STICKY_COLORS
  : chosen.value.every((e) => e.type === 'program') ? ['#e7e9ed', '#d9d9d9', '#eceff1', '#e3f2fd', '#e8f5e9', '#fff3e0', '#fce4ec', '#ede7f6', '#ffffff']
  : chosen.value.some((e) => e.type === 'frame') ? ['#ffffff', '#f5f3ff', '#eef5ff', '#effaf1', '#fff7ec', '#fdf0f4', '#eceff1', 'transparent'] : SHAPE_COLORS));
const TEXT_COLORS = ['#1d1f24', '#5f6368', '#c62828', '#ef6c00', '#2e7d32', '#1565c0', '#6a1b9a', '#ffffff'];
function toFront() { let z = topZ(); for (const e of chosen.value) { e.z = z++; if (e.type === 'arrow') e.front = true; } commit(); }
function toBack() { let z = lowZ() - chosen.value.length; for (const e of chosen.value) { if (e.type === 'arrow') { e.front = false; continue; } e.z = z++; } commit(); }
function remove() {
  if (!chosen.value.length) return;
  const gone = new Set(sel.value);
  props.board.elements.splice(0, props.board.elements.length, ...els.value.filter((e) => !gone.has(e.id) && !(e.type === 'arrow' && (gone.has(e.from) || gone.has(e.to)))));
  sel.value = new Set(); commit();
}
function duplicate(list = chosen.value, dx = 24, dy = 24) {
  const z = topZ(); const copies = list.map((e, i) => ({ ...JSON.parse(JSON.stringify(e)), id: newId(), x: e.x + dx, y: e.y + dy, z: e.type === 'frame' ? lowZ() - i : z + i }));
  props.board.elements.push(...copies); sel.value = new Set(copies.map((c) => c.id)); commit();
}

/* ---------- keyboard, copy / paste, drop ---------- */
const MARK = 'erbd-mr-elements:';
let clip = null;
const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
function onKey(e) {
  if (typing(e.target)) { if (e.key === 'Escape' && editingId.value) { e.preventDefault(); stopEdit(); } return; }
  if (e.key === 'Escape' && follow) { e.preventDefault(); cancelFollow(); return; }
  if (e.key === ' ') { e.preventDefault(); spaceHeld.value = true; return; } // hold Space and drag to pan
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (!props.editable) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && chosen.value.length) { e.preventDefault(); remove(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
  else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); sel.value = new Set(els.value.map((x) => x.id)); }
  else if (e.key === 'Escape') { if (editingId.value) stopEdit(); sel.value = new Set(); tool.value = 'select'; linkBox.value = null; }
  else if (e.key === 'Enter' && one.value) { e.preventDefault(); startEdit(one.value); }
  else if (e.key === 'Tab' && one.value && one.value.type !== 'arrow') { e.preventDefault(); addIdea(); }
  else if (e.key.startsWith('Arrow') && chosen.value.length) {
    e.preventDefault(); const d = e.shiftKey ? 10 : 1;
    for (const x of chosen.value) { if (e.key === 'ArrowLeft') x.x -= d; if (e.key === 'ArrowRight') x.x += d; if (e.key === 'ArrowUp') x.y -= d; if (e.key === 'ArrowDown') x.y += d; }
    commit();
  }
}
function onKeyUp(e) { if (e.key === ' ') spaceHeld.value = false; }
function onCopy(e) {
  if (typing(e.target) || !chosen.value.length) return;
  clip = JSON.parse(JSON.stringify(chosen.value));
  e.clipboardData.setData('text/plain', MARK + JSON.stringify(clip)); e.preventDefault();
}
function onCut(e) { if (typing(e.target) || !props.editable || !chosen.value.length) return; onCopy(e); remove(); }
async function onPaste(e) {
  if (typing(e.target) || !props.editable) return;
  const dt = e.clipboardData; const at = centre();
  const files = [...dt.files].filter((f) => f.type.startsWith('image/'));
  const text = dt.getData('text/plain'); const html = dt.getData('text/html');
  e.preventDefault();
  if (text.startsWith(MARK)) {
    let list = []; try { list = cleanBoard({ elements: JSON.parse(text.slice(MARK.length)) }).elements; } catch { /* not ours */ }
    if (list.length) { const x0 = Math.min(...list.map((x) => x.x)), y0 = Math.min(...list.map((x) => x.y)); duplicate(list, at.x - x0 - 100, at.y - y0 - 80); }
    return;
  }
  if (files.length) { if (one.value?.type === 'program') { await uploadTo(one.value, files[0]); return; } for (const f of files) await addImageFile(f, at); return; }
  const rows = /<table/i.test(html) ? tableFromHtml(html) : null;
  if (rows) { const cols = rows[0].length; add('table', at, { rows, w: Math.min(1200, cols * 140), h: rows.length * 34 + 4 }); editingId.value = ''; commit(); return; }
  const img = (html.match(/<img[^>]+src=["'](https:\/\/[^"']+)["']/i) || [])[1];
  if (img && !text.trim()) { add('image', at, { src: img, w: 360, h: 260 }); return; }
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) { if (/\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(t)) add('image', at, { src: t, w: 360, h: 260 }); else await addLink(t, at); return; }
  if (t) {
    const e2 = add('text', at, { text: t.slice(0, 20000), w: Math.min(520, Math.max(220, t.length * 4)), h: Math.min(600, 40 + Math.ceil(t.length / 40) * 24) });
    editingId.value = ''; sel.value = new Set([e2.id]); commit();
  }
}
function onDrop(e) {
  e.preventDefault(); if (!props.editable) return;
  const at = toWorld(e.clientX, e.clientY);
  const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  const prog = els.value.find((x) => x.type === 'program' && at.x >= x.x && at.x <= x.x + x.w && at.y >= x.y && at.y <= x.y + x.h);
  if (files.length && prog) { uploadTo(prog, files[0]); return; }
  if (files.length) { files.forEach((f, i) => addImageFile(f, { x: at.x + i * 30, y: at.y + i * 30 })); return; }
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n')[0].trim();
  if (/^https?:\/\//.test(url)) { if (/\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(url)) add('image', at, { src: url, w: 360, h: 260 }); else addLink(url, at); }
}
onMounted(() => { loadProducts(); loadProjects(); document.addEventListener('paste', onPaste); document.addEventListener('copy', onCopy); document.addEventListener('cut', onCut); nextTick(fitAll); });
onBeforeUnmount(() => { document.removeEventListener('paste', onPaste); document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCut); });
watch(() => props.editable, (on) => { if (!on) { stopEdit(); sel.value = new Set(); tool.value = 'select'; endMenu.value = null; adjustId.value = ''; } else if (refreshSnaps()) commit(); });
watch(sel, () => { pop.value = ''; });

const sorted = computed(() => els.value.filter((e) => e.type !== 'arrow').sort((a, b) => a.z - b.z));
const textStyle = (e) => ({ fontFamily: fontCss(e.style.font), fontSize: `${e.style.size}px`, fontWeight: e.style.bold ? 700 : 400, fontStyle: e.style.italic ? 'italic' : 'normal',
  textDecoration: e.style.underline ? 'underline' : 'none', letterSpacing: `${e.style.letter || 0}px`, textAlign: e.style.align, lineHeight: e.style.line, color: e.style.color });
const lines = (t) => String(t || '').split('\n');
const boxStyle = (e) => ({ transform: `translate(${e.x}px, ${e.y}px)`, width: `${e.w}px`, ...(e.type === 'program' || isAct(e) ? { minHeight: `${e.h}px` } : { height: `${e.h}px` }), zIndex: e.z + 2000,
  ...(['sticky', 'shape', 'frame', 'program'].includes(e.type) ? { background: e.color } : {}) });
const open = (url) => { if (url) window.open(url, '_blank', 'noopener'); };
const TOOLS = [['select', 'Select and move', 'M5 3l14 8-6 2-2 6z'], ['sticky', 'Sticky note', 'M5 4h14v11l-5 5H5zM14 20v-5h5'], ['text', 'Text', 'M5 6V4h14v2M12 4v16M9 20h6'],
  ['shape', 'Shape', 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'], ['frame', 'Card (holds what you put in it)', 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 9h16'], ['program', 'Program card', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM6 6h12v6H6zM6 15h8M6 18h5'],
  ['arrow', 'Arrow (drag from one thing to another)', 'M4 20L19 5M11 5h8v8'], ['mind', 'Mind map (then Tab adds an idea)', 'M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0M15 12h3M18 12l2-5M18 12l2 5M6 12H3M9.9 10.3 7 7M9.9 13.7 7 17'],
  ['table', 'Table (or paste one from Sheets / Docs)', 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14']];
</script>

<template>
  <div class="mrc" :class="{ editable }">
    <div v-if="editable" class="mrc-tools" id="mrTools">
      <button v-for="[id, label, d] in TOOLS" :key="id" type="button" class="mrc-tool" :class="{ on: tool === id }" :title="label" :aria-label="label" :data-tool="id" @click="pickTool(id)">
        <svg viewBox="0 0 24 24" width="18" height="18"><path :d="d" /></svg></button>
      <button type="button" class="mrc-tool" title="Picture (or paste / drop one)" aria-label="Picture" data-tool="image" @click="fileIn.click()">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 5h18v14H3zM8.5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM21 16l-5-5-9 8" /></svg></button>
      <button type="button" class="mrc-tool" :class="{ on: !!linkBox }" title="Link card (website, Instagram post…)" aria-label="Link card" data-tool="link" @click="linkBox = linkBox ? null : { url: '', slide: '' }">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg></button>
      <input ref="fileIn" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden id="mrImageFile" @change="onFile">
      <input ref="progFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden id="mrProgFile" @change="onProgFile">
      <div v-if="chosen.length" class="mrc-style" id="mrStyleBar">
        <template v-if="hasText">
          <select :value="st.font" title="Font" id="mrFont" class="mrc-font" @change="setStyle('font', $event.target.value)"><option v-for="f in FONTS" :key="f.id" :value="f.id">{{ f.label }}</option></select>
          <span class="mrc-sizebox"><button type="button" title="Smaller" id="mrSmaller" @click="bump(-1)">−</button>
            <input :value="st.size" type="number" min="6" max="200" id="mrSize" aria-label="Font size" @change="setSize($event.target.value)" @keydown.enter="$event.target.blur()">
            <button type="button" title="Bigger" id="mrBigger" @click="bump(1)">+</button></span>
          <span class="mrc-popwrap"><button type="button" class="mrc-ico mrc-color" title="Text colour" id="mrColor" @click="togglePop('color')"><b>A</b><i :style="{ background: st.color }" /></button>
            <div v-if="pop === 'color'" class="mrc-pop"><button v-for="c in TEXT_COLORS" :key="c" type="button" class="sw" :style="{ background: c }" :aria-label="`Text ${c}`" @click="setStyle('color', c)" />
              <input type="color" :value="st.color" title="Any colour" @change="setStyle('color', $event.target.value)"></div></span>
          <button type="button" class="mrc-ico" :class="{ on: st.bold }" title="Bold" id="mrBold" @click="setStyle('bold', !st.bold)"><b>B</b></button>
          <button type="button" class="mrc-ico" :class="{ on: st.italic }" title="Italic" id="mrItalic" @click="setStyle('italic', !st.italic)"><i style="font-family: serif">I</i></button>
          <button type="button" class="mrc-ico" :class="{ on: st.underline }" title="Underline" id="mrUnderline" @click="setStyle('underline', !st.underline)"><u>U</u></button>
          <button type="button" class="mrc-ico" :title="`Align ${st.align}`" id="mrAlign" @click="nextAlign"><svg viewBox="0 0 24 24" width="18" height="18"><path :d="ALIGN_ICON[st.align]" /></svg></button>
          <span class="mrc-popwrap mrc-split"><button type="button" class="mrc-ico" :class="{ on: st.list !== 'none' }" title="Bullet points" id="mrList" @click="toggleList"><svg viewBox="0 0 24 24" width="18" height="18"><path :d="LIST_ICON[st.list === 'number' ? 'number' : 'bullet']" /></svg></button>
            <button type="button" class="mrc-caret" title="List style" id="mrListMenu" @click="togglePop('list')">▾</button>
            <div v-if="pop === 'list'" class="mrc-pop mrc-menu"><button type="button" :class="{ on: st.list === 'none' }" @click="setStyle('list', 'none'); pop = ''">No list</button>
              <button type="button" :class="{ on: st.list === 'bullet' }" data-list="bullet" @click="setStyle('list', 'bullet'); pop = ''">• Bullet points</button>
              <button type="button" :class="{ on: st.list === 'number' }" data-list="number" @click="setStyle('list', 'number'); pop = ''">1. Numbers</button></div></span>
          <span class="mrc-popwrap"><button type="button" class="mrc-ico" title="Spacing" id="mrSpacing" @click="togglePop('spacing')"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5h12M8 12h12M8 19h12M4 4v16M2.5 6.5 4 4l1.5 2.5M2.5 17.5 4 20l1.5-2.5" /></svg></button>
            <div v-if="pop === 'spacing'" class="mrc-pop mrc-sliders"><label>Line spacing <b>{{ st.line }}</b><input type="range" min="0.8" max="3" step="0.1" :value="st.line" id="mrLine" @change="setStyle('line', Number($event.target.value))"></label>
              <label>Letter spacing <b>{{ st.letter || 0 }}</b><input type="range" min="-3" max="20" step="0.5" :value="st.letter || 0" id="mrLetter" @change="setStyle('letter', Number($event.target.value))"></label></div></span>
        </template>
        <span v-if="chosen.some((e) => ['sticky', 'shape', 'frame', 'program', 'arrow', 'table'].includes(e.type))" class="mrc-popwrap">
          <button type="button" class="mrc-ico" :title="chosen[0].type === 'arrow' ? 'Line colour' : 'Fill colour'" id="mrFill" @click="togglePop('fill')"><span class="sw cur" :class="{ none: chosen[0].color === 'transparent' }" :style="{ background: chosen[0].color === 'transparent' ? '' : chosen[0].color }" /></button>
          <div v-if="pop === 'fill'" class="mrc-pop"><button v-for="c in palette" :key="c" type="button" class="sw" :class="{ none: c === 'transparent' }" :style="{ background: c === 'transparent' ? '' : c }" :aria-label="`Fill ${c}`" :data-color="c" @click="setColor(c)" />
            <input type="color" :value="chosen[0].color === 'transparent' ? '#ffffff' : chosen[0].color" title="Any colour" @change="setColor($event.target.value)"></div></span>
        <button v-if="one?.type === 'shape'" type="button" class="mrc-ico" title="Shape: square / rounded / oval" @click="one.shape = { rect: 'round', round: 'ellipse', ellipse: 'rect' }[one.shape]; commit()">
          <svg viewBox="0 0 24 24" width="18" height="18"><rect v-if="one.shape !== 'ellipse'" x="4" y="6" width="16" height="12" :rx="one.shape === 'round' ? 4 : 0" /><ellipse v-else cx="12" cy="12" rx="8" ry="6" /></svg></button>
        <label v-if="one?.type === 'link'" class="mrc-slide">Slide <input v-model="one.slide" maxlength="10" id="mrSlide" @change="commit"></label>
        <template v-if="one?.type === 'arrow'">
          <button type="button" class="mrc-ico" :title="`Arrowheads: ${one.head}`" id="mrHead" @click="one.head = { end: 'both', both: 'none', none: 'end' }[one.head]; commit()">
            <svg viewBox="0 0 24 24" width="18" height="18"><path :d="one.head === 'none' ? 'M4 12h16' : one.head === 'both' ? 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4' : 'M4 12h16M16 8l4 4-4 4'" /></svg></button>
          <span class="mrc-linegroup" role="group" aria-label="Line style">
            <button type="button" class="mrc-ico" :class="{ on: !one.curve && !one.elbow }" title="Straight" id="mrStraight" @click="one.curve = false; one.elbow = false; commit()"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 18L20 6" /></svg></button>
            <button type="button" class="mrc-ico" :class="{ on: one.elbow && !one.curve }" title="Right angles" id="mrElbow" @click="one.curve = false; one.elbow = true; commit()"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 18H10Q12 18 12 16V8Q12 6 14 6H20" /></svg></button>
            <button type="button" class="mrc-ico" :class="{ on: one.curve }" title="Curved" id="mrCurve" @click="one.curve = true; one.elbow = false; commit()"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 18C10 18 14 6 20 6" /></svg></button>
          </span>
          <button type="button" class="mrc-ico" :class="{ on: one.dashed }" title="Dashed" id="mrDashed" @click="one.dashed = !one.dashed; commit()"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 12h4M10 12h4M17 12h4" /></svg></button>
          <span class="mrc-sizebox"><button type="button" title="Thinner" @click="one.width = Math.max(1, one.width - 1); commit()">−</button><input :value="one.width" type="number" min="1" max="10" aria-label="Line thickness" @change="one.width = Math.min(10, Math.max(1, Number($event.target.value) || 2)); commit()"><button type="button" title="Thicker" id="mrThicker" @click="one.width = Math.min(10, one.width + 1); commit()">+</button></span>
        </template>
        <template v-if="one?.type === 'table'">
          <button type="button" class="mrc-txtbtn" title="Add a row" id="mrRowAdd" @click="tableRow(1)">+ Row</button><button type="button" class="mrc-txtbtn" title="Remove the last row" @click="tableRow(-1)">− Row</button>
          <button type="button" class="mrc-txtbtn" title="Add a column" id="mrColAdd" @click="tableCol(1)">+ Column</button><button type="button" class="mrc-txtbtn" title="Remove the last column" @click="tableCol(-1)">− Column</button>
        </template>
        <button v-if="one && !['arrow', 'table'].includes(one.type)" type="button" class="mrc-txtbtn" title="Add an idea branching from this one (Tab)" id="mrAddIdea" @click="addIdea">+ Idea</button>
        <span class="mrc-sep" />
        <button type="button" class="mrc-ico" title="Forward" aria-label="Forward" id="mrForward" @click="toFront"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15V4M8.5 7.5 12 4l3.5 3.5M5 14l7 4 7-4" /></svg></button>
        <button type="button" class="mrc-ico" title="Backward" aria-label="Backward" id="mrBackward" @click="toBack"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 9v11M8.5 16.5 12 20l3.5-3.5M5 10l7-4 7 4" /></svg></button>
        <button type="button" class="mrc-ico" title="Duplicate (Ctrl+D)" aria-label="Duplicate" id="mrDuplicate" @click="duplicate()"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 9h10v11H9zM5 15V4h10" /></svg></button>
        <button type="button" class="mrc-ico danger" title="Delete (Del)" aria-label="Delete" id="mrDelete" @click="remove"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
      </div>
    </div>
    <form v-if="linkBox" class="mrc-linkbox" id="mrLinkBox" @submit.prevent="submitLink">
      <input v-model="linkBox.url" id="mrLinkUrl" placeholder="https://… (a website, an Instagram post…)" autofocus>
      <input v-model="linkBox.slide" id="mrLinkSlide" placeholder="Slide no." size="7" maxlength="10">
      <button class="btn small" type="submit">Add</button>
    </form>

    <div ref="vp" class="mrc-vp" :class="[`tool-${tool}`, { 'space-pan': spaceHeld, 'can-box': editable && tool === 'select' }]" tabindex="0" id="mrViewport" :style="gridStyle"
      @pointerdown="onDown($event, null)" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @wheel="onWheel" @keydown="onKey" @keyup="onKeyUp" @blur="spaceHeld = false"
      @dragover.prevent @drop="onDrop">
      <div class="mrc-world" :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }">
        <div v-for="e in sorted" :key="e.id" class="mrc-el" :class="[`t-${e.type}`, e.type === 'shape' ? `s-${e.shape}` : '', { sel: sel.has(e.id), editing: editingId === e.id }]"
          :style="boxStyle(e)" :data-id="e.id" :data-type="e.type" @pointerenter="hoverIn(e)" @pointerleave="hoverOut" @pointerdown.stop="onDown($event, e)" @dblclick.stop="onElDbl($event, e)">
          <template v-if="['sticky', 'text', 'shape', 'frame'].includes(e.type)">
            <textarea v-if="editingId === e.id" ref="editBox" v-model="e.text" class="mrc-text mrc-input" :style="textStyle(e)" :placeholder="e.type === 'frame' ? 'Frame title' : 'Type…'" @blur="stopEdit" @pointerdown.stop />
            <div v-else class="mrc-text" :class="{ empty: !e.text }" :style="textStyle(e)">
              <component :is="e.style.list === 'number' ? 'ol' : 'ul'" v-if="e.text && e.style.list !== 'none' && e.type !== 'frame'" class="mrc-list"><li v-for="(l, i) in lines(e.text)" :key="i">{{ l }}</li></component>
              <template v-else>{{ e.text || (editable ? (e.type === 'frame' ? 'Card title' : 'Double-click to write') : '') }}</template></div>
          </template>
          <div v-else-if="e.type === 'program'" class="prog">
            <div class="prog-img" :class="{ empty: !e.img, adjusting: adjustId === e.id }" :style="e.imgH ? { height: `${e.imgH}px` } : null" @dblclick.stop="editable && (e.img ? (adjustId = e.id) : pickProgImage(e))"
              @pointerdown="adjustId === e.id && panStart($event, e)">
              <img v-if="e.img" :src="e.img" alt="" draggable="false" referrerpolicy="no-referrer" :style="imgStyle(e)">
              <span v-if="adjustId === e.id" class="prog-imgsize" :id="`progSize_${e.id}`" title="Drag up or down to resize the picture" @pointerdown.stop.prevent="sizeStart($event, e)" />
              <span v-else-if="editable" class="hint">Drop, paste or double-click to add a picture</span>
              </div>
              <div v-if="adjustId === e.id" class="prog-adjust" @pointerdown.stop @dblclick.stop>
                <span class="hint">Drag the picture to move it; drag the bar under it to resize</span>
                <label>Zoom <input type="range" min="1" max="4" step="0.05" :value="e.imgZoom || 1" :id="`progZoom_${e.id}`" @input="e.imgZoom = Number($event.target.value)" @change="commit()"></label>
                <button type="button" class="btn ghost small" @click="pickProgImage(e)">Choose another picture</button>
                <button type="button" class="btn small" :id="`progAdjDone_${e.id}`" @click="adjustId = ''; commit()">Done</button>
              </div>
            <template v-if="editingId === e.id">
              <input v-model="e.name" class="prog-name" placeholder="Program name" maxlength="200" @pointerdown.stop>
              <label v-for="[k, label] in PROGRAM_SHOWN" :key="k" class="prog-field" @pointerdown.stop><span>{{ label }}</span><textarea v-model="e.p[k]" rows="1" :placeholder="label" /></label>
              <button type="button" class="prog-pic" @pointerdown.stop @click="pickProgImage(e)">{{ e.img ? 'Change picture' : 'Add picture' }}</button>
              <div class="prog-links" @pointerdown.stop>
                <div v-for="l in e.links || []" :key="l.id" class="prog-link" :style="{ '--c': prodColor(l.product) }"><span class="prog-chip">{{ linkLabel(l, productById.get(l.product)) }}</span>
                  <button type="button" class="x" title="Remove this connection" @click="dropLink(e, l.id)">×</button></div>
                <button type="button" class="prog-connect" id="mrConnectBtn" @click="connectFor = e">+ Connect to AIESEC</button>
              </div>
            </template>
            <template v-else>
              <b class="prog-title">{{ e.name || (editable ? 'Program name' : 'Untitled program') }}</b>
              <div v-for="[k, label] in PROGRAM_SHOWN" :key="k" class="prog-line" :class="[{ empty: !e.p[k] }, `f-${k}`]">{{ e.p[k] || label.toLowerCase() }}</div>
              <div v-if="e.links?.length" class="prog-links">
                <div v-for="l in e.links" :key="l.id" class="prog-link" :style="{ '--c': prodColor(l.product) }" :data-product="l.product">
                  <span class="prog-chip">{{ linkLabel(l, productById.get(l.product)) }}</span>
                  <div v-if="l.activity" class="prog-act">{{ l.activity }}</div>
                  <div class="prog-note">{{ l.note }}</div></div>
              </div>
            </template>
          </div>
          <div v-else-if="isAct(e)" class="ac" :style="{ '--c': projColorOf(e) }">
            <div class="ac-head" :class="{ 'has-wide': logoOf(e).single }"><b class="ac-title">{{ prodLabel(e) }}</b>
              <span class="ac-logos"><img v-if="logoOf(e).logo" :src="logoOf(e).logo" alt="" :class="{ wide: logoOf(e).single }"><img v-if="sdgGoal(logoOf(e).sdg)" :src="`/sdg/${sdgGoal(logoOf(e).sdg)}.png`" :alt="`SDG ${sdgGoal(logoOf(e).sdg)}`"></span></div>
            <div class="ac-week">{{ weekTitleOf(e) }}</div>
            <div class="ac-name">{{ actOf(e)?.text }}</div>
            <div v-if="actOf(e)?.aim" class="ac-aim">aiming to {{ actOf(e).aim.replace(/^(to|aiming to)\s+/i, '') }}</div>
            <div v-if="actOf(e)?.objectives" class="ac-obj"><b>objectives:</b><ul><li v-for="(o, k) in actOf(e).objectives.split(/\n+/).filter(Boolean)" :key="k">{{ o.replace(/^[-•]\s*/, '') }}</li></ul></div>
            <a v-if="actOf(e)?.link" :href="actOf(e).link" target="_blank" rel="noopener" class="ac-res" @pointerdown.stop>Resource ↗</a>
            <div v-if="e.note" class="ac-note"><b>how we’d work together</b>{{ e.note }}</div>
            <button v-if="editable" type="button" class="ac-edit" @pointerdown.stop @click="editConn = { id: e.id, note: e.note || '' }">{{ e.note ? 'Edit connection' : '+ Add how you’d work together' }}</button>
          </div>
          <div v-else-if="e.type === 'project'" class="pc" :style="{ '--c': projColorOf(e) }">
            <div class="pc-head"><b class="pc-title">{{ prodLabel(e) }}</b>
              <select class="pc-weeks" :value="e.weeks" :disabled="!editable" title="Plan" @pointerdown.stop @change="setWeeks(e, $event.target.value)"><option v-for="w in weekOpts(e)" :key="w" :value="w">{{ w }} weeks</option></select></div>
            <div class="pc-sub"><span v-if="e.note" class="pc-note">{{ e.note }}</span>
              <button v-if="projOf(e)" type="button" class="pc-edit" @pointerdown.stop @click="editProject = { project: projOf(e), weeks: e.weeks }">Edit project details</button></div>
            <div class="pc-body" @wheel.stop @pointerdown.stop="onDown($event, e)">
              <p v-if="!weeksOf(e).length" class="hint pc-empty">No {{ e.weeks }}-week plan yet. Use “Edit project details” to add the weeks and activities.</p>
              <div v-for="(w, i) in weeksOf(e)" :key="i" class="pc-week">
                <div class="pc-wtitle">{{ w.title }}</div>
                <div v-for="(a, j) in w.activities" :key="j" class="pc-act" tabindex="0">
                  <div class="pc-atext">{{ a.text }}</div>
                  <div class="pc-more">
                    <div v-if="a.aim"><b>Aim</b> {{ a.aim }}</div>
                    <div v-if="a.objectives"><b>Objectives</b><ul><li v-for="(o, k) in a.objectives.split(/\n+/).filter(Boolean)" :key="k">{{ o.replace(/^[-•]\s*/, '') }}</li></ul></div>
                    <a v-if="a.link" :href="a.link" target="_blank" rel="noopener" class="pc-res" @pointerdown.stop>Resource ↗</a>
                    <span v-if="!a.aim && !a.objectives && !a.link" class="hint">No details yet.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-else-if="e.type === 'table'" class="mrc-tablewrap" :style="textStyle(e)">
            <table class="mrc-table" :style="{ borderColor: e.color === '#ffffff' ? '' : e.color }">
              <tr v-for="(r, i) in e.rows" :key="i" :class="{ head: i === 0 }" :style="i === 0 && e.color !== '#ffffff' ? { background: e.color } : null">
                <td v-for="(c, j) in r" :key="j"><input v-if="editingId === e.id" v-model="e.rows[i][j]" @pointerdown.stop @keydown.enter.prevent="$event.target.closest('tr').nextElementSibling?.children[j]?.querySelector('input')?.focus()"><template v-else>{{ c }}</template></td>
              </tr>
            </table>
          </div>
          <img v-else-if="e.type === 'image'" :src="e.src" :alt="e.alt || ''" draggable="false" referrerpolicy="no-referrer" @dblclick.stop="open(e.link || e.src)">
          <div v-else-if="e.type === 'link'" class="mrc-link">
            <div v-if="e.img" class="mrc-link-img"><img :src="e.img" alt="" draggable="false" referrerpolicy="no-referrer"></div>
            <div class="mrc-link-body">
              <div class="mrc-link-site">{{ e.site }}<span v-if="e.slide" class="mrc-slide-badge">slide {{ e.slide }}</span></div>
              <b class="mrc-link-title">{{ e.title || e.url }}</b>
              <p v-if="e.desc" class="mrc-link-desc">{{ e.desc }}</p>
              <a :href="e.url" target="_blank" rel="noopener" class="mrc-link-open" @pointerdown.stop>Open ↗</a>
            </div>
          </div>
          <template v-if="editable && one && one.id === e.id && editingId !== e.id">
            <span v-for="c in ['tl', 'tr', 'bl', 'br']" :key="c" class="mrc-handle" :class="`h-${c}`" :data-corner="c" @pointerdown.stop="onDown($event, e, c)" />
          </template>
        </div>
        <svg v-for="layer in arrowLayers" :key="layer.key" class="mrc-arrows" :class="layer.key" width="1" height="1" overflow="visible" :style="{ zIndex: layer.z }">
          <g v-for="{ a, g } in layer.list" :key="a.id" class="mrc-arrow" :class="{ sel: sel.has(a.id) }" :data-id="a.id" @pointerdown.stop="onDown($event, a)">
            <path :d="g.d" class="hit" />
            <path v-if="sel.has(a.id)" :d="g.d" class="glow" :stroke-width="a.width + 6" />
            <path :d="g.d" fill="none" :stroke="a.color" :stroke-width="a.width" :stroke-dasharray="a.dashed ? `${a.width * 4} ${a.width * 3}` : null" stroke-linecap="round" />
            <path v-for="(h, i) in g.heads" :key="i" :d="h" :fill="a.color" :stroke="a.color" :stroke-width="1" stroke-linejoin="round" />
          </g>
        </svg>
        <!-- a selected arrow's end handles sit above everything -->
        <svg v-if="editable && chosen.length === 1 && arrows.some(({ a }) => sel.has(a.id))" class="mrc-arrows mrc-ends" width="1" height="1" overflow="visible">
          <template v-for="{ a, g } in arrows.filter(({ a }) => sel.has(a.id))" :key="a.id">
            <circle class="arrow-end" :cx="g.A.x" :cy="g.A.y" r="7" @pointerdown.stop="onArrowEnd($event, a, 'from')" />
            <circle class="arrow-end" :cx="g.B.x" :cy="g.B.y" r="7" @pointerdown.stop="onArrowEnd($event, a, 'to')" />
            <rect v-for="sg in g.segs" :key="sg.i" class="arrow-seg" :class="sg.dir" :data-arrow="a.id" :data-i="sg.i" :x="sg.x - (sg.dir === 'v' ? 5 : 16) / Math.max(view.k, 0.5)" :y="sg.y - (sg.dir === 'v' ? 16 : 5) / Math.max(view.k, 0.5)"
              :width="(sg.dir === 'v' ? 10 : 32) / Math.max(view.k, 0.5)" :height="(sg.dir === 'v' ? 32 : 10) / Math.max(view.k, 0.5)" :rx="5 / Math.max(view.k, 0.5)"
              @pointerdown.stop="onSeg($event, a, sg)" @dblclick.stop="resetSeg(a)"><title>Drag to move this part of the line (double-click puts the line back)</title></rect>
          </template>
        </svg>
        <svg v-if="editable && snap" class="mrc-arrows mrc-dots" width="1" height="1" overflow="visible">
          <circle v-for="k in ANCHORS" :key="k" :cx="anchorPt(snap.el, k).x" :cy="anchorPt(snap.el, k).y" :r="(snap.key === k ? 7 : 5) / Math.max(view.k, 0.4)" :class="{ on: snap.key === k }" />
        </svg>
        <button v-if="editable && ghost" type="button" class="prog-add" id="mrAddProgram" title="Click to add a program here, or drag to move this spot"
          :style="{ transform: `translate(${ghost.x}px, ${ghost.y}px)`, width: `${ghost.w}px`, height: `${ghost.h}px` }"
          @pointerdown.stop="onGhost">+ Add new program<span class="hint">drag to move</span></button>
        <div v-if="marquee" class="mrc-marquee" id="mrMarquee" :style="{ transform: `translate(${marquee.x}px, ${marquee.y}px)`, width: `${marquee.w}px`, height: `${marquee.h}px`, borderWidth: `${1.5 / view.k}px` }" />
        <svg v-if="editable && hovered && previewSide" class="mrc-arrows mrc-ghostline" width="1" height="1" overflow="visible">
          <path :d="`M${anchorPt(hovered, previewSide).x},${anchorPt(hovered, previewSide).y} L${clickEnd(hovered, previewSide).x},${clickEnd(hovered, previewSide).y}`" :stroke-width="2 / Math.max(view.k, 0.5)" />
          <circle :cx="clickEnd(hovered, previewSide).x" :cy="clickEnd(hovered, previewSide).y" :r="6 / Math.max(view.k, 0.5)" />
        </svg>
        <template v-if="editable && hovered">
          <!-- "+" on every side: click for a line (then a new idea or Connect to AIESEC program at its end), or drag it onto anything -->
          <div v-for="side in ['t', 'r', 'b', 'l']" :key="side" class="mrc-offers" :class="`o-${side}`"
            :style="{ transform: `translate(${edgePt(hovered, side).x}px, ${edgePt(hovered, side).y}px) scale(${1 / Math.max(view.k, 0.5)})` }"
            @pointerenter="hoverKeep" @pointerleave="hoverOut">
            <button type="button" class="mrc-offer" :class="`o-${side}`" :data-side="side" title="Click for a line (then add an idea or connect to an AIESEC program at its end), or drag it onto anything"
              @pointerenter="previewSide = side" @pointerleave="previewSide = ''" @pointerdown.stop="offerDown($event, hovered, side)">+</button>
          </div>
        </template>
        <div v-if="editable && endLine" class="mrc-endmenu" :class="`o-${endMenu.side}`" id="mrEndMenu"
          :style="{ transform: `translate(${endLine.g.B.x}px, ${endLine.g.B.y}px) scale(${1 / Math.max(view.k, 0.5)})` }" @pointerdown.stop>
          <div class="mrc-endmenu-in">
            <button type="button" class="mrc-offer-connect" id="mrEndIdea" @click.stop="endIdea">+ New idea</button>
            <button v-if="endSource && CONNECT_TYPES.includes(endSource.type)" type="button" class="mrc-offer-connect" id="mrOfferConnect" @click.stop="endConnect">+ Connect to AIESEC program</button>
            <button type="button" class="mrc-endmenu-x" title="Keep it as a line" aria-label="Keep it as a line" @click.stop="endMenu = null">×</button>
          </div>
        </div>
      </div>
      <p v-if="!els.length" class="mrc-empty">{{ editable ? 'Pick a tool at the top, or paste a picture, a link or text.' : 'Nothing on this board yet. Press Edit to start.' }}</p>
    </div>

    <Teleport to="body"><div v-if="editConn" class="cn-back" @pointerdown.self="editConn = null">
      <div class="cn-card ec-card" id="mrEditConn" role="dialog" aria-label="Edit connection">
        <div class="cn-head"><b>Edit connection</b><button type="button" class="icon-btn" aria-label="Close" @click="editConn = null">×</button></div>
        <label>How would they work together, and why does it fit?</label>
        <textarea v-model="editConn.note" id="ecNote" rows="4" maxlength="1000" placeholder="e.g. Their CSR team runs the week 3 workshops with our volunteers"></textarea>
        <div class="actions"><button type="button" class="btn" id="ecSave" @click="saveConn">Save</button><button type="button" class="btn ghost" @click="editConn = null">Cancel</button>
          <span class="spacer" /><button type="button" class="btn ghost danger" id="ecRemove" @click="removeConn">Remove this card</button></div>
      </div></div>
    <ConnectDialog v-if="connectFor" :program="connectFor" :user="user" @close="closeConnect" @add="addLink2" />
    <ProjectEditor v-if="editProject" :project="editProject.project" :weeks="editProject.weeks" :user="user" @close="editProject = null" @saved="onProjectSaved" /></Teleport>
    <div v-show="msg || status || $slots.status" class="mrc-foot-l" id="mrStatus"><span v-if="msg" class="mrc-msg">{{ msg }}</span><slot name="status">{{ status }}</slot></div>
    <div class="mrc-foot-r">
      <div class="mrc-zoom">
        <button type="button" title="Zoom out" aria-label="Zoom out" id="mrZoomOut" @click="zoomAt(1 / 1.3)">−</button>
        <button type="button" class="pct" title="Fit everything" id="mrFit" @click="fitAll">{{ Math.round(view.k * 100) }}%</button>
        <button type="button" title="Zoom in" aria-label="Zoom in" id="mrZoomIn" @click="zoomAt(1.3)">+</button>
        <button type="button" title="Download the board as a picture (PNG)" aria-label="Download PNG" id="mrExport" :disabled="exporting || !els.length" @click="exportPng"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg></button>
      </div>
      <div class="mrc-zoom">
        <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" id="mrUndo" :disabled="!editable || !undoStack.length" @click="undo"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg></button>
        <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" id="mrRedo" :disabled="!editable || !redoStack.length" @click="redo"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" /></svg></button>
      </div>
    </div>
  </div>
</template>

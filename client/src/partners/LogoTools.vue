<script setup>
// Logo tools (logo wall → Edit): drop a logo, take its background off and/or turn the whole logo white, then download
// the PNG. Everything happens in this browser; nothing is uploaded.
import { ref, watch } from 'vue';
const props = defineProps({ targets: { type: Array, default: () => [] } }); // [{ id, label }]: “Use as …” buttons
const emit = defineEmits(['use']);

const src = ref(null);        // the loaded image
const name = ref('logo');
const removeBg = ref(true);
const inside = ref(false);    // also clear background-coloured areas the edge can't reach (inside letters)
const tolerance = ref(40);
const white = ref(false);
const trim = ref(true);
const darkView = ref(false);
const out = ref('');          // result as a data URL
const outBlob = ref(null);
const err = ref('');
const over = ref(false);
let timer = null;

function take(file) {
  if (!file || !file.type.startsWith('image/')) { err.value = 'Drop a PNG or JPG image.'; return; }
  err.value = ''; name.value = file.name.replace(/\.[^.]+$/, '') || 'logo';
  const img = new Image();
  img.onload = () => { src.value = img; white.value = false; autoTol.value = null; run(); if (autoTol.value && autoTol.value !== tolerance.value) tolerance.value = autoTol.value; }; // start from what the logo suggests
  img.onerror = () => { err.value = 'That image couldn’t be read.'; };
  img.src = URL.createObjectURL(file);
}
const onDrop = (e) => { over.value = false; take([...(e.dataTransfer?.files || [])][0]); };
const onFile = (e) => { take(e.target.files?.[0]); e.target.value = ''; };

// the background colours: the most common colours around the edge (up to 3, e.g. a gradient or a shadowed corner),
// with how noisy they are (JPEG artefacts), or none if the edge is already see-through
function edgeColours(d, w, h) {
  const counts = new Map(); let clear = 0, total = 0; const px = [];
  const add = (x, y) => {
    const i = (y * w + x) * 4; total++;
    if (d[i + 3] < 30) { clear++; return; }
    px.push(i);
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    counts.set(k, (counts.get(k) || 0) + 1);
  };
  const st = Math.max(1, Math.floor(Math.min(w, h) / 600));
  for (let x = 0; x < w; x += st) { add(x, 0); add(x, 1); add(x, h - 1); add(x, h - 2); }
  for (let y = 0; y < h; y += st) { add(0, y); add(1, y); add(w - 1, y); add(w - 2, y); }
  if (clear > total * 0.6) return null;
  const top = [...counts].sort((a, b) => b[1] - a[1]).filter(([, n], idx) => idx === 0 || n > (total - clear) * 0.12).slice(0, 3);
  // the real average colour of each bucket, and how much it varies
  return top.map(([k]) => {
    let r = 0, g = 0, b = 0, n = 0; const m = [];
    for (const i of px) if ((((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)) === k) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; m.push(i); }
    const c = [r / n, g / n, b / n]; let v = 0;
    for (const i of m) v += (d[i] - c[0]) ** 2 + (d[i + 1] - c[1]) ** 2 + (d[i + 2] - c[2]) ** 2;
    return { c, noise: Math.sqrt(v / Math.max(1, n)) };
  });
}
// how different two colours look (weighted towards what the eye sees)
const cdist = (r, g, b, c) => { const rm = (r + c[0]) / 2, dr = r - c[0], dg = g - c[1], db = b - c[2]; return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3; };
const autoTol = ref(null); // the tolerance the image suggests (shown as a hint)

function run() {
  if (!src.value) return;
  const img = src.value;
  const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h), d = im.data;
  if (removeBg.value) {
    const bgs = edgeColours(d, w, h);
    if (bgs?.length) {
      autoTol.value = Math.round(Math.min(110, Math.max(18, Math.max(...bgs.map((b) => b.noise)) * 3 + 16)));
      const tol = tolerance.value, soft = tol * 1.7;
      const near = (i) => { let best = 1e9, bi = 0; for (let k = 0; k < bgs.length; k++) { const v = cdist(d[i], d[i + 1], d[i + 2], bgs[k].c); if (v < best) { best = v; bi = k; } } return [best, bgs[bi].c]; };
      const alphaFor = (dd) => (dd <= tol ? 0 : dd >= soft ? 1 : (dd - tol) / (soft - tol));
      const clear = new Uint8Array(w * h); // 1 = background reached
      const setA = (p, i, dd, bc) => {
        const a = alphaFor(dd); const a0 = d[i + 3] / 255;
        if (a < 1 && a > 0) { // take the background's tint out of soft edges, so no light halo shows on dark posters
          for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, Math.round((d[i + k] - (1 - a) * bc[k]) / a)));
        }
        d[i + 3] = Math.round(255 * a0 * a); if (a === 0) clear[p] = 1;
      };
      if (inside.value) {
        for (let p = 0, i = 0; p < w * h; p++, i += 4) { const [dd, bc] = near(i); if (dd < soft) setA(p, i, dd, bc); }
      } else { // flood from the edges; it also follows gentle gradients (each step compared with the pixel it came from)
        const seen = new Uint8Array(w * h), stack = [];
        const push = (p) => { if (!seen[p]) { seen[p] = 1; stack.push(p); } };
        for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
        const step = Math.max(6, tol * 0.35);
        while (stack.length) {
          const p = stack.pop(), i = p * 4; const [dd, bc] = near(i);
          if (dd >= soft * 1.6) continue;
          const x = p % w, y = (p - x) / w;
          // a pixel a bit outside the tolerance still counts if it's almost the same as a background neighbour (gradients)
          let grad = false;
          if (dd >= tol && dd < soft * 1.6) for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
            if (q >= 0 && clear[q]) { const j = q * 4; if (cdist(d[i], d[i + 1], d[i + 2], [d[j], d[j + 1], d[j + 2]]) < step) { grad = true; break; } }
          }
          if (grad) { d[i + 3] = 0; clear[p] = 1; } else { if (dd >= soft) continue; setA(p, i, dd, bc); }
          if (!clear[p]) continue; // a soft edge pixel: don't spread past it
          if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w);
        }
      }
      // specks: tiny leftover islands of background-ish colour (JPEG noise) get cleared
      const lab = new Int32Array(w * h).fill(-1); const minSize = Math.max(6, Math.round(w * h * 0.00004));
      for (let p0 = 0; p0 < w * h; p0++) {
        if (lab[p0] !== -1 || d[p0 * 4 + 3] < 10) continue;
        const comp = [p0]; lab[p0] = p0; let near1 = true;
        for (let k = 0; k < comp.length && comp.length <= minSize; k++) {
          const p = comp[k], x = p % w, y = (p - x) / w;
          for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && lab[q] === -1 && d[q * 4 + 3] >= 10) { lab[q] = p0; comp.push(q); }
        }
        if (comp.length <= minSize) { for (const p of comp) if (near(p * 4)[0] > soft * 1.4) near1 = false; if (near1) for (const p of comp) d[p * 4 + 3] = 0; }
      }
    }
  }
  if (white.value) for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; }
  ctx.putImageData(im, 0, 0);
  let res = cv;
  if (trim.value) { // cut the empty margins
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= x0 && (x0 > 0 || y0 > 0 || x1 < w - 1 || y1 < h - 1)) {
      res = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
      res.getContext('2d').drawImage(cv, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, x1 - x0 + 1, y1 - y0 + 1);
    }
  }
  out.value = res.toDataURL('image/png');
  res.toBlob((b) => { outBlob.value = b; }, 'image/png');
}
watch([removeBg, inside, white, trim], run);
watch(tolerance, () => { clearTimeout(timer); timer = setTimeout(run, 120); });
watch(white, (v) => { if (v) darkView.value = true; });

function download() {
  if (!outBlob.value) return;
  const suffix = [removeBg.value && 'no background', white.value && 'white'].filter(Boolean).join(', ');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(outBlob.value), download: `${name.value}${suffix ? ` (${suffix})` : ''}.png` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
</script>

<template>
  <div class="logo-tools" id="logoTools">
    <label class="lt-drop" :class="{ over, has: !!out, dark: darkView }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
      <img v-if="out" :src="out" alt="Result" id="ltResult">
      <span v-else class="lt-empty">Drop a logo here<br>or click to choose</span>
      <input type="file" accept="image/*" class="sr-only" id="ltFile" @change="onFile">
    </label>
    <div class="lt-body">
      <b>Background remover</b>
      <p class="hint">Take a logo’s background off, or make the whole logo white (text and shapes) for dark posters. Nothing is uploaded.</p>
      <div class="lt-opts">
        <label class="check"><input v-model="removeBg" type="checkbox" id="ltRemove"> Remove background</label>
        <label v-if="removeBg" class="check"><input v-model="inside" type="checkbox" id="ltInside"> Also inside letters</label>
        <label class="check"><input v-model="white" type="checkbox" id="ltWhite"> Make it all white</label>
        <label class="check"><input v-model="trim" type="checkbox"> Trim empty edges</label>
        <label class="check"><input v-model="darkView" type="checkbox"> See on dark</label>
      </div>
      <label v-if="removeBg" class="lt-range">How much colour counts as background <input v-model.number="tolerance" type="range" min="5" max="120" id="ltTol"><span>{{ tolerance }}</span>
        <button v-if="autoTol && autoTol !== tolerance" type="button" class="btn ghost small" id="ltAuto" :title="`This logo suggests ${autoTol}`" @click="tolerance = autoTol">Auto ({{ autoTol }})</button></label>
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="actions" style="margin:0">
        <button v-for="t in targets" :key="t.id" type="button" class="btn small" :data-use="t.id" :disabled="!outBlob" @click="emit('use', { variant: t.id, blob: outBlob })">Use as {{ t.label.toLowerCase() }}</button>
        <button type="button" class="btn ghost small" id="ltDownload" :disabled="!outBlob" @click="download">Download PNG</button>
      </div>
    </div>
  </div>
</template>

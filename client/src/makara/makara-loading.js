/*
  Makara loading set, adapted for ERBD Site (from makara-loading.js).
  Used: the page loader (sign-in, signing in, tab loads in `contained` mode) and the refresh buttons.
  Not used: the sliding pill (left out).
  ERBD changes: the year under "makara" is the `year` attribute (developers set it in Settings > Site logo;
  2026 keeps the traced lettering, any other year is set in Lato Bold in the same box), the page loader shows its slotted
  children as a status line under the logo, and colours follow the site's light/dark theme.

  <makara-page auto></makara-page>                                  page load
  <makara-refresh loading>Refresh</makara-refresh>                  refresh button
  <makara-refresh icon loading>Refresh</makara-refresh>             round, icon only
  <makara-pill options="Day 1, Day 2" value="Day 1" loading>        sliding pill

  Add the `loading` attribute (or set el.loading = true) while you wait; remove it when done.
  Everything is sized in em, so change font-size to scale a component.

  Theme with CSS variables on :root or on the element:
    --mk-yellow  --mk-ink  --mk-paper  --mk-font
*/
(() => {
// Shapes traced from the logo. Origin = centre of the disc.
const P = {
  top: 'M647-137l-65 2c-26 1-30-11-43-19l-34-26c-8-6-12-7-25-7l-191 1c-21 0-32 3-49 5l-352 48c-16 2-21 3-36 11l-67 32c-18 8-18 8-39 2-67-24-120-50-189-71-32-10-48-8-80 2-32 10-36 12-59 9l-61-10a663 663 0 0 1 1290 21z',
  bot: 'M-654 104l1011 210c32 8 48 4 70-17 25-23 32-29 32-55l0-67c0-24 4-27 25-27l62 0c55-1 65-12 81-26l28-26a663 663 0 0 1-1309 8z',
  arcLeft: 'M-570-43c11-81 29-160 70-231',
  arcMain: 'M-476-312c134-202 377-302 614-242 37 9 72 25 106 41 82 39 151 94 206 166 41 52 72 113 92 176 5 17 9 35 14 52',
  arcDash: 'M559-49c0-9 0-18 0-27',
  arcBase: 'M289 490A543 543 0 0 1-301 494',
  leg: 'M-521 238c-60.7-26.9-101-256.3-29-250.7 49.9 3.8 29 122.7 29 154.7 0 13.6 0.5 27.6 3.1 41 2.6 13.4 14.2 35.8 5.7 49-2.4 3.7-5.2 4-8.8 6z',
  finger: 'M-474 207c-7.6-30.5 56.2-147 80-169.9 12.3-11.8 26.8-19.1 44-19.1 7.1 0 16.6 1 21.2 7.1 7.4 9.8-2.3 25.2-8.6 32.9-13.7 16.5-41.7 25.6-59.6 44-23.1 23.9-53.1 88.3-66.1 99.8-3.2 2.9-7 3.8-10.9 5.2z',
  pincer: 'M-471 294c0.3-4.5 2.9-12.6 1.5-17-6.1-20.5-60.8-13.9-9.5 76 28.3 49.6 72.4 79.5 124 102.2 12.7 5.6 14.3 0 27 9.8-13.1-10.5-6.8-11.7-15.1-20.9-48.1-54-86.2-76.6-63.3-156.1 6.7-23.4 15.1-44.8 33.4-61.9 18.5-17.2 74.2-42.9 78.7-48.2 5.9-7 4.4-21.2-0.9-27.9-33.8-42.9-115.3 37.9-135.4 65-12.4 16.8-18.5 36.7-29.4 54-8.7 13.7-9.4 3.4-11 25z',
  word: 'M-123.4-3.6c-0.8 0.2-1.8 1.5-1.9 2.3-0.1 25.5 0.1 77.7 0.3 78.1 0.7 1.3 1.4 1.4 7.4 1.4 8.2 0.1 7.7 0.6 7.8-8.5 0-7.6-0.3-6.8 3.7-10.7 3.7-3.7 4.6-4 6-2 0.7 0.9 5.6 7.2 12.4 15.9 4.6 5.8 3.3 5.2 12.2 5.3 8.4 0.1 8.8 0 8.8-1.9 0-0.8-0.2-1.1-2.8-4.4-0.8-1.1-3.1-4.2-5.1-6.8-8.1-10.6-9.8-12.9-12.7-16.6-3.5-4.6-4.4-2.8 7.2-15.1 12.1-13 11.7-12.4 10.9-13.9-0.6-0.9-12.7-1.6-15.5-0.8-1.2 0.4-1.4 0.6-13 12.1-10.8 10.7-11.4 11.3-11.9 10-0.1-0.2-0.2-9.6-0.2-20.8 0-20.9 0-22.2-0.9-23.1-0.5-0.5-10.7-0.9-12.7-0.5m-137.5 22c-2.5 0.5-6.2 2-7.6 2.9-1.9 1.4-2.3 1.3-3.4-0.8-1.3-2.6-12.6-3.2-14.2-0.7-0.5 0.8-0.6 56-0.1 57 0.7 1.3 1.4 1.4 7.4 1.4 8.6 0.1 7.6 2.2 7.8-18.6 0.1-10.3 0.3-16.8 0.4-17.4 3.7-12.7 17.9-14.3 22.6-2.6 0.3 0.9 0.4 3.3 0.5 18.9 0.2 22.1-0.8 19.8 7.9 19.8 8.5 0 7.6 2 7.7-18.2 0.1-17.7 0-17.4 1.8-21.4 4-8.6 16.6-9.2 20.5-0.9 1.3 2.7 1.3 3.8 1.3 21.6 0.1 20.9-0.8 18.9 8 18.8 8.3 0 7.6 1.2 7.6-12.4-0.1-14.9 0.7-18.9 2.1-10.5 0.9 5.5 3 10.2 6.4 14.3 8 9.4 22.8 12.1 34.4 6.2 3.4-1.7 3.3-1.7 4.4 0.8 0.7 1.5 1.2 1.7 7.2 1.7 8.2 0 7.2 3.9 7.2-30 0-33.8 1-29.8-7.7-29.8-6.2 0-6.2 0-7.4 2-1.1 1.9-1.8 1.9-4.2 0.5-6.9-4.2-18.5-4-26.5 0.4-7.6 4.2-12.2 10.9-13.8 20.2-0.7 3.5-1 4.4-1.2 4-0.2-0.4-1.1-5.1-1.5-7.8-2.3-18.7-25.3-26.7-40.5-14.2-2.8 2.3-2.7 2.3-4.9 0.4-5.5-5.1-14.5-7.3-22.2-5.6m208.4 0c-16.8 3.8-25.3 18.2-22.1 37.5 0.5 3.5 2 7 4.7 11.4 6.9 11 24.3 15 36.5 8.3 2.8-1.5 3-1.5 3.8 0.4 1 2.2 1.1 2.3 7.4 2.3 8.2 0 7.2 3.9 7.2-29.9 0-33.9 1-29.9-7.8-29.9-6 0-6.4 0.1-7.8 2.7-0.6 1.1-1.6 1.1-3.7-0.2-4.1-2.6-12.8-3.8-18.2-2.6m68.8 0.1c-3.2 0.7-5.6 1.6-7.6 2.9-1.9 1.2-3.1 1.4-3.5 0.6-0.1-0.2-0.4-0.9-0.7-1.6-0.8-1.9-1.1-1.9-7.4-1.9-8 0.2-7.1-3.6-7.1 29.9 0 33.7-1 29.9 7.8 29.8 8.5 0 7.7 2 7.8-17.2 0.1-21.7 1.5-25.4 10-27.4 5.4-1.2 6.8-0.2 5.1 3.8-3.1 7.1-1.9 20.1 2.5 27.8 7.3 12.8 25.6 17.8 37.9 10.3 2.4-1.4 2.8-1.3 3.8 0.6 1 2.1 1.1 2.1 7.3 2.1 8.1 0.1 7.2 3.8 7.2-29.5 0.1-34.1 1.1-30.2-7.6-30.2-6.3 0-6.3 0-7.5 2.1-1.1 1.7-2.2 1.9-3.9 0.5-7.3-5.5-23.6-3.6-31.4 3.6-4.3 3.9-4.7 3.8-4.7-1.4 0-5.5-1.3-6.3-8-4.8m-63.2 13.5c-18.3 2-16.6 32.8 1.8 32.8 18.1 0.1 20.5-30.4 2.6-32.7-2.2-0.2-2.6-0.3-4.4-0.1m-117.7 0.3c-6.8 1.7-11.1 8-11.1 16.3 0 21.3 28.5 22 29.4 0.7 0.4-11.4-8.3-19.5-18.3-17m209.6 0.3c-15.3 5.4-13.4 29.8 2.4 32.2 11.3 1.7 19.5-9.8 16-22.2-2.3-8-11-12.6-18.4-10',
  year: 'M113.9 12.6c-1 0.2-2.3 0.6-3 0.8-6.5 1.9-12.2 8.1-14.1 15.2-0.9 3.3-0.7 4 1.4 4.3 0.6 0 2.3 0.3 3.7 0.6 5.6 1.1 7.1 0.4 9.5-4.4 3.5-7.1 13.9-6.9 15.7 0.2 1 3.9 0.1 8.7-2.3 12.8-2 3.4-3.7 5.3-15.7 17.4-14.6 14.8-13.9 13.9-14.1 18.5-0.1 4.5-3.2 4 24.2 4 27.9 0 24.4 0.7 24.4-5.3 0-7.8-0.3-8-10.9-8.2-3.9 0-8.1 0.1-9.3 0.2-7.7 0.9-7.9 1.6 2.4-8.9 16.3-16.7 19.6-24.1 15.5-35.2-2.1-5.6-8.8-11.6-13.1-11.6-0.2 0-1-0.2-1.9-0.5-2.3-0.7-9.8-0.7-12.4 0.1m50.7-0.2c-0.5 0.2-1.5 0.5-2.1 0.6-7.1 1.6-14.1 9.7-16.3 18.9-0.1 0.7-0.5 1.9-0.7 2.7-0.3 0.8-0.5 2.1-0.5 2.9 0 0.8-0.2 2.5-0.4 3.9-0.4 3.2-0.4 8.8 0 11.9 0.2 1.3 0.4 2.9 0.4 3.7 0 0.8 0.2 2 0.5 2.8 0.3 0.8 0.5 1.7 0.5 2 0 1.6 2.7 7.8 4.5 10.6 3.3 4.9 10.1 9.6 14.1 9.6 0.4 0 1.4 0.2 2.3 0.4 1.9 0.4 4.3 0.4 6.2 0 0.9-0.2 1.9-0.4 2.4-0.4 1.2 0 4.9-1.6 7.6-3.2 16.1-9.7 17.1-49.5 1.5-62-4.9-3.9-15.1-6.2-20-4.4m50.4 0.1c-0.8 0.3-1.6 0.5-1.9 0.5-4.2 0.1-11.9 6.4-14.1 11.4-2.6 5.8-2.6 8.1-0.1 8.5 0.7 0.1 2.4 0.4 3.8 0.6 5.3 1.1 6.9 0.4 8.9-3.5 4.9-9.8 16.4-7.8 16.4 2.8 0 7.7-1.5 9.9-18.8 27.4-13.9 14.1-13.2 13.1-13.4 17.6-0.2 4.7-3.4 4.2 24.2 4.2 27.8 0 24.3 0.8 24.2-5.6-0.2-7.9-0.4-8-13-7.8-4.3 0-8.8 0.2-9.9 0.4-1.2 0.1-2.4 0.3-2.7 0.3-1.3 0.2-0.3-1 6.7-8.2 4-4.1 7.9-8.2 8.6-9 0.7-0.8 1.7-2 2.3-2.7 11.5-13.1 8.4-31.4-6.1-36-4.4-1.4-4.5-1.4-9.2-1.4-3.7 0-4.8 0.1-5.9 0.5m60.1 0.5c-3.7 0.4-3.6 0.4-15.7 16.7-1.4 2-3.2 4.3-3.8 5.1-7.2 9.2-10.9 19.9-9.4 27.1 0.2 0.5 0.4 1.6 0.6 2.5 1.8 8.7 10.9 17.6 18 17.6 0.5 0 1.7 0.2 2.6 0.4 10.6 2.4 25.1-6.2 27.6-16.3 0.1-0.5 0.4-1.6 0.6-2.5 2.7-9.9-4-22.4-13-24.5-0.4-0.1-1.5-0.4-2.4-0.7-1.7-0.5-7.4-0.5-9.6 0-1.6 0.3-0.7-1.2 3.3-5.8 0.9-1.1 2.1-2.5 2.6-3.1 0.5-0.6 1.5-1.9 2.2-2.7 0.8-0.9 1.9-2.2 2.4-2.9 0.6-0.7 1.9-2.2 2.9-3.4 5.3-6.1 6-7.2 4.4-7.5-1-0.2-11.4-0.2-13.3 0m-108.5 11.5c-4.2 2.2-6.3 7.8-6.8 18-0.3 5.6 0.1 15.4 0.7 16.9 0.2 0.4 0.4 1.3 0.5 2 1.1 6.4 6.6 10.8 11.2 9 5.7-2.2 8.1-9.2 8.1-23.3 0-6.1-0.5-10.7-1.6-15-1.7-6.4-7.4-10-12.1-7.6m101.2 24.5c-5.5 1.2-8.8 7.8-7.1 14.5 3.2 12.2 20.4 9 20.4-3.7 0-7.9-5.6-12.4-13.3-10.8',
};
// The two torn edges of the logo, as clip paths.
const TEAR = { // (pillA/pillB unused: the sliding pill is left out)
  panelTop: 'polygon(0 0,100% 0,100.0% 54.3%,93.7% 54.4%,87.9% 50.0%,71.2% 50.1%,40.0% 54.9%,31.8% 59.0%,13.8% 51.9%,11.7% 51.9%,6.3% 53.5%,0.0% 52.5%)',
  panelBot: 'polygon(0.0% 36.5%,79.6% 49.0%,82.0% 48.2%,84.8% 45.9%,85.4% 39.3%,95.2% 38.8%,97.0% 38.1%,100.0% 36.0%,100% 100%,0 100%)',
  pillA: 'polygon(0 0,52.8% 0.0%,53.8% 6.3%,52.1% 11.7%,52.2% 13.8%,60.0% 31.8%,55.4% 40.0%,50.1% 71.2%,50.0% 87.9%,54.8% 93.7%,54.8% 100.0%,0 100%)',
  pillB: 'polygon(100% 0,44.8% 0.0%,45.8% 6.3%,44.1% 11.7%,44.2% 13.8%,52.0% 31.8%,47.4% 40.0%,42.1% 71.2%,42.0% 87.9%,46.8% 93.7%,46.8% 100.0%,100% 100%)',
};

const BASE = `
:host{--y:var(--mk-yellow,#FFC845);--k:var(--mk-ink,var(--ink,#000));--p:var(--mk-paper,var(--bg,#fff));
  font-family:var(--mk-font,"Mont","Montserrat",system-ui,sans-serif);-webkit-tap-highlight-color:transparent}
:host([hidden]){display:none!important}
*{box-sizing:border-box}
button{font:inherit;color:inherit;border:0;margin:0;background:none;cursor:pointer;touch-action:manipulation}
button:focus-visible{outline:.19em solid var(--k);outline-offset:.19em}
.line{fill:none;stroke:var(--k);stroke-linecap:round;stroke-linejoin:round}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* The broken line of the logo, running. Gaps open while loading and close when done. */
.run{stroke-dasharray:46 0 3 0 24 0 7 0;opacity:0;transition:stroke-dasharray .35s ease,opacity .25s ease}
.on .run{stroke-dasharray:46 5 3 5 24 5 7 5;opacity:1;animation:run 1.5s linear infinite}
@keyframes run{to{stroke-dashoffset:-100}}

/* The claw: finger and pincer close twice, then rest. */
.leg{transform-origin:-521px 246px}.finger{transform-origin:-476px 215px}.pincer{transform-origin:-323px 470px}
.snap .leg{animation:leg var(--t,1.5s) var(--d,0s) ease-in-out infinite}
.snap .finger{animation:finger var(--t,1.5s) var(--d,0s) ease-in-out infinite}
.snap .pincer{animation:pincer var(--t,1.5s) var(--d,0s) ease-in-out infinite}
@keyframes finger{0%,34%,100%{transform:none}9%,25%{transform:rotate(var(--f,19deg))}17%{transform:rotate(3deg)}}
@keyframes pincer{0%,34%,100%{transform:none}9%,25%{transform:rotate(var(--g,-8deg))}17%{transform:rotate(-1deg)}}
@keyframes leg{0%,40%,100%{transform:none}14%{transform:rotate(-7deg)}28%{transform:rotate(4deg)}}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:0s!important;animation-iteration-count:1!important;transition-duration:.01s!important;transition-delay:0s!important}
  .on .run{animation:breathe 2s ease-in-out infinite!important;animation-duration:2s!important}
}
@keyframes breathe{50%{opacity:.35}}
`;

const CLAW = `<path class="line leg" d="${P.leg}"/><path class="line finger" d="${P.finger}"/><path class="line pincer" d="${P.pincer}"/>`;
const smallClaw = side => `<svg class="claw ${side} snap" viewBox="-528 -8 262 500" aria-hidden="true"><path class="line finger" d="${P.finger}"/><path class="line pincer" d="${P.pincer}"/></svg>`;
const isOn = (el, name) => el.hasAttribute(name) && el.getAttribute(name) !== 'false';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

class Loader extends HTMLElement {
  get loading() { return isOn(this, 'loading'); }
  set loading(v) { this.toggleAttribute('loading', !!v); }
  paint(html) { (this.shadowRoot || this.attachShadow({mode: 'open'})).innerHTML = html; }
  $(s) { return this.shadowRoot.querySelector(s); }
}

/* ---------- Refresh button ---------- */
const ARROW = '<path class="line" d="M19.6 14.2A8 8 0 1 1 18 6.7L20 9M20.4 3.8V9h-5.2"/>';
const TICK = '<path class="line tick" pathLength="1" d="M5 12.8l4.7 4.6L19 7.4"/>';

class Refresh extends Loader {
  static observedAttributes = ['loading', 'state', 'busy-label', 'done-label', 'disabled'];
  connectedCallback() {
    if (!this.shadowRoot) this.build();
    this.sync();
  }
  build() {
    this.names = {busy: this.getAttribute('busy-label') || 'Refreshing', done: this.getAttribute('done-label') || 'Updated'};
    const busy = esc(this.names.busy), done = esc(this.names.done);
    const css = `<style>${BASE}
:host{display:inline-block;font-size:16px;font-weight:800;line-height:1;vertical-align:middle}
button{position:relative;display:grid;place-items:center;color:var(--k)}
button:active{transform:scale(.97)}button{transition:transform .15s}
button:disabled{cursor:not-allowed;opacity:.45}
.i{width:1.4em;height:1.4em;flex:none}.i .line{stroke-width:2.9}
.tick{stroke-dasharray:1 2;stroke-dashoffset:1.1}
.done .tick{stroke-dashoffset:0;transition:stroke-dashoffset .3s .12s ease-out}
/* pill shape */
.pill{height:3.5em;padding:0 1.35em;border-radius:9em;background:var(--y)}
.ring{position:absolute;inset:.34em;width:calc(100% - .68em);height:2.82em;overflow:visible;pointer-events:none}
.ring .line{stroke-width:.15em}
.l{grid-area:1/1;display:flex;align-items:center;gap:.55em;white-space:nowrap;opacity:0;transition:opacity .16s,transform .32s cubic-bezier(.3,1.4,.5,1)}
.l.a{transform:translateY(-.7em)}.l.b,.l.c{transform:translateY(.7em)}
.idle .a,.busy .b,.done .c{opacity:1;transform:none}
.a .i{transition:transform .4s ease}.pill:hover .a .i{transform:rotate(60deg)}
.pill.idle:hover .run{opacity:1}
.claw{height:2.1em;width:1.1em;overflow:visible;transition:transform .38s cubic-bezier(.3,1.7,.5,1)}
.claw .line{stroke-width:31}
.claw.L{transform:translateX(-.9em) scale(.2)}.claw.R{transform:translateX(.9em) scale(-.2,.2);--d:-.75s}
.busy .claw.L{transform:none}.busy .claw.R{transform:scaleX(-1)}
/* icon shape: the logo itself, small */
.round{width:3.5em;height:3.5em;padding:0;border-radius:50%}
.round svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.round .disc path,.round .disc circle{fill:var(--y);transition:transform .34s cubic-bezier(.4,1.5,.5,1)}
.round .plug{transition:opacity .08s .14s}
.idle .up,.done .up{transform:translateY(62px)}.idle .dn,.done .dn{transform:translateY(-70px)}
.busy .plug{opacity:0;transition:opacity .08s}
.busy .up{animation:up 1.5s ease-in-out infinite}.busy .dn{animation:dn 1.5s ease-in-out infinite}
@keyframes up{50%{transform:translateY(34px) rotate(-3deg)}}@keyframes dn{50%{transform:translateY(-34px) rotate(-3deg)}}
.round .run{stroke-width:58;transform:scale(.55);transition:stroke-dasharray .35s ease,opacity .25s ease,transform .4s cubic-bezier(.3,1.5,.5,1)}
.round.busy .run{transform:none}
.round .g{transition:opacity .16s,transform .36s cubic-bezier(.3,1.4,.5,1);opacity:0;transform:scale(.5)}
.round .g .line{stroke-width:2.6}
.round .g.a{transform:rotate(120deg) scale(1.7)}
.idle .g.a,.done .g.c{opacity:1;transform:none}.round.idle:hover .g.a{transform:rotate(60deg)}
</style>`;
    this.paint(css + (this.hasAttribute('icon')
      ? `<button type="button" class="round idle" part="button"><svg viewBox="-690 -690 1380 1380" aria-hidden="true">
          <g class="disc"><circle class="plug" r="640"/><path class="up" d="${P.top}"/><path class="dn" d="${P.bot}"/></g>
          <circle class="line run" r="505" pathLength="100"/>
          <g class="g a"><svg x="-330" y="-330" width="660" height="660" viewBox="0 0 24 24" style="position:static">${ARROW}</svg></g>
          <g class="g c"><svg x="-360" y="-360" width="720" height="720" viewBox="0 0 24 24" style="position:static">${TICK}</svg></g></svg><span hidden><slot></slot></span></button>`
      : `<button type="button" class="pill idle" part="button"><svg class="ring" aria-hidden="true"><rect class="line run" width="100%" height="100%" rx="1.41em" pathLength="100"/></svg>
          <span class="l a" aria-hidden="true"><svg class="i" viewBox="0 0 24 24">${ARROW}</svg><slot>Refresh</slot></span>
          <span class="l b" aria-hidden="true">${smallClaw('L')}${busy}${smallClaw('R')}</span>
          <span class="l c" aria-hidden="true"><svg class="i" viewBox="0 0 24 24">${TICK}</svg>${done}</span></button>`)
      + '<span class="sr" role="status"></span>');
    this.$('slot').onslotchange = () => this.sync();
  }
  // Stop without the tick, for a failed request.
  cancel() { this.quiet = true; this.loading = false; this.quiet = false; }
  attributeChangedCallback(name, old) {
    if (!this.shadowRoot) return;
    if (name.endsWith('-label')) this.build();
    clearTimeout(this.timer);
    const finished = name === 'loading' && old !== null && old !== 'false' && !this.loading && !this.quiet;
    if (finished) { this.flash = true; this.timer = setTimeout(() => { this.flash = false; this.sync(); }, 1500); }
    else if (this.loading) this.flash = false;
    this.sync();
  }
  sync() {
    const s = this.loading ? 'busy' : this.flash ? 'done' : this.getAttribute('state') || 'idle';
    const b = this.$('button'), shape = this.hasAttribute('icon') ? 'round' : 'pill';
    b.className = `${shape} ${s}${s === 'busy' ? ' on' : ''}`;
    b.disabled = isOn(this, 'disabled');
    b.setAttribute('aria-label', this.names[s] || this.textContent.trim() || 'Refresh');
    b.setAttribute('aria-busy', s === 'busy');
    const say = s === 'idle' ? '' : this.names[s], live = this.$('.sr');
    if (live.textContent !== say) live.textContent = say;
  }
}
// While loading, clicks are swallowed so the request is not sent twice.
document.addEventListener('click', e => {
  const b = e.target.closest?.('makara-refresh');
  if (b?.loading) { e.stopImmediatePropagation(); e.preventDefault(); }
}, true);

/* ---------- Page load ---------- */
class Page extends Loader {
  static observedAttributes = ['loading', 'year'];
  connectedCallback() {
    if (this.shadowRoot) return;
    this.paint(`<style>${BASE}
:host{position:fixed;inset:0;z-index:9999;display:block;overflow:hidden;contain:strict;touch-action:none}
:host([contained]){position:absolute;z-index:1;touch-action:auto}
:host([contained]:not([data-s=out])){pointer-events:none}
:host([data-s=gone]){display:none}
:host([data-s=out]),:host([data-s=fade]){pointer-events:none}
/* ERBD: a quiet exit (fade) when the page underneath is only the sign-in; the tear-open is kept for entering the site */
:host([data-s=fade]){opacity:0;transition:opacity .35s ease} /* ERBD: the page underneath can be used while it tears open */
.bg,.panels,.panel{position:absolute;inset:0}
.bg{background:var(--p)}
:host([clear]) .bg{background:none}
.logo{position:absolute;left:50%;top:calc(50% - var(--lift,44px));width:var(--size,min(72vw,64vh,430px));aspect-ratio:1;translate:-50% -50%;overflow:visible}
:host([contained]) .logo{width:100%;height:100%;aspect-ratio:auto;top:50%}
.y{fill:var(--y)}.k{fill:var(--k)}.line{stroke-width:12.5}
.plug{opacity:0}
.arc{stroke-dasharray:1 2}

/* 1. Build the logo */
.up{animation:dropUp .75s .05s cubic-bezier(.2,1.25,.4,1) backwards}
.dn{animation:dropDn .75s .13s cubic-bezier(.2,1.25,.4,1) backwards}
@keyframes dropUp{from{transform:translateY(-260px);opacity:0}}@keyframes dropDn{from{transform:translateY(260px);opacity:0}}
.grow{transform-origin:-420px 330px;animation:grow .6s cubic-bezier(.3,1.6,.5,1) backwards}
.left .grow{animation-delay:.38s}.right .grow{animation-delay:.72s}
@keyframes grow{from{transform:scale(0) rotate(-50deg)}}
.yr{font-family:"Lato",system-ui,sans-serif;font-weight:700;font-size:99px} /* ERBD: matches the traced 2026 (Lato Bold, same box) */
.say{position:absolute;left:50%;top:calc(50% - var(--lift,44px) + var(--size,min(72vw,64vh,430px))/2 + 18px);translate:-50% 0;width:min(92vw,520px);text-align:center;
  color:var(--k);font:600 15px/1.45 var(--mk-font,"Montserrat",system-ui,sans-serif);transition:opacity .15s}
:host([contained]) .say,:host([data-s=out]) .say{display:none}
.word{animation:rise .5s .62s cubic-bezier(.2,1,.3,1) backwards}.word .y{animation:rise .5s .8s cubic-bezier(.2,1,.3,1) backwards}
@keyframes rise{from{opacity:0;transform:translateY(46px)}}

/* 2. Loop: left claw snips the line, it runs to the right claw, which sends it back underneath */
.lift{animation:lift 2.4s 1.2s ease-in-out infinite}.sink{animation:sink 2.4s 1.2s ease-in-out infinite}
@keyframes lift{0%,60%,100%{transform:none}28%{transform:translateY(-26px) rotate(-1.6deg)}}
@keyframes sink{0%,60%,100%{transform:none}28%{transform:translateY(26px) rotate(-1.6deg)}}
.left,.right{--t:2.4s;--f:3deg;--g:-14deg}.left{--d:1.08s}.right{--d:2.02s}
.aL{animation:in .1s .42s linear backwards,aL 2.4s 1.2s linear infinite}
.aM{animation:in .5s .5s ease-in-out backwards,aM 2.4s 1.2s linear infinite}
.aD{animation:show .1s .98s backwards,aD 2.4s 1.2s linear infinite}
.aB{animation:in .42s .8s ease-in-out backwards,aB 2.4s 1.2s linear infinite}
@keyframes in{from{stroke-dashoffset:1.12}}@keyframes show{from{opacity:0}}
/* ERBD: [instant] skips the build-up, so a small loader shows its full logo straight away */
:host([instant]) .up,:host([instant]) .dn,:host([instant]) .grow,:host([instant]) .word,:host([instant]) .word .y{animation:none}
:host([instant]) .lift,:host([instant]) .sink{animation-delay:0s}
:host([instant]) .left{--d:-.12s}:host([instant]) .right{--d:.82s}
:host([instant]) .aL{animation:aL 2.4s linear infinite}:host([instant]) .aM{animation:aM 2.4s linear infinite}
:host([instant]) .aD{animation:aD 2.4s linear infinite}:host([instant]) .aB{animation:aB 2.4s linear infinite}
@keyframes aL{0%{stroke-dashoffset:0}6%{stroke-dashoffset:-1.12}6.01%,26%{stroke-dashoffset:1.12}32%,100%{stroke-dashoffset:0}}
@keyframes aM{0%,5%{stroke-dashoffset:0;animation-timing-function:cubic-bezier(.45,0,.4,1)}35%{stroke-dashoffset:-1.05}35.01%{stroke-dashoffset:1.05;animation-timing-function:cubic-bezier(.45,0,.4,1)}66%,100%{stroke-dashoffset:0}}
@keyframes aD{0%,34%{opacity:1}36%,64%{opacity:0}67%,100%{opacity:1}}
@keyframes aB{0%,42%{stroke-dashoffset:0;animation-timing-function:cubic-bezier(.45,0,.4,1)}60%{stroke-dashoffset:-1.05}60.01%,72%{stroke-dashoffset:1.05;animation-timing-function:cubic-bezier(.45,0,.4,1)}92%,100%{stroke-dashoffset:0}}

/* 3. Exit: the disc closes, fills the screen, tears open */
.panels{clip-path:circle(0 at 50% 50%)}
.panel{background:var(--y)}.t{clip-path:${TEAR.panelTop}}.b{clip-path:${TEAR.panelBot}}
:host([data-s=out]) .lines,:host([data-s=out]) .word{opacity:0;transition:opacity .14s}
:host([data-s=out]) .claws{transform:scale(.55);opacity:0;transition:transform .22s ease-in,opacity .1s .1s}
:host([data-s=out]) .topw{transform:translateY(64px);transition:transform .24s .04s cubic-bezier(.6,0,.8,.4)}
:host([data-s=out]) .botw{transform:translateY(-74px);transition:transform .24s .04s cubic-bezier(.6,0,.8,.4)}
:host([data-s=out]) .plug{opacity:1;transition:opacity .06s .2s}
:host([data-s=out]) .panels{animation:fill .46s .28s cubic-bezier(.6,0,.7,.6) forwards}
:host([data-s=out]) .bg,:host([data-s=out]) .logo{visibility:hidden;transition:visibility 0s .75s}
:host([data-s=out]) .t{animation:open1 .68s .8s cubic-bezier(.7,0,.2,1) forwards}
:host([data-s=out]) .b{animation:open2 .68s .8s cubic-bezier(.7,0,.2,1) forwards}
@keyframes fill{from{clip-path:circle(var(--r0,150px) at 50% 50%)}to{clip-path:circle(72% at 50% 50%)}}
@keyframes open1{to{transform:translateY(-62%)}}@keyframes open2{to{transform:translateY(66%)}}
@media (prefers-reduced-motion:reduce){
  .lines{animation:breathe 2s ease-in-out infinite!important;animation-duration:2s!important}
  :host([data-s=out]){opacity:0;transition:opacity .3s}
}
</style><div class="bg"></div><div class="panels"><div class="panel b"></div><div class="panel t"></div></div>
<svg class="logo" viewBox="-690 -690 1380 1380" aria-hidden="true">
<circle class="y plug" r="655"/>
<g class="topw"><g class="up"><path class="y lift" d="${P.top}"/></g></g><g class="botw"><g class="dn"><path class="y sink" d="${P.bot}"/></g></g>
<g class="lines"><path class="line arc aL" pathLength="1" d="${P.arcLeft}"/><path class="line arc aM" pathLength="1" d="${P.arcMain}"/><path class="line aD" d="${P.arcDash}"/><path class="line arc aB" pathLength="1" d="${P.arcBase}"/></g>
<g class="claws"><g class="left snap"><g class="grow">${CLAW}</g></g><g transform="translate(-8 0) scale(-1 1)"><g class="right snap"><g class="grow">${CLAW}</g></g></g></g>
<g class="word"><path class="k" fill-rule="evenodd" d="${P.word}"/><path class="y yp" fill-rule="evenodd" d="${P.year}"/><text class="y yr" x="94.8" y="82.8" textLength="201.4" lengthAdjust="spacingAndGlyphs"></text></g></svg>
<div class="say" aria-live="polite"><slot></slot></div>
<span class="sr" role="status">Loading</span>`);
    this.setYear();
    if (isOn(this, 'auto')) {
      this.loading = true;
      const ready = () => this.finish();
      document.readyState === 'complete' ? ready() : addEventListener('load', ready, {once: true});
    } else if (this.loading) this.start(); else this.dataset.s = 'gone';
  }
  // 2026 is drawn from the logo itself; another year is typeset in the same spot and width
  setYear() {
    const y = (this.getAttribute('year') || '2026').trim(), traced = y === '2026';
    this.$('.yp').style.display = traced ? '' : 'none';
    const t = this.$('.yr'); t.style.display = traced ? 'none' : ''; t.textContent = traced ? '' : y;
  }
  attributeChangedCallback(name) {
    if (!this.shadowRoot) return;
    if (name === 'year') { this.setYear(); return; }
    if (this.loading === this.was) return;
    this.loading ? this.start() : this.leave();
  }
  start() {
    this.was = true;
    clearTimeout(this.timer);
    this.since = performance.now();
    this.dataset.s = 'gone'; void this.offsetWidth; // restart the build animation
    this.dataset.s = 'loop';
  }
  finish() { this.loading = false; }
  leave() {
    this.was = false;
    // Let the logo finish building even when the page is instant.
    const wait = Math.max(0, (+this.getAttribute('min') || 1500) - (performance.now() - (this.since || 0)));
    this.timer = setTimeout(() => {
      const r = this.$('.logo').getBoundingClientRect(), w = Math.min(r.width, r.height);
      this.style.setProperty('--r0', w * .475 + 'px');
      if (this.hasAttribute('fade')) { this.dataset.s = 'fade'; this.timer = setTimeout(() => { this.dataset.s = 'gone'; this.dispatchEvent(new Event('done')); }, 400); return; }
      this.dataset.s = 'out';
      this.timer = setTimeout(() => { this.dataset.s = 'gone'; this.dispatchEvent(new Event('done')); }, 1500);
    }, wait);
  }
}

for (const [tag, C] of [['makara-page', Page], ['makara-refresh', Refresh]])
  if (!customElements.get(tag)) customElements.define(tag, C);
})();

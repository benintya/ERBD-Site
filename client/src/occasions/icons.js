// Built-in occasion icons (simple flat drawings). Developers can use these or upload their own images.
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;

export const ICON_SVG = {
  pumpkin: svg(`<path d="M32 16c-3-6-1-10 4-11" fill="none" stroke="#3d6b2a" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="20" cy="38" rx="14" ry="18" fill="#e8741c"/><ellipse cx="44" cy="38" rx="14" ry="18" fill="#e8741c"/>
    <ellipse cx="32" cy="38" rx="12" ry="19" fill="#f39232"/>
    <path d="M22 34l5-5 5 5zM36 34l5-5 5 5z" fill="#3a1d05"/><path d="M22 44q10 8 20 0l-4 3-3-2-3 3-3-3-3 2z" fill="#3a1d05"/>`),
  bat: svg(`<path d="M32 26c3 0 5 2 5 6l4-3c4-6 12-8 20-6-6 3-7 8-6 13-4-3-8-3-11 0-1-4-4-5-7-2-2 4-5 8-5 8s-3-4-5-8c-3-3-6-2-7 2-3-3-7-3-11 0 1-5 0-10-6-13 8-2 16 0 20 6l4 3c0-4 2-6 5-6z" fill="#2a2233"/>
    <path d="M29 26l-1-5 3 3h2l3-3-1 5z" fill="#2a2233"/><circle cx="30" cy="30" r="1.2" fill="#ffb347"/><circle cx="34" cy="30" r="1.2" fill="#ffb347"/>`),
  grave: svg(`<path d="M16 58V26a16 16 0 0 1 32 0v32z" fill="#8d8f99"/><path d="M16 58V26a16 16 0 0 1 32 0v4a16 16 0 0 0-32 0z" fill="#a4a7b1"/>
    <rect x="29" y="22" width="6" height="20" rx="1" fill="#6b6e78"/><rect x="24" y="27" width="16" height="5" rx="1" fill="#6b6e78"/><rect x="8" y="56" width="48" height="6" rx="3" fill="#4d6b3c"/>`),
  ghost: svg(`<path d="M14 58V30a18 18 0 0 1 36 0v28l-6-5-6 5-6-5-6 5-6-5z" fill="#f4f1ff"/><ellipse cx="26" cy="30" rx="3" ry="4.5" fill="#2b2140"/><ellipse cx="38" cy="30" rx="3" ry="4.5" fill="#2b2140"/><ellipse cx="32" cy="41" rx="3" ry="2.5" fill="#2b2140"/>`),
  snowflake: svg(`<g stroke="#e9f4ff" stroke-width="4" stroke-linecap="round" fill="none"><path d="M32 6v52M9.5 19l45 26M9.5 45l45-26"/>
    <path d="M25 11l7 6 7-6M25 53l7-6 7 6M10 30l9-2-3-9M54 34l-9 2 3 9M10 34l9 2-3 9M54 30l-9-2 3-9"/></g>`),
  tree: svg(`<path d="M32 4l12 16h-6l12 15h-7l13 16H8l13-16h-7l12-15h-6z" fill="#2f8a4c"/><rect x="28" y="51" width="8" height="10" rx="1" fill="#7a4b28"/>
    <circle cx="26" cy="28" r="2.6" fill="#f2c14e"/><circle cx="38" cy="38" r="2.6" fill="#e0453f"/><circle cx="24" cy="44" r="2.6" fill="#7fc8ff"/><circle cx="36" cy="22" r="2.3" fill="#e0453f"/>
    <path d="M32 0l2 4.5 5 .5-3.8 3.3 1.2 4.9L32 10.6l-4.4 2.6 1.2-4.9L25 5l5-.5z" fill="#f2c14e"/>`),
  gift: svg(`<rect x="8" y="26" width="48" height="32" rx="4" fill="#e0453f"/><rect x="5" y="18" width="54" height="11" rx="3" fill="#f05a52"/>
    <rect x="28" y="18" width="8" height="40" fill="#f2c14e"/><path d="M32 18c-6-10-18-10-15-2 2 4 15 2 15 2zm0 0c6-10 18-10 15-2-2 4-15 2-15 2z" fill="#f2c14e"/>`),
  star: svg(`<path d="M32 4l8.2 17.6 19.3 2.3-14.2 13.2 3.7 19.1L32 46.8 15 56.2l3.7-19.1L4.5 23.9l19.3-2.3z" fill="#f6cd4f"/><path d="M32 4l8.2 17.6 19.3 2.3L32 38z" fill="#ffe08a" opacity=".6"/>`),
  firework: svg(`<g stroke-width="3.5" stroke-linecap="round"><path d="M32 32V6M32 32v26M32 32H6M32 32h26M32 32L13 13M32 32l19 19M32 32l19-19M32 32L13 51" stroke="#f2c14e"/>
    <path d="M32 18v-4M32 46v4M18 32h-4M46 32h4" stroke="#ff7ab0"/></g><circle cx="32" cy="32" r="4" fill="#fff"/>`),
  confetti: svg(`<rect x="8" y="10" width="8" height="4" rx="1" transform="rotate(25 12 12)" fill="#f2c14e"/><rect x="40" y="8" width="8" height="4" rx="1" transform="rotate(-30 44 10)" fill="#ff7ab0"/>
    <rect x="24" y="26" width="8" height="4" rx="1" transform="rotate(60 28 28)" fill="#7fc8ff"/><rect x="48" y="34" width="8" height="4" rx="1" transform="rotate(15 52 36)" fill="#8fe388"/>
    <rect x="10" y="44" width="8" height="4" rx="1" transform="rotate(-50 14 46)" fill="#ff7ab0"/><rect x="34" y="50" width="8" height="4" rx="1" transform="rotate(35 38 52)" fill="#f2c14e"/>
    <circle cx="22" cy="14" r="2.5" fill="#8fe388"/><circle cx="54" cy="20" r="2.5" fill="#f2c14e"/><circle cx="44" cy="26" r="2" fill="#fff"/><circle cx="26" cy="50" r="2.5" fill="#7fc8ff"/>`),
  crescent: svg(`<path d="M40 6a26 26 0 1 0 18 44A22 22 0 1 1 40 6z" fill="#f2cf63"/><path d="M50 14l1.8 4.2 4.5.4-3.4 3 1 4.4-3.9-2.3-3.9 2.3 1-4.4-3.4-3 4.5-.4z" fill="#f2cf63"/>`),
  lantern: svg(`<path d="M32 2v6" stroke="#c9a23a" stroke-width="3"/><path d="M24 8h16l-2 6H26z" fill="#c9a23a"/>
    <path d="M22 14h20q6 18 0 36H22q-6-18 0-36z" fill="#e2b84a"/><path d="M27 18h10q4 14 0 28H27q-4-14 0-28z" fill="#fff0b8"/>
    <path d="M24 50h16l-3 6H27z" fill="#c9a23a"/><path d="M32 56v6" stroke="#c9a23a" stroke-width="3"/>`),
  ketupat: svg(`<path d="M32 6l24 24-24 24L8 30z" fill="#7cb342"/><path d="M32 6l24 24-24 24L8 30z" fill="none" stroke="#c5e1a5" stroke-width="2"/>
    <path d="M20 18l24 24M44 18L20 42M26 12l24 24M38 12L14 36" stroke="#558b2f" stroke-width="3"/><path d="M32 54c-2 4-6 6-8 8M32 54c2 4 6 6 8 8" stroke="#7cb342" stroke-width="3" fill="none" stroke-linecap="round"/>`),
  flag: svg(`<rect x="10" y="4" width="4" height="58" rx="2" fill="#8c8f97"/><rect x="14" y="8" width="42" height="15" fill="#e0242d"/><rect x="14" y="23" width="42" height="15" fill="#ffffff"/>
    <rect x="14" y="8" width="42" height="30" fill="none" stroke="#d4d4d4" stroke-width="1"/>`),
  heart: svg(`<path d="M32 56S6 40 6 22a13 13 0 0 1 26-4 13 13 0 0 1 26 4c0 18-26 34-26 34z" fill="#ff5c7a"/>`),
};
export const iconUrl = (name) => (ICON_SVG[name] ? `data:image/svg+xml;utf8,${encodeURIComponent(ICON_SVG[name])}` : '');

/** URL for an image reference ("icon:pumpkin", "asset:occ-…", or a waiting upload "temp:…"). */
export function imageUrl(ref, temps = {}) {
  if (!ref) return '';
  if (ref.startsWith('icon:')) return iconUrl(ref.slice(5));
  if (ref.startsWith('asset:')) return `/api/assets/${ref.slice(6)}`;
  if (ref.startsWith('temp:')) return temps[ref]?.url || '';
  return '';
}

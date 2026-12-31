// The site's logo: the developer's upload (Settings → Site logo) or the built-in one. In dark mode, the dark-mode
// upload if there is one.
import { computed } from 'vue';
import { config, isDark } from './store.js';
export const siteLogoSrc = computed(() => (isDark.value && config.siteLogoDark ? `/api/site-logo?dark=1&v=${config.siteLogoDark}`
  : config.siteLogo ? `/api/site-logo?v=${config.siteLogo}` : '/logo.png'));
// before signing in (no settings yet): try the dark-mode logo, then the normal one, then the built-in one
export const loginLogoFirst = () => (isDark.value ? '/api/site-logo?dark=1' : '/api/site-logo');
export const loginLogoNext = (cur) => (cur.includes('dark=1') ? '/api/site-logo' : '/logo.png');

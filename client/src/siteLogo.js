// The site's logo: the developer's upload (Settings → Site logo) or the built-in one.
import { computed } from 'vue';
import { config } from './store.js';
export const siteLogoSrc = computed(() => (config.siteLogo ? `/api/site-logo?v=${config.siteLogo}` : '/logo.png'));

import { createApp } from 'vue';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import '@fontsource/lato/400-italic.css';
// Fallback for Mont (Mont itself is a licensed font: drop its files in client/public/fonts, see fonts.css)
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import './fonts.css';
import './style.css';
import './makara/makara-loading.js'; // the Makara loading animation (custom elements)
import App from './App.vue';
import { conn } from './api.js';

const app = createApp(App);
// A part of the page that fails to draw shouldn't fail silently: say so, so people refresh instead of seeing mixed-up tabs.
app.config.errorHandler = (err, inst, info) => { console.error(err, info); conn.broken = String(err?.message || err).slice(0, 160); };
app.mount('#app');

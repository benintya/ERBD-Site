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
import App from './App.vue';

createApp(App).mount('#app');

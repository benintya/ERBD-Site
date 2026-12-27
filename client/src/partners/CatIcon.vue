<script setup>
// Small line icons for partner categories and tags.
defineProps({ name: { type: String, required: true } });
const PATHS = {
  media: 'M3 10.5l13-5v13l-13-5z M7 12.5v4.2a2.2 2.2 0 0 0 4.4 0v-2.6 M19 9.5a3.5 3.5 0 0 1 0 5',
  sponsor: 'M3 8h18v12H3z M8.5 8V5.5h7V8 M3 13h18 M11 13v2h2v-2',
  exclusive: 'M12 3.2l2.7 5.5 6 .9-4.35 4.25 1 6L12 17l-5.35 2.85 1-6L3.3 9.6l6-.9z',
  year: 'M4 5.5h16V20H4z M4 9.5h16 M8.5 3.5v4 M15.5 3.5v4',
  off: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M5.7 5.7l12.6 12.6',
  none: 'M3.5 12.5V4h8.5l8.5 8.5-8 8z M8 8.5h.01',
  out: 'M7 17L17 7 M9 7h8v8',
  in: 'M17 7L7 17 M15 17H7V9',
  active: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12.5l3 3 5-6',
  ended: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7.5V12l3 2',
  upcoming: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M10 8.5l4 3.5-4 3.5',
  unknown: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4 M12 16.8v.2',
  reraise: 'M4 12a8 8 0 0 1 13.7-5.6L20 8.5 M20 4v4.5h-4.5 M20 12a8 8 0 0 1-13.7 5.6L4 15.5 M4 20v-4.5h4.5',
};
</script>

<template>
  <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="PATHS[name] || PATHS.none" /></svg>
</template>

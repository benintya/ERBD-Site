// set the theme before first paint (no flash); a file instead of an inline script, so the security policy can forbid inline scripts
try { var t = JSON.parse(localStorage.getItem('erbd.theme') || '"system"');
  document.documentElement.dataset.theme = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; } catch (e) {}

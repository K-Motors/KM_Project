import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { flushBackup, scheduleBackup } from './io/backup';
import { isDesktop } from './io/file';
import { useStore } from './store';
import { applyTheme, loadTheme } from './theme';

applyTheme(loadTheme());

// Emergency backup of unsaved work. While a backup found at startup is waiting for
// "Restore" or "Discard", it is kept as is rather than overwritten.
useStore.subscribe((s, prev) => {
  if (s.recovery) return;
  if (s.project !== prev.project || s.dirty !== prev.dirty || s.fileName !== prev.fileName || prev.recovery) {
    scheduleBackup(s.project, s.fileName, s.dirty);
  }
});
window.addEventListener('pagehide', flushBackup);

if (isDesktop) void import('./io/desktop').then((d) => d.setupDesktop());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

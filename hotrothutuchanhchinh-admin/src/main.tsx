import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { tryReloadOnceForStaleChunk } from './app/router/RouteErrorFallback';
import './styles/index.css';

window.addEventListener('vite:preloadError', (event) => {
  const payload = event.payload as { message?: string } | undefined;
  const msg = String(payload?.message || payload || '');
  if (/pdf\.worker|\.mjs|mime\s*type/i.test(msg)) {
    return;
  }
  event.preventDefault();
  tryReloadOnceForStaleChunk();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

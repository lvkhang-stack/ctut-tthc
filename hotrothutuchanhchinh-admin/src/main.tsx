import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { tryReloadOnceForStaleChunk } from './app/router/RouteErrorFallback';
import './styles/index.css';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  tryReloadOnceForStaleChunk();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

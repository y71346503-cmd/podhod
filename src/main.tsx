import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { Gallery } from './ui/Gallery';
import { ToastProvider } from './ui/kit';
import './styles.css';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      {import.meta.env.DEV && (location.hash === '#gallery' || location.hash === '#card' || location.hash === '#shots' || location.hash.startsWith('#one=')) ? <Gallery /> : <App />}
    </ToastProvider>
  </StrictMode>,
);

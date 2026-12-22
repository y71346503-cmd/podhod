import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startUpdates } from './update';
import { Crash } from './ui/Crash';
import { Gallery } from './ui/Gallery';
import { ToastProvider } from './ui/kit';
import { followTextSize } from './ui/textSize';
import './styles.css';

startUpdates();
followTextSize();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      {import.meta.env.DEV && (location.hash === '#gallery' || location.hash === '#card' || location.hash === '#shots' || location.hash.startsWith('#one=')) ? <Gallery /> : <Crash><App /></Crash>}
    </ToastProvider>
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

// Регистрацию service worker выполняет UpdateBanner через useRegisterSW —
// только один вызов, иначе второй registration ломает обновление по кнопке.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

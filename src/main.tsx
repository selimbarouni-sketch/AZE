import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AuthGate } from './auth/AuthGate';
import './index.css';
import { initExamFolder, installPdfRouting } from './lib/examFolder';

// Chaque PDF généré est rangé dans le dossier examen (sinon téléchargé) ; dossier mémorisé retrouvé
installPdfRouting();
void initExamFolder();
import 'quill-snow-css';

if (typeof (window as any).global === 'undefined') {
  (window as any).global = window;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </StrictMode>,
);
